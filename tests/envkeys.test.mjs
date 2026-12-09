import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm, mkdir, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const entry = fileURLToPath(new URL('../server.mjs', import.meta.url))
const picture = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXioAAAAASUVORK5CYII=', 'base64')
// Small MP4 container header for the download/range test, without codec data.
const clip = Buffer.from('00000018667479706d703432000000006d70343269736f6d', 'hex')

async function startWorkbench(t, home, extraEnv = {}) {
  const child = spawn(process.execPath, [entry], {
    windowsHide: true,
    env: { ...process.env, IKUN_HOME: home, IKUN_CONFIG_DIR: home + '/config', IKUN_WORKSPACE: home, IKUN_SKILLS_DIRS: '', IKUN_HOST: '127.0.0.1',
      IKUN_PORT: '0', IKUN_NO_OPEN: '1', IKUN_EMBEDDED: '', ...extraEnv, IKUN_API_KEY: '', IKUN_IMAGE_API_KEY: '', KLING_API_KEY: '' }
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




import { createEnvKeys, parseDotEnv, parseRegQuery, dotEnvExample, ENV_KEYS } from '../studio-env-keys.mjs'

test('环境变量凭据：官方变量名、.env、注册表、打码', async (t) => {
  assert.deepEqual(parseDotEnv('# 注释\nexport OPENAI_API_KEY="sk-abc"\nARK_API_KEY=ark-123 # 方舟\nBAD LINE\n'), { OPENAI_API_KEY: 'sk-abc', ARK_API_KEY: 'ark-123' })
  assert.deepEqual(parseRegQuery('\r\nHKEY_CURRENT_USER\\Environment\r\n    DASHSCOPE_API_KEY    REG_SZ    sk-example-mock-fixture-2\r\n    Path    REG_EXPAND_SZ    C:\\x\r\n'),
    { DASHSCOPE_API_KEY: 'sk-example-mock-fixture-2', Path: 'C:\\x' })
  assert.deepEqual(ENV_KEYS.text.zhipu.key, ['ZAI_API_KEY', 'ZHIPUAI_API_KEY'])
  const dir = await mkdtemp(join(tmpdir(), 'ikun-envkeys-'))
  t.after?.(() => rm(dir, { recursive: true, force: true }))
  await writeFile(join(dir, '.env'), 'MOONSHOT_API_KEY=sk-moon-1234567890\nOPENAI_API_KEY=sk-example-mock-fixture-3\n')
  const keys = createEnvKeys({
    platform: 'win32', dirs: [dir],
    env: { OPENAI_API_KEY: 'sk-example-mock-fixture-4-1234', ZHIPUAI_API_KEY: 'zhipu.secretsecret', KLING_ACCESS_KEY: 'ak-12345678', KLING_SECRET_KEY: 'sk-12345678', OLLAMA_HOST: '0.0.0.0:11434', GEMINI_API_KEY: 'short' },
    execFile: (file, args) => args[1] === 'HKCU\\Environment' ? '    DASHSCOPE_API_KEY    REG_SZ    sk-example-mock-fixture-2\r\n' : ''
  })
  const items = keys.scan()
  const find = (kind, preset) => items.find((item) => item.kind === kind && item.preset === preset)
  assert.equal(find('text', 'openai').origin, 'process', '进程环境变量优先于 .env')
  assert.equal(find('text', 'openai').preview, 'sk-••••1234')
  assert.equal(find('text', 'zhipu').variables[0], 'ZHIPUAI_API_KEY', '兼容旧变量名')
  assert.equal(find('text', 'moonshot').origin, join(dir, '.env'))
  assert.equal(find('text', 'qwen-text').origin, 'user', '读到 setx 设置的用户环境变量')
  assert.ok(find('video', 'wan-i2v') && find('image', 'qwen'), '同一个百炼 Key 用于多个预设')
  assert.ok(find('video', 'kling-cn').jwt)
  assert.equal(find('text', 'gemini'), undefined, '太短的值不当成 Key')
  assert.ok(!JSON.stringify(items).includes('abcdefgh1234'), '检测结果不含完整密钥')
  assert.equal(keys.credentials('text', 'ollama').baseURL, 'http://127.0.0.1:11434/v1')
  assert.deepEqual(keys.credentials('video', 'kling-cn'), { accessKey: 'ak-12345678', apiSecret: 'sk-12345678' })
  assert.match(dotEnvExample(), /# DASHSCOPE_API_KEY=/)
})

test('环境变量凭据：一键导入为连接', { timeout: 30000 }, async (t) => {
  const temp = resolve(tmpdir())
  const home = await mkdtemp(join(temp, 'ikun-envimport-'))
  t.after(async () => { await rm(home, { recursive: true, force: true }) })
  const provider = createServer((req, res) => {
    res.setHeader('content-type', 'application/json')
    if (req.headers.authorization !== 'Bearer sk-example-mock-fixture-5-5678') { res.statusCode = 401; return res.end('{"error":{"message":"bad key"}}') }
    if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'gpt-6.2-astra' }] }))
    res.statusCode = 404; res.end('{}')
  })
  provider.listen(0, '127.0.0.1')
  await once(provider, 'listening')
  t.after(() => new Promise((done) => provider.close(done)))
  const app = await startWorkbench(t, home, { OPENAI_API_KEY: 'sk-example-mock-fixture-5-5678', OPENAI_BASE_URL: 'http://127.0.0.1:' + provider.address().port + '/v1' })
  const call = (path, method = 'GET', body) => api(app.origin, '/api' + path, { method, body })
  const before = await call('/connections/env')
  const openai = before.items.find((item) => item.kind === 'text' && item.preset === 'openai')
  assert.deepEqual(openai.variables, ['OPENAI_API_KEY', 'OPENAI_BASE_URL'])
  assert.equal(openai.connected, false)
  assert.ok(!JSON.stringify(before).includes('sk-example-mock-fixture-5-5678'))
  const result = await call('/connections/env/import', 'POST', { items: [{ kind: 'text', preset: 'openai' }] })
  assert.equal(result.imported, 1)
  assert.equal(result.results[0].model, 'gpt-6.2-astra')
  const after = await call('/connections/env')
  assert.equal(after.items.find((item) => item.kind === 'text' && item.preset === 'openai').connected, true)
  const settings = await call('/settings')
  assert.ok(settings.connections.text.some((conf) => conf.preset === 'openai' && conf.apiKey === '••••5678'))
  const example = await call('/connections/env/example', 'POST')
  assert.match(await readFile(example.path, 'utf8'), /OPENAI_API_KEY=/)
})

