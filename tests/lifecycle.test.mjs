// 防卡死：界面版本标记和 package.json 一致；新代码检查能发现语法错误和缺少的导出；代码时间戳
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { codeStamp, preflight } from '../studio-lifecycle.mjs'

const read = (name) => readFileSync(new URL('../' + name, import.meta.url), 'utf8')

test('界面里的版本号和 package.json、后端一致（用来发现旧后台）', () => {
  const version = JSON.parse(read('package.json')).version
  assert.match(read('public/index.html'), new RegExp('<meta name="ikun-version" content="' + version.replace(/\./g, '\\.') + '">'))
  assert.match(read('server.mjs'), new RegExp("const APP_VERSION_TEXT = '" + version.replace(/\./g, '\\.') + "'"))
})

test('新代码检查：语法错误、缺少导出都会拦下，正常代码通过', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'ikun-life-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  await writeFile(join(dir, 'a.mjs'), 'export const one = 1\nexport function two() { return 2 }\n')
  await writeFile(join(dir, 'server.mjs'), "import { readFileSync } from 'node:fs'\nimport { one, two as twice } from './a.mjs'\nconsole.log(one, twice, readFileSync)\n")
  assert.equal(await preflight(dir), '')
  assert.ok(codeStamp(dir) > 0)
  await writeFile(join(dir, 'server.mjs'), "import { one, three } from './a.mjs'\n")
  assert.match(await preflight(dir), /缺少导出 three/)
  await writeFile(join(dir, 'a.mjs'), 'export const one = (\n')
  assert.match(await preflight(dir), /a\.mjs/)
})

test('真实项目的代码能通过检查', async () => {
  assert.equal(await preflight(fileURLToPath(new URL('..', import.meta.url))), '')
})

test('设置页和流水线在接口失败时不会反复请求（防止旧后台导致界面卡死）', () => {
  for (const file of ['public/wb-budget.js', 'public/wb-pipelines.js']) {
    const source = read(file)
    assert.ok(!/if \(!\w+\.data\) \{ void load\w*\(\);/.test(source), file + ' 不能在渲染里无条件重新请求')
  }
})
