import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { connect as netConnect, createServer as createNetServer } from 'node:net'
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { APP_DEFAULTS, bypassMatcher, cleanAppSettings, createNetwork, mergeDefaults, parseProxy, parseWindowsProxy } from '../studio-app-settings.mjs'

const entry = fileURLToPath(new URL('../server.mjs', import.meta.url))

async function listen(t, server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise((resolve) => server.close(resolve)))
  return server.address().port
}

test('设置校验：部分更新、范围限制和错误提示', () => {
  const next = cleanAppSettings({ ui: { fontScale: 1.1, sendKey: 'ctrlEnter' }, creative: { models: { image: 'img-1' }, shotCount: 99 } }, APP_DEFAULTS)
  assert.equal(next.ui.fontScale, 1.1)
  assert.equal(next.ui.sendKey, 'ctrlEnter')
  assert.equal(next.ui.startPage, 'chat', '没提交的字段保留原值')
  assert.equal(next.creative.models.image, 'img-1')
  assert.equal(next.creative.models.chat, '')
  assert.equal(next.creative.shotCount, 12)
  assert.equal(cleanAppSettings({ ui: { fontScale: 3, startPage: 'evil' } }, next).ui.fontScale, 1.1, '非法值回退到原值')
  assert.throws(() => cleanAppSettings({ network: { proxyMode: 'custom', proxyUrl: '' } }), /代理地址/)
  assert.throws(() => cleanAppSettings({ network: { proxyMode: 'custom', proxyUrl: 'ftp://x:1' } }), /http、https 和 socks5/)
  assert.throws(() => cleanAppSettings({ editor: { exportDir: 'videos' } }), /绝对路径/)
  assert.equal(cleanAppSettings({ editor: { exportDir: 'D:\\Videos\\ikun', encoder: 'h264_nvenc', fps: 60 } }).editor.encoder, 'h264_nvenc')
  assert.deepEqual(mergeDefaults({ notify: { sound: false } }).notify, { ...APP_DEFAULTS.notify, sound: false })
})

test('代理地址、绕过列表和 Windows 系统代理解析', () => {
  assert.deepEqual(parseProxy('127.0.0.1:7890'), { protocol: 'http:', hostname: '127.0.0.1', port: 7890, username: '', password: '', href: 'http://127.0.0.1:7890' })
  const socks = parseProxy('socks5://me:p%40ss@localhost:7891')
  assert.equal(socks.protocol, 'socks5:')
  assert.equal(socks.password, 'p@ss')
  assert.equal(socks.href, 'socks5://me:****@localhost:7891', '界面上不显示密码')
  assert.throws(() => parseProxy('http://127.0.0.1:7890/path'), /主机和端口/)
  const bypass = bypassMatcher('*.local, 192.168.*, intranet, <local>')
  assert.ok(bypass('localhost'))
  assert.ok(bypass('127.0.0.1'))
  assert.ok(bypass('nas.local'))
  assert.ok(bypass('192.168.1.8'))
  assert.ok(bypass('intranet'))
  assert.ok(bypass('printer'), '<local> 匹配不带点的主机名')
  assert.ok(!bypass('api.openai.com'))
  const reg = `
HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings
    ProxyEnable    REG_DWORD    0x1
    ProxyServer    REG_SZ    127.0.0.1:7890
    ProxyOverride    REG_SZ    localhost;127.*;<local>
`
  assert.deepEqual(parseWindowsProxy(reg), { url: 'http://127.0.0.1:7890', bypass: 'localhost,127.*,<local>' })
  assert.equal(parseWindowsProxy(reg.replace('0x1', '0x0')), null)
  assert.equal(parseWindowsProxy(reg.replace('127.0.0.1:7890', 'http=10.0.0.2:8080;https=10.0.0.2:8443')).url, 'http://10.0.0.2:8443')
  assert.equal(parseWindowsProxy(reg.replace('127.0.0.1:7890', 'socks=127.0.0.1:1080')).url, 'socks5://127.0.0.1:1080')
})