test('配置目录：模型环境变量与应用设置报告同一组路径', { timeout: 30000 }, async (t) => {
  const home = await mkdtemp(join(resolve(tmpdir()), 'ikun-env-layout-'))
  let app
  t.after(async () => {
    await app?.stop()
    await rm(home, { recursive: true, force: true })
  })

  const config = join(home, 'config')
  const envFile = join(config, '.env')
  const envLocalFile = join(config, '.env.local')
  const examplePath = join(config, '.env.example')
  const base = 'BAICHUAN_API_KEY=sk-fixture-base-1234' + '\n'
  const local = 'BAICHUAN_API_KEY=sk-example-mock-fixture-6-5678' + '\n'
  await mkdir(config)
  await writeFile(envFile, base)
  await writeFile(envLocalFile, local)

  app = await startWorkbench(t, home, {
    BAICHUAN_API_KEY: '', IKUN_GATEWAY_URL: '', IKUN_GATEWAY_IMAGE_URL: '',
    IKUN_NO_SELF_UPDATE: '1', PATH: config
  })
  const call = (path, method = 'GET') => api(app.origin, '/api' + path, { method })
  const baichuan = (payload) => payload.items.find((item) => item.kind === 'text' && item.preset === 'baichuan')

  const first = await call('/connections/env')
  assert.equal(first.envFile, envFile)
  assert.equal(first.envLocalFile, envLocalFile)
  assert.equal(first.examplePath, examplePath)
  assert.equal(baichuan(first)?.origin, envLocalFile)
  assert.equal(baichuan(first)?.preview, 'sk-••••5678')
  assert.ok(!JSON.stringify(first).includes('sk-example-mock-fixture-6-5678'))

  const updatedLocal = 'BAICHUAN_API_KEY=sk-example-mock-fixture-7-9012' + '\n'
  await writeFile(envLocalFile, updatedLocal)
  const second = await call('/connections/env')
  assert.equal(baichuan(second)?.origin, envLocalFile)
  assert.equal(baichuan(second)?.preview, 'sk-••••9012')

  const example = await call('/connections/env/example', 'POST')
  assert.equal(example.path, examplePath)
  assert.match(await readFile(examplePath, 'utf8'), /^# BAICHUAN_API_KEY=$/m)
  assert.equal(await readFile(envFile, 'utf8'), base)
  assert.equal(await readFile(envLocalFile, 'utf8'), updatedLocal)

  const { paths } = await call('/app-settings')
  assert.equal(paths.config, config)
  assert.equal(paths.envFile, envFile)
  assert.equal(paths.envLocalFile, envLocalFile)
  assert.equal(paths.envExampleFile, examplePath)
})
