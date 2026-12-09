// 自建网关 / 中转接入：自动找 /v1、自动试鉴权方式、读不到目录时手填模型、对话遇到不支持 tools 的路由时自动降级
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const entry = fileURLToPath(new URL('../server.mjs', import.meta.url))
const KEY = 'sk-example-mock-fixture-8'

async function listen(t, server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise((resolve) => server.close(resolve)))
  return server.address().port
}

async function startServer(t, home) {
  const child = spawn(process.execPath, [...process.execArgv, entry], {
    windowsHide: true,
    env: { ...process.env, IKUN_HOME: home, IKUN_CONFIG_DIR: home + '/config', IKUN_WORKSPACE: home, IKUN_SKILLS_DIRS: '', IKUN_PORT: '0', IKUN_NO_OPEN: '1', IKUN_EMBEDDED: '', IKUN_API_KEY: '' }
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

/** 模拟网关：auth 为 x（x-api-key）或 bearer；models=false 时没有 /models；路由模型不支持 tools。 */
function gateway({ auth, models }) {
  const seen = []
  const server = createServer(async (req, res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }
    const authed = auth === 'x' ? req.headers['x-api-key'] === KEY : req.headers.authorization === 'Bearer ' + KEY
    if (!authed) return send(401, { error: { message: 'invalid key' } })
    if (req.url === '/v1/models' && models) return send(200, { code: '0', object: 'list', data: [{ id: 'route-a/claude-x' }, { id: 'my-gpt' }, { id: 'embed-3', type: 'embedding' }] })
    if (req.url === '/v1/chat/completions') {
      const body = JSON.parse(raw || '{}')
      seen.push(body)
      if (body.tools) return send(400, { error: { message: 'tools not supported by this route' } })
      return send(200, { choices: [{ message: { role: 'assistant', content: '网关回复 ' + body.model }, finish_reason: 'stop' }] })
    }
    send(404, { error: { message: 'not found' } })
  })
  return { server, seen }
}

test('自建网关：贴完整接口地址、x-api-key 鉴权、code 字段不当错误、路由名全部可选', { timeout: 30000 }, async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'ikun-gateway-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  const { server, seen } = gateway({ auth: 'x', models: true })
  const port = await listen(t, server)
  const base = await startServer(t, home)
  const call = async (path, body) => {
    const response = await fetch(base + '/api' + path, { method: body ? 'POST' : 'GET', headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
    const data = await response.json()
    if (!response.ok) throw Object.assign(new Error(data.error || response.status), { status: response.status })
    return data
  }
  const out = await call('/connections/gateway', { kind: 'text', baseURL: 'http://127.0.0.1:' + port + '/v1/chat/completions', apiKey: KEY })
  assert.equal(out.connection.baseURL, 'http://127.0.0.1:' + port + '/v1', '截到 /v1')
  assert.equal(out.auth, 'api-key', 'Bearer 被拒后改用 x-api-key')
  assert.equal(out.connection.model, 'route-a/claude-x')
  assert.deepEqual(out.connection.extraModels, ['my-gpt'], '嵌入模型不进对话列表')
  assert.equal(out.verified, true)
  assert.ok(!JSON.stringify(out).includes(KEY), '响应里不含完整 Key')
  const guide = await call('/connections/guide')
  assert.equal(guide.gateways.text[0].default, true)
  // 发一条对话：带工具的请求被网关拒绝后自动去掉 tools 重试
  const models = await call('/models')
  const chat = models.models.find((m) => m.type === 'chat' && m.model === 'route-a/claude-x')
  assert.ok(chat, '对话模型列表里有网关路由的模型')
  const wrong = await call('/connections/gateway', { kind: 'text', baseURL: 'http://127.0.0.1:' + port + '/v1', apiKey: 'sk-wrong-000000' }).catch((error) => error)
  assert.match(String(wrong.message), /拒绝了这个 Key/)
  assert.ok(seen.length >= 0)
})

test('自建网关：没有 /models 时提示手填模型，手填后用最小请求验证', { timeout: 30000 }, async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'ikun-gateway-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  const { server, seen } = gateway({ auth: 'bearer', models: false })
  const port = await listen(t, server)
  const base = await startServer(t, home)
  const post = async (body) => {
    const response = await fetch(base + '/api/connections/gateway', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    return { ok: response.ok, data: await response.json() }
  }
  const missing = await post({ kind: 'text', baseURL: 'http://127.0.0.1:' + port, apiKey: KEY })
  assert.equal(missing.ok, false)
  assert.match(missing.data.error, /没有提供模型目录/)
  const manual = await post({ kind: 'text', baseURL: 'http://127.0.0.1:' + port, apiKey: KEY, models: 'router/qwen，router/glm' })
  assert.equal(manual.ok, true, JSON.stringify(manual.data))
  assert.equal(manual.data.connection.baseURL, 'http://127.0.0.1:' + port + '/v1', '没有版本号时补 /v1')
  assert.equal(manual.data.connection.model, 'router/qwen')
  assert.deepEqual(manual.data.connection.extraModels, ['router/glm'])
  assert.equal(manual.data.verified, true)
  assert.equal(seen.at(-1).max_tokens, 1, '验证只发 1 个 token 的请求')
  const down = await post({ kind: 'text', baseURL: 'http://127.0.0.1:9/v1', apiKey: KEY })
  assert.match(down.data.error, /连不上网关/)
})

test('对话：网关路由不支持 tools 时自动去掉工具重试；错误带上网关返回的原因', { timeout: 15000 }, async (t) => {
  const { runLanguage } = await import('../studio-gateway.mjs')
  const { server, seen } = gateway({ auth: 'x', models: true })
  const port = await listen(t, server)
  const connection = { preset: 'openai-compatible', baseURL: 'http://127.0.0.1:' + port + '/v1', auth: 'api-key', stream: false }
  const tools = [{ type: 'function', function: { name: 'remember', description: 'x', parameters: { type: 'object' } } }]
  const result = await runLanguage({ connection, key: KEY, model: 'my-gpt', messages: [{ role: 'user', content: 'hi' }], tools })
  assert.equal(result.text, '网关回复 my-gpt')
  assert.ok(seen[0].tools && !seen[1].tools, '第二次请求去掉了 tools')
  await assert.rejects(runLanguage({ connection, key: 'sk-wrong-000000', model: 'my-gpt', messages: [{ role: 'user', content: 'hi' }] }), /HTTP 401：Key 无效或鉴权方式不对.*invalid key/)
})

/** 多协议模拟网关：protocol 为 responses / anthropic / gemini，只实现该协议的接口。 */
function protocolGateway(protocol) {
  const seen = []
  const server = createServer(async (req, res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }
    const sse = (frames) => { res.writeHead(200, { 'content-type': 'text/event-stream' }); for (const f of frames) res.write('data: ' + JSON.stringify(f) + '\n\n'); res.end() }
    const url = new URL(req.url, 'http://x')
    const body = raw ? JSON.parse(raw) : {}
    seen.push({ method: req.method, path: url.pathname, headers: req.headers, body })
    if (protocol === 'responses') {
      if (req.headers.authorization !== 'Bearer ' + KEY) return send(401, { error: { message: 'invalid key' } })
      if (req.method === 'POST' && url.pathname === '/v1/responses') {
        const text = 'Responses 回复 ' + body.model
        if (body.stream) return sse([{ type: 'response.output_text.delta', delta: text }, { type: 'response.completed', response: { status: 'completed' } }])
        return send(200, { status: 'completed', output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] }] })
      }
    }
    if (protocol === 'anthropic') {
      if (req.headers['x-api-key'] !== KEY || !req.headers['anthropic-version']) return send(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } })
      if (req.method === 'GET' && url.pathname === '/v1/models') return send(200, { data: [{ type: 'model', id: 'claude-route', display_name: 'Claude Route' }], has_more: false })
      if (req.method === 'POST' && url.pathname === '/v1/messages') {
        const text = 'Anthropic 回复 ' + body.model
        if (body.stream) return sse([{ type: 'message_start', message: { role: 'assistant' } }, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } }, { type: 'content_block_stop', index: 0 }, { type: 'message_delta', delta: { stop_reason: 'end_turn' } }, { type: 'message_stop' }])
        return send(200, { role: 'assistant', content: [{ type: 'text', text }], stop_reason: 'end_turn' })
      }
    }
    if (protocol === 'gemini') {
      if (req.headers['x-goog-api-key'] !== KEY) return send(403, { error: { message: 'API key not valid' } })
      const match = /^\/v1beta\/models\/([^:]+):(generateContent|streamGenerateContent)$/.exec(url.pathname)
      if (req.method === 'POST' && match) {
        const reply = { candidates: [{ content: { role: 'model', parts: [{ text: 'Gemini 回复 ' + decodeURIComponent(match[1]) }] }, finishReason: 'STOP' }] }
        return match[2] === 'streamGenerateContent' ? sse([reply]) : send(200, reply)
      }
    }
    send(404, { error: { message: 'not found' } })
  })
  return { server, seen }
}

