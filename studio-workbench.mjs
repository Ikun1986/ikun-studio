// 创作工作流：内容策划板、AI 短片流水线、无限画布、剪辑导出。
// 生成仍走 studio 的任务与审批链路；剪辑由本机 FFmpeg 执行。
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, statSync, writeFileSync, copyFileSync, unlinkSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { findFfmpeg, probeMedia, buildRender, runFfmpeg, RENDER_SIZES, FIT_MODES, QUALITY_CRF, TRANSITIONS, systemFont } from './studio-media.mjs'
import { NODE_DEFS, EXEC_TYPES, execute as executeGraph, portsFor } from './studio-graph.mjs'
import { cleanApi, publicApi, parseCurl, createApiClient } from './studio-apis.mjs'
import { analyzeWorkflow, applyBindings, randomizeSeeds, createComfyClient, normalizeComfyUrl } from './studio-comfy.mjs'

export const PLATFORMS = {
  douyin: { ratio: '9:16', size: '9:16', duration: '15–60 秒', checklist: ['前 3 秒抛出钩子', '竖屏 9:16 画面', '加字幕', '标题 30 字内并含关键词', '3–5 个话题标签', '挑选封面帧'] },
  xiaohongshu: { ratio: '3:4', size: '3:4', duration: '30–90 秒', checklist: ['封面大字标题', '标题 20 字内含关键词', '正文分段、口语化', '5–10 个话题标签', '首图 3:4 高清', '评论区置顶互动'] },
  bilibili: { ratio: '16:9', size: '16:9', duration: '3–15 分钟', checklist: ['片头 10 秒交代看点', '分段章节时间轴', '封面 16:9 清晰', '简介与标签', '选择投稿分区', '字幕或 CC'] },
  youtube: { ratio: '16:9', size: '16:9', duration: '6–15 min', checklist: ['Hook in first 15s', 'Thumbnail 1280×720', 'Title with keywords', 'Description + chapters', 'Tags', 'Captions / CC'] },
  vlog: { ratio: '16:9', size: '16:9', duration: '3–10 分钟', checklist: ['整理素材并删除废片', '确定故事线', '配 BGM', '加字幕', '调色统一', '封面与标题'] }
}
export const STAGES = ['idea', 'script', 'storyboard', 'production', 'ready', 'published']
const NODE_TYPES = new Set(['note', 'asset', 'shot', 'group', 'prompt', ...EXEC_TYPES])
const NODE_COLORS = new Set(['', 'yellow', 'blue', 'green', 'pink', 'purple', 'gray'])
const ACTIVE = new Set(['queued', 'running', 'waitingApproval', 'submitted'])
const FPS = [24, 25, 30, 50, 60]

const wbError = (message, code = 400) => Object.assign(new Error(message), { code })
const nowIso = () => new Date().toISOString()
const bounded = (value, limit) => String(value ?? '').trim().slice(0, limit)
const records = (value) => Array.isArray(value) ? value : []
const clampInt = (value, low, high, fallback) => {
  const n = Math.round(Number(value))
  return Number.isFinite(n) ? Math.min(high, Math.max(low, n)) : fallback
}
const clampNum = (value, low, high, fallback) => {
  if (value === '' || value === null || value === undefined) return fallback
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(high, Math.max(low, Math.round(n * 1000) / 1000))
}
const safeId = (value, fallback) => /^[\w-]{6,80}$/.test(String(value || '')) ? String(value) : fallback

export function parseModelJson(text) {
  const clean = String(text || '').replace(/<think>[\s\S]*?<\/think>/gi, '')
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(clean)
  const body = fenced ? fenced[1] : clean
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  if (start < 0 || end <= start) throw wbError('模型没有返回可解析的 JSON，请重试或换一个模型', 502)
  try { return JSON.parse(body.slice(start, end + 1)) } catch { throw wbError('模型返回的 JSON 格式有误，请重试或换一个模型', 502) }
}

const SYSTEM = '你是资深短视频编导、编剧和分镜师，熟悉抖音、小红书、B站和 YouTube 的内容规律。只输出 JSON，不要输出解释、Markdown 或代码块。'
const PLATFORM_NAMES = { douyin: '抖音', xiaohongshu: '小红书', bilibili: 'B站', youtube: 'YouTube', vlog: '个人 Vlog' }

