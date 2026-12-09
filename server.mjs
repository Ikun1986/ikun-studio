#!/usr/bin/env node
/**
 * ikun 视频工作台 —— 零依赖本地服务
 * 功能：AI 生图 / AI 生视频 / 提示词库 / Skill 合集
 * 只监听 127.0.0.1，数据全部落在本目录 data/ 下。
 */
import { createServer } from 'node:http'
import { createReadStream, createWriteStream, existsSync, lstatSync, mkdirSync, openSync, closeSync, readSync, readFileSync, readdirSync, rmdirSync, rmSync, statSync, statfsSync, writeFileSync, renameSync, unlinkSync } from 'node:fs'
import { extname, join, resolve, dirname, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID, createHash, createHmac } from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { pipeline } from 'node:stream/promises'
import { validateCustom, customSubmit, customStatus } from './custom-provider.mjs'
import { generateGeminiImage, submitGeminiVideo, queryGeminiVideo, submitKlingOfficial, queryKlingOfficial } from './native-connectors.mjs'
import { createVault } from './studio-vault.mjs'
import { createStudio } from './studio-runtime.mjs'
import { createWorkbench } from './studio-workbench.mjs'
import { createMonitor } from './studio-monitor.mjs'
import { registerWorkflowRoutes } from './studio-routes.mjs'
import { runLanguage } from './studio-gateway.mjs'
import { createMcpClient } from './studio-mcp.mjs'
import { createMcpOAuth } from './studio-mcp-oauth.mjs'
import { MCP_PRESETS } from './studio-mcp-presets.mjs'
import { listBundledSkills, readBundledSkill } from './studio-skills.mjs'
import { githubSkills, githubSkillSources } from './studio-github-skills.mjs'
import { fetchGithubSkill } from './studio-github-source.mjs'
import { domesticTextPresets } from './studio-provider-presets.mjs'
import { modelCapabilityKeys, parseModelCatalog } from './studio-provider-catalog.mjs'
import { pickRecommended, providerGuide, publicGuide } from './studio-provider-guide.mjs'
import { cleanAppSettings, createNetwork, mergeDefaults, testTargets, NETWORK_TARGETS } from './studio-app-settings.mjs'
import { createEnvironment, createIconStore } from './studio-environment.mjs'
import { createOpenApi, runStdioBridge, assistantFunctions, assistantNeedsApproval, assistantDescribe, ASSISTANT_INSTRUCTIONS } from './studio-openapi.mjs'
import { createPlugins, EXAMPLE_PLUGIN } from './studio-plugins.mjs'
import { createEnvKeys, dotEnvExample } from './studio-env-keys.mjs'
import { loadConfigEnv, configEnvExample, GATEWAY_VARS, RUNTIME_VARS } from './studio-config.mjs'
import { createAgentFiles } from './studio-agent-files.mjs'
import { createBudget } from './studio-budget.mjs'
import { createPipelines } from './studio-pipelines.mjs'
import { createAudio, segmentsToSrt, splitSegments, TTS_VOICES } from './studio-audio.mjs'
import { startLifecycle, isSourceRun } from './studio-lifecycle.mjs'
import { createEvolution } from './studio-evolution.mjs'
import { modelKind, splitByKind } from './studio-capability.mjs'
import { createDiagnostics } from './studio-diagnostics.mjs'

const ROOT = dirname(fileURLToPath(import.meta.url))
// 配置目录 config/：最先读 config/.env 和 config/.env.local，后面的 IKUN_HOME、IKUN_PORT 等才能用上
const CONFIG = loadConfigEnv({ start: ROOT })
const { envFile, envLocalFile, envExampleFile } = CONFIG.paths
const APP_VERSION_TEXT = '2.9.5'
const STARTED_AT = new Date().toISOString()
// HOME = 可写的数据根（Electron 里由主进程指定 exe 同目录/userData）；ROOT 保持模块目录用于静态资源
// 命令行参数 --home / --port 供 MCP stdio 桥使用（由开放 API 设置页生成的配置传入）
const argValue = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined }
const MCP_STDIO = process.argv.includes('--mcp-stdio')
const HOME = argValue('--home') ? resolve(argValue('--home')) : process.env.IKUN_HOME ? resolve(process.env.IKUN_HOME) : ROOT
const DATA = join(HOME, 'data')
const PUBLIC = join(ROOT, 'public')
const IMAGES = join(DATA, 'images')
const VIDEOS = join(DATA, 'videos')
const ATTACHMENTS = join(DATA, 'attachments')
const IMPORTED_SKILLS = join(DATA, 'skills')
const TEMP = join(DATA, 'tmp')
const TRASH = join(DATA, 'trash')
for (const d of [DATA, IMAGES, VIDEOS, ATTACHMENTS]) if (!existsSync(d)) mkdirSync(d, { recursive: true })

const PORT = Number(argValue('--port') || process.env.IKUN_PORT || 5178)
const HOST = '127.0.0.1'

// ---------- 存储 ----------
const readJson = (file, fallback) => {
  try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return fallback }
}
const writeJson = (file, value) => {
  const tmp = `${file}.tmp`
  writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8')
  renameSync(tmp, file)
}
// 预算：设置在 config/budget.json，账本在 data/budget-ledger.json
const budget = createBudget({
  settingsFile: CONFIG.paths.budgetFile, ledgerFile: join(DATA, 'budget-ledger.json'),
  writeJson: (file, value) => { mkdirSync(dirname(file), { recursive: true }); writeJson(file, value) }
})

const DEFAULT_SETTINGS = {
  text: { baseURL: 'https://api.openai.com/v1', apiKey: '', model: '' },
  image: { baseURL: 'https://api.siliconflow.cn/v1', apiKey: '', model: 'Kwai-Kolors/Kolors', size: '1024x1024' },
  video: {
    baseURL: 'https://api.klingapi.com',
    apiKey: '',
    model: 'kling-v2.5-turbo',
    duration: 5,
    aspect_ratio: '9:16',
    mode: 'standard'
  },
  skillsDirs: skillDirCandidates()
}

const SETTINGS_FILE = join(DATA, 'settings.json')
const PROMPTS_FILE = join(DATA, 'prompts.json')
const JOBS_FILE = join(DATA, 'jobs.json')
const WORKSPACE_FILE = join(DATA, 'studio-state.json')
const WORKBENCH_FILE = join(DATA, 'workbench-state.json')
// 运行日志：data/logs/ikun.log（启动、警告、错误、后台卡顿、慢请求、界面报错）
const diag = createDiagnostics({ file: join(DATA, 'logs', 'ikun.log'),
  redact: (text) => text.replace(/\b(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1••••').replace(/\b(?:sk|pk|ak)-[A-Za-z0-9_-]{8,}\b/g, '••••') })
const MONITOR_FILE = join(DATA, 'monitor-state.json')
const APP_FILE = join(DATA, 'app-settings.json')
let appSettings = mergeDefaults(existsSync(APP_FILE) ? (() => { try { return JSON.parse(readFileSync(APP_FILE, 'utf8')) } catch { return {} } })() : {})
const network = createNetwork({ execFile: execFileSync })
void network.apply(appSettings.network).catch((error) => console.error('IKUN Studio: 网络设置未生效：' + error.message))
const vault = createVault(execFileSync, join)
const saveSettings = (settings) => writeJson(SETTINGS_FILE, vault.seal(settings))

const loadSettings = () => {
  const raw = existsSync(SETTINGS_FILE) ? JSON.parse(readFileSync(SETTINGS_FILE, 'utf8')) : {}
  const sealed = vault.seal(raw)
  if (JSON.stringify(raw) !== JSON.stringify(sealed)) writeJson(SETTINGS_FILE, sealed)
  const saved = vault.open(sealed)
  return {
    text: { ...DEFAULT_SETTINGS.text, ...saved.text },
    image: { ...DEFAULT_SETTINGS.image, ...saved.image },
    video: { ...DEFAULT_SETTINGS.video, ...saved.video },
    skillsDirs: Array.isArray(saved.skillsDirs) ? saved.skillsDirs : DEFAULT_SETTINGS.skillsDirs,
    connections: saved.connections || {},
    defaults: saved.defaults || {}
  }
}

/** 读取明确指定的技能目录，以及本应用旁的 skills。 */
function skillDirCandidates() {
  const fromEnv = (process.env.IKUN_SKILLS_DIRS || '').split(';').map((entry) => entry.trim()).filter(Boolean)
  const workspace = process.env.IKUN_WORKSPACE
  return [...new Set([...fromEnv, join(HOME, 'skills'), join(ROOT, 'skills'),
    ...(workspace ? [join(workspace, 'skills')] : [])])]
}

const textKey = (s) => s.text.apiKey || (trimSlash(s.text.baseURL) === DEFAULT_SETTINGS.text.baseURL
  ? process.env.IKUN_API_KEY || '' : '')

// ---------- 工具 ----------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.mp4': 'video/mp4', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.md': 'text/markdown; charset=utf-8',
  '.webm': 'video/webm', '.mov': 'video/quicktime', '.m4v': 'video/mp4', '.gif': 'image/gif'
}
const json = (res, code, body) => {
  const buf = Buffer.from(JSON.stringify(body), 'utf8')
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'content-length': buf.length })
  res.end(buf)
}
const readBody = (req, limit = 32 * 1024 * 1024) => new Promise((ok, fail) => {
  const chunks = []
  let size = 0
  let rejected = false
  req.on('data', (c) => {
    if (rejected) return
    size += c.length
    if (size > limit) {
      rejected = true
      chunks.length = 0
      fail(Object.assign(new Error('请求体过大'), { code: 413 }))
      return
    }
    chunks.push(c)
  })
  req.on('end', () => {
    if (rejected) return
    if (!chunks.length) return ok({})
    try { ok(JSON.parse(Buffer.concat(chunks).toString('utf8'))) } catch (e) { fail(new Error(`JSON 解析失败: ${e.message}`)) }
  })
  req.on('error', fail)
})
const trimSlash = (u) => String(u || '').replace(/\/+$/, '')
const now = () => new Date().toISOString()

// ---------- 提示词库 ----------
const loadPrompts = () => readJson(PROMPTS_FILE, [])
const savePrompts = (list) => writeJson(PROMPTS_FILE, list)
const normTags = (tags) => (Array.isArray(tags) ? tags : String(tags || '').split(/[,，\s]+/))
  .map((t) => String(t).trim()).filter(Boolean)

function listPrompts({ q = '', tag = '', category = '' } = {}) {
  const kw = String(q).toLowerCase()
  return loadPrompts()
    .filter((p) => !tag || (p.tags || []).includes(tag))
    .filter((p) => !category || p.category === category)
    .filter((p) => !kw || [p.title, p.content, (p.tags || []).join(' ')].join('\n').toLowerCase().includes(kw))
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || (b.updatedAt || '').localeCompare(a.updatedAt || ''))
}

// ---------- Skill 合集 ----------
const parseFrontmatter = (text) => {
  const m = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text)
  if (!m) return {}
  const out = Object.create(null)
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(':')
    if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '')
  }
  return out
}

const MAX_SKILL_BYTES = 512 * 1024
const githubRegistry = new Map(githubSkills.map((skill) => [skill.id, skill]))
const skillDirs = () => [...new Set([IMPORTED_SKILLS, ...loadSettings().skillsDirs])]

function skillFileAt(dir, name) {
  try {
    const path = join(dir, name, 'SKILL.md')
    const stat = statSync(path)
    if (!stat.isFile() || stat.size > MAX_SKILL_BYTES) return undefined
    const content = readFileSync(path, 'utf8')
    return { path, content }
  } catch { return undefined }
}

function localSkillRecord(dir, name, skill) {
  const fm = parseFrontmatter(skill.content)
  const sourceId = dir === IMPORTED_SKILLS ? readJson(join(dir, name, 'SOURCE.json'), {})?.id : null
  const upstream = sourceId === name ? githubRegistry.get(sourceId) : null
  return {
    name: upstream?.name || fm.name || name, dir: name, description: upstream?.description || fm.description || '',
    category: upstream?.category || fm.category || '',
    ...(upstream ? { sourceRepo: upstream.repo, upstreamUrl: upstream.url, enName: upstream.enName, enDescription: upstream.enDescription } : {}),
    source: 'local', location: basename(dir), path: skill.path,
    bytes: Buffer.byteLength(skill.content), lines: skill.content.split(/\r?\n/).length
  }
}

function listSkills() {
  const bundled = listBundledSkills()
  const seen = new Set(bundled.map((skill) => skill.dir.toLowerCase()))
  const local = []
  for (const dir of skillDirs()) {
    let names
    try { names = readdirSync(dir) } catch { continue }
    for (const name of names) {
      if (seen.has(name.toLowerCase())) continue
      const skill = skillFileAt(dir, name)
      if (!skill) continue
      seen.add(name.toLowerCase())
      local.push(localSkillRecord(dir, name, skill))
    }
  }
  return [...bundled, ...local.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))]
}

function readSkill(dirName) {
  if (!dirName || dirName === '.' || dirName === '..' || /[\\/\u0000:]/.test(dirName)) return undefined
  const bundled = readBundledSkill(dirName.toLowerCase())
  if (bundled) return bundled
  for (const dir of skillDirs()) {
    const skill = skillFileAt(dir, dirName)
    if (skill) return skill
  }
  return undefined
}

function importSkill(body, upstream) {
  const content = body?.content
  if (typeof content !== 'string' || content.includes('\0') || Buffer.byteLength(content) > MAX_SKILL_BYTES) {
    throw Object.assign(new Error('请选择不超过 512 KB 的文本 SKILL.md'), { code: 400 })
  }
  const fm = parseFrontmatter(content)
  const name = String(body.dir || fm.name || '').trim().toLowerCase()
  if (!fm.name || !fm.description || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || name.length > 64 ||
      /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name)) {
    throw Object.assign(new Error('SKILL.md 必须含 name 与 description，保存名称须使用字母、数字和连字符'), { code: 400 })
  }
  const conflict = () => Object.assign(new Error('已存在同名技能，请输入其他保存名称'), { code: 409 })
  if (listSkills().some((skill) => skill.dir.toLowerCase() === name)) throw conflict()
  mkdirSync(IMPORTED_SKILLS, { recursive: true })
  const root = lstatSync(IMPORTED_SKILLS)
  if (!root.isDirectory() || root.isSymbolicLink()) {
    throw Object.assign(new Error('导入目录必须是工作台数据目录中的普通文件夹'), { code: 409 })
  }
  const folder = join(IMPORTED_SKILLS, name)
  try { mkdirSync(folder) } catch (error) {
    if (error.code === 'EEXIST') throw conflict()
    throw error
  }
  const path = join(folder, 'SKILL.md')
  const metadata = join(folder, 'SOURCE.json')
  try {
    writeFileSync(path, content, { encoding: 'utf8', flag: 'wx' })
    if (upstream) writeFileSync(metadata, JSON.stringify({ id: upstream.id }), { encoding: 'utf8', flag: 'wx' })
  } catch (error) {
    for (const file of [path, metadata]) { try { unlinkSync(file) } catch {} }
    try { rmdirSync(folder) } catch {}
    throw error
  }
  return { skill: localSkillRecord(IMPORTED_SKILLS, name, { path, content }) }
}

// ---------- 生成任务记录 ----------
const loadJobs = () => readJson(JOBS_FILE, [])
function addJob(job) {
  const jobs = loadJobs()
  jobs.unshift(job)
  writeJson(JOBS_FILE, jobs.filter((item, index) => index < 200 || item.studioTaskId ||
    !['succeeded', 'failed', 'cancelled'].includes(item.status)))
  return job
}
function patchJob(id, patch) {
  const jobs = loadJobs()
  const i = jobs.findIndex((j) => j.id === id)
  if (i < 0) return undefined
  jobs[i] = { ...jobs[i], ...patch, updatedAt: now() }
  writeJson(JOBS_FILE, jobs)
  return jobs[i]
}

// ---------- AI 辅助（文本） ----------
async function chat({ messages, model, temperature = 0.7 }) {
  if (!Array.isArray(messages) || !messages.length) throw INVALID('请提供对话消息')
  const connection = studioModel('chat', undefined, model)
  if (!connection.configured) throw INVALID('请先配置文本模型连接')
  const result = await studioLanguage({ connection, key: connectionKey(connection), model: connection.model, messages, temperature })
  return { content: result.text, model: connection.model }
}

