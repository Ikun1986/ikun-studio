// 应用设置：界面、创作默认值、网络代理与超时、剪辑导出、通知。保存在 data\app-settings.json（不含任何密钥）。
import { connect as netConnect } from 'node:net'
import { connect as tlsConnect } from 'node:tls'

const settingsError = (message, code = 400) => Object.assign(new Error(message), { code })
const bounded = (value, limit) => String(value ?? '').trim().slice(0, limit)
const pick = (value, list, fallback) => list.includes(value) ? value : fallback
const num = (value, min, max, fallback) => {
  const n = Number(value)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}
const bool = (value, fallback) => typeof value === 'boolean' ? value : fallback

export const START_PAGES = ['chat', 'film', 'plans', 'canvas', 'editor', 'monitor', 'assets', 'projects', 'tasks']
export const PLATFORMS = ['douyin', 'xiaohongshu', 'bilibili', 'youtube', 'vlog']
export const RENDER_SIZE_KEYS = ['9:16', '16:9', '1:1', '3:4', '4:3', '9:16-720', '16:9-720', 'source']
export const ENCODERS = ['auto', 'libx264', 'h264_nvenc', 'h264_qsv', 'h264_amf', 'h264_mf', 'libopenh264']
export const ACCENTS = ['ink', 'court', 'blue', 'violet', 'teal', 'green', 'orange', 'rose']
export const DEFAULT_BYPASS = 'localhost, 127.0.0.1, ::1, *.local, 10.*, 192.168.*, 172.16.*'

export const APP_DEFAULTS = {
  ui: { fontScale: 1, startPage: 'chat', reduceMotion: false, sendKey: 'enter', accent: 'ink', accentPicked: false },
  creative: {
    models: { chat: '', image: '', video: '' },
    image: { size: '', aspect_ratio: '' },
    video: { duration: '', aspect_ratio: '' },
    systemPrompt: '', imageSuffix: '', videoSuffix: '',
    platform: 'douyin', style: '', shotCount: 5, seconds: 30, projectId: ''
  },
  network: { proxyMode: 'off', proxyUrl: '', bypass: DEFAULT_BYPASS, timeout: 300, connectTimeout: 15 },
  editor: { size: '9:16', fit: 'crop', fps: 30, quality: 'standard', encoder: 'auto', exportDir: '' },
  notify: { system: true, sound: true, onlyBackground: true, tasks: true, renders: true, graph: true, monitor: false },
  assistant: { tools: true, approval: 'paid', maxSteps: 6, memory: true, autoMemory: true, contextTokens: 32000, autoCompact: true,
    name: 'IKUN', evolve: true, evolveAuto: true, evolveEvery: 10 }
}

