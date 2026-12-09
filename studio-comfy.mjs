// 本机 ComfyUI 客户端：分析 API 格式工作流、绑定输入、提交 /prompt、轮询 /history、下载 /view 结果。
const comfyError = (message, code = 400) => Object.assign(new Error(message), { code })
const IMAGE_EXT = /\.(png|jpe?g|webp|gif)$/i
const VIDEO_EXT = /\.(mp4|webm|mov|m4v)$/i

export function normalizeComfyUrl(value) {
  const raw = String(value || 'http://127.0.0.1:8188').trim().replace(/\/+$/, '')
  let url
  try { url = new URL(raw) } catch { throw comfyError('ComfyUI 地址无效，例如 http://127.0.0.1:8188') }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw comfyError('ComfyUI 地址只支持 http(s)')
  return url.origin + url.pathname.replace(/\/+$/, '')
}

/** 解析工作流 JSON，给出可绑定的输入建议。只接受“导出 (API)”格式。 */
export function analyzeWorkflow(source) {
  let workflow = source
  if (typeof source === 'string') {
    try { workflow = JSON.parse(source) } catch { throw comfyError('工作流不是有效的 JSON') }
  }
  if (!workflow || typeof workflow !== 'object' || Array.isArray(workflow)) throw comfyError('工作流格式无效')
  if (Array.isArray(workflow.nodes) && Array.isArray(workflow.links)) {
    throw comfyError('这是界面格式的工作流。请在 ComfyUI 菜单选择「导出 (API)」/ Export (API) 后再粘贴')
  }
  const nodes = Object.entries(workflow).filter(([, node]) => node && typeof node === 'object' && typeof node.class_type === 'string')
  if (!nodes.length) throw comfyError('没有在工作流里找到节点（需要 API 格式，每个节点含 class_type 和 inputs）')
  const suggestions = []
  const title = (id, node) => (node._meta?.title || node.class_type) + ' #' + id
  for (const [id, node] of nodes) {
    const inputs = node.inputs || {}
    for (const [field, value] of Object.entries(inputs)) {
      if (Array.isArray(value)) continue
      const target = id + '.inputs.' + field
      if (field === 'text' && typeof value === 'string' && /CLIPTextEncode|Prompt|Text/i.test(node.class_type)) {
        const negative = /negative|反向|负面/i.test(node._meta?.title || '')
        suggestions.push({ target, type: 'text', label: title(id, node), name: negative ? 'negative' : 'prompt', default: value })
      } else if (field === 'image' && /LoadImage/i.test(node.class_type)) {
        suggestions.push({ target, type: 'image', label: title(id, node), name: 'image', default: value })
      } else if (['seed', 'noise_seed'].includes(field)) {
        suggestions.push({ target, type: 'seed', label: title(id, node), name: 'seed', default: value })
      } else if (['width', 'height', 'steps', 'cfg', 'denoise', 'length', 'frame_rate', 'batch_size'].includes(field) && typeof value === 'number') {
        suggestions.push({ target, type: 'number', label: title(id, node) + ' · ' + field, name: field, default: value })
      }
    }
  }
  const outputs = nodes.filter(([, node]) => /SaveImage|PreviewImage|SaveVideo|VHS_VideoCombine|SaveAnimated|SaveWEBM/i.test(node.class_type)).map(([id, node]) => ({ id, label: title(id, node) }))
  // 同名输入加序号，保证端口名唯一
  const seen = new Map()
  for (const item of suggestions) {
    const count = seen.get(item.name) || 0
    seen.set(item.name, count + 1)
    if (count) item.name += count + 1
  }
  return { nodeCount: nodes.length, suggestions, outputs }
}

/** 按绑定把值写入工作流的深拷贝。 */
export function applyBindings(workflow, bindings, values) {
  const copy = structuredClone(workflow)
  for (const binding of bindings) {
    if (!(binding.name in values)) continue
    const [id, inputs, field] = binding.target.split('.')
    if (inputs !== 'inputs' || !copy[id]?.inputs || !Object.hasOwn(copy[id].inputs, field)) throw comfyError('绑定的输入不存在：' + binding.target)
    copy[id].inputs[field] = values[binding.name]
  }
  return copy
}

export function randomizeSeeds(workflow) {
  for (const node of Object.values(workflow)) {
    for (const field of ['seed', 'noise_seed']) {
      if (node?.inputs && typeof node.inputs[field] === 'number') node.inputs[field] = Math.floor(Math.random() * 2 ** 48)
    }
  }
  return workflow
}

