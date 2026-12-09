// 流水线 + 配音 + 语音识别：用模拟的 OpenAI 兼容服务跑完「图文快剪」：脚本分镜 → 检查点 → 生图 → 检查点 → 配音 → 合成（真的调用 FFmpeg）
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { cleanTemplate, DEFAULT_PIPELINES } from '../studio-pipelines.mjs'
import { splitSegments, segmentsToSrt } from '../studio-audio.mjs'

const entry = fileURLToPath(new URL('../server.mjs', import.meta.url))
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0

test('流水线模板：默认模板都合法；第一个阶段必须是 plan；阶段类型校验', () => {
  for (const t of DEFAULT_PIPELINES) assert.equal(cleanTemplate(t).stages.length, t.stages.length)
  assert.throws(() => cleanTemplate({ id: 'x', stages: [{ type: 'image' }] }), /第一个阶段必须是 plan/)
  assert.throws(() => cleanTemplate({ id: 'x', stages: [{ type: 'plan' }, { type: 'dance' }] }), /type 必须是/)
  const t = cleanTemplate({ id: 'a b', stages: [{ type: 'plan' }, { type: 'video', useReference: false, parameters: { duration: 5 } }] })
  assert.equal(t.id, 'a-b')
  assert.equal(t.stages[1].useReference, false)
})

test('字幕切分：长句按标点切短，时间按字数分配', () => {
  const out = splitSegments([{ start: 0, end: 6, text: '今天我们去海边，看日落，然后回家吃饭。' }], 8)
  assert.ok(out.length >= 2)
  assert.equal(out[0].start, 0)
  assert.equal(out.at(-1).end, 6)
  assert.match(segmentsToSrt(out), /^1\n00:00:00,000 --> /)
})

