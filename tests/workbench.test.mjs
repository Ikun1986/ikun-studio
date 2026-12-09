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
    signal: AbortSignal.timeout(4000)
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

test('MCP 预设、本地技能导入和 Agent 技能绑定', { timeout: 20000 }, async (t) => {
  const temp = resolve(tmpdir())
  const home = await mkdtemp(join(temp, 'ikun-plaza-test-'))
  t.after(async () => {
    assert.equal(dirname(home), temp)
    await rm(home, { recursive: true, force: true })
  })
  const { origin } = await startWorkbench(t, home)
  const request = (path, method, body, status) => api(origin, path, { method, body, status })
  const { presets } = await request('/api/studio/mcp/presets')
  const vendor = presets.find((preset) => preset.transport === 'sse' && preset.tokenQuery)
  assert.ok(vendor)
  const token = 'fixture-mcp-plaza-secret'
  const input = { name: vendor.name, presetId: vendor.id, transport: vendor.transport, url: vendor.url, tokenQuery: vendor.tokenQuery }
  let saved = await request('/api/studio/mcp', 'PUT', { ...input, token })
  assert.ok(saved.hasToken)
  assert.equal(saved.presetId, vendor.id)
  assert.equal(saved.tokenQuery, vendor.tokenQuery)
  assert.doesNotMatch(JSON.stringify(saved), new RegExp(token))
  saved = await request('/api/studio/mcp', 'PUT', { ...input, id: saved.id })
  assert.ok(saved.hasToken, '同地址和传输方式的编辑应保留密钥')
  saved = await request('/api/studio/mcp', 'PUT', { ...input, id: saved.id, clearToken: true })
  assert.equal(saved.hasToken, false)
  await request('/api/studio/mcp', 'PUT', { ...input, url: vendor.url + '?key=secret-in-url' }, 400)

  const { skills, github, sources } = await request('/api/skills')
  const builtin = skills.find((skill) => skill.source === 'builtin')
  assert.ok(builtin.dir && github.length >= 12 && sources.length >= 7)
  const repositories = new Set(sources.map((source) => source.url))
  assert.equal(new Set(github.map((entry) => entry.id)).size, github.length)
  for (const entry of github) {
    assert.equal(entry.source, 'github')
    assert.ok(repositories.has('https://github.com/' + entry.repo))
    assert.ok(entry.url.startsWith('https://github.com/' + entry.repo + '/blob/') && entry.url.endsWith('/SKILL.md'))
  }
  assert.ok(skills.every((entry) => ['builtin', 'local'].includes(entry.source)))
  assert.match((await request('/api/skills/' + builtin.dir)).content, /description:/)
  const content = '---\nname: fixture-cut\ndescription: 剪辑顺序演练\ncategory: editing\n---\n# 剪辑'
  await request('/api/skills/import', 'POST', { content, dir: '../escape' }, 400)
  const { skill } = await request('/api/skills/import', 'POST', { content })
  assert.equal(skill.source, 'local')
  assert.equal(skill.category, 'editing')
  assert.equal((await request('/api/skills/' + skill.dir)).content, content)
  await request('/api/skills/import', 'POST', { content }, 409)
  const agent = await request('/api/studio/agents', 'PUT', { name: '剪辑助手', skills: [builtin.dir, skill.dir] })
  assert.deepEqual(agent.skills, [builtin.dir, skill.dir])
})

