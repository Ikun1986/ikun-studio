// 环境依赖检测与一键安装（Windows 用 winget），以及服务商图标（从官网读取 favicon 并缓存到本机）。
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const envError = (message, code = 400) => Object.assign(new Error(message), { code })

/** 可以一键安装的依赖：只允许这些 winget 包，防止任意命令。 */
export const WINGET_PACKAGES = {
  ffmpeg: { id: 'Gyan.FFmpeg', name: 'FFmpeg' },
  webview2: { id: 'Microsoft.EdgeWebView2Runtime', name: 'Microsoft Edge WebView2 Runtime' },
  node: { id: 'OpenJS.NodeJS.LTS', name: 'Node.js LTS' },
  ollama: { id: 'Ollama.Ollama', name: 'Ollama' },
  git: { id: 'Git.Git', name: 'Git' },
  python: { id: 'Python.Python.3.11', name: 'Python 3.11' },
  blender: { id: 'BlenderFoundation.Blender', name: 'Blender' },
  uv: { id: 'astral-sh.uv', name: 'uv' },
  jianying: { id: 'ByteDance.JianyingPro', name: '剪映专业版' }
}

export const ENV_LINKS = {
  ffmpeg: 'https://www.gyan.dev/ffmpeg/builds/',
  webview2: 'https://developer.microsoft.com/microsoft-edge/webview2/',
  node: 'https://nodejs.org/',
  ollama: 'https://ollama.com/download',
  git: 'https://git-scm.com/downloads',
  comfyui: 'https://www.comfy.org/download',
  winget: 'https://learn.microsoft.com/windows/package-manager/winget/',
  dotnet: 'https://dotnet.microsoft.com/download/dotnet-framework/net48',
  python: 'https://www.python.org/downloads/windows/',
  blender: 'https://www.blender.org/download/',
  uv: 'https://docs.astral.sh/uv/getting-started/installation/',
  jianying: 'https://www.capcut.cn/',
  davinci: 'https://www.blackmagicdesign.com/products/davinciresolve'
}

const WEBVIEW2_GUID = '{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
const versionOf = (text) => /(\d+\.\d+(?:\.\d+)*)/.exec(String(text || ''))?.[1] || ''

