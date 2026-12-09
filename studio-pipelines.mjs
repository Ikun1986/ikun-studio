// 流水线：把「脚本分镜 → 生图 → 生视频 → 配音 → 合成」写成可复用的模板（config/pipelines/*.json），一键按阶段跑完。
// 参照 OpenMontage 的 pipeline_defs：每个阶段可以设检查点，跑完先停下来等人确认（可以去策划板改分镜、重跑某个镜头），再继续下一阶段。
// 运行记录放在 data/pipeline-runs.json。程序重启后，生图、生视频、合成阶段会接着查询进度；脚本和配音阶段需要点「重跑」。
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const STAGE_TYPES = ['plan', 'image', 'video', 'voice', 'compose']
const RUN_ACTIVE = new Set(['running', 'waiting'])
const TASK_ACTIVE = new Set(['queued', 'running', 'waitingApproval', 'submitted'])

export const DEFAULT_PIPELINES = [
  {
    id: 'ai-short', name: 'AI 短片（图生视频）', description: '一句话 → 脚本分镜 → 每个镜头先出画面，再图生视频 → 配音 → 合成带字幕的成片。画面和视频阶段后会停下来让你检查。',
    platform: 'douyin', shots: 5, seconds: 30, style: '',
    stages: [
      { id: 'plan', type: 'plan', name: '脚本与分镜', checkpoint: true },
      { id: 'images', type: 'image', name: '分镜画面', checkpoint: true },
      { id: 'videos', type: 'video', name: '图生视频', useReference: true, checkpoint: true },
      { id: 'voice', type: 'voice', name: '配音', optional: true },
      { id: 'compose', type: 'compose', name: '合成成片', captions: true }
    ]
  },
  {
    id: 'image-slideshow', name: '图文快剪（省钱）', description: '不生成视频：脚本分镜 → 每个镜头出一张图 → 配音 → 图片按镜头时长拼成带字幕的视频。适合知识类、口播类内容。',
    platform: 'douyin', shots: 6, seconds: 30, style: '',
    stages: [
      { id: 'plan', type: 'plan', name: '脚本与分镜', checkpoint: true },
      { id: 'images', type: 'image', name: '分镜画面', checkpoint: true },
      { id: 'voice', type: 'voice', name: '配音', optional: true },
      { id: 'compose', type: 'compose', name: '合成成片', captions: true }
    ]
  },
  {
    id: 'text-to-video', name: '文生视频', description: '脚本分镜 → 每个镜头直接文生视频 → 配音 → 合成。不需要先出画面，但同一角色的一致性不如图生视频。',
    platform: 'douyin', shots: 4, seconds: 20, style: '',
    stages: [
      { id: 'plan', type: 'plan', name: '脚本与分镜', checkpoint: true },
      { id: 'videos', type: 'video', name: '文生视频', useReference: false, checkpoint: true },
      { id: 'voice', type: 'voice', name: '配音', optional: true },
      { id: 'compose', type: 'compose', name: '合成成片', captions: true }
    ]
  }
]

const text = (value, max) => String(value ?? '').trim().slice(0, max)
const int = (value, low, high, fallback) => { const n = Number(value); return Number.isInteger(n) && n >= low && n <= high ? n : fallback }

/** 规整模板；不合法时抛错（带原因）。 */
export function cleanTemplate(raw, fallbackId = '') {
  if (!raw || typeof raw !== 'object') throw new Error('不是 JSON 对象')
  const id = text(raw.id || fallbackId, 60).replace(/[^\w-]/g, '-')
  if (!id) throw new Error('缺少 id')
  const name = text(raw.name, 80) || id
  const stages = (Array.isArray(raw.stages) ? raw.stages : []).slice(0, 12).map((stage, index) => {
    if (!STAGE_TYPES.includes(stage?.type)) throw new Error('第 ' + (index + 1) + ' 个阶段的 type 必须是 ' + STAGE_TYPES.join(' / '))
    return {
      id: text(stage.id || stage.type + '-' + (index + 1), 40).replace(/[^\w-]/g, '-'), type: stage.type, name: text(stage.name, 40) || stage.type,
      checkpoint: stage.checkpoint === true, optional: stage.optional === true,
      ...(stage.type === 'video' ? { useReference: stage.useReference !== false } : {}),
      ...(stage.type === 'compose' ? { captions: stage.captions !== false, fit: ['crop', 'pad', 'blur'].includes(stage.fit) ? stage.fit : 'crop' } : {}),
      ...(stage.connectionId ? { connectionId: text(stage.connectionId, 100) } : {}), ...(stage.model ? { model: text(stage.model, 200) } : {}),
      ...(stage.parameters && typeof stage.parameters === 'object' ? { parameters: stage.parameters } : {}),
      ...(stage.voice ? { voice: text(stage.voice, 80) } : {})
    }
  })
  if (!stages.length) throw new Error('至少要有一个阶段')
  if (stages[0].type !== 'plan') throw new Error('第一个阶段必须是 plan（脚本与分镜）')
  if (new Set(stages.map((stage) => stage.id)).size !== stages.length) throw new Error('阶段 id 重复')
  return {
    id, name, description: text(raw.description, 400), platform: text(raw.platform, 20) || 'douyin',
    shots: int(raw.shots, 2, 12, 5), seconds: int(raw.seconds, 5, 600, 30), style: text(raw.style, 400), stages
  }
}

