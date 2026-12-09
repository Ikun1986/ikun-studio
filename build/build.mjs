#!/usr/bin/env node
/**
 * 把 ikun 视频工作台打成单文件 exe（Node SEA）。
 * 用法：node build/build.mjs
 * 产物：dist/runtime/ikun-core.exe（供桌面启动器调用）
 */
import { readFileSync, writeFileSync, copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
const APP_VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version
const VERSION_PARTS = APP_VERSION.split('.').map(Number)
import { createRequire } from 'node:module'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const BUILD = join(ROOT, 'build')
const DIST = join(ROOT, 'dist')
const RUNTIME = join(DIST, 'runtime')
mkdirSync(BUILD, { recursive: true })
mkdirSync(RUNTIME, { recursive: true })

// ---------- 1. server.mjs（ESM）→ main.cjs（CJS + SEA 适配层） ----------
// 本地模块按依赖顺序内联为 IIFE，同一模块只内联一次；node: 内置模块改为 require。
const IMPORT_BLOCK = /^import [\s\S]*?from '[^']+'[ \t]*;?[ \t]*\r?\n/gm
const imports = []
const inlined = new Map()
const moduleOrder = []
const variable = (file) => '__ikun_' + file.replace(/^\.\//, '').replace(/\W/g, '_')
function importLine(line, from) {
  const m = line.match(/^import \{([\s\S]*?)\} from '([^']+)'/m)
  if (!m) throw new Error(`无法解析 import（${from}）: ${line.trim()}`)
  const names = m[1].replace(/\s+/g, ' ').trim().replace(/\b([\w$]+)\s+as\s+([\w$]+)/g, '$1: $2')
  if (m[2].startsWith('./')) {
    inline(m[2])
    return 'const { ' + names + ' } = ' + variable(m[2]) + '\n'
  }
  return `const { ${names} } = require('${m[2]}')\n`
}
function inline(file) {
  if (inlined.has(file)) {
    if (inlined.get(file) === 'pending') throw new Error('本地模块存在循环引用：' + file)
    return
  }
  inlined.set(file, 'pending')
  let source = readFileSync(join(ROOT, file), 'utf8').replace(/\r\n/g, '\n')
  const requires = []
  source = source.replace(IMPORT_BLOCK, (line) => { requires.push(importLine(line, file)); return '' })
  if (/^import /m.test(source)) throw new Error('还有未处理的 import 语句：' + file)
  const names = [...source.matchAll(/^export (?:async\s+)?(?:function\*?|const|let|class)\s+([A-Za-z_$][\w$]*)/gm)].map((match) => match[1])
  moduleOrder.push('const ' + variable(file) + ' = (() => {\n' + requires.join('') + source.replace(/^export /gm, '') + '\nreturn { ' + names.join(', ') + ' }\n})()\n')
  inlined.set(file, 'done')
}
let src = readFileSync(join(ROOT, 'server.mjs'), 'utf8').replace(/\r\n/g, '\n')
const serverImports = []
src = src.replace(IMPORT_BLOCK, (line) => {
  const m = line.match(/^import \{([\s\S]*?)\} from '([^']+)'/m)
  if (!m) throw new Error(`无法解析 import: ${line.trim()}`)
  if (m[2].startsWith('./')) serverImports.push(importLine(line, 'server.mjs'))
  else imports.push(importLine(line, 'server.mjs').trim())
  return ''
})
if (/^import /m.test(src)) throw new Error('还有未处理的 import 语句')
const localModules = [...moduleOrder, ...serverImports]

// 内嵌后端位于 dist/runtime，便携版以 dist 为程序根目录。
const sourceRoot = "const ROOT = dirname(fileURLToPath(import.meta.url))"
if (!src.includes(sourceRoot)) throw new Error('找不到后端的程序根目录声明')
src = src.replace(
  sourceRoot,
  `const IS_SEA = (() => { try { return require('node:sea').isSea() } catch { return false } })()
const seajson = (() => { try { return require('node:sea') } catch { return undefined } })()
const CORE_DIR = dirname(process.execPath)
const ROOT = IS_SEA ? (basename(CORE_DIR).toLowerCase() === 'runtime' ? dirname(CORE_DIR) : CORE_DIR) : __dirname`
)

// 静态文件：SEA 下从内嵌资源读，否则读磁盘
const staticEntry = `function serveStatic(req, res, pathname) {
  const target = pathname === '/' ? '/index.html' : pathname
  const filePath = resolve(join(PUBLIC, target))`
if (!src.includes(staticEntry)) throw new Error('找不到静态资源入口，无法内嵌桌面界面')
src = src.replace(
  staticEntry,
  `function serveStatic(req, res, pathname) {
  const target = pathname === '/' ? '/index.html' : pathname
  if (IS_SEA) {
    let data
    try { data = seajson.getAsset('public' + target) } catch {
      return json(res, 404, { error: '文件不存在' })
    }
    const buf = Buffer.from(data.buffer ?? data, data.byteOffset ?? 0, data.byteLength ?? undefined)
    res.writeHead(200, {
      'content-type': MIME[extname(target).toLowerCase()] || 'application/octet-stream',
      'content-length': buf.length
    })
    return res.end(buf)
  }
  const filePath = resolve(join(PUBLIC, target))`
)

