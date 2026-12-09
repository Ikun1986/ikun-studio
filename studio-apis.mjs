// 第三方 API 接入：保存请求模板，按变量填充后调用，并把结果转成文本、JSON 或素材。
const BLOCKED = new Set(['__proto__', 'constructor', 'prototype'])
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
const OUTPUTS = ['text', 'json', 'image', 'video', 'audio']
const INPUT_TYPES = ['text', 'image', 'json']
const PLACEHOLDER = /{{\s*([A-Za-z_][\w]*(?:\.(?:base64|url))?)\s*}}/g
const SECRET_HEADER = /^(authorization|x-api-key|api-key|x-goog-api-key|x-token|token|cookie|x-auth-token)$/i
const MEDIA_LIMIT = 512 * 1024 * 1024

const apiError = (message, code = 400) => Object.assign(new Error(message), { code })
const bounded = (value, limit) => String(value ?? '').trim().slice(0, limit)
const records = (value) => Array.isArray(value) ? value : []

export function readPath(value, path) {
  if (!path) return value
  for (const part of String(path).split('.')) {
    if (BLOCKED.has(part)) return undefined
    if (value == null || typeof value !== 'object') return undefined
    if (Array.isArray(value) && /^-?\d+$/.test(part)) value = value.at(Number(part))
    else if (Object.hasOwn(value, part)) value = value[part]
    else return undefined
  }
  return value
}

const dotPath = (value, field) => {
  const path = bounded(value, 256)
  if (path && !path.split('.').every((part) => /^[\w-]+$/.test(part) && !BLOCKED.has(part))) throw apiError(field + ' 请使用点路径，例如 data.0.url')
  return path
}

function checkUrl(value, field = 'URL') {
  const raw = bounded(value, 2000)
  let url
  try { url = new URL(raw.replace(PLACEHOLDER, 'x')) } catch { throw apiError(field + ' 需要完整的 http(s) 地址') }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw apiError(field + ' 只支持不含账号密码的 http(s) 地址')
  return raw
}

/** 校验并整理一个 API 定义。previous 用于保留未改动的密钥头。 */
export function cleanApi(body, previous, seal = (v) => v) {
  const name = bounded(body.name, 80)
  if (!name) throw apiError('请填写 API 名称')
  const method = METHODS.includes(String(body.method).toUpperCase()) ? String(body.method).toUpperCase() : 'POST'
  const oldHeaders = new Map(records(previous?.headers).map((h) => [h.name.toLowerCase(), h]))
  const headers = records(body.headers).slice(0, 30).map((h) => {
    const headerName = bounded(h?.name, 100)
    if (!/^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/.test(headerName)) throw apiError('请求头名称无效：' + headerName)
    const secret = h.secret === true || SECRET_HEADER.test(headerName)
    let value = String(h?.value ?? '')
    const old = oldHeaders.get(headerName.toLowerCase())
    if (secret && (value === '' || /^••••/.test(value)) && old) return { name: headerName, value: old.value, secret: true, preview: old.preview || '' }
    if (/[\r\n]/.test(value) || value.length > 8000) throw apiError('请求头的值无效：' + headerName)
    return secret && value ? { name: headerName, value: seal(value), secret, preview: value.slice(-4) } : { name: headerName, value, secret }
  }).filter((h) => h.name)
  let bodyTemplate = ''
  if (!['GET', 'DELETE'].includes(method) && body.body) {
    bodyTemplate = String(body.body).slice(0, 64000)
    try { JSON.parse(bodyTemplate) } catch { throw apiError('请求体需要是合法 JSON（变量写在字符串里，如 "{{prompt}}"）') }
  }
  const declared = new Map()
  for (const input of records(body.inputs).slice(0, 8)) {
    const inputName = bounded(input?.name, 40)
    if (!/^[A-Za-z_]\w*$/.test(inputName)) throw apiError('输入名只能用字母、数字和下划线：' + inputName)
    declared.set(inputName, { name: inputName, type: INPUT_TYPES.includes(input.type) ? input.type : 'text', label: bounded(input.label, 40) })
  }
  const url = checkUrl(body.url)
  for (const match of (url + bodyTemplate).matchAll(PLACEHOLDER)) {
    const variable = match[1].split('.')[0]
    if (!declared.has(variable)) declared.set(variable, { name: variable, type: match[1].endsWith('.base64') ? 'image' : 'text', label: '' })
  }
  const output = {
    type: OUTPUTS.includes(body.output?.type) ? body.output.type : 'text',
    path: dotPath(body.output?.path, '结果路径')
  }
  const poll = body.poll?.enabled ? {
    enabled: true, url: checkUrl(body.poll.url, '查询地址'), taskIdPath: dotPath(body.poll.taskIdPath, '任务编号路径'),
    statusPath: dotPath(body.poll.statusPath, '状态路径'), resultPath: dotPath(body.poll.resultPath, '结果路径'),
    done: records(body.poll.done).map((v) => bounded(v, 40).toLowerCase()).filter(Boolean).slice(0, 10),
    failed: records(body.poll.failed).map((v) => bounded(v, 40).toLowerCase()).filter(Boolean).slice(0, 10),
    interval: Math.min(60, Math.max(1, Number(body.poll.interval) || 3)), timeout: Math.min(3600, Math.max(10, Number(body.poll.timeout) || 600))
  } : { enabled: false }
  if (poll.enabled && (!poll.taskIdPath || !poll.statusPath || !poll.done.length)) throw apiError('异步查询需要任务编号路径、状态路径和完成状态')
  if (poll.enabled && !/{{\s*taskId\s*}}/.test(poll.url)) throw apiError('查询地址需要包含 {{taskId}}')
  declared.delete('taskId')
  return { name, description: bounded(body.description, 300), method, url, headers, body: bodyTemplate, inputs: [...declared.values()], output, poll }
}

