import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { cleanApi, createApiClient, parseCurl, publicApi, readPath } from '../studio-apis.mjs'
import { analyzeWorkflow, applyBindings, createComfyClient, normalizeComfyUrl, randomizeSeeds } from '../studio-comfy.mjs'
import { compatible, execute, plan, portsFor } from '../studio-graph.mjs'
import { createMonitor, extractWorks, wbiSign } from '../studio-monitor.mjs'
import { pickRecommended, providerGuide } from '../studio-provider-guide.mjs'

const entry = fileURLToPath(new URL('../server.mjs', import.meta.url))

async function serve(t, handler) {
  const server = createServer(handler)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise((resolve) => server.close(resolve)))
  return 'http://127.0.0.1:' + server.address().port
}
const readBody = async (req) => { let s = ''; for await (const c of req) s += c; return s }

test('端口类型兼容与拓扑规划', () => {
  assert.ok(compatible('image', 'media'))
  assert.ok(compatible('json', 'text'))
  assert.ok(compatible('video', 'any'))
  assert.ok(!compatible('text', 'image'))
  assert.ok(!compatible('audio', 'media'))
  const nodes = [{ id: 'a', type: 'text' }, { id: 'b', type: 'llm' }, { id: 'c', type: 'image-gen' }, { id: 'n', type: 'note' }, { id: 'x', type: 'text' }]
  const edges = [{ from: 'a', fromPort: 'text', to: 'b', toPort: 'prompt' }, { from: 'b', fromPort: 'text', to: 'c', toPort: 'prompt' }, { from: 'n', to: 'a' }]
  assert.deepEqual(plan(nodes, edges, ['c']).order.map((n) => n.id), ['a', 'b', 'c'], '只运行目标节点的上游，忽略白板节点')
  assert.equal(plan(nodes, edges).order.length, 4)
  assert.throws(() => plan(nodes, [...edges, { from: 'c', fromPort: 'image', to: 'b', toPort: 'image' }]), /循环/)
  const http = portsFor({ type: 'http', params: { apiId: 'api-1' } }, { apis: [{ id: 'api-1', inputs: [{ name: 'prompt', type: 'text' }, { name: 'extra', type: 'json' }], output: { type: 'image' } }] })
  assert.deepEqual(http.inputs.map((p) => p.type), ['text', 'any'])
  assert.equal(http.outputs[0].type, 'image')
  assert.deepEqual(portsFor({ type: 'comfy', params: { bindings: [{ name: 'prompt', type: 'text' }, { name: 'seed', type: 'seed' }] } }).inputs.map((p) => p.name), ['prompt'])
})

