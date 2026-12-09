import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const entry = fileURLToPath(new URL('../server.mjs', import.meta.url))
const picture = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXioAAAAASUVORK5CYII=', 'base64')
// Small MP4 container header for the download/range test, without codec data.
const clip = Buffer.from('00000018667479706d703432000000006d70343269736f6d', 'hex')

async function startWorkbench(t, home) {
  const child = spawn(process.execPath, [entry], {
    windowsHide: true,
    env: { ...process.env, IKUN_HOME: home, IKUN_CONFIG_DIR: home + '/config', IKUN_WORKSPACE: home, IKUN_SKILLS_DIRS: '', IKUN_HOST: '127.0.0.1',
      IKUN_PORT: '0', IKUN_NO_OPEN: '1', IKUN_EMBEDDED: '', IKUN_API_KEY: '', IKUN_IMAGE_API_KEY: '', KLING_API_KEY: '' }
  })
  const closed = once(child, 'close')
  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill()
    await closed
  }
  t.after(stop)
  let output = ''
  const origin = await new Promise((resolveOrigin, reject) => {
    const timeout = setTimeout(() => reject(new Error('工作台启动超时：' + output)), 6000)
    child.stderr.setEncoding('utf8').on('data', (chunk) => { output += chunk })
    child.stdout.setEncoding('utf8').on('data', (chunk) => {
      output += chunk
      const match = /http:\/\/127\.0\.0\.1:\d+/.exec(output)
      if (match) {
        clearTimeout(timeout)
        resolveOrigin(match[0])
      }
    })
    closed.then(() => {
      clearTimeout(timeout)
      reject(new Error('工作台启动失败：' + output))
    }, reject)
  })
  return { origin, stop }
}

async function api(origin, path, { method = 'GET', body, status = 200 } = {}) {
  const response = await fetch(origin + path, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8000)
  })
  const data = await response.json()
  assert.equal(response.status, status, path + ' ' + JSON.stringify(data))
  return data
}

async function startProviders(t) {
  const requests = []
  let polling = 0
  const fixture = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const raw = Buffer.concat(chunks)
    const call = { path: req.url, method: req.method, auth: req.headers.authorization, type: req.headers['content-type'], raw }
    requests.push(call)
    const reply = (data) => {
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify(data))
    }
    if (req.url.endsWith('/images/generations') || req.url.endsWith('/images/edits')) {
      return reply({ data: [{ b64_json: picture.toString('base64') }] })
    }
    if (req.url === '/ark/contents/generations/tasks' && req.method === 'POST') {
      return reply({ id: 'fixture-task' })
    }
    if (req.url === '/ark/contents/generations/tasks/fixture-task') {
      polling += 1
      if (polling === 1) return reply({ status: 'running' })
      await new Promise((done) => setTimeout(done, 50))
      return reply({ status: 'succeeded', content: { video_url: 'http://127.0.0.1:' + fixture.address().port + '/clip.mp4' } })
    }
    if (req.url === '/clip.mp4') {
      res.setHeader('content-type', 'video/mp4')
      return res.end(clip)
    }
    res.statusCode = 404
    return reply({ message: '未预期的模拟请求' })
  })
  fixture.listen(0, '127.0.0.1')
  await once(fixture, 'listening')
  t.after(() => new Promise((done, fail) => {
    fixture.close((err) => err ? fail(err) : done())
    fixture.closeAllConnections()
  }))
  return { origin: 'http://127.0.0.1:' + fixture.address().port, requests }
}


const wait = async (check, ms = 10000) => {
  const end = Date.now() + ms
  for (;;) {
    const value = await check()
    if (value) return value
    if (Date.now() > end) throw new Error('等待超时')
    await new Promise((done) => setTimeout(done, 150))
  }
}


