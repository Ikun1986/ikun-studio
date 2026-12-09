import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, rm, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { buildRender, captionCues, findFfmpeg } from '../studio-media.mjs'
import { createWorkbench, parseModelJson } from '../studio-workbench.mjs'

const entry = fileURLToPath(new URL('../server.mjs', import.meta.url))
const ffmpeg = findFfmpeg({})

test('渲染参数：拼接、补静音、模糊背景、字幕与配乐', () => {
  const built = buildRender({
    clips: [
      { path: 'a.mp4', kind: 'video', start: 1, length: 2.5, hasAudio: true, caption: '第一句。第二句很长很长很长很长很长很长很长很长！' },
      { path: 'b.png', kind: 'image', length: 2, caption: '' },
      { path: 'c.mp4', kind: 'video', start: 0, length: 3, hasAudio: false }
    ],
    width: 1080, height: 1920, fps: 30, fit: 'blur', crf: 20, captions: { enabled: true, size: 'large', position: 'top' },
    bgm: { path: 'm.mp3', volume: 0.4 }, output: 'out.mp4'
  })
  const graph = built.args[built.args.indexOf('-filter_complex') + 1]
  assert.equal(built.duration, 7.5)
  assert.match(graph, /concat=n=3:v=1:a=1/)
  assert.match(graph, /boxblur/)
  assert.match(graph, /subtitles=filename=captions\.ass/)
  assert.match(built.files[0].content, /^Style: Caption,[^\n]*,8,\d+,\d+,\d+,1$/m, '字幕在顶部')
  assert.match(graph, /amix=inputs=2/)
  assert.equal(built.args.filter((arg) => arg.startsWith('anullsrc')).length, 2, '图片和无音轨视频都要补静音')
  assert.deepEqual(built.args.slice(built.args.indexOf('-ss'), built.args.indexOf('-ss') + 4), ['-ss', '1', '-t', '2.5'])
  assert.equal(built.files[0].name, 'captions.ass')
  assert.equal(built.files[1].name, 'captions.srt')
  assert.match(built.files[1].content, /^1\n00:00:00,000 --> /)
  assert.throws(() => buildRender({ clips: [], width: 100, height: 100, output: 'x' }), /至少/)
  assert.throws(() => buildRender({ clips: [{ path: 'a', kind: 'video', length: 1 }], width: 100, height: 100, fit: 'zoom', output: 'x' }), /适配/)
})

test('渲染参数：转场重叠、音频轨延迟、文字轨样式', () => {
  const built = buildRender({
    clips: [
      { path: 'a.mp4', kind: 'video', start: 0, length: 3, hasAudio: true, transition: { type: 'fade', duration: 0.5 } },
      { path: 'b.png', kind: 'image', length: 2, caption: '第二段', transition: { type: 'bogus' } },
      { path: 'c.mp4', kind: 'video', start: 0, length: 2, hasAudio: false }
    ],
    width: 1920, height: 1080, captions: { enabled: true }, audioTracks: [{ path: 'v.mp3', at: 1.25, volume: 0.8 }],
    overlays: [{ text: '片头标题', start: 0, end: 2, position: 'middle', size: 'large' }], bgm: { path: 'm.mp3' }, output: 'out.mp4'
  })
  const graph = built.args[built.args.indexOf('-filter_complex') + 1]
  assert.equal(built.duration, 6.5, '3 + 2 + 2 - 0.5 的转场重叠')
  assert.match(graph, /xfade=transition=fade:duration=0\.5:offset=2\.5/)
  assert.match(graph, /acrossfade=d=0\.5/)
  assert.match(graph, /\[v1\]\[v2\]|\[vx1\]\[v2\]concat=n=2:v=1:a=0/, '无效转场按直接拼接')
  assert.match(graph, /adelay=1250\|1250/)
  assert.match(graph, /sidechaincompress/, '有配音时背景音乐让位')
  const ass = built.files.find((f) => f.name === 'captions.ass').content
  assert.match(ass, /Dialogue: 0,0:00:02\.50,0:00:04\.50,Caption,,0,0,0,,第二段/, '字幕从第二个片段的实际起点开始')
  assert.match(ass, /Dialogue: 0,0:00:00\.00,0:00:02\.00,T_middle_large,,0,0,0,,片头标题/)
  assert.ok(!buildRender({ clips: [{ path: 'a', kind: 'image', length: 2, transition: { type: 'fade' } }, { path: 'b', kind: 'image', length: 2 }], width: 100, height: 100, xfade: false, output: 'x' }).args.join(' ').includes('xfade'), 'FFmpeg 不支持 xfade 时不用转场')
})