export function createEnvironment({ platform = process.platform, env = process.env, execFile, fetch: fetcher = fetch, ffmpeg, refreshFfmpeg, comfyCheck, packaged = false, plugins: pluginInfo } = {}) {
  const jobs = new Map()
  const run = (file, args, timeout = 5000) => {
    try { return String(execFile(file, args, { encoding: 'utf8', windowsHide: true, timeout, stdio: ['ignore', 'pipe', 'ignore'] })) } catch { return '' }
  }
  function webview2() {
    if (platform !== 'win32') return { status: 'na' }
    for (const root of ['HKLM\\SOFTWARE\\WOW6432Node', 'HKLM\\SOFTWARE', 'HKCU\\Software']) {
      const out = run('reg', ['query', root + '\\Microsoft\\EdgeUpdate\\Clients\\' + WEBVIEW2_GUID, '/v', 'pv'])
      const version = /pv\s+REG_SZ\s+([\d.]+)/i.exec(out)?.[1]
      if (version && version !== '0.0.0.0') return { status: 'ok', version }
    }
    return { status: 'missing' }
  }
  function wingetVersion() {
    if (platform !== 'win32') return ''
    return versionOf(run('winget', ['--version'], 8000))
  }
  async function httpVersion(url) {
    try {
      const response = await fetcher(url, { signal: AbortSignal.timeout(2500) })
      if (!response.ok) return ''
      const data = await response.json().catch(() => ({}))
      return data.version || 'running'
    } catch { return '' }
  }

  async function checks() {
    const winget = wingetVersion()
    const f = ffmpeg()
    const wv = webview2()
    const csc = platform === 'win32' ? join(env.SystemRoot || env.windir || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe') : ''
    const git = versionOf(run('git', ['--version']))
    const [ollama, comfy] = await Promise.all([httpVersion('http://127.0.0.1:11434/api/version'), comfyCheck().catch(() => null)])
    // 插件与 AI 工具：达芬奇脚本要 Python 3.6–3.11；Blender MCP 用 uvx 启动
    const python = platform === 'win32' ? versionOf(run('py', ['-3', '--version'])) || versionOf(run('python', ['--version'])) : versionOf(run('python3', ['--version']))
    const pyMinor = Number(/^3\.(\d+)/.exec(python)?.[1] || 0)
    // winget 刚装好的工具在本进程的 PATH 里还看不到，先查 winget 的链接目录
    const wingetLink = (name) => platform === 'win32' && env.LOCALAPPDATA ? join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', name) : ''
    const uv = versionOf(run('uv', ['--version'])) || (wingetLink('uv.exe') && existsSync(wingetLink('uv.exe')) ? versionOf(run(wingetLink('uv.exe'), ['--version'])) : '')
    let plug = null
    try { plug = pluginInfo?.() || null } catch { /* 插件模块不可用时跳过 */ }
    const blender = plug?.detected.blender || ''
    const blenderVersion = blender ? versionOf(run(blender, ['--version'], 15000)) : ''
    const item = (id, fields) => ({ id, install: WINGET_PACKAGES[id] && winget ? WINGET_PACKAGES[id].id : '', link: ENV_LINKS[id] || '', job: publicJob(latestJob(id)), ...fields })
    return {
      platform, winget,
      items: [
        item('node', { group: 'core', required: true, status: 'ok', version: process.versions.node, detail: packaged ? 'packaged' : 'source', path: process.execPath }),
        item('ffmpeg', { group: 'core', required: true, status: f.available ? (f.ffprobe ? 'ok' : 'warn') : 'missing', version: f.version || '', path: f.path || '', detail: f.available && !f.ffprobe ? 'noFfprobe' : '' }),
        item('webview2', { group: 'core', required: platform === 'win32', status: wv.status, version: wv.version || '' }),
        item('winget', { group: 'tools', required: false, status: platform !== 'win32' ? 'na' : winget ? 'ok' : 'missing', version: winget }),
        item('dotnet', { group: 'tools', required: false, status: platform !== 'win32' ? 'na' : existsSync(csc) ? 'ok' : 'missing', path: csc && existsSync(csc) ? csc : '' }),
        item('comfyui', { group: 'optional', required: false, status: comfy?.ok ? 'ok' : 'missing', version: comfy?.version || '', path: comfy?.url || '', detail: comfy?.ok ? (comfy.devices || []).join(' / ') : '' }),
        item('ollama', { group: 'optional', required: false, status: ollama ? 'ok' : 'missing', version: ollama === 'running' ? '' : ollama }),
        item('git', { group: 'optional', required: false, status: git ? 'ok' : 'missing', version: git }),
        item('jianying', { group: 'plugins', required: false, status: plug?.detected.jianyingDrafts ? 'ok' : 'missing', path: plug?.detected.jianyingDrafts || '', detail: plug?.detected.jianyingDrafts ? '' : 'noDrafts' }),
        item('davinci', { group: 'plugins', required: false, status: platform !== 'win32' ? 'na' : plug?.detected.resolve ? 'ok' : 'missing' }),
        item('python', { group: 'plugins', required: false, status: !python ? 'missing' : pyMinor >= 6 && pyMinor <= 11 ? 'ok' : 'warn', version: python, detail: python && (pyMinor < 6 || pyMinor > 11) ? 'pythonResolve' : '' }),
        item('blender', { group: 'plugins', required: false, status: blender ? 'ok' : 'missing', version: blenderVersion, path: blender }),
        item('uv', { group: 'plugins', required: false, status: uv ? 'ok' : 'missing', version: uv })
      ]
    }
  }

  const latestJob = (id) => [...jobs.values()].filter((job) => job.target === id).at(-1)
  const publicJob = (job) => job ? { id: job.id, target: job.target, status: job.status, log: job.log.slice(-40).join('\n'), startedAt: job.startedAt, endedAt: job.endedAt, error: job.error } : null

  /** 用 winget 安装一个依赖，输出逐行记录，安装完成后重新检测 FFmpeg。 */
  function install(target) {
    if (platform !== 'win32') throw envError('一键安装只支持 Windows，请按官网说明手动安装')
    const pkg = WINGET_PACKAGES[target]
    if (!pkg) throw envError('这个依赖不支持一键安装')
    if (!wingetVersion()) throw envError('没有找到 winget。请先从 Microsoft Store 安装「应用安装程序」，或按官网说明手动安装')
    const running = latestJob(target)
    if (running?.status === 'running') return publicJob(running)
    const job = { id: 'env-' + Date.now().toString(36), target, status: 'running', log: ['> winget install --id ' + pkg.id], startedAt: new Date().toISOString(), endedAt: '', error: '' }
    jobs.set(job.id, job)
    const child = spawn('winget', ['install', '--id', pkg.id, '-e', '--source', 'winget', '--accept-source-agreements', '--accept-package-agreements', '--disable-interactivity'],
      { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    const push = (chunk) => {
      for (const line of String(chunk).split(/\r?\n|\r/)) {
        const text = line.replace(/[\u2580-\u259f█▒░-]{6,}/g, '').trim()
        if (text && !/^[\\|/-]$/.test(text)) job.log.push(text.slice(0, 300))
      }
      if (job.log.length > 400) job.log.splice(0, job.log.length - 400)
    }
    child.stdout.on('data', push)
    child.stderr.on('data', push)
    child.on('error', (error) => { job.status = 'failed'; job.error = error.message; job.endedAt = new Date().toISOString() })
    child.on('close', (code) => {
      // 0：安装成功；0x8A15002B（-1978335189）：已安装且没有可用更新
      const ok = code === 0 || code === -1978335189 || code === 2316632107
      job.status = ok ? 'completed' : 'failed'
      if (!ok) job.error = 'winget 退出代码 ' + code
      job.endedAt = new Date().toISOString()
      if (target === 'ffmpeg') { try { refreshFfmpeg() } catch { /* 下次检测时再试 */ } }
    })
    return publicJob(job)
  }
  return { checks, install, job: (id) => publicJob(jobs.get(id)) }
}

// ---------- 服务商图标 ----------

/** 允许读取图标的官网域名（只在这些域名上取 favicon，避免被用来访问任意地址）。 */
export const ICON_DOMAINS = new Set([
  'openai.com', 'anthropic.com', 'claude.com', 'gemini.google.com', 'google.com', 'deepseek.com', 'aliyun.com', 'volcengine.com', 'moonshot.cn', 'kimi.com',
  'bigmodel.cn', 'minimaxi.com', 'cloud.baidu.com', 'baidu.com', 'cloud.tencent.com', 'tencent.com', 'xfyun.cn', 'stepfun.com', 'baichuan-ai.com',
  'modelscope.cn', 'mi.com', 'siliconflow.cn', 'ollama.com', 'klingai.com', 'amap.com', 'fal.ai', 'exa.ai', 'tavily.com', 'perplexity.ai', 'firecrawl.dev',
  'microsoft.com', 'context7.com', 'runwayml.com', 'elevenlabs.io', 'figma.com', 'notion.so', 'canva.com', 'feishu.cn', 'github.com', 'comfy.org',
  'douyin.com', 'xiaohongshu.com', 'bilibili.com', 'youtube.com', 'nodejs.org', 'ffmpeg.org', 'git-scm.com',
  'capcut.cn', 'blackmagicdesign.com', 'python.org', 'blender.org', 'astral.sh'
])

const MAX_PAGE = 600 * 1024
const MAX_ICON = 300 * 1024
async function readLimited(response, limit) {
  const reader = response.body?.getReader()
  if (!reader) return Buffer.alloc(0)
  const chunks = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > limit) { await reader.cancel().catch(() => {}); throw new Error('too large') }
    chunks.push(value)
  }
  return Buffer.concat(chunks)
}
export function sniffImage(bytes) {
  if (bytes.length < 4) return ''
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return 'image/png'
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'image/jpeg'
  if (bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 1 && bytes[3] === 0) return 'image/x-icon'
  if (bytes.subarray(0, 4).toString() === 'GIF8') return 'image/gif'
  if (bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP') return 'image/webp'
  const head = bytes.subarray(0, 400).toString('utf8').trimStart().toLowerCase()
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) return 'image/svg+xml'
  return ''
}
/** 从首页 HTML 里找图标链接，优先 SVG 和尺寸大的。 */
export function iconCandidates(html, base) {
  const out = []
  for (const tag of String(html).match(/<link\b[^>]*>/gi) || []) {
    const rel = /\brel\s*=\s*["']?([^"'>]+)/i.exec(tag)?.[1]?.toLowerCase() || ''
    if (!/\bicon\b|apple-touch-icon/.test(rel) || /mask-icon/.test(rel)) continue
    const href = /\bhref\s*=\s*["']?([^"'\s>]+)/i.exec(tag)?.[1]
    if (!href || href.startsWith('data:')) continue
    let url
    try { url = new URL(href.replace(/&amp;/g, '&'), base) } catch { continue }
    if (url.protocol !== 'https:') continue
    const sizes = /\bsizes\s*=\s*["']?(\d+)/i.exec(tag)?.[1]
    const svg = /\.svg(\?|$)/i.test(url.pathname) || /image\/svg/i.test(tag)
    const score = svg ? 1000 : Number(sizes) || (rel.includes('apple-touch-icon') ? 180 : 32)
    out.push({ url: url.href, score })
  }
  return out.sort((a, b) => b.score - a.score).map((item) => item.url)
}

export function createIconStore({ dir, fetch: fetcher = fetch, now = Date.now } = {}) {
  const pending = new Map()
  const failed = new Map()
  const file = (domain) => join(dir, domain.replace(/[^a-z0-9.-]/g, '_'))
  async function get(url, limit) {
    const response = await fetcher(url, { redirect: 'follow', signal: AbortSignal.timeout(8000), headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) IKUN-Studio', accept: '*/*' } })
    if (!response.ok) throw new Error('HTTP ' + response.status)
    return { bytes: await readLimited(response, limit), url: response.url || url }
  }
  async function download(domain) {
    const tries = []
    try {
      const page = await get('https://' + domain + '/', MAX_PAGE)
      tries.push(...iconCandidates(page.bytes.toString('utf8'), page.url))
    } catch { /* 首页打不开时直接试 favicon.ico */ }
    tries.push('https://' + domain + '/favicon.ico')
    for (const url of [...new Set(tries)].slice(0, 5)) {
      try {
        const { bytes } = await get(url, MAX_ICON)
        const mime = sniffImage(bytes)
        if (mime && bytes.length > 60) return { bytes, mime }
      } catch { /* 换下一个 */ }
    }
    throw new Error('没有找到图标')
  }
  async function icon(domain) {
    const host = String(domain || '').toLowerCase()
    if (!ICON_DOMAINS.has(host)) throw envError('不支持的图标域名', 404)
    mkdirSync(dir, { recursive: true })
    const path = file(host)
    if (existsSync(path + '.json')) {
      try {
        const meta = JSON.parse(readFileSync(path + '.json', 'utf8'))
        if (meta.mime && existsSync(path + '.bin') && now() - meta.at < 30 * 864e5) return { bytes: readFileSync(path + '.bin'), mime: meta.mime }
      } catch { /* 缓存损坏时重新下载 */ }
    }
    if (failed.has(host) && now() - failed.get(host) < 6 * 3600e3) throw envError('图标暂不可用', 404)
    if (!pending.has(host)) {
      pending.set(host, download(host).then((result) => {
        writeFileSync(path + '.bin', result.bytes)
        writeFileSync(path + '.json', JSON.stringify({ mime: result.mime, at: now() }))
        return result
      }).catch((error) => { failed.set(host, now()); throw envError(error.message, 404) }).finally(() => pending.delete(host)))
    }
    return pending.get(host)
  }
  return { icon }
}