test('流水线：图文快剪全程跑通，检查点等待确认，配音进成片', { timeout: 90000, skip: !hasFfmpeg && '没有 FFmpeg' }, async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'ikun-pipe-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  const png = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=blue:size=320x568', '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'png', '-'], { maxBuffer: 1 << 24 }).stdout
  const mp3 = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=500:duration=2.5', '-f', 'mp3', '-'], { maxBuffer: 1 << 24 }).stdout
  assert.ok(png.length > 100 && mp3.length > 100)
  const calls = { speech: [], transcribe: 0, chat: [], images: [] }
  const mock = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const raw = Buffer.concat(chunks)
    const send = (body) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }
    if (req.url === '/v1/chat/completions') {
      const body = JSON.parse(raw)
      calls.chat.push(JSON.stringify(body.messages))
      const content = JSON.stringify({ title: '海边', hook: '看海', script: '我们去海边。', tags: ['海'], shots: [
        { visual: '蓝色的海', camera: '远景', dialogue: '这是大海。', duration: 2 }, { visual: '金色沙滩', camera: '近景', dialogue: '这是沙滩。', duration: 2 }] })
      if (body.stream) { res.writeHead(200, { 'content-type': 'text/event-stream' }); res.end('data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\n\ndata: ' + JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] }) + '\n\ndata: [DONE]\n\n'); return }
      return send({ choices: [{ message: { content }, finish_reason: 'stop' }] })
    }
    if (req.url === '/v1/images/generations') calls.images.push(JSON.parse(raw).prompt)
    if (req.url === '/v1/images/generations') return send({ data: [{ b64_json: png.toString('base64') }] })
    if (req.url === '/v1/audio/speech') { calls.speech.push(JSON.parse(raw)); res.writeHead(200, { 'content-type': 'audio/mpeg' }); return res.end(mp3) }
    if (req.url === '/v1/audio/transcriptions') { calls.transcribe++; return send({ text: '你好世界，测试字幕。', duration: 2.5, segments: [{ start: 0, end: 2.5, text: '你好世界，测试字幕。' }] }) }
    res.writeHead(404).end('{}')
  })
  mock.listen(0, '127.0.0.1')
  await once(mock, 'listening')
  t.after(() => new Promise((resolve) => mock.close(resolve)))
  const origin = 'http://127.0.0.1:' + mock.address().port
  const child = spawn(process.execPath, [...process.execArgv, entry], { windowsHide: true,
    env: { ...process.env, IKUN_HOME: home, IKUN_CONFIG_DIR: join(home, 'config'), IKUN_WORKSPACE: home, IKUN_SKILLS_DIRS: '', IKUN_PORT: '0', IKUN_NO_OPEN: '1', IKUN_EMBEDDED: '', IKUN_API_KEY: '' } })
  const closed = once(child, 'close')
  t.after(async () => { if (child.exitCode === null) child.kill(); await closed })
  let output = ''
  const base = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('启动超时：' + output)), 8000)
    child.stderr.setEncoding('utf8').on('data', (chunk) => { output += chunk })
    child.stdout.setEncoding('utf8').on('data', (chunk) => { output += chunk; const m = /http:\/\/127\.0\.0\.1:\d+/.exec(output); if (m) { clearTimeout(timer); resolve(m[0]) } })
  })
  const api = async (path, method = 'GET', body) => {
    const response = await fetch(base + '/api' + path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
    const data = await response.json()
    if (!response.ok) throw new Error(path + ' ' + response.status + ' ' + (data.error || ''))
    return data
  }
  const text = (await api('/connections', 'PUT', { kind: 'text', name: 'mock-text', preset: 'openai-compatible', baseURL: origin + '/v1', model: 'mock-chat', auth: 'none', setDefault: true })).connection
  await api('/connections', 'PUT', { kind: 'image', name: 'mock-image', preset: 'openai-compatible', baseURL: origin + '/v1', model: 'mock-image', auth: 'none', setDefault: true })
  await api('/audio', 'PUT', { tts: { connectionId: text.id, model: 'tts-1', voice: 'nova' } })
  await api('/budget', 'PUT', { mode: 'observe', prices: [{ match: 'mock-image', kind: 'image', unit: 'image', price: 0.1 }, { match: 'tts-1', kind: 'audio', unit: 'kchar', price: 1 }] })

  const list = await api('/pipelines')
  assert.deepEqual(list.templates.map((x) => x.id).sort(), ['ai-short', 'image-slideshow', 'text-to-video'])
  const estimate = await api('/pipelines/estimate', 'POST', { templateId: 'image-slideshow', shots: 2 })
  assert.equal(estimate.total, 0.2)

  const hero = await api('/workbench/library', 'PUT', { kind: 'character', name: '小蓝', description: '蓝色短发的小女孩，穿黄色雨衣' })
  let run = await api('/pipelines/runs', 'POST', { templateId: 'image-slideshow', idea: '去海边', shots: 2, characterIds: [hero.id] })
  const wait = async (check, label) => {
    for (let i = 0; i < 200; i++) {
      run = (await api('/pipelines')).runs.find((r) => r.id === run.id)
      if (check(run)) return run
      if (run.status === 'failed') throw new Error(label + ' 失败：' + JSON.stringify(run.stages))
      await new Promise((resolve) => setTimeout(resolve, 200))
    }
    throw new Error(label + ' 超时：' + JSON.stringify(run))
  }
  await wait((r) => r.status === 'waiting' && r.stageIndex === 0, '脚本分镜')
  assert.ok(run.planId)
  assert.ok(calls.chat.some((text) => text.includes('蓝色短发的小女孩')), '写分镜时带上了固定角色')
  assert.deepEqual((await api('/workbench/plans/' + run.planId)).characters.map((c) => c.name), ['小蓝'])
  await api('/pipelines/runs/' + run.id + '/continue', 'POST', {})
  await wait((r) => r.status === 'waiting' && r.stageIndex === 1, '生图')
  assert.ok(calls.images.length === 2 && calls.images.every((prompt) => prompt.includes('小蓝的外观：蓝色短发的小女孩')), '每个镜头的生图提示词都带上角色外观')
  await api('/pipelines/runs/' + run.id + '/continue', 'POST', {})
  await wait((r) => r.status === 'completed', '配音与合成')
  assert.equal(calls.speech.length, 2)
  assert.equal(calls.speech[0].voice, 'nova')
  assert.ok(run.finalAssetId, '成片已登记为素材')
  const plan = await api('/workbench/plans/' + run.planId)
  assert.ok(plan.shots.every((shot) => shot.voiceAssetId), '每个镜头都有配音')
  const budget = await api('/budget')
  assert.ok(budget.spent > 0.2, '生图和配音都记了账：' + budget.spent)

  // 语音识别：对成片识别字幕
  const asr = await api('/audio/transcribe', 'POST', { assetId: run.finalAssetId })
  assert.equal(calls.transcribe, 1)
  assert.ok(asr.segments.length >= 1)
  assert.match(asr.srt, /你好世界/)

  // 剪辑台多轨导出：转场 + 文字轨 + 音频轨 + 识别出的字幕
  const shots = plan.shots
  const render = await api('/workbench/renders', 'POST', { name: '多轨', size: '9:16-720', captions: { enabled: true },
    clips: [{ assetId: shots[0].imageAssetId, duration: 2, transition: 'dissolve', transitionDuration: 0.5, cues: asr.segments }, { assetId: shots[1].imageAssetId, duration: 2 }],
    texts: [{ text: '片头', at: 0, duration: 1.5, position: 'top' }], audio: [{ assetId: shots[0].voiceAssetId, at: 0.5, volume: 0.9 }] })
  let done
  for (let i = 0; i < 150; i++) {
    done = (await api('/workbench')).renders.find((r) => r.id === render.id)
    if (!['queued', 'running'].includes(done.status)) break
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  assert.equal(done.status, 'completed', JSON.stringify(done))
  assert.ok(Math.abs(done.duration - 3.5) < 0.05, '2 + 2 - 0.5 的转场：' + done.duration)
})