test('字幕分段覆盖完整片段时长', () => {
  const cues = captionCues('早上好。今天去露营！带上帐篷和咖啡。', 10, 6, 8)
  assert.ok(cues.length >= 2)
  assert.equal(cues[0].start, 10)
  assert.ok(Math.abs(cues.at(-1).end - 16) < 1e-9)
  assert.deepEqual(captionCues('', 0, 3), [])
})

test('模型 JSON 解析兼容代码块和思考标签', () => {
  assert.deepEqual(parseModelJson('<think>想一想 {x}</think>好的：\n```json\n{"a":1}\n```'), { a: 1 })
  assert.deepEqual(parseModelJson('前言 {"shots":[{"visual":"v"}]} 后记'), { shots: [{ visual: 'v' }] })
  assert.throws(() => parseModelJson('没有 JSON'), /JSON/)
})

function fakeStudio() {
  const assets = [
    { id: 'img-aaaaaa', mime: 'image/png', name: 'a.png' },
    { id: 'vid-bbbbbb', mime: 'video/mp4', name: 'b.mp4' },
    { id: 'aud-cccccc', mime: 'audio/mpeg', name: 'c.mp3' }
  ]
  const tasks = []
  const sent = []
  let n = 0
  return {
    sent, tasks, assets,
    asset(id) { const row = assets.find((a) => a.id === id); if (!row) throw Object.assign(new Error('素材不存在'), { code: 404 }); return row },
    projectId(id) { if (id !== 'project-1') throw Object.assign(new Error('项目不存在'), { code: 404 }); return id },
    lookup: () => ({ tasks, assets }),
    createConversation: (body) => ({ id: 'conv-' + (++n), ...body }),
    hasConversation: (id) => id.startsWith('conv-'),
    send(conversationId, body) {
      if (body.connectionId === 'broken') throw Object.assign(new Error('请先为所选模型连接配置凭据或地址'), { code: 400 })
      const task = { id: 'task-' + (++n) + '-xxxxxx', status: 'queued', conversationId }
      tasks.push(task)
      sent.push({ conversationId, ...body })
      return { task }
    },
    registerFile: (fields) => { const row = { id: 'new-' + (++n) + '-xxxxx', ...fields }; assets.unshift(row); return row }
  }
}