/** 校验代理地址：http(s):// 或 socks5://，可带账号。 */
export function parseProxy(value) {
  const raw = bounded(value, 500)
  if (!raw) return null
  let url
  try { url = new URL(/^[a-z][\w+.-]*:\/\//i.test(raw) ? raw : 'http://' + raw) } catch { throw settingsError('代理地址无效，例如 http://127.0.0.1:7890 或 socks5://127.0.0.1:7891') }
  if (!['http:', 'https:', 'socks5:', 'socks5h:', 'socks:'].includes(url.protocol)) throw settingsError('代理只支持 http、https 和 socks5')
  if (!url.hostname || url.pathname.length > 1 || url.search || url.hash) throw settingsError('代理地址只需要主机和端口，例如 127.0.0.1:7890')
  const socks = url.protocol.startsWith('socks')
  return {
    protocol: socks ? 'socks5:' : url.protocol, hostname: url.hostname.replace(/^\[|\]$/g, ''),
    port: Number(url.port) || (socks ? 1080 : url.protocol === 'https:' ? 443 : 80),
    username: decodeURIComponent(url.username || ''), password: decodeURIComponent(url.password || ''),
    href: (socks ? 'socks5:' : url.protocol) + '//' + (url.username ? url.username + ':****@' : '') + url.host
  }
}

export function cleanAppSettings(body = {}, previous = APP_DEFAULTS) {
  const prev = mergeDefaults(previous)
  const ui = body.ui || {}
  const creative = body.creative || {}
  const network = body.network || {}
  const editor = body.editor || {}
  const notify = body.notify || {}
  const assistant = body.assistant || {}
  const text = (value, fallback, limit) => value === undefined ? fallback : bounded(value, limit)
  const next = {
    ui: {
      fontScale: [0.9, 1, 1.1, 1.2].includes(Number(ui.fontScale)) ? Number(ui.fontScale) : prev.ui.fontScale,
      startPage: pick(ui.startPage, START_PAGES, prev.ui.startPage),
      reduceMotion: bool(ui.reduceMotion, prev.ui.reduceMotion),
      sendKey: pick(ui.sendKey, ['enter', 'ctrlEnter'], prev.ui.sendKey),
      accent: pick(ui.accent, ACCENTS, prev.ui.accent),
      accentPicked: ACCENTS.includes(ui.accent) || prev.ui.accentPicked
    },
    creative: {
      models: Object.fromEntries(['chat', 'image', 'video'].map((kind) => [kind, text(creative.models?.[kind], prev.creative.models[kind], 300)])),
      image: { size: text(creative.image?.size, prev.creative.image.size, 40), aspect_ratio: text(creative.image?.aspect_ratio, prev.creative.image.aspect_ratio, 20) },
      video: { duration: text(creative.video?.duration, prev.creative.video.duration, 10), aspect_ratio: text(creative.video?.aspect_ratio, prev.creative.video.aspect_ratio, 20) },
      systemPrompt: text(creative.systemPrompt, prev.creative.systemPrompt, 8000),
      imageSuffix: text(creative.imageSuffix, prev.creative.imageSuffix, 600),
      videoSuffix: text(creative.videoSuffix, prev.creative.videoSuffix, 600),
      platform: pick(creative.platform, PLATFORMS, prev.creative.platform),
      style: text(creative.style, prev.creative.style, 80),
      shotCount: Math.round(num(creative.shotCount, 2, 12, prev.creative.shotCount)),
      seconds: Math.round(num(creative.seconds, 10, 180, prev.creative.seconds)),
      projectId: text(creative.projectId, prev.creative.projectId, 80)
    },
    network: {
      proxyMode: pick(network.proxyMode, ['off', 'system', 'custom'], prev.network.proxyMode),
      proxyUrl: network.proxyUrl === undefined ? prev.network.proxyUrl : bounded(network.proxyUrl, 500),
      bypass: text(network.bypass, prev.network.bypass, 1000),
      timeout: Math.round(num(network.timeout, 30, 1800, prev.network.timeout)),
      connectTimeout: Math.round(num(network.connectTimeout, 3, 120, prev.network.connectTimeout))
    },
    editor: {
      size: pick(editor.size, RENDER_SIZE_KEYS, prev.editor.size),
      fit: pick(editor.fit, ['crop', 'pad', 'blur'], prev.editor.fit),
      fps: pick(Number(editor.fps), [24, 25, 30, 50, 60], prev.editor.fps),
      quality: pick(editor.quality, ['high', 'standard', 'small'], prev.editor.quality),
      encoder: pick(editor.encoder, ENCODERS, prev.editor.encoder),
      exportDir: text(editor.exportDir, prev.editor.exportDir, 700)
    },
    notify: Object.fromEntries(Object.keys(APP_DEFAULTS.notify).map((key) => [key, bool(notify[key], prev.notify[key])])),
    assistant: {
      tools: bool(assistant.tools, prev.assistant.tools),
      approval: pick(assistant.approval, ['paid', 'always', 'never'], prev.assistant.approval),
      maxSteps: Math.round(num(assistant.maxSteps, 1, 20, prev.assistant.maxSteps)),
      memory: bool(assistant.memory, prev.assistant.memory),
      autoMemory: bool(assistant.autoMemory, prev.assistant.autoMemory),
      contextTokens: pick(Number(assistant.contextTokens), [8000, 16000, 32000, 64000, 128000, 200000], prev.assistant.contextTokens),
      autoCompact: bool(assistant.autoCompact, prev.assistant.autoCompact),
      // 助手的名字：打招呼、自我介绍时使用
      name: String(assistant.name ?? prev.assistant.name ?? 'IKUN').replace(/[\x00-\x1f<>]/g, '').trim().slice(0, 20) || 'IKUN',
      // 自我进化：从反馈、任务结果和对话里总结经验
      evolve: bool(assistant.evolve, prev.assistant.evolve),
      evolveAuto: bool(assistant.evolveAuto, prev.assistant.evolveAuto),
      evolveEvery: pick(Number(assistant.evolveEvery), [5, 10, 20, 50], prev.assistant.evolveEvery)
    }
  }
  if (next.network.proxyMode === 'custom') {
    if (!next.network.proxyUrl) throw settingsError('请填写代理地址，例如 http://127.0.0.1:7890')
    parseProxy(next.network.proxyUrl)
  }
  if (next.editor.exportDir && !/^(?:[a-zA-Z]:[\\/]|\\\\|\/).+/.test(next.editor.exportDir)) throw settingsError('导出文件夹需要填写绝对路径，例如 D:\\Videos\\ikun')
  return next
}

export function mergeDefaults(value = {}) {
  const v = value || {}
  const ui = { ...APP_DEFAULTS.ui, ...v.ui }
  // 默认主题色随版本更新（2.7 球场橙，2.8 墨黑）；用户从未手动选过的旧默认值随之更新
  if (['blue', 'court'].includes(ui.accent) && !ui.accentPicked) ui.accent = 'ink'
  return {
    ui,
    creative: {
      ...APP_DEFAULTS.creative, ...v.creative,
      models: { ...APP_DEFAULTS.creative.models, ...v.creative?.models },
      image: { ...APP_DEFAULTS.creative.image, ...v.creative?.image },
      video: { ...APP_DEFAULTS.creative.video, ...v.creative?.video }
    },
    network: { ...APP_DEFAULTS.network, ...v.network },
    editor: { ...APP_DEFAULTS.editor, ...v.editor },
    notify: { ...APP_DEFAULTS.notify, ...v.notify },
    assistant: { ...APP_DEFAULTS.assistant, ...v.assistant }
  }
}

// ---------- 网络：代理与超时 ----------

/** 把绕过列表转成匹配函数；本机地址始终直连。 */
export function bypassMatcher(list) {
  const rules = String(list || '').split(/[,;\s]+/).map((item) => item.trim().toLowerCase()).filter(Boolean).map((item) => {
    if (item === '<local>') return (host) => !host.includes('.') && !host.includes(':')
    const escaped = item.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')
    return (host) => new RegExp('^' + escaped + '$').test(host)
  })
  return (host) => {
    const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '')
    if (h === 'localhost' || h === '::1' || /^127\./.test(h) || h.endsWith('.localhost')) return true
    return rules.some((rule) => rule(h))
  }
}

/** 读取 Windows「Internet 选项」里的系统代理（Clash、v2rayN 等开启系统代理时写在这里）。 */
export function parseWindowsProxy(output) {
  const value = (name) => new RegExp('^\\s*' + name + '\\s+REG_\\w+\\s+(.*)$', 'mi').exec(output)?.[1]?.trim() || ''
  const enabled = /^0x0*1$/i.test(value('ProxyEnable'))
  const server = value('ProxyServer')
  if (!enabled || !server) return null
  let url = server
  if (server.includes('=')) {
    const map = Object.fromEntries(server.split(';').map((part) => part.split('=').map((x) => x.trim())).filter((p) => p.length === 2).map(([k, v]) => [k.toLowerCase(), v]))
    url = map.https ? 'http://' + map.https : map.http ? 'http://' + map.http : map.socks ? 'socks5://' + map.socks : ''
  }
  if (!url) return null
  return { url: /^[a-z][\w+.-]*:\/\//i.test(url) ? url : 'http://' + url, bypass: value('ProxyOverride').replace(/;/g, ',') }
}

function readExactly(socket, count, timeoutMs) {
  return new Promise((resolve, reject) => {
    let buffer = Buffer.alloc(0)
    const timer = setTimeout(() => done(new Error('代理握手超时')), timeoutMs)
    const onData = (chunk) => {
      buffer = Buffer.concat([buffer, chunk])
      const need = typeof count === 'function' ? count(buffer) : count
      if (buffer.length >= need) {
        const rest = buffer.subarray(need)
        if (rest.length) socket.unshift(rest)
        done(null, buffer.subarray(0, need))
      }
    }
    const onError = (error) => done(error)
    const onClose = () => done(new Error('代理关闭了连接'))
    function done(error, value) {
      clearTimeout(timer)
      socket.off('data', onData); socket.off('error', onError); socket.off('close', onClose)
      if (error) reject(error); else resolve(value)
    }
    socket.on('data', onData); socket.on('error', onError); socket.on('close', onClose)
  })
}

function openSocket(host, port, timeoutMs, secure, servername) {
  return new Promise((resolve, reject) => {
    const socket = secure ? tlsConnect({ host, port, servername, ALPNProtocols: ['http/1.1'] }) : netConnect({ host, port })
    const timer = setTimeout(() => { socket.destroy(); reject(Object.assign(new Error('连接超时：' + host + ':' + port), { code: 'UND_ERR_CONNECT_TIMEOUT' })) }, timeoutMs)
    socket.once(secure ? 'secureConnect' : 'connect', () => { clearTimeout(timer); resolve(socket) })
    socket.once('error', (error) => { clearTimeout(timer); reject(error) })
  })
}

async function tunnel(proxy, host, port, timeoutMs) {
  const socket = await openSocket(proxy.hostname, proxy.port, timeoutMs, proxy.protocol === 'https:', proxy.hostname)
  try {
    if (proxy.protocol === 'socks5:') {
      const auth = Boolean(proxy.username)
      socket.write(Buffer.from(auth ? [5, 2, 0, 2] : [5, 1, 0]))
      const [, method] = await readExactly(socket, 2, timeoutMs)
      if (method === 2) {
        const user = Buffer.from(proxy.username), pass = Buffer.from(proxy.password)
        socket.write(Buffer.concat([Buffer.from([1, user.length]), user, Buffer.from([pass.length]), pass]))
        const [, status] = await readExactly(socket, 2, timeoutMs)
        if (status !== 0) throw new Error('SOCKS5 代理拒绝了账号密码')
      } else if (method !== 0) throw new Error('SOCKS5 代理需要不支持的认证方式')
      const name = Buffer.from(host)
      socket.write(Buffer.concat([Buffer.from([5, 1, 0, 3, name.length]), name, Buffer.from([port >> 8, port & 255])]))
      const reply = await readExactly(socket, (b) => {
        if (b.length < 5) return Infinity
        const len = b[3] === 1 ? 4 : b[3] === 4 ? 16 : 1 + b[4]
        return b.length >= 4 + len + 2 ? 4 + len + 2 : Infinity
      }, timeoutMs)
      if (reply[1] !== 0) throw new Error('SOCKS5 代理无法连接 ' + host + '（代码 ' + reply[1] + '）')
    } else {
      const auth = proxy.username ? 'Proxy-Authorization: Basic ' + Buffer.from(proxy.username + ':' + proxy.password).toString('base64') + '\r\n' : ''
      socket.write('CONNECT ' + host + ':' + port + ' HTTP/1.1\r\nHost: ' + host + ':' + port + '\r\n' + auth + '\r\n')
      const head = await readExactly(socket, (b) => { const at = b.indexOf('\r\n\r\n'); return at < 0 ? (b.length > 16384 ? b.length : Infinity) : at + 4 }, timeoutMs)
      const status = /^HTTP\/1\.[01] (\d{3})/.exec(head.toString('latin1'))?.[1]
      if (status !== '200') throw new Error('代理拒绝连接 ' + host + '（HTTP ' + (status || '?') + '）')
    }
    return socket
  } catch (error) { socket.destroy(); throw error }
}

/**
 * 替换 Node 内置 fetch 使用的全局连接器：按设置走代理（HTTP CONNECT 或 SOCKS5）并设置超时。
 * resolveProxy() 返回 { proxy, bypass } 或 null（直连）。
 */
export function createNetwork({ execFile, platform = process.platform, env = process.env } = {}) {
  const modernDispatcher = Symbol.for('undici.globalDispatcher.2')
  const legacyDispatcher = Symbol.for('undici.globalDispatcher.1')
  let dispatcherSymbol
  let original = null
  let config = mergeDefaults().network
  let system = { at: 0, value: null }

  function systemProxy() {
    if (Date.now() - system.at < 30000) return system.value
    let value = null
    if (platform === 'win32' && execFile) {
      try {
        const output = execFile('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'], { encoding: 'utf8', windowsHide: true, timeout: 4000 })
        value = parseWindowsProxy(output)
      } catch { value = null }
    }
    if (!value) {
      const url = env.HTTPS_PROXY || env.https_proxy || env.HTTP_PROXY || env.http_proxy || env.ALL_PROXY || env.all_proxy
      if (url) value = { url, bypass: env.NO_PROXY || env.no_proxy || '' }
    }
    system = { at: Date.now(), value }
    return value
  }
  function resolveProxy() {
    if (config.proxyMode === 'custom' && config.proxyUrl) return { proxy: parseProxy(config.proxyUrl), bypass: bypassMatcher(config.bypass) }
    if (config.proxyMode === 'system') {
      const found = systemProxy()
      if (!found) return null
      try { return { proxy: parseProxy(found.url), bypass: bypassMatcher(config.bypass + ',' + found.bypass) } } catch { return null }
    }
    return null
  }
  async function connectTo({ hostname, port, protocol, servername }) {
    const secure = protocol === 'https:'
    const target = Number(port) || (secure ? 443 : 80)
    const timeoutMs = config.connectTimeout * 1000
    const route = resolveProxy()
    if (!route || route.bypass(hostname)) return openSocket(hostname, target, timeoutMs, secure, servername || hostname)
    const raw = await tunnel(route.proxy, hostname.replace(/^\[|\]$/g, ''), target, timeoutMs)
    if (!secure) return raw
    return new Promise((resolve, reject) => {
      const socket = tlsConnect({ socket: raw, servername: servername || hostname, ALPNProtocols: ['http/1.1'] })
      const timer = setTimeout(() => { socket.destroy(); reject(new Error('TLS 握手超时：' + hostname)) }, timeoutMs)
      socket.once('secureConnect', () => { clearTimeout(timer); resolve(socket) })
      socket.once('error', (error) => { clearTimeout(timer); reject(error) })
    })
  }
  async function ensureOriginal() {
    if (original) return original
    if (!globalThis[modernDispatcher] && !globalThis[legacyDispatcher]) await fetch('data:,').catch(() => {})
    dispatcherSymbol = globalThis[modernDispatcher] ? modernDispatcher : legacyDispatcher
    original = globalThis[dispatcherSymbol]
    return original
  }
  /** 应用网络设置。默认设置（直连、300 秒）时恢复 Node 原有连接器。 */
  async function apply(network) {
    config = { ...mergeDefaults().network, ...network }
    system = { at: 0, value: null }
    const base = await ensureOriginal()
    if (!base) return { active: false }
    const plain = config.proxyMode === 'off' && config.timeout === 300 && config.connectTimeout === 15
    if (plain) { globalThis[dispatcherSymbol] = base; return { active: false } }
    const Agent = base.constructor
    globalThis[dispatcherSymbol] = new Agent({
      headersTimeout: config.timeout * 1000, bodyTimeout: config.timeout * 1000,
      connect: (options, callback) => { connectTo(options).then((socket) => callback(null, socket), (error) => callback(error, null)) }
    })
    return { active: true }
  }
  function describe() {
    const route = (() => { try { return resolveProxy() } catch { return null } })()
    const found = config.proxyMode === 'system' ? systemProxy() : null
    return { mode: config.proxyMode, proxy: route?.proxy?.href || '', system: found ? parseSafe(found.url) : '' }
  }
  return { apply, describe, resolveProxy }
}
const parseSafe = (url) => { try { return parseProxy(url)?.href || '' } catch { return '' } }

export const NETWORK_TARGETS = [
  { id: 'openai', name: 'OpenAI', url: 'https://api.openai.com/v1/models' },
  { id: 'anthropic', name: 'Anthropic', url: 'https://api.anthropic.com/v1/models' },
  { id: 'gemini', name: 'Google Gemini', url: 'https://generativelanguage.googleapis.com/v1beta/models' },
  { id: 'youtube', name: 'YouTube Data API', url: 'https://www.googleapis.com/youtube/v3/videos' },
  { id: 'deepseek', name: 'DeepSeek', url: 'https://api.deepseek.com/models' },
  { id: 'volcengine', name: '火山方舟', url: 'https://ark.cn-beijing.volces.com/api/v3/models' }
]

/** 测试各服务商能否连通：收到任何 HTTP 响应（包括 401）都说明网络是通的。 */
export async function testTargets(targets = NETWORK_TARGETS, { fetch: fetcher = fetch, timeout = 12000 } = {}) {
  return Promise.all(targets.map(async (target) => {
    const start = Date.now()
    try {
      const response = await fetcher(target.url, { method: 'GET', signal: AbortSignal.timeout(timeout), redirect: 'manual' })
      await response.body?.cancel().catch(() => {})
      return { id: target.id, name: target.name, ok: true, status: response.status, ms: Date.now() - start }
    } catch (error) {
      const cause = error.cause?.message || error.cause?.code || error.message
      return { id: target.id, name: target.name, ok: false, ms: Date.now() - start, error: error.name === 'TimeoutError' ? '超时' : String(cause).slice(0, 160) }
    }
  }))
}
