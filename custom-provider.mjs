const VARIABLES = new Set([
  'model', 'prompt', 'reference', 'size', 'n', 'duration', 'aspect_ratio', 'mode', 'negative_prompt'
])
const TASK_VARIABLES = new Set(['taskId'])
const TEXT_VARIABLES = new Set(['model', 'prompt', 'messages'])
const BLOCKED_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const PLACEHOLDER = /{{([^{}]*)}}/g

function invalid(message) {
  throw Object.assign(new Error(message), { code: 400 })
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function validateTemplate(value, variables) {
  if (value.length > 16384) invalid('自定义请求的单个字符串不能超过 16384 字符')
  const remainder = value.replace(PLACEHOLDER, (_, name) => {
    if (!variables.has(name.trim())) invalid('未知的自定义模板变量：' + name.trim())
    return ''
  })
  if (remainder.includes('{{') || remainder.includes('}}')) invalid('自定义请求的模板格式无效')
}

function cleanBody(value, variables, depth = 0) {
  if (depth > 16) invalid('自定义请求体嵌套太深')
  if (typeof value === 'string') {
    validateTemplate(value, variables)
    return value
  }
  if (Array.isArray(value)) return value.map((item) => cleanBody(item, variables, depth + 1))
  if (isObject(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => {
    if (BLOCKED_KEYS.has(key) || key.includes('{{')) invalid('自定义请求体中存在无效字段名')
    return [key, cleanBody(item, variables, depth + 1)]
  }))
  if (value === null || typeof value === 'boolean' || Number.isFinite(value)) return value
  invalid('自定义请求体只支持 JSON 值')
}

function relativePath(value, field, templated = false) {
  if (typeof value !== 'string' || value.length > 1024 || !/^\/(?!\/)/.test(value) || /[\\#\s]/.test(value.replace(PLACEHOLDER, ''))) {
    invalid(field + ' 必须是同源相对路径，例如 /api/run')
  }
  validateTemplate(value, templated ? TASK_VARIABLES : new Set())
  if (templated && !/{{\s*taskId\s*}}/.test(value)) invalid(field + ' 必须含有 {{taskId}}')
  return value
}

function dotPath(value, field) {
  if (typeof value !== 'string' || value.length > 256 ||
      !value.split('.').every((part) => /^[A-Za-z0-9_-]+$/.test(part) && !BLOCKED_KEYS.has(part))) {
    invalid(field + ' 必须使用点路径，例如 data.0.url')
  }
  return value
}

function readPath(value, path) {
  for (const part of path.split('.')) {
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, part)) return undefined
    value = value[part]
  }
  return value
}

const normalizeState = (value) => typeof value === 'string' ? value.trim().toLowerCase() : ''

function statusStates(values, field) {
  if (!Array.isArray(values) || !values.length || values.length > 30 ||
      !values.every((value) => normalizeState(value) && value.length <= 100)) {
    invalid(field + ' 必须是非空状态名数组')
  }
  return [...new Set(values.map(normalizeState))]
}

export function validateCustom(value, kind) {
  if (!isObject(value) || !isObject(value.body)) invalid('自定义接口需要 submitPath 和 JSON 对象 body')
  const configuration = {
    submitPath: relativePath(value.submitPath, 'submitPath'),
    body: cleanBody(value.body, kind === 'text' ? TEXT_VARIABLES : VARIABLES),
    resultPath: dotPath(value.resultPath ?? (kind === 'text' ? 'output.text' : kind === 'image' ? 'data.0.url' : 'url'), 'resultPath'),
    resultType: value.resultType ?? (kind === 'text' ? 'text' : 'url')
  }
  if (JSON.stringify(configuration.body).length > 65536) invalid('自定义请求体不能超过 65536 字符')
  if (kind === 'text' ? configuration.resultType !== 'text' : !['url', 'base64'].includes(configuration.resultType)) {
    invalid(kind === 'text' ? '对话自定义接口的 resultType 须为 text' : 'resultType 必须是 url 或 base64')
  }
  if (value.taskIdPath !== undefined || value.statusPath !== undefined) {
    if (kind !== 'video') invalid('此类型的自定义接口只支持同步请求')
    configuration.taskIdPath = dotPath(value.taskIdPath, 'taskIdPath')
    configuration.statusPath = relativePath(value.statusPath, 'statusPath', true)
    configuration.statePath = dotPath(value.statePath ?? 'status', 'statePath')
    configuration.successStates = statusStates(value.successStates ?? ['succeeded'], 'successStates')
    configuration.failureStates = statusStates(value.failureStates ?? ['failed'], 'failureStates')
    if (configuration.successStates.some((state) => configuration.failureStates.includes(state))) {
      invalid('successStates 和 failureStates 不能包含相同状态')
    }
    configuration.errorPath = dotPath(value.errorPath ?? 'error.message', 'errorPath')
  }
  return configuration
}

