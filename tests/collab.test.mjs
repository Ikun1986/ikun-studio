import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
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


const wait = async (check, ms = 10000) => {
  const end = Date.now() + ms
  for (;;) {
    const value = await check()
    if (value) return value
    if (Date.now() > end) throw new Error('等待超时')
    await new Promise((done) => setTimeout(done, 150))
  }
}

test('工具协作：画布结果回写来源策划、生成素材有可读名称、重新生成保留旧画面', { timeout: 30000 }, async (t) => {
  const temp = resolve(tmpdir())
  const home = await mkdtemp(join(temp, 'ikun-collab-test-'))
  t.after(async () => { await rm(home, { recursive: true, force: true }) })
  const providers = await startProviders(t)
  const app = await startWorkbench(t, home)
  const call = (path, method = 'GET', body) => api(app.origin, '/api' + path, { method, body })
  await call('/connections', 'PUT', { kind: 'image', preset: 'openai-compatible', auth: 'bearer', baseURL: providers.origin + '/one',
    model: 'first-image', apiKey: 'fixture-image-key-1111', setDefault: true })

  const plan = await call('/workbench/plans', 'POST', { title: '雨夜', topic: '雨夜的城市' })
  const withShots = await call('/workbench/plans/' + plan.id, 'PATCH', { shots: [{ visual: '霓虹雨街' }, { visual: '撑伞的行人' }] })
  const [first, second] = withShots.shots
  const canvas = await call('/workbench/canvases', 'POST', { title: '雨夜', planId: plan.id })
  assert.equal(canvas.planId, plan.id)
  await call('/workbench/canvases/' + canvas.id, 'PUT', {
    nodes: [
      { id: 'node-text1', type: 'text', x: 0, y: 0, w: 280, h: 200, params: { text: '霓虹雨街' } },
      { id: 'node-gen01', type: 'image-gen', title: '镜头 1', shotId: first.id, x: 320, y: 0, w: 280, h: 300, params: {} }
    ],
    edges: [{ id: 'edge-1', from: 'node-text1', fromPort: 'text', to: 'node-gen01', toPort: 'prompt' }]
  })
  await call('/workbench/canvases/' + canvas.id + '/run', 'POST', {})
  await wait(async () => (await call('/workbench/canvases/' + canvas.id + '/run')).run?.status === 'completed')
  const written = await call('/workbench/plans/' + plan.id)
  assert.ok(written.shots[0].imageAssetId, '画布生成的画面写回了绑定的分镜')
  assert.equal(written.shots[1].imageAssetId, '')
  const assets = (await call('/studio')).assets
  assert.equal(assets.find((a) => a.id === written.shots[0].imageAssetId).name, '雨夜 · 镜头 1.png')

  const old = written.shots[0].imageAssetId
  const queued = await call('/workbench/plans/' + plan.id + '/generate', 'POST', { step: 'image', shotIds: [first.id], overwrite: true })
  assert.equal(queued.queued, 1)
  assert.equal(queued.plan.shots[0].imageAssetId, old, '新结果到达前保留旧画面')
  assert.notEqual(queued.plan.shots[0].image.status, 'ready')
  const done = await wait(async () => {
    const value = await call('/workbench/plans/' + plan.id)
    return value.shots[0].imageAssetId !== old && value.shots[0].image.status === 'ready' ? value : null
  })
  assert.equal(done.shots[0].imageTaskId, '')
  const renamed = (await call('/studio')).assets.find((a) => a.id === done.shots[0].imageAssetId)
  assert.equal(renamed.name, '雨夜 · 镜头 1.png')
  assert.ok(second)
})