test('工作流执行：传值、缓存、强制重跑、失败传播与多输入排序', async () => {
  const store = new Map()
  const cache = { get: (k) => store.get(k), set: (k, v) => store.set(k, v) }
  const calls = []
  const ops = {
    text: async (node) => ({ text: { type: 'text', text: node.params.text } }),
    template: async (node, inputs) => ({ text: { type: 'text', text: node.params.template.replace(/{{(\w)}}/g, (_, k) => inputs[k]?.text ?? '') } }),
    llm: async (node, inputs) => { calls.push(node.id); return { text: { type: 'text', text: inputs.prompt.text.toUpperCase() } } },
    concat: async (node, inputs) => ({ video: { type: 'video', assetId: inputs.clips.map((c) => c.assetId).join('+') } }),
    load: async (node) => ({ media: { type: 'image', assetId: node.params.assetId } }),
    preview: async (node, inputs) => ({ value: inputs.value })
  }
  const nodes = [
    { id: 'a', type: 'text', params: { text: '猫' } }, { id: 'b', type: 'text', params: { text: '雨夜' } },
    { id: 't', type: 'template', params: { template: '{{a}} 在 {{b}}' } }, { id: 'l', type: 'llm', params: {} },
    { id: 'p', type: 'preview', params: {} },
    { id: 'i2', type: 'load', x: 300, params: { assetId: 'second' } }, { id: 'i1', type: 'load', x: 100, params: { assetId: 'first' } },
    { id: 'cut', type: 'concat', params: {} }
  ]
  const edges = [
    { from: 'a', fromPort: 'text', to: 't', toPort: 'a' }, { from: 'b', fromPort: 'text', to: 't', toPort: 'b' },
    { from: 't', fromPort: 'text', to: 'l', toPort: 'prompt' }, { from: 'l', fromPort: 'text', to: 'p', toPort: 'value' },
    { from: 'i2', fromPort: 'media', to: 'cut', toPort: 'clips' }, { from: 'i1', fromPort: 'media', to: 'cut', toPort: 'clips' }
  ]
  const events = []
  const out = await execute({ nodes, edges, ops, cache, onNode: (id, patch) => events.push([id, patch.status]) })
  assert.equal(out.get('p').value.text, '猫 在 雨夜')
  assert.equal(out.get('cut').video.assetId, 'first+second', '多个片段按画布从左到右排序')
  assert.deepEqual(calls, ['l'])
  await execute({ nodes, edges, ops, cache, targets: ['p'] })
  assert.deepEqual(calls, ['l'], '输入没变时命中缓存')
  await execute({ nodes, edges, ops, cache, targets: ['p'], force: ['l'] })
  assert.deepEqual(calls, ['l', 'l'], '强制重跑')
  nodes[0].params.text = '狗'
  await execute({ nodes, edges, ops, cache, targets: ['p'] })
  assert.equal(calls.length, 3, '上游改动使缓存失效')

  const failing = { ...ops, llm: async () => { throw new Error('额度不足') } }
  const seen = []
  await assert.rejects(execute({ nodes, edges, ops: failing, cache: null, targets: ['p'], onNode: (id, patch) => seen.push([id, patch.status]) }), /额度不足/)
  assert.ok(seen.some(([id, s]) => id === 'l' && s === 'failed'))
  assert.ok(seen.some(([id, s]) => id === 'p' && s === 'skipped'))
  await assert.rejects(execute({ nodes: [{ id: 'l', type: 'llm', params: {} }], edges: [], ops, cache: null }), /缺少输入/)
})

