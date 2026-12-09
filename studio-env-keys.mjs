// 模型凭据的环境变量：按各服务商官方文档 / SDK 约定的变量名读取，检测到后可一键导入为模型连接（密钥存进 Windows 凭据保护，不再依赖环境变量）。
// 原始进程变量优先，再读取 config 的当前值、Windows 注册表和旧版目录。
import { join } from 'node:path'
import { configPaths, parseEnvFile, readEnvLayers } from './studio-config.mjs'

/**
 * 每个预设可接受的变量名，按优先级排列。official 表示官方文档或官方 SDK 使用的名字；其余是社区通用写法。
 * jwt 预设需要 accessKey + secretKey 两个变量。
 */
export const ENV_KEYS = {
  text: {
    openai: { key: ['OPENAI_API_KEY'], baseURL: ['OPENAI_BASE_URL'], official: true },
    anthropic: { key: ['ANTHROPIC_API_KEY'], baseURL: ['ANTHROPIC_BASE_URL'], official: true },
    gemini: { key: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'], official: true },
    deepseek: { key: ['DEEPSEEK_API_KEY'], official: true },
    'deepseek-ark': { key: ['ARK_API_KEY'], official: true },
    'deepseek-dashscope': { key: ['DASHSCOPE_API_KEY'], official: true },
    'qwen-text': { key: ['DASHSCOPE_API_KEY'], official: true },
    doubao: { key: ['ARK_API_KEY'], official: true },
    moonshot: { key: ['MOONSHOT_API_KEY', 'KIMI_API_KEY'], official: true },
    zhipu: { key: ['ZAI_API_KEY', 'ZHIPUAI_API_KEY'], official: true },
    minimax: { key: ['MINIMAX_API_KEY'] },
    qianfan: { key: ['QIANFAN_API_KEY'] },
    hunyuan: { key: ['TOKENHUB_API_KEY', 'HUNYUAN_API_KEY'] },
    spark: { key: ['SPARK_API_PASSWORD', 'XFYUN_API_PASSWORD'] },
    stepfun: { key: ['STEPFUN_API_KEY'] },
    baichuan: { key: ['BAICHUAN_API_KEY'] },
    modelscope: { key: ['MODELSCOPE_API_KEY', 'MODELSCOPE_SDK_TOKEN'] },
    mimo: { key: ['MIMO_API_KEY', 'XIAOMI_MIMO_API_KEY'] },
    'siliconflow-text': { key: ['SILICONFLOW_API_KEY'] },
    ollama: { baseURL: ['OLLAMA_HOST'], noKey: true, official: true }
  },
  image: {
    openai: { key: ['OPENAI_API_KEY'], baseURL: ['OPENAI_BASE_URL'], official: true },
    gemini: { key: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'], official: true },
    seedream: { key: ['ARK_API_KEY'], official: true },
    qwen: { key: ['DASHSCOPE_API_KEY'], official: true },
    siliconflow: { key: ['SILICONFLOW_API_KEY', 'IKUN_IMAGE_API_KEY'] }
  },
  video: {
    'kling-v4': { key: ['KLING_API_KEY'] },
    'kling-cn': { accessKey: ['KLING_ACCESS_KEY'], secretKey: ['KLING_SECRET_KEY'], jwt: true },
    omni: { key: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'], official: true },
    seedance: { key: ['ARK_API_KEY'], official: true },
    'wan-t2v': { key: ['DASHSCOPE_API_KEY'], official: true },
    'wan-i2v': { key: ['DASHSCOPE_API_KEY'], official: true }
  }
}

/** 所有出现过的变量名（用于 .env 示例和注册表读取）。 */
export const ENV_NAMES = [...new Set(Object.values(ENV_KEYS).flatMap((kind) => Object.values(kind).flatMap((spec) =>
  [...(spec.key || []), ...(spec.baseURL || []), ...(spec.accessKey || []), ...(spec.secretKey || [])])))]

export const parseDotEnv = parseEnvFile

/** 解析 reg query 输出：名称 REG_SZ 值。 */
export function parseRegQuery(text) {
  const out = {}
  for (const line of String(text || '').split(/\r?\n/)) {
    const match = /^\s+([A-Za-z_][A-Za-z0-9_]*)\s+REG_(?:EXPAND_)?SZ\s+(.*)$/.exec(line)
    if (match) out[match[1]] = match[2].trim()
  }
  return out
}

const mask = (value) => value.length <= 8 ? '••••' : value.slice(0, 3) + '••••' + value.slice(-4)
const validKey = (value) => typeof value === 'string' && value.length >= 8 && value.length <= 4000 && !/[\s\x00-\x1f]/.test(value)

export function createEnvKeys({ env = process.env, platform = process.platform, execFile, dirs = [], configDir, loadedAtStartup = [] } = {}) {
  const startup = new Set(loadedAtStartup)
  function sources() {
    const found = new Map()
    const add = (values, origin, skip) => {
      for (const name of ENV_NAMES) {
        const value = String(values[name] ?? '').trim()
        if (value && !found.has(name) && !skip?.has(name)) {
          found.set(name, { value, origin: typeof origin === 'string' ? origin : origin[name] })
        }
      }
    }
    add(env, 'process', startup)
    if (configDir) {
      const { envFile, envLocalFile } = configPaths(configDir)
      const { values, origins } = readEnvLayers([envFile, envLocalFile])
      add(values, origins)
    }
    if (platform === 'win32' && execFile) {
      for (const [hive, origin] of [['HKCU\\Environment', 'user'], ['HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment', 'system']]) {
        try { add(parseRegQuery(execFile('reg', ['query', hive], { encoding: 'utf8', windowsHide: true, timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] })), origin) } catch { /* 没有权限或不存在 */ }
      }
    }
    for (const dir of dirs) {
      if (dir === configDir) continue
      const file = join(dir, '.env')
      add(readEnvLayers([file]).values, file)
    }
    return found
  }
  const pick = (found, names = []) => {
    for (const name of names) {
      const hit = found.get(name)
      if (hit) return { name, ...hit }
    }
    return null
  }

  /** 检测结果：只返回变量名、来源和打码后的值，不返回密钥。 */
  function scan() {
    const found = sources()
    const items = []
    for (const [kind, presets] of Object.entries(ENV_KEYS)) {
      for (const [preset, spec] of Object.entries(presets)) {
        if (spec.noKey) {
          const base = pick(found, spec.baseURL)
          if (base) items.push({ kind, preset, variables: [base.name], origin: base.origin, preview: base.value, noKey: true, official: Boolean(spec.official) })
          continue
        }
        if (spec.jwt) {
          const access = pick(found, spec.accessKey)
          const secret = pick(found, spec.secretKey)
          if (access && secret && validKey(access.value) && validKey(secret.value)) {
            items.push({ kind, preset, variables: [access.name, secret.name], origin: access.origin, preview: mask(access.value), jwt: true, official: Boolean(spec.official) })
          }
          continue
        }
        const key = pick(found, spec.key)
        if (!key || !validKey(key.value)) continue
        const base = pick(found, spec.baseURL)
        items.push({ kind, preset, variables: [key.name, ...(base ? [base.name] : [])], origin: key.origin, preview: mask(key.value), official: Boolean(spec.official) })
      }
    }
    return items
  }
  /** 导入时取真实的值（只在服务端内部使用）。 */
  function credentials(kind, preset) {
    const spec = ENV_KEYS[kind]?.[preset]
    if (!spec) return null
    const found = sources()
    let baseURL = pick(found, spec.baseURL)?.value || ''
    if (preset === 'ollama' && baseURL) {
      // OLLAMA_HOST 可能只是 host:port（例如 0.0.0.0:11434），换成本机可访问的 OpenAI 兼容地址
      const host = /^https?:\/\//i.test(baseURL) ? baseURL : 'http://' + baseURL
      baseURL = host.replace('0.0.0.0', '127.0.0.1').replace(/\/+$/, '').replace(/\/v1$/, '') + '/v1'
    }
    if (spec.noKey) return { baseURL }
    if (spec.jwt) return { accessKey: pick(found, spec.accessKey)?.value || '', apiSecret: pick(found, spec.secretKey)?.value || '' }
    return { apiKey: pick(found, spec.key)?.value || '', baseURL }
  }
  return { scan, credentials }
}

/** 生成 .env 示例文件内容（不含任何真实值）。 */
export function dotEnvExample() {
  const lines = ['# 将需要的变量填写在配置目录的 .env 或 .env.local，再到「模型接入」导入。', '']
  const groups = [
    ['国际', ['OPENAI_API_KEY', 'OPENAI_BASE_URL', 'ANTHROPIC_API_KEY', 'ANTHROPIC_BASE_URL', 'GEMINI_API_KEY']],
    ['国内对话模型', ['DEEPSEEK_API_KEY', 'DASHSCOPE_API_KEY', 'ARK_API_KEY', 'MOONSHOT_API_KEY', 'ZAI_API_KEY', 'MINIMAX_API_KEY', 'QIANFAN_API_KEY', 'TOKENHUB_API_KEY',
      'SPARK_API_PASSWORD', 'STEPFUN_API_KEY', 'BAICHUAN_API_KEY', 'MODELSCOPE_API_KEY', 'MIMO_API_KEY', 'SILICONFLOW_API_KEY']],
    ['视频', ['KLING_API_KEY', 'KLING_ACCESS_KEY', 'KLING_SECRET_KEY']],
    ['本地', ['OLLAMA_HOST']]
  ]
  const listed = new Set(groups.flatMap(([, names]) => names))
  groups.push(['备用变量名与地址', ENV_NAMES.filter((name) => !listed.has(name))])
  for (const [title, names] of groups) {
    lines.push('# ---- ' + title + ' ----')
    for (const name of names) lines.push('# ' + name + '=')
    lines.push('')
  }
  return lines.join('\r\n')
}