function substitute(value, variables) {
  if (typeof value === 'string') {
    const full = /^{{([^{}]*)}}$/.exec(value)
    if (full) return variables[full[1].trim()]
    let missing = false
    const replaced = value.replace(PLACEHOLDER, (_, name) => {
      const variable = variables[name.trim()]
      if (variable === undefined) missing = true
      return variable ?? ''
    })
    return missing ? undefined : replaced
  }
  if (Array.isArray(value)) return value.map((item) => substitute(item, variables)).filter((item) => item !== undefined)
  if (isObject(value)) {
    const entries = Object.entries(value).map(([key, item]) => [key, substitute(item, variables)])
    return Object.fromEntries(entries.filter(([, item]) => item !== undefined))
  }
  return value
}

function mediaResults(response, custom) {
  const data = readPath(response, custom.resultPath)
  const items = Array.isArray(data) ? data : [data]
  if (!items.length || !items.every((item) => typeof item === 'string' && item.trim())) return []
  return items.map((item) => ({ [custom.resultType]: item.trim() }))
}

function readTaskId(value) {
  const id = typeof value === 'string' || Number.isSafeInteger(value) ? String(value).trim() : ''
  if (!id || id.length > 512 || id === '.' || id === '..') throw new Error('自定义接口未返回有效任务 ID')
  return id
}

function stateResult(data, custom, taskId) {
  const state = normalizeState(readPath(data, custom.statePath))
  if (custom.failureStates.includes(state)) {
    const detail = readPath(data, custom.errorPath)
    return { taskId, status: 'failed', error: typeof detail === 'string' && detail.trim() ? detail.trim().slice(0, 500) : '服务商标记任务失败' }
  }
  if (custom.successStates.includes(state)) {
    const result = mediaResults(data, custom)[0]
    if (result) return { taskId, status: 'succeeded', ...result }
    return { taskId, status: 'failed', error: '任务结束，但自定义接口未在 ' + custom.resultPath + ' 返回媒体' }
  }
  return { taskId, status: 'processing' }
}

export async function customSubmit(conf, key, input, kind, toolkit, signal) {
  const custom = validateCustom(conf.custom, kind)
  const data = await toolkit.request(toolkit.endpoint(conf.baseURL, custom.submitPath), {
    method: 'POST',
    headers: toolkit.headers(conf, key),
    body: substitute(custom.body, input),
    ...(signal ? { signal } : {})
  })
  if (kind === 'text') {
    const text = readPath(data, custom.resultPath)
    if (typeof text !== 'string' || !text.trim()) throw new Error('自定义接口未在 ' + custom.resultPath + ' 返回文字')
    return { text: text.slice(0, 200000), calls: [] }
  }
  if (custom.taskIdPath) {
    const taskId = readTaskId(readPath(data, custom.taskIdPath))
    const result = stateResult(data, custom, taskId)
    return result.status === 'processing' ? { taskId, status: 'submitted' } : result
  }
  const results = mediaResults(data, custom)
  if (!results.length) throw new Error('自定义接口未在 ' + custom.resultPath + ' 返回媒体')
  return kind === 'image' ? results : { status: 'succeeded', ...results[0] }
}

export async function customStatus(conf, key, taskId, toolkit) {
  const custom = validateCustom(conf.custom, 'video')
  if (!custom.statusPath) invalid('自定义接口未配置异步任务查询')
  const id = readTaskId(taskId)
  const statusPath = substitute(custom.statusPath, { taskId: encodeURIComponent(id) })
  const data = await toolkit.request(toolkit.endpoint(conf.baseURL, statusPath), {
    method: 'GET',
    headers: toolkit.headers(conf, key)
  })
  return stateResult(data, custom, id)
}