test('第三方 API：校验、cURL 导入、同步与异步调用、二进制结果', async (t) => {
  assert.throws(() => cleanApi({ name: '', url: 'https://a.com' }), /名称/)
  assert.throws(() => cleanApi({ name: 'x', url: 'ftp://a.com' }), /http/)
  assert.throws(() => cleanApi({ name: 'x', url: 'https://a.com', method: 'POST', body: '{bad' }), /JSON/)
  assert.throws(() => cleanApi({ name: 'x', url: 'https://a.com', output: { path: '__proto__.x' } }), /点路径/)
  const sealed = cleanApi({ name: 'x', url: 'https://a.com/{{prompt}}', method: 'post', body: '{"img":"{{ref.base64}}"}', headers: [{ name: 'Authorization', value: 'Bearer sk-123456' }] }, undefined, (v) => 'S:' + v)
  assert.equal(sealed.method, 'POST')
  assert.deepEqual(sealed.inputs.map((i) => [i.name, i.type]), [['prompt', 'text'], ['ref', 'image']])
  assert.equal(sealed.headers[0].value, 'S:Bearer sk-123456')
  assert.equal(publicApi(sealed).headers[0].value, '••••3456')
  const kept = cleanApi({ name: 'x', url: 'https://a.com', headers: [{ name: 'Authorization', value: '••••3456' }] }, sealed)
  assert.equal(kept.headers[0].value, 'S:Bearer sk-123456', '掩码值保留原密钥')
  assert.equal(readPath({ data: [{ url: 'u' }] }, 'data.0.url'), 'u')
  assert.equal(readPath({ a: 1 }, 'constructor.name'), undefined)

  const curl = parseCurl(`curl 'https://api.example.com/v1/images' \\\n  -H 'Authorization: Bearer sk-x' \\\n  -H 'content-length: 9' \\\n  --data-raw '{"prompt":"cat"}'`)
  assert.equal(curl.method, 'POST')
  assert.equal(curl.url, 'https://api.example.com/v1/images')
  assert.deepEqual(curl.headers.map((h) => [h.name, h.secret]), [['Authorization', true]])
  assert.match(curl.body, /"prompt": "cat"/)
  assert.throws(() => parseCurl('wget x'), /curl/)

  let polls = 0
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)])
  const base = await serve(t, async (req, res) => {
    const body = await readBody(req)
    if (req.url === '/echo') { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ auth: req.headers.authorization, got: JSON.parse(body) })) }
    if (req.url === '/bin') { res.setHeader('content-type', 'image/png'); return res.end(png) }
    if (req.url === '/submit') return res.end(JSON.stringify({ data: { id: 'job 1' } }))
    if (req.url === '/tasks/job%201') { polls++; return res.end(JSON.stringify({ state: polls < 2 ? 'RUNNING' : 'SUCCEEDED', out: { url: base + '/bin' } })) }
    res.statusCode = 404; res.end('nope')
  })
  const saved = []
  const client = createApiClient({ open: (v) => v.replace(/^S:/, ''), saveMedia: async (bytes, mime, kind) => { saved.push({ bytes, mime, kind }); return { id: 'asset-' + saved.length } } })
  const echo = cleanApi({ name: 'echo', url: base + '/echo', body: '{"p":"{{prompt}}","n":"{{opts}}"}', inputs: [{ name: 'opts', type: 'json' }], output: { type: 'json', path: 'got' }, headers: [{ name: 'Authorization', value: 'Bearer k' }] }, undefined, (v) => 'S:' + v)
  const result = await client.call(echo, { prompt: '猫', opts: { steps: 4 } })
  assert.deepEqual(result, { type: 'json', data: { p: '猫', n: { steps: 4 } } }, '单变量字符串替换成原值')
  const textOut = await client.call({ ...echo, output: { type: 'text', path: 'auth' } }, { prompt: '' })
  assert.deepEqual(textOut, { type: 'text', text: 'Bearer k' })
  const bin = await client.call(cleanApi({ name: 'bin', url: base + '/bin', method: 'GET', output: { type: 'image' } }), {})
  assert.deepEqual(bin, { type: 'image', assetId: 'asset-1' })
  assert.equal(saved[0].mime, 'image/png')
  const states = []
  const asyncApi = cleanApi({ name: 'async', url: base + '/submit', output: { type: 'image' },
    poll: { enabled: true, url: base + '/tasks/{{taskId}}', taskIdPath: 'data.id', statusPath: 'state', resultPath: 'out.url', done: ['succeeded'], failed: ['failed'], interval: 1, timeout: 20 } })
  const polled = await client.call(asyncApi, {}, { onStatus: (s) => states.push(s) })
  assert.equal(polled.type, 'image')
  assert.deepEqual(states, ['running', 'succeeded'])
  await assert.rejects(client.call(cleanApi({ name: 'x', url: base + '/missing' }), {}), /HTTP 404/)
  assert.throws(() => cleanApi({ name: 'x', url: base, poll: { enabled: true, url: base + '/t', taskIdPath: 'id', statusPath: 's', done: ['ok'] } }), /taskId/)
})