test('全局请求经 HTTP CONNECT 和 SOCKS5 代理转发，本机地址直连', async (t) => {
  const target = await listen(t, createServer((req, res) => res.end('hello ' + req.headers.host)))
  const seen = []
  // HTTP CONNECT 代理：把任意主机名转到本机目标服务
  const httpProxy = createServer()
  httpProxy.on('connect', (req, socket, head) => {
    seen.push('http ' + req.url + ' ' + (req.headers['proxy-authorization'] || ''))
    const upstream = netConnect(target, '127.0.0.1', () => { socket.write('HTTP/1.1 200 Connection Established\r\n\r\n'); upstream.write(head); upstream.pipe(socket); socket.pipe(upstream) })
    upstream.on('error', () => socket.destroy())
  })
  const httpPort = await listen(t, httpProxy)
  // 最小 SOCKS5 代理（无认证）
  const socksProxy = createNetServer((socket) => {
    let stage = 0
    let buffer = Buffer.alloc(0)
    socket.on('data', function onData(chunk) {
      buffer = Buffer.concat([buffer, chunk])
      if (stage === 0 && buffer.length >= 3) { buffer = buffer.subarray(2 + buffer[1]); stage = 1; socket.write(Buffer.from([5, 0])) }
      if (stage === 1 && buffer.length >= 5 && buffer.length >= 7 + buffer[4]) {
        const host = buffer.subarray(5, 5 + buffer[4]).toString()
        const port = buffer.readUInt16BE(5 + buffer[4])
        seen.push('socks ' + host + ':' + port)
        stage = 2
        socket.off('data', onData)
        const upstream = netConnect(target, '127.0.0.1', () => {
          socket.write(Buffer.from([5, 0, 0, 1, 127, 0, 0, 1, 0, 0]))
          upstream.pipe(socket); socket.pipe(upstream)
        })
        upstream.on('error', () => socket.destroy())
      }
    })
  })
  const socksPort = await listen(t, socksProxy)

  const network = createNetwork({ platform: 'linux', env: {} })
  t.after(() => network.apply({ proxyMode: 'off', timeout: 300, connectTimeout: 15 }))
  await network.apply({ proxyMode: 'custom', proxyUrl: 'http://u:p@127.0.0.1:' + httpPort, bypass: '', timeout: 60, connectTimeout: 5 })
  const viaHttp = await (await fetch('http://ikun-target.test:' + target + '/a')).text()
  assert.equal(viaHttp, 'hello ikun-target.test:' + target)
  assert.equal(seen.at(-1), 'http ikun-target.test:' + target + ' Basic ' + Buffer.from('u:p').toString('base64'))
  assert.equal(network.describe().proxy, 'http://u:****@127.0.0.1:' + httpPort)

  const direct = await (await fetch('http://127.0.0.1:' + target + '/b')).text()
  assert.equal(direct, 'hello 127.0.0.1:' + target, '本机地址不走代理')
  assert.equal(seen.length, 1)

  await network.apply({ proxyMode: 'custom', proxyUrl: 'socks5://127.0.0.1:' + socksPort, bypass: '', timeout: 60, connectTimeout: 5 })
  assert.equal(await (await fetch('http://ikun-socks.test:' + target + '/c')).text(), 'hello ikun-socks.test:' + target)
  assert.equal(seen.at(-1), 'socks ikun-socks.test:' + target)

  await network.apply({ proxyMode: 'custom', proxyUrl: 'http://127.0.0.1:1', bypass: '', timeout: 60, connectTimeout: 3 })
  await assert.rejects(fetch('http://ikun-target.test:' + target + '/d'), (error) => /ECONNREFUSED/.test(String(error.cause?.message || error.cause?.code)))

  await network.apply({ proxyMode: 'system', bypass: '', timeout: 300, connectTimeout: 15 })
  assert.equal(network.describe().proxy, '', '没有系统代理时直连')
  const withEnv = createNetwork({ platform: 'linux', env: { HTTPS_PROXY: 'http://127.0.0.1:' + httpPort } })
  await withEnv.apply({ proxyMode: 'system', bypass: '', timeout: 300, connectTimeout: 15 })
  assert.equal(await (await fetch('http://ikun-env.test:' + target + '/e')).text(), 'hello ikun-env.test:' + target, '系统代理也读取 HTTPS_PROXY 环境变量')
  await withEnv.apply({ proxyMode: 'off', timeout: 300, connectTimeout: 15 })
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

test('设置接口：保存、存储清理、备份与恢复、全局提示词和后缀生效', { timeout: 30000 }, async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'ikun-settings-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  const bodies = []
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)])
  const providerPort = await listen(t, createServer(async (req, res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    res.setHeader('content-type', 'application/json')
    if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'gpt-6.2-astra' }, { id: 'gpt-image-2' }] }))
    const body = raw ? JSON.parse(raw) : {}
    bodies.push({ url: req.url, body })
    if (req.url.endsWith('/chat/completions')) return res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'ok' } }] }))
    if (req.url.endsWith('/images/generations')) return res.end(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] }))
    res.statusCode = 404; res.end('{}')
  }))
  const provider = 'http://127.0.0.1:' + providerPort + '/v1'
  await mkdir(join(home, 'data', 'tmp', 'old-work'), { recursive: true })
  await writeFile(join(home, 'data', 'tmp', 'old-work', 'x.bin'), Buffer.alloc(2048))
  const base = await startServer(t, home)
  const call = async (path, method = 'GET', body) => {
    const response = await fetch(base + '/api' + path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
    const data = await response.json()
    if (!response.ok) throw Object.assign(new Error(data.error || response.status), { status: response.status })
    return data
  }
  const initial = await call('/app-settings')
  assert.equal(initial.settings.network.proxyMode, 'off')
  assert.equal(initial.version, JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version)
  await assert.rejects(call('/app-settings', 'PUT', { network: { proxyMode: 'custom', proxyUrl: '' } }), /代理地址/)
  const saved = await call('/app-settings', 'PUT', { creative: { systemPrompt: '你是抖音美食账号的编导。', imageSuffix: '高清，电影感光影' }, ui: { startPage: 'canvas' } })
  assert.equal(saved.settings.ui.startPage, 'canvas')

  const storage = await call('/app-settings/storage')
  assert.equal(storage.sizes.tmp.files, 1)
  assert.ok(storage.total.bytes >= 2048)
  const cleaned = await call('/app-settings/storage/clean', 'POST', { target: 'tmp' })
  assert.deepEqual(cleaned, { cleared: 1, bytes: 2048 })
  await assert.rejects(call('/app-settings/storage/clean', 'POST', { target: 'data' }), /未知/)
  const opened = await call('/app-settings/open-folder', 'POST', { target: 'data' })
  assert.equal(opened.path, join(home, 'data'))
  await assert.rejects(call('/app-settings/open-folder', 'POST', { target: 'exports' }), /导出文件夹/)

  // 全局系统提示词与生图后缀
  await call('/connections/quick', 'POST', { kind: 'text', preset: 'openai', apiKey: 'sk-test', baseURL: provider })
  await call('/connections/quick', 'POST', { kind: 'image', preset: 'openai', apiKey: 'sk-test', baseURL: provider })
  const conv = await call('/studio/conversations', 'POST', {})
  await call('/studio/conversations/' + conv.id + '/send', 'POST', { requestId: 'req-chat-000001', mode: 'chat', text: '写个开头' })
  await call('/studio/conversations/' + conv.id + '/send', 'POST', { requestId: 'req-image-00001', mode: 'image', text: '一碗牛肉面。' })
  for (let i = 0; i < 60 && bodies.length < 2; i++) await new Promise((r) => setTimeout(r, 100))
  const chat = bodies.find((b) => b.url.endsWith('/chat/completions'))
  assert.equal(chat.body.messages[0].role, 'system')
  assert.match(chat.body.messages[0].content, /IKUN Studio 的创作助手/, '普通对话带上「对话即创作」说明')
  assert.ok(chat.body.messages[0].content.endsWith('你是抖音美食账号的编导。'), '全局系统提示词生效')
  const image = bodies.find((b) => b.url.endsWith('/images/generations'))
  assert.equal(image.body.prompt, '一碗牛肉面，高清，电影感光影')

  // 备份与恢复
  const plan = await call('/workbench/plans', 'POST', { title: '牛肉面探店' })
  const canvas = await call('/workbench/canvases', 'POST', { title: '流程' })
  await call('/workbench/apis', 'POST', { name: '回声', url: provider + '/echo', headers: [{ name: 'Authorization', value: 'Bearer sk-secret-1234' }] })
  const backup = await call('/app-settings/backup')
  assert.equal(backup.kind, 'ikun-studio-backup')
  assert.equal(backup.app.creative.imageSuffix, '高清，电影感光影')
  assert.equal(backup.workbench.apis[0].headers[0].value, '', '备份不含密钥')
  assert.ok(!JSON.stringify(backup).includes('sk-secret'))
  await call('/workbench/plans/' + plan.id, 'DELETE')
  await call('/workbench/canvases/' + canvas.id, 'DELETE')
  await call('/app-settings', 'PUT', { creative: { imageSuffix: '' } })
  await assert.rejects(call('/app-settings/restore', 'POST', { backup: { kind: 'other' } }), /不是 IKUN Studio/)
  const restored = await call('/app-settings/restore', 'POST', { backup })
  assert.deepEqual(restored, { settings: true, plans: 1, canvases: 1, apis: 0, library: 0 })
  const after = await call('/workbench')
  assert.ok(after.plans.some((p) => p.id === plan.id && p.title === '牛肉面探店'), '恢复后保留原编号')
  assert.ok(after.canvases.some((c) => c.id === canvas.id))
  assert.equal((await call('/app-settings')).settings.creative.imageSuffix, '高清，电影感光影')
  const again = await call('/app-settings/restore', 'POST', { backup, settings: false })
  assert.deepEqual(again, { settings: false, plans: 0, canvases: 0, apis: 0, library: 0 }, '重复导入会跳过已有内容')
})