// 启动段：直接用 server.mjs 末尾的自启逻辑（桌面壳会设置 IKUN_NO_OPEN=1，不会再拉浏览器）
if (!src.includes('if (!process.env.IKUN_EMBEDDED)')) throw new Error('server.mjs 末尾的自启段没找到')

// CJS 产物不能有 ESM 的 export 关键字（SEA 以 CJS 方式执行，否则 SyntaxError: Unexpected token 'export'）
src = src.replace(/^export /gm, '')
if (/^export /m.test(src)) throw new Error('还有未处理的 export 语句')

if (!src.includes('IS_SEA')) throw new Error('SEA 补丁未生效')

const header = `#!/usr/bin/env node
'use strict'
// 由 build/build.mjs 自动生成，不要手改。
${imports.join('\n')}
`
src = header + localModules.join('\n') + src.replace(/^#!.*\n/, '')
writeFileSync(join(BUILD, 'main.cjs'), src, 'utf8')
execFileSync(process.execPath, ['--check', join(BUILD, 'main.cjs')], { stdio: 'inherit', windowsHide: true })
console.log('[1/6] main.cjs 生成并通过语法检查')
if (process.argv.includes('--bundle-only')) process.exit(0)

// ---------- 2. SEA 配置 ----------
const seaConfig = {
  main: join(BUILD, 'main.cjs'),
  output: join(BUILD, 'sea-prep.blob'),
  disableExperimentalSEAWarning: true,
  useSnapshot: false,
  useCodeCache: false,
  assets: Object.fromEntries(readdirSync(join(ROOT, 'public'), { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(html|js|css|png|ico)$/i.test(entry.name))
    .map(({ name }) => ['public/' + name, join(ROOT, 'public', name)]))
}
writeFileSync(join(BUILD, 'sea-config.json'), JSON.stringify(seaConfig, null, 2), 'utf8')
console.log('[2/6] sea-config.json 写好')

// ---------- 3. 生成 blob ----------
execFileSync(process.execPath, ['--experimental-sea-config', join(BUILD, 'sea-config.json')], { stdio: 'inherit', cwd: BUILD })
console.log('[3/6] sea-prep.blob 生成完成')

// ---------- 4. 复制 node.exe ----------
const exe = join(RUNTIME, 'ikun-core.exe')
copyFileSync(process.execPath, exe)
console.log('[4/6] 运行时已嵌入 →', exe)


// ---------- 5. 写入 exe 图标与版本信息（resedit，纯 JS 改 PE 资源） ----------
// 必须在注入前做：postject 把 SEA blob 作为 PE 资源塞进 .rsrc，先写图标再注入更安全
const resedit = createRequire(import.meta.url)('resedit')
const iconPath = join(BUILD, 'icon.ico')
if (existsSync(iconPath)) {
  const execFile = resedit.NtExecutable.from(readFileSync(exe), { ignoreCert: true })
  const res = resedit.NtExecutableResource.from(execFile)
  const iconFile = resedit.Data.IconFile.from(readFileSync(iconPath))
  resedit.Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    1,
    1033,
    iconFile.icons.map((item) => item.data)
  )
  const version = {
    FileDescription: 'IKUN Studio',
    ProductName: 'IKUN Studio',
    CompanyName: 'ikun',
    LegalCopyright: 'ikun',
    FileVersion: APP_VERSION + '.0',
    ProductVersion: APP_VERSION + '.0',
    OriginalFilename: 'ikun-core.exe',
    InternalName: 'ikun'
  }
  const versionEntries = resedit.Resource.VersionInfo.fromEntries(res.entries)
  const vi = versionEntries.length > 0 ? versionEntries[0] : resedit.Resource.VersionInfo.createEmpty()
  vi.setFileVersion(VERSION_PARTS[0], VERSION_PARTS[1], VERSION_PARTS[2], 0, 1033)
  vi.setProductVersion(VERSION_PARTS[0], VERSION_PARTS[1], VERSION_PARTS[2], 0, 1033)
  vi.setStringValues({ lang: 1033, codepage: 1200 }, version)
  vi.outputToResourceEntries(res.entries)
  res.outputResource(execFile)
  writeFileSync(exe, Buffer.from(execFile.generate()))
  console.log('[5/6] 图标与版本信息写入完成')
} else {
  console.log('[5/6] 跳过（缺 build/icon.ico）')
}

// ---------- 6. 注入 blob（postject） ----------
// 用 postject 的编程接口注入（走 npx/cmd 时 LIEF 读不到文件，会让构建不可复现）
const { inject } = createRequire(import.meta.url)('postject')
const blob = readFileSync(join(BUILD, 'sea-prep.blob'))
await inject(exe, 'NODE_SEA_BLOB', blob, {
  sentinelFuse: 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2'
})
console.log('[6/6] 注入完成 →', exe)
console.log('完成。产物：', exe)
