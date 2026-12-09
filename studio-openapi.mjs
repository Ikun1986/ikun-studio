// 开放 API：把工作台以 MCP（Streamable HTTP，JSON-RPC 2.0）和带令牌的 REST 形式开放给其他 AI 工具调用。
// 只在本机回环地址监听；每个请求都要带「Authorization: Bearer <令牌>」，令牌在「设置 → 开放 API」里生成。
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { createInterface } from 'node:readline'

export const MCP_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
const openError = (message, code = 400) => Object.assign(new Error(message), { code })
const bounded = (value, limit) => String(value ?? '').trim().slice(0, limit)
const clamp = (value, min, max, fallback) => {
  const n = Number(value)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
const DONE = new Set(['completed', 'failed', 'cancelled', 'unknown'])
const kindOf = (mime) => String(mime || '').split('/')[0]

const str = (description, extra = {}) => ({ type: 'string', description, ...extra })
const int = (description, extra = {}) => ({ type: 'integer', description, ...extra })
const schema = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false })

/** 工具清单。名称用 snake_case，描述写给调用方的模型看。 */
export const OPEN_TOOLS = [
  { name: 'ikun_status', title: '工作台状态', description: 'Check IKUN Studio: configured text/image/video models, FFmpeg, and running jobs. Call this first.', inputSchema: schema({}), readOnly: true },
  { name: 'list_models', title: '可用模型', description: 'List the model connections configured in IKUN Studio. Pass a returned id as `model` to other tools.', inputSchema: schema({ type: str('chat, image or video', { enum: ['chat', 'image', 'video'] }) }), readOnly: true },
  { name: 'chat', title: 'AI 对话', description: 'Ask a configured language model in IKUN Studio and get its text answer.', inputSchema: schema({ prompt: str('The message to send'), system: str('Optional system instruction'), model: str('Optional model id from list_models') }, ['prompt']) },
  { name: 'generate_image', title: '生成图片', description: 'Generate an image with the image model configured in IKUN Studio. Waits for the result by default and returns the saved asset (id, url and local file path).',
    inputSchema: schema({ prompt: str('Image prompt'), reference_asset_id: str('Optional asset id of a reference image (image-to-image)'), size: str('Optional size, e.g. 1024x1024'),
      aspect_ratio: str('Optional aspect ratio, e.g. 9:16'), model: str('Optional model id from list_models'), project_id: str('Optional project id'),
      wait: { type: 'boolean', description: 'Wait for the image (default true)' } }, ['prompt']) },
  { name: 'generate_video', title: '生成视频', description: 'Generate a video with the video model configured in IKUN Studio. Video jobs take minutes: by default returns a task id at once; poll get_task, or set wait=true.',
    inputSchema: schema({ prompt: str('Video prompt'), reference_asset_id: str('Optional asset id of a first-frame image (image-to-video)'), duration: int('Optional seconds'),
      aspect_ratio: str('Optional aspect ratio, e.g. 9:16'), model: str('Optional model id from list_models'), project_id: str('Optional project id'),
      wait: { type: 'boolean', description: 'Wait up to 10 minutes for the video (default false)' } }, ['prompt']) },
  { name: 'get_task', title: '查询任务', description: 'Get the status of an image/video task and its output assets once completed.', inputSchema: schema({ task_id: str('Task id returned by generate_image or generate_video') }, ['task_id']), readOnly: true },
  { name: 'list_assets', title: '素材库', description: 'List assets (images, videos, audio) in the IKUN Studio library, newest first.',
    inputSchema: schema({ type: str('image, video or audio', { enum: ['image', 'video', 'audio'] }), query: str('Filter by name'), limit: int('Max results (default 20, max 100)') }), readOnly: true },
  { name: 'import_file', title: '导入文件', description: 'Import a local image/video/audio file (absolute path on this computer) into the IKUN Studio library so other tools can use it.',
    inputSchema: schema({ path: str('Absolute file path'), project_id: str('Optional project id') }, ['path']) },
  { name: 'create_film', title: 'AI 短片', description: 'Turn a one-line idea into a short-film plan: script plus storyboard shots, using the configured language model. Returns the plan.',
    inputSchema: schema({ idea: str('The idea in one or two sentences'), platform: str('douyin, xiaohongshu, bilibili, youtube or vlog', { enum: ['douyin', 'xiaohongshu', 'bilibili', 'youtube', 'vlog'] }),
      shot_count: int('Number of shots (2-12, default 5)'), seconds: int('Target length in seconds'), style: str('Visual style'), project_id: str('Optional project id') }, ['idea']) },
  { name: 'create_plan', title: '新建策划', description: 'Save a content plan or short film you have written: title, topic, script and storyboard shots. Unlike create_film this does not call another model. The plan appears in the plan board (and in AI short films when it has shots).',
    inputSchema: schema({ title: str('Title'), topic: str('Topic or idea'), style: str('Visual style shared by all shots'), hook: str('Opening hook'), script: str('Narration / script'),
      platform: str('douyin, xiaohongshu, bilibili, youtube or vlog', { enum: ['douyin', 'xiaohongshu', 'bilibili', 'youtube', 'vlog'] }), tags: { type: 'array', items: { type: 'string' } },
      shots: { type: 'array', description: 'Storyboard shots in order', items: { type: 'object', additionalProperties: false, required: ['visual'], properties: {
        visual: str('What the shot shows; usable directly as an image prompt'), camera: str('Framing and camera move'), dialogue: str('Caption or voice-over'), duration: int('Seconds') } } },
      project_id: str('Optional project id') }, ['title']) },
  { name: 'list_plans', title: '策划列表', description: 'List content plans and short films with their progress.', inputSchema: schema({}), readOnly: true },
  { name: 'get_plan', title: '策划详情', description: 'Get a plan with its script and every shot (prompt, image/video status and asset ids).', inputSchema: schema({ plan_id: str('Plan id') }, ['plan_id']), readOnly: true },
  { name: 'plan_generate', title: '分镜生成', description: 'Generate storyboard images (step=image) or animate shots into videos (step=video) for a plan. Runs in the background; poll get_plan.',
    inputSchema: schema({ plan_id: str('Plan id'), step: str('image or video', { enum: ['image', 'video'] }), shot_ids: { type: 'array', items: { type: 'string' }, description: 'Optional shot ids; default all shots still missing a result' } }, ['plan_id', 'step']) },
  { name: 'plan_compose', title: '合成成片', description: 'Cut the plan\'s shots into one finished video with FFmpeg (captions included). Returns a render; poll get_render.', inputSchema: schema({ plan_id: str('Plan id') }, ['plan_id']) },
  { name: 'edit_video', title: '剪辑导出', description: 'Cut assets into one video with FFmpeg: trim, order, captions, background music, aspect ratio. Returns a render; poll get_render.',
    inputSchema: schema({
      clips: { type: 'array', minItems: 1, description: 'Clips in order', items: { type: 'object', additionalProperties: false, required: ['asset_id'], properties: {
        asset_id: str('Image or video asset id'), start: { type: 'number', description: 'Trim start (s)' }, end: { type: 'number', description: 'Trim end (s)' },
        duration: { type: 'number', description: 'Seconds to show an image' }, caption: str('Caption burned in during this clip') } } },
      size: str('9:16, 16:9, 1:1, 3:4, 4:3 or source'), fit: str('crop, pad or blur', { enum: ['crop', 'pad', 'blur'] }), bgm_asset_id: str('Optional audio asset id for music'),
      name: str('Output file name'), project_id: str('Optional project id') }, ['clips']) },
  { name: 'get_render', title: '导出进度', description: 'Get the progress of a render and the finished video asset.', inputSchema: schema({ render_id: str('Render id') }, ['render_id']), readOnly: true },
  { name: 'list_canvases', title: '节点画布', description: 'List node canvases (ComfyUI-style workflows) in IKUN Studio.', inputSchema: schema({}), readOnly: true },
  { name: 'run_canvas', title: '运行画布', description: 'Run every node of a canvas workflow and wait up to 10 minutes for the outputs.', inputSchema: schema({ canvas_id: str('Canvas id') }, ['canvas_id']) }
]

