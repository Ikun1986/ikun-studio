// 预算与费用：按模型单价预估每次生成的费用，超过单次阈值要确认，月度上限可以只提醒或直接拦截，并记一本账。
// 模式参照 OpenMontage 的 budget：observe 只记账，warn 记账并提醒，cap 超过月度上限时拦截。
// 设置放在 config/budget.json（可以手动编辑），账本放在 data/budget-ledger.json。
import { existsSync, readFileSync } from 'node:fs'

export const BUDGET_MODES = ['off', 'observe', 'warn', 'cap']
export const BUDGET_UNITS = { image: ['image', 'call'], video: ['second', 'clip'], text: ['call'], audio: ['call', 'minute', 'kchar'] }
const KINDS = Object.keys(BUDGET_UNITS)
const LEDGER_LIMIT = 5000

export const DEFAULT_BUDGET = {
  mode: 'warn',
  currency: 'CNY',
  monthlyLimit: 0,
  approvalOver: 0,
  blockUnpriced: false,
  prices: []
}

const money = (value) => Math.round(Number(value) * 10000) / 10000
const num = (value, fallback = 0) => Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : fallback

/** 规整设置：非法值回到默认，单价规则最多 200 条。 */
export function cleanBudget(input = {}) {
  const prices = (Array.isArray(input.prices) ? input.prices : []).slice(0, 200).map((rule) => {
    const kind = KINDS.includes(rule?.kind) ? rule.kind : 'image'
    const unit = BUDGET_UNITS[kind].includes(rule?.unit) ? rule.unit : BUDGET_UNITS[kind][0]
    return { match: String(rule?.match || '').trim().slice(0, 200), kind, unit, price: money(num(rule?.price)), note: String(rule?.note || '').trim().slice(0, 200) }
  }).filter((rule) => rule.match)
  return {
    mode: BUDGET_MODES.includes(input.mode) ? input.mode : DEFAULT_BUDGET.mode,
    currency: String(input.currency || DEFAULT_BUDGET.currency).trim().slice(0, 8) || 'CNY',
    monthlyLimit: money(num(input.monthlyLimit)),
    approvalOver: money(num(input.approvalOver)),
    blockUnpriced: input.blockUnpriced === true,
    prices
  }
}

/** 模型名匹配：* 通配，不区分大小写。 */
export function matchModel(pattern, model) {
  const source = String(pattern).trim().toLowerCase().split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')
  return new RegExp('^' + source + '$').test(String(model || '').toLowerCase())
}

/** 按规则估算一次调用的费用。返回 { amount, units, unit, rule } 或 null（没有匹配的单价）。 */
export function estimateCost(settings, { kind, model, n = 1, duration = 0, minutes = 0, chars = 0 }) {
  const rule = settings.prices.find((item) => item.kind === kind && matchModel(item.match, model))
  if (!rule) return null
  const units = rule.unit === 'image' ? Math.max(1, Number(n) || 1)
    : rule.unit === 'second' ? Math.max(1, Number(duration) || 5)
      : rule.unit === 'minute' ? Math.max(0.01, Number(minutes) || 1)
        : rule.unit === 'kchar' ? Math.max(0.001, (Number(chars) || 0) / 1000)
          : 1
  return { amount: money(units * rule.price), units: money(units), unit: rule.unit, rule: rule.match }
}

const monthKey = (date = new Date()) => date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0')

export function budgetError(message, code, details) {
  return Object.assign(new Error(message), { code, details })
}

/**
 * 预算服务。readSettings/writeSettings 读写 config/budget.json，ledgerFile 是账本。
 * writeJson(file, value) 由调用方提供（原子写入）。
 */
