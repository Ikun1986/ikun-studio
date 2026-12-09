import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

const script = fileURLToPath(new URL('../server.mjs', import.meta.url))
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl2sAAAAASUVORK5CYII=', 'base64')
const mp4 = Buffer.from('000000186674797069736f6d0000000069736f6d6d7034320000000866726565', 'hex')

async function retry(fn, max = 7000) {
  const until = Date.now() + max
  let failure
  while (Date.now() < until) {
    try { const value = await fn(); if (value) return value } catch (error) { failure = error }
    await delay(125)
  }
  throw failure || new Error('等待任务状态超时')
}

test('Studio 真实适配器链路：密钥迁移、对话、审批、生图转视频、重启恢复及功能权限', { timeout: 30000 }, async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'ikun-studio-e2e-'))
  const imageCalls = []
  const videoCalls = []
  const charge = { chats: 0, videoReady: false, mcp: 0, mcpServer: '' }
  const key = 'synthetic-private-test-key'
  const mock = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    const data = JSON.parse(body || '{}')
    const send = (value, status = 200) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value))
    if (req.url === '/v1/chat/completions' && req.headers.authorization === 'Bearer ' + key) {
      charge.chats++
      // 普通对话也会带上「对话即创作」的工具，这里模拟模型选择直接回答
      if (data.tools?.some((item) => item.function.name === 'create_plan')) return res.writeHead(200, { 'content-type': 'text/event-stream' }).end(
        'data: {"choices":[{"delta":{"content":"测试回复"}}]}\n\ndata: [DONE]\n\n')
      if (data.messages.some((item) => item.role === 'tool')) {
        assert.match(data.messages.find((item) => item.role === 'tool').content, /通过 MCP/)
        return send({ choices: [{ message: { content: '工具已完成' } }] })
      }
      if (data.tools?.some((item) => item.function.name === 'call_mcp')) return send({
        choices: [{ message: { content: '', tool_calls: [{ id: 'mcp-test-call', type: 'function',
          function: { name: 'call_mcp', arguments: JSON.stringify({ serverId: charge.mcpServer, name: 'echo', args: { text: '通过 MCP' } }) }
        }] } }]
      })
      if (data.tools?.length) return send({ choices: [{ message: { content: '', tool_calls: [
        { id: 'call-test', type: 'function', function: { name: 'generate_image', arguments: '{"prompt":" agent-approved "}' } }
      ] } }] })
      return res.writeHead(200, { 'content-type': 'text/event-stream' }).end(
        'data: {"choices":[{"delta":{"content":"测试回复"}}]}\n\ndata: [DONE]\n\n')
    }
    if (req.url === '/v1/images/generations') {
      imageCalls.push(data)
      return send({ data: [{ b64_json: png.toString('base64') }] })
    }
    if (req.url === '/contents/generations/tasks' && req.method === 'POST') {
      videoCalls.push(data)
      return send({ id: 'remote-seedance-task' })
    }
    if (req.url === '/contents/generations/tasks/remote-seedance-task') {
      return send(charge.videoReady
        ? { status: 'succeeded', content: { video_url: origin + '/result.mp4' } }
        : { status: 'processing' })
    }
    if (req.url === '/result.mp4') return res.writeHead(200, { 'content-type': 'video/mp4' }).end(mp4)
    if (req.url === '/mcp' || req.url === '/mcp-changed') {
      const reply = (result) => send({ jsonrpc: '2.0', id: data.id, result })
      if (data.method === 'initialize') return reply({ protocolVersion: data.params.protocolVersion, serverInfo: { name: 'test-mcp', version: '1' }, capabilities: { tools: {} } })
      if (data.method === 'notifications/initialized') return res.writeHead(202).end()
      if (data.method === 'tools/list') return reply({ tools: [{ name: 'echo', inputSchema: {
        type: 'object', properties: { text: { type: 'string' } }, required: ['text'], additionalProperties: false
      } }] })
      if (data.method === 'tools/call') {
        charge.mcp++
        return reply({ content: [{ type: 'text', text: data.params.arguments.text }] })
      }
    }
    return send({ error: { message: 'Unexpected test URL' } }, 404)
  })
  mock.listen(0, '127.0.0.1')
  await once(mock, 'listening')
  const origin = 'http://127.0.0.1:' + mock.address().port
  let service, base
  const stop = async () => {
    if (!service || service.exitCode !== null) return
    const done = once(service, 'exit')
    service.kill()
    await done
  }
  t.after(async () => {
    await stop()
    await new Promise((resolve) => mock.close(resolve))
    await rm(home, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 })
  })
  const boot = async () => {
    service = spawn(process.execPath, [script], { windowsHide: true, env: {
      ...process.env, IKUN_PORT: '0', IKUN_HOME: home, IKUN_CONFIG_DIR: home + '/config', IKUN_EMBEDDED: ''
    }, stdio: ['ignore', 'pipe', 'pipe'] })
    let output = ''
    service.stdout.on('data', (value) => { output += value })
    service.stderr.on('data', (value) => { output += value })
    base = await retry(() => {
      if (service.exitCode !== null) throw new Error(output)
      return /http:\/\/127\.0\.0\.1:\d+/.exec(output)?.[0]
    })
  }
  const req = async (path, method = 'GET', body) => {
    const res = await fetch(base + path, {
      method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body)
    })
    return { status: res.status, data: await res.json() }
  }
  const api = async (path, method, body) => {
    const { status, data } = await req(path, method, body)
    assert.equal(status, 200, JSON.stringify(data))
    return data
  }
  const status = async (id, expected) => retry(async () => {
    const data = await api('/api/studio')
    const item = data.tasks.find((row) => row.id === id)
    if (item?.status === 'failed' || item?.status === 'unknown') throw new Error(JSON.stringify(item))
    return item?.status === expected ? item : null
  })

  await mkdir(join(home, 'data'))
  await writeFile(join(home, 'data', 'settings.json'), JSON.stringify({
    text: { baseURL: origin + '/v1', model: 'test-chat', apiKey: key, capabilities: ['tools'] }
  }))
  await boot()
  const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal((await api('/api/health')).version, version)
  const protectedFile = await readFile(join(home, 'data', 'settings.json'), 'utf8')
  assert.match(protectedFile, /dpapi:v1:/)
  assert.ok(!protectedFile.includes(key))
  const image = (await api('/api/connections', 'PUT', {
    kind: 'image', name: 'test-image', preset: 'openai-compatible', baseURL: origin + '/v1',
    model: 'test-image', auth: 'none', setDefault: true
  })).connection
  const video = (await api('/api/connections', 'PUT', {
    kind: 'video', name: 'test-video', preset: 'seedance', baseURL: origin, model: 'test-video', auth: 'none'
  })).connection
  const project = await api('/api/studio/projects', 'POST', { name: '测试项目' })
  const thread = await api('/api/studio/conversations', 'POST', { title: '测试对话', projectId: project.id })
  const path = '/api/studio/conversations/' + thread.id
  const draft = { requestId: 'chat-id-unique', mode: 'chat', text: '在吗？' }
  const sent = await api(path + '/send', 'POST', draft)
  assert.equal((await api(path + '/send', 'POST', draft)).task.id, sent.task.id)
  await status(sent.task.id, 'completed')
  assert.equal(charge.chats, 1)
  assert.equal((await api(path)).messages.find((row) => row.role === 'assistant').text, '测试回复')

  const agent = await api('/api/studio/agents', 'PUT', { name: '测试 Agent', system: '生成素材', tools: ['image.generate'] })
  const agentTask = (await api(path + '/send', 'POST', { requestId: 'agent-id-unique', mode: 'agent', agentId: agent.id, text: '画一张图' })).task
  const approval = await status(agentTask.id, 'waitingApproval')
  assert.equal(approval.proposal.code, 'image.generate')
  assert.equal(imageCalls.length, 0)
  await api('/api/studio/tasks/' + agentTask.id + '/approval', 'POST', { approved: true })
  await status(agentTask.id, 'completed')
  assert.equal(imageCalls[0].prompt, 'agent-approved')

  const imageTask = (await api(path + '/send', 'POST', { requestId: 'image-id-unique', mode: 'image', connectionId: image.id, text: '测试生图' })).task
  await status(imageTask.id, 'completed')
  const imageMessage = (await api(path)).messages.find((row) => row.taskId === imageTask.id && row.kind === 'image')
  const imageRecord = (await api('/api/studio')).assets.find((row) => row.id === imageMessage.assetIds[0])
  assert.equal(imageRecord.projectId, project.id)
  assert.equal(imageRecord.messageId, imageMessage.id)
  assert.deepEqual(Buffer.from(await (await fetch(base + imageRecord.url)).arrayBuffer()), png)
  const videoTask = (await api(path + '/send', 'POST', {
    requestId: 'video-id-unique', mode: 'video', connectionId: video.id, text: '把刚才第一张图片生成8秒视频'
  })).task
  await status(videoTask.id, 'submitted')
  assert.equal(videoCalls[0].duration, 8)
  assert.equal(videoCalls[0].content[1].image_url.url, 'data:image/png;base64,' + png.toString('base64'))
  await stop()
  charge.videoReady = true
  await boot()
  await status(videoTask.id, 'completed')
  assert.equal(videoCalls.length, 1)
  const videoMessage = (await api(path)).messages.find((row) => row.taskId === videoTask.id && row.kind === 'video')
  const finalAsset = (await api('/api/studio')).assets.find((row) => row.id === videoMessage.assetIds[0])
  assert.deepEqual(Buffer.from(await (await fetch(base + finalAsset.url)).arrayBuffer()), mp4)
  assert.deepEqual(finalAsset.referenceAssets, [imageRecord.id])
  assert.equal(finalAsset.parameters.duration, 8)
  const mcp = await api('/api/studio/mcp', 'PUT', { name: '本地测试工具', transport: 'http', url: origin + '/mcp' })
  charge.mcpServer = mcp.id
  assert.equal((await api('/api/studio/mcp/' + mcp.id + '/tools')).tools[0].name, 'echo')
  const mcpAgent = await api('/api/studio/agents', 'PUT', { name: '测试 MCP Agent', system: '请调用工具', tools: ['mcp'] })
  const mcpSend = { mode: 'agent', agentId: mcpAgent.id, text: '请回显文本' }
  let toolTask = (await api(path + '/send', 'POST', { ...mcpSend, requestId: 'mcp-stale-approval' })).task
  await status(toolTask.id, 'waitingApproval')
  await api('/api/studio/mcp', 'PUT', { id: mcp.id, name: mcp.name, transport: 'http', url: origin + '/mcp-changed' })
  await api('/api/studio/tasks/' + toolTask.id + '/approval', 'POST', { approved: true })
  await retry(async () => (await api('/api/studio')).tasks.some((item) => item.id === toolTask.id && item.status === 'failed'))
  assert.equal(charge.mcp, 0)
  toolTask = (await api(path + '/send', 'POST', { ...mcpSend, requestId: 'mcp-live-approval' })).task
  await status(toolTask.id, 'waitingApproval')
  await api('/api/studio/tasks/' + toolTask.id + '/approval', 'POST', { approved: true })
  await status(toolTask.id, 'completed')
  assert.equal(charge.mcp, 1)
  assert.ok((await api(path)).messages.some((item) => item.taskId === toolTask.id && item.text === '工具已完成'))
  const stored = await api('/api/studio/preferences', 'PUT', { theme: 'dark', locale: 'en-US', features: { image: false } })
  assert.equal(stored.locale, 'en-US')
  assert.equal((await req('/api/image', 'POST', { prompt: '不应调用' })).status, 403)
  assert.equal((await req(path + '/send', 'POST', { requestId: 'blocked-id-unique', mode: 'image', text: '不应调用' })).status, 403)
  assert.equal(imageCalls.length, 2)
})