// ---------- 模型接入 ----------
const IMAGE_PRESETS = {
  siliconflow: { name: '硅基流动 Kolors', baseURL: 'https://api.siliconflow.cn/v1', model: 'Kwai-Kolors/Kolors', auth: 'bearer', sizes: ['1024x1024', '768x1344', '1344x768'], supportsReference: false, hint: 'OpenAI 兼容生图接口。' },
  openai: { name: 'OpenAI GPT Image', baseURL: 'https://api.openai.com/v1', model: 'gpt-image-2.6-sunburst', auth: 'bearer', sizes: ['auto', '1024x1024', '1536x1024', '1024x1536'], supportsReference: true, hint: '文生图使用 JSON，图片编辑使用 multipart。' },
  gemini: { name: 'Google Gemini / Nano Banana', baseURL: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-nano-banana-2.1', auth: 'api-key', sizes: ['1:1', '16:9', '9:16', '4:3', '3:4'], supportsReference: true, hint: '尺寸字段填写画幅，例如 16:9。' },
  seedream: { name: '火山引擎 Seedream', baseURL: 'https://ark.cn-beijing.volces.com/api/v3', model: 'doubao-seedream-5-5-261028', auth: 'bearer', sizes: ['2K', '4K'], supportsReference: true, hint: '使用方舟 API Key，模型也可填已开通的接入点 ID。' },
  qwen: { name: '阿里云 Qwen Image', baseURL: 'https://dashscope.aliyuncs.com', model: 'qwen-image-3.0-pro', auth: 'bearer', sizes: ['1024x1024', '1280x720', '720x1280'], supportsReference: true, hint: '默认北京节点。使用国际版时填写同区域 Base URL、模型与 Key。' },
  'openai-compatible': { name: 'OpenAI 兼容 / 自建网关', baseURL: '', model: '', auth: 'bearer', supportsReference: true, hint: 'Base URL 填到 /v1。局域网网关可选无鉴权。' },
  custom: { name: '自定义模板（高级）', baseURL: '', model: '', auth: 'none', supportsReference: true, hint: '非标准接口用 JSON 模板映射请求与返回。兼容 OpenAI 协议的网关请用「自建网关 / 中转」。' }
}

const VIDEO_PRESETS = {
  kling: { name: '可灵兼容代理', baseURL: 'https://api.klingapi.com', model: 'kling-v2.5-turbo', auth: 'bearer', durations: [5, 10], ratios: ['9:16', '16:9', '1:1'], reference: 'optional', negative: true, mode: true, hint: '使用兼容代理自己的 API Key。' },
  'kling-cn': { name: '可灵官方旧版 / JWT', baseURL: 'https://api-beijing.klingai.com', model: 'kling-v2-5-turbo', auth: 'kling-jwt', durations: [5, 10], ratios: ['9:16', '16:9', '1:1'], reference: 'optional', negative: true, mode: true, hint: '填写 Access Key 与 Secret Key，应用为请求生成短期 JWT。' },
  'kling-v4': { name: '可灵官方 4.0', baseURL: 'https://api-singapore.klingai.com', model: 'kling-4.0', auth: 'bearer', durations: [5, 10, 15], ratios: ['9:16', '16:9', '1:1'], reference: 'optional', hint: '使用可灵官方 API Key。' },
  omni: { name: 'Google Gemini Omni', baseURL: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-omni-1.2-flash', auth: 'api-key', durations: [5, 8, 10, 15], ratios: ['16:9', '9:16'], reference: 'optional', hint: '使用 Google AI Studio Key。服务返回视频文件后会尝试自动下载。' },
  seedance: { name: '火山引擎 Seedance', baseURL: 'https://ark.cn-beijing.volces.com/api/v3', model: 'doubao-seedance-2-5-260628', auth: 'bearer', durations: [5, 8, 10], ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'], reference: 'optional', hint: '使用方舟 API Key，模型也可填已开通的接入点 ID。' },
  'wan-t2v': { name: '阿里云 Wan 文生视频', baseURL: 'https://dashscope.aliyuncs.com', model: 'wan2.6-t2v', auth: 'bearer', durations: [5, 10, 15], ratios: ['16:9', '9:16', '1:1', '4:3', '3:4'], reference: 'none', negative: true, hint: '默认北京节点。图生视频请选 Wan 图生视频连接。' },
  'wan-i2v': { name: '阿里云 Wan 图生视频', baseURL: 'https://dashscope.aliyuncs.com', model: 'wan2.6-i2v', auth: 'bearer', durations: [5, 10, 15], ratios: ['16:9', '9:16'], reference: 'required', negative: true, hint: '默认北京节点。首帧图片决定画幅。' },
  'openai-video': { name: 'OpenAI 兼容视频 / 自建网关', baseURL: '', model: '', auth: 'bearer', durations: [4, 8, 12], ratios: ['16:9', '9:16'], reference: 'none', hint: '按 OpenAI /videos 接口提交并轮询，完成后从 /videos/{id}/content 下载。' },
  custom: { name: '自定义模板（高级）', baseURL: '', model: '', auth: 'none', reference: 'optional', negative: true, hint: '用 JSON 模板对接视频接口：直接返回视频，或提交任务并按状态轮询。' }
}

const TEXT_PRESETS = {
  ...domesticTextPresets,
  'openai-compatible': { name: 'OpenAI Compatible / vLLM', baseURL: '', model: '', auth: 'bearer' },
  openai: { name: 'OpenAI', baseURL: 'https://api.openai.com/v1', model: 'gpt-6.2-astra', extraModels: ['gpt-6.2-sol'], auth: 'bearer' },
  anthropic: { name: 'Anthropic Claude', baseURL: 'https://api.anthropic.com/v1', model: 'claude-sonnet-5', extraModels: ['claude-fable-5', 'claude-haiku-4-5'], auth: 'api-key' },
  gemini: { name: 'Google Gemini', baseURL: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-3.8-flash', extraModels: ['gemini-4-argon'], auth: 'api-key' },
  ollama: { name: 'Ollama', baseURL: 'http://127.0.0.1:11434/v1', model: '', auth: 'none' },
  custom: { name: '自定义模板（高级）', baseURL: '', model: '', auth: 'none', hint: '非标准接口用 JSON 模板映射消息和回复。OpenAI / Anthropic / Gemini 协议的网关请用「自建网关 / 中转」。' }
}
const PRESETS = { text: TEXT_PRESETS, image: IMAGE_PRESETS, video: VIDEO_PRESETS }
const LEGACY = { text: 'legacy-text', image: 'legacy-image', video: 'legacy-video' }
const AUTH_TYPES = ['bearer', 'api-key', 'none', 'kling-jwt']
const INVALID = (message) => Object.assign(new Error(message), { code: 400 })

// 2.8 之前的预设名：已保存的连接还带着这些名字，显示时换成新名字
const OLD_PRESET_NAMES = new Set(['自定义 HTTP', '自定义 HTTP 对话', '自定义 HTTP / 自建网关'])
const shownName = (name, fallback) => name && !OLD_PRESET_NAMES.has(name) ? name : fallback
/** 用默认模板（/chat + output.text）接网关的旧连接：这个模板不符合任何 AI 接口协议，启动时自动改成按协议接入。 */
const isTemplateGateway = (conf) => conf.preset === 'custom' && Boolean(conf.baseURL) && conf.custom?.submitPath === '/chat' && conf.custom?.resultPath === 'output.text'
function legacyConnection(s, kind) {
  const conf = s[kind]
  const match = Object.keys(PRESETS[kind]).find((id) => trimSlash(conf.baseURL) === PRESETS[kind][id].baseURL && PRESETS[kind][id].baseURL)
  const preset = Object.hasOwn(PRESETS[kind], conf.preset) ? conf.preset : match || (kind === 'video' ? 'kling' : 'openai-compatible')
  const defaults = PRESETS[kind][preset]
  const model = preset === 'openai' && conf.model === 'gpt-image-1' ? defaults.model : conf.model
  return { ...conf, model, id: LEGACY[kind], preset, auth: conf.auth || (preset === 'kling-cn' ? 'bearer' : defaults.auth), name: shownName(conf.name, defaults.name) }
}

function connectionsFor(s, kind) {
  const saved = Array.isArray(s.connections[kind]) ? s.connections[kind] : []
  return [legacyConnection(s, kind), ...saved.map((conf) => OLD_PRESET_NAMES.has(conf.name) ? { ...conf, name: PRESETS[kind][conf.preset]?.name || conf.name } : conf)]
}

/**
 * 文本网关上探测到的生图 / 生视频模型：不用单独建连接，直接用同一个地址和密钥生成。
 * 这些连接只在模型列表和生成时出现，不进设置里的连接列表。
 */
const DERIVED_PRESET = { image: 'openai-compatible', video: 'openai-video' }
function derivedConnections(s, kind) {
  if (!DERIVED_PRESET[kind]) return []
  const own = connectionsFor(s, kind)
  const out = []
  for (const conf of connectionsFor(s, 'text')) {
    const style = conf.preset === 'openai' || conf.preset === 'openai-compatible' && ['chat-completions', 'responses', undefined, ''].includes(conf.protocol)
    if (!style || !conf.baseURL) continue
    const ids = splitByKind(conf)[kind].filter((id) => !own.some((item) => item.baseURL === conf.baseURL && item.model === id)).slice(0, 30)
    if (!ids.length) continue
    out.push({ id: 'gw-' + kind + '-' + conf.id, preset: DERIVED_PRESET[kind], name: conf.name, baseURL: conf.baseURL, auth: conf.auth || 'bearer',
      apiKey: connectionKey(conf), model: ids[0], models: ids, derived: true, sourceId: conf.id })
  }
  return out
}

function getConnection(s, kind, id) {
  const all = connectionsFor(s, kind)
  if (id && !all.some((entry) => entry.id === id)) all.push(...derivedConnections(s, kind))
  const selected = id || s.defaults[kind]
  const conf = selected ? all.find((entry) => entry.id === selected) : all[0]
  if (!conf) throw INVALID('找不到所选模型连接，请检查设置')
  return conf
}

function storeConnection(settings, kind, conf) {
  if (conf.id === LEGACY[kind]) {
    const { id, ...fields } = conf
    settings[kind] = legacyConnection(settings, kind).preset === conf.preset
      ? { ...settings[kind], ...fields } : fields
    return
  }
  const list = Array.isArray(settings.connections[kind]) ? settings.connections[kind] : []
  const index = list.findIndex((item) => item.id === conf.id)
  if (index === -1) list.push(conf)
  else list[index] = conf
  settings.connections[kind] = list
}

function connectionKey(conf) {
  if (conf.auth === 'none' || conf.auth === 'kling-jwt') return ''
  if (conf.apiKey) return conf.apiKey
  if (conf.id === LEGACY.text) return textKey({ text: conf })
  if (conf.id === LEGACY.image && conf.preset === 'siliconflow' && conf.baseURL === IMAGE_PRESETS.siliconflow.baseURL) return process.env.IKUN_IMAGE_API_KEY || ''
  if (conf.id === LEGACY.video && conf.preset === 'kling' && conf.baseURL === VIDEO_PRESETS.kling.baseURL) return process.env.KLING_API_KEY || ''
  return ''
}

function credentialsReady(conf, key = connectionKey(conf)) {
  if (conf.auth === 'none') return true
  if (conf.auth === 'kling-jwt') return Boolean(conf.accessKey && conf.apiSecret)
  return Boolean(key)
}

function publicConnection(conf) {
  const key = connectionKey(conf)
  const mask = (value) => value ? '••••' + String(value).slice(-4) : ''
  return { ...conf, apiKey: mask(key), accessKey: '', apiSecret: mask(conf.apiSecret), hasKey: Boolean(key), hasSecret: Boolean(conf.apiSecret) }
}

function checkedBaseURL(value) {
  let url
  try { url = new URL(value) } catch { throw INVALID('Base URL 必须是完整的 HTTP(S) 地址') }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw INVALID('Base URL 只接受无凭据、无查询的 HTTP(S) 地址')
  }
  return trimSlash(url.href)
}

function cleanExtraModels(value, primary) {
  if (!Array.isArray(value)) return []
  const ids = value.filter((id) => typeof id === 'string').map((id) => id.trim())
    .filter((id) => id && id !== primary && id.length <= 256 && !/[\x00-\x1f\x7f]/.test(id))
  return [...new Set(ids)].slice(0, 300)
}

function modelDirectoryPath(value) {
  if (!value) return undefined
  const path = String(value).trim()
  if (!/^\/(?!\/)/.test(path) || path.length > 512 || /[\\#\s\x00-\x1f]/.test(path) ||
      path.split('?')[0].split('/').some((segment) => /^(?:\.|%2e){1,2}$/i.test(segment))) {
    throw INVALID('模型目录须填写相对于 Base URL 的路径，例如 /models')
  }
  return path
}

function savedConnection(body, previous) {
  const presets = PRESETS[body.kind]
  if (!presets || !Object.hasOwn(presets, body.preset)) throw INVALID('请选择有效的接入协议')
  const preset = presets[body.preset]
  const auth = body.auth || preset.auth
  if (!AUTH_TYPES.includes(auth) || (auth === 'kling-jwt' && body.preset !== 'kling-cn')) throw INVALID('该协议不支持此鉴权方式')
  const primary = String(body.model || '').trim()
  const model = primary || (body.kind === 'text' ? cleanExtraModels(body.extraModels, '')[0] || '' : '')
  if (!model && body.kind !== 'text' && body.preset !== 'custom') throw INVALID('请填写模型 ID')
  if (model.length > 256 || /[\x00-\x1f\x7f]/.test(model)) throw INVALID('模型 ID 格式无效')
  const baseURL = checkedBaseURL(body.baseURL)
  const sameTarget = previous?.baseURL && new URL(previous.baseURL).origin === new URL(baseURL).origin &&
    previous.auth === auth && previous.preset === body.preset
  const keep = (field) => String(body[field] || '').trim() || (sameTarget ? previous[field] || '' : '')
  const apiKey = ['bearer', 'api-key'].includes(auth) ? keep('apiKey') : ''
  const modelsPath = modelDirectoryPath(body.modelsPath === undefined && sameTarget ? previous.modelsPath : body.modelsPath)
  const sameDirectory = sameTarget && previous.baseURL === baseURL && previous.modelsPath === modelsPath && previous.apiKey === apiKey
  return {
    id: previous?.id || randomUUID(),
    preset: body.preset,
    name: String(body.name || preset.name).trim().slice(0, 100) || preset.name,
    baseURL, model, auth,
    apiKey,
    accessKey: auth === 'kling-jwt' ? keep('accessKey') : '',
    apiSecret: auth === 'kling-jwt' ? keep('apiSecret') : '',
    ...(body.kind === 'text' ? {
      extraModels: cleanExtraModels(body.extraModels ?? (sameTarget ? previous.extraModels : preset.extraModels), model),
      capabilityMode: body.capabilityMode === 'manual' || body.capabilityMode === 'auto' ? body.capabilityMode
        : Array.isArray(body.capabilities) ? 'manual' : sameTarget ? previous.capabilityMode : 'auto',
      capabilities: Array.isArray(body.capabilities) ? [...new Set(body.capabilities)].filter((item) => modelCapabilityKeys.includes(item))
        : sameTarget ? previous.capabilities : undefined
    } : {}),
    modelsPath,
    modelCatalog: sameDirectory ? previous.modelCatalog : undefined,
    ...(body.kind === 'text' && body.preset === 'openai-compatible' && (GATEWAY_PROTOCOLS.includes(body.protocol) || sameTarget && previous.protocol)
      ? { protocol: GATEWAY_PROTOCOLS.includes(body.protocol) ? body.protocol : previous.protocol } : {}),
    ...(body.preset === 'custom' ? { custom: validateCustom(body.custom, body.kind) } : {})
  }
}

function endpoint(baseURL, path) {
  const base = checkedBaseURL(baseURL)
  if (typeof path !== 'string' || !/^\/(?!\/)/.test(path) || /[\\#]/.test(path)) {
    throw INVALID('请求路径必须以单个 / 开头')
  }
  return base + path
}

function headers(conf, key) {
  // 按 Anthropic / Gemini 协议接入的网关，读目录也用该协议的鉴权头
  if (conf.preset === 'openai-compatible' && ['anthropic', 'gemini'].includes(conf.protocol)) return gatewayHeaders(conf.protocol, conf.auth, key)
  if (conf.auth === 'none') return {}
  if (conf.preset === 'anthropic') return { 'x-api-key': key, 'anthropic-version': '2026-10-21' }
  if (conf.auth === 'api-key') return { [conf.preset === 'omni' || conf.preset === 'gemini' ? 'x-goog-api-key' : 'x-api-key']: key }
  if (conf.auth === 'kling-jwt') {
    const clock = Math.floor(Date.now() / 1000)
    const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
    const payload = encode({ alg: 'HS256', typ: 'JWT' }) + '.' + encode({ iss: conf.accessKey, exp: clock + 1800, nbf: clock - 5 })
    return { authorization: 'Bearer ' + payload + '.' + createHmac('sha256', conf.apiSecret).update(payload).digest('base64url') }
  }
  return { authorization: 'Bearer ' + key }
}

async function request(url, { method = 'GET', headers: extra = {}, body, signal, timeoutMs = 360000, bodyLimit } = {}) {
  const form = body instanceof FormData
  const options = {
    method, headers: body && !form ? { 'content-type': 'application/json', ...extra } : extra,
    body: body && !form ? JSON.stringify(body) : body,
    redirect: 'error', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs)
  }
  const res = await fetch(url, options)
  let data
  if (bodyLimit) {
    const bytes = res.body ? await limitedBytes(res, bodyLimit) : Buffer.alloc(0)
    try { data = JSON.parse(bytes.toString('utf8')) } catch { data = {} }
  } else data = await res.json().catch(() => ({}))
  // 一些网关在成功响应里也带 code 字段（0、"0"、"success"、"ok"）；只有没有正常数据时才把 code 当错误
  const providerCode = data?.code
  const okCode = [0, 200, '0', '200'].includes(providerCode) || /^(success|ok)$/i.test(String(providerCode ?? ''))
  const hasPayload = data && typeof data === 'object' && ['data', 'choices', 'models', 'output', 'result', 'object'].some((field) => data[field] !== undefined)
  if (!res.ok || (providerCode && !okCode && !hasPayload)) {
    const detail = data?.error?.message || data?.message || (typeof data?.error === 'string' ? data.error : '') || providerCode || ''
    const secrets = Object.entries(extra).map(([name, value]) => /authorization|api-key/i.test(name) ? String(value).replace(/^Bearer /i, '') : '').filter(Boolean)
    const message = secrets.reduce((safe, secret) => safe.split(secret).join('••••'), String(detail))
    throw Object.assign(new Error('模型服务返回 HTTP ' + res.status + (message ? '：' + message.slice(0, 500) : '')), {
      providerStatus: res.status, remoteRejected: [400, 401, 403, 404, 422, 429].includes(res.status)
    })
  }
  return data
}

const toolkit = { request, endpoint, headers }
const providerCall = (conf, key, path, body, extra = {}) => request(endpoint(conf.baseURL, path), {
  method: body === undefined ? 'GET' : 'POST', headers: { ...headers(conf, key), ...extra }, body
})

const PICTURE_TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }
const REFERENCE_LIMIT = 10 * 1024 * 1024

function httpURL(value) {
  let url
  try { url = new URL(value) } catch { throw INVALID('媒体地址无效') }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw INVALID('只接受 HTTP(S) 媒体地址')
  return url
}

function decodePicture(value) {
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([a-zA-Z0-9+/=]+)$/.exec(value)
  if (!match || match[2].length > Math.ceil(REFERENCE_LIMIT / 3) * 4) throw INVALID('参考图须为 PNG、JPEG 或 WebP，且不超过 10 MB')
  return { mime: match[1], data: match[2] }
}

function normalizeReference(value, allowPath = false) {
  if (typeof value !== 'string' || !value.trim()) return undefined
  const ref = value.trim()
  if (ref.startsWith('data:')) {
    decodePicture(ref)
    return ref
  }
  const gallery = /^\/media\/images\/([\w.-]+)$/.exec(ref)
  if (!gallery && !(allowPath && /^(?:[a-z]:[\\/]|\\\\)/i.test(ref))) return httpURL(ref).href
  const file = gallery ? join(IMAGES, gallery[1]) : resolve(ref)
  const mime = PICTURE_TYPES[extname(file).toLowerCase()]
  if (!mime || !existsSync(file) || !statSync(file).isFile() || statSync(file).size > REFERENCE_LIMIT) {
    throw INVALID('参考图不存在或超过 10 MB，请使用 PNG、JPEG 或 WebP')
  }
  return 'data:' + mime + ';base64,' + readFileSync(file).toString('base64')
}

async function fetchMedia(value, auth = {}, authOrigin) {
  let url = httpURL(value)
  const signal = AbortSignal.timeout(120000)
  for (let i = 0; i < 6; i++) {
    const res = await fetch(url, { signal, redirect: 'manual', headers: url.origin === authOrigin ? auth : {} })
    if (res.ok && res.body) return res
    const location = res.headers.get('location')
    await res.body?.cancel()
    if (![301, 302, 303, 307, 308].includes(res.status) || !location) throw new Error('媒体下载失败，HTTP ' + res.status)
    url = httpURL(new URL(location, url).href)
  }
  throw new Error('媒体地址重定向次数过多')
}

async function limitedBytes(res, max) {
  if (Number(res.headers.get('content-length')) > max) {
    await res.body.cancel()
    throw new Error('文件超过允许大小')
  }
  const chunks = []
  let total = 0
  for await (const chunk of res.body) {
    total += chunk.length
    if (total > max) throw new Error('文件超过允许大小')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

function pictureExtension(buf) {
  if (buf.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return '.png'
  if (buf[0] === 255 && buf[1] === 216 && buf[2] === 255) return '.jpg'
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return '.webp'
  throw new Error('服务返回的文件不是 PNG、JPEG 或 WebP')
}

async function pictureData(reference) {
  if (reference.startsWith('data:')) return decodePicture(reference)
  const bytes = await limitedBytes(await fetchMedia(reference), REFERENCE_LIMIT)
  return { mime: PICTURE_TYPES[pictureExtension(bytes)], data: bytes.toString('base64') }
}

function mediaInput(input, conf) {
  const prompt = String(input.prompt || '').trim()
  if (!prompt) throw INVALID('请先填写提示词')
  if (!conf.baseURL) throw INVALID('请先在模型接入中填写 Base URL')
  const model = String(input.model || conf.model || '').trim()
  if (!model && conf.preset !== 'custom') throw INVALID('请填写模型 ID')
  const key = connectionKey(conf)
  if (!credentialsReady(conf, key)) throw INVALID('请先为该连接配置凭据')
  return { prompt, model, key }
}

async function imagePayload(conf, key, input) {
  const { model, prompt, n, size, reference } = input
  if (conf.preset === 'custom') return customSubmit(conf, key, input, 'image', toolkit)
  if (conf.preset === 'gemini') return generateGeminiImage(conf, key, input, { providerCall, pictureData })
  if (conf.preset === 'qwen') {
    const content = reference ? [{ image: reference }, { text: prompt }] : [{ text: prompt }]
    const reply = await providerCall(conf, key, '/api/v1/services/aigc/multimodal-generation/generation', {
      model, input: { messages: [{ role: 'user', content }] }, parameters: { n, size: size?.replace('x', '*') }
    })
    return (reply.output?.choices || []).flatMap((choice) => choice.message?.content || [])
      .filter((part) => part.image).map((part) => ({ url: part.image }))
  }
  if (conf.preset === 'seedream') {
    const reply = await providerCall(conf, key, '/images/generations', { model, prompt, size, response_format: 'url', image: reference })
    return reply.data || []
  }
  if (!reference) {
    const reply = await providerCall(conf, key, '/images/generations', { model, prompt, n, size })
    return (reply.data || []).map(({ url, b64_json, revised_prompt }) => ({ url, base64: b64_json, revised_prompt }))
  }
  if (conf.preset === 'siliconflow') throw INVALID('当前 Kolors 预设仅支持文生图')
  const { mime, data } = await pictureData(reference)
  const form = new FormData()
  form.append('model', model)
  form.append('prompt', prompt)
  if (size) form.append('size', size)
  form.append('n', String(n))
  form.append('image', new Blob([Buffer.from(data, 'base64')], { type: mime }), 'reference' + (mime === 'image/jpeg' ? '.jpg' : '.' + mime.split('/')[1]))
  const reply = await providerCall(conf, key, '/images/edits', form)
  return (reply.data || []).map(({ url, b64_json, revised_prompt }) => ({ url, base64: b64_json, revised_prompt }))
}

async function generateImage(input) {
  const conf = getConnection(loadSettings(), 'image', input.connectionId)
  const { prompt, model, key } = mediaInput(input, conf)
  const n = Number(input.n ?? 1)
  if (!Number.isInteger(n) || n < 1 || n > 4) throw INVALID('生成数量须为 1 到 4')
  const sizes = IMAGE_PRESETS[conf.preset].sizes
  const configuredSize = !sizes || sizes.includes(conf.size) ? conf.size : undefined
  const size = String(input.size || configuredSize || sizes?.[0] || '').trim() || undefined
  const reference = normalizeReference(input.reference, true)
  const { warning: budgetWarning } = budget.check({ kind: 'image', model, n, enforceApproval: false })
  const start = Date.now()
  const items = await imagePayload(conf, key, { model, prompt, n, size, reference })
  const images = []
  const failures = []
  for (const item of items.slice(0, 10)) {
    try {
      const bytes = item.base64 ? Buffer.from(item.base64, 'base64') : await limitedBytes(await fetchMedia(item.url), 30 * 1024 * 1024)
      if (bytes.length > 30 * 1024 * 1024) throw new Error('图片超过允许大小')
      const name = 'img-' + Date.now() + '-' + randomUUID().slice(0, 8) + pictureExtension(bytes)
      writeFileSync(join(IMAGES, name), bytes)
      images.push({ file: name, url: '/media/images/' + name, revised_prompt: item.revised_prompt })
    } catch (error) { failures.push(error.message) }
  }
  if (!images.length) throw new Error(failures[0] || '模型服务未返回可保存的图片')
  const cost = budget.record({ kind: 'image', model, connectionId: conf.id, n: images.length, source: input.studioTaskId ? 'studio' : 'api', ref: input.studioTaskId || '' })
  return { images, warnings: budgetWarning ? [...failures, budgetWarning] : failures, elapsedMs: Date.now() - start, model, cost }
}

const KLING_ROUTE = '/v1/videos/'
const WAN_ROUTE = '/api/v1/services/aigc/video-generation/video-synthesis'
const ARK_ROUTE = '/contents/generations/tasks'
const WAN_SIZES = { '16:9': '1280*720', '9:16': '720*1280', '1:1': '960*960', '4:3': '1088*832', '3:4': '832*1088' }

async function submitVideo(input) {
  const conf = getConnection(loadSettings(), 'video', input.connectionId)
  const { prompt, model, key } = mediaInput(input, conf)
  const preset = VIDEO_PRESETS[conf.preset]
  const duration = Number(input.duration || conf.duration || preset.durations?.[0] || 5)
  if (!Number.isInteger(duration) || duration < 1 || duration > 120) throw INVALID('视频时长须为 1 到 120 秒')
  const ratio = String(input.aspect_ratio || conf.aspect_ratio || preset.ratios?.[0] || '16:9')
  const mode = input.mode || conf.mode || 'standard'
  const negative = String(input.negative_prompt || '').trim() || undefined
  const reference = normalizeReference(input.reference || input.image)
  if (preset.reference === 'required' && !reference) throw INVALID('所选模型需要上传首帧图片')
  if (preset.reference === 'none' && reference) throw INVALID('所选模型仅支持文生视频，请改用图生视频连接')
  budget.check({ kind: 'video', model, duration, enforceApproval: false })
  let taskId, taskPath, sync
  const payload = { prompt, model, duration, aspect_ratio: ratio, mode, negative_prompt: negative, reference }
  const native = { providerCall, pictureData, videoResult }
  if (conf.preset === 'custom') {
    sync = await customSubmit(conf, key, payload, 'video', toolkit)
    taskId = sync.taskId
  } else if (conf.preset === 'omni') {
    sync = await submitGeminiVideo(conf, key, payload, native)
    taskId = sync.taskId
  } else if (conf.preset === 'kling-v4') {
    const reply = await submitKlingOfficial(conf, key, payload, native)
    taskId = reply.taskId
  } else if (conf.preset === 'openai-video') {
    const size = ratio === '9:16' ? '720x1280' : '1280x720'
    const reply = await providerCall(conf, key, '/videos', { model, prompt, seconds: String(duration), size })
    taskId = reply.id || reply.task_id || reply.data?.id
  } else if (conf.preset === 'seedance') {
    const content = [{ type: 'text', text: prompt }]
    if (reference) content.push({ type: 'image_url', image_url: { url: reference }, role: 'first_frame' })
    const reply = await providerCall(conf, key, ARK_ROUTE, { model, content, ratio, duration })
    taskId = reply.id
  } else if (conf.preset === 'wan-t2v' || conf.preset === 'wan-i2v') {
    const reply = await providerCall(conf, key, WAN_ROUTE, {
      model,
      input: { prompt, negative_prompt: negative, ...(reference ? { img_url: reference } : {}) },
      parameters: { duration, ...(reference ? { resolution: '720P' } : { size: WAN_SIZES[ratio] || WAN_SIZES['16:9'] }) }
    }, { 'X-DashScope-Async': 'enable' })
    taskId = reply.output?.task_id || reply.task_id
  } else {
    const official = conf.preset === 'kling-cn'
    taskPath = KLING_ROUTE + (reference ? 'image2video' : 'text2video')
    const reply = await providerCall(conf, key, taskPath, {
      ...(official ? { model_name: model, duration: String(duration) } : { model, duration }),
      prompt, mode: mode === 'standard' && official ? 'std' : mode,
      aspect_ratio: reference && official ? undefined : ratio,
      negative_prompt: negative, image: reference && (official ? reference.replace(/^data:[^,]+,/, '') : reference)
    })
    taskId = reply.data?.task_id || reply.task_id || reply.id
  }
  if (!taskId && (!sync || sync.status === 'submitted')) throw new Error('模型服务没有返回有效任务 ID')
  const job = addJob({
    id: randomUUID(), kind: 'video', taskId: String(taskId || '直接返回'), taskPath, prompt, model, status: 'submitted',
    connectionId: conf.id, preset: conf.preset, baseURL: conf.baseURL, providerName: conf.name, studioTaskId: input.studioTaskId,
    createdAt: now(), updatedAt: now()
  })
  // 按提交记账：服务商在受理任务时就开始计费
  budget.record({ kind: 'video', model, connectionId: conf.id, duration, source: input.studioTaskId ? 'studio' : 'api', ref: input.studioTaskId || job.id })
  if (sync && sync.status !== 'submitted') {
    try { return await finishVideo(job, sync, conf, key) }
    catch (error) { return patchJob(job.id, { status: 'failed', error: error.message }) }
  }
  return job
}

function videoResult(status, url, error) {
  if (/^(?:succeed(?:ed)?|success|completed)$/i.test(status)) return { status: 'succeeded', url }
  if (/^(?:fail(?:ed|ure)?|error|cancel+ed|expired|rejected|unknown)$/i.test(status)) return { status: 'failed', error: String(error || '服务商任务失败') }
  return { status: /^(?:queued|pending|submitted|created)$/i.test(status) ? 'submitted' : 'processing' }
}

async function queryVideo(job, conf, key) {
  const id = encodeURIComponent(job.taskId)
  if (conf.preset === 'custom') return customStatus(conf, key, job.taskId, toolkit)
  if (conf.preset === 'omni') return queryGeminiVideo(job, conf, key, { providerCall, videoResult })
  if (conf.preset === 'kling-v4') return queryKlingOfficial(job, conf, key, { providerCall, videoResult })
  if (conf.preset === 'openai-video') {
    const data = await providerCall(conf, key, '/videos/' + id)
    const done = /^(?:completed|succeeded|success)$/i.test(data.status || '')
    return videoResult(data.status, done ? data.url || data.video_url || endpoint(conf.baseURL, '/videos/' + id + '/content') : undefined, data.error?.message || data.error)
  }
  if (conf.preset === 'seedance') {
    const data = await providerCall(conf, key, ARK_ROUTE + '/' + id)
    return videoResult(data.status, data.content?.video_url, data.error?.message)
  }
  if (conf.preset === 'wan-t2v' || conf.preset === 'wan-i2v') {
    const data = await providerCall(conf, key, '/api/v1/tasks/' + id)
    const out = data.output || data
    return videoResult(out.task_status || out.status, out.video_url || out.results?.[0]?.video_url, out.message || data.message)
  }
  const path = conf.preset === 'kling-cn'
    ? (job.taskPath || KLING_ROUTE + 'text2video') + '/' + id
    : KLING_ROUTE + id
  const data = await providerCall(conf, key, path)
  const out = data.data || data
  return videoResult(out.task_status || out.status, out.task_result?.videos?.[0]?.url || out.videos?.[0]?.url || out.url, out.task_status_msg || out.message)
}

async function finishVideo(job, result, conf, key) {
  if (result.status !== 'succeeded' || (!result.url && !result.base64)) {
    const failed = result.status === 'failed' || result.status === 'succeeded'
    const status = failed ? 'failed' : result.status
    const error = failed ? redactStudioError(result.error || '模型服务未返回视频').slice(0, 500) : undefined
    const taskId = result.taskId || job.taskId
    return job.status === status && job.error === error && job.taskId === taskId ? job : patchJob(job.id, { status, error, taskId })
  }
  if (!/^[a-f0-9-]{36}$/i.test(job.id)) throw new Error('本地任务 ID 无效')
  const file = 'vid-' + job.id + '.mp4'
  const target = join(VIDEOS, file)
  if (!existsSync(target)) {
    const tmp = target + '.part'
    try {
      if (result.base64) {
        const bytes = Buffer.from(result.base64, 'base64')
        if (bytes.toString('ascii', 4, 8) !== 'ftyp') throw new Error('服务返回的文件不是 MP4')
        writeFileSync(tmp, bytes)
      } else {
        const auth = ['omni', 'openai-video'].includes(conf.preset) ? headers(conf, key) : {}
        const res = await fetchMedia(result.url, auth, new URL(conf.baseURL).origin)
        const type = (res.headers.get('content-type') || '').split(';')[0]
        if (type && !['video/mp4', 'application/mp4', 'application/octet-stream', 'binary/octet-stream'].includes(type)) {
          await res.body.cancel()
          throw new Error('服务未返回 MP4 视频')
        }
        const maxVideoBytes = 512 * 1024 * 1024
        if (Number(res.headers.get('content-length')) > maxVideoBytes) {
          await res.body.cancel()
          throw new Error('视频文件超过 512 MB')
        }
        await pipeline(res.body, async function* (source) {
          let total = 0
          for await (const chunk of source) {
            total += chunk.length
            if (total > maxVideoBytes) throw new Error('视频文件超过 512 MB')
            yield chunk
          }
        }, createWriteStream(tmp))
        const fd = openSync(tmp, 'r')
        const signature = Buffer.alloc(8)
        try { readSync(fd, signature, 0, 8, 0) } finally { closeSync(fd) }
        if (signature.toString('ascii', 4, 8) !== 'ftyp') throw new Error('下载结果不是 MP4 视频')
      }
      renameSync(tmp, target)
    } finally {
      if (existsSync(tmp)) unlinkSync(tmp)
    }
  }
  return patchJob(job.id, { status: 'succeeded', file, videoUrl: '/media/videos/' + file, error: undefined })
}

const activePolls = new Map()
async function videoStatus(jobId, taskId) {
  const job = loadJobs().find((entry) => entry.kind === 'video' && (jobId ? entry.id === jobId : entry.taskId === taskId))
  if (!job) throw Object.assign(new Error('未找到本地视频任务'), { code: 404 })
  if (['succeeded', 'failed'].includes(job.status)) return job
  if (activePolls.has(job.id)) return activePolls.get(job.id)
  const conf = getConnection(loadSettings(), 'video', job.connectionId || LEGACY.video)
  if (job.preset && (job.preset !== conf.preset || job.baseURL !== conf.baseURL)) throw INVALID('任务所用连接已修改，请恢复原接入地址与协议后再查')
  const key = connectionKey(conf)
  if (!credentialsReady(conf, key)) throw INVALID('该任务的模型凭据未配置')
  const pending = queryVideo(job, conf, key).then((result) => finishVideo(job, result, conf, key))
  activePolls.set(job.id, pending)
  try { return await pending } finally { activePolls.delete(job.id) }
}

// ---------- 路由 ----------
const routes = []
const route = (method, pattern, handler) => routes.push({ method, pattern, handler })

const studioKind = (kind) => kind === 'chat' || kind === 'agent' ? 'text' : kind
function textModelInfo(conf, id) {
  const detected = conf.modelCatalog?.find((entry) => entry.id === id)
  const known = TEXT_PRESETS[conf.preset]?.known?.[id]
  const capabilityStatus = { ...known, ...detected?.capabilities }
  const manual = id === conf.model && conf.capabilityMode !== 'auto' && Array.isArray(conf.capabilities)
  if (manual) for (const key of ['vision', 'tools', 'streaming']) capabilityStatus[key] = conf.capabilities.includes(key)
  if (conf.preset === 'custom') {
    capabilityStatus.tools = false
    capabilityStatus.streaming = false
  }
  const capabilitySource = manual ? 'manual'
    : Object.keys(detected?.capabilities || {}).length ? 'catalog'
      : known ? 'preset' : 'unknown'
  return { ...detected, capabilityStatus: Object.keys(capabilityStatus).length ? 'known' : 'unknown', capabilityFlags: capabilityStatus, capabilitySource,
    capabilities: modelCapabilityKeys.filter((key) => capabilityStatus[key] === true) }
}

function studioModel(kind, connectionId, selectedModel) {
  const type = studioKind(kind)
  const conf = getConnection(loadSettings(), type, connectionId)
  const model = typeof selectedModel === 'string' && selectedModel.trim() ? selectedModel.trim() : conf.model
  if (type !== 'text') return { ...conf, model, configured: providerSummary(conf).configured }
  const info = textModelInfo(conf, model)
  if (info.selectable === false) throw INVALID('此模型目录项不支持对话，请选择对话模型')
  return { ...conf, model, capabilities: info.capabilities, toolsFlag: info.capabilityFlags.tools,
    ...(conf.capabilityMode || info.capabilitySource !== 'manual' ? { streaming: info.capabilityFlags.streaming } : {}),
    configured: providerSummary(conf).configured }
}

function studioLanguage(input) {
  const { connection, key, model, messages, signal } = input
  if (connection.preset === 'custom') {
    const content = messages.findLast((item) => item.role === 'user')?.content
    const prompt = typeof content === 'string' ? content
      : (Array.isArray(content) ? content.filter((part) => part.type === 'text').map((part) => part.text).join('\n') : '')
    return customSubmit(connection, key, { model: model || '', messages, prompt }, 'text', toolkit, signal)
  }
  const protocol = connectionProtocol(connection)
  budget.check({ kind: 'text', model, enforceApproval: false })
  return runLanguage({ ...input, connection: { ...connection, preset: protocol, providerPreset: connection.preset } }).then((result) => {
    budget.record({ kind: 'text', model, connectionId: connection.id, source: 'chat' })
    return result
  })
}

function describeMedia(item) {
  const match = /^\/media\/(images|videos)\/([a-zA-Z0-9_.-]+)$/.exec(item.url)
  if (!match) return undefined
  const path = join(match[1] === 'images' ? IMAGES : VIDEOS, match[2])
  if (!existsSync(path) || !statSync(path).isFile()) return undefined
  const info = statSync(path)
  return { path, mime: MIME[extname(path).toLowerCase()], size: info.size, createdAt: info.birthtime.toISOString() }
}

function redactStudioError(error) {
  const message = String(error?.message || error || '')
  // Adapter errors may include provider-controlled text. Strip configured secrets and opaque credentials.
  let clean = message.replace(/\b(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1••••')
    .replace(/\b(?:sk|pk)-[A-Za-z0-9_-]{8,}\b/g, '••••')
  try {
    const s = loadSettings()
    for (const kind of ['text', 'image', 'video']) {
      for (const conf of connectionsFor(s, kind)) {
        for (const secret of [connectionKey(conf), conf.apiSecret, conf.accessKey]) {
          if (secret && secret.length >= 4) clean = clean.split(secret).join('••••')
        }
      }
    }
  } catch { return '无法读取本机配置，请检查配置文件和 Windows 密钥存储。' }
  return clean.slice(0, 850)
}

const mcpOAuth = createMcpOAuth()
const studio = createStudio({
  read: () => existsSync(WORKSPACE_FILE) ? JSON.parse(readFileSync(WORKSPACE_FILE, 'utf8')) : null,
  save: (value) => writeJson(WORKSPACE_FILE, value),
  newId: randomUUID,
  fingerprint: (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex'),
  writeAsset: (name, bytes) => writeFileSync(join(ATTACHMENTS, name), bytes, { flag: 'wx' }),
  readAsset: (item) => {
    const media = !item.path ? describeMedia(item) : undefined
    const path = item.path ? join(ATTACHMENTS, basename(item.path)) : media?.path
    return path && existsSync(path) && statSync(path).size <= 10 * 1024 * 1024 ? readFileSync(path) : undefined
  },
  media: () => ['images', 'videos'].flatMap((dir) => readdirSync(dir === 'images' ? IMAGES : VIDEOS).slice(-500).flatMap((file) => {
    const url = '/media/' + dir + '/' + file
    const info = describeMedia({ url })
    return info?.mime && /^(image|video)\//.test(info.mime) ? [{ file, url, ...info, path: undefined }] : []
  })),
  describeMedia,
  legacyJobs: loadJobs,
  model: studioModel,
  credential: connectionKey,
  sanitize: redactStudioError,
  log: (message) => console.error('IKUN Studio: ' + message),
  skill: (name) => { studio.assertEnabled('skills'); return readSkill(name) },
  commandExists: (value) => existsSync(value) && statSync(value).isFile(),
  creative: () => appSettings.creative,
  // 对话即创作：工具实现与开放 API 共用（openApi 在下面创建，这里按需取用）
  // 助手的名字（设置里可以改）和自我进化学到的经验
  identity: () => assistantIdentity(),
  // 经验出问题不能影响对话：读不出来就不带经验
  lessons: (input) => { try { return evolution.prompt(input) } catch (error) { console.warn('IKUN Evolution: 经验没能加进提示词：' + error.message); return '' } },
  assistant: {
    enabled: () => appSettings.assistant.tools,
    maxSteps: () => appSettings.assistant.maxSteps,
    memoryEnabled: () => appSettings.assistant.memory,
    autoMemory: () => appSettings.assistant.autoMemory,
    contextTokens: () => appSettings.assistant.contextTokens,
    autoCompact: () => appSettings.assistant.autoCompact,
    needsApproval: (name) => assistantNeedsApproval(name, appSettings.assistant.approval) || (appSettings.assistant.approval === 'paid' && plugins.external(name)),
    describe: (name, args) => assistantDescribe(name, args, plugins.tools()),
    definitions: () => assistantFunctions(plugins.tools()),
    instructions: () => ASSISTANT_INSTRUCTIONS,
    call: (name, args, ctx) => openApi.callTool(name, args, '', ctx.signal, ctx)
  },
  seal: vault.protect, open: vault.unprotect
}, {
  language: studioLanguage,
  image: generateImage,
  video: submitVideo,
  videoStatus,
  mcp: createMcpClient({ spawn, createInterface }),
  oauth: mcpOAuth
})
function assistantIdentity() {
  const name = appSettings.assistant.name || 'IKUN'
  return '你的名字是「' + name + '」，是 IKUN Studio 视频工作台里的创作助手。打招呼或用户问你是谁时，用「你好呀，我是 ' + name + '」开头介绍自己；不要自称其他名字，也不要提及底层模型或服务商的名字。'
}
// 自我进化：数据在 data/evolution.json，可读版本导出到 config/evolution/经验.md
const evolution = createEvolution({
  file: join(DATA, 'evolution.json'), mdFile: CONFIG.paths.evolutionFile, writeJson, newId: randomUUID,
  settings: () => ({ enabled: appSettings.assistant.evolve, autoAdopt: appSettings.assistant.evolveAuto, every: appSettings.assistant.evolveEvery }),
  history: () => studio.recentActivity(),
  think: async (messages) => {
    const conf = studioModel('chat')
    if (!conf.configured) throw INVALID('还没有可用的对话模型，没法总结经验')
    return (await studioLanguage({ connection: conf, key: connectionKey(conf), model: conf.model, messages, tools: [] }))?.text || ''
  },
  log: { warn: (message) => console.warn('IKUN Evolution: ' + message) }
})
// 界面报错写进运行日志（每分钟最多 30 条）
let clientLogs = { minute: 0, count: 0 }
route('POST', /^\/api\/client-log$/, async ({ body }) => {
  const minute = Math.floor(Date.now() / 60000)
  if (clientLogs.minute !== minute) clientLogs = { minute, count: 0 }
  if (++clientLogs.count > 30) return { ok: false }
  const level = ['info', 'warn', 'error'].includes(body.level) ? body.level : 'warn'
  diag.log[level]('界面：' + String(body.message || '').slice(0, 600) + (body.detail ? ' | ' + String(body.detail).slice(0, 1200) : ''))
  return { ok: true }
})
route('GET', /^\/api\/evolution$/, async () => evolution.summary())
route('POST', /^\/api\/evolution\/reflect$/, async () => evolution.reflect({ force: true }))
route('POST', /^\/api\/evolution\/feedback$/, async ({ body }) => evolution.feedback(body))
route('POST', /^\/api\/evolution\/lessons$/, async ({ body }) => evolution.createLesson(body))
route('PATCH', /^\/api\/evolution\/lessons\/([\w-]+)$/, async ({ params, body }) => evolution.editLesson(params[0], body))
route('DELETE', /^\/api\/evolution\/lessons\/([\w-]+)$/, async ({ params }) => evolution.removeLesson(params[0]))
route('POST', /^\/api\/evolution\/changes\/([\w-]+)\/undo$/, async ({ params }) => evolution.undo(params[0]))

const agentFiles = createAgentFiles({
  dir: CONFIG.paths.agentsDir, studio,
  connectionName: (id) => { try { return connectionsFor(loadSettings(), 'text').find((conf) => conf.id === id)?.name || '' } catch { return '' } }
})

function listModels() {
  const settings = loadSettings()
  const models = []
  const defaults = {}
  for (const kind of ['text', 'image', 'video']) {
    const type = kind === 'text' ? 'chat' : kind
    defaults[type] = getConnection(settings, kind).id
    for (const conf of connectionsFor(settings, kind)) {
      const preset = PRESETS[kind][conf.preset]
      if (kind === 'text') {
        const ids = [conf.model, ...cleanExtraModels(conf.extraModels, conf.model)]
          .filter((id) => id || conf.preset === 'custom')
        for (const [index, id] of ids.entries()) {
          // 生图、生视频模型不进对话列表：它们在下面按能力归到图像 / 视频
          if (id && modelKind(id, conf.modelCatalog?.find((entry) => entry.id === id)) !== 'chat') continue
          const info = textModelInfo(conf, id)
          if (info.selectable === false) continue
          models.push({
            ...info, id: index === 0 ? conf.id : conf.id + ':' + id,
            connectionId: conf.id, type, model: id,
            name: info.name || (ids.length > 1 ? id : conf.name), provider: preset.name,
            configured: providerSummary(conf).configured, parameters: {}
          })
        }
        continue
      }
      models.push({
        id: conf.id, connectionId: conf.id, type, model: conf.model, name: conf.name, provider: preset.name,
        configured: providerSummary(conf).configured, capabilities: conf.capabilities || [],
        parameters: kind === 'image' ? { size: preset.sizes, reference: Boolean(preset.supportsReference), n: ['openai', 'qwen', 'openai-compatible'].includes(conf.preset) }
          : kind === 'video' ? { duration: preset.durations, aspect_ratio: preset.ratios, negative_prompt: Boolean(preset.negative), reference: preset.reference !== 'none' }
            : {}
      })
    }
    for (const conf of derivedConnections(settings, kind)) {
      const preset = PRESETS[kind][conf.preset]
      for (const id of conf.models) {
        models.push({
          id: conf.id + ':' + id, connectionId: conf.id, type, model: id, name: id, provider: conf.name, derived: true,
          configured: providerSummary(conf).configured, capabilities: [],
          parameters: kind === 'image' ? { size: preset.sizes, reference: true, n: true }
            : { duration: preset.durations, aspect_ratio: preset.ratios, negative_prompt: false, reference: false }
        })
      }
    }
  }
  return { models, defaults }
}
route('GET', /^\/api\/models$/, async () => listModels())
route('GET', /^\/api\/studio$/, async () => studio.summary())
route('PUT', /^\/api\/studio\/preferences$/, async ({ body }) => studio.preferences(body))
route('GET', /^\/api\/studio\/conversations\/([\w-]+)$/, async ({ params }) => studio.getConversation(params[0]))
route('POST', /^\/api\/studio\/conversations$/, async ({ body }) => studio.createConversation(body))
route('PATCH', /^\/api\/studio\/conversations\/([\w-]+)$/, async ({ params, body }) => studio.updateConversation(params[0], body))
route('DELETE', /^\/api\/studio\/conversations\/([\w-]+)$/, async ({ params }) => studio.deleteConversation(params[0]))
route('POST', /^\/api\/studio\/conversations\/([\w-]+)\/send$/, async ({ params, body }) => {
  // 生图、生视频提交前按预算检查：超过单次确认金额时返回 409，界面确认后带 budgetApproved 重发
  if (['image', 'video'].includes(body.mode)) budgetPrecheck(body)
  return studio.send(params[0], body)
})
route('GET', /^\/api\/budget$/, async () => budget.summary())
route('PUT', /^\/api\/budget$/, async ({ body }) => { budget.save(body); return budget.summary() })
route('POST', /^\/api\/budget\/estimate$/, async ({ body }) => {
  const kind = ['image', 'video', 'text', 'audio'].includes(body.kind) ? body.kind : 'image'
  const conf = getConnection(loadSettings(), kind === 'audio' ? 'text' : kind, body.connectionId || undefined)
  const model = String(body.model || conf.model || '')
  const p = body.parameters || {}
  return { model, currency: budget.settings().currency, ...(budget.estimate({ kind, model, n: p.n, duration: p.duration || conf.duration }) || { amount: null }) }
})
route('POST', /^\/api\/studio\/conversations\/([\w-]+)\/context$/, async ({ params, body }) => studio.contextAction(params[0], body))
route('GET', /^\/api\/studio\/memories$/, async () => ({ memories: studio.listMemories() }))
route('PUT', /^\/api\/studio\/memories$/, async ({ body }) => studio.saveMemory(body))
route('DELETE', /^\/api\/studio\/memories\/([\w-]+)$/, async ({ params }) => studio.removeMemory(params[0]))
route('POST', /^\/api\/studio\/projects$/, async ({ body }) => studio.createProject(body))
route('POST', /^\/api\/studio\/assets$/, async ({ body }) => studio.upload(body))
route('GET', /^\/api\/studio\/tasks\/([\w-]+)\/trace$/, async ({ params }) => studio.taskTrace(params[0]))
route('POST', /^\/api\/studio\/tasks\/([\w-]+)\/cancel$/, async ({ params }) => studio.cancel(params[0]))
route('POST', /^\/api\/studio\/tasks\/([\w-]+)\/retry$/, async ({ params }) => studio.retry(params[0]))
route('POST', /^\/api\/studio\/tasks\/([\w-]+)\/approval$/, async ({ params, body }) => studio.approve(params[0], body))
// Agent 存在 config/agents/*.md：界面保存时写回文件
route('PUT', /^\/api\/studio\/agents$/, async ({ body }) => {
  const row = studio.saveAgent(body)
  return { ...row, file: agentFiles.write(row) }
})
route('DELETE', /^\/api\/studio\/agents\/([\w-]+)$/, async ({ params }) => {
  const out = studio.removeAgent(params[0])
  agentFiles.remove(params[0])
  return out
})
route('POST', /^\/api\/studio\/agents\/reload$/, async () => agentFiles.load())
route('GET', /^\/api\/studio\/mcp\/presets$/, async () => ({ presets: MCP_PRESETS }))
const mcpOAuthRequests = new Map()
const MCP_CALLBACK = '/api/studio/mcp/oauth/callback'
function pruneMcpOAuth() {
  const now = Date.now()
  for (const [id, record] of mcpOAuthRequests) if (record.until <= now) mcpOAuthRequests.delete(id)
}
function mcpCallbackOrigin() { return 'http://' + HOST + ':' + server.address().port }
route('POST', /^\/api\/studio\/mcp\/oauth\/start$/, async ({ body }) => {
  studio.assertEnabled('mcp')
  const preset = MCP_PRESETS.find((entry) => entry.id === body.presetId && entry.oauthAvailable === true)
  if (!preset) throw INVALID('这个服务需要按厂商文档配置授权')
  pruneMcpOAuth()
  if (mcpOAuthRequests.size >= 24) throw Object.assign(new Error('授权请求过多，请稍后再试'), { code: 429 })
  const requestId = randomUUID()
  const record = { preset, until: Date.now() + 10 * 60 * 1000, status: 'pending' }
  mcpOAuthRequests.set(requestId, record)
  try {
    const clientId = typeof body.clientId === 'string' ? body.clientId : undefined
    record.session = await mcpOAuth.begin({ endpoint: preset.url, redirectUri: mcpCallbackOrigin() + MCP_CALLBACK, clientId })
    return { requestId, authorizationUrl: record.session.authorizationUrl }
  } catch (error) {
    mcpOAuthRequests.delete(requestId)
    throw error
  }
})
route('GET', /^\/api\/studio\/mcp\/oauth\/status\/([\w-]+)$/, async ({ params }) => {
  pruneMcpOAuth()
  const record = mcpOAuthRequests.get(params[0])
  return record ? { status: record.status === 'exchanging' ? 'pending' : record.status,
    message: record.message, connectionId: record.connectionId } : { status: 'error', message: '授权请求已过期，请重新登录' }
})
async function acceptMcpOAuth(res, query) {
  pruneMcpOAuth()
  const state = query.get('state')
  const record = state && [...mcpOAuthRequests.values()].find((row) => row.status === 'pending' && row.session?.state === state)
  const headers = { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' }
  if (!record) {
    res.writeHead(400, headers)
    return res.end('授权请求无效、已处理或已过期。请返回 IKUN Studio。')
  }
  const session = record.session
  delete record.session
  record.status = 'exchanging'
  try {
    if (query.has('error')) throw INVALID('授权已取消或服务商拒绝了请求')
    studio.assertEnabled('mcp')
    const credentials = await mcpOAuth.exchange(session, { state, code: query.get('code'), issuer: query.get('iss') })
    record.connectionId = studio.bindMcpOAuth(record.preset, credentials).id
    record.status = 'connected'
    res.writeHead(200, headers)
    return res.end('授权完成。可以关闭此页并返回 IKUN Studio。')
  } catch (error) {
    record.status = 'error'
    record.message = redactStudioError(error)
    res.writeHead(400, headers)
    return res.end('授权未完成。请返回 IKUN Studio 查看结果。')
  }
}
route('PUT', /^\/api\/studio\/mcp$/, async ({ body }) => studio.saveMcp(body))
route('DELETE', /^\/api\/studio\/mcp\/([\w-]+)$/, async ({ params }) => studio.removeMcp(params[0]))
route('GET', /^\/api\/studio\/mcp\/([\w-]+)\/tools$/, async ({ params }) => studio.listMcp(params[0]))

// ---------- 创作工作流：策划板 / AI 短片 / 画布 / 剪辑 ----------
const VIDEO_TYPES = { '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.m4v': 'video/mp4' }
const AUDIO_TYPES = { '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.flac': 'audio/flac' }
const IMPORT_LIMIT = 8 * 1024 * 1024 * 1024

function assetFile(record) {
  const path = record.path ? join(ATTACHMENTS, basename(record.path)) : describeMedia(record)?.path
  return path && existsSync(path) && statSync(path).isFile() ? path : undefined
}

function readStateFile(file) {
  if (!existsSync(file)) return null
  try { return JSON.parse(readFileSync(file, 'utf8')) } catch {
    const kept = file + '.corrupt-' + Date.now()
    renameSync(file, kept)
    console.error('IKUN Studio: 数据无法解析，已另存为 ' + kept)
    return null
  }
}
const readWorkbench = () => readStateFile(WORKBENCH_FILE)

async function workbenchLanguage({ connectionId, model, messages }) {
  const conf = studioModel('chat', connectionId || undefined, model || undefined)
  if (!conf.configured) throw INVALID('请先在「设置 → 模型服务」配置语言模型')
  // 写脚本分镜时也带上学到的偏好（画风、时长、语气等）
  let lessons = ''
  try { lessons = evolution.prompt({ query: messages.map((m) => typeof m.content === 'string' ? m.content : '').join(' ').slice(-2000), mode: 'film' }) } catch (error) { console.warn('IKUN Evolution: ' + error.message) }
  if (lessons && messages[0]?.role === 'system') messages = [{ ...messages[0], content: messages[0].content + '\n\n' + lessons }, ...messages.slice(1)]
  const result = await studioLanguage({ connection: conf, key: connectionKey(conf), model: conf.model, messages, tools: [] })
  return result?.text || ''
}

const workbench = createWorkbench({
  read: readWorkbench,
  save: (value) => writeJson(WORKBENCH_FILE, value),
  newId: randomUUID,
  studio,
  assetPath: assetFile,
  language: workbenchLanguage,
  dirs: { videos: VIDEOS, images: IMAGES, attachments: ATTACHMENTS, temp: TEMP },
  sanitize: redactStudioError,
  log: (message) => console.error('IKUN Workbench: ' + message),
  home: HOME,
  root: ROOT,
  seal: vault.protect,
  open: vault.unprotect,
  saveMedia,
  editorSettings: () => appSettings.editor
})
// 配音与语音识别：走对话连接里 OpenAI 风格的 /audio 接口，设置在 config/audio.json
const audio = createAudio({
  settingsFile: CONFIG.paths.audioFile,
  writeJson: (file, value) => { mkdirSync(dirname(file), { recursive: true }); writeJson(file, value) },
  resolve: (kind, connectionId) => {
    const conf = getConnection(loadSettings(), 'text', connectionId || undefined)
    const protocol = connectionProtocol(conf)
    if (!['openai-compatible', 'openai', 'responses'].includes(protocol)) throw INVALID('「' + conf.name + '」不是 OpenAI 风格的接口，不能用来' + (kind === 'tts' ? '配音' : '识别语音') + '。请在「设置 → 配音与字幕」里换一个连接。')
    const key = connectionKey(conf)
    if (!credentialsReady(conf, key)) throw INVALID('「' + conf.name + '」还没有配置 Key')
    return { conf, url: (path) => endpoint(conf.baseURL, path), headers: headers(conf, key) }
  }
})
async function speakToAsset({ text, voice, model, connectionId, projectId = '', name = '配音' }) {
  const s = audio.settings().tts
  const useModel = model || s.model
  budget.check({ kind: 'audio', model: useModel, chars: String(text || '').length, enforceApproval: false })
  const out = await audio.speak({ text, voice, model: useModel, connectionId })
  budget.record({ kind: 'audio', model: out.model, chars: out.chars, source: 'tts' })
  return saveMedia(out.bytes, out.mime, 'audio', name, projectId)
}
function voiceReady(pick = {}) { return audio.ready(pick) }
/** 流水线配音阶段：给每个有台词、还没有配音的镜头生成一段配音。 */
async function voiceForPlan({ planId, stage = {}, model = {} }) {
  const plan = workbench.getPlan(planId)
  let made = 0
  for (const [index, shot] of plan.shots.entries()) {
    if (!String(shot.dialogue || '').trim() || (shot.voiceAssetId && !stage.overwrite)) continue
    const asset = await speakToAsset({ text: shot.dialogue, voice: stage.voice, model: model.model, connectionId: model.connectionId, projectId: plan.projectId, name: (plan.title || '短片') + ' · 配音 ' + (index + 1) })
    workbench.setShotVoice(planId, shot.id, asset.id)
    made++
  }
  return { note: made ? '生成了 ' + made + ' 段配音' : '没有需要配音的台词' }
}
route('GET', /^\/api\/audio$/, async () => ({
  settings: audio.settings(), voices: TTS_VOICES,
  connections: connectionsFor(loadSettings(), 'text').filter((conf) => conf.baseURL).map((conf) => ({ id: conf.id, name: conf.name, model: conf.model,
    usable: ['openai-compatible', 'openai', 'responses'].includes(connectionProtocol(conf)) }))
}))
route('PUT', /^\/api\/audio$/, async ({ body }) => ({ settings: audio.save(body) }))
route('POST', /^\/api\/audio\/speech$/, async ({ body }) => speakToAsset({ text: body.text, voice: body.voice, model: body.model, connectionId: body.connectionId, projectId: body.projectId, name: body.name || '配音' }))
route('POST', /^\/api\/audio\/transcribe$/, async ({ body }) => {
  const record = studio.asset(String(body.assetId || ''))
  const path = assetFile(record)
  if (!path || !existsSync(path)) throw INVALID('找不到这个素材文件')
  const kind = String(record.mime || '').split('/')[0]
  if (!['audio', 'video'].includes(kind)) throw INVALID('只能识别音频或视频')
  // 视频先抽出音轨（16k 单声道 mp3，体积小）；音频直接上传
  let bytes, name = record.name || 'audio.mp3', mime = record.mime
  if (kind === 'video' || statSync(path).size > 24 * 1024 * 1024) {
    const extracted = await workbench.asrAudio(record.id)
    try { bytes = readFileSync(extracted.path) } finally { rmSync(extracted.dir, { recursive: true, force: true }) }
    name = 'audio.mp3'
    mime = 'audio/mpeg'
  } else bytes = readFileSync(path)
  const model = body.model || audio.settings().asr.model
  budget.check({ kind: 'audio', model, minutes: 1, enforceApproval: false })
  const out = await audio.transcribe({ bytes, name, mime, model, connectionId: body.connectionId, language: body.language })
  budget.record({ kind: 'audio', model: out.model, minutes: Math.max(0.01, (out.duration || 0) / 60), source: 'asr' })
  const segments = splitSegments(out.segments, Number(body.maxChars) || 18)
  return { segments, srt: segmentsToSrt(segments), text: out.text, duration: out.duration }
})
route('POST', /^\/api\/workbench\/plans\/([\w-]+)\/voice$/, async ({ params, body }) => {
  if (!audio.ready()) throw INVALID('还没有配置配音模型：在「设置 → 配音与字幕」里选连接、填模型')
  const out = await voiceForPlan({ planId: params[0], stage: { overwrite: body.overwrite === true, voice: body.voice } })
  return { ...out, plan: workbench.getPlan(params[0]) }
})

// 流水线模板在 config/pipelines，运行记录在 data/pipeline-runs.json
const pipelines = createPipelines({
  dir: CONFIG.paths.pipelinesDir, runsFile: join(DATA, 'pipeline-runs.json'), writeJson, newId: randomUUID,
  workbench, log: { warn: (message) => console.warn('IKUN Pipeline: ' + message) },
  voice: (input) => voiceForPlan(input), voiceReady: (pick) => voiceReady(pick)
})
route('GET', /^\/api\/pipelines$/, async () => pipelines.list())
route('POST', /^\/api\/pipelines\/runs$/, async ({ body }) => pipelines.start(body))
route('POST', /^\/api\/pipelines\/runs\/([\w-]+)\/continue$/, async ({ params }) => pipelines.proceed(params[0]))
route('POST', /^\/api\/pipelines\/runs\/([\w-]+)\/rerun$/, async ({ params, body }) => pipelines.rerun(params[0], body))
route('POST', /^\/api\/pipelines\/runs\/([\w-]+)\/cancel$/, async ({ params }) => pipelines.cancel(params[0]))
route('DELETE', /^\/api\/pipelines\/runs\/([\w-]+)$/, async ({ params }) => pipelines.remove(params[0]))
// 运行前预估整条流水线的费用（只算有单价的阶段）
route('POST', /^\/api\/pipelines\/estimate$/, async ({ body }) => {
  const template = pipelines.templates().find((item) => item.id === body.templateId)
  if (!template) throw INVALID('找不到流水线模板')
  const shots = Math.max(1, Math.min(12, Number(body.shots) || template.shots))
  const settings = loadSettings()
  const stages = template.stages.map((stage) => {
    if (!['image', 'video'].includes(stage.type)) return { id: stage.id, name: stage.name, amount: null }
    const pick = body[stage.type] || {}
    let model = stage.model || pick.model
    if (!model) { try { model = getConnection(settings, stage.type, stage.connectionId || pick.connectionId || undefined).model } catch { model = '' } }
    const conf = (() => { try { return getConnection(settings, stage.type, stage.connectionId || pick.connectionId || undefined) } catch { return {} } })()
    const duration = Number(stage.parameters?.duration || pick.parameters?.duration || conf.duration || VIDEO_PRESETS[conf.preset]?.durations?.[0] || 5)
    const one = budget.estimate({ kind: stage.type, model, n: 1, duration })
    return { id: stage.id, name: stage.name, model, amount: one ? Math.round(one.amount * shots * 10000) / 10000 : null }
  })
  const priced = stages.filter((stage) => stage.amount != null)
  return { currency: budget.settings().currency, shots, stages, total: priced.length ? Math.round(priced.reduce((sum, stage) => sum + stage.amount, 0) * 10000) / 10000 : null,
    unpriced: stages.filter((stage) => stage.amount == null && stage.model !== undefined).map((stage) => stage.name) }
})

const monitor = createMonitor({
  read: () => readStateFile(MONITOR_FILE),
  save: (value) => writeJson(MONITOR_FILE, value),
  seal: vault.protect,
  open: vault.unprotect
})
registerWorkflowRoutes(route, { workbench, monitor })

// ---------- 环境依赖与服务商图标 ----------
const icons = createIconStore({ dir: join(DATA, 'icons') })
const environment = createEnvironment({
  execFile: execFileSync, ffmpeg: () => workbench.ffmpegInfo(), refreshFfmpeg: () => workbench.refreshFfmpeg(),
  comfyCheck: () => workbench.comfyCheck(), packaged: /ikun-core(\.exe)?$/i.test(process.execPath),
  plugins: () => plugins.status()
})
route('GET', /^\/api\/environment$/, async () => environment.checks())
route('POST', /^\/api\/environment\/install$/, async ({ body }) => environment.install(String(body.target || '')))
route('GET', /^\/api\/environment\/jobs\/([\w-]+)$/, async ({ params }) => {
  const job = environment.job(params[0])
  if (!job) throw Object.assign(new Error('没有这个安装任务'), { code: 404 })
  return job
})

// ---------- 应用设置 ----------
const BACKUPS = join(CONFIG.root, 'backups')
function folderSize(dir) {
  let bytes = 0
  let files = 0
  const stack = [dir]
  while (stack.length) {
    const current = stack.pop()
    let entries = []
    try { entries = readdirSync(current, { withFileTypes: true }) } catch { continue }
    for (const entry of entries) {
      const path = join(current, entry.name)
      if (entry.isDirectory()) stack.push(path)
      else if (entry.isFile()) { try { bytes += statSync(path).size; files++ } catch { /* 文件正被移动 */ } }
    }
  }
  return { bytes, files }
}
const appPayload = () => ({
  settings: appSettings, network: network.describe(),
  paths: { data: DATA, home: HOME, config: CONFIG.dir, envFile, envLocalFile, envExampleFile },
  ffmpeg: workbench.ffmpegInfo(), ffmpegPath: workbench.ffmpegPath(), version: APP_VERSION_TEXT
})
route('GET', /^\/api\/app-settings$/, async () => appPayload())
route('PUT', /^\/api\/app-settings$/, async ({ body }) => {
  const next = cleanAppSettings(body, appSettings)
  if (body.ffmpegPath !== undefined) workbench.saveSettings({ ffmpegPath: body.ffmpegPath })
  writeJson(APP_FILE, next)
  appSettings = next
  await network.apply(next.network)
  return appPayload()
})
route('POST', /^\/api\/app-settings\/network-test$/, async ({ body }) => {
  const extra = String(body.url || '').trim()
  let targets = NETWORK_TARGETS
  if (extra) {
    let url
    try { url = new URL(extra) } catch { throw INVALID('测试地址需要完整的 http(s) 网址') }
    if (!['http:', 'https:'].includes(url.protocol)) throw INVALID('测试地址需要完整的 http(s) 网址')
    targets = [{ id: 'custom', name: url.host, url: url.href }]
  }
  return { results: await testTargets(targets), network: network.describe() }
})
route('GET', /^\/api\/app-settings\/storage$/, async () => {
  const parts = { images: IMAGES, videos: VIDEOS, attachments: ATTACHMENTS, trash: TRASH, tmp: TEMP }
  const sizes = Object.fromEntries(Object.entries(parts).map(([key, dir]) => [key, folderSize(dir)]))
  const total = folderSize(DATA)
  const used = Object.values(sizes).reduce((sum, item) => sum + item.bytes, 0)
  let disk = null
  try { const fs = statfsSync(DATA); disk = { free: fs.bavail * fs.bsize, total: fs.blocks * fs.bsize } } catch { /* 旧版 Node */ }
  return { sizes, other: { bytes: Math.max(0, total.bytes - used) }, total, disk, path: DATA, cacheEntries: workbench.cacheSize() }
})
route('POST', /^\/api\/app-settings\/storage\/clean$/, async ({ body }) => {
  if (body.target === 'cache') return { cleared: workbench.clearCache() }
  if (!['trash', 'tmp'].includes(body.target)) throw INVALID('未知的清理项目')
  if (body.target === 'tmp' && workbench.busy()) throw INVALID('剪辑导出正在进行，请稍后再清理临时文件')
  const dir = body.target === 'trash' ? TRASH : TEMP
  const before = folderSize(dir)
  if (existsSync(dir)) for (const name of readdirSync(dir)) rmSync(join(dir, name), { recursive: true, force: true })
  return { cleared: before.files, bytes: before.bytes }
})
route('POST', /^\/api\/app-settings\/open-folder$/, async ({ body }) => {
  if (body.target === 'config' || body.target === 'agents') ensureConfigDir()
  const targets = { config: CONFIG.dir, agents: agentFiles.dir, pipelines: (pipelines.templates(), pipelines.dir), data: DATA, images: IMAGES, videos: VIDEOS, attachments: ATTACHMENTS, trash: TRASH, backups: BACKUPS, exports: appSettings.editor.exportDir,
    plugins: plugins.folder(), pluginExports: join(DATA, 'exports') }
  const dir = targets[body.target]
  if (!dir) throw INVALID(body.target === 'exports' ? '还没有设置导出文件夹' : '未知的文件夹')
  mkdirSync(dir, { recursive: true })
  if (process.platform !== 'win32') return { ok: false, path: dir }
  spawn('explorer.exe', [dir], { detached: true, stdio: 'ignore', windowsHide: false }).unref()
  return { ok: true, path: dir }
})
route('GET', /^\/api\/app-settings\/backup$/, async () => ({
  kind: 'ikun-studio-backup', version: APP_VERSION_TEXT, exportedAt: new Date().toISOString(),
  app: appSettings, workbench: workbench.exportData()
}))
route('POST', /^\/api\/app-settings\/restore$/, async ({ body }) => {
  const backup = body.backup
  if (backup?.kind !== 'ikun-studio-backup') throw INVALID('这不是 IKUN Studio 的备份文件')
  let restoredSettings = false
  if (backup.app && body.settings !== false) {
    const next = cleanAppSettings(backup.app, appSettings)
    writeJson(APP_FILE, next)
    appSettings = next
    await network.apply(next.network)
    restoredSettings = true
  }
  const imported = body.data === false ? { plans: 0, canvases: 0, apis: 0 } : workbench.importData(backup.workbench || {})
  return { settings: restoredSettings, ...imported }
})

/** 按文件头判断媒体类型，保存到对应目录并登记为素材。 */
function sniffMedia(bytes, mime, kind) {
  const head = bytes.subarray(0, 16)
  const ascii = head.toString('latin1')
  if (head[0] === 0x89 && ascii.slice(1, 4) === 'PNG') return ['.png', 'image/png']
  if (head[0] === 0xff && head[1] === 0xd8) return ['.jpg', 'image/jpeg']
  if (ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP') return ['.webp', 'image/webp']
  if (ascii.startsWith('GIF8')) return ['.gif', 'image/gif']
  if (ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WAVE') return ['.wav', 'audio/wav']
  if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return ['.webm', 'video/webm']
  if (ascii.slice(4, 8) === 'ftyp') {
    const brand = ascii.slice(8, 12)
    if (/^M4A/.test(brand)) return ['.m4a', 'audio/mp4']
    if (/^qt/.test(brand)) return ['.mov', 'video/quicktime']
    return ['.mp4', 'video/mp4']
  }
  if (ascii.startsWith('ID3') || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0 && kind === 'audio')) return ['.mp3', 'audio/mpeg']
  const known = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'video/mp4': '.mp4', 'video/webm': '.webm', 'audio/mpeg': '.mp3', 'audio/wav': '.wav', 'audio/mp4': '.m4a' }
  const clean = String(mime || '').split(';')[0].trim()
  if (known[clean]) return [known[clean], clean]
  throw INVALID('无法识别返回的媒体格式')
}
function saveMedia(bytes, mime, kind, name = '', projectId = '') {
  const [extension, type] = sniffMedia(bytes, mime, kind)
  const id = randomUUID()
  const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14)
  const title = String(name || kind).replace(/[\x00-\x1f\\/:*?"<>|]/g, '_').replace(/\.[a-z0-9]{2,4}$/i, '').slice(0, 80) + extension
  if (type.startsWith('audio/')) {
    writeFileSync(join(ATTACHMENTS, id + extension), bytes)
    return studio.registerFile({ path: id + extension, name: title, mime: type, size: bytes.length, projectId, source: 'api' })
  }
  const folder = type.startsWith('video/') ? 'videos' : 'images'
  const file = 'api-' + stamp + '-' + id.slice(0, 8) + extension
  writeFileSync(join(folder === 'videos' ? VIDEOS : IMAGES, file), bytes)
  return studio.registerFile({ url: '/media/' + folder + '/' + file, name: title, mime: type, size: bytes.length, projectId, source: 'api' })
}

/** 大文件直接以原始字节流导入素材库，不经过 Base64。 */
async function importUpload(req, res, url) {
  const name = String(url.searchParams.get('name') || '').replace(/[\x00-\x1f\\/:*?"<>|]/g, '_').slice(0, 180)
  const extension = extname(name).toLowerCase()
  const kind = VIDEO_TYPES[extension] ? 'video' : PICTURE_TYPES[extension] ? 'image' : AUDIO_TYPES[extension] ? 'audio' : ''
  if (!kind) {
    req.resume()
    return json(res, 415, { error: '暂不支持此文件类型：' + (extension || name) })
  }
  const declared = Number(req.headers['content-length'] || 0)
  if (declared > IMPORT_LIMIT) {
    req.resume()
    return json(res, 413, { error: '单个文件需小于 8 GB' })
  }
  const projectId = String(url.searchParams.get('projectId') || '')
  if (projectId) studio.projectId(projectId)
  const id = randomUUID()
  const temp = join(TEMP, id + '.part')
  mkdirSync(TEMP, { recursive: true })
  let size = 0
  try {
    await pipeline(req, async function * (source) {
      for await (const chunk of source) {
        size += chunk.length
        if (size > IMPORT_LIMIT) throw Object.assign(new Error('单个文件需小于 8 GB'), { code: 413 })
        yield chunk
      }
    }, createWriteStream(temp, { flags: 'wx' }))
    if (!size) throw INVALID('文件为空')
    const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14)
    let record
    if (kind === 'audio') {
      renameSync(temp, join(ATTACHMENTS, id + extension))
      record = studio.registerFile({ path: id + extension, name, mime: AUDIO_TYPES[extension], size, projectId, source: 'import' })
    } else {
      const file = 'import-' + stamp + '-' + id.slice(0, 8) + extension
      renameSync(temp, join(kind === 'video' ? VIDEOS : IMAGES, file))
      record = studio.registerFile({ url: '/media/' + (kind === 'video' ? 'videos' : 'images') + '/' + file, name,
        mime: kind === 'video' ? VIDEO_TYPES[extension] : PICTURE_TYPES[extension], size, projectId, source: 'import' })
    }
    return json(res, 200, record)
  } finally {
    if (existsSync(temp)) unlinkSync(temp)
  }
}

/** 开放 API：按本机绝对路径导入文件（复制进素材库，原文件不动）。 */
async function importLocal(path, projectId = '') {
  if (!path || !/^(?:[a-zA-Z]:[\\/]|\\\\|\/)/.test(path)) throw INVALID('请提供文件的绝对路径')
  const source = resolve(path)
  if (!existsSync(source) || !statSync(source).isFile()) throw Object.assign(new Error('文件不存在：' + source), { code: 404 })
  const size = statSync(source).size
  if (!size) throw INVALID('文件为空')
  if (size > IMPORT_LIMIT) throw Object.assign(new Error('单个文件需小于 8 GB'), { code: 413 })
  const name = basename(source).replace(/[\x00-\x1f]/g, '_').slice(0, 180)
  const extension = extname(name).toLowerCase()
  const kind = VIDEO_TYPES[extension] ? 'video' : PICTURE_TYPES[extension] ? 'image' : AUDIO_TYPES[extension] ? 'audio' : ''
  if (!kind) throw Object.assign(new Error('暂不支持此文件类型：' + (extension || name)), { code: 415 })
  if (projectId) studio.projectId(projectId)
  const id = randomUUID()
  const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14)
  if (kind === 'audio') {
    await pipeline(createReadStream(source), createWriteStream(join(ATTACHMENTS, id + extension), { flags: 'wx' }))
    return studio.registerFile({ path: id + extension, name, mime: AUDIO_TYPES[extension], size, projectId, source: 'api' })
  }
  const file = 'import-' + stamp + '-' + id.slice(0, 8) + extension
  await pipeline(createReadStream(source), createWriteStream(join(kind === 'video' ? VIDEOS : IMAGES, file), { flags: 'wx' }))
  return studio.registerFile({ url: '/media/' + (kind === 'video' ? 'videos' : 'images') + '/' + file, name,
    mime: kind === 'video' ? VIDEO_TYPES[extension] : PICTURE_TYPES[extension], size, projectId, source: 'api' })
}

// 插件：剪映、达芬奇、Blender 与用户自定义插件
const plugins = createPlugins({
  studio, workbench, assetFile, importLocal, dataDir: DATA, spawn, platform: process.platform, env: process.env,
  readConfig: () => readStateFile(join(DATA, 'plugins.json')), writeConfig: (value) => writeJson(join(DATA, 'plugins.json'), value)
})
route('GET', /^\/api\/plugins$/, async () => plugins.status())
route('PUT', /^\/api\/plugins$/, async ({ body }) => plugins.update(body))
route('POST', /^\/api\/plugins\/tools\/([a-z0-9_]{2,64})$/, async ({ params, body }) => plugins.call(params[0], body))
route('POST', /^\/api\/plugins\/example$/, async () => {
  const dir = join(plugins.folder(), 'hello')
  mkdirSync(dir, { recursive: true })
  for (const [name, text] of Object.entries(EXAMPLE_PLUGIN)) if (!existsSync(join(dir, name))) writeFileSync(join(dir, name), text, 'utf8')
  return plugins.status()
})

const OPENAPI_FILE = join(DATA, 'openapi.json')
const openApi = createOpenApi({
  studio, workbench, listModels, importLocal, assetFile, plugins, newId: randomUUID, sanitize: redactStudioError, version: APP_VERSION_TEXT,
  language: workbenchLanguage,
  readConfig: () => readStateFile(OPENAPI_FILE),
  writeConfig: (value) => writeJson(OPENAPI_FILE, value),
  bridgeCommand: () => typeof IS_SEA !== 'undefined' && IS_SEA
    ? { command: process.execPath, args: ['--mcp-stdio', '--home', HOME, '--port', String(PORT)] }
    : { command: process.execPath, args: [join(ROOT, 'server.mjs'), '--mcp-stdio', '--home', HOME, '--port', String(PORT)] }
})
route('GET', /^\/api\/open-api$/, async ({ origin }) => ({ ...openApi.publicConfig(), clients: openApi.clientConfigs(origin) }))
route('PUT', /^\/api\/open-api$/, async ({ body, origin }) => ({ ...openApi.update(body), clients: openApi.clientConfigs(origin) }))

route('PATCH', /^\/api\/studio\/assets\/([\w-]+)$/, async ({ params, body }) => studio.updateAsset(params[0], body))
route('DELETE', /^\/api\/studio\/assets\/([\w-]+)$/, async ({ params }) => {
  const record = studio.asset(params[0])
  if (studio.assetInUse(record.id)) throw Object.assign(new Error('该素材正被进行中的任务使用'), { code: 409 })
  const path = assetFile(record)
  if (path) {
    mkdirSync(TRASH, { recursive: true })
    renameSync(path, join(TRASH, Date.now() + '-' + basename(path)))
  }
  return studio.removeAsset(record.id)
})

function providerSummary(conf) {
  const key = connectionKey(conf)
  const preset = Boolean(conf.baseURL && (conf.model || conf.preset === 'custom'))
  const authenticated = credentialsReady(conf, key)
  return { model: conf.model, baseURL: conf.baseURL, name: conf.name, preset, configured: preset && authenticated, needKey: !authenticated }
}

route('GET', /^\/api\/health$/, async () => {
  const s = loadSettings()
  return {
    ok: true, app: 'ikun-studio', version: APP_VERSION_TEXT, now: now(), pid: process.pid, startedAt: STARTED_AT,
    providers: {
      text: providerSummary(getConnection(s, 'text')),
      image: providerSummary(getConnection(s, 'image')),
      video: providerSummary(getConnection(s, 'video'))
    },
    counts: { prompts: loadPrompts().length, skills: listSkills().length }
  }
})

route('GET', /^\/api\/settings$/, async () => {
  const s = loadSettings()
  const key = textKey(s)
  return {
    text: { ...s.text, apiKey: key ? '••••' + String(key).slice(-4) : '', hasKey: Boolean(key) },
    image: publicConnection(legacyConnection(s, 'image')),
    video: publicConnection(legacyConnection(s, 'video')),
    connections: Object.fromEntries(['text', 'image', 'video'].map((kind) => [kind, connectionsFor(s, kind).map(publicConnection)])),
    defaults: Object.fromEntries(['text', 'image', 'video'].map((kind) => [kind, getConnection(s, kind).id])),
    skillsDirs: s.skillsDirs,
    presets: PRESETS
  }
})

route('PUT', /^\/api\/settings$/, async ({ body }) => {
  const s = loadSettings()
  const next = { ...s }
  for (const kind of ['text', 'image', 'video']) {
    if (body[kind] && typeof body[kind] === 'object') {
      const { baseURL, model, apiKey } = body[kind]
      const sameOrigin = baseURL === undefined || (s[kind].baseURL && new URL(checkedBaseURL(baseURL)).origin === new URL(s[kind].baseURL).origin)
      const merged = { ...s[kind] }
      if (baseURL !== undefined) merged.baseURL = baseURL ? checkedBaseURL(baseURL) : ''
      if (model !== undefined) merged.model = String(model).trim()
      merged.apiKey = String(apiKey || '').trim() || (sameOrigin ? s[kind].apiKey : '')
      if (kind !== 'text' && !sameOrigin) {
        delete merged.preset
        delete merged.auth
        delete merged.accessKey
        delete merged.apiSecret
        delete merged.custom
      }
      next[kind] = merged
    }
  }
  if (Array.isArray(body.skillsDirs)) next.skillsDirs = body.skillsDirs.filter((entry) => typeof entry === 'string' && entry.trim())
  saveSettings(next)
  return { ok: true }
})

route('PUT', /^\/api\/connections$/, async ({ body }) => {
  const { kind, id } = body
  if (!['text', 'image', 'video'].includes(kind)) throw INVALID('模型连接类型无效')
  const s = loadSettings()
  const previous = id ? getConnection(s, kind, id) : undefined
  const conf = savedConnection(body, previous)
  storeConnection(s, kind, conf)
  if (body.setDefault) s.defaults[kind] = conf.id
  else if (!s.defaults[kind]) s.defaults[kind] = LEGACY[kind]
  saveSettings(s)
  return { ok: true, connection: publicConnection(conf) }
})

route('DELETE', /^\/api\/connections\/(text|image|video)\/([\w-]+)$/, async ({ params: [kind, id] }) => {
  const s = loadSettings()
  if (id === LEGACY[kind]) throw INVALID('原有连接可编辑，请先新增其他连接再切换默认')
  getConnection(s, kind, id)
  if (loadJobs().some((job) => job.connectionId === id && ['submitted', 'processing'].includes(job.status))) {
    throw INVALID('此连接仍有运行中的视频任务')
  }
  s.connections[kind] = s.connections[kind].filter((conf) => conf.id !== id)
  if (s.defaults[kind] === id) s.defaults[kind] = LEGACY[kind]
  saveSettings(s)
  return { ok: true }
})

route('POST', /^\/api\/connections\/text\/([\w-]+)\/models$/, async ({ params: [id], body }) => {
  const s = loadSettings()
  const conf = getConnection(s, 'text', id)
  if (!Array.isArray(body.ids) || !body.ids.length || body.ids.length > 300) throw INVALID('请选择至少一个模型')
  const eligible = new Set(conf.modelCatalog?.filter((entry) => entry.selectable !== false).map((entry) => entry.id))
  if (!body.ids.every((item) => eligible.has(item))) throw INVALID('请先发现可用于对话的模型，再从结果中加入')
  if (!conf.model) conf.model = body.ids[0]
  conf.extraModels = cleanExtraModels([...(conf.extraModels ?? []), ...body.ids], conf.model)
  storeConnection(s, 'text', conf)
  saveSettings(s)
  return { ok: true, connection: publicConnection(conf) }
})

async function discoverCatalog(conf, key, kind) {
  const opts = { headers: headers(conf, key), timeoutMs: 12000, bodyLimit: 4 * 1024 * 1024 }
  const path = modelDirectoryPath(conf.modelsPath)
  const base = new URL(conf.baseURL)
  const onQwen = ['qwen-text', 'deepseek-dashscope', 'qwen', 'wan-t2v', 'wan-i2v'].includes(conf.preset) &&
    (['dashscope.aliyuncs.com', 'dashscope-intl.aliyuncs.com'].includes(base.hostname) || base.hostname.endsWith('.maas.aliyuncs.com'))
  if (!path && onQwen) {
    const type = { text: 'TG', image: 'IG', video: 'VG' }[kind]
    const items = []
    try {
      for (let page = 1; page <= 3; page++) {
        const url = base.origin + '/api/v1/models?capabilities=' + type + '&page_no=' + page + '&page_size=100'
        const result = await request(url, opts)
        const list = result.output?.models
        if (!Array.isArray(list)) break
        items.push(...list)
        if (list.length < 100) return parseModelCatalog({ output: { models: items } }, { kind, preset: conf.preset })
      }
      if (items.length) return parseModelCatalog({ output: { models: items } }, { kind, preset: conf.preset })
    } catch (error) {
      if (![403, 404, 405, 501].includes(error.providerStatus)) throw error
    }
  }
  const supported = path || (conf.preset !== 'custom' && (kind === 'text' ||
    ['siliconflow', 'openai', 'openai-compatible', 'gemini', 'omni', 'seedream', 'seedance'].includes(conf.preset)))
  if (!supported) return null
  try {
    const data = await request(endpoint(conf.baseURL, path || '/models'), opts)
    return parseModelCatalog(data, { kind, preset: conf.preset === 'openai-compatible' && ['anthropic', 'gemini'].includes(conf.protocol) ? conf.protocol : conf.preset })
  } catch (error) {
    if ([404, 405, 501].includes(error.providerStatus)) return null
    throw error
  }
}

route('POST', /^\/api\/test$/, async ({ body }) => {
  const kind = body.kind === 'image' || body.kind === 'video' ? body.kind : 'text'
  const settings = loadSettings()
  const conf = getConnection(settings, kind, body.connectionId)
  const key = connectionKey(conf)
  checkedBaseURL(conf.baseURL)
  if (!credentialsReady(conf, key)) throw INVALID('还没填所需的模型服务凭据')
  const start = Date.now()
  const discovered = await discoverCatalog(conf, key, kind)
  if (discovered === null) return { ok: true, verified: false, ids: [], catalog: [],
    hint: '此服务未提供可识别的模型目录。可手动填写模型 ID，生成时由服务商验证权限。' }
  const catalog = key.length >= 8 ? discovered.filter((entry) => !entry.id.includes(key)).map((entry) => ({
    ...entry, name: entry.name.split(key).join('••••')
  })) : discovered
  const latest = loadSettings()
  const selected = getConnection(latest, kind, conf.id)
  if (['baseURL', 'preset', 'auth', 'modelsPath'].some((field) => selected[field] !== conf[field]) || connectionKey(selected) !== key) {
    throw Object.assign(new Error('探测期间连接已更新，请重新探测'), { code: 409 })
  }
  selected.modelCatalog = catalog
  storeConnection(latest, kind, selected)
  saveSettings(latest)
  const ids = catalog.filter((item) => item.selectable !== false).map((item) => item.id)
  const modelFound = ids.includes(conf.model)
  return { ok: true, verified: true, kind, ms: Date.now() - start, models: ids.length, modelFound,
    catalog, ids, hint: !modelFound && conf.model ? '模型列表未显示适用于当前用途的 ' + conf.model + '，请核对模型 ID 和账号权限。' : '' }
})

/** 一键接入：按官方预设建立连接，填 Key 后自动读取模型目录并选定推荐模型。 */
route('GET', /^\/api\/connections\/guide$/, async () => {
  const s = loadSettings()
  const status = {}
  for (const kind of ['text', 'image', 'video']) {
    status[kind] = {}
    for (const conf of connectionsFor(s, kind)) {
      if (conf.id === LEGACY[kind] && !providerSummary(conf).configured) continue
      const entry = status[kind][conf.preset] ||= { connections: 0, configured: false, models: 0, default: false }
      entry.connections++
      entry.configured ||= providerSummary(conf).configured
      entry.models += kind === 'text' ? 1 + (conf.extraModels?.length || 0) : 1
      entry.default ||= getConnection(s, kind).id === conf.id
      entry.id ||= conf.id
    }
  }
  const presets = Object.fromEntries(['text', 'image', 'video'].map((kind) => [kind, Object.fromEntries(Object.entries(PRESETS[kind])
    .filter(([id]) => providerGuide[kind][id]).map(([id, preset]) => [id, { name: preset.name, baseURL: preset.baseURL, model: preset.model, auth: preset.auth, hint: preset.hint || '' }]))]))
  // 自建网关：openai-compatible 连接逐个列出（不含密钥）
  const gateways = Object.fromEntries(['text', 'image'].map((kind) => [kind, connectionsFor(s, kind)
    .filter((conf) => conf.preset === 'openai-compatible' && conf.baseURL && (conf.id !== LEGACY[kind] || conf.gateway || conf.protocol) || kind === 'text' && isTemplateGateway(conf))
    .map((conf) => ({ id: conf.id, name: conf.name, baseURL: conf.baseURL, auth: conf.auth, upgrade: isTemplateGateway(conf),
      protocol: kind !== 'text' ? 'images' : isTemplateGateway(conf) ? 'auto' : conf.protocol || 'chat-completions', model: conf.model, hasKey: Boolean(connectionKey(conf)),
      ids: [conf.model, ...(conf.extraModels || [])].filter(Boolean).slice(0, 40), models: 1 + (conf.extraModels?.length || 0), default: getConnection(s, kind).id === conf.id }))]))
  return { guide: publicGuide(), presets, status, gateways }
})

async function quickConnect(body) {
  const kind = ['text', 'image', 'video'].includes(body.kind) ? body.kind : ''
  const preset = kind && PRESETS[kind][body.preset]
  const guide = kind && providerGuide[kind][body.preset]
  if (!preset || !guide) throw INVALID('请选择官方预设')
  const apiKey = String(body.apiKey || '').trim()
  if (guide.jwt ? !(body.accessKey && body.apiSecret) : !guide.noKey && !apiKey) throw INVALID(guide.jwt ? '请填写 Access Key 和 Secret Key' : '请填写 API Key')
  if (/[\s\x00-\x1f]/.test(apiKey)) throw INVALID('API Key 不能包含空格或换行')
  const s = loadSettings()
  const baseURL = body.baseURL ? checkedBaseURL(body.baseURL) : preset.baseURL
  const previous = connectionsFor(s, kind).find((conf) => conf.id !== LEGACY[kind] && conf.preset === body.preset && conf.baseURL === baseURL)
  const conf = savedConnection({
    kind, preset: body.preset, name: preset.name, baseURL, model: preset.model, auth: preset.auth,
    apiKey, accessKey: body.accessKey, apiSecret: body.apiSecret, extraModels: preset.extraModels || []
  }, previous)
  let catalog = null
  let warning = ''
  try {
    catalog = await discoverCatalog(conf, connectionKey(conf), kind)
  } catch (error) {
    if ([401, 403].includes(error.providerStatus)) throw INVALID('服务商拒绝了这个 Key（HTTP ' + error.providerStatus + '），请检查 Key 是否复制完整、是否属于这个平台和地区')
    warning = '已保存，但暂时无法读取模型目录：' + redactStudioError(error)
  }
  if (catalog) {
    const key = connectionKey(conf)
    conf.modelCatalog = key.length >= 8 ? catalog.filter((entry) => !entry.id.includes(key)) : catalog
    const ids = conf.modelCatalog.filter((entry) => entry.selectable !== false).map((entry) => entry.id)
    if (kind === 'text' && ids.length) {
      const preferred = [conf.model, ...(conf.extraModels || [])].filter((id) => ids.includes(id))
      conf.model = preferred[0] || pickRecommended(kind, body.preset, ids)
      const extras = (guide.recommend || []).map((rule) => ids.find((id) => rule.test(id))).filter(Boolean)
      conf.extraModels = cleanExtraModels([...preferred, ...extras, ...ids.slice(0, 6)], conf.model).slice(0, 12)
    } else if (kind !== 'text' && ids.length && !ids.includes(conf.model)) {
      warning = '模型目录里没有预设的 ' + conf.model + '，请确认账号已开通，或在高级设置中改成目录里的模型。'
    }
  }
  if (kind === 'text' && !conf.model) throw INVALID('没有读到可用的对话模型，请确认账号已开通模型')
  const latest = loadSettings()
  storeConnection(latest, kind, conf)
  const current = getConnection(latest, kind)
  if (body.setDefault !== false && (!providerSummary(current).configured || current.id === LEGACY[kind] || current.id === conf.id)) latest.defaults[kind] = conf.id
  saveSettings(latest)
  return { ok: true, connection: publicConnection(conf), verified: Boolean(catalog), models: kind === 'text' ? 1 + conf.extraModels.length : 1, warning,
    isDefault: latest.defaults[kind] === conf.id }
}
route('POST', /^\/api\/connections\/quick$/, async ({ body }) => quickConnect(body))

// ---------- 自建网关 / 中转：按 AI 开放接口协议接入 ----------
// 对话支持四种协议：OpenAI Chat Completions、OpenAI Responses、Anthropic Messages、Google Gemini；生图走 OpenAI Images。
// 自动找版本路径（/v1、/v1beta）、自动试鉴权方式、读不到目录也能手填模型，并用最小请求验证。
const GATEWAY_AUTH = { auto: null, bearer: 'bearer', 'x-api-key': 'api-key', 'api-key': 'api-key', none: 'none' }
const GATEWAY_PROTOCOLS = ['chat-completions', 'responses', 'anthropic', 'gemini']
const GATEWAY_PROTOCOL_NAMES = { 'chat-completions': 'OpenAI Chat Completions', responses: 'OpenAI Responses', anthropic: 'Anthropic Messages', gemini: 'Google Gemini', images: 'OpenAI Images' }
/** 运行时协议：网关连接按自己的 protocol 发请求，其他连接沿用预设。 */
function connectionProtocol(conf) {
  if (conf.preset === 'openai-compatible' && GATEWAY_PROTOCOLS.includes(conf.protocol)) return conf.protocol === 'chat-completions' ? 'openai-compatible' : conf.protocol
  return TEXT_PRESETS[conf.preset]?.protocol || conf.preset
}
/** 用户常把完整接口地址贴进来：去掉接口尾巴；没有版本号时补试 /v1（Gemini 补 /v1beta）。 */
function gatewayBases(value, protocol = 'chat-completions') {
  const base = checkedBaseURL(String(value || '').trim())
  const trimmed = base.replace(/\/(chat\/completions|completions|responses|messages|models(\/[^/]+(:[a-z]+)?)?|images\/generations|embeddings)\/?$/i, '')
  const list = [trimmed]
  if (!/\/v\d+[a-z0-9]*$/i.test(trimmed)) list.push(trimmed + (protocol === 'gemini' ? '/v1beta' : '/v1'))
  return [...new Set(list)]
}
function gatewayModels(value) {
  const raw = Array.isArray(value) ? value : String(value || '').split(/[\n,，]+/)
  return [...new Set(raw.map((id) => String(id).trim()).filter((id) => id && id.length <= 256 && !/[\x00-\x1f\x7f]/.test(id)))].slice(0, 300)
}
function gatewayReason(error) {
  if (error?.providerStatus) return 'HTTP ' + error.providerStatus + (error.message?.includes('：') ? '（' + redactStudioError(error).split('：').slice(1).join('：').slice(0, 160) + '）' : '')
  const cause = error?.cause?.code || error?.code || error?.name || ''
  if (cause === 'ECONNREFUSED') return '连接被拒绝（网关没启动或端口不对）'
  if (cause === 'ENOTFOUND' || cause === 'EAI_AGAIN') return '找不到这个主机名'
  if (['ETIMEDOUT', 'TimeoutError', 'UND_ERR_CONNECT_TIMEOUT', 'AbortError'].includes(cause)) return '连接超时（检查地址、防火墙和本机能否访问）'
  if (cause === 'EHOSTUNREACH' || cause === 'ENETUNREACH') return '网络不可达（不在同一局域网或被防火墙拦截）'
  return redactStudioError(error).slice(0, 200) || '网络错误'
}
/** 各协议的鉴权头：Anthropic 默认 x-api-key + anthropic-version，Gemini 默认 x-goog-api-key；选 Bearer 时统一用 Authorization。 */
function gatewayHeaders(protocol, auth, key) {
  const version = protocol === 'anthropic' ? { 'anthropic-version': '2026-10-21' } : {}
  if (auth === 'none' || !key) return version
  if (auth === 'bearer') return { ...version, authorization: 'Bearer ' + key }
  return { ...version, [protocol === 'gemini' ? 'x-goog-api-key' : 'x-api-key']: key }
}
const authName = (auth) => auth === 'api-key' ? 'x-api-key' : auth === 'bearer' ? 'Bearer' : auth
/** 每种协议用一个最小请求验证（只要 1 个或十几个 token）。 */
function gatewayPing(protocol, baseURL, model) {
  if (protocol === 'responses') return { url: endpoint(baseURL, '/responses'), body: { model, input: 'ping', max_output_tokens: 16, stream: false } }
  if (protocol === 'anthropic') return { url: endpoint(baseURL, '/messages'), body: { model, max_tokens: 1, messages: [{ role: 'user', content: 'ping' }] } }
  if (protocol === 'gemini') return { url: endpoint(baseURL, '/models/' + encodeURIComponent(model.replace(/^models\//, '')) + ':generateContent'), body: { contents: [{ role: 'user', parts: [{ text: 'ping' }] }], generationConfig: { maxOutputTokens: 1 } } }
  return { url: endpoint(baseURL, '/chat/completions'), body: { model, messages: [{ role: 'user', content: 'ping' }], max_tokens: 1, stream: false } }
}
async function connectGateway(body) {
  const kind = ['text', 'image'].includes(body.kind) ? body.kind : 'text'
  // 修改已接入的网关时，Key 留空表示沿用原来的
  const existing = body.connectionId ? connectionsFor(loadSettings(), kind).find((conf) => conf.id === body.connectionId && (conf.preset === 'openai-compatible' || isTemplateGateway(conf))) : null
  const apiKey = String(body.apiKey || '').trim() || (existing ? connectionKey(existing) : '')
  if (/[\s\x00-\x1f]/.test(apiKey)) throw INVALID('API Key 不能包含空格或换行')
  if (!Object.hasOwn(GATEWAY_AUTH, body.auth || 'auto')) throw INVALID('鉴权方式无效')
  const wanted = body.protocol || 'auto'
  if (kind === 'text' && wanted !== 'auto' && !GATEWAY_PROTOCOLS.includes(wanted)) throw INVALID('接入协议无效')
  const protocols = kind === 'image' ? ['chat-completions'] : wanted === 'auto' ? GATEWAY_PROTOCOLS : [wanted]
  const authsFor = (protocol) => {
    const fixed = GATEWAY_AUTH[body.auth || 'auto']
    if (fixed) return [fixed]
    if (!apiKey) return ['none']
    return ['anthropic', 'gemini'].includes(protocol) ? ['api-key', 'bearer'] : ['bearer', 'api-key']
  }
  const manual = gatewayModels(body.models)
  const tried = []
  let found = null
  let unauthorized = false
  let noDirectory = false
  let reachable = false
  // 1. 读模型目录。OpenAI 两种协议共用 /models，只试一次；Anthropic、Gemini 各有自己的目录格式
  const directoryProtocols = [...new Set(protocols.map((p) => p === 'responses' ? 'chat-completions' : p))]
  outer: for (const protocol of directoryProtocols) {
    for (const baseURL of gatewayBases(body.baseURL, protocol)) {
      for (const auth of authsFor(protocol)) {
        try {
          const data = await request(endpoint(baseURL, '/models'), { headers: gatewayHeaders(protocol, auth, apiKey), timeoutMs: 10000, bodyLimit: 4 * 1024 * 1024 })
          reachable = true
          const catalog = parseModelCatalog(data, { kind, preset: protocol === 'chat-completions' ? 'openai-compatible' : protocol })
          if (catalog?.length) {
            // 选了 Responses 时目录照样来自 /models，协议保持用户的选择
            found = { baseURL, auth, catalog, protocol: wanted === 'responses' ? 'responses' : protocol }
            break outer
          }
          noDirectory = true
          tried.push(baseURL + '/models：返回里没有模型列表')
        } catch (error) {
          if (error.providerStatus) reachable = true
          if ([401, 403].includes(error.providerStatus)) unauthorized = true
          if ([404, 405, 501].includes(error.providerStatus)) noDirectory = true
          tried.push('[' + GATEWAY_PROTOCOL_NAMES[protocol] + '] ' + baseURL + '/models（' + authName(auth) + '）：' + gatewayReason(error))
          if (!error.providerStatus) break // 连不上这个地址，换下一个地址
        }
      }
    }
  }
  // 2. 目录读到了但协议是自动：用第一个模型按顺序试协议，找出网关真正说的是哪种（对话才试，生图会计费不试）
  let verified = Boolean(found)
  let chosen = found
  const probeModel = manual[0] || found?.catalog?.find((entry) => entry.selectable !== false)?.id
  const needPing = kind === 'text' && probeModel && (!found || wanted === 'auto' && found.protocol === 'chat-completions' && manual.length)
  if (needPing) {
    let pinged = null
    outer2: for (const protocol of protocols) {
      for (const baseURL of found ? [found.baseURL] : gatewayBases(body.baseURL, protocol)) {
        for (const auth of found ? [found.auth, ...authsFor(protocol).filter((a) => a !== found.auth)] : authsFor(protocol)) {
          const ping = gatewayPing(protocol, baseURL, probeModel)
          try {
            await request(ping.url, { method: 'POST', headers: gatewayHeaders(protocol, auth, apiKey), timeoutMs: 30000, bodyLimit: 1024 * 1024, body: ping.body })
            reachable = true
            pinged = { baseURL, auth, protocol, verified: true }
            break outer2
          } catch (error) {
            if (error.providerStatus) reachable = true
            if ([401, 403].includes(error.providerStatus)) unauthorized = true
            tried.push('[' + GATEWAY_PROTOCOL_NAMES[protocol] + '] ' + ping.url.replace(/\?.*$/, '') + '（' + authName(auth) + '）：' + gatewayReason(error))
            // 400/422 说明网关收到了请求、鉴权通过，只是不接受最小请求的某个参数：也算可用
            if ([400, 422].includes(error.providerStatus)) { pinged = { baseURL, auth, protocol, verified: false }; break outer2 }
            if (!error.providerStatus) break
          }
        }
      }
    }
    if (pinged) {
      chosen = { baseURL: pinged.baseURL, auth: pinged.auth, protocol: pinged.protocol, catalog: found?.catalog || null }
      verified = pinged.verified
    } else if (found) verified = false
  }
  if (!chosen) {
    if (!reachable) throw INVALID('连不上网关。已尝试：\n' + tried.join('\n') + '\n请确认网关已启动、地址和端口正确，并且这台电脑能访问它。')
    if (unauthorized && !noDirectory && !manual.length) throw INVALID((apiKey ? '网关拒绝了这个 Key（已尝试 Bearer 和 x-api-key）。请检查 Key，或在「鉴权方式」里指定。' : '网关需要 API Key，请填写后再接入。') + '\n' + tried.join('\n'))
    if (!manual.length) throw INVALID('网关能连上，但没有提供模型目录（/models）。请在「模型 ID」里填写网关路由的模型名，多个用逗号或换行分隔。\n' + tried.join('\n'))
    if (kind === 'text') throw INVALID('按所选协议都没能和网关对上（' + protocols.map((p) => GATEWAY_PROTOCOL_NAMES[p]).join('、') + '）。请确认网关支持的协议，或核对模型名。\n' + tried.join('\n'))
    chosen = { baseURL: gatewayBases(body.baseURL)[0], auth: authsFor('chat-completions')[0], protocol: 'chat-completions', catalog: null }
  }
  // 3. 选模型：网关自己的路由名不按官方规则过滤；目录里没有标明用途时全部可选
  const catalog = chosen.catalog ? (apiKey.length >= 8 ? chosen.catalog.filter((entry) => !entry.id.includes(apiKey)) : chosen.catalog) : null
  const listed = catalog ? (catalog.some((entry) => entry.selectable !== false) ? catalog.filter((entry) => entry.selectable !== false) : catalog).map((entry) => entry.id) : []
  // 生图连接：目录里有像生图模型的名字时排在前面
  const imageLike = /image|dall-?e|flux|kolors|stable-?diffusion|sdxl|seedream|imagen|midjourney|t2i|qwen-image|cogview/i
  const ordered = kind === 'image' ? [...listed.filter((id) => imageLike.test(id)), ...listed.filter((id) => !imageLike.test(id))] : listed
  const ids = [...new Set([...manual, ...ordered])]
  if (!ids.length) throw INVALID('网关返回的模型目录是空的，请在「模型 ID」里手动填写')
  const s = loadSettings()
  const host = new URL(chosen.baseURL).host
  const protocol = kind === 'text' ? chosen.protocol : 'chat-completions'
  const previous = existing && connectionsFor(s, kind).find((conf) => conf.id === existing.id) ||
    connectionsFor(s, kind).find((conf) => conf.id !== LEGACY[kind] && conf.preset === 'openai-compatible' && conf.baseURL === chosen.baseURL && (conf.protocol || 'chat-completions') === protocol)
  const conf = savedConnection({
    kind, preset: 'openai-compatible', protocol, name: String(body.name || '').trim() || '自建网关 · ' + host + (protocol !== 'chat-completions' ? ' · ' + GATEWAY_PROTOCOL_NAMES[protocol] : ''), baseURL: chosen.baseURL, auth: chosen.auth,
    apiKey, model: ids[0], extraModels: kind === 'text' ? ids.slice(1) : undefined
  }, previous)
  if (catalog) conf.modelCatalog = catalog
  conf.gateway = true
  const latest = loadSettings()
  storeConnection(latest, kind, conf)
  if (body.setDefault !== false) latest.defaults[kind] = conf.id
  saveSettings(latest)
  const warning = verified ? '' : '已保存，但没能用最小请求验证（' + (tried.at(-1) || '未知原因') + '）。发送第一条消息时会看到网关返回的具体原因。'
  return { ok: true, connection: publicConnection(conf), verified, models: ids.length, auth: chosen.auth, protocol: kind === 'text' ? protocol : 'images', protocolName: GATEWAY_PROTOCOL_NAMES[kind === 'text' ? protocol : 'images'], baseURL: chosen.baseURL, warning, tried }
}
route('POST', /^\/api\/connections\/gateway$/, async ({ body }) => connectGateway(body))

// ---------- 环境变量里的模型凭据（按官方文档的变量名） ----------
const envKeys = createEnvKeys({ execFile: execFileSync, configDir: CONFIG.dir, loadedAtStartup: CONFIG.applied,
  dirs: [...new Set([HOME, ROOT])] })
route('GET', /^\/api\/connections\/env$/, async () => {
  const settings = loadSettings()
  const items = envKeys.scan().map((item) => ({ ...item, name: PRESETS[item.kind][item.preset]?.name || item.preset,
    connected: connectionsFor(settings, item.kind).some((conf) => conf.preset === item.preset && providerSummary(conf).configured) }))
  return { items, envFile, envLocalFile, examplePath: envExampleFile, exampleExists: existsSync(envExampleFile) }
})
route('POST', /^\/api\/connections\/env\/import$/, async ({ body }) => {
  const wanted = Array.isArray(body.items) ? body.items : envKeys.scan().map(({ kind, preset }) => ({ kind, preset }))
  const results = []
  for (const { kind, preset } of wanted.slice(0, 60)) {
    const credentials = envKeys.credentials(kind, preset)
    if (!credentials) { results.push({ kind, preset, ok: false, error: '没有找到对应的环境变量' }); continue }
    try {
      const out = await quickConnect({ kind, preset, ...credentials })
      results.push({ kind, preset, ok: true, name: out.connection.name, model: out.connection.model, warning: out.warning, verified: out.verified })
    } catch (error) { results.push({ kind, preset, ok: false, error: redactStudioError(error) }) }
  }
  return { results, imported: results.filter((r) => r.ok).length }
})
route('POST', /^\/api\/connections\/env\/example$/, async () => {
  return { path: envExampleFile, dir: ensureConfigDir(), envFile, envLocalFile }
})
// 配置目录状态：只返回文件和变量名，不返回值
route('GET', /^\/api\/config$/, async () => ({
  dir: CONFIG.dir, exists: existsSync(CONFIG.dir),
  paths: { envFile, envLocalFile, envExampleFile },
  files: CONFIG.files.map(({ file, names, error }) => ({ file, names, error })), applied: CONFIG.applied, agents: agentFiles.status(),
  runtime: Object.keys(RUNTIME_VARS), gateway: Object.keys(GATEWAY_VARS), gatewayConfigured: Boolean(process.env.IKUN_GATEWAY_URL || process.env.IKUN_GATEWAY_IMAGE_URL)
}))

route('GET', /^\/api\/skills$/, async () => {
  studio.assertEnabled('skills')
  return { skills: listSkills(), github: githubSkills, sources: githubSkillSources }
})
route('POST', /^\/api\/skills\/import$/, async ({ body }) => { studio.assertEnabled('skills'); return importSkill(body) })
route('GET', /^\/api\/skills\/github\/([a-z0-9-]+)$/, async ({ params }) => {
  studio.assertEnabled('skills')
  return fetchGithubSkill(githubRegistry.get(params[0]))
})
route('POST', /^\/api\/skills\/github\/([a-z0-9-]+)$/, async ({ params }) => {
  studio.assertEnabled('skills')
  const upstream = githubRegistry.get(params[0])
  if (upstream) {
    const existing = listSkills().find((entry) => entry.dir === upstream.id && entry.upstreamUrl === upstream.url)
    if (existing) return { skill: existing }
  }
  const article = await fetchGithubSkill(upstream)
  studio.assertEnabled('skills')
  return importSkill(article, upstream)
})
route('GET', /^\/api\/skills\/(.+)$/, async ({ params }) => {
  studio.assertEnabled('skills')
  const got = readSkill(decodeURIComponent(params[0]))
  if (!got) throw Object.assign(new Error('未找到该 skill'), { code: 404 })
  return got
})

route('GET', /^\/api\/prompts$/, async ({ query }) => ({
  prompts: listPrompts({ q: query.get('q') || '', tag: query.get('tag') || '', category: query.get('category') || '' })
}))
route('POST', /^\/api\/prompts$/, async ({ body }) => {
  const list = loadPrompts()
  const item = {
    id: randomUUID(),
    title: String(body.title || '').trim() || '未命名提示词',
    content: String(body.content || ''),
    tags: normTags(body.tags),
    category: String(body.category || '未分类').trim(),
    model_hint: String(body.model_hint || ''),
    favorite: Boolean(body.favorite),
    createdAt: now(),
    updatedAt: now()
  }
  list.unshift(item)
  savePrompts(list)
  return item
})
route('PUT', /^\/api\/prompts\/(.+)$/, async ({ params, body }) => {
  const list = loadPrompts()
  const i = list.findIndex((p) => p.id === params[0])
  if (i < 0) throw Object.assign(new Error('未找到该提示词'), { code: 404 })
  list[i] = {
    ...list[i],
    ...('title' in body ? { title: String(body.title) } : {}),
    ...('content' in body ? { content: String(body.content) } : {}),
    ...('tags' in body ? { tags: normTags(body.tags) } : {}),
    ...('category' in body ? { category: String(body.category) } : {}),
    ...('model_hint' in body ? { model_hint: String(body.model_hint) } : {}),
    ...('favorite' in body ? { favorite: Boolean(body.favorite) } : {}),
    updatedAt: now()
  }
  savePrompts(list)
  return list[i]
})
route('DELETE', /^\/api\/prompts\/(.+)$/, async ({ params }) => {
  const list = loadPrompts()
  const next = list.filter((p) => p.id !== params[0])
  if (next.length === list.length) throw Object.assign(new Error('未找到该提示词'), { code: 404 })
  savePrompts(next)
  return { ok: true }
})

route('POST', /^\/api\/chat$/, async ({ body }) => chat(body))
route('POST', /^\/api\/image$/, async ({ body }) => { studio.assertEnabled('image'); return generateImage(body) })
route('GET', /^\/api\/gallery$/, async () => ({
  images: readdirSync(IMAGES).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)).sort().reverse().slice(0, 200)
    .map((f) => ({ file: f, url: `/media/images/${f}`, mtime: statSync(join(IMAGES, f)).mtimeMs })),
  videos: readdirSync(VIDEOS).filter((f) => f.endsWith('.mp4')).sort().reverse().slice(0, 200)
    .map((f) => ({ file: f, url: `/media/videos/${f}`, mtime: statSync(join(VIDEOS, f)).mtimeMs }))
}))
route('POST', /^\/api\/video$/, async ({ body }) => { studio.assertEnabled('video'); return submitVideo(body) })
route('GET', /^\/api\/video\/status$/, async ({ query }) => videoStatus(query.get('jobId'), query.get('taskId')))
route('POST', /^\/api\/video\/save$/, async ({ body }) => {
  const job = loadJobs().find((entry) => entry.kind === 'video' && entry.videoUrl === body.url)
  if (!job) throw INVALID('请选择任务列表里的已知视频')
  const saved = await videoStatus(job.id)
  if (!saved.file) throw INVALID('视频还未保存')
  return { file: saved.file, url: saved.videoUrl }
})
route('GET', /^\/api\/jobs$/, async () => ({ jobs: loadJobs() }))

function serveStatic(req, res, pathname) {
  const target = pathname === '/' ? '/index.html' : pathname
  const filePath = resolve(join(PUBLIC, target))
  if (dirname(filePath) !== PUBLIC && filePath !== PUBLIC) return json(res, 403, { error: '禁止访问' })
  if (!existsSync(filePath) || !statSync(filePath).isFile()) return json(res, 404, { error: '文件不存在' })
  res.writeHead(200, { 'content-type': MIME[extname(filePath).toLowerCase()] || 'application/octet-stream' })
  createReadStream(filePath).pipe(res)
}

function serveMedia(req, res, pathname) {
  const match = /^\/media\/(images|videos)\/([a-zA-Z0-9_.-]+)$/.exec(pathname)
  if (!match) return json(res, 404, { error: '文件不存在' })
  const [, dir, file] = match
  const extension = extname(file).toLowerCase()
  if (dir === 'images' ? !Object.hasOwn(PICTURE_TYPES, extension) && extension !== '.gif' : !Object.hasOwn(VIDEO_TYPES, extension)) return json(res, 404, { error: '文件不存在' })
  const path = join(dir === 'images' ? IMAGES : VIDEOS, file)
  if (!existsSync(path) || !statSync(path).isFile()) return json(res, 404, { error: '文件不存在' })
  return serveBinary(req, res, path, MIME[extension])
}

function serveBinary(req, res, path, type) {
  const size = statSync(path).size
  const meta = { 'content-type': type, 'accept-ranges': 'bytes', 'x-content-type-options': 'nosniff' }
  if (req.headers.range && size) {
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range)
    const start = !range ? size : range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]))
    const end = range?.[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1
    if (start >= size || end < start) {
      res.writeHead(416, { 'content-range': 'bytes */' + size })
      return res.end()
    }
    res.writeHead(206, { ...meta, 'content-length': end - start + 1, 'content-range': 'bytes ' + start + '-' + end + '/' + size })
    return req.method === 'HEAD' ? res.end() : createReadStream(path, { start, end }).pipe(res)
  }
  res.writeHead(200, { ...meta, 'content-length': size })
  return req.method === 'HEAD' ? res.end() : createReadStream(path).pipe(res)
}

/** 开放 API 入口：POST /mcp（MCP JSON-RPC），GET /api/open/tools（函数清单），POST /api/open/tools/:name（直接调用）。 */
async function openRequest(req, res, pathname, url) {
  if (!openApi.enabled()) { req.resume(); return json(res, 403, { error: '开放 API 未开启：请在「设置 → 开放 API」中开启' }) }
  if (!openApi.authorized(req.headers.authorization)) {
    req.resume()
    res.setHeader('WWW-Authenticate', 'Bearer realm="IKUN Studio"')
    return json(res, 401, { error: '访问令牌无效：请使用「设置 → 开放 API」里的令牌' })
  }
  const controller = new AbortController()
  res.on('close', () => { if (!res.writableEnded) controller.abort() })
  if (pathname === '/mcp') {
    if (req.method !== 'POST') { req.resume(); res.setHeader('Allow', 'POST'); return json(res, 405, { error: 'MCP 端点只接受 POST' }) }
    const body = await readBody(req)
    const out = await openApi.handleMcp(body, url.origin, controller.signal)
    if (out.status === 202) { res.writeHead(202); return res.end() }
    return json(res, 200, out.body)
  }
  if (pathname === '/api/open/tools' && req.method === 'GET') return json(res, 200, { tools: openApi.functions() })
  const hit = /^\/api\/open\/tools\/([a-z_]{2,40})$/.exec(pathname)
  if (!hit || req.method !== 'POST') { req.resume(); return json(res, 404, { error: '未知的开放 API 地址' }) }
  const body = await readBody(req)
  return json(res, 200, await openApi.callTool(hit[1], body, url.origin, controller.signal))
}

const server = createServer(async (req, res) => {
  if (!req.url?.startsWith('/media/') && !req.url?.startsWith('/api/workbench/import')) {
    const finish = diag.request(req.method, String(req.url || '').split('?')[0])
    res.once('close', () => finish(res.statusCode))
  }
  try {
    const url = new URL(req.url, 'http://' + (req.headers.host || HOST))
    if (req.method === 'GET' && url.pathname === MCP_CALLBACK && url.origin === mcpCallbackOrigin() &&
        req.headers.host === url.host) return await acceptMcpOAuth(res, url.searchParams)
    const origin = req.headers.origin
    const local = [HOST, '127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
    if (!local || ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site']) || (origin && origin !== url.origin)) {
      return json(res, 403, { error: '工作台只接受本地页面请求' })
    }
    const pathname = decodeURI(url.pathname)
    if (pathname.startsWith('/media/')) return serveMedia(req, res, pathname)
    const attachment = /^\/api\/studio\/assets\/([\w-]+)\/content$/.exec(pathname)
    if (attachment && ['GET', 'HEAD'].includes(req.method)) {
      const record = studio.asset(attachment[1])
      const path = record.path ? join(ATTACHMENTS, basename(record.path)) : describeMedia(record)?.path
      if (!path || !existsSync(path)) return json(res, 404, { error: '素材文件不存在' })
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox")
      return serveBinary(req, res, path, record.mime || 'application/octet-stream')
    }
    const iconHit = /^\/api\/icons\/([a-z0-9.-]{3,80})$/.exec(pathname)
    if (iconHit && req.method === 'GET') {
      try {
        const found = await icons.icon(iconHit[1])
        res.writeHead(200, { 'Content-Type': found.mime, 'Content-Length': found.bytes.length, 'Cache-Control': 'private, max-age=604800',
          'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", 'X-Content-Type-Options': 'nosniff' })
        return res.end(found.bytes)
      } catch (error) { return json(res, error.code === 404 ? 404 : 502, { error: error.message }) }
    }
    if (pathname === '/mcp' || pathname.startsWith('/api/open/')) return await openRequest(req, res, pathname, url)
    if (!pathname.startsWith('/api/')) return serveStatic(req, res, pathname)
    if (pathname === '/api/workbench/import' && req.method === 'POST') return await importUpload(req, res, url)

    const hit = routes.find((r) => r.method === req.method && r.pattern.test(pathname))
    if (!hit) return json(res, 404, { error: `未知接口 ${req.method} ${pathname}` })
    const params = (hit.pattern.exec(pathname) || []).slice(1)
    const body = req.method === 'GET' || req.method === 'DELETE' ? {} : await readBody(req)
    const result = await hit.handler({ params, query: url.searchParams, body, origin: url.origin })
    json(res, 200, result)
  } catch (error) {
    const status = Number.isInteger(error.code) && error.code >= 400 && error.code <= 599 ? error.code
      : error instanceof URIError ? 400 : error.name === 'TimeoutError' ? 504 : error.name === 'AbortError' ? 499 : 500
    json(res, status, { error: redactStudioError(error), ...(error.details ? { details: error.details } : {}) })
  }
})

function budgetPrecheck(body) {
  const conf = getConnection(loadSettings(), body.mode, body.connectionId || undefined)
  const p = body.parameters || {}
  const text = String(body.text || '')
  const spoken = /(\d{1,3})\s*(?:秒|seconds?\b|s\b)/i.exec(text)
  const duration = Number(p.duration || (spoken && spoken[1]) || conf.duration || VIDEO_PRESETS[conf.preset]?.durations?.[0] || 5)
  budget.check({ kind: body.mode, model: String(body.model || conf.model || ''), n: p.n, duration, approved: body.budgetApproved === true })
}

/** 建好 config/ 目录：写 .env.example（每次按当前版本刷新），没有 .env 时放一份全部注释掉的 .env 供填写。 */
function ensureConfigDir() {
  mkdirSync(CONFIG.dir, { recursive: true })
  const example = configEnvExample(dotEnvExample())
  if (!existsSync(envExampleFile) || readFileSync(envExampleFile, 'utf8') !== example) {
    writeFileSync(envExampleFile, example, 'utf8')
  }
  for (const [file, contents] of [[envFile, example], [CONFIG.paths.ignoreFile, '.env\r\n.env.local\r\n']]) {
    if (existsSync(file)) continue
    try { writeFileSync(file, contents, { encoding: 'utf8', flag: 'wx' }) } catch (error) {
      if (error.code !== 'EEXIST') throw error
    }
  }
  return CONFIG.dir
}

/** config/.env 里配了 IKUN_GATEWAY_URL 时启动自动接入；同一地址接过就跳过（之后的修改在界面里做）。 */
async function connectEnvGateways() {
  const env = process.env
  const list = (value) => String(value || '').split(/[,，;\n]+/).map((x) => x.trim()).filter(Boolean)
  const jobs = [
    env.IKUN_GATEWAY_URL && { kind: 'text', baseURL: env.IKUN_GATEWAY_URL, apiKey: env.IKUN_GATEWAY_KEY || '', protocol: env.IKUN_GATEWAY_PROTOCOL || 'auto', models: list(env.IKUN_GATEWAY_MODELS) },
    env.IKUN_GATEWAY_IMAGE_URL && { kind: 'image', baseURL: env.IKUN_GATEWAY_IMAGE_URL, apiKey: env.IKUN_GATEWAY_IMAGE_KEY || env.IKUN_GATEWAY_KEY || '', protocol: 'auto', models: list(env.IKUN_GATEWAY_IMAGE_MODELS) }
  ].filter(Boolean)
  for (const job of jobs) {
    try {
      const s = loadSettings()
      const bases = gatewayBases(job.baseURL, job.protocol === 'gemini' ? 'gemini' : 'chat-completions')
      if (connectionsFor(s, job.kind).some((conf) => conf.preset === 'openai-compatible' && bases.includes(conf.baseURL))) continue
      const auth = ({ 'x-api-key': 'x-api-key', bearer: 'bearer', none: 'none' })[String(env.IKUN_GATEWAY_AUTH || '').toLowerCase()] || 'auto'
      const out = await connectGateway({ ...job, auth, name: env.IKUN_GATEWAY_NAME || '', setDefault: true })
      console.log('已按 config/.env 接入网关：' + out.connection.name + '（' + out.protocolName + '，' + out.models + ' 个模型）')
    } catch (error) {
      console.warn('config/.env 里的网关没能接入（' + redactStudioError(error).split('\n')[0] + '）')
    }
  }
}

/** 启动时把用默认模板接网关的旧连接改成按协议接入（自动识别协议和鉴权）。网关没开时保持原样，下次启动再试。 */
async function upgradeTemplateGateways() {
  const s = loadSettings()
  for (const conf of connectionsFor(s, 'text').filter(isTemplateGateway)) {
    try {
      const out = await connectGateway({ kind: 'text', baseURL: conf.baseURL, connectionId: conf.id, protocol: 'auto', auth: 'auto', name: '',
        models: [conf.model, ...(conf.extraModels || [])].filter(Boolean), setDefault: getConnection(s, 'text').id === conf.id })
      console.log('已把旧的自定义模板连接改为按 ' + out.protocolName + ' 协议接入：' + out.connection.name + '（' + out.models + ' 个模型）')
    } catch (error) {
      console.warn('旧的自定义模板连接暂时没能改成按协议接入（' + redactStudioError(error).split('\n')[0] + '），可以在「模型接入 → 自建网关 / 中转」里手动升级')
    }
  }
}

export function startServer(port = PORT, host = HOST) {
  return new Promise((done, fail) => {
    server.once('error', fail)
    server.listen(port, host, () => {
      const stopStudio = studio.start()
      const stopWorkbench = workbench.start()
      const stopPipelines = pipelines.begin()
      // 定期看看攒够了新的反馈和对话没有，够了就在后台复盘一次
      const evolveTimer = setInterval(() => { try { evolution.maybeReflect() } catch (error) { console.warn('IKUN Evolution: ' + error.message) } }, 60000)
      evolveTimer.unref()
      server.once('close', () => clearInterval(evolveTimer))
      server.once('close', () => stopPipelines())
      server.once('close', () => { stopStudio(); stopWorkbench() })
      const addr = server.address()
      const actual = addr && typeof addr === 'object' ? addr.port : port
      console.log(`IKUN Studio → http://${host}:${actual}`)
      console.log(`数据目录: ${DATA}`)
      if (CONFIG.files.length) console.log('配置文件: ' + CONFIG.files.map(({ file, names }) => file + '（' + names.length + ' 项）').join('，'))
      try { ensureConfigDir() } catch (error) { console.warn('配置目录没能创建：' + error.message) }
      try {
        const agents = agentFiles.load()
        agentFiles.watch()
        server.once('close', () => agentFiles.stop())
        if (agents.exported) console.log('已把 ' + agents.exported + ' 个 Agent 导出到 ' + agentFiles.dir)
      } catch (error) { console.warn('Agent 配置目录没能读取：' + error.message) }
      upgradeTemplateGateways().then(connectEnvGateways).catch(() => {})
      done(actual)
    })
  })
}

// `node server.mjs` 或 SEA 单文件运行时自启；Electron 内嵌（IKUN_EMBEDDED=1）由主进程调用 startServer
if (MCP_STDIO) {
  runStdioBridge({ readConfig: () => readStateFile(OPENAPI_FILE), port: PORT }).then(() => process.exit(0))
} else if (!process.env.IKUN_EMBEDDED) {
  diag.mirrorConsole()
  diag.catchCrashes()
  diag.watchStalls()
  diag.log.info('后台启动 ' + APP_VERSION_TEXT + ' · Node ' + process.version + ' · pid ' + process.pid + (process.env.IKUN_RESTART_WAIT ? ' · 代码更新后接替旧进程' : ''))
  /** 父进程是桌面窗口 ikun.exe 时返回它的进程号（只在 Windows 上判断；命令行、测试等其他情况不看护）。 */
  const desktopHostPid = () => {
    if (process.platform !== 'win32' || !process.ppid) return 0
    try {
      const line = execFileSync('tasklist', ['/FI', 'PID eq ' + process.ppid, '/FO', 'CSV', '/NH'], { encoding: 'utf8', timeout: 5000, windowsHide: true })
      return /^"(?:ikun|IKUN Studio)\.exe"/i.test(line.trim()) ? process.ppid : 0
    } catch { return 0 }
  }
  // 自动换新代码时，新进程要等旧进程让出端口
  const listen = async () => {
    const deadline = Date.now() + (process.env.IKUN_RESTART_WAIT ? 15000 : 0)
    for (;;) {
      try { return await startServer() } catch (error) {
        if (error.code !== 'EADDRINUSE' || Date.now() > deadline) throw error
        server.removeAllListeners('error')
        await new Promise((resolve) => setTimeout(resolve, 300))
      }
    }
  }
  listen().then(() => {
    // 桌面窗口退出后后端跟着退出；源码更新后自动切换到新代码
    const hostPid = Number(process.env.IKUN_HOST_PID) || desktopHostPid()
    diag.log.info('后台就绪，用时 ' + Math.round(process.uptime() * 1000) + ' 毫秒' + (hostPid ? '，跟随桌面窗口 ' + hostPid : ''))
    startLifecycle({ root: ROOT, sourceMode: isSourceRun() && !process.env.IKUN_NO_SELF_UPDATE, hostPid, loadedConfigVars: CONFIG.applied,
      log: { log: (message) => { console.log(message); diag.log.info(message) }, warn: (message) => console.warn(message) },
      busy: () => workbench.busy() || pipelines.list().runs.some((run) => run.status === 'running' && ['plan', 'voice'].includes(run.stages[run.stageIndex]?.type)),
      shutdown: () => new Promise((resolve) => { server.close(() => resolve()); server.closeAllConnections?.(); setTimeout(resolve, 1500) }) })
  }).catch((error) => {
    console.error('启动失败:', error.message)
    process.exit(1)
  })
}
