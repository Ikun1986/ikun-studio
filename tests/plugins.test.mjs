import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm, mkdir, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const entry = fileURLToPath(new URL('../server.mjs', import.meta.url))
const picture = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXioAAAAASUVORK5CYII=', 'base64')
// Small MP4 container header for the download/range test, without codec data.
const clip = Buffer.from('00000018667479706d703432000000006d70343269736f6d', 'hex')

async function startWorkbench(t, home, extraEnv = {}) {
  const child = spawn(process.execPath, [entry], {
    windowsHide: true,
    env: { ...process.env, IKUN_HOME: home, IKUN_CONFIG_DIR: home + '/config', IKUN_WORKSPACE: home, IKUN_SKILLS_DIRS: '', IKUN_HOST: '127.0.0.1',
      IKUN_PORT: '0', IKUN_NO_OPEN: '1', IKUN_EMBEDDED: '', ...extraEnv, IKUN_API_KEY: '', IKUN_IMAGE_API_KEY: '', KLING_API_KEY: '' }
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



test('插件：剪映草稿、达芬奇时间线与字幕、自定义插件，并通过开放 API 调用', { timeout: 30000 }, async (t) => {
  const temp = resolve(tmpdir())
  const home = await mkdtemp(join(temp, 'ikun-plugins-test-'))
  t.after(async () => { await rm(home, { recursive: true, force: true }) })
  const drafts = join(home, 'local', 'JianyingPro', 'User Data', 'Projects', 'com.lveditor.draft')
  await mkdir(drafts, { recursive: true })
  const app = await startWorkbench(t, home, { LOCALAPPDATA: join(home, 'local') })
  const call = (path, method = 'GET', body) => api(app.origin, '/api' + path, { method, body })
  const upload = async (name, bytes) => (await fetch(app.origin + '/api/workbench/import?name=' + encodeURIComponent(name), { method: 'POST', body: bytes,
    headers: { 'content-type': 'application/octet-stream' } })).json()
  const first = await upload('第一镜.png', picture)
  const second = await upload('第二镜.png', picture)

  const status = await call('/plugins')
  assert.deepEqual(status.builtin.map((p) => p.id), ['jianying', 'davinci', 'blender'])
  assert.equal(status.detected.jianyingDrafts, drafts, '自动找到剪映草稿文件夹')

  const clips = [{ asset_id: first.id, duration: 2, caption: '你好' }, { asset_id: second.id, duration: 3, caption: '再见' }]
  const draft = await call('/plugins/tools/jianying_export', 'POST', { clips, name: '测试草稿', size: '9:16' })
  assert.equal(draft.folder, join(drafts, '测试草稿'))
  const content = JSON.parse(await readFile(join(draft.folder, 'draft_content.json'), 'utf8'))
  const meta = JSON.parse(await readFile(join(draft.folder, 'draft_meta_info.json'), 'utf8'))
  assert.equal(meta.draft_name, '测试草稿')
  assert.deepEqual(content.canvas_config, { height: 1920, ratio: 'original', width: 1080 })
  assert.equal(content.duration, 5000000)
  assert.deepEqual(content.tracks.map((track) => track.type), ['video', 'text'])
  const [video, text] = content.tracks
  assert.deepEqual(video.segments.map((s) => s.target_timerange), [{ start: 0, duration: 2000000 }, { start: 2000000, duration: 3000000 }])
  assert.equal(content.materials.videos[0].type, 'photo')
  assert.ok(content.materials.videos[0].path.endsWith('.png'))
  assert.equal(video.segments[0].material_id, content.materials.videos[0].id)
  assert.ok(content.materials.speeds.some((speed) => speed.id === video.segments[0].extra_material_refs[0]))
  assert.equal(JSON.parse(content.materials.texts[1].content).text, '再见')
  assert.equal(text.segments[1].render_index, 1)

  const timeline = await call('/plugins/tools/davinci_export', 'POST', { clips, name: '达芬奇' })
  const fcpxml = await readFile(timeline.fcpxml, 'utf8')
  assert.match(fcpxml, /<fcpxml version="1.9">/)
  assert.equal((fcpxml.match(/<video ref=/g) || []).length, 2)
  assert.match(fcpxml, /offset="60\/30s" start="0\/30s" duration="90\/30s"/)
  assert.match(await readFile(timeline.srt, 'utf8'), /00:00:02,000 --> 00:00:05,000\r\n再见/)

  // 自定义插件：默认不启用，开启后可以调用
  let plugins = await call('/plugins/example', 'POST')
  assert.equal(plugins.custom[0].id, 'hello')
  assert.equal(plugins.custom[0].enabled, false)
  await api(app.origin, '/api/plugins/tools/plugin_hello_echo', { method: 'POST', body: { text: 'hi' }, status: 404 })
  plugins = await call('/plugins', 'PUT', { enabled: { hello: true } })
  const echoed = await call('/plugins/tools/plugin_hello_echo', 'POST', { text: '你好插件' })
  assert.equal(await readFile(echoed.file, 'utf8'), '你好插件')

  // 开放 API 里也能看到并调用插件工具
  const config = await call('/open-api', 'PUT', { enabled: true })
  const rpc = async (method, params) => (await (await fetch(app.origin + '/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + config.token } })).json()).result
  const names = (await rpc('tools/list')).tools.map((tool) => tool.name)
  for (const name of ['jianying_export', 'davinci_export', 'blender_render', 'plugin_hello_echo']) assert.ok(names.includes(name), name)
  const viaMcp = await rpc('tools/call', { name: 'jianying_export', arguments: { clips: clips.slice(0, 1), name: '测试草稿' } })
  assert.equal(viaMcp.isError, false)
  assert.notEqual(viaMcp.structuredContent.folder, draft.folder, '同名草稿不覆盖')
  const blender = await rpc('tools/call', { name: 'blender_render', arguments: { blend_file: join(home, 'missing.blend') } })
  assert.equal(blender.isError, true)

  await call('/plugins', 'PUT', { enabled: { jianying: false } })
  assert.ok(!(await rpc('tools/list')).tools.some((tool) => tool.name === 'jianying_export'), '停用后不再开放')
})