export function createComfyClient({ fetch: fetcher = fetch } = {}) {
  async function json(url, init = {}, timeout = 30000) {
    let response
    try {
      response = await fetcher(url, { ...init, signal: init.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(timeout)]) : AbortSignal.timeout(timeout) })
    } catch (error) {
      if (init.signal?.aborted) throw error
      throw comfyError('连不上 ComfyUI（' + url.split('/').slice(0, 3).join('/') + '）。请先启动 ComfyUI，并确认地址和端口', 502)
    }
    const text = await response.text()
    let data
    try { data = text ? JSON.parse(text) : {} } catch { data = { raw: text } }
    if (!response.ok) {
      const detail = data?.error?.message || data?.error || data?.raw || ''
      const nodes = data?.node_errors ? Object.values(data.node_errors).flatMap((n) => (n.errors || []).map((e) => (n.class_type || '') + '：' + (e.message || '') + (e.details ? '（' + e.details + '）' : ''))) : []
      throw comfyError('ComfyUI 拒绝了工作流：' + [typeof detail === 'string' ? detail : JSON.stringify(detail), ...nodes].filter(Boolean).join('；').slice(0, 600), 422)
    }
    return data
  }
  async function check(base) {
    const stats = await json(base + '/system_stats', {}, 5000)
    return { ok: true, version: stats?.system?.comfyui_version || '', devices: (stats?.devices || []).map((d) => d.name).slice(0, 3) }
  }
  async function upload(base, bytes, name, mime) {
    const form = new FormData()
    form.append('image', new Blob([bytes], { type: mime || 'image/png' }), name)
    form.append('overwrite', 'true')
    const data = await json(base + '/upload/image', { method: 'POST', body: form }, 60000)
    return (data.subfolder ? data.subfolder + '/' : '') + data.name
  }
  /** 运行工作流，返回下载好的文件 [{ bytes, filename, kind, mime }]。 */
  async function run(base, workflow, { signal, onProgress } = {}) {
    const clientId = 'ikun-' + Math.random().toString(36).slice(2)
    const submitted = await json(base + '/prompt', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt: workflow, client_id: clientId }), signal })
    if (submitted.node_errors && Object.keys(submitted.node_errors).length) throw comfyError('工作流节点有错误，请在 ComfyUI 中检查', 422)
    const promptId = submitted.prompt_id
    if (!promptId) throw comfyError('ComfyUI 没有返回任务编号', 502)
    const deadline = Date.now() + 60 * 60 * 1000
    const abort = () => { void fetcher(base + '/interrupt', { method: 'POST' }).catch(() => {}) }
    signal?.addEventListener('abort', abort, { once: true })
    try {
      while (Date.now() < deadline) {
        if (signal?.aborted) throw Object.assign(new Error('已取消'), { name: 'AbortError', code: 499 })
        const history = await json(base + '/history/' + encodeURIComponent(promptId), { signal })
        const entry = history[promptId]
        if (entry) {
          if (entry.status?.status_str === 'error') {
            const message = (entry.status.messages || []).find((m) => m[0] === 'execution_error')?.[1]
            throw comfyError('ComfyUI 执行失败：' + (message ? (message.node_type || '') + ' ' + (message.exception_message || '') : '未知错误').trim().slice(0, 500), 422)
          }
          if (entry.status?.completed !== false && entry.outputs) return download(base, entry.outputs)
        } else {
          const queue = await json(base + '/queue', { signal }).catch(() => null)
          const ahead = queue?.queue_pending?.findIndex((item) => item[1] === promptId)
          onProgress?.(ahead >= 0 ? 'queued:' + (ahead + 1) : 'running')
        }
        await new Promise((resolve) => setTimeout(resolve, 1000))
      }
      throw comfyError('等待 ComfyUI 超时', 504)
    } finally { signal?.removeEventListener('abort', abort) }
  }
  async function download(base, outputs) {
    const files = []
    for (const output of Object.values(outputs)) {
      for (const item of [...(output.images || []), ...(output.gifs || []), ...(output.videos || []), ...(output.video || [])]) {
        if (!item?.filename || item.type === 'temp' && !IMAGE_EXT.test(item.filename) && !VIDEO_EXT.test(item.filename)) continue
        const query = new URLSearchParams({ filename: item.filename, subfolder: item.subfolder || '', type: item.type || 'output' })
        const response = await fetcher(base + '/view?' + query, { signal: AbortSignal.timeout(300000) })
        if (!response.ok) throw comfyError('下载 ComfyUI 结果失败：HTTP ' + response.status, 502)
        const kind = VIDEO_EXT.test(item.filename) ? 'video' : 'image'
        files.push({ bytes: Buffer.from(await response.arrayBuffer()), filename: item.filename, kind, mime: response.headers.get('content-type') || '', temp: item.type === 'temp' })
      }
    }
    const saved = files.some((f) => !f.temp) ? files.filter((f) => !f.temp) : files
    if (!saved.length) throw comfyError('工作流运行完成，但没有图片或视频输出。请添加 SaveImage 或视频保存节点', 422)
    return saved
  }
  return { check, upload, run }
}
