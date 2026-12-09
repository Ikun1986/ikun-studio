// Agent 配置文件：config/agents/*.md，一个文件一个 Agent。文件是唯一来源：
// 启动时读取；界面里新建、修改、删除会写回文件；手动改文件后自动重新加载（监听目录）。
// 第一次建目录时，把工作台里已有的 Agent 导出成文件。
// 格式：开头 --- 之间是设置（id、name、connection、tools、skills），后面整段是系统提示词。
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, watch, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const AGENT_TOOLS = ['image.generate', 'video.generate', 'mcp']
const README = ['# Agent 配置',
  '',
  '一个 .md 文件就是一个 Agent。改完保存，工作台会自动重新加载（不用重启）；在工作台里新建或修改 Agent 也会写回这里。',
  '删掉文件就是删掉这个 Agent。文件名以 _ 开头的不会加载，可以用来放草稿。',
  '',
  '```',
  '---',
  'id:                     # 留空，工作台会自动补上',
  'name: 短视频编剧',
  'connection:             # 留空 = 默认对话模型；也可以填「模型接入」里连接的 id',
  'tools: image.generate, video.generate, mcp   # 允许它调用的工具，可以只写一部分或留空',
  'skills:                 # skill 目录名，逗号分隔，最多 4 个',
  '---',
  '',
  '你是一名短视频编剧。根据用户的主题写 30 秒的分镜脚本……（这里整段都是系统提示词）',
  '```',
  '',
  '工具调用（生成图片、视频、MCP）每次执行前都会先等你在界面里确认。',
  ''].join('\r\n')
const SKIP = (name) => !name.toLowerCase().endsWith('.md') || name.startsWith('_') || name.startsWith('.') || name.toLowerCase() === 'readme.md'

/** 解析一个 Agent 文件。返回 { id, name, connectionId, tools, skills, system }；没有 --- 开头时整个文件当提示词、文件名当名字。 */
export function parseAgentFile(text, fallbackName = '') {
  const source = String(text || '').replace(/^﻿/, '').replace(/\r\n/g, '\n')
  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(source)
  const meta = {}
  if (match) {
    for (const line of match[1].split('\n')) {
      const at = line.indexOf(':')
      if (at <= 0 || line.trim().startsWith('#')) continue
      meta[line.slice(0, at).trim().toLowerCase()] = line.slice(at + 1).replace(/\s+#.*$/, '').trim()
    }
  }
  const list = (value) => String(value || '').replace(/^\[|\]$/g, '').split(/[,，]/).map((item) => item.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean)
  const unquote = (value) => String(value || '').replace(/^(['"])(.*)\1$/, '$2')
  return {
    id: unquote(meta.id),
    name: unquote(meta.name) || fallbackName,
    connectionId: unquote(meta.connection || meta.connectionid || meta.model),
    tools: list(meta.tools).filter((tool) => AGENT_TOOLS.includes(tool)),
    skills: list(meta.skills).slice(0, 4),
    system: (match ? match[2] : source).trim()
  }
}

/** 生成 Agent 文件内容。 */
export function serializeAgent(agent, { connectionName = '' } = {}) {
  const one = (value) => String(value || '').replace(/[\r\n]+/g, ' ').trim()
  return [
    '---',
    'id: ' + one(agent.id) + '   # 自动生成，不要改',
    'name: ' + one(agent.name),
    'connection: ' + one(agent.connectionId) + (connectionName ? '   # ' + one(connectionName) : '   # 留空 = 用默认对话模型'),
    'tools: ' + (agent.tools || []).join(', ') + '   # 可选：image.generate, video.generate, mcp',
    'skills: ' + (agent.skills || []).join(', ') + '   # skill 目录名，最多 4 个',
    '---',
    '',
    String(agent.system || '').trim(),
    ''
  ].join('\r\n')
}

const fileName = (name) => (String(name || '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 60) || 'agent')

/**
 * 把 studio 的 Agent 列表和目录同步起来。studio 需要 listAgents / replaceAgents。
 * connectionName(id) 用来在文件里注释连接名（可选）。
 */
export function createAgentFiles({ dir, studio, connectionName = () => '', log = console }) {
  const files = new Map() // id → 文件名
  let errors = []
  let watcher = null
  let timer = null
  let writing = 0

  function write(agent) {
    mkdirSync(dir, { recursive: true })
    let name = files.get(agent.id)
    if (!name) {
      const base = fileName(agent.name)
      name = base + '.md'
      for (let i = 2; existsSync(join(dir, name)); i++) name = base + '-' + i + '.md'
    }
    const text = serializeAgent(agent, { connectionName: agent.connectionId ? connectionName(agent.connectionId) : '' })
    const path = join(dir, name)
    if (existsSync(path) && readFileSync(path, 'utf8') === text) { files.set(agent.id, name); return name }
    writing = Date.now()
    writeFileSync(path + '.tmp', text, 'utf8')
    renameSync(path + '.tmp', path)
    files.set(agent.id, name)
    return name
  }

  /** 读目录 → 替换 studio 的 Agent 列表。没有 id 的文件补上 id 写回。 */
  function load() {
    if (!existsSync(dir)) {
      // 第一次：建目录，把已有 Agent 导出成文件
      mkdirSync(dir, { recursive: true })
      writeFileSync(join(dir, 'README.md'), README, 'utf8')
      for (const agent of studio.listAgents()) write(agent)
      return { exported: files.size }
    }
    if (!existsSync(join(dir, 'README.md'))) writeFileSync(join(dir, 'README.md'), README, 'utf8')
    const rows = []
    const nextErrors = []
    files.clear()
    for (const name of readdirSync(dir).filter((entry) => !SKIP(entry)).sort()) {
      try {
        const row = parseAgentFile(readFileSync(join(dir, name), 'utf8'), name.replace(/\.md$/i, ''))
        if (!row.name) throw new Error('缺少 name')
        if (row.id && files.has(row.id)) row.id = '' // 复制出来的文件 id 重复时当作新 Agent
        rows.push({ ...row, file: name })
        if (row.id) files.set(row.id, name)
      } catch (error) { nextErrors.push({ file: name, error: error.message }) }
    }
    const saved = studio.replaceAgents(rows.map(({ file, ...row }) => row))
    // 新文件（没写 id 的）拿到 id 后写回
    rows.forEach((row, index) => {
      if (row.id) return
      const agent = saved[index]
      if (agent) { files.set(agent.id, row.file); write(agent) }
    })
    errors = nextErrors
    for (const item of errors) log.warn('Agent 配置文件没能读取：' + item.file + '（' + item.error + '）')
    return { loaded: saved.length, errors }
  }

  function remove(id) {
    const name = files.get(id)
    files.delete(id)
    if (name && existsSync(join(dir, name))) { writing = Date.now(); unlinkSync(join(dir, name)) }
  }

  function watchDir() {
    if (watcher || !existsSync(dir)) return
    try {
      watcher = watch(dir, () => {
        clearTimeout(timer)
        timer = setTimeout(() => {
          if (Date.now() - writing < 800) return // 自己刚写的，不用重读
          try { load() } catch (error) { log.warn('Agent 配置重新加载失败：' + error.message) }
        }, 400)
      })
      watcher.on('error', () => { watcher?.close(); watcher = null })
    } catch { watcher = null }
  }

  function stop() { clearTimeout(timer); watcher?.close(); watcher = null }

  return { dir, load, write, remove, watch: watchDir, stop, status: () => ({ dir, files: files.size, errors }) }
}