export function publicApi(api) {
  return { ...api, headers: api.headers.map((h) => h.secret ? { ...h, value: '••••' + (h.preview || '') } : h) }
}

/** 解析浏览器“复制为 cURL”的命令。 */
export function parseCurl(command) {
  const text = String(command || '').replace(/\\\r?\n/g, ' ').replace(/\^\r?\n/g, ' ').trim()
  if (!/^curl(\.exe)?\s/i.test(text)) throw apiError('请粘贴以 curl 开头的命令')
  const tokens = []
  let current = ''
  let quote = ''
  let started = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quote) {
      if (ch === quote) quote = ''
      else if (ch === '\\' && quote === '"' && i + 1 < text.length) current += text[++i]
      else current += ch
    } else if (ch === "'" || ch === '"') { quote = ch; started = true }
    else if (ch === '^' && i + 1 < text.length) { current += text[++i]; started = true }
    else if (/\s/.test(ch)) { if (started) { tokens.push(current); current = ''; started = false } }
    else { current += ch; started = true }
  }
  if (started) tokens.push(current)
  const api = { method: '', url: '', headers: [], body: '' }
  for (let i = 1; i < tokens.length; i++) {
    const token = tokens[i]
    const next = () => tokens[++i] ?? ''
    if (token === '-X' || token === '--request') api.method = next().toUpperCase()
    else if (token === '-H' || token === '--header') {
      const header = next()
      const at = header.indexOf(':')
      if (at > 0) api.headers.push({ name: header.slice(0, at).trim(), value: header.slice(at + 1).trim() })
    } else if (['-d', '--data', '--data-raw', '--data-binary', '--data-ascii'].includes(token)) api.body = next()
    else if (token === '--url') api.url = next()
    else if (/^https?:\/\//i.test(token)) api.url = token
  }
  if (!api.url) throw apiError('命令里没有找到请求地址')
  api.method ||= api.body ? 'POST' : 'GET'
  api.headers = api.headers.filter((h) => !/^(content-length|host|accept-encoding|connection|sec-|priority$)/i.test(h.name))
    .map((h) => ({ ...h, secret: SECRET_HEADER.test(h.name) }))
  try { api.body = api.body ? JSON.stringify(JSON.parse(api.body), null, 2) : '' } catch { /* 非 JSON 请求体保持原样，由校验提示 */ }
  try { api.name = new URL(api.url).hostname } catch { api.name = 'API' }
  return api
}

function interpolate(text, values, encode) {
  return text.replace(PLACEHOLDER, (_, key) => {
    const value = lookup(values, key)
    const plain = typeof value === 'string' ? value : value == null ? '' : JSON.stringify(value)
    return encode ? encodeURIComponent(plain) : plain
  })
}
function lookup(values, key) {
  const [name, variant] = key.split('.')
  const value = values[name]
  if (variant === 'base64' && typeof value === 'string') return value.replace(/^data:[^,]*,/, '')
  return value
}
/** 字符串里只有一个变量时直接替换成原值（可以是数组、对象或数字）。 */
function fillJson(node, values) {
  if (typeof node === 'string') {
    const only = /^{{\s*([A-Za-z_][\w]*(?:\.(?:base64|url))?)\s*}}$/.exec(node)
    if (only) return lookup(values, only[1]) ?? ''
    return interpolate(node, values, false)
  }
  if (Array.isArray(node)) return node.map((item) => fillJson(item, values))
  if (node && typeof node === 'object') return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, fillJson(v, values)]))
  return node
}