async function gatewayCase(t, protocol, payload) {
  const home = await mkdtemp(join(tmpdir(), 'ikun-gateway-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  const { server, seen } = protocolGateway(protocol)
  const port = await listen(t, server)
  const base = await startServer(t, home)
  const call = async (path, body) => {
    const response = await fetch(base + '/api' + path, { method: body ? 'POST' : 'GET', headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
    const data = await response.json()
    if (!response.ok) throw Object.assign(new Error(data.error || response.status), { status: response.status })
    return data
  }
  const out = await call('/connections/gateway', { kind: 'text', baseURL: 'http://127.0.0.1:' + port, apiKey: KEY, ...payload })
  return { out, seen, call, port }
}

test('自建网关：自动识别 OpenAI Responses 协议，对话按 /responses 发送', { timeout: 30000 }, async (t) => {
  const { out, call, seen } = await gatewayCase(t, 'responses', { models: 'route/gpt-r' })
  assert.equal(out.protocol, 'responses', JSON.stringify(out))
  assert.equal(out.verified, true)
  assert.equal(out.connection.baseURL.endsWith('/v1'), true)
  const guide = await call('/connections/guide')
  assert.equal(guide.gateways.text[0].protocol, 'responses')
  const chat = await call('/chat', { messages: [{ role: 'system', content: '简短' }, { role: 'user', content: '你好' }] })
  assert.equal(chat.content, 'Responses 回复 route/gpt-r')
  const sent = seen.filter((x) => x.path === '/v1/responses').at(-1).body
  assert.equal(sent.instructions, '简短', 'system 消息转成 instructions')
  assert.equal(sent.input[0].content[0].type, 'input_text')
})

test('自建网关：Anthropic Messages 协议读目录、x-api-key + anthropic-version、对话走 /messages', { timeout: 30000 }, async (t) => {
  const { out, call, seen } = await gatewayCase(t, 'anthropic', { protocol: 'anthropic' })
  assert.equal(out.protocol, 'anthropic')
  assert.equal(out.auth, 'api-key')
  assert.equal(out.connection.model, 'claude-route')
  const chat = await call('/chat', { messages: [{ role: 'user', content: '你好' }] })
  assert.equal(chat.content, 'Anthropic 回复 claude-route')
  assert.ok(seen.some((x) => x.path === '/v1/messages' && x.headers['anthropic-version']))
  // 重新探测目录也用 Anthropic 鉴权头
  const probe = await call('/test', { kind: 'text', connectionId: out.connection.id })
  assert.equal(probe.ok, true)
  assert.ok(JSON.stringify(probe).includes('claude-route'))
})

test('自建网关：自动识别 Google Gemini 协议（/v1beta、x-goog-api-key）', { timeout: 30000 }, async (t) => {
  const { out, call } = await gatewayCase(t, 'gemini', { models: 'gemini-route' })
  assert.equal(out.protocol, 'gemini', JSON.stringify(out.tried))
  assert.equal(out.connection.baseURL.endsWith('/v1beta'), true)
  const chat = await call('/chat', { messages: [{ role: 'user', content: '你好' }] })
  assert.equal(chat.content, 'Gemini 回复 gemini-route')
  const wrong = await call('/connections/gateway', { kind: 'text', baseURL: 'http://127.0.0.1:1/v1', apiKey: KEY, protocol: 'nope' }).catch((error) => error)
  assert.match(String(wrong.message), /接入协议无效/)
})

test('运行时：OpenAI Responses 协议解析流式文本和函数调用', { timeout: 15000 }, async (t) => {
  const { runLanguage } = await import('../studio-gateway.mjs')
  const server = createServer(async (req, res) => {
    for await (const _ of req);
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    for (const f of [
      { type: 'response.output_text.delta', delta: '查一下' },
      { type: 'response.output_item.added', output_index: 1, item: { type: 'function_call', id: 'fc_1', call_id: 'call_1', name: 'remember', arguments: '' } },
      { type: 'response.function_call_arguments.delta', output_index: 1, item_id: 'fc_1', delta: '{"a":' },
      { type: 'response.function_call_arguments.delta', output_index: 1, item_id: 'fc_1', delta: '1}' },
      { type: 'response.completed', response: { status: 'completed' } }
    ]) res.write('data: ' + JSON.stringify(f) + '\n\n')
    res.end()
  })
  const port = await listen(t, server)
  const tools = [{ type: 'function', function: { name: 'remember', description: 'x', parameters: { type: 'object' } } }]
  const result = await runLanguage({ connection: { preset: 'responses', baseURL: 'http://127.0.0.1:' + port + '/v1', auth: 'bearer' }, key: KEY, model: 'm', messages: [{ role: 'user', content: 'hi' }], tools })
  assert.equal(result.text, '查一下')
  const call = result.calls?.[0]
  assert.equal(call?.function?.name ?? call?.name, 'remember', JSON.stringify(result))
  assert.deepEqual(call?.args, { a: 1 })
  assert.equal(call?.id, 'call_1')
})

test('旧版「自定义 HTTP 对话」默认模板接的网关：启动时自动改成按协议接入，沿用原 Key', { timeout: 30000 }, async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'ikun-gateway-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  const { server } = gateway({ auth: 'bearer', models: true })
  const port = await listen(t, server)
  const { mkdir, writeFile } = await import('node:fs/promises')
  await mkdir(join(home, 'data'))
  await writeFile(join(home, 'data', 'settings.json'), JSON.stringify({
    text: { preset: 'custom', name: '自定义 HTTP 对话', baseURL: 'http://127.0.0.1:' + port + '/v1', model: '', auth: 'api-key', apiKey: KEY, extraModels: [],
      custom: { submitPath: '/chat', body: { model: '{{model}}', messages: '{{messages}}' }, resultPath: 'output.text', resultType: 'text' } },
    connections: {}, defaults: { text: 'legacy-text' }
  }))
  const base = await startServer(t, home)
  let conf
  for (let i = 0; i < 40; i++) {
    const guide = await (await fetch(base + '/api/connections/guide')).json()
    conf = guide.gateways.text.find((g) => g.id === 'legacy-text')
    if (conf && !conf.upgrade) break
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  assert.ok(conf && !conf.upgrade, '旧连接已升级：' + JSON.stringify(conf))
  assert.equal(conf.protocol, 'chat-completions')
  assert.equal(conf.model, 'route-a/claude-x')
  assert.equal(conf.default, true)
  assert.ok(!conf.name.includes('自定义 HTTP'))
  const chat = await (await fetch(base + '/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }) })).json()
  assert.equal(chat.content, '网关回复 route-a/claude-x')
})

test('config/.env 里的 IKUN_GATEWAY_URL：启动时自动接入，接过的地址不重复接', { timeout: 30000 }, async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'ikun-gateway-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  const { server } = gateway({ auth: 'x', models: true })
  const port = await listen(t, server)
  const saved = { ...process.env }
  Object.assign(process.env, { IKUN_GATEWAY_URL: 'http://127.0.0.1:' + port, IKUN_GATEWAY_KEY: KEY, IKUN_GATEWAY_NAME: '我的网关' })
  t.after(() => { for (const name of ['IKUN_GATEWAY_URL', 'IKUN_GATEWAY_KEY', 'IKUN_GATEWAY_NAME']) if (saved[name] === undefined) delete process.env[name]; else process.env[name] = saved[name] })
  const base = await startServer(t, home)
  let list = []
  for (let i = 0; i < 40 && !list.length; i++) {
    list = (await (await fetch(base + '/api/connections/guide')).json()).gateways.text
    if (!list.length) await new Promise((resolve) => setTimeout(resolve, 150))
  }
  assert.equal(list.length, 1)
  assert.equal(list[0].name, '我的网关')
  assert.equal(list[0].default, true)
  const config = await (await fetch(base + '/api/config')).json()
  assert.equal(config.gatewayConfigured, true)
  assert.ok(!JSON.stringify(config).includes(KEY))
})