// ---------- 对话即创作：助手在对话里能用的工具（与开放 API 共用实现） ----------
const ASSISTANT_TOOLS = ['generate_image', 'generate_video', 'get_task', 'list_assets', 'create_plan', 'list_plans', 'get_plan', 'plan_generate', 'plan_compose', 'edit_video', 'get_render', 'list_canvases', 'run_canvas']
/** 会产生服务商费用或调用外部程序的工具。 */
export const PAID_TOOLS = new Set(['generate_image', 'generate_video', 'plan_generate', 'run_canvas', 'call_mcp'])
const asFunction = (tool) => ({ type: 'function', function: { name: tool.name, description: tool.description, parameters: tool.inputSchema } })
export const assistantFunctions = (pluginTools = []) => [...OPEN_TOOLS.filter((tool) => ASSISTANT_TOOLS.includes(tool.name)), ...pluginTools].map(asFunction)
/** approval：paid = 只确认会计费 / 调外部程序的；always = 每次都确认；never = 全部自动执行。 */
export function assistantNeedsApproval(name, approval = 'paid') {
  if (approval === 'never') return false
  if (approval === 'always') return !['get_task', 'list_assets', 'list_plans', 'get_plan', 'get_render', 'list_canvases'].includes(name)
  return PAID_TOOLS.has(name)
}
export function assistantDescribe(name, args = {}, pluginTools = []) {
  const tool = [...OPEN_TOOLS, ...pluginTools].find((item) => item.name === name)
  return { title: tool?.title || (name === 'call_mcp' ? 'MCP 工具：' + bounded(args.name, 80) : name), prompt: bounded(args.prompt || args.idea || args.title || args.code || args.blend_file || '', 2000) }
}
export const ASSISTANT_INSTRUCTIONS = [
  '你是 IKUN Studio 的创作助手，运行在用户自己的视频工作台里。除了对话，你可以直接调用工具完成创作：',
  'generate_image 出图；generate_video 出视频（以图生视频时把图片的 asset_id 填进 reference_asset_id）；create_plan 把创意写成带分镜的短片策划；plan_generate 给策划批量出分镜画面或视频；plan_compose 合成成片；edit_video 用素材剪辑导出；list_assets 查素材库。',
  '如果启用了插件，还可以：jianying_export 生成剪映草稿让用户在剪映里接着剪；davinci_export 导出达芬奇时间线；davinci_grade 用达芬奇 Studio 调色渲染；blender_render / blender_script 用 Blender 渲染或建模。',
  '用户想要图片或视频时直接调用工具生成，不要只给提示词；提示词写具体（主体、动作、场景、光线、构图、画风）。',
  '生成的图片和视频会自动显示在对话里，回复里不要贴链接或文件路径，用一两句话说明做了什么即可。',
  '生成会按用户配置的服务商计费：只生成用户需要的数量，用户没要求时不要批量生成。工具返回 error 时，把原因如实告诉用户。'
].join('\n')

