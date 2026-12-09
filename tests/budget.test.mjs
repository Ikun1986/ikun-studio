// 预算与费用：单价匹配、预估、单次确认（409）、月度上限拦截（402）、记账与汇总
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { writeFileSync, renameSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { cleanBudget, createBudget, estimateCost, matchModel } from '../studio-budget.mjs'

const writeJson = (file, value) => { writeFileSync(file + '.tmp', JSON.stringify(value)); renameSync(file + '.tmp', file) }

test('单价规则：通配匹配、按单位计算、非法值规整', () => {
  assert.ok(matchModel('kling-*', 'Kling-V2.5-turbo'))
  assert.ok(matchModel('*seedance*', 'doubao-seedance-1-pro'))
  assert.ok(!matchModel('kling-*', 'wan2.5'))
  const s = cleanBudget({ mode: 'bogus', monthlyLimit: -3, prices: [
    { match: 'kling-*', kind: 'video', unit: 'second', price: 0.5 },
    { match: 'flux*', kind: 'image', unit: 'minute', price: 0.2 },
    { match: '', kind: 'image', price: 9 }
  ] })
  assert.equal(s.mode, 'warn')
  assert.equal(s.monthlyLimit, 0)
  assert.equal(s.prices.length, 2)
  assert.equal(s.prices[1].unit, 'image', '图片不支持按分钟，回到默认单位')
  assert.deepEqual(estimateCost(s, { kind: 'video', model: 'kling-v2', duration: 10 }), { amount: 5, units: 10, unit: 'second', rule: 'kling-*' })
  assert.equal(estimateCost(s, { kind: 'image', model: 'flux-dev', n: 3 }).amount, 0.6)
  assert.equal(estimateCost(s, { kind: 'image', model: 'other' }), null)
})

test('createBudget：确认、拦截、记账、跨月', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'ikun-budget-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  let clock = new Date('2026-12-09T10:00:00')
  const budget = createBudget({ settingsFile: join(dir, 'budget.json'), ledgerFile: join(dir, 'ledger.json'), writeJson, now: () => clock })
  budget.save({ mode: 'cap', monthlyLimit: 3, approvalOver: 1, prices: [{ match: 'img', kind: 'image', unit: 'image', price: 0.6 }] })
  assert.match(readFileSync(join(dir, 'budget.json'), 'utf8'), /_说明/)
  assert.equal(budget.check({ kind: 'image', model: 'img', n: 1 }).estimate.amount, 0.6)
  assert.throws(() => budget.check({ kind: 'image', model: 'img', n: 2 }), (error) => error.code === 409 && error.details.budget.needsApproval)
  assert.ok(budget.check({ kind: 'image', model: 'img', n: 2, approved: true }))
  for (let i = 0; i < 5; i++) budget.record({ kind: 'image', model: 'img', n: 1 })
  assert.equal(budget.summary().spent, 3)
  assert.throws(() => budget.check({ kind: 'image', model: 'img', n: 1 }), (error) => error.code === 402)
  budget.save({ mode: 'warn' })
  assert.match(budget.check({ kind: 'image', model: 'img', n: 1 }).warning, /超过预算/)
  clock = new Date('2027-01-02T10:00:00')
  assert.equal(budget.summary().spent, 0, '新的月份从 0 开始')
  assert.equal(budget.summary().months.length, 1)
  budget.save({ mode: 'off' })
  assert.equal(budget.record({ kind: 'image', model: 'img' }), null, '关闭时不记账')
})

const entry = fileURLToPath(new URL('../server.mjs', import.meta.url))
async function boot(t, home) {
  const child = spawn(process.execPath, [...process.execArgv, entry], { windowsHide: true,
    env: { ...process.env, IKUN_HOME: home, IKUN_CONFIG_DIR: join(home, 'config'), IKUN_WORKSPACE: home, IKUN_SKILLS_DIRS: '', IKUN_PORT: '0', IKUN_NO_OPEN: '1', IKUN_EMBEDDED: '', IKUN_API_KEY: '' } })
  const closed = once(child, 'close')
  t.after(async () => { if (child.exitCode === null) child.kill(); await closed })
  let output = ''
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('启动超时：' + output)), 8000)
    child.stderr.setEncoding('utf8').on('data', (chunk) => { output += chunk })
    child.stdout.setEncoding('utf8').on('data', (chunk) => { output += chunk; const m = /http:\/\/127\.0\.0\.1:\d+/.exec(output); if (m) { clearTimeout(timer); resolve(m[0]) } })
  })
}

test('发送生图：预估超过单次确认金额返回 409 和费用明细；月度上限拦截返回 402', { timeout: 20000 }, async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'ikun-budget-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  const base = await boot(t, home)
  const call = async (path, method = 'GET', body) => {
    const response = await fetch(base + '/api' + path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
    return { status: response.status, data: await response.json() }
  }
  const put = await call('/budget', 'PUT', { mode: 'warn', approvalOver: 0.1, prices: [{ match: 'Kwai-*', kind: 'image', unit: 'image', price: 0.5 }] })
  assert.equal(put.status, 200)
  assert.equal(put.data.settings.prices.length, 1)
  const estimate = await call('/budget/estimate', 'POST', { kind: 'image', parameters: { n: 2 } })
  assert.equal(estimate.data.amount, 1)
  const conv = (await call('/studio/conversations', 'POST', { title: '预算' })).data
  const id = (conv.conversation || conv).id
  const send = await call('/studio/conversations/' + id + '/send', 'POST', { mode: 'image', text: '一只猫', requestId: 'r1' })
  assert.equal(send.status, 409)
  assert.equal(send.data.details.budget.needsApproval, true)
  assert.equal(send.data.details.budget.estimate, 0.5)
  await call('/budget', 'PUT', { mode: 'cap', monthlyLimit: 0.2 })
  const blocked = await call('/studio/conversations/' + id + '/send', 'POST', { mode: 'image', text: '一只猫', requestId: 'r2', budgetApproved: true })
  assert.equal(blocked.status, 402)
  assert.match(blocked.data.error, /本月预算不够/)
})