test('ComfyUI：分析工作流、绑定输入、提交并下载结果', async (t) => {
  const workflow = {
    3: { class_type: 'KSampler', inputs: { seed: 5, steps: 20, cfg: 7, model: ['4', 0], positive: ['6', 0], negative: ['7', 0] } },
    6: { class_type: 'CLIPTextEncode', _meta: { title: '正向' }, inputs: { text: 'a cat', clip: ['4', 1] } },
    7: { class_type: 'CLIPTextEncode', _meta: { title: 'Negative' }, inputs: { text: 'blurry', clip: ['4', 1] } },
    10: { class_type: 'LoadImage', inputs: { image: 'x.png' } },
    9: { class_type: 'SaveImage', inputs: { images: ['8', 0] } }
  }
  const analysis = analyzeWorkflow(JSON.stringify(workflow))
  assert.equal(analysis.nodeCount, 5)
  const names = analysis.suggestions.map((s) => s.name + ':' + s.type)
  assert.ok(names.includes('prompt:text'))
  assert.ok(names.includes('negative:text'))
  assert.ok(names.includes('image:image'))
  assert.ok(names.includes('seed:seed'))
  assert.throws(() => analyzeWorkflow('{"nodes":[],"links":[]}'), /API/)
  const bound = applyBindings(workflow, [{ name: 'prompt', type: 'text', target: '6.inputs.text' }], { prompt: 'a dog' })
  assert.equal(bound[6].inputs.text, 'a dog')
  assert.equal(workflow[6].inputs.text, 'a cat', '不修改原工作流')
  assert.throws(() => applyBindings(workflow, [{ name: 'x', target: '99.inputs.text' }], { x: 1 }), /不存在/)
  assert.notEqual(randomizeSeeds(structuredClone(workflow))[3].inputs.seed, 5)
  assert.equal(normalizeComfyUrl('http://127.0.0.1:8188/'), 'http://127.0.0.1:8188')

  let submitted
  let historyCalls = 0
  const base = await serve(t, async (req, res) => {
    const url = new URL(req.url, 'http://x')
    if (url.pathname === '/system_stats') return res.end(JSON.stringify({ system: { comfyui_version: '0.9.1' }, devices: [{ name: 'cuda:0 RTX' }] }))
    if (url.pathname === '/prompt') { submitted = JSON.parse(await readBody(req)); return res.end(JSON.stringify({ prompt_id: 'p1', node_errors: {} })) }
    if (url.pathname === '/queue') return res.end(JSON.stringify({ queue_pending: [[0, 'p1']], queue_running: [] }))
    if (url.pathname === '/history/p1') {
      historyCalls++
      return res.end(JSON.stringify(historyCalls < 2 ? {} : { p1: { status: { status_str: 'success', completed: true }, outputs: { 9: { images: [{ filename: 'out.png', subfolder: '', type: 'output' }, { filename: 'tmp.png', type: 'temp' }] } } } }))
    }
    if (url.pathname === '/view') { res.setHeader('content-type', 'image/png'); return res.end(Buffer.from('PNGDATA-' + url.searchParams.get('filename'))) }
    res.statusCode = 404; res.end('{}')
  })
  const comfy = createComfyClient()
  assert.deepEqual(await comfy.check(base), { ok: true, version: '0.9.1', devices: ['cuda:0 RTX'] })
  const progress = []
  const files = await comfy.run(base, bound, { onProgress: (s) => progress.push(s) })
  assert.equal(submitted.prompt[6].inputs.text, 'a dog')
  assert.deepEqual(progress, ['queued:1'])
  assert.deepEqual(files.map((f) => f.filename), ['out.png'], '有正式输出时忽略临时预览')
  await assert.rejects(comfy.check('http://127.0.0.1:1'), /连不上 ComfyUI/)
})

