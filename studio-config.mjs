// 配置目录与环境配置文件：<项目根>/config/.env（个人配置，不进版本库）和 config/.env.local（本机覆盖）。
// 启动时最先读取，只补进程里还没有的变量：Windows 环境变量 / 命令行设置的值始终优先。
// 项目根 = 往上找到 server.mjs 的目录（源码运行就是脚本目录；dist\runtime\ikun-core.exe 往上两级）。
import { existsSync, readFileSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'

/** 运行相关变量（写进 config/.env 生效），值为说明。 */
export const RUNTIME_VARS = {
  IKUN_PORT: '直接运行 node server.mjs 时的本机端口，默认 5178。桌面启动器与 start.cmd 使用启动进程中的值或自己的默认值。',
  IKUN_HOME: '数据目录 data 的上一级。桌面启动器与 start.cmd 默认使用 dist，此处主要供直接运行 node server.mjs 时覆盖。',
  IKUN_WORKSPACE: '可选技能工作区，从其 skills 子目录读取显式配置的技能',
  IKUN_SKILLS_DIRS: '额外的 skills 目录，多个用英文分号 ; 分隔',
  IKUN_FFMPEG: 'ffmpeg.exe 的路径（不填会自动查找）',
  IKUN_NO_OPEN: '直接运行 node server.mjs 时填 1，后台就绪后不自动打开浏览器。'
}
/** Agent 配置目录（固定在 config/agents）。 */
export const AGENTS_SUBDIR = 'agents'
/** 自建网关变量：启动时自动接入（只在还没接过同一地址时）。 */
export const GATEWAY_VARS = {
  IKUN_GATEWAY_URL: '网关地址，例如 http://127.0.0.1:3000/v1',
  IKUN_GATEWAY_KEY: '网关的 API Key（网关不需要可留空）',
  IKUN_GATEWAY_PROTOCOL: 'auto | chat-completions | responses | anthropic | gemini，默认 auto（自动识别）',
  IKUN_GATEWAY_AUTH: 'auto | bearer | x-api-key | none，默认 auto',
  IKUN_GATEWAY_MODELS: '网关没有 /models 时手填模型名，多个用逗号分隔',
  IKUN_GATEWAY_NAME: '在工作台里显示的名字（可选）',
  IKUN_GATEWAY_IMAGE_URL: '生图网关地址（OpenAI Images 协议，可选）',
  IKUN_GATEWAY_IMAGE_KEY: '生图网关的 API Key（不填时沿用 IKUN_GATEWAY_KEY）',
  IKUN_GATEWAY_IMAGE_MODELS: '生图模型名，多个用逗号分隔（可选）'
}
/** 相对路径按项目根解析的变量。 */
const PATH_VARS = ['IKUN_HOME', 'IKUN_WORKSPACE', 'IKUN_FFMPEG']

/** 解析 .env：KEY=VALUE，支持 export 前缀、单双引号、行尾 # 注释（引号内的 # 保留）。 */
export function parseEnvFile(text) {
  const out = {}
  for (const raw of String(text || '').replace(/^﻿/, '').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line)
    if (!match) continue
    let value = match[2].trim()
    const quote = value[0]
    if ((quote === '"' || quote === "'") && value.lastIndexOf(quote) > 0) {
      value = value.slice(1, value.lastIndexOf(quote))
      if (quote === '"') value = value.replace(/\\n/g, '\n').replace(/\\"/g, '"')
    } else value = value.replace(/\s+#.*$/, '').trim()
    out[match[1]] = value
  }
  return out
}

/** 从 start 往上（最多 3 级）找含 server.mjs 的目录；找不到就用 start。 */
export function projectRoot(start) {
  let dir = resolve(start)
  for (let i = 0; i < 3; i++) {
    if (existsSync(join(dir, 'server.mjs'))) return dir
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  return resolve(start)
}

export function configPaths(dir) {
  return {
    envFile: join(dir, '.env'),
    envLocalFile: join(dir, '.env.local'),
    envExampleFile: join(dir, '.env.example'),
    ignoreFile: join(dir, '.gitignore'),
    agentsDir: join(dir, AGENTS_SUBDIR),
    pipelinesDir: join(dir, 'pipelines'),
    budgetFile: join(dir, 'budget.json'),
    audioFile: join(dir, 'audio.json'),
    evolutionFile: join(dir, 'evolution', '经验.md')
  }
}

/** 后面的文件覆盖前面的值，保留来源供配置界面显示。空白覆盖只影响本组文件。 */
export function readEnvLayers(paths, { read = readFileSync, exists = existsSync, caseInsensitive = process.platform === 'win32' } = {}) {
  const values = Object.create(null)
  const origins = Object.create(null)
  const files = []
  for (const file of paths) {
    if (!exists(file)) continue
    try {
      const layer = parseEnvFile(read(file, 'utf8'))
      for (const [key, value] of Object.entries(layer)) {
        const name = caseInsensitive ? key.toUpperCase() : key
        values[name] = value
        origins[name] = file
      }
      files.push({ file, names: Object.keys(layer) })
    } catch (error) {
      files.push({ file, names: [], error: error.code || '无法读取' })
    }
  }
  return { values, origins, files }
}

/**
 * 读取 config/.env.local、config/.env（前者优先），把进程里没有的变量补进 env。
 * 返回 { root, dir, files: [{ file, names }], applied: [变量名] }，只含变量名，不含值。
 */
export function loadConfigEnv({ start, env = process.env, read = readFileSync, exists = existsSync } = {}) {
  const root = projectRoot(start)
  // IKUN_CONFIG_DIR 可以把配置目录放到别处（只能用环境变量指定，写在 .env 里无效）
  const dir = env.IKUN_CONFIG_DIR ? resolve(root, env.IKUN_CONFIG_DIR) : join(root, 'config')
  const paths = configPaths(dir)
  const { values, files } = readEnvLayers([paths.envFile, paths.envLocalFile], { read, exists })
  const applied = []
  for (const [name, value] of Object.entries(values)) {
    if (name.toUpperCase() === 'IKUN_CONFIG_DIR' || (env[name] !== undefined && env[name] !== '')) continue
    if (value === '') continue
    env[name] = PATH_VARS.includes(name) && !isAbsolute(value) ? resolve(root, value) : value
    applied.push(name)
  }
  return { root, dir, paths, files, applied }
}

/** config/.env.example 的内容（不含任何真实值）。modelKeys 来自 studio-env-keys 的示例。 */
export function configEnvExample(modelKeys = '') {
  const line = (name, note) => ['# ' + note, '# ' + name + '=']
  return [
    '# IKUN Studio 环境配置',
    '# 此文件是自动生成的参考。把需要的变量复制到同目录 .env 或 .env.local，再去掉注释并填写。',
    '# 优先级从高到低为启动进程环境变量、.env.local、.env。启动选项有变更时需重启工作台。',
    '# 模型凭据可在「模型接入」里刷新并导入。连接保存后凭据存入工作台的数据目录。',
    '',
    '# ---- 运行 ----',
    ...Object.entries(RUNTIME_VARS).flatMap(([name, note]) => line(name, note)),
    '',
    '# ---- 自建网关 / 中转（启动时自动接入） ----',
    ...Object.entries(GATEWAY_VARS).flatMap(([name, note]) => line(name, note)),
    '',
    '# ---- 各服务商的模型 Key（在「模型接入」页点「从环境变量导入」） ----',
    ...String(modelKeys).split(/\r?\n/).filter((text) => /^# [A-Z0-9_]+=|^# ----/.test(text)),
    ''
  ].join('\r\n')
}