export function createApiClient({ open = (v) => v, fetch: fetcher = fetch, saveMedia, signalTimeout = 120000 }) {
  const requestHeaders = (api) => Object.fromEntries(api.headers.map((h) => [h.name, h.secret ? open(h.value) : h.value]))
  async function send(url, init, signal) {
    let response
    try {
      response = await fetcher(url, { ...init, redirect: 'follow', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(signalTimeout)]) : AbortSignal.timeout(signalTimeout) })
    } catch (error) {
      if (signal?.aborted) throw error
      throw apiError('请求失败：' + (error.cause?.code || error.message), 502)
    }
    return response
  }
  async function readJsonOrText(response) {
    const type = response.headers.get('content-type') || ''
    const text = await response.text()
    if (!response.ok) throw apiError('API 返回 HTTP ' + response.status + (text ? '：' + text.slice(0, 300) : ''), 502)
    if (/json/i.test(type) || /^\s*[{[]/.test(text)) {
      try { return JSON.parse(text) } catch { return text }
    }
    return text
  }
  async function toMedia(value, kind, name) {
    if (Array.isArray(value)) value = value[0]
    if (value && typeof value === 'object') value = value.url || value.b64_json || value.base64 || value.data
    if (typeof value !== 'string' || !value) throw apiError('结果路径没有取到' + ({ image: '图片', video: '视频', audio: '音频' })[kind] + '地址或数据')
    if (/^https?:\/\//i.test(value)) {
      const response = await send(value, { method: 'GET' })
      if (!response.ok) throw apiError('下载结果失败：HTTP ' + response.status, 502)
      const length = Number(response.headers.get('content-length') || 0)
      if (length > MEDIA_LIMIT) throw apiError('结果文件超过 512 MB')
      const bytes = Buffer.from(await response.arrayBuffer())
      return saveMedia(bytes, response.headers.get('content-type') || '', kind, name)
    }
    const data = /^data:([^;,]+)?(?:;base64)?,(.*)$/s.exec(value)
    const bytes = Buffer.from(data ? data[2] : value, 'base64')
    if (bytes.length < 16) throw apiError('结果不是有效的媒体数据')
    return saveMedia(bytes, data?.[1] || '', kind, name)
  }
  async function shape(api, payload, binary) {
    const kind = api.output.type
    if (binary) return { type: kind, assetId: (await saveMedia(binary.bytes, binary.type, kind, api.name)).id }
    const value = readPath(payload, api.output.path)
    if (value === undefined) throw apiError('返回结果里找不到路径 ' + api.output.path)
    if (kind === 'text') return { type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }
    if (kind === 'json') return { type: 'json', data: value }
    return { type: kind, assetId: (await toMedia(value, kind, api.name)).id }
  }
  /** 调用 API。values 为输入变量（图片为 data URL）。返回统一的输出值。 */
  async function call(api, values, { signal, onStatus } = {}) {
    const url = interpolate(api.url, values, true)
    const init = { method: api.method, headers: requestHeaders(api) }
    if (api.body) {
      init.body = JSON.stringify(fillJson(JSON.parse(api.body), values))
      init.headers = { 'content-type': 'application/json', ...init.headers }
    }
    const response = await send(url, init, signal)
    const type = response.headers.get('content-type') || ''
    const binaryKind = /^(image|video|audio)\//.exec(type)?.[1]
    if (response.ok && binaryKind && !api.poll.enabled) {
      return shape(api, null, { bytes: Buffer.from(await response.arrayBuffer()), type })
    }
    const first = await readJsonOrText(response)
    if (!api.poll.enabled) return shape(api, first)
    const taskId = readPath(first, api.poll.taskIdPath)
    if (taskId == null || taskId === '') throw apiError('提交结果里找不到任务编号（' + api.poll.taskIdPath + '）')
    const deadline = Date.now() + api.poll.timeout * 1000
    while (Date.now() < deadline) {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, api.poll.interval * 1000)
        signal?.addEventListener('abort', () => { clearTimeout(timer); reject(Object.assign(new Error('已取消'), { name: 'AbortError' })) }, { once: true })
      })
      const statusUrl = interpolate(api.poll.url, { ...values, taskId: String(taskId) }, true)
      const status = await readJsonOrText(await send(statusUrl, { method: 'GET', headers: requestHeaders(api) }, signal))
      const state = String(readPath(status, api.poll.statusPath) ?? '').toLowerCase()
      onStatus?.(state)
      if (api.poll.failed.includes(state)) throw apiError('API 任务失败：' + state, 422)
      if (api.poll.done.includes(state)) return shape({ ...api, output: { ...api.output, path: api.poll.resultPath || api.output.path } }, status)
    }
    throw apiError('等待 API 结果超时', 504)
  }
  return { call }
}
