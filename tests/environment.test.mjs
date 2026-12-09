import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createEnvironment, createIconStore, iconCandidates, sniffImage, WINGET_PACKAGES } from '../studio-environment.mjs'

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(120)])
const respond = (body, { status = 200, url = '' } = {}) => {
  const bytes = Buffer.isBuffer(body) ? body : Buffer.from(body)
  return { ok: status < 400, status, url, body: new ReadableStream({ start(c) { c.enqueue(new Uint8Array(bytes)); c.close() } }) }
}

test('图标链接解析与格式识别', () => {
  const html = `<link rel="icon" href="/favicon-32.png" sizes="32x32"><link rel="apple-touch-icon" href="https://cdn.example.com/touch.png">
    <link rel="mask-icon" href="/mask.svg"><link rel="icon" type="image/svg+xml" href="/logo.svg"><link rel="stylesheet" href="/a.css"><link rel="icon" href="http://insecure/x.png">`
  assert.deepEqual(iconCandidates(html, 'https://openai.com/'), ['https://openai.com/logo.svg', 'https://cdn.example.com/touch.png', 'https://openai.com/favicon-32.png'])
  assert.equal(sniffImage(png), 'image/png')
  assert.equal(sniffImage(Buffer.from('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"></svg>')), 'image/svg+xml')
  assert.equal(sniffImage(Buffer.from([0, 0, 1, 0, 1, 0])), 'image/x-icon')
  assert.equal(sniffImage(Buffer.from('<html>not an image</html>')), '')
})

test('图标只取白名单域名，下载后缓存，失败时短期不再重试', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'ikun-icons-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const calls = []
  const fetch = async (url) => {
    calls.push(url)
    if (url === 'https://openai.com/') return respond('<link rel="icon" href="/icon.png">', { url })
    if (url === 'https://openai.com/icon.png') return respond(png)
    if (url === 'https://bilibili.com/') return respond('<html></html>', { url })
    return respond('nope', { status: 404 })
  }
  const store = createIconStore({ dir, fetch })
  await assert.rejects(store.icon('evil.example'), /不支持/)
  await assert.rejects(store.icon('127.0.0.1'), /不支持/)
  const first = await store.icon('openai.com')
  assert.equal(first.mime, 'image/png')
  const again = await createIconStore({ dir, fetch }).icon('openai.com')
  assert.equal(again.bytes.length, png.length)
  assert.equal(calls.filter((u) => u.startsWith('https://openai.com')).length, 2, '第二次读取本地缓存')
  await assert.rejects(store.icon('bilibili.com'), /没有找到图标/)
  const before = calls.length
  await assert.rejects(store.icon('bilibili.com'), /暂不可用/)
  assert.equal(calls.length, before, '失败后不立即重试')
})

test('环境检测与一键安装的边界', async () => {
  const env = createEnvironment({
    platform: 'linux', env: {}, execFile: () => { throw new Error('none') },
    fetch: async () => { throw new Error('offline') },
    ffmpeg: () => ({ available: true, version: '7.1', path: '/usr/bin/ffmpeg', ffprobe: false }), refreshFfmpeg: () => {},
    comfyCheck: async () => ({ ok: false, url: 'http://127.0.0.1:8188' })
  })
  const result = await env.checks()
  const byId = Object.fromEntries(result.items.map((item) => [item.id, item]))
  assert.equal(byId.node.status, 'ok')
  assert.equal(byId.ffmpeg.status, 'warn')
  assert.equal(byId.ffmpeg.detail, 'noFfprobe')
  assert.equal(byId.webview2.status, 'na')
  assert.equal(byId.comfyui.status, 'missing')
  assert.equal(byId.ffmpeg.install, '', '没有 winget 时不提供一键安装')
  assert.throws(() => env.install('ffmpeg'), /只支持 Windows/)
  const win = createEnvironment({ platform: 'win32', env: {}, execFile: () => { throw new Error('no winget') }, ffmpeg: () => ({}), refreshFfmpeg: () => {}, comfyCheck: async () => ({}) })
  assert.throws(() => win.install('calc'), /不支持一键安装/)
  assert.throws(() => win.install('ffmpeg'), /winget/)
  assert.deepEqual(Object.keys(WINGET_PACKAGES), ['ffmpeg', 'webview2', 'node', 'ollama', 'git', 'python', 'blender', 'uv', 'jianying'])
  assert.equal(WINGET_PACKAGES.jianying.id, 'ByteDance.JianyingPro')
})

test('环境检测：插件与 AI 工具', async () => {
  const versions = { python3: 'Python 3.12.4', uv: 'uv 0.9.1', '/opt/blender': 'Blender 4.5.2' }
  const env = createEnvironment({
    platform: 'linux', env: {}, execFile: (file) => { if (versions[file]) return versions[file]; throw new Error('none') },
    fetch: async () => { throw new Error('offline') }, ffmpeg: () => ({}), refreshFfmpeg: () => {}, comfyCheck: async () => ({}),
    plugins: () => ({ detected: { jianyingDrafts: '', blender: '/opt/blender', resolve: false } })
  })
  const byId = Object.fromEntries((await env.checks()).items.map((item) => [item.id, item]))
  assert.equal(byId.python.status, 'warn', '达芬奇脚本需要 3.6–3.11')
  assert.equal(byId.python.detail, 'pythonResolve')
  assert.equal(byId.blender.status, 'ok')
  assert.equal(byId.blender.version, '4.5.2')
  assert.equal(byId.uv.status, 'ok')
  assert.equal(byId.jianying.status, 'missing')
  assert.equal(byId.jianying.detail, 'noDrafts')
  assert.equal(byId.davinci.status, 'na')
  for (const id of ['python', 'blender', 'uv', 'jianying', 'davinci']) assert.equal(byId[id].group, 'plugins')
})