test('AI 短片流水线：生成分镜、逐镜提交、结果回填与合成', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'ikun-wb-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  const studio = fakeStudio()
  let saved = null
  const prompts = []
  const workbench = createWorkbench({
    read: () => saved, save: (value) => { saved = structuredClone(value) }, newId: (() => { let i = 0; return () => 'id-' + String(++i).padStart(6, '0') })(),
    studio, assetPath: () => undefined, dirs: { videos: join(home, 'v'), images: join(home, 'i'), attachments: join(home, 'a'), temp: join(home, 't') },
    language: async ({ messages, connectionId }) => {
      prompts.push(messages.at(-1).content)
      assert.equal(connectionId, 'text-1')
      return '```json\n{"title":"橘猫便利店","hook":"凌晨两点","script":"旁白","tags":["#猫"],"shots":[{"visual":"雨夜便利店","camera":"推近","dialogue":"第一句。","duration":4},{"visual":"外星人进门","dialogue":"第二句"},{"camera":"没有画面描述的镜头"}]}\n```'
    }
  })
  await assert.rejects(workbench.createFilm({ idea: '' }), /一句话/)
  const plan = await workbench.createFilm({ idea: '橘猫在便利店遇到外星人', platform: 'xiaohongshu', count: 3, style: '皮克斯', connectionId: 'text-1' })
  assert.match(prompts[0], /小红书/)
  assert.match(prompts[0], /皮克斯/)
  assert.equal(plan.origin, 'pipeline')
  assert.equal(plan.stage, 'storyboard')
  assert.equal(plan.title, '橘猫便利店')
  assert.deepEqual(plan.tags, ['猫'])
  assert.equal(plan.shots.length, 2, '没有画面描述的镜头被过滤')
  assert.equal(plan.platformInfo.ratio, '3:4')

  const images = workbench.generate(plan.id, { step: 'image', connectionId: 'img-1', model: 'kolors', parameters: { size: '768x1024' } })
  assert.equal(images.queued, 2)
  assert.equal(studio.sent[0].mode, 'image')
  assert.match(studio.sent[0].text, /风格：皮克斯/)
  assert.match(studio.sent[0].text, /3:4/)
  assert.equal(images.plan.stage, 'production')
  assert.equal(images.plan.shots[0].image.status, 'queued')
  assert.equal(workbench.generate(plan.id, { step: 'image' }).skipped, 2, '正在生成的分镜不重复提交')

  const videosEarly = workbench.generate(plan.id, { step: 'video', connectionId: 'vid-1' })
  assert.equal(videosEarly.queued, 0)
  assert.equal(videosEarly.errors.length, 2, '没有画面时不能图生视频')

  studio.tasks[0].status = 'completed'
  studio.assets.push({ id: 'gen-image-1', mime: 'image/png', taskId: studio.tasks[0].id })
  studio.tasks[1].status = 'failed'
  studio.tasks[1].error = '额度不足'
  const resolved = workbench.getPlan(plan.id)
  assert.equal(resolved.shots[0].imageAssetId, 'gen-image-1')
  assert.equal(resolved.shots[0].image.status, 'ready')
  assert.equal(resolved.shots[1].image.status, 'failed')
  assert.equal(resolved.shots[1].image.error, '额度不足')

  const videos = workbench.generate(plan.id, { step: 'video', connectionId: 'vid-1', parameters: { duration: 5 } })
  assert.equal(videos.queued, 1)
  assert.deepEqual(studio.sent.at(-1).assetIds, ['gen-image-1'])
  assert.equal(studio.sent.at(-1).conversationId, studio.sent[0].conversationId, '同一个短片复用一个对话')
  const broken = workbench.generate(plan.id, { step: 'image', connectionId: 'broken', shotIds: [resolved.shots[1].id], overwrite: true })
  assert.match(broken.errors[0].error, /凭据/)

  const updated = workbench.updatePlan(plan.id, { shots: [{ id: resolved.shots[1].id, imageAssetId: 'img-aaaaaa' }, { id: resolved.shots[0].id }] })
  assert.equal(updated.shots[0].imageAssetId, 'img-aaaaaa', '手动选素材覆盖任务结果')
  assert.equal(updated.shots[0].imageTaskId, '')
  assert.equal(updated.shots[1].visual, '雨夜便利店', '未提交的字段保留原值')

  const render = workbench.compose(plan.id, { fit: 'pad', captions: { enabled: true }, bgm: { assetId: 'aud-cccccc', volume: 0.3 } })
  assert.equal(render.status, 'queued')
  assert.equal(render.size, '3:4')
  assert.equal(saved.renders[0].spec.clips.length, 2)
  assert.equal(saved.renders[0].spec.clips[0].kind, 'image')
  assert.equal(saved.renders[0].spec.clips[0].caption, '第二句')
  assert.equal(saved.renders[0].spec.bgm.volume, 0.3)
  assert.throws(() => workbench.createRender({ clips: [{ assetId: 'aud-cccccc' }] }), /不是图片或视频/)
  assert.throws(() => workbench.createRender({ clips: [{ assetId: 'vid-bbbbbb', start: 5, end: 4 }] }), /出点/)
  assert.throws(() => workbench.createRender({ clips: [{ assetId: 'vid-bbbbbb' }], projectId: 'nope' }), /项目不存在/)

  const titles = workbench.aiPlan(plan.id, { action: 'unknown' })
  await assert.rejects(titles, /未知/)
})

test('画布只保存合法节点和连线', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'ikun-canvas-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  let saved = null
  const workbench = createWorkbench({
    read: () => saved, save: (value) => { saved = structuredClone(value) }, newId: (() => { let i = 0; return () => 'gen-' + String(++i).padStart(6, '0') })(),
    studio: fakeStudio(), assetPath: () => undefined, language: async () => '', dirs: { videos: join(home, 'v'), images: join(home, 'i'), attachments: join(home, 'a'), temp: join(home, 't') }
  })
  const canvas = workbench.createCanvas({ title: '灵感' })
  const next = workbench.saveCanvas(canvas.id, {
    nodes: [
      { id: 'note-aaaaaa', type: 'note', x: 1e9, y: '20', w: 5, text: 'x'.repeat(5000), color: 'yellow' },
      { id: 'note-aaaaaa', type: 'note', x: 0, y: 0 },
      { id: 'bad-node-1', type: 'script', x: 0, y: 0 },
      { id: 'asset-bbbbbb', type: 'asset', x: 10, y: 10, assetId: 'img-aaaaaa', color: 'red' }
    ],
    edges: [{ from: 'note-aaaaaa', to: 'asset-bbbbbb' }, { from: 'note-aaaaaa', to: 'missing' }, { from: 'note-aaaaaa', to: 'note-aaaaaa' }],
    viewport: { x: 5, y: 6, zoom: 20 }
  })
  assert.equal(next.nodes.length, 2)
  assert.equal(next.nodes[0].x, 1e6)
  assert.equal(next.nodes[0].w, 60)
  assert.equal(next.nodes[0].text.length, 4000)
  assert.equal(next.nodes[1].color, undefined)
  assert.equal(next.edges.length, 1)
  assert.equal(next.viewport.zoom, 4)
  const pruned = workbench.saveCanvas(canvas.id, { nodes: [next.nodes[1]] })
  assert.equal(pruned.edges.length, 0, '删除节点时同步删除连线')
  assert.equal(workbench.summary().canvases[0].nodes, 1)
  workbench.deleteCanvas(canvas.id)
  assert.throws(() => workbench.getCanvas(canvas.id), /不存在/)
})