/** 供 OpenAI 兼容的函数调用（REST 模式）使用的格式。 */
export const openAiFunctions = () => OPEN_TOOLS.map((tool) => ({ type: 'function', function: { name: tool.name, description: tool.description, parameters: tool.inputSchema } }))

export function createOpenApi(io) {
  const { studio, workbench } = io
  const pluginTools = () => io.plugins?.tools() || []
  const allTools = () => [...OPEN_TOOLS, ...pluginTools()]
  let config = { enabled: false, token: '', conversations: {}, ...(io.readConfig() || {}) }
  const save = () => io.writeConfig(config)
  const newToken = () => 'ikun_' + randomBytes(24).toString('base64url')

  function publicConfig() {
    return { enabled: config.enabled, hasToken: Boolean(config.token), token: config.token, tools: allTools().map(({ name, title, description, readOnly }) => ({ name, title, description, readOnly: Boolean(readOnly) })) }
  }
  function update(body = {}) {
    if (typeof body.enabled === 'boolean') config.enabled = body.enabled
    if (body.regenerate || (config.enabled && !config.token)) config.token = newToken()
    save()
    return publicConfig()
  }
  function authorized(header) {
    if (!config.enabled || !config.token) return false
    const match = /^Bearer\s+(\S+)$/i.exec(String(header || ''))
    if (!match) return false
    const given = Buffer.from(match[1])
    const want = Buffer.from(config.token)
    return given.length === want.length && timingSafeEqual(given, want)
  }

  // ---------- 工具实现 ----------
  function asset(record, origin) {
    const url = record.url || '/api/studio/assets/' + record.id + '/content'
    return { id: record.id, name: record.name, type: kindOf(record.mime), mime: record.mime, size: record.size,
      url: origin + url, path: io.assetFile(record) || undefined, projectId: record.projectId || undefined, prompt: record.prompt || undefined }
  }
  function modelRef(type, id) {
    if (!id) return {}
    const { models } = io.listModels()
    const hit = models.find((m) => m.type === type && (m.id === id || m.model === id || m.name === id))
    if (!hit) throw openError('找不到模型「' + id + '」，请用 list_models 查看可用模型')
    if (!hit.configured) throw openError('模型「' + id + '」还没有配置凭据')
    return { connectionId: hit.connectionId, model: hit.model }
  }
  function conversationFor(projectId = '') {
    const key = projectId || '_'
    const known = config.conversations?.[key]
    if (known && studio.hasConversation(known)) return known
    const id = studio.createConversation({ title: '开放 API 调用', projectId }).id
    config.conversations = { ...config.conversations, [key]: id }
    save()
    return id
  }
  function taskView(taskId, origin) {
    const { tasks, assets } = studio.lookup()
    const task = tasks.find((row) => row.id === taskId)
    if (!task) throw openError('任务不存在', 404)
    return {
      task_id: task.id, status: task.status, kind: task.kind, model: task.model, error: task.error || undefined,
      assets: assets.filter((row) => row.taskId === task.id).map((row) => asset(row, origin))
    }
  }
  async function waitTask(taskId, seconds, origin, signal) {
    const end = Date.now() + seconds * 1000
    for (;;) {
      const view = taskView(taskId, origin)
      if (DONE.has(view.status) || Date.now() > end || signal?.aborted) return view
      await sleep(1000)
    }
  }
  async function generate(kind, args, origin, signal, ctx = {}) {
    const prompt = bounded(args.prompt, 8000)
    if (!prompt) throw openError('请提供提示词 prompt')
    const projectId = bounded(args.project_id, 80)
    if (projectId) studio.projectId(projectId)
    const reference = bounded(args.reference_asset_id, 80)
    if (reference) studio.asset(reference)
    const parameters = {}
    for (const key of kind === 'image' ? ['size', 'aspect_ratio'] : ['aspect_ratio']) if (args[key]) parameters[key] = bounded(args[key], 40)
    if (kind === 'video' && args.duration) parameters.duration = clamp(args.duration, 1, 60, 5)
    const target = ctx.conversationId || conversationFor(projectId)
    const { task } = studio.send(target, { mode: kind, requestId: io.newId(), text: prompt, parameters,
      assetIds: reference ? [reference] : [], ...modelRef(kind, bounded(args.model, 300)),
      ...(ctx.conversationId ? { origin: 'assistant', parentTaskId: ctx.parentTaskId } : {}) })
    const wait = args.wait ?? kind === 'image'
    if (!wait) return { ...taskView(task.id, origin), hint: '用 get_task 查询进度' }
    return waitTask(task.id, kind === 'image' ? 180 : 600, origin, signal)
  }
  function planView(plan, origin) {
    const assets = studio.lookup().assets
    const link = (id) => { const row = id && assets.find((a) => a.id === id); return row ? asset(row, origin) : undefined }
    return {
      plan_id: plan.id, title: plan.title, platform: plan.platform, stage: plan.stage, topic: plan.topic, style: plan.style, hook: plan.hook, script: plan.script, tags: plan.tags,
      final: link(plan.finalAssetId), render: plan.render ? { render_id: plan.render.id, status: plan.render.status, progress: plan.render.progress } : undefined,
      shots: plan.shots.map((shot, index) => ({ shot_id: shot.id, index: index + 1, visual: shot.visual, camera: shot.camera, dialogue: shot.dialogue, duration: shot.duration,
        image: { status: shot.image?.status, error: shot.image?.error || undefined, asset: link(shot.imageAssetId) },
        video: { status: shot.video?.status, error: shot.video?.error || undefined, asset: link(shot.videoAssetId) } }))
    }
  }
  function renderView(id, origin) {
    const row = workbench.summary().renders.find((item) => item.id === id)
    if (!row) throw openError('导出任务不存在', 404)
    const output = row.outputAssetId && studio.lookup().assets.find((a) => a.id === row.outputAssetId)
    return { render_id: row.id, status: row.status, progress: row.progress, error: row.error || undefined, output: output ? asset(output, origin) : undefined, copied_to: row.copiedTo || undefined }
  }

  const handlers = {
    ikun_status: () => {
      const { models, defaults } = io.listModels()
      const pick = (type) => models.filter((m) => m.type === type && m.configured).map((m) => ({ id: m.id, name: m.name, provider: m.provider, default: m.id === defaults[type] }))
      const ffmpeg = workbench.ffmpegInfo()
      const { tasks } = studio.lookup()
      return { app: 'IKUN Studio', version: io.version, models: { chat: pick('chat'), image: pick('image'), video: pick('video') },
        ffmpeg: { available: Boolean(ffmpeg.available), version: ffmpeg.version }, running_tasks: tasks.filter((t) => !DONE.has(t.status)).length }
    },
    list_models: (args) => {
      const { models, defaults } = io.listModels()
      return { models: models.filter((m) => !args.type || m.type === args.type).map((m) => ({ id: m.id, type: m.type, name: m.name, model: m.model, provider: m.provider, configured: m.configured, default: m.id === defaults[m.type] })) }
    },
    chat: async (args, origin, signal) => {
      const prompt = bounded(args.prompt, 24000)
      if (!prompt) throw openError('请提供 prompt')
      const messages = [...(args.system ? [{ role: 'system', content: bounded(args.system, 8000) }] : []), { role: 'user', content: prompt }]
      const text = await io.language({ ...modelRef('chat', bounded(args.model, 300)), messages, signal })
      return { text: text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim() }
    },
    generate_image: (args, origin, signal, ctx) => generate('image', args, origin, signal, ctx),
    generate_video: (args, origin, signal, ctx) => generate('video', args, origin, signal, ctx),
    get_task: (args, origin) => taskView(bounded(args.task_id, 80), origin),
    list_assets: (args, origin) => {
      const query = bounded(args.query, 100).toLowerCase()
      const limit = clamp(args.limit, 1, 100, 20)
      const rows = studio.lookup().assets.filter((row) => (!args.type || kindOf(row.mime) === args.type) && (!query || String(row.name || '').toLowerCase().includes(query)))
      return { total: rows.length, assets: rows.slice(0, limit).map((row) => asset(row, origin)) }
    },
    import_file: async (args, origin) => asset(await io.importLocal(bounded(args.path, 1000), bounded(args.project_id, 80)), origin),
    create_film: async (args, origin) => planView(await workbench.createFilm({ idea: args.idea, platform: args.platform, count: args.shot_count, seconds: args.seconds, style: args.style, projectId: args.project_id }), origin),
    create_plan: (args, origin, signal, ctx = {}) => {
      const shots = (Array.isArray(args.shots) ? args.shots : []).slice(0, 60).map((shot) => ({ visual: shot?.visual, camera: shot?.camera, dialogue: shot?.dialogue, duration: shot?.duration }))
      const created = workbench.createPlan({ title: args.title, topic: args.topic, style: args.style, hook: args.hook, script: args.script, tags: args.tags,
        platform: args.platform, projectId: args.project_id || ctx.projectId || '', origin: shots.length ? 'pipeline' : 'manual', stage: shots.length ? 'storyboard' : args.script ? 'script' : 'idea' })
      return planView(shots.length ? workbench.updatePlan(created.id, { shots }) : workbench.getPlan(created.id), origin)
    },
    list_plans: () => ({ plans: workbench.summary().plans.map((p) => ({ plan_id: p.id, title: p.title, platform: p.platform, stage: p.stage, film: p.origin === 'pipeline', shots: p.shots, images: p.images, videos: p.videos, final_asset_id: p.finalAssetId || undefined })) }),
    get_plan: (args, origin) => planView(workbench.getPlan(bounded(args.plan_id, 80)), origin),
    plan_generate: (args, origin) => {
      const result = workbench.generate(bounded(args.plan_id, 80), { step: args.step, shotIds: Array.isArray(args.shot_ids) ? args.shot_ids.map((id) => bounded(id, 80)) : undefined, overwrite: Array.isArray(args.shot_ids) && args.shot_ids.length > 0 })
      return { queued: result.queued, skipped: result.skipped, errors: result.errors, plan: planView(result.plan, origin) }
    },
    plan_compose: (args, origin) => renderView(workbench.compose(bounded(args.plan_id, 80), { captions: { enabled: true } }).id, origin),
    edit_video: (args, origin) => {
      const clips = (Array.isArray(args.clips) ? args.clips : []).map((clip) => ({ assetId: bounded(clip?.asset_id, 80), start: clip?.start, end: clip?.end, duration: clip?.duration, caption: clip?.caption }))
      const render = workbench.createRender({ clips, size: args.size, fit: args.fit, name: args.name, projectId: args.project_id,
        captions: { enabled: clips.some((c) => c.caption) }, bgm: args.bgm_asset_id ? { assetId: bounded(args.bgm_asset_id, 80), volume: 0.5 } : undefined })
      return renderView(render.id, origin)
    },
    get_render: (args, origin) => renderView(bounded(args.render_id, 80), origin),
    list_canvases: () => ({ canvases: workbench.summary().canvases.map((c) => ({ canvas_id: c.id, title: c.title, nodes: c.nodes, updated_at: c.updatedAt })) }),
    run_canvas: async (args, origin, signal) => {
      const id = bounded(args.canvas_id, 80)
      workbench.runGraph(id, {})
      const end = Date.now() + 600000
      let status
      do {
        await sleep(1000)
        status = workbench.graphStatus(id)
      } while (status.run?.status === 'running' && Date.now() < end && !signal?.aborted)
      const assets = studio.lookup().assets
      const outputs = Object.entries(status.outputs || {}).map(([nodeId, out]) => ({ node_id: nodeId, status: out.status, error: out.error || undefined,
        values: Object.fromEntries(Object.entries(out.output || {}).map(([port, value]) => [port, [].concat(value || []).map((v) => v?.assetId ? asset(assets.find((a) => a.id === v.assetId) || { id: v.assetId }, origin) : v?.text ?? v)])) }))
      return { status: status.run?.status, error: status.run?.error || undefined, outputs }
    }
  }

  async function callTool(name, args = {}, origin = '', signal, ctx) {
    if (args === null || typeof args !== 'object' || Array.isArray(args)) throw openError('工具参数必须是对象')
    if (Object.hasOwn(handlers, name)) return handlers[name](args, origin, signal, ctx)
    if (pluginTools().some((tool) => tool.name === name)) return io.plugins.call(name, args, { ...ctx, signal })
    throw openError('未知工具：' + name, 404)
  }

  // ---------- MCP（JSON-RPC 2.0）----------
  async function rpc(message, origin, signal) {
    const reply = (result) => ({ jsonrpc: '2.0', id: message.id, result })
    const fail = (code, text) => ({ jsonrpc: '2.0', id: message.id ?? null, error: { code, message: text } })
    if (!message || message.jsonrpc !== '2.0' || typeof message.method !== 'string') return fail(-32600, 'Invalid Request')
    const notification = message.id === undefined || message.id === null
    if (notification) return null
    switch (message.method) {
      case 'initialize': {
        const asked = message.params?.protocolVersion
        return reply({ protocolVersion: MCP_VERSIONS.includes(asked) ? asked : MCP_VERSIONS[0], capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'ikun-studio', title: 'IKUN Studio', version: io.version },
          instructions: 'IKUN Studio 是本机的视频创作工作台：可以对话、生成图片和视频、把创意做成分镜短片、用 FFmpeg 剪辑导出。先调用 ikun_status 了解已配置的模型。生成会按用户配置的服务商计费。' })
      }
      case 'ping': return reply({})
      case 'tools/list': return reply({ tools: allTools().map(({ name, title, description, inputSchema, readOnly }) => ({ name, title, description, inputSchema, annotations: { title, readOnlyHint: Boolean(readOnly), openWorldHint: !readOnly } })) })
      case 'tools/call': {
        const name = message.params?.name
        if (!allTools().some((tool) => tool.name === name)) return fail(-32602, '未知工具：' + name)
        try {
          const result = await callTool(name, message.params?.arguments || {}, origin, signal)
          return reply({ content: [{ type: 'text', text: JSON.stringify(result, null, 2) }], structuredContent: result, isError: false })
        } catch (error) {
          return reply({ content: [{ type: 'text', text: io.sanitize(error) }], isError: true })
        }
      }
      default: return fail(-32601, 'Method not found: ' + message.method)
    }
  }
  /** 处理一次 POST /mcp：单条或批量消息；全部是通知时返回 202。 */
  async function handleMcp(body, origin, signal) {
    if (Array.isArray(body)) {
      const out = (await Promise.all(body.map((m) => rpc(m, origin, signal)))).filter(Boolean)
      return out.length ? { status: 200, body: out } : { status: 202 }
    }
    const out = await rpc(body, origin, signal)
    return out ? { status: 200, body: out } : { status: 202 }
  }

  /** 设置页展示的接入配置。 */
  function clientConfigs(origin) {
    const url = origin + '/mcp'
    const header = 'Bearer ' + config.token
    const bridge = io.bridgeCommand()
    return {
      url, rest: origin + '/api/open/tools',
      claudeCode: 'claude mcp add --transport http ikun-studio ' + url + ' --header "Authorization: ' + header + '"',
      cursor: JSON.stringify({ mcpServers: { 'ikun-studio': { url, headers: { Authorization: header } } } }, null, 2),
      claudeDesktop: JSON.stringify({ mcpServers: { 'ikun-studio': { command: bridge.command, args: bridge.args } } }, null, 2),
      curl: 'curl -X POST ' + origin + '/api/open/tools/ikun_status -H "Authorization: ' + header + '" -H "Content-Type: application/json" -d "{}"'
    }
  }

  return { publicConfig, update, authorized, callTool, handleMcp, clientConfigs, enabled: () => config.enabled, token: () => config.token,
    functions: () => allTools().map(asFunction) }
}