export function createBudget({ settingsFile, ledgerFile, writeJson, now = () => new Date() }) {
  const readJson = (file, fallback) => { try { return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8').replace(/^﻿/, '')) : fallback } catch { return fallback } }
  let cachedSettings = null
  let cachedMtime = ''
  function settings() {
    // 文件可能被手动改过：每次按内容重新规整（文件很小）
    const raw = readJson(settingsFile, null)
    const stamp = JSON.stringify(raw)
    if (stamp !== cachedMtime) { cachedSettings = cleanBudget(raw || DEFAULT_BUDGET); cachedMtime = stamp }
    return cachedSettings
  }
  function save(input) {
    const clean = cleanBudget({ ...settings(), ...input })
    writeJson(settingsFile, { ...clean, _说明: '预算设置。mode：off 关闭 / observe 只记账 / warn 超额提醒 / cap 超过月度上限拦截。approvalOver：单次预估超过这个金额要确认，0 表示不确认。prices：单价规则，match 支持 * 通配，按顺序取第一条匹配的。' })
    return clean
  }
  const ledger = () => { const list = readJson(ledgerFile, []); return Array.isArray(list) ? list : [] }
  function spent(month = monthKey(now())) {
    return money(ledger().filter((entry) => entry.month === month).reduce((sum, entry) => sum + num(entry.amount), 0))
  }

  /**
   * 生成前检查。返回 { estimate, warning }；需要确认时抛 409（details.budget），超过上限时抛 402。
   * approved=true 表示用户已经确认过这次的预估费用。enforceApproval=false 时只检查上限（用于已经人工批准的工具调用和后台流程）。
   */
  function check({ kind, model, n, duration, minutes, chars, approved = false, enforceApproval = true }) {
    const s = settings()
    if (s.mode === 'off') return { estimate: null, warning: '' }
    const estimate = estimateCost(s, { kind, model, n, duration, minutes, chars })
    const used = spent()
    const details = { budget: { kind, model, estimate: estimate?.amount ?? null, unit: estimate?.unit || '', units: estimate?.units ?? null, currency: s.currency, spent: used, monthlyLimit: s.monthlyLimit, mode: s.mode } }
    if (!estimate) {
      if (s.mode === 'cap' && s.blockUnpriced && ['image', 'video'].includes(kind)) {
        throw budgetError('「' + model + '」还没有设置单价，预算模式为拦截。请在「设置 → 预算与费用」里添加单价规则。', 402, details)
      }
      return { estimate: null, warning: '' }
    }
    const after = money(used + estimate.amount)
    const over = s.monthlyLimit > 0 && after > s.monthlyLimit
    if (over && s.mode === 'cap') {
      throw budgetError('本月预算不够：已用 ' + used + ' ' + s.currency + '，这次预估 ' + estimate.amount + '，上限 ' + s.monthlyLimit + '。可以在「设置 → 预算与费用」里调整。', 402, details)
    }
    if (enforceApproval && !approved && ['warn', 'cap'].includes(s.mode) && s.approvalOver > 0 && estimate.amount > s.approvalOver) {
      throw budgetError('这次预估费用 ' + estimate.amount + ' ' + s.currency + '，超过单次确认金额 ' + s.approvalOver + '，需要确认后再生成。', 409, { ...details, budget: { ...details.budget, needsApproval: true } })
    }
    const warning = over ? '本月费用将超过预算：' + after + ' / ' + s.monthlyLimit + ' ' + s.currency : ''
    return { estimate, warning }
  }

  /** 记一笔账（只在模式不是 off 且有单价时）。 */
  function record({ kind, model, connectionId = '', n, duration, minutes, chars, source = '', ref = '' }) {
    const s = settings()
    if (s.mode === 'off') return null
    const estimate = estimateCost(s, { kind, model, n, duration, minutes, chars })
    if (!estimate) return null
    const at = now()
    const entry = { at: at.toISOString(), month: monthKey(at), kind, model: String(model || '').slice(0, 200), connectionId: String(connectionId).slice(0, 100),
      units: estimate.units, unit: estimate.unit, amount: estimate.amount, currency: s.currency, source: String(source).slice(0, 40), ref: String(ref).slice(0, 100) }
    const list = ledger()
    list.push(entry)
    writeJson(ledgerFile, list.slice(-LEDGER_LIMIT))
    return entry
  }

  function summary() {
    const s = settings()
    const month = monthKey(now())
    const list = ledger()
    const current = list.filter((entry) => entry.month === month)
    const group = (key) => Object.entries(current.reduce((acc, entry) => { acc[entry[key]] = money((acc[entry[key]] || 0) + num(entry.amount)); return acc }, {}))
      .map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount)
    const used = spent(month)
    const months = [...new Set(list.map((entry) => entry.month))].sort().slice(-6)
      .map((name) => ({ month: name, amount: money(list.filter((entry) => entry.month === name).reduce((sum, entry) => sum + num(entry.amount), 0)) }))
    return {
      settings: s, month, spent: used, remaining: s.monthlyLimit > 0 ? money(Math.max(0, s.monthlyLimit - used)) : null,
      byKind: group('kind'), byModel: group('model').slice(0, 12), months, recent: current.slice(-30).reverse()
    }
  }

  return { settings, save, check, record, summary, estimate: (input) => estimateCost(settings(), input) }
}
