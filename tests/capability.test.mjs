// 统一模型列表：按模型能力把网关上的模型归到对话 / 生图 / 生视频，生图生视频直接走同一个网关
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { modelKind, splitByKind } from '../studio-capability.mjs'

const entry = fileURLToPath(new URL('../server.mjs', import.meta.url))
const KEY = 'sk-example-mock-fixture-1'
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(64)])

test('能力探测：按模型名和目录输出模态分类', () => {
  assert.equal(modelKind('gpt-4o'), 'chat')
  assert.equal(modelKind('gpt-image-1'), 'image')
  assert.equal(modelKind('doubao-seedream-4-0'), 'image')
  assert.equal(modelKind('flux.1-dev'), 'image')
  assert.equal(modelKind('sora-2'), 'video')
  assert.equal(modelKind('wan2.2-t2v-plus'), 'video')
  assert.equal(modelKind('kling-v2-master'), 'video')
  assert.equal(modelKind('qwen-vl-max'), 'chat', '看图模型仍是对话')
  assert.equal(modelKind('group/ikun'), 'chat')
  assert.equal(modelKind('mystery', { outputModalities: ['image'] }), 'image', '目录写明输出图片')
  assert.equal(modelKind('image-helper', { outputModalities: ['text'] }), 'chat', '目录写明输出文字时以目录为准')
  const groups = splitByKind({ model: 'group/ikun', extraModels: ['gpt-image-1', 'sora-2'], modelCatalog: [{ id: 'veo-3' }] })
  assert.deepEqual(groups, { chat: ['group/ikun'], image: ['gpt-image-1'], video: ['sora-2', 'veo-3'] })
})

function gateway() {
  const seen = []
  const server = createServer(async (req, res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }
    if (req.headers.authorization !== 'Bearer ' + KEY) return send(401, { error: { message: 'invalid key' } })
    seen.push({ method: req.method, url: req.url, body: raw ? JSON.parse(raw) : null })
    if (req.url === '/v1/models') return send(200, { object: 'list', data: [{ id: 'group/ikun' }, { id: 'gpt-image-1' }, { id: 'sora-2' }] })
    if (req.url === '/v1/chat/completions') return send(200, { choices: [{ message: { role: 'assistant', content: 'ok' }, finish_reason: 'stop' }] })
    if (req.url === '/v1/images/generations') return send(200, { data: [{ b64_json: PNG.toString('base64') }] })
    if (req.url === '/v1/videos' && req.method === 'POST') return send(200, { id: 'vid_1', status: 'queued' })
    if (req.url === '/v1/videos/vid_1') return send(200, { id: 'vid_1', status: 'completed' })
    if (req.url === '/v1/videos/vid_1/content') { res.writeHead(200, { 'content-type': 'video/mp4' }); return res.end(MP4) }
    send(404, { error: { message: 'not found' } })
  })
  return { server, seen }
}

async function startServer(t, home) {
  const child = spawn(process.execPath, [...process.execArgv, entry], {
    windowsHide: true,
    env: { ...process.env, IKUN_HOME: home, IKUN_CONFIG_DIR: home + '/config', IKUN_WORKSPACE: home, IKUN_SKILLS_DIRS: '', IKUN_PORT: '0', IKUN_NO_OPEN: '1', IKUN_EMBEDDED: '', IKUN_API_KEY: '' }
  })
  const closed = once(child, 'close')
  t.after(async () => { if (child.exitCode === null) child.kill(); await closed })
  let output = ''
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('启动超时：' + output)), 8000)
    child.stderr.setEncoding('utf8').on('data', (chunk) => { output += chunk })
    child.stdout.setEncoding('utf8').on('data', (chunk) => {
      output += chunk
      const match = /http:\/\/127\.0\.0\.1:\d+/.exec(output)
      if (match) { clearTimeout(timer); resolve(match[0]) }
    })
  })
}

test('统一模型列表：网关上的生图、生视频模型自动归类并能直接生成', { timeout: 30000 }, async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'ikun-capability-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  const { server, seen } = gateway()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const port = server.address().port
  const base = await startServer(t, home)
  const call = async (path, body) => {
    const response = await fetch(base + '/api' + path, { method: body ? 'POST' : 'GET', headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error || response.status)
    return data
  }
  await call('/connections/gateway', { kind: 'text', baseURL: 'http://127.0.0.1:' + port + '/v1', apiKey: KEY })
  const { models } = await call('/models')
  const of = (type) => models.filter((m) => m.type === type).map((m) => m.model)
  assert.ok(of('chat').includes('group/ikun'))
  assert.ok(!of('chat').includes('gpt-image-1') && !of('chat').includes('sora-2'), '生成模型不进对话列表')
  const image = models.find((m) => m.type === 'image' && m.model === 'gpt-image-1')
  const video = models.find((m) => m.type === 'video' && m.model === 'sora-2')
  assert.ok(image?.derived && image.configured, '生图模型来自网关且可用')
  assert.ok(video?.derived && video.configured, '生视频模型来自网关且可用')
  assert.ok(!JSON.stringify(models).includes(KEY), '列表不含密钥')
  const settings = await call('/settings')
  assert.ok(!settings.connections.image.some((conf) => conf.derived), '设置里的连接列表不出现自动归类的连接')

  const picture = await call('/image', { prompt: '一只猫', connectionId: image.connectionId, model: image.model })
  assert.equal(picture.images.length, 1)
  assert.equal(seen.find((r) => r.url === '/v1/images/generations').body.model, 'gpt-image-1')

  const job = await call('/video', { prompt: '海边日落', connectionId: video.connectionId, model: video.model, duration: 4 })
  assert.equal(seen.find((r) => r.url === '/v1/videos').body.model, 'sora-2')
  const done = await call('/video/status?jobId=' + job.id)
  assert.equal(done.status, 'succeeded', JSON.stringify(done))
})
