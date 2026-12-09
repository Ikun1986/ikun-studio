// config/agents：Agent 配置文件的解析、写回、手动修改后自动重新加载、首次导出已有 Agent
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, mkdir, readdir, readFile, rm, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { parseAgentFile, serializeAgent } from '../studio-agent-files.mjs'

const entry = fileURLToPath(new URL('../server.mjs', import.meta.url))

test('parseAgentFile / serializeAgent 往返', () => {
  const agent = { id: 'a1', name: '短视频编剧', connectionId: 'c1', tools: ['image.generate', 'mcp'], skills: ['s1'], system: '第一行\n--- 中间的分隔线不影响 ---\n最后' }
  const text = serializeAgent(agent, { connectionName: '自建网关' })
  assert.match(text, /# 自建网关/)
  assert.deepEqual(parseAgentFile(text), agent)
  const loose = parseAgentFile('---\nname: "X"\ntools: [mcp, bogus]\n---\n提示词', 'file')
  assert.deepEqual([loose.name, loose.tools, loose.system], ['X', ['mcp'], '提示词'])
  assert.equal(parseAgentFile('只有提示词', '文件名').name, '文件名')
})

async function boot(t, home) {
  const child = spawn(process.execPath, [...process.execArgv, entry], {
    windowsHide: true,
    env: { ...process.env, IKUN_HOME: home, IKUN_CONFIG_DIR: join(home, 'config'), IKUN_WORKSPACE: home, IKUN_SKILLS_DIRS: '', IKUN_PORT: '0', IKUN_NO_OPEN: '1', IKUN_EMBEDDED: '', IKUN_API_KEY: '' }
  })
  const closed = once(child, 'close')
  t.after(async () => { if (child.exitCode === null) child.kill(); await closed })
  let output = ''
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('启动超时：' + output)), 8000)
    child.stderr.setEncoding('utf8').on('data', (chunk) => { output += chunk })
    child.stdout.setEncoding('utf8').on('data', (chunk) => {
      output += chunk
      const match = /http:\/\/127\.0\.0\.1:\d+/.exec(output)
      if (match) { clearTimeout(timer); resolve(match[0]) }
    })
  })
}
const until = async (check) => {
  for (let i = 0; i < 50; i++) { const value = await check(); if (value) return value; await new Promise((resolve) => setTimeout(resolve, 100)) }
  return check()
}

test('config/agents：首次导出、界面保存写回、手改文件自动加载、删文件即删除', { timeout: 30000 }, async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'ikun-agents-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  await mkdir(join(home, 'data'))
  // 已有一个界面里建的 Agent
  await writeFile(join(home, 'data', 'studio-state.json'), JSON.stringify({ schema: 1, agents: [{ id: 'old-1', name: '旧 Agent', system: '旧提示词', connectionId: '', tools: [], skills: [] }] }))
  const base = await boot(t, home)
  const api = async (path, method = 'GET', body) => {
    const response = await fetch(base + path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error || response.status)
    return data
  }
  const dir = join(home, 'config', 'agents')
  const names = async () => (await readdir(dir).catch(() => [])).filter((name) => name !== 'README.md').sort()
  assert.deepEqual(await until(async () => (await names()).length && await names()), ['旧 Agent.md'], '首次启动把已有 Agent 导出成文件')
  assert.match(await readFile(join(dir, 'README.md'), 'utf8'), /一个 \.md 文件就是一个 Agent/)

  const made = await api('/api/studio/agents', 'PUT', { name: '剪辑助手', system: '帮我剪辑', tools: ['video.generate'] })
  assert.equal(made.file, '剪辑助手.md')
  assert.match(await readFile(join(dir, '剪辑助手.md'), 'utf8'), /tools: video\.generate/)

  // 手动新建一个文件（不写 id），等待自动加载并补上 id
  await new Promise((resolve) => setTimeout(resolve, 900))
  await writeFile(join(dir, '编剧.md'), '---\nname: 编剧\ntools: image.generate\n---\n写分镜')
  const agents = await until(async () => { const list = (await api('/api/studio')).agents; return list.some((a) => a.name === '编剧') && list })
  assert.ok(agents, '手动新建的文件被加载')
  assert.equal(agents.find((a) => a.name === '编剧').system, '写分镜')
  assert.ok(await until(async () => /id: [\w-]{8,}/.test(await readFile(join(dir, '编剧.md'), 'utf8'))), '补上了 id')

  // 删除文件即删除 Agent
  await new Promise((resolve) => setTimeout(resolve, 900))
  await unlink(join(dir, '旧 Agent.md'))
  assert.ok(await until(async () => !(await api('/api/studio')).agents.some((a) => a.id === 'old-1')), '删文件后 Agent 消失')

  // 界面删除即删文件
  await api('/api/studio/agents/' + made.id, 'DELETE')
  assert.deepEqual(await names(), ['编剧.md'])
  const config = await api('/api/config')
  assert.equal(config.agents.dir, dir)
})