test('数据看板：识别创作者中心数据、B站签名、来源校验与快照', () => {
  const douyin = { aweme_list: [{ aweme_id: '7301', desc: '橘猫打工', create_time: 1765000000, statistics: { play_count: 1200, digg_count: 88, comment_count: 9, share_count: 3, collect_count: 7 }, video: { cover: { url_list: ['https://p3.douyinpic.com/a.jpg'] } } }],
    user: { nickname: '小坤', follower_count: 5000 } }
  const found = extractWorks(douyin)
  assert.equal(found.works.length, 1)
  assert.deepEqual(found.works[0].metrics, { views: 1200, likes: 88, comments: 9, shares: 3, favorites: 7 })
  assert.equal(found.works[0].cover, 'https://p3.douyinpic.com/a.jpg')
  assert.match(found.works[0].publishedAt, /^2025-12/)
  assert.deepEqual(found.account, { name: '小坤', followers: 5000, avatar: '' })
  const xhs = extractWorks({ data: { notes: [{ id: '64ab', display_title: '探店', view_count: '1.2万', likes: 30 }] } })
  assert.equal(xhs.works[0].metrics.views, 12000, '中文单位换算')
  assert.equal(extractWorks({ data: { list: [{ id: 3, count: 5 }] } }).works.length, 0, '不把普通列表当作品')

  assert.equal(wbiSign({ foo: '114', bar: '514', zab: 1919810 }, '7cd084941338484aae1ad9425b84077c', '4932caff0ff746eab6f01bf08b70ac45', 1702204169),
    'bar=514&foo=114&wts=1702204169&zab=1919810&w_rid=8f6f2b5b3d485fe1886cec6a0be8c5d4')

  let saved = null
  const monitor = createMonitor({ read: () => saved, save: (v) => { saved = structuredClone(v) } })
  assert.throws(() => monitor.ingest({ platform: 'douyin', url: 'https://evil.example/aweme', body: douyin }), /不属于/)
  assert.throws(() => monitor.ingest({ platform: 'weibo', url: 'https://weibo.com', body: {} }), /未知/)
  const got = monitor.ingest({ platform: 'douyin', url: 'https://creator.douyin.com/aweme/v1/creator/item/list', body: JSON.stringify(douyin) })
  assert.equal(got.works, 1)
  monitor.ingest({ platform: 'douyin', url: 'https://creator.douyin.com/x', body: { aweme_list: [{ ...douyin.aweme_list[0], statistics: { play_count: 1500 } }] } })
  const summary = monitor.summary()
  assert.equal(summary.platforms.douyin.count, 1)
  assert.equal(summary.platforms.douyin.totals.views, 1500)
  assert.equal(summary.platforms.douyin.totals.likes, 88, '部分字段更新时保留其他指标')
  assert.equal(summary.works[0].history.length, 1, '同一小时只保留一个快照')
  assert.equal(summary.works[0].url, 'https://www.douyin.com/video/7301')
  assert.equal(summary.platforms.douyin.account.followers, 5000)
  const settings = monitor.configure('youtube', { apiKey: 'AIzaSyXXXXXXXX1234', channel: '@me' })
  assert.deepEqual(settings.youtube, { channel: '@me', hasKey: true, keyPreview: '1234' })
  monitor.configure('youtube', { apiKey: '••••1234', channel: '@me' })
  assert.equal(monitor.summary().settings.youtube.hasKey, true)
  monitor.clear('douyin')
  assert.equal(monitor.summary().platforms.douyin.count, 0)
})