/** stdio ↔ HTTP 桥：给只支持命令行 MCP 的客户端（如 Claude Desktop）用。逐行读 JSON-RPC，转发到正在运行的工作台。 */
export async function runStdioBridge({ readConfig, port, input = process.stdin, output = process.stdout, fetchImpl = fetch }) {
  const lines = createInterface({ input, crlfDelay: Infinity })
  const write = (value) => output.write(JSON.stringify(value) + '\n')
  for await (const line of lines) {
    if (!line.trim()) continue
    let message
    try { message = JSON.parse(line) } catch { write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); continue }
    const config = readConfig() || {}
    try {
      const response = await fetchImpl('http://127.0.0.1:' + port + '/mcp', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: 'Bearer ' + (config.token || '') },
        body: JSON.stringify(message)
      })
      if (response.status === 202) continue
      const text = await response.text()
      if (!response.ok) {
        let reason = text
        try { reason = JSON.parse(text).error || text } catch { /* 原文 */ }
        if (message.id !== undefined) write({ jsonrpc: '2.0', id: message.id, error: { code: -32000, message: String(reason).slice(0, 300) } })
        continue
      }
      output.write(text.trim() + '\n')
    } catch {
      if (message.id !== undefined) write({ jsonrpc: '2.0', id: message.id, error: { code: -32000, message: 'IKUN Studio 没有运行，请先打开工作台（端口 ' + port + '）' } })
    }
  }
}