/**
 * io: { dir, runsFile, writeJson, newId, now, log,
 *   workbench: { createFilm, generate, getPlan, compose, renderStatus },
 *   voice?: async ({ planId, stage, run }) => ({ skipped?, note? }), voiceReady?: () => boolean }
 */
export function createPipelines(io) {
  const { dir, runsFile, writeJson, newId, now = () => new Date().toISOString(), log = console, workbench } = io
  const readJson = (file, fallback) => { try { return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8').replace(/^﻿/, '')) : fallback } catch { return fallback } }
  let runs = readJson(runsFile, [])
  if (!Array.isArray(runs)) runs = []
  const pending = new Map() // runId → Promise（脚本、配音这类同步等待的阶段）
  let errors = []
  let timer = null
  const save = () => writeJson(runsFile, runs.slice(0, 100))

  function ensureDir() {
    if (existsSync(dir)) return
    mkdirSync(dir, { recursive: true })
    for (const template of DEFAULT_PIPELINES) writeFileSync(join(dir, template.id + '.json'), JSON.stringify(template, null, 2), 'utf8')
    writeFileSync(join(dir, 'README.md'), [
      '# 流水线模板', '',
      '一个 .json 文件一个模板，改完保存即可，下次运行生效。文件名以 _ 开头的不加载。', '',
      '阶段 type：plan（脚本与分镜，必须是第一个）、image（逐镜生图）、video（逐镜生视频，useReference 表示用分镜画面做首帧）、voice（配音）、compose（合成成片）。',
      'checkpoint: true 表示这个阶段完成后先停下来等你确认；optional: true 表示条件不满足（比如没有配置配音模型）时跳过。',
      '每个阶段可以单独写 connectionId / model / parameters（如 {"duration": 5}）指定模型和参数。', ''
    ].join('\r\n'), 'utf8')
  }

  function templates() {
    ensureDir()
    const list = []
    const nextErrors = []
    for (const name of readdirSync(dir).filter((file) => file.toLowerCase().endsWith('.json') && !file.startsWith('_')).sort()) {
      try { list.push({ ...cleanTemplate(JSON.parse(readFileSync(join(dir, name), 'utf8').replace(/^﻿/, '')), name.replace(/\.json$/i, '')), file: name }) }
      catch (error) { nextErrors.push({ file: name, error: error.message }) }
    }
    errors = nextErrors
    return list
  }
  const template = (id) => {
    const found = templates().find((item) => item.id === id)
    if (!found) throw Object.assign(new Error('找不到流水线模板：' + id), { code: 404 })
    return found
  }
  const find = (id) => {
    const run = runs.find((item) => item.id === id)
    if (!run) throw Object.assign(new Error('找不到这次运行'), { code: 404 })
    return run
  }

  /** 开始运行。body: { templateId, idea, platform, shots, seconds, style, projectId, text/image/video: {connectionId, model, parameters} } */
  function start(body = {}) {
    const t = template(String(body.templateId || ''))
    const idea = text(body.idea, 2000)
    if (!idea) throw Object.assign(new Error('请用一句话描述要做的视频'), { code: 400 })
    const pick = (key) => body[key] && typeof body[key] === 'object' ? { connectionId: text(body[key].connectionId, 100), model: text(body[key].model, 200), parameters: body[key].parameters && typeof body[key].parameters === 'object' ? body[key].parameters : {} } : {}
    const run = {
      id: newId(), templateId: t.id, name: t.name, idea, status: 'running', stageIndex: 0, planId: '', renderId: '', createdAt: now(), updatedAt: now(),
      options: { platform: text(body.platform, 20) || t.platform, shots: int(body.shots, 2, 12, t.shots), seconds: int(body.seconds, 5, 600, t.seconds),
        style: text(body.style, 400) || t.style, projectId: text(body.projectId, 100), characterIds: Array.isArray(body.characterIds) ? body.characterIds.map(String).slice(0, 6) : [], characterReference: body.characterReference === true, text: pick('text'), image: pick('image'), video: pick('video'), voice: pick('voice') },
      stages: t.stages.map((stage) => ({ ...stage, status: 'pending', error: '', note: '' }))
    }
    runs.unshift(run)
    save()
    void tick()
    return run
  }

  const stageOf = (run) => run.stages[run.stageIndex]
  function setStage(run, patch) {
    Object.assign(stageOf(run), patch)
    run.updatedAt = now()
  }
  function fail(run, error) {
    setStage(run, { status: 'failed', error: String(error?.message || error).slice(0, 600), endedAt: now() })
    run.status = 'failed'
    save()
  }
  function finishStage(run, note = '') {
    const stage = stageOf(run)
    setStage(run, { status: stage.status === 'skipped' ? 'skipped' : 'done', note: note || stage.note, endedAt: now() })
    if (stage.checkpoint && stage.status === 'done' && run.stageIndex < run.stages.length - 1) run.status = 'waiting'
    else advance(run)
    save()
  }
  function advance(run) {
    if (run.stageIndex >= run.stages.length - 1) { run.status = 'completed'; run.endedAt = now(); return }
    run.stageIndex += 1
    run.status = 'running'
  }

  /** 启动当前阶段。 */
  async function launch(run) {
    const stage = stageOf(run)
    const o = run.options
    const pickModel = (key) => ({ connectionId: stage.connectionId || o[key]?.connectionId || undefined, model: stage.model || o[key]?.model || undefined })
    setStage(run, { status: 'running', startedAt: now(), error: '' })
    save()
    if (stage.type === 'plan') {
      const job = workbench.createFilm({ ...pickModel('text'), idea: run.idea, platform: o.platform, count: o.shots, seconds: o.seconds, style: o.style, projectId: o.projectId, characterIds: o.characterIds })
      pending.set(run.id, job.then((plan) => { run.planId = plan.id; return 'plan' }))
      return
    }
    if (!run.planId) throw new Error('还没有策划，请重跑第一个阶段')
    if (stage.type === 'image' || stage.type === 'video') {
      const key = stage.type
      const result = workbench.generate(run.planId, { step: key, ...pickModel(key), parameters: { ...(o[key]?.parameters || {}), ...(stage.parameters || {}) },
        useReference: key === 'video' ? stage.useReference !== false : undefined, characterReference: o.characterReference, overwrite: Boolean(stage.overwrite) })
      stage.overwrite = false
      if (!result.queued && result.errors?.length) throw new Error(result.errors[0].error)
      setStage(run, { note: '已提交 ' + result.queued + ' 个，跳过 ' + result.skipped + ' 个' })
      return
    }
    if (stage.type === 'voice') {
      if (!io.voice || (io.voiceReady && !io.voiceReady(o.voice))) {
        if (stage.optional) { setStage(run, { status: 'skipped', note: '没有配置配音模型，已跳过' }); return }
        throw new Error('还没有配置配音模型（在「模型接入」里接入支持 /audio/speech 的服务）')
      }
      pending.set(run.id, io.voice({ planId: run.planId, stage, run, model: pickModel('voice') }).then((out) => out?.note || 'voice'))
      return
    }
    if (stage.type === 'compose') {
      const plan = workbench.getPlan(run.planId)
      const render = workbench.compose(run.planId, { size: plan.platformInfo?.size, fit: stage.fit || 'crop', captions: { enabled: stage.captions !== false }, voice: true })
      run.renderId = render.id
      setStage(run, { note: '已加入导出队列' })
    }
  }

  /** 检查当前阶段是否完成。返回 true 表示已经处理（完成或失败）。 */
  function poll(run) {
    const stage = stageOf(run)
    if (stage.type === 'plan' || stage.type === 'voice') return false // 由 pending 的 Promise 结束
    if (stage.type === 'image' || stage.type === 'video') {
      const plan = workbench.getPlan(run.planId)
      const shots = plan.shots.filter((shot) => shot.visual)
      const states = shots.map((shot) => shot[stage.type])
      if (states.some((s) => TASK_ACTIVE.has(s.status))) {
        const ready = states.filter((s) => s.status === 'ready').length
        if (stage.note !== ready + ' / ' + shots.length + ' 完成') { setStage(run, { note: ready + ' / ' + shots.length + ' 完成' }); save() }
        return false
      }
      const bad = states.map((s, i) => [s, i]).filter(([s]) => s.status !== 'ready')
      if (bad.length) { fail(run, bad.length + ' 个镜头没有成功（第 ' + bad.map(([, i]) => i + 1).join('、') + ' 个）：' + (bad[0][0].error || bad[0][0].status) + '。可以去策划板单独重做，或点「重跑」。'); return true }
      finishStage(run, shots.length + ' 个镜头完成')
      return true
    }
    if (stage.type === 'compose') {
      const render = run.renderId && workbench.renderStatus(run.renderId)
      if (!render) { fail(run, '导出任务不见了，请重跑'); return true }
      if (['queued', 'running'].includes(render.status)) {
        const note = '导出 ' + Math.round(render.progress || 0) + '%'
        if (stage.note !== note) { setStage(run, { note }); save() }
        return false
      }
      if (render.status !== 'completed') { fail(run, render.error || '导出' + render.status); return true }
      run.finalAssetId = render.outputAssetId || ''
      finishStage(run, '成片已导出')
      return true
    }
    return false
  }

  let ticking = false
  async function tick() {
    if (ticking) return
    ticking = true
    try {
      for (const run of runs.filter((item) => item.status === 'running')) {
        const stage = stageOf(run)
        try {
          if (stage.status === 'pending') { await launch(run); if (stage.status === 'skipped') finishStage(run); continue }
          if (stage.status !== 'running') continue
          const job = pending.get(run.id)
          if (job) {
            const settled = await Promise.race([job.then((value) => ({ value }), (error) => ({ error })), new Promise((resolve) => setTimeout(() => resolve(null), 10))])
            if (!settled) continue
            pending.delete(run.id)
            if (settled.error) { fail(run, settled.error); continue }
            finishStage(run, stage.type === 'plan' ? '已生成脚本和分镜' : typeof settled.value === 'string' && settled.value !== 'voice' ? settled.value : '配音完成')
            continue
          }
          if (stage.type === 'plan' || stage.type === 'voice') { fail(run, '程序重启时这个阶段被中断，请点「重跑」'); continue }
          poll(run)
        } catch (error) { pending.delete(run.id); fail(run, error) }
      }
    } finally { ticking = false }
  }

  function proceed(id) {
    const run = find(id)
    if (run.status !== 'waiting') throw Object.assign(new Error('这次运行没有在等待确认'), { code: 409 })
    advance(run)
    save()
    void tick()
    return run
  }
  /** 重跑某个阶段（默认当前阶段），后面的阶段重置。overwrite=true 时图片 / 视频全部重新生成，否则只补没成功的镜头。 */
  function rerun(id, body = {}) {
    const run = find(id)
    if (pending.has(run.id)) throw Object.assign(new Error('这个阶段还在进行中'), { code: 409 })
    const index = body.stageId ? run.stages.findIndex((stage) => stage.id === body.stageId) : run.stageIndex
    if (index < 0) throw Object.assign(new Error('找不到这个阶段'), { code: 404 })
    if (index > 0 && !run.planId) throw Object.assign(new Error('还没有策划，请先重跑第一个阶段'), { code: 409 })
    run.stages.forEach((stage, i) => { if (i >= index) Object.assign(stage, { status: 'pending', error: '', note: '', overwrite: i === index && body.overwrite === true }) })
    run.stageIndex = index
    run.status = 'running'
    run.updatedAt = now()
    delete run.endedAt
    save()
    void tick()
    return run
  }
  function cancel(id) {
    const run = find(id)
    if (!RUN_ACTIVE.has(run.status)) throw Object.assign(new Error('这次运行已经结束'), { code: 409 })
    pending.delete(run.id)
    run.status = 'cancelled'
    if (stageOf(run).status === 'running') setStage(run, { status: 'cancelled' })
    run.endedAt = now()
    save()
    return run
  }
  function remove(id) {
    const run = find(id)
    if (RUN_ACTIVE.has(run.status)) throw Object.assign(new Error('请先取消运行'), { code: 409 })
    runs = runs.filter((item) => item.id !== id)
    save()
    return { ok: true }
  }

  function begin() {
    timer = setInterval(() => { void tick() }, 1500)
    timer.unref?.()
    void tick()
    return () => clearInterval(timer)
  }

  return {
    dir, templates, start, proceed, rerun, cancel, remove, tick, begin,
    list: () => ({ templates: templates(), errors, runs: runs.slice(0, 30) }),
    get: (id) => find(id)
  }
}