export function createWorkbench(io) {
  const { read, save, newId, studio, assetPath, language, dirs, sanitize = (e) => String(e?.message || e), log = () => {}, home = '', root = '',
    seal = (v) => v, open = (v) => v, saveMedia, fetch: fetcher = fetch, editorSettings = () => ({}) } = io
  for (const dir of Object.values(dirs)) mkdirSync(dir, { recursive: true })
  let state = normalize(read())
  let tool = null
  let current = null
  const probes = new Map()

  function normalize(value) {
    const v = value && typeof value === 'object' ? value : {}
    return { schema: 1, plans: records(v.plans), canvases: records(v.canvases), renders: records(v.renders), apis: records(v.apis), library: records(v.library),
      graphOutputs: v.graphOutputs || {}, graphRuns: v.graphRuns || {}, graphCache: v.graphCache || {},
      settings: { ffmpegPath: '', comfyUrl: 'http://127.0.0.1:8188', ...(v.settings || {}) } }
  }
  function commit(update) {
    const draft = structuredClone(state)
    const result = update(draft)
    save(draft)
    state = draft
    return result
  }
  const find = (list, id, label) => {
    const row = list.find((item) => item.id === id)
    if (!row) throw wbError(label + '不存在', 404)
    return row
  }
  const plan = (id) => find(state.plans, id, '策划')
  const canvas = (id) => find(state.canvases, id, '画布')
  const optionalAsset = (id) => {
    if (!id) return ''
    try { return studio.asset(String(id)).id } catch { return '' }
  }
  function ffmpeg(force = false) {
    if (!tool || force) tool = findFfmpeg({ configured: state.settings.ffmpegPath, home, root })
    return tool
  }
  function ffmpegInfo() {
    const info = ffmpeg()
    return info.available
      ? { available: true, path: info.path, version: info.version, encoder: info.encoder, encoders: info.encoders || [info.encoder].filter(Boolean), subtitles: info.subtitles || info.drawtext, xfade: info.xfade !== false, ffprobe: Boolean(info.ffprobe) }
      : { available: false, error: info.error, configured: state.settings.ffmpegPath || '' }
  }

  // ---------- 策划 ----------
  function cleanShot(input = {}, previous = {}) {
    const shot = {
      id: safeId(input.id, previous.id || newId()),
      visual: bounded(input.visual ?? previous.visual, 2000), camera: bounded(input.camera ?? previous.camera, 200),
      dialogue: bounded(input.dialogue ?? previous.dialogue, 800), duration: clampInt(input.duration ?? previous.duration, 1, 60, 5),
      imageAssetId: previous.imageAssetId || '', videoAssetId: previous.videoAssetId || '',
      imageTaskId: previous.imageTaskId || '', videoTaskId: previous.videoTaskId || '',
      voiceAssetId: input.voiceAssetId !== undefined ? optionalAsset(input.voiceAssetId) : previous.voiceAssetId || ''
    }
    // 台词改了，旧配音就不再对应
    if (previous.voiceAssetId && input.dialogue !== undefined && input.dialogue !== previous.dialogue && input.voiceAssetId === undefined) shot.voiceAssetId = ''
    for (const kind of ['image', 'video']) {
      const key = kind + 'AssetId'
      if (input[key] !== undefined && input[key] !== previous[key]) {
        shot[key] = optionalAsset(input[key])
        shot[kind + 'TaskId'] = ''
      }
    }
    return shot
  }
  function cleanChecklist(list) {
    return records(list).slice(0, 40).map((item) => ({ id: safeId(item?.id, newId()), text: bounded(item?.text, 200), done: Boolean(item?.done) })).filter((item) => item.text)
  }
  function applyPlanFields(target, body) {
    if ('title' in body) target.title = bounded(body.title, 120)
    if ('platform' in body && PLATFORMS[body.platform]) target.platform = body.platform
    if ('stage' in body && STAGES.includes(body.stage)) target.stage = body.stage
    for (const [key, limit] of [['topic', 2000], ['hook', 600], ['script', 20000], ['notes', 8000], ['style', 400], ['description', 2000]]) {
      if (key in body) target[key] = bounded(body[key], limit)
    }
    if ('publishAt' in body) target.publishAt = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2})?$/.test(String(body.publishAt || '')) ? body.publishAt : ''
    if ('tags' in body) target.tags = [...new Set(records(body.tags).map((tag) => bounded(String(tag).replace(/^#/, ''), 40)).filter(Boolean))].slice(0, 20)
    if ('checklist' in body) target.checklist = cleanChecklist(body.checklist)
    if ('projectId' in body) target.projectId = body.projectId ? studio.projectId(body.projectId) : ''
    if ('characterIds' in body) target.characterIds = [...new Set(records(body.characterIds).map(String))].filter((cid) => state.library.some((item) => item.id === cid && item.kind === 'character')).slice(0, 6)
    if ('shots' in body) {
      const previous = new Map(records(target.shots).map((shot) => [shot.id, shot]))
      target.shots = records(body.shots).slice(0, 60).map((shot) => cleanShot(shot, previous.get(shot?.id)))
    }
    target.updatedAt = nowIso()
    return target
  }
  // ---------- 角色与风格库：同一个角色在每个镜头里外观一致，风格可以复用 ----------
  function saveLibraryItem(body = {}) {
    const kind = body.kind === 'style' ? 'style' : 'character'
    const name = bounded(body.name, 40)
    if (!name) throw wbError('请填写名字')
    const description = bounded(body.description, 1200)
    if (!description) throw wbError(kind === 'character' ? '请描述角色外观（长相、发型、服装、体型等）' : '请描述画面风格')
    const previous = body.id ? find(state.library, body.id, '角色或风格') : null
    let referenceAssetId = ''
    if (body.referenceAssetId) {
      const record = studio.asset(bounded(body.referenceAssetId, 80))
      if (mediaKind(record) !== 'image') throw wbError('参考图需要是图片')
      referenceAssetId = record.id
    }
    const row = { id: previous?.id || newId(), kind, name, description, negative: bounded(body.negative, 600), referenceAssetId, createdAt: previous?.createdAt || nowIso(), updatedAt: nowIso() }
    return commit((draft) => { draft.library = [row, ...draft.library.filter((item) => item.id !== row.id)].slice(0, 200); return row })
  }
  function removeLibraryItem(id) {
    find(state.library, id, '角色或风格')
    return commit((draft) => {
      draft.library = draft.library.filter((item) => item.id !== id)
      for (const target of draft.plans) if (target.characterIds) target.characterIds = target.characterIds.filter((cid) => cid !== id)
      return { ok: true }
    })
  }
  const characterList = (ids) => records(ids).map((cid) => state.library.find((item) => item.id === cid && item.kind === 'character')).filter(Boolean)
  const characterBrief = (list) => list.length ? '固定角色（画面描述里请直接用名字，并保持外观一致）：\n' + list.map((c) => '- ' + c.name + '：' + c.description).join('\n') + '\n' : ''
  /** 这个镜头出现了哪些角色：描述里提到名字的；只有一个角色时默认都算。 */
  function shotCharacters(row, shot) {
    const list = characterList(row.characterIds)
    const named = list.filter((c) => String(shot.visual || '').includes(c.name) || String(shot.dialogue || '').includes(c.name))
    return named.length ? named : list.length === 1 ? list : []
  }
  function createPlan(body = {}) {
    const platform = PLATFORMS[body.platform] ? body.platform : 'douyin'
    const row = {
      id: newId(), title: '', platform, stage: 'idea', origin: body.origin === 'pipeline' ? 'pipeline' : 'manual', projectId: '',
      topic: '', hook: '', script: '', notes: '', style: '', description: '', tags: [], publishAt: '', shots: [],
      checklist: PLATFORMS[platform].checklist.map((text) => ({ id: newId(), text, done: false })),
      conversationId: '', finalAssetId: '', createdAt: nowIso(), updatedAt: nowIso()
    }
    applyPlanFields(row, body)
    if (!row.title) row.title = bounded(row.topic, 40) || '未命名策划'
    return commit((draft) => (draft.plans.unshift(row), row))
  }
  function updatePlan(id, body = {}) {
    plan(id)
    const updated = commit((draft) => applyPlanFields(find(draft.plans, id, '策划'), body))
    return view(updated)
  }
  function deletePlan(id) {
    plan(id)
    return commit((draft) => {
      draft.plans = draft.plans.filter((row) => row.id !== id)
      return { ok: true }
    })
  }
  /** 把已完成生成任务的结果写回分镜。 */
  function resolvePlan(id) {
    const row = plan(id)
    const { tasks, assets } = studio.lookup()
    const changes = []
    row.shots.forEach((shot, index) => {
      for (const kind of ['image', 'video']) {
        const current = shot[kind + 'AssetId']
        if (current && !assets.some((item) => item.id === current)) { changes.push([index, kind + 'AssetId', '']); continue }
        const taskId = shot[kind + 'TaskId']
        if (!taskId) continue
        const task = tasks.find((item) => item.id === taskId)
        if (task?.status !== 'completed') continue
        const output = assets.find((item) => item.taskId === taskId && String(item.mime || '').startsWith(kind + '/'))
        if (output) changes.push([index, kind + 'AssetId', output.id], [index, kind + 'TaskId', ''])
      }
    })
    if (row.finalAssetId && !assets.some((item) => item.id === row.finalAssetId)) changes.push([-1, 'finalAssetId', ''])
    if (!changes.length) return row
    return commit((draft) => {
      const target = find(draft.plans, id, '策划')
      for (const [index, key, value] of changes) {
        if (index < 0) target[key] = value
        else if (target.shots[index]) target.shots[index][key] = value
      }
      return target
    })
  }
  function shotState(taskId, assetId, tasks) {
    const task = taskId && tasks.find((item) => item.id === taskId)
    // 重新生成期间保留旧素材，同时如实显示新任务的进度或失败原因
    if (task && (ACTIVE.has(task.status) || (assetId && ['failed', 'cancelled', 'unknown'].includes(task.status)))) {
      return { status: task.status, error: task.error || '', taskId, ...(assetId ? { assetId } : {}) }
    }
    if (assetId) return { status: 'ready', assetId }
    if (!task) return { status: 'none' }
    return { status: task.status, error: task.error || '', taskId }
  }
  function view(row) {
    const { tasks } = studio.lookup()
    const render = state.renders.find((item) => item.planId === row.id && ['queued', 'running'].includes(item.status))
    return {
      ...row, platformInfo: PLATFORMS[row.platform], characters: characterList(row.characterIds),
      shots: row.shots.map((shot) => ({ ...shot, image: shotState(shot.imageTaskId, shot.imageAssetId, tasks), video: shotState(shot.videoTaskId, shot.videoAssetId, tasks) })),
      render: render ? publicRender(render) : null
    }
  }
  function getPlan(id) { return view(resolvePlan(id)) }
  function planCard(row) {
    const shots = row.shots.length
    return {
      id: row.id, title: row.title, platform: row.platform, stage: row.stage, origin: row.origin, projectId: row.projectId,
      publishAt: row.publishAt, tags: row.tags, updatedAt: row.updatedAt, createdAt: row.createdAt, finalAssetId: row.finalAssetId,
      topic: bounded(row.topic, 140), shots, images: row.shots.filter((s) => s.imageAssetId).length, videos: row.shots.filter((s) => s.videoAssetId).length,
      checklist: [row.checklist.filter((item) => item.done).length, row.checklist.length]
    }
  }

  // ---------- AI 策划 ----------
  async function ask(body, prompt) {
    const text = await language({ connectionId: bounded(body.connectionId, 100), model: bounded(body.model, 200),
      messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: prompt }] })
    return parseModelJson(text)
  }
  const shotsFrom = (list, max = 60) => records(list).slice(0, max).map((shot) => cleanShot({
    visual: shot?.visual || shot?.prompt || shot?.description, camera: shot?.camera, dialogue: shot?.dialogue || shot?.subtitle || shot?.voiceover, duration: shot?.duration
  })).filter((shot) => shot.visual)
  const shotSpec = '"shots":[{"visual":"画面描述，可直接作为 AI 生图/生视频提示词：主体、动作、场景、光线、构图、画风","camera":"景别与运镜","dialogue":"该镜头的字幕或旁白，可为空","duration":5}]'
  function brief(row) {
    const p = PLATFORMS[row.platform]
    return '平台：' + PLATFORM_NAMES[row.platform] + '（画幅 ' + p.ratio + '，常见时长 ' + p.duration + '）\n' +
      (row.title ? '标题：' + row.title + '\n' : '') + (row.topic ? '选题/创意：' + row.topic + '\n' : '') +
      (row.style ? '风格：' + row.style + '\n' : '') + (row.hook ? '开头钩子：' + row.hook + '\n' : '')
  }
  async function aiPlan(id, body = {}) {
    const row = plan(id)
    const action = body.action
    if (action === 'script') {
      if (!row.topic && !row.title) throw wbError('请先写下选题或标题')
      const data = await ask(body, brief(row) + '\n请写出完整视频脚本。输出 JSON：{"hook":"开头 3 秒钩子","script":"按段落写的完整口播/旁白与画面提示","tags":["话题标签"]}')
      return updatePlan(id, { hook: data.hook ?? row.hook, script: data.script ?? row.script, tags: records(data.tags).length ? data.tags : row.tags,
        stage: STAGES.indexOf(row.stage) < 1 ? 'script' : row.stage })
    }
    if (action === 'shots') {
      if (!row.topic && !row.script) throw wbError('请先写下选题或脚本')
      const count = clampInt(body.count, 2, 30, 6)
      const data = await ask(body, brief(row) + characterBrief(characterList(row.characterIds)) + (row.script ? '脚本：\n' + row.script.slice(0, 8000) + '\n' : '') +
        '\n请拆成 ' + count + ' 个左右的分镜。每个镜头的画面描述要具体、风格统一，同一角色在各镜头中外观一致。输出 JSON：{' + shotSpec + '}')
      const shots = shotsFrom(data.shots)
      if (!shots.length) throw wbError('模型没有给出分镜，请重试', 502)
      return updatePlan(id, { shots, stage: STAGES.indexOf(row.stage) < 2 ? 'storyboard' : row.stage })
    }
    if (action === 'titles') {
      const data = await ask(body, brief(row) + (row.script ? '脚本摘要：\n' + row.script.slice(0, 3000) + '\n' : '') +
        '\n请给出发布文案。输出 JSON：{"titles":["5 个不同角度的标题"],"description":"简介/正文","tags":["话题标签"]}')
      return { suggestions: {
        titles: records(data.titles).map((v) => bounded(v, 120)).filter(Boolean).slice(0, 8),
        description: bounded(data.description, 2000), tags: records(data.tags).map((v) => bounded(String(v).replace(/^#/, ''), 40)).filter(Boolean).slice(0, 20)
      } }
    }
    throw wbError('未知的 AI 操作')
  }
  async function createFilm(body = {}) {
    const idea = bounded(body.idea, 2000)
    if (!idea) throw wbError('请用一句话描述你想做的短片')
    const platform = PLATFORMS[body.platform] ? body.platform : 'douyin'
    const count = clampInt(body.count, 2, 12, 5)
    const style = bounded(body.style, 400)
    const seconds = clampInt(body.seconds, 5, 600, 30)
    const draft = { platform, topic: idea, style, title: '', hook: '' }
    const characters = characterList(body.characterIds)
    const data = await ask(body, brief(draft) + characterBrief(characters) + '目标总时长：约 ' + seconds + ' 秒\n\n请把这个创意变成一支 ' + count + ' 个镜头的 AI 短片：先写脚本，再拆分镜。' +
      '同一角色/主体在各镜头外观描述保持一致，画面描述要能直接用于 AI 生图。输出 JSON：{"title":"标题","hook":"开头钩子","script":"完整旁白脚本","tags":["话题"],' + shotSpec + '}')
    const shots = shotsFrom(data.shots, 12)
    if (!shots.length) throw wbError('模型没有给出分镜，请重试或换一个模型', 502)
    const created = createPlan({ origin: 'pipeline', platform, topic: idea, style, title: bounded(data.title, 120) || bounded(idea, 40),
      hook: data.hook, script: data.script, tags: records(data.tags), projectId: body.projectId || '', stage: 'storyboard', characterIds: characters.map((c) => c.id) })
    return updatePlan(created.id, { shots })
  }

  // ---------- 流水线：逐镜生成 ----------
  function generate(id, body = {}) {
    const row = resolvePlan(id)
    const step = body.step
    if (!['image', 'video'].includes(step)) throw wbError('未知的生成步骤')
    const wanted = Array.isArray(body.shotIds) && body.shotIds.length ? new Set(body.shotIds) : null
    const { tasks } = studio.lookup()
    const busy = (taskId) => taskId && ACTIVE.has(tasks.find((task) => task.id === taskId)?.status)
    let conversationId = row.conversationId
    if (!conversationId || !studio.hasConversation(conversationId)) {
      conversationId = studio.createConversation({ title: '短片 · ' + (row.title || '未命名'), projectId: row.projectId }).id
    }
    const updates = []
    const errors = []
    let skipped = 0
    const parameters = body.parameters && typeof body.parameters === 'object' ? body.parameters : {}
    const useReference = body.useReference !== false
    row.shots.forEach((shot, index) => {
      if (wanted && !wanted.has(shot.id)) return
      if (!shot.visual) { skipped++; return }
      const assetKey = step + 'AssetId'
      const taskKey = step + 'TaskId'
      if (!body.overwrite && (shot[assetKey] || busy(shot[taskKey]))) { skipped++; return }
      if (busy(shot[taskKey])) { skipped++; return }
      const cast = shotCharacters(row, shot)
      // 生图时用角色参考图（只在一个角色、且界面选了「用角色参考图」时）
      const castReference = step === 'image' && body.characterReference === true && cast.length === 1 ? cast[0].referenceAssetId : ''
      const reference = step === 'video' && useReference ? shot.imageAssetId : castReference
      if (step === 'video' && useReference && !reference) { errors.push({ shotId: shot.id, index, error: '缺少分镜画面' }); return }
      const style = row.style ? '风格：' + row.style + '\n' : ''
      const looks = cast.length ? cast.map((c) => c.name + '的外观：' + c.description).join('；') + '\n' : ''
      const text = step === 'image'
        ? style + looks + shot.visual + '\n画幅 ' + PLATFORMS[row.platform].ratio
        : style + looks + shot.visual + (shot.camera ? '\n镜头：' + shot.camera : '')
      try {
        const result = studio.send(conversationId, { mode: step, requestId: newId(), text, connectionId: body.connectionId, model: body.model,
          parameters, assetIds: reference ? [reference] : [], assetName: (row.title || '短片') + ' · 镜头 ' + (index + 1) })
        updates.push([shot.id, taskKey, result.task.id, assetKey])
      } catch (error) {
        errors.push({ shotId: shot.id, index, error: sanitize(error) })
      }
    })
    const saved = commit((draft) => {
      const target = find(draft.plans, id, '策划')
      target.conversationId = conversationId
      for (const [shotId, taskKey, taskId, assetKey] of updates) {
        const shot = target.shots.find((item) => item.id === shotId)
        if (shot) shot[taskKey] = taskId
      }
      if (updates.length && STAGES.indexOf(target.stage) < 3) target.stage = 'production'
      target.updatedAt = nowIso()
      return target
    })
    return { plan: view(saved), queued: updates.length, skipped, errors }
  }
  /** 写入一个镜头的配音素材（配音阶段用）。 */
  function setShotVoice(id, shotId, assetId) {
    return commit((draft) => {
      const target = find(draft.plans, id, '策划')
      const shot = target.shots.find((item) => item.id === shotId)
      if (!shot) throw wbError('找不到镜头', 404)
      shot.voiceAssetId = assetId ? optionalAsset(assetId) : ''
      target.updatedAt = nowIso()
      return view(target)
    })
  }
  function compose(id, body = {}) {
    const row = resolvePlan(id)
    const voiceOf = (shot) => body.voice !== false && shot.voiceAssetId ? { voiceAssetId: shot.voiceAssetId } : {}
    const clips = row.shots.map((shot) => shot.videoAssetId ? { assetId: shot.videoAssetId, caption: shot.dialogue, ...voiceOf(shot) }
      : shot.imageAssetId ? { assetId: shot.imageAssetId, duration: shot.duration, caption: shot.dialogue, ...voiceOf(shot) } : null).filter(Boolean)
    if (!clips.length) throw wbError('还没有可合成的分镜画面或视频')
    return createRender({ ...body, clips, name: body.name || row.title, projectId: row.projectId, planId: row.id,
      size: body.size || PLATFORMS[row.platform].size })
  }

  // ---------- 剪辑导出 ----------
  function mediaKind(record) {
    const mime = String(record.mime || '')
    return mime.startsWith('video/') ? 'video' : mime.startsWith('image/') ? 'image' : mime.startsWith('audio/') ? 'audio' : ''
  }
  function cleanSpec(body = {}) {
    const clips = records(body.clips).slice(0, 200).map((clip, index) => {
      const record = studio.asset(bounded(clip?.assetId, 80))
      const kind = mediaKind(record)
      if (kind !== 'video' && kind !== 'image') throw wbError('第 ' + (index + 1) + ' 个片段不是图片或视频')
      const start = kind === 'video' ? clampNum(clip.start, 0, 86400, 0) : 0
      const end = kind === 'video' ? clampNum(clip.end, 0, 86400, null) : null
      if (end !== null && end <= start + 0.05) throw wbError('第 ' + (index + 1) + ' 个片段的出点需要晚于入点')
      const voiceId = bounded(clip?.voiceAssetId, 80)
      let voiceAssetId = ''
      if (voiceId) {
        const voice = studio.asset(voiceId)
        if (!['audio', 'video'].includes(mediaKind(voice))) throw wbError('第 ' + (index + 1) + ' 个片段的配音不是音频')
        voiceAssetId = voice.id
      }
      const cues = records(clip?.cues).slice(0, 300).map((cue) => ({ start: clampNum(cue?.start, 0, 86400, 0), end: clampNum(cue?.end, 0, 86400, 0), text: bounded(cue?.text, 200) }))
        .filter((cue) => cue.text && cue.end > cue.start)
      const transition = TRANSITIONS.includes(clip?.transition) ? { type: clip.transition, duration: clampNum(clip.transitionDuration, 0.1, 3, 0.5) } : null
      return { assetId: record.id, kind, start, end, duration: kind === 'image' ? clampNum(clip.duration, 0.5, 600, 3) : null, caption: bounded(clip.caption, 400),
        ...(voiceAssetId ? { voiceAssetId } : {}), ...(cues.length ? { cues } : {}), ...(transition ? { transition } : {}) }
    })
    // 音频轨（配音、音效）与文字轨（标题）
    const audio = records(body.audio).slice(0, 100).map((item, index) => {
      const record = studio.asset(bounded(item?.assetId, 80))
      if (!['audio', 'video'].includes(mediaKind(record))) throw wbError('音频轨第 ' + (index + 1) + ' 段不是音频')
      return { assetId: record.id, at: clampNum(item.at, 0, 86400, 0), start: clampNum(item.start, 0, 86400, 0), end: clampNum(item.end, 0, 86400, null), volume: clampNum(item.volume, 0, 2, 1) }
    })
    const texts = records(body.texts).slice(0, 100).map((item) => ({ text: bounded(item?.text, 200), at: clampNum(item?.at, 0, 86400, 0), duration: clampNum(item?.duration, 0.2, 600, 3),
      position: ['top', 'middle', 'bottom'].includes(item?.position) ? item.position : 'top', size: ['small', 'medium', 'large'].includes(item?.size) ? item.size : 'large' })).filter((item) => item.text)
    if (!clips.length) throw wbError('请至少加入一个片段')
    const size = body.size === 'source' || RENDER_SIZES[body.size] ? body.size : '9:16'
    const bgmId = bounded(body.bgm?.assetId, 80)
    let bgm = null
    if (bgmId) {
      const record = studio.asset(bgmId)
      if (!['audio', 'video'].includes(mediaKind(record))) throw wbError('背景音乐需要音频或带音轨的视频')
      bgm = { assetId: record.id, volume: clampNum(body.bgm.volume, 0, 2, 0.6) }
    }
    return {
      clips, size, fit: FIT_MODES.includes(body.fit) ? body.fit : 'crop', fps: FPS.includes(Number(body.fps)) ? Number(body.fps) : 30,
      quality: QUALITY_CRF[body.quality] ? body.quality : 'standard', originalVolume: clampNum(body.originalVolume, 0, 2, 1),
      captions: { enabled: Boolean(body.captions?.enabled), size: ['small', 'medium', 'large'].includes(body.captions?.size) ? body.captions.size : 'medium',
        position: ['bottom', 'middle', 'top'].includes(body.captions?.position) ? body.captions.position : 'bottom' },
      bgm, voiceVolume: clampNum(body.voiceVolume, 0, 2, 1), duck: body.duck !== false, audio, texts
    }
  }
  function publicRender(row) {
    const { spec, ...rest } = row
    return { ...rest, clips: spec?.clips?.length || 0, size: spec?.size }
  }
  function createRender(body = {}) {
    const spec = cleanSpec(body)
    const row = {
      id: newId(), kind: 'render', status: 'queued', progress: 0, name: bounded(body.name, 80) || '剪辑导出',
      projectId: body.projectId ? studio.projectId(body.projectId) : '', planId: body.planId || '', spec,
      createdAt: nowIso(), updatedAt: nowIso()
    }
    commit((draft) => {
      draft.renders.unshift(row)
      draft.renders = draft.renders.slice(0, 80)
    })
    return publicRender(row)
  }
  function patchRender(id, patch) {
    return commit((draft) => Object.assign(find(draft.renders, id, '导出任务'), patch, { updatedAt: nowIso() }))
  }
  function cancelRender(id) {
    const row = find(state.renders, id, '导出任务')
    if (!['queued', 'running'].includes(row.status)) throw wbError('导出已经结束', 409)
    if (current?.id === id) current.controller.abort()
    return publicRender(patchRender(id, { status: 'cancelled', endedAt: nowIso() }))
  }
  function removeRender(id) {
    const row = find(state.renders, id, '导出任务')
    if (['queued', 'running'].includes(row.status)) throw wbError('请先取消导出', 409)
    return commit((draft) => { draft.renders = draft.renders.filter((item) => item.id !== id); return { ok: true } })
  }
  function pathOf(record) {
    const path = assetPath(record)
    if (!path) throw wbError('素材文件不存在：' + (record.name || record.id), 404)
    return path
  }
  async function probe(id) {
    const record = studio.asset(id)
    const path = pathOf(record)
    const size = statSync(path).size
    const cached = probes.get(id)
    if (cached && cached.size === size) return cached.info
    const info = await probeMedia(ffmpeg(), path)
    probes.set(id, { size, info })
    return info
  }
  const stamp = () => new Date().toISOString().replace(/\D/g, '').slice(0, 14)
  async function execute(row) {
    const info = ffmpeg()
    const controller = new AbortController()
    current = { id: row.id, controller }
    patchRender(row.id, { status: 'running', progress: 0, startedAt: nowIso(), error: undefined })
    const work = mkdtempSync(join(dirs.temp, 'render-'))
    try {
      if (!info.available) throw wbError('未找到 FFmpeg。请在「剪辑台」右上角设置 FFmpeg 路径，或用 winget install Gyan.FFmpeg 安装。', 412)
      const spec = row.spec
      const clips = []
      for (const [index, clip] of spec.clips.entries()) {
        const record = studio.asset(clip.assetId)
        const path = pathOf(record)
        // 有配音时片段至少和配音一样长（图片延长停留，视频定格最后一帧）
        let voice = null
        if (clip.voiceAssetId) {
          const voiceRecord = studio.asset(clip.voiceAssetId)
          const voiceMeta = await probe(voiceRecord.id)
          voice = { path: pathOf(voiceRecord), duration: voiceMeta.duration || 0 }
        }
        const atLeast = (length) => voice ? Math.max(length, voice.duration + 0.25) : length
        if (clip.kind === 'image') { clips.push({ path, kind: 'image', length: atLeast(clip.duration), caption: clip.caption, cues: clip.cues, voice, transition: clip.transition }); continue }
        const meta = await probe(record.id)
        if (!meta.hasVideo) throw wbError('第 ' + (index + 1) + ' 个片段没有视频画面')
        const end = clip.end === null ? meta.duration : Math.min(clip.end, meta.duration || clip.end)
        const length = end - clip.start
        if (!(length > 0.05)) throw wbError('第 ' + (index + 1) + ' 个片段的入点超出了视频长度')
        clips.push({ path, kind: 'video', start: clip.start, length: atLeast(length), hasAudio: meta.hasAudio, caption: clip.caption, cues: clip.cues, voice, transition: clip.transition, meta })
      }
      let [width, height] = RENDER_SIZES[spec.size] || []
      if (spec.size === 'source') {
        const first = clips.find((clip) => clip.meta) || clips[0]
        const meta = first.meta || await probeMedia(info, first.path)
        const scale = Math.min(1, 3840 / Math.max(meta.width || 1080, meta.height || 1920))
        width = Math.round((meta.width || 1080) * scale)
        height = Math.round((meta.height || 1920) * scale)
      }
      let bgm = null
      if (spec.bgm) {
        const record = studio.asset(spec.bgm.assetId)
        const path = pathOf(record)
        if (mediaKind(record) === 'video' && !(await probe(record.id)).hasAudio) throw wbError('所选背景音乐视频没有音轨')
        bgm = { path, volume: spec.bgm.volume }
      }
      const audioTracks = []
      for (const item of records(spec.audio)) {
        const record = studio.asset(item.assetId)
        audioTracks.push({ path: pathOf(record), at: item.at, start: item.start, length: item.end != null && item.end > item.start ? item.end - item.start : null, volume: item.volume })
      }
      const overlays = records(spec.texts).map((item) => ({ text: item.text, start: item.at, end: item.at + item.duration, position: item.position, size: item.size }))
      // 设置里选了硬件编码器且本机 FFmpeg 支持时使用；失败自动退回默认编码器重试一次。
      const preferred = editorSettings()?.encoder
      const available = info.encoders || [info.encoder]
      const encoders = [...new Set([preferred && preferred !== 'auto' && available.includes(preferred) ? preferred : info.encoder, info.encoder])]
      let built
      for (const [attempt, encoder] of encoders.entries()) {
        built = buildRender({
          clips, width, height, fps: spec.fps, fit: spec.fit, crf: QUALITY_CRF[spec.quality], encoder,
          captions: spec.captions, subtitleMode: info.subtitles ? 'subtitles' : info.drawtext ? 'drawtext' : 'none', fontFile: systemFont(),
          originalVolume: spec.originalVolume, bgm, voiceVolume: spec.voiceVolume ?? 1, duck: spec.duck !== false, audioTracks, overlays, xfade: info.xfade !== false, output: 'out.mp4'
        })
        for (const file of built.files) writeFileSync(join(work, file.name), file.content, 'utf8')
        let last = 0
        try {
          await runFfmpeg(info, built.args, { cwd: work, duration: built.duration, signal: controller.signal, onProgress: (value) => {
            if (value - last >= 3 || value === 100) { last = value; patchRender(row.id, { progress: value }) }
          } })
          if (attempt) patchRender(row.id, { warning: encoders[0] + ' 编码失败，已改用 ' + encoder })
          break
        } catch (error) {
          if (controller.signal.aborted || attempt === encoders.length - 1) throw error
          log('硬件编码器 ' + encoder + ' 失败，改用 ' + encoders[attempt + 1] + '：' + sanitize(error))
          patchRender(row.id, { progress: 0 })
        }
      }
      const file = 'edit-' + stamp() + '-' + row.id.slice(0, 8) + '.mp4'
      const target = join(dirs.videos, file)
      moveFile(join(work, 'out.mp4'), target)
      const output = studio.registerFile({ url: '/media/videos/' + file, name: row.name.replace(/[\\/:*?"<>|]/g, '_') + '.mp4', mime: 'video/mp4',
        size: statSync(target).size, projectId: row.projectId, source: 'edit', renderId: row.id, planId: row.planId || undefined, duration: built.duration,
        sourceAssets: spec.clips.map((clip) => clip.assetId) })
      const exportDir = editorSettings()?.exportDir
      let copiedTo = ''
      if (exportDir) {
        try {
          mkdirSync(exportDir, { recursive: true })
          const base = row.name.replace(/[\\/:*?"<>|]/g, '_').slice(0, 120) || 'ikun'
          let name = base + '.mp4'
          for (let n = 2; existsSync(join(exportDir, name)) && n < 1000; n++) name = base + ' (' + n + ').mp4'
          copyFileSync(target, join(exportDir, name))
          copiedTo = join(exportDir, name)
        } catch (error) { log('复制到导出文件夹失败：' + sanitize(error)) }
      }
      patchRender(row.id, { status: 'completed', progress: 100, outputAssetId: output.id, endedAt: nowIso(), duration: built.duration, ...(copiedTo ? { copiedTo } : exportDir ? { warning: '没能复制到导出文件夹，请检查路径和权限' } : {}) })
      if (row.planId && state.plans.some((item) => item.id === row.planId)) {
        commit((draft) => {
          const target = find(draft.plans, row.planId, '策划')
          target.finalAssetId = output.id
          if (STAGES.indexOf(target.stage) < 4) target.stage = 'ready'
          target.updatedAt = nowIso()
        })
      }
    } catch (error) {
      const cancelled = controller.signal.aborted || state.renders.find((item) => item.id === row.id)?.status === 'cancelled'
      patchRender(row.id, cancelled ? { status: 'cancelled', endedAt: nowIso() } : { status: 'failed', error: bounded(sanitize(error), 800), endedAt: nowIso() })
    } finally {
      rmSync(work, { recursive: true, force: true })
      current = null
    }
  }
  function moveFile(from, to) {
    try { renameSync(from, to) } catch { copyFileSync(from, to); unlinkSync(from) }
  }
  async function frame(body = {}) {
    const record = studio.asset(bounded(body.assetId, 80))
    if (mediaKind(record) !== 'video') throw wbError('请选择视频素材')
    const info = ffmpeg()
    const time = clampNum(body.time, 0, 86400, 0)
    const file = 'frame-' + stamp() + '-' + newId().slice(0, 8) + '.jpg'
    const work = mkdtempSync(join(dirs.temp, 'frame-'))
    try {
      await runFfmpeg(info, ['-hide_banner', '-y', '-ss', String(time), '-i', pathOf(record), '-frames:v', '1', '-q:v', '2', 'frame.jpg'], { cwd: work })
      let size = 0
      try { size = statSync(join(work, 'frame.jpg')).size } catch { /* checked below */ }
      if (!size) throw wbError('该时间点没有画面，请选更早的时间', 422)
      moveFile(join(work, 'frame.jpg'), join(dirs.images, file))
      return studio.registerFile({ url: '/media/images/' + file, name: (record.name || 'video').replace(/\.[^.]+$/, '') + ' @' + time.toFixed(1) + 's.jpg',
        mime: 'image/jpeg', size, projectId: record.projectId || '', source: 'frame', sourceAssets: [record.id] })
    } finally { rmSync(work, { recursive: true, force: true }) }
  }
  async function extractAudio(body = {}) {
    const record = studio.asset(bounded(body.assetId, 80))
    if (mediaKind(record) !== 'video') throw wbError('请选择视频素材')
    const meta = await probe(record.id)
    if (!meta.hasAudio) throw wbError('这个视频没有音轨', 422)
    const id = newId()
    const work = mkdtempSync(join(dirs.temp, 'audio-'))
    try {
      await runFfmpeg(ffmpeg(), ['-hide_banner', '-y', '-i', pathOf(record), '-vn', '-c:a', 'aac', '-b:a', '192k', 'audio.m4a'], { cwd: work })
      const target = join(dirs.attachments, id + '.m4a')
      moveFile(join(work, 'audio.m4a'), target)
      return studio.registerFile({ path: id + '.m4a', name: (record.name || 'audio').replace(/\.[^.]+$/, '') + '.m4a', mime: 'audio/mp4',
        size: statSync(target).size, projectId: record.projectId || '', source: 'audio', sourceAssets: [record.id], duration: meta.duration })
    } finally { rmSync(work, { recursive: true, force: true }) }
  }
  /** 语音识别用：抽出 16k 单声道 mp3 到临时目录，读完由调用方删除。 */
  async function asrAudio(assetId) {
    const record = studio.asset(bounded(assetId, 80))
    const meta = await probe(record.id)
    if (!meta.hasAudio) throw wbError('这个素材没有音轨', 422)
    const work = mkdtempSync(join(dirs.temp, 'asr-'))
    try {
      await runFfmpeg(ffmpeg(), ['-hide_banner', '-y', '-i', pathOf(record), '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'libmp3lame', '-b:a', '48k', 'asr.mp3'], { cwd: work })
      return { path: join(work, 'asr.mp3'), dir: work, duration: meta.duration }
    } catch (error) { rmSync(work, { recursive: true, force: true }); throw error }
  }
  function saveSettings(body = {}) {
    const path = bounded(body.ffmpegPath, 700)
    if (path && !/^(?:[a-zA-Z]:[\\/]|\/).+/.test(path)) throw wbError('请填写 ffmpeg 可执行文件的绝对路径')
    commit((draft) => { draft.settings.ffmpegPath = path })
    ffmpeg(true)
    probes.clear()
    return ffmpegInfo()
  }

  // ---------- 画布 ----------
  const coord = (value, fallback = 0) => clampNum(value, -1e6, 1e6, fallback)
  function cleanParams(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
    const text = JSON.stringify(value)
    if (text.length > 400000) throw wbError('节点参数过大（ComfyUI 工作流请控制在 400 KB 以内）')
    const out = JSON.parse(text, (key, item) => ['__proto__', 'constructor', 'prototype'].includes(key) ? undefined : item)
    return out
  }
  function cleanCanvas(target, body) {
    if ('title' in body) target.title = bounded(body.title, 120) || '未命名画布'
    if ('projectId' in body) target.projectId = body.projectId ? studio.projectId(body.projectId) : ''
    if ('planId' in body) target.planId = body.planId && state.plans.some((row) => row.id === body.planId) ? body.planId : ''
    if ('viewport' in body) {
      const v = body.viewport || {}
      target.viewport = { x: coord(v.x), y: coord(v.y), zoom: clampNum(v.zoom, 0.1, 4, 1) }
    }
    if ('nodes' in body) {
      const seen = new Set()
      target.nodes = records(body.nodes).slice(0, 800).flatMap((node) => {
        const id = safeId(node?.id, newId())
        if (seen.has(id) || !NODE_TYPES.has(node?.type)) return []
        seen.add(id)
        const row = { id, type: node.type, x: coord(node.x), y: coord(node.y), w: clampNum(node.w, 60, 4000, 220), h: clampNum(node.h, 40, 4000, 160) }
        if (node.text) row.text = bounded(node.text, 4000)
        if (NODE_COLORS.has(node.color) && node.color) row.color = node.color
        if (node.assetId) row.assetId = bounded(node.assetId, 80)
        if (node.planId) row.planId = bounded(node.planId, 80)
        if (node.shotId) row.shotId = bounded(node.shotId, 80)
        if (node.title) row.title = bounded(node.title, 80)
        if (EXEC_TYPES.has(node.type)) row.params = cleanParams(node.params)
        return [row]
      })
    }
    if ('edges' in body || 'nodes' in body) {
      const ids = new Set(target.nodes.map((node) => node.id))
      const byId = new Map(target.nodes.map((node) => [node.id, node]))
      // 固定端口的节点只接受存在的端口；第三方 API / ComfyUI 的端口随配置变化，运行时再校验。
      const portOk = (node, dir, name) => !EXEC_TYPES.has(node.type) || NODE_DEFS[node.type].dynamic && dir === 'inputs' || portsFor(node, { apis: state.apis })[dir].some((p) => p.name === name)
      target.edges = records('edges' in body ? body.edges : target.edges).slice(0, 1600).flatMap((edge) => {
        if (!ids.has(edge?.from) || !ids.has(edge?.to) || edge.from === edge.to) return []
        const ports = edge.fromPort && edge.toPort ? { fromPort: bounded(edge.fromPort, 40), toPort: bounded(edge.toPort, 40) } : {}
        if (ports.fromPort && (!portOk(byId.get(edge.from), 'outputs', ports.fromPort) || !portOk(byId.get(edge.to), 'inputs', ports.toPort))) return []
        return [{ id: safeId(edge.id, newId()), from: edge.from, to: edge.to, ...ports, ...(edge.label ? { label: bounded(edge.label, 200) } : {}) }]
      })
    }
    target.updatedAt = nowIso()
    return target
  }
  function createCanvas(body = {}) {
    const row = cleanCanvas({ id: newId(), title: '未命名画布', projectId: '', nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 }, createdAt: nowIso() },
      { title: body.title || '未命名画布', ...('projectId' in body ? { projectId: body.projectId } : {}), ...('planId' in body ? { planId: body.planId } : {}) })
    return commit((draft) => (draft.canvases.unshift(row), row))
  }
  function saveCanvas(id, body = {}) {
    canvas(id)
    return commit((draft) => cleanCanvas(find(draft.canvases, id, '画布'), body))
  }
  function deleteCanvas(id) {
    canvas(id)
    controllers.get(id)?.abort()
    return commit((draft) => { draft.canvases = draft.canvases.filter((row) => row.id !== id); delete draft.graphOutputs[id]; delete draft.graphRuns[id]; return { ok: true } })
  }

  // ---------- 第三方 API ----------
  const apiClient = createApiClient({ open, fetch: fetcher, saveMedia: (bytes, mime, kind, name) => saveMedia(bytes, mime, kind, name) })
  const comfy = createComfyClient({ fetch: fetcher })
  const findApi = (id) => find(state.apis, id, 'API')
  function listApis() { return state.apis.map(publicApi) }
  function saveApi(body = {}) {
    const previous = body.id ? findApi(body.id) : undefined
    const row = { id: previous?.id || newId(), ...cleanApi(body, previous, seal), createdAt: previous?.createdAt || nowIso(), updatedAt: nowIso() }
    commit((draft) => { draft.apis = [row, ...draft.apis.filter((item) => item.id !== row.id)] })
    return publicApi(row)
  }
  function removeApi(id) {
    findApi(id)
    return commit((draft) => { draft.apis = draft.apis.filter((item) => item.id !== id); return { ok: true } })
  }
  async function testApi(id, body = {}) {
    const api = findApi(id)
    const values = await apiValues(api, Object.fromEntries(Object.entries(body.values || {}).map(([k, v]) => [k, { type: 'text', text: String(v) }])))
    return apiClient.call(api, values, { signal: AbortSignal.timeout(api.poll.enabled ? api.poll.timeout * 1000 + 30000 : 150000) })
  }
  async function apiValues(api, inputs) {
    const values = {}
    for (const input of api.inputs) {
      const value = inputs[input.name]
      if (!value) { values[input.name] = ''; continue }
      if (input.type === 'image') values[input.name] = value.assetId ? studio.imageData(value.assetId) : ''
      else if (value.type === 'json') values[input.name] = value.data
      else values[input.name] = value.text ?? (value.assetId ? '' : String(value))
    }
    return values
  }
  async function comfyCheck(body = {}) {
    const url = normalizeComfyUrl(body.url ?? state.settings.comfyUrl)
    if (body.url !== undefined) commit((draft) => { draft.settings.comfyUrl = url })
    try { return { url, ...(await comfy.check(url)) } } catch (error) { return { url, ok: false, error: sanitize(error) } }
  }

  // ---------- 节点工作流 ----------
  const controllers = new Map()
  const graphCache = {
    get(key) {
      const hit = state.graphCache[key]
      if (!hit) return undefined
      const values = Object.values(hit).flat()
      if (values.some((v) => v?.assetId && !studio.lookup().assets.some((a) => a.id === v.assetId))) return undefined
      return hit
    },
    set(key, value) {
      commit((draft) => {
        draft.graphCache[key] = value
        const keys = Object.keys(draft.graphCache)
        for (const old of keys.slice(0, Math.max(0, keys.length - 500))) delete draft.graphCache[old]
      })
    }
  }
  const modelRef = (value) => {
    const text = String(value || '')
    const at = text.indexOf(':')
    return at < 0 ? { connectionId: text || undefined, model: undefined } : { connectionId: text.slice(0, at), model: text.slice(at + 1) }
  }
  const kindOf = (assetId) => mediaKind(studio.asset(assetId))
  function canvasConversation(canvasId) {
    const row = canvas(canvasId)
    if (row.conversationId && studio.hasConversation(row.conversationId)) return row.conversationId
    const id = studio.createConversation({ title: '画布 · ' + row.title, projectId: row.projectId }).id
    commit((draft) => { find(draft.canvases, canvasId, '画布').conversationId = id })
    return id
  }
  async function waitTask(taskId, kind, signal, minutes) {
    const deadline = Date.now() + minutes * 60000
    while (Date.now() < deadline) {
      if (signal?.aborted) {
        try { studio.cancel(taskId) } catch { /* 已结束 */ }
        throw Object.assign(new Error('已停止'), { name: 'AbortError', code: 499 })
      }
      const { tasks, assets } = studio.lookup()
      const task = tasks.find((item) => item.id === taskId)
      if (task?.status === 'completed') {
        const output = assets.find((item) => item.taskId === taskId && String(item.mime || '').startsWith(kind + '/'))
        if (!output) throw wbError('任务完成但没有找到生成结果', 502)
        return output.id
      }
      if (['failed', 'cancelled', 'unknown'].includes(task?.status)) throw wbError(task.error || '生成任务' + task.status, 422)
      await new Promise((resolve) => setTimeout(resolve, 1200))
    }
    throw wbError('等待生成结果超时', 504)
  }
  async function waitRender(renderId, signal) {
    for (;;) {
      if (signal?.aborted) { try { cancelRender(renderId) } catch { /* 已结束 */ } throw Object.assign(new Error('已停止'), { name: 'AbortError', code: 499 }) }
      const row = state.renders.find((item) => item.id === renderId)
      if (row?.status === 'completed') return row.outputAssetId
      if (!row || ['failed', 'cancelled'].includes(row.status)) throw wbError(row?.error || '剪辑导出失败', 422)
      await new Promise((resolve) => setTimeout(resolve, 800))
    }
  }
  const asValue = (assetId) => ({ type: kindOf(assetId), assetId })
  /** 由策划生成的画布：节点绑定了分镜时，把生成结果写回该分镜。 */
  function writeBackShot(canvasId, node, kind, assetId) {
    const planId = canvas(canvasId).planId
    if (!planId || !node.shotId) return
    const target = state.plans.find((row) => row.id === planId)
    if (!target?.shots.some((shot) => shot.id === node.shotId)) return
    commit((draft) => {
      const shot = find(draft.plans, planId, '策划').shots.find((item) => item.id === node.shotId)
      if (!shot) return
      shot[kind + 'AssetId'] = assetId
      shot[kind + 'TaskId'] = ''
      find(draft.plans, planId, '策划').updatedAt = nowIso()
    })
  }
  const nodeAssetName = (canvasId, node, fallback) => bounded(canvas(canvasId).title + ' · ' + (node.title || fallback), 80)
  function graphOps(canvasId) {
    return {
      text: (node) => ({ text: { type: 'text', text: String(node.params?.text || '') } }),
      template: (node, inputs) => ({ text: { type: 'text', text: String(node.params?.template ?? '{{a}}').replace(/{{\s*([abc])\s*}}/g, (_, k) => inputs[k]?.text ?? '') } }),
      load: (node) => {
        if (!node.params?.assetId) throw wbError('请为「素材」节点选择一个素材')
        return { media: asValue(studio.asset(node.params.assetId).id) }
      },
      preview: (node, inputs) => ({ value: inputs.value }),
      llm: async (node, inputs) => {
        const content = inputs.image?.assetId
          ? [{ type: 'text', text: inputs.prompt.text }, { type: 'image_url', image_url: { url: studio.imageData(inputs.image.assetId) } }]
          : inputs.prompt.text
        const messages = [...(node.params?.system ? [{ role: 'system', content: String(node.params.system) }] : []), { role: 'user', content }]
        const text = await language({ ...modelRef(node.params?.model), messages })
        return { text: { type: 'text', text: text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim() } }
      },
      'image-gen': async (node, inputs, ctx) => {
        const ref = modelRef(node.params?.model)
        const parameters = Object.fromEntries(['size', 'aspect_ratio'].filter((k) => node.params?.[k]).map((k) => [k, node.params[k]]))
        const { task } = studio.send(canvasConversation(canvasId), { mode: 'image', requestId: newId(), text: inputs.prompt.text, ...ref, parameters,
          assetIds: inputs.reference?.assetId ? [inputs.reference.assetId] : [], assetName: nodeAssetName(canvasId, node, '生图') })
        ctx.update({ taskId: task.id })
        const assetId = await waitTask(task.id, 'image', ctx.signal, 15)
        writeBackShot(canvasId, node, 'image', assetId)
        return { image: asValue(assetId) }
      },
      'video-gen': async (node, inputs, ctx) => {
        const ref = modelRef(node.params?.model)
        const parameters = {}
        if (node.params?.duration) parameters.duration = Number(node.params.duration)
        if (node.params?.aspect_ratio) parameters.aspect_ratio = node.params.aspect_ratio
        const { task } = studio.send(canvasConversation(canvasId), { mode: 'video', requestId: newId(), text: inputs.prompt.text, ...ref, parameters,
          assetIds: inputs.image?.assetId ? [inputs.image.assetId] : [], assetName: nodeAssetName(canvasId, node, '生视频') })
        ctx.update({ taskId: task.id })
        const assetId = await waitTask(task.id, 'video', ctx.signal, 45)
        writeBackShot(canvasId, node, 'video', assetId)
        return { video: asValue(assetId) }
      },
      concat: async (node, inputs, ctx) => {
        const seconds = clampNum(node.params?.imageSeconds, 0.5, 60, 3)
        const clips = inputs.clips.filter((v) => v?.assetId).map((v) => v.type === 'image' ? { assetId: v.assetId, duration: seconds } : { assetId: v.assetId })
        const render = createRender({ name: node.title || canvas(canvasId).title || '画布剪辑', clips, size: node.params?.size || '9:16', fit: node.params?.fit || 'crop',
          projectId: canvas(canvasId).projectId, planId: canvas(canvasId).planId || '', bgm: inputs.music?.assetId ? { assetId: inputs.music.assetId, volume: 0.6 } : undefined })
        ctx.update({ renderId: render.id })
        return { video: asValue(await waitRender(render.id, ctx.signal)) }
      },
      frame: async (node, inputs) => ({ image: asValue((await frame({ assetId: inputs.video.assetId, time: node.params?.time || 0 })).id) }),
      http: async (node, inputs, ctx) => {
        if (!node.params?.apiId) throw wbError('请为「第三方 API」节点选择一个已保存的接口')
        const api = findApi(node.params.apiId)
        const out = await apiClient.call(api, await apiValues(api, inputs), { signal: ctx.signal, onStatus: (state) => ctx.update({ remote: state }) })
        return { out }
      },
      comfy: async (node, inputs, ctx) => {
        if (!node.params?.workflow) throw wbError('请为「ComfyUI」节点粘贴 API 格式的工作流')
        const base = normalizeComfyUrl(state.settings.comfyUrl)
        const workflow = typeof node.params.workflow === 'string' ? JSON.parse(node.params.workflow) : node.params.workflow
        analyzeWorkflow(workflow)
        const bindings = records(node.params.bindings)
        const values = { ...(node.params.values || {}) }
        for (const binding of bindings) {
          const value = inputs[binding.name]
          if (!value) continue
          if (binding.type === 'image') {
            const record = studio.asset(value.assetId)
            const path = pathOf(record)
            values[binding.name] = await comfy.upload(base, readFileSync(path), basename(path), record.mime)
          } else values[binding.name] = value.text ?? ''
        }
        let prepared = applyBindings(workflow, bindings, values)
        if (node.params.randomizeSeed !== false) prepared = randomizeSeeds(prepared)
        const files = await comfy.run(base, prepared, { signal: ctx.signal, onProgress: (state) => ctx.update({ remote: state }) })
        const saved = []
        for (const file of files) saved.push(await saveMedia(file.bytes, file.mime, file.kind, file.filename, canvas(canvasId).projectId))
        const images = saved.filter((a) => a.mime.startsWith('image/')).map((a) => ({ type: 'image', assetId: a.id }))
        const videos = saved.filter((a) => a.mime.startsWith('video/')).map((a) => ({ type: 'video', assetId: a.id }))
        return { image: images.length > 1 ? images : images[0], video: videos.length > 1 ? videos : videos[0] }
      }
    }
  }
  function graphStatus(canvasId) {
    canvas(canvasId)
    return { run: state.graphRuns[canvasId] || null, outputs: state.graphOutputs[canvasId] || {} }
  }
  function runGraph(canvasId, body = {}) {
    const row = canvas(canvasId)
    if (controllers.has(canvasId)) throw wbError('这个画布正在运行，请等待或先停止', 409)
    const targets = records(body.nodeIds).filter((id) => row.nodes.some((n) => n.id === id))
    const controller = new AbortController()
    controllers.set(canvasId, controller)
    const runId = newId()
    commit((draft) => {
      draft.graphRuns[canvasId] = { id: runId, status: 'running', startedAt: nowIso(), targets }
      const outputs = draft.graphOutputs[canvasId] ||= {}
      for (const id of Object.keys(outputs)) if (!row.nodes.some((n) => n.id === id)) delete outputs[id]
    })
    const versions = Object.fromEntries(row.nodes.filter((n) => n.type === 'http' && n.params?.apiId).map((n) => [n.id, state.apis.find((a) => a.id === n.params.apiId)?.updatedAt || '']))
    const onNode = (nodeId, patch) => commit((draft) => {
      const outputs = draft.graphOutputs[canvasId] ||= {}
      const previous = patch.status === 'running' ? {} : outputs[nodeId] || {}
      outputs[nodeId] = { ...previous, ...patch, runId, at: nowIso() }
    })
    executeGraph({ nodes: row.nodes, edges: row.edges, targets, force: body.force ? (targets.length ? targets : row.nodes.map((n) => n.id)) : records(body.forceIds),
      context: { apis: state.apis, versions }, ops: graphOps(canvasId), cache: graphCache, onNode, signal: controller.signal })
      .then(() => commit((draft) => Object.assign(draft.graphRuns[canvasId], { status: 'completed', endedAt: nowIso() })))
      .catch((error) => commit((draft) => Object.assign(draft.graphRuns[canvasId], {
        status: controller.signal.aborted ? 'cancelled' : 'failed', error: bounded(sanitize(error), 600), nodeId: error.nodeId || '', endedAt: nowIso() })))
      .finally(() => controllers.delete(canvasId))
    return graphStatus(canvasId)
  }
  function stopGraph(canvasId) {
    controllers.get(canvasId)?.abort()
    return graphStatus(canvasId)
  }
  function nodeCatalog() {
    return { defs: NODE_DEFS, apis: listApis(), comfyUrl: state.settings.comfyUrl }
  }
  function nodePorts(node) { return portsFor(node, { apis: state.apis }) }

  // ---------- 汇总与调度 ----------
  function summary() {
    for (const row of state.plans) if (row.shots.some((s) => s.imageTaskId || s.videoTaskId)) resolvePlan(row.id)
    return {
      plans: state.plans.map(planCard),
      canvases: state.canvases.map(({ nodes, edges, viewport, ...row }) => ({ ...row, nodes: nodes.length })),
      renders: state.renders.slice(0, 40).map(publicRender), library: state.library,
      platforms: PLATFORMS, stages: STAGES, sizes: Object.keys(RENDER_SIZES), ffmpeg: ffmpegInfo()
    }
  }
  function start() {
    if (Object.values(state.graphRuns).some((run) => run.status === 'running')) {
      commit((draft) => {
        for (const run of Object.values(draft.graphRuns)) if (run.status === 'running') Object.assign(run, { status: 'failed', error: '程序关闭时运行被中断', endedAt: nowIso() })
        for (const outputs of Object.values(draft.graphOutputs)) for (const item of Object.values(outputs)) if (item.status === 'running') Object.assign(item, { status: 'failed', error: '运行被中断' })
      })
    }
    if (state.renders.some((row) => row.status === 'running')) {
      commit((draft) => {
        for (const row of draft.renders) if (row.status === 'running') Object.assign(row, { status: 'failed', error: '程序关闭时导出被中断，请重新导出', endedAt: nowIso() })
      })
    }
    const timer = setInterval(() => {
      if (current) return
      const next = state.renders.filter((row) => row.status === 'queued').sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0]
      if (next) execute(next).catch((error) => log(sanitize(error)))
    }, 600)
    timer.unref()
    return () => { clearInterval(timer); current?.controller.abort() }
  }

  // ---------- 设置页：缓存、备份 ----------
  const cacheSize = () => Object.keys(state.graphCache).length
  function clearCache() {
    const count = cacheSize()
    commit((draft) => { draft.graphCache = {} })
    return count
  }
  function exportData() {
    return {
      plans: state.plans.map(({ conversationId, ...row }) => row),
      canvases: state.canvases.map(({ id, title, nodes, edges, viewport, createdAt, updatedAt }) => ({ id, title, nodes, edges, viewport, createdAt, updatedAt })),
      apis: state.apis.map((api) => ({ ...api, headers: api.headers.map((h) => h.secret ? { name: h.name, value: '', secret: true } : h) })),
      library: state.library,
      comfyUrl: state.settings.comfyUrl
    }
  }
  function importData(data = {}) {
    const result = { plans: 0, canvases: 0, apis: 0, library: 0 }
    // 角色与风格先导入，策划里的 characterIds 才能对上
    for (const item of records(data.library).slice(0, 200)) {
      if (state.library.some((row) => row.id === item?.id)) continue
      try {
        const row = saveLibraryItem({ kind: item.kind, name: item.name, description: item.description, negative: item.negative, referenceAssetId: optionalAsset(item.referenceAssetId) })
        if (typeof item.id === 'string' && /^[\w-]{8,80}$/.test(item.id)) commit((draft) => { const target = draft.library.find((x) => x.id === row.id); if (target) target.id = item.id })
        result.library++
      } catch {}
    }
    const keep = (id, list) => typeof id === 'string' && /^[\w-]{8,80}$/.test(id) && !list.some((row) => row.id === id) ? id : ''
    const rename = (key, from, to) => { if (to) commit((draft) => { const row = draft[key].find((item) => item.id === from); if (row) row.id = to }) }
    for (const item of records(data.plans).slice(0, 500)) {
      if (state.plans.some((row) => row.id === item?.id)) continue
      const id = keep(item?.id, state.plans)
      const row = createPlan(item)
      commit((draft) => { const target = find(draft.plans, row.id, '策划'); if (STAGES.includes(item.stage)) target.stage = item.stage })
      rename('plans', row.id, id)
      result.plans++
    }
    for (const item of records(data.canvases).slice(0, 200)) {
      if (state.canvases.some((row) => row.id === item?.id)) continue
      const id = keep(item?.id, state.canvases)
      const row = createCanvas({ title: item.title })
      saveCanvas(row.id, { nodes: item.nodes, edges: item.edges, viewport: item.viewport })
      rename('canvases', row.id, id)
      result.canvases++
    }
    for (const item of records(data.apis).slice(0, 200)) {
      if (state.apis.some((row) => row.id === item?.id || row.name === item?.name && row.url === item?.url)) continue
      try {
        const { id: _id, createdAt, updatedAt, ...body } = item
        const saved = saveApi(body)
        rename('apis', saved.id, keep(item.id, state.apis))
        result.apis++
      } catch (error) { log('跳过无法导入的 API：' + sanitize(error)) }
    }
    return result
  }

  return {
    ffmpegPath: () => state.settings.ffmpegPath, refreshFfmpeg: () => { ffmpeg(true); probes.clear(); return ffmpegInfo() }, cacheSize, clearCache, exportData, importData, busy: () => Boolean(current),
    start, summary, createPlan, getPlan, updatePlan, deletePlan, aiPlan, createFilm, generate, compose, setShotVoice, saveLibraryItem, removeLibraryItem,
    createRender, cancelRender, removeRender, asrAudio, renderStatus: (id) => { const row = state.renders.find((item) => item.id === id); return row ? publicRender(row) : null }, probe, frame, extractAudio, saveSettings, ffmpegInfo,
    createCanvas, getCanvas: (id) => ({ ...canvas(id), ...graphStatus(id) }), saveCanvas, deleteCanvas,
    listApis, saveApi, removeApi, testApi, importCurl: (body) => parseCurl(body.command), comfyCheck,
    comfyAnalyze: (body) => analyzeWorkflow(body.workflow), runGraph, stopGraph, graphStatus, nodeCatalog, nodePorts
  }
}