test('多连接的生图、图生视频、任务恢复和本地媒体播放', { timeout: 20000 }, async (t) => {
  const temp = resolve(tmpdir())
  const home = await mkdtemp(join(temp, 'ikun-workbench-test-'))
  t.after(async () => {
    assert.equal(dirname(home), temp)
    await rm(home, { recursive: true, force: true })
  })
  const providers = await startProviders(t)
  let app = await startWorkbench(t, home)
  const connection = async (fields) => (await api(app.origin, '/api/connections', {
    method: 'PUT', body: fields
  })).connection

  const health = await api(app.origin, '/api/health')
  assert.equal(health.app, 'ikun-studio')
  const presets = (await api(app.origin, '/api/settings')).presets
  assert.ok(presets.image['openai-compatible'] && presets.image.gemini)
  assert.ok(presets.video.seedance && presets.video['wan-i2v'] && presets.video.custom)

  const connector = { kind: 'image', preset: 'openai-compatible', auth: 'bearer' }
  const first = await connection({ ...connector, baseURL: providers.origin + '/one', model: 'first-image', apiKey: 'fixture-image-key-1111', setDefault: true })
  const second = await connection({ ...connector, baseURL: providers.origin + '/two', model: 'second-image', apiKey: 'fixture-image-key-2222' })
  const video = await connection({ kind: 'video', preset: 'seedance', baseURL: providers.origin + '/ark', model: 'fixture-video',
    apiKey: 'fixture-video-key-3333', setDefault: true })
  const settings = await api(app.origin, '/api/settings')
  assert.equal(settings.defaults.image, first.id)
  assert.equal(settings.defaults.video, video.id)
  assert.equal(settings.connections.image.find((conf) => conf.id === first.id).apiKey, '••••1111')
  assert.equal(settings.connections.image.find((conf) => conf.id === second.id).apiKey, '••••2222')
  assert.equal(settings.connections.video.find((conf) => conf.id === video.id).apiKey, '••••3333')
  assert.doesNotMatch(JSON.stringify(settings), /fixture-(image|video)-key/)
  await api(app.origin, '/media/settings.json', { status: 404 })

  const { images: [defaultImage] } = await api(app.origin, '/api/image', {
    method: 'POST', body: { prompt: '第一张图', size: '1024x1024' }
  })
  const { images: [reference] } = await api(app.origin, '/api/image', {
    method: 'POST', body: { connectionId: second.id, prompt: '图片编辑', reference: defaultImage.url }
  })
  const [generation, edit] = providers.requests
  assert.equal(generation.path, '/one/images/generations')
  assert.equal(generation.auth, 'Bearer fixture-image-key-1111')
  assert.deepEqual(JSON.parse(generation.raw), { model: 'first-image', prompt: '第一张图', n: 1, size: '1024x1024' })
  assert.equal(edit.path, '/two/images/edits')
  assert.equal(edit.auth, 'Bearer fixture-image-key-2222')
  assert.match(edit.type, /^multipart\/form-data; boundary=/)
  assert.ok(edit.raw.includes('second-image') && edit.raw.includes(picture))
  const servedImage = await fetch(app.origin + reference.url)
  assert.equal(servedImage.headers.get('content-type'), 'image/png')
  assert.deepEqual(Buffer.from(await servedImage.arrayBuffer()), picture)

  const job = await api(app.origin, '/api/video', {
    method: 'POST', body: { connectionId: video.id, prompt: '镜头前移', reference: reference.url, duration: 5, aspect_ratio: '16:9' }
  })
  assert.equal(job.status, 'submitted')
  assert.equal(job.connectionId, video.id)
  assert.equal(job.taskId, 'fixture-task')
  const submission = providers.requests[2]
  assert.equal(submission.auth, 'Bearer fixture-video-key-3333')
  const upstream = JSON.parse(submission.raw)
  assert.equal(upstream.model, 'fixture-video')
  assert.equal(upstream.ratio, '16:9')
  assert.equal(upstream.content[1].role, 'first_frame')
  assert.equal(upstream.content[1].image_url.url, 'data:image/png;base64,' + picture.toString('base64'))
  const statusPath = '/api/video/status?jobId=' + job.id
  assert.equal((await api(app.origin, statusPath)).status, 'processing')

  await app.stop()
  app = await startWorkbench(t, home)
  assert.equal((await api(app.origin, '/api/jobs')).jobs.find((item) => item.id === job.id).status, 'processing')
  const [finished, sameJob] = await Promise.all([api(app.origin, statusPath), api(app.origin, statusPath)])
  assert.equal(finished.status, 'succeeded')
  assert.equal(finished.videoUrl, sameJob.videoUrl)
  assert.equal((await api(app.origin, '/api/gallery')).videos[0].url, finished.videoUrl)
  const queries = providers.requests.filter((call) => call.path.endsWith('/fixture-task'))
  assert.equal(queries.length, 2)
  assert.ok(queries.every((call) => call.method === 'GET' && call.auth === 'Bearer fixture-video-key-3333'))
  assert.equal(providers.requests.find((call) => call.path === '/clip.mp4').auth, undefined)

  const range = await fetch(app.origin + finished.videoUrl, { headers: { range: 'bytes=4-7' } })
  assert.equal(range.status, 206)
  assert.equal(range.headers.get('content-range'), 'bytes 4-7/' + clip.length)
  assert.equal(range.headers.get('content-type'), 'video/mp4')
  assert.equal(await range.text(), 'ftyp')
  const wholeClip = await fetch(app.origin + finished.videoUrl)
  assert.deepEqual(Buffer.from(await wholeClip.arrayBuffer()), clip)
  await app.stop()
})
