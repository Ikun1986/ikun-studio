// 2.7 界面外壳：导航轨、命令面板、主题色迁移的静态检查（不启动浏览器）
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { ACCENTS, APP_DEFAULTS, START_PAGES, cleanAppSettings, mergeDefaults } from '../studio-app-settings.mjs'

const file = (name) => readFileSync(new URL('../public/' + name, import.meta.url), 'utf8')

test('侧栏覆盖所有页面，视窗有三个页签，关键元素都在', () => {
  const html = file('index.html')
  const side = html.slice(html.indexOf('<aside class="sidebar"'), html.indexOf('</aside>'))
  for (const page of [...START_PAGES, 'connect', 'apis', 'mcp', 'skills', 'agents', 'settings']) assert.match(side, new RegExp('data-page="' + page + '"'), page + ' 应在侧栏里')
  for (const id of ['jobCount', 'serviceStatus', 'newChat', 'cmdkOpen', 'historyQuery', 'historyList', 'showArchived', 'toggleSidebar', 'expandSidebar', 'sectionTitle', 'currentTitle', 'renameChat',
    'toggleProperties', 'jobPill', 'cmdk', 'cmdkInput', 'cmdkList', 'composerWrap', 'paneProcess', 'paneFiles', 'propertyBody', 'themeToggle']) {
    assert.match(html, new RegExp('id="' + id + '"'), '缺少 #' + id)
  }
  for (const pane of ['process', 'files', 'params']) assert.match(html, new RegExp('data-pane="' + pane + '"'))
  assert.ok(html.indexOf('/palette.js') > html.indexOf('/wb-settings.js'), '命令面板脚本在功能模块之后加载')
  assert.ok(html.indexOf('/pane.js') > html.indexOf('/palette.js'), '视窗脚本最后加载')
})

test('导航轨与命令面板文案都有中英两种', () => {
  const sandbox = { IKUN_I18N: {}, globalThis: {} }
  vm.runInNewContext(file('i18n.js').replace(/^const IKUN_I18N =/m, 'IKUN_I18N ='), sandbox)
  const palette = file('palette.js')
  const pane = file('pane.js')
  const block = palette.slice(palette.indexOf('Object.assign(IKUN_I18N, {') + 'Object.assign(IKUN_I18N, '.length, palette.indexOf('});') + 1)
  Object.assign(sandbox.IKUN_I18N, vm.runInNewContext('(' + block + ')'))
  const paneBlock = pane.slice(pane.indexOf('Object.assign(IKUN_I18N, {') + 'Object.assign(IKUN_I18N, '.length, pane.indexOf('});') + 1)
  Object.assign(sandbox.IKUN_I18N, vm.runInNewContext('(' + paneBlock + ')'))
  const html = file('index.html')
  const keys = [...html.matchAll(/data-(?:i18n|label|placeholder)="([\w-]+)"/g)].map((m) => m[1])
  const known = new Set([...Object.keys(sandbox.IKUN_I18N), ...[...file('wb-core.js').matchAll(/^\s+(\w+): \[/gm)].map((m) => m[1]), ...[...file('wb-core.js').matchAll(/(\w+): \['/g)].map((m) => m[1]), ...[...file('wb-connect.js').matchAll(/(\w+): \['/g)].map((m) => m[1]), ...[...file('wb-monitor.js').matchAll(/(\w+): \['/g)].map((m) => m[1])])
  const missing = [...new Set(keys)].filter((key) => !known.has(key))
  assert.deepEqual(missing, [], '这些界面文案没有翻译')
  for (const [key, pair] of Object.entries(sandbox.IKUN_I18N).filter(([k]) => /^(pane|cmdk|home)/.test(k))) assert.equal(pair.length, 2, key)
})

test('默认主题色为墨黑，旧版自动保存的海蓝和球场橙随之迁移，手动选择的保留', () => {
  assert.equal(ACCENTS[0], 'ink')
  assert.equal(APP_DEFAULTS.ui.accent, 'ink')
  assert.equal(mergeDefaults({ ui: { accent: 'blue' } }).ui.accent, 'ink', '2.6 默认值迁移')
  assert.equal(mergeDefaults({ ui: { accent: 'court' } }).ui.accent, 'ink', '2.7 默认值迁移')
  const picked = cleanAppSettings({ ui: { accent: 'court' } }, APP_DEFAULTS)
  assert.equal(picked.ui.accent, 'court')
  assert.equal(picked.ui.accentPicked, true)
  assert.equal(mergeDefaults(picked).ui.accent, 'court', '用户手动选的颜色不被覆盖')
  assert.equal(cleanAppSettings({ ui: { fontScale: 1.1 } }, picked).ui.accent, 'court', '保存其他设置不影响主题色')
})

test('样式表里没有残留的旧导航类名，主按钮用主题色配对比字', () => {
  const css = file('studio.css')
  assert.doesNotMatch(css, /\.nav-heading|\.rail-item|\.more-menu|\.brand \{/)
  assert.match(css, /--on-accent: light-dark\(#ffffff, #151517\)/)
  assert.match(css, /\.button\.primary \{[^}]*color: var\(--on-accent\)/)
})