test('官方预设推荐模型', () => {
  assert.equal(pickRecommended('text', 'openai', ['gpt-4o', 'gpt-6.2-sol', 'gpt-6.2-astra']), 'gpt-6.2-astra')
  assert.equal(pickRecommended('text', 'anthropic', ['claude-haiku-4-5', 'claude-sonnet-5-20261001']), 'claude-sonnet-5-20261001')
  assert.equal(pickRecommended('text', 'deepseek', ['deepseek-chat']), 'deepseek-chat')
  for (const [kind, entries] of Object.entries(providerGuide)) {
    for (const [id, guide] of Object.entries(entries)) {
      assert.match(guide.keyUrl, /^https:\/\//, kind + '/' + id + ' 需要 Key 获取页')
      assert.match(guide.docs, /^https:\/\//, kind + '/' + id + ' 需要官方文档')
    }
  }
})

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

test('一键接入与节点画布运行（端到端）', { timeout: 30000 }, async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'ikun-graph-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  const provider = await serve(t, async (req, res) => {
    res.setHeader('content-type', 'application/json')
    if (req.headers.authorization !== 'Bearer sk-good-key') { res.statusCode = 401; return res.end('{"error":{"message":"bad key"}}') }
    if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'gpt-4o-mini' }, { id: 'gpt-6.2-astra' }, { id: 'text-embedding-3-small' }] }))
    if (req.url.endsWith('/chat/completions')) {
      const body = JSON.parse(await readBody(req))
      return res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: '扩写：' + body.messages.at(-1).content } }] }))
    }
    res.statusCode = 404; res.end('{}')
  })
  const base = await startServer(t, home)
  const call = async (path, method = 'GET', body) => {
    const response = await fetch(base + '/api' + path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
    const data = await response.json()
    if (!response.ok) throw Object.assign(new Error(data.error || response.status), { status: response.status })
    return data
  }
  const guide = await call('/connections/guide')
  assert.ok(guide.guide.text.openai.keyUrl)
  assert.ok(guide.presets.text.openai.model)
  await assert.rejects(call('/connections/quick', 'POST', { kind: 'text', preset: 'openai', apiKey: '' }), /API Key/)
  await assert.rejects(call('/connections/quick', 'POST', { kind: 'text', preset: 'openai', apiKey: 'sk-bad', baseURL: provider + '/v1' }), /拒绝/)
  const ok = await call('/connections/quick', 'POST', { kind: 'text', preset: 'openai', apiKey: 'sk-good-key', baseURL: provider + '/v1' })
  assert.equal(ok.connection.model, 'gpt-6.2-astra', '按推荐规则选模型')
  assert.equal(ok.isDefault, true)
  const after = await call('/connections/guide')
  assert.equal(after.status.text.openai.configured, true)

  const catalog = await call('/workbench/nodes')
  assert.ok(catalog.defs['image-gen'])
  const canvas = await call('/workbench/canvases', 'POST', { title: '测试' })
  await call('/workbench/canvases/' + canvas.id, 'PUT', {
    nodes: [
      { id: 'node-text1', type: 'text', x: 0, y: 0, w: 300, h: 200, params: { text: '橘猫' } },
      { id: 'node-llm01', type: 'llm', x: 400, y: 0, w: 300, h: 300, params: {} },
      { id: 'node-view1', type: 'preview', x: 800, y: 0, w: 300, h: 300, params: {} },
      { id: 'node-note1', type: 'note', x: 0, y: 300, w: 200, h: 100, text: '备注' }
    ],
    edges: [
      { id: 'edge-1', from: 'node-text1', fromPort: 'text', to: 'node-llm01', toPort: 'prompt' },
      { id: 'edge-2', from: 'node-llm01', fromPort: 'text', to: 'node-view1', toPort: 'value' },
      { id: 'edge-3', from: 'node-text1', fromPort: 'text', to: 'node-view1', toPort: 'nope' }
    ]
  })
  const saved = await call('/workbench/canvases/' + canvas.id)
  assert.equal(saved.edges.length, 2, '丢弃指向不存在端口的连线')
  const waitDone = async () => {
    for (let i = 0; i < 50; i++) {
      const state = await call('/workbench/canvases/' + canvas.id + '/run')
      if (state.run.status !== 'running') return state
      await new Promise((r) => setTimeout(r, 100))
    }
    throw new Error('运行超时')
  }
  await call('/workbench/canvases/' + canvas.id + '/run', 'POST', {})
  const first = await waitDone()
  assert.equal(first.run.status, 'completed', first.run.error)
  assert.equal(first.outputs['node-view1'].output.value.text, '扩写：橘猫')
  await call('/workbench/canvases/' + canvas.id + '/run', 'POST', {})
  const second = await waitDone()
  assert.equal(second.outputs['node-llm01'].status, 'cached')
  await call('/workbench/canvases/' + canvas.id + '/run', 'POST', { nodeIds: ['node-llm01'], forceIds: ['node-llm01'] })
  const third = await waitDone()
  assert.equal(third.outputs['node-llm01'].status, 'done')

  const apiDef = await call('/workbench/apis', 'POST', { name: '回声', url: provider + '/v1/chat/completions', headers: [{ name: 'Authorization', value: 'Bearer sk-good-key' }],
    body: '{"messages":[{"role":"user","content":"{{prompt}}"}]}', output: { type: 'text', path: 'choices.0.message.content' } })
  assert.equal(apiDef.headers[0].value, '••••-key')
  const tested = await call('/workbench/apis/' + apiDef.id + '/test', 'POST', { values: { prompt: '你好' } })
  assert.deepEqual(tested, { type: 'text', text: '扩写：你好' })
  const comfy = await call('/workbench/comfy', 'PUT', { url: 'http://127.0.0.1:1' })
  assert.equal(comfy.ok, false)
  assert.match(comfy.error, /ComfyUI/)
  const monitor = await call('/monitor')
  assert.deepEqual(Object.keys(monitor.platforms), ['douyin', 'xiaohongshu', 'bilibili', 'youtube'])
})