async function startWorkbench(t, home) {
  const child = spawn(process.execPath, [entry], {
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

test('剪辑台真实 FFmpeg：流式导入、探测、截帧、提取音频、导出与删除', { skip: !ffmpeg.available && '本机没有 FFmpeg' }, async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'ikun-edit-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  const make = (name, args) => {
    const out = join(home, name)
    const result = spawnSync(ffmpeg.path, ['-hide_banner', '-loglevel', 'error', '-y', ...args, out])
    assert.equal(result.status, 0, String(result.stderr))
    return out
  }
  const clip = make('clip.mp4', ['-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '3', '-c:v', ffmpeg.encoder || 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest'])
  const silent = make('silent.mp4', ['-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=24', '-t', '2', '-c:v', ffmpeg.encoder || 'libx264', '-pix_fmt', 'yuv420p'])
  const music = make('music.wav', ['-f', 'lavfi', '-i', 'sine=frequency=220', '-t', '4'])
  const origin = await startWorkbench(t, home)
  const api = async (path, { method = 'GET', body, status = 200 } = {}) => {
    const response = await fetch(origin + path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
    const data = await response.json()
    assert.equal(response.status, status, path + ' ' + JSON.stringify(data))
    return data
  }
  const upload = async (file, name, status = 200) => {
    const response = await fetch(origin + '/api/workbench/import?name=' + encodeURIComponent(name), { method: 'POST', body: await readFile(file) })
    const data = await response.json()
    assert.equal(response.status, status, JSON.stringify(data))
    return data
  }
  assert.equal((await api('/api/workbench')).ffmpeg.available, true)
  const video = await upload(clip, '我的 vlog.mp4')
  assert.equal(video.mime, 'video/mp4')
  assert.match(video.url, /^\/media\/videos\/import-/)
  const second = await upload(silent, 'silent.mp4')
  const audio = await upload(music, 'bgm.wav')
  assert.equal(audio.mime, 'audio/wav')
  await upload(clip, 'evil.exe', 415)

  const probe = await api('/api/workbench/assets/' + video.id + '/probe')
  assert.equal(probe.width, 640)
  assert.equal(probe.hasAudio, true)
  assert.ok(Math.abs(probe.duration - 3) < 0.2)
  const frame = await api('/api/workbench/frame', { method: 'POST', body: { assetId: video.id, time: 1.2 } })
  assert.equal(frame.mime, 'image/jpeg')
  await api('/api/workbench/frame', { method: 'POST', body: { assetId: video.id, time: 30 }, status: 422 })
  const extracted = await api('/api/workbench/audio', { method: 'POST', body: { assetId: video.id } })
  assert.equal(extracted.mime, 'audio/mp4')
  await api('/api/workbench/audio', { method: 'POST', body: { assetId: second.id }, status: 422 })

  const render = await api('/api/workbench/renders', { method: 'POST', body: {
    name: '成片', size: '9:16-720', fit: 'blur', quality: 'small', captions: { enabled: true },
    clips: [{ assetId: video.id, start: 0.5, end: 2.5, caption: '你好。世界！' }, { assetId: frame.id, duration: 1 }, { assetId: second.id, end: 99 }],
    bgm: { assetId: audio.id, volume: 0.4 }
  } })
  let done
  for (let i = 0; i < 120; i++) {
    done = (await api('/api/workbench')).renders.find((row) => row.id === render.id)
    if (!['queued', 'running'].includes(done.status)) break
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  assert.equal(done.status, 'completed', done.error)
  const output = (await api('/api/studio')).assets.find((row) => row.id === done.outputAssetId)
  assert.equal(output.source, 'edit')
  const info = await api('/api/workbench/assets/' + output.id + '/probe')
  assert.equal(info.width, 720)
  assert.equal(info.height, 1280)
  assert.equal(info.hasAudio, true)
  assert.ok(Math.abs(info.duration - 5) < 0.3, '2 + 1 + 2 秒')
  const ranged = await fetch(origin + output.url, { headers: { range: 'bytes=0-9' } })
  assert.equal(ranged.status, 206)

  await api('/api/studio/assets/' + video.id, { method: 'PATCH', body: { name: '改名.mp4' } })
  assert.equal((await api('/api/studio')).assets.find((row) => row.id === video.id).name, '改名.mp4')
  await api('/api/studio/assets/' + video.id, { method: 'DELETE' })
  assert.ok(!(await api('/api/studio')).assets.some((row) => row.id === video.id), '删除后不会被媒体扫描重新登记')
  assert.equal((await readdir(join(home, 'data', 'trash'))).length, 1)
  assert.equal((await readdir(join(home, 'data', 'tmp'))).length, 0, '临时目录已清理')
})