test('对话即创作：模型调用工具出图（先确认）、建策划（直接执行）、结果回到对话', { timeout: 40000 }, async (t) => {
  const temp = resolve(tmpdir())
  const home = await mkdtemp(join(temp, 'ikun-assistant-test-'))
  t.after(async () => { await rm(home, { recursive: true, force: true }) })
  const providers = await startProviders(t)
  const seen = []
  const llm = createServer(async (req, res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    const body = JSON.parse(raw || '{}')
    seen.push(body)
    const send = (message) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ choices: [{ message, finish_reason: 'stop' }] }))
    const last = body.messages.at(-1)
    const call = (name, args) => send({ role: 'assistant', content: '', tool_calls: [{ id: 'call-' + seen.length, type: 'function', function: { name, arguments: JSON.stringify(args) } }] })
    if (body.messages[0]?.content?.includes('压缩成供后续对话使用的摘要')) return send({ role: 'assistant', content: '摘要：用户在做橘猫短片，偏好暖色。' })
    if (last.role === 'user' && /画/.test(last.content)) return call('generate_image', { prompt: '戴墨镜的橘猫' })
    if (last.role === 'user' && /策划/.test(last.content)) return call('create_plan', { title: '橘猫上班记', shots: [{ visual: '起床' }, { visual: '挤地铁' }] })
    if (last.role === 'user' && /记住/.test(last.content)) return call('remember', { text: '画面偏暖色胶片感' })
    return send({ role: 'assistant', content: '已完成' })
  })
  llm.listen(0, '127.0.0.1')
  await once(llm, 'listening')
  t.after(() => new Promise((done) => llm.close(done)))
  const app = await startWorkbench(t, home)
  const call = (path, method = 'GET', body) => api(app.origin, '/api' + path, { method, body })
  await call('/connections', 'PUT', { kind: 'text', preset: 'openai', baseURL: 'http://127.0.0.1:' + llm.address().port + '/v1', model: 'fixture-chat', apiKey: 'fixture-text-key', setDefault: true })
  await call('/connections', 'PUT', { kind: 'image', preset: 'openai-compatible', auth: 'bearer', baseURL: providers.origin + '/one', model: 'first-image', apiKey: 'fixture-image-key-1111', setDefault: true })
  const wait = async (check) => {
    for (let i = 0; i < 120; i++) { const value = await check(); if (value) return value; await new Promise((done) => setTimeout(done, 150)) }
    throw new Error('等待超时')
  }
  const conversation = await call('/studio/conversations', 'POST', { title: '' })
  const send = (text) => call('/studio/conversations/' + conversation.id + '/send', 'POST', { mode: 'chat', requestId: 'request-' + Date.now() + '-abcdef', text })
  const taskOf = async (id) => (await call('/studio')).tasks.find((task) => task.id === id)

  const first = await send('帮我画一只橘猫')
  await wait(async () => (await taskOf(first.task.id))?.status === 'waitingApproval')
  assert.ok(seen[0].tools.some((tool) => tool.function.name === 'generate_image'), '普通对话带上了工作台工具')
  assert.match(seen[0].messages[0].content, /IKUN Studio 的创作助手/)
  await call('/studio/tasks/' + first.task.id + '/approval', 'POST', { approved: true })
  await wait(async () => (await taskOf(first.task.id))?.status === 'completed')
  let chat = await call('/studio/conversations/' + conversation.id)
  const image = chat.messages.find((m) => m.role === 'assistant' && m.kind === 'image')
  assert.equal(image.assetIds.length, 1, '生成的图片回到同一个对话')
  assert.ok(chat.messages.some((m) => m.role === 'user' && m.hidden && m.text === '戴墨镜的橘猫'), '替用户发起的生成请求被隐藏')
  assert.ok(chat.messages.some((m) => m.role === 'tool' && m.toolName === 'generate_image'))
  assert.equal(chat.conversation?.title ?? (await call('/studio')).conversations.find((c) => c.id === conversation.id).title, '帮我画一只橘猫')
  const followUp = seen.at(-1)
  assert.equal(followUp.messages.at(-1).role, 'tool', '工具结果交回模型继续回答')

  const second = await send('写个短片策划')
  await wait(async () => (await taskOf(second.task.id))?.status === 'completed')
  const plans = (await call('/workbench')).plans
  assert.equal(plans[0].title, '橘猫上班记')
  assert.equal(plans[0].shots, 2)
  assert.ok(seen.some((body) => body.messages.some((m) => typeof m.content === 'string' && m.content.includes('asset_id: ' + image.assetIds[0]))), '已生成的素材带 id 进入上下文')

  // 长期记忆：AI 调用「记住」，之后的对话带上记忆
  const fourth = await send('记住我喜欢暖色调')
  await wait(async () => (await taskOf(fourth.task.id))?.status === 'completed')
  const memories = (await call('/studio/memories')).memories
  assert.equal(memories[0].text, '画面偏暖色胶片感')
  assert.equal(memories[0].source, 'assistant')
  assert.match(seen.at(-1).messages[0].content, /长期记忆[\s\S]*画面偏暖色胶片感/)
  await call('/studio/memories', 'PUT', { text: '账号做美食探店' })
  assert.equal((await call('/studio/memories')).memories.length, 2)

  // 上下文：手动压缩、清空、恢复
  let context = (await call('/studio/conversations/' + conversation.id)).context
  assert.ok(context.messages > 8 && context.tokens > 0)
  context = await call('/studio/conversations/' + conversation.id + '/context', 'POST', { action: 'compact' })
  assert.equal(context.summarized, true)
  assert.ok(context.messages <= 8, '较早消息改由摘要代替')
  const fifth = await send('继续')
  await wait(async () => (await taskOf(fifth.task.id))?.status === 'completed')
  assert.match(seen.at(-1).messages[0].content, /本对话较早部分的摘要：\n摘要：用户在做橘猫短片/)
  context = await call('/studio/conversations/' + conversation.id + '/context', 'POST', { action: 'clear' })
  assert.equal(context.messages, 0)
  context = await call('/studio/conversations/' + conversation.id + '/context', 'POST', { action: 'restore' })
  assert.ok(context.messages > 8)
  await call('/studio/memories/' + memories[0].id, 'DELETE')
  assert.equal((await call('/studio/memories')).memories.length, 1)

  await call('/app-settings', 'PUT', { assistant: { tools: false } })
  const before = seen.length
  const third = await send('你好')
  await wait(async () => (await taskOf(third.task.id))?.status === 'completed')
  assert.equal(seen.length, before + 1)
  assert.equal(seen.at(-1).tools, undefined, '关闭后不再带工具')
})
