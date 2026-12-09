import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { execFile } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const entry = fileURLToPath(new URL('../server.mjs', import.meta.url))
const picture = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXioAAAAASUVORK5CYII=', 'base64')
// Small MP4 container header for the download/range test, without codec data.
const clip = Buffer.from('00000018667479706d703432000000006d70343269736f6d', 'hex')

async function startWorkbench(t, home) {
  const child = spawn(process.execPath, [entry], {
    windowsHide: true,
    env: { ...process.env, IKUN_HOME: home, IKUN_CONFIG_DIR: home + '/config', IKUN_WORKSPACE: home, IKUN_SKILLS_DIRS: '', IKUN_HOST: '127.0.0.1',
      IKUN_PORT: '0', IKUN_NO_OPEN: '1', IKUN_EMBEDDED: '', IKUN_API_KEY: '', IKUN_IMAGE_API_KEY: '', KLING_API_KEY: '' }
  })
  const closed = once(child, 'close')
  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill()
    await closed
  }
  t.after(stop)
  let output = ''
  const origin = await new Promise((resolveOrigin, reject) => {
    const timeout = setTimeout(() => reject(new Error('工作台启动超时：' + output)), 6000)
    child.stderr.setEncoding('utf8').on('data', (chunk) => { output += chunk })
    child.stdout.setEncoding('utf8').on('data', (chunk) => {
      output += chunk
      const match = /http:\/\/127\.0\.0\.1:\d+/.exec(output)
      if (match) {
        clearTimeout(timeout)
        resolveOrigin(match[0])
      }
    })
    closed.then(() => {
      clearTimeout(timeout)
      reject(new Error('工作台启动失败：' + output))
    }, reject)
  })
  return { origin, stop }
}

async function api(origin, path, { method = 'GET', body, status = 200 } = {}) {
  const response = await fetch(origin + path, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8000)
  })
  const data = await response.json()
  assert.equal(response.status, status, path + ' ' + JSON.stringify(data))
  return data
}

async function startProviders(t) {
  const requests = []
  let polling = 0
  const fixture = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const raw = Buffer.concat(chunks)
    const call = { path: req.url, method: req.method, auth: req.headers.authorization, type: req.headers['content-type'], raw }
    requests.push(call)
    const reply = (data) => {
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify(data))
    }
    if (req.url.endsWith('/images/generations') || req.url.endsWith('/images/edits')) {
      return reply({ data: [{ b64_json: picture.toString('base64') }] })
    }
    if (req.url === '/ark/contents/generations/tasks' && req.method === 'POST') {
      return reply({ id: 'fixture-task' })
    }
    if (req.url === '/ark/contents/generations/tasks/fixture-task') {
      polling += 1
      if (polling === 1) return reply({ status: 'running' })
      await new Promise((done) => setTimeout(done, 50))
      return reply({ status: 'succeeded', content: { video_url: 'http://127.0.0.1:' + fixture.address().port + '/clip.mp4' } })
    }
    if (req.url === '/clip.mp4') {
      res.setHeader('content-type', 'video/mp4')
      return res.end(clip)
    }
    res.statusCode = 404
    return reply({ message: '未预期的模拟请求' })
  })
  fixture.listen(0, '127.0.0.1')
  await once(fixture, 'listening')
  t.after(() => new Promise((done, fail) => {
    fixture.close((err) => err ? fail(err) : done())
    fixture.closeAllConnections()
  }))
  return { origin: 'http://127.0.0.1:' + fixture.address().port, requests }
}



test('开放 API：令牌校验、MCP 握手与工具调用、REST 调用、stdio 桥', { timeout: 30000 }, async (t) => {
  const temp = resolve(tmpdir())
  const home = await mkdtemp(join(temp, 'ikun-openapi-test-'))
  t.after(async () => { await rm(home, { recursive: true, force: true }) })
  const providers = await startProviders(t)
  const app = await startWorkbench(t, home)
  const call = (path, method = 'GET', body) => api(app.origin, '/api' + path, { method, body })
  await call('/connections', 'PUT', { kind: 'image', preset: 'openai-compatible', auth: 'bearer', baseURL: providers.origin + '/one',
    model: 'first-image', apiKey: 'fixture-image-key-1111', setDefault: true })

  const post = (path, body, token) => fetch(app.origin + path, { method: 'POST', body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) } })
  assert.equal((await post('/mcp', { jsonrpc: '2.0', id: 1, method: 'ping' })).status, 403, '未开启时拒绝')
  const config = await call('/open-api', 'PUT', { enabled: true })
  assert.match(config.token, /^ikun_[\w-]{20,}$/)
  assert.ok(config.clients.claudeCode.includes(app.origin + '/mcp'))
  assert.equal((await post('/mcp', { jsonrpc: '2.0', id: 1, method: 'ping' }, 'wrong')).status, 401)

  const rpc = async (id, method, params) => (await (await post('/mcp', { jsonrpc: '2.0', id, method, params }, config.token)).json())
  const init = await rpc(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } })
  assert.equal(init.result.protocolVersion, '2025-06-18')
  assert.equal((await post('/mcp', { jsonrpc: '2.0', method: 'notifications/initialized' }, config.token)).status, 202)
  const names = (await rpc(2, 'tools/list')).result.tools.map((tool) => tool.name)
  for (const name of ['generate_image', 'generate_video', 'chat', 'create_film', 'edit_video']) assert.ok(names.includes(name), name)
  const image = await rpc(3, 'tools/call', { name: 'generate_image', arguments: { prompt: '雨夜霓虹' } })
  assert.equal(image.result.isError, false)
  assert.equal(image.result.structuredContent.status, 'completed')
  const [saved] = image.result.structuredContent.assets
  assert.equal(saved.name, '雨夜霓虹.png')
  assert.ok(saved.url.startsWith(app.origin))
  const missing = await rpc(4, 'tools/call', { name: 'get_task', arguments: { task_id: 'nope' } })
  assert.equal(missing.result.isError, true)
  assert.equal((await rpc(5, 'no/such')).error.code, -32601)

  const listed = await (await post('/api/open/tools/list_assets', { type: 'image' }, config.token)).json()
  assert.equal(listed.assets[0].id, saved.id)
  const functions = await (await fetch(app.origin + '/api/open/tools', { headers: { authorization: 'Bearer ' + config.token } })).json()
  assert.equal(functions.tools[0].type, 'function')

  const port = new URL(app.origin).port
  const bridge = await new Promise((done, fail) => {
    const child = execFile(process.execPath, [entry, '--mcp-stdio', '--home', home, '--port', port], { timeout: 15000, env: { ...process.env, IKUN_EMBEDDED: '' } },
      (error, stdout) => error ? fail(error) : done(stdout))
    child.stdin.end(JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'list_assets', arguments: {} } }) + '\n')
  })
  const reply = JSON.parse(bridge.trim().split('\n').at(-1))
  assert.equal(reply.id, 9)
  assert.equal(reply.result.structuredContent.assets[0].id, saved.id)

  const rotated = await call('/open-api', 'PUT', { regenerate: true })
  assert.notEqual(rotated.token, config.token)
  assert.equal((await post('/mcp', { jsonrpc: '2.0', id: 1, method: 'ping' }, config.token)).status, 401, '旧令牌失效')
})
