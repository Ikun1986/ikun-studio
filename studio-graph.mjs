// 节点工作流：节点定义、端口类型、拓扑排序、带缓存的执行器。具体操作由 ops 注入。
import { createHash } from 'node:crypto'

const graphError = (message, code = 400) => Object.assign(new Error(message), { code })

export const PORT_TYPES = ['text', 'image', 'video', 'audio', 'media', 'json', 'any']
const port = (name, type, extra = {}) => ({ name, type, ...extra })

/** 节点定义。前端通过 /api/workbench/nodes 读取同一份定义渲染端口和参数。 */
export const NODE_DEFS = {
  text: { category: 'input', inputs: [], outputs: [port('text', 'text')], params: [{ name: 'text', type: 'textarea' }] },
  load: { category: 'input', inputs: [], outputs: [port('media', 'media')], params: [{ name: 'assetId', type: 'asset' }] },
  template: {
    category: 'text', inputs: [port('a', 'text'), port('b', 'text'), port('c', 'text')], outputs: [port('text', 'text')],
    params: [{ name: 'template', type: 'textarea', default: '{{a}}\n{{b}}' }]
  },
  llm: {
    category: 'ai', inputs: [port('prompt', 'text', { required: true }), port('image', 'image')], outputs: [port('text', 'text')],
    params: [{ name: 'model', type: 'model:chat' }, { name: 'system', type: 'textarea', default: '' }]
  },
  'image-gen': {
    category: 'ai', inputs: [port('prompt', 'text', { required: true }), port('reference', 'image')], outputs: [port('image', 'image')],
    params: [{ name: 'model', type: 'model:image' }, { name: 'size', type: 'param:size' }, { name: 'aspect_ratio', type: 'param:aspect_ratio' }]
  },
  'video-gen': {
    category: 'ai', inputs: [port('prompt', 'text', { required: true }), port('image', 'image')], outputs: [port('video', 'video')],
    params: [{ name: 'model', type: 'model:video' }, { name: 'duration', type: 'param:duration' }, { name: 'aspect_ratio', type: 'param:aspect_ratio' }]
  },
  http: { category: 'api', dynamic: true, inputs: [], outputs: [], params: [{ name: 'apiId', type: 'api' }] },
  comfy: { category: 'api', dynamic: true, inputs: [], outputs: [port('image', 'image'), port('video', 'video')], params: [{ name: 'workflow', type: 'workflow' }, { name: 'randomizeSeed', type: 'bool', default: true }] },
  concat: {
    category: 'edit', inputs: [port('clips', 'media', { required: true, multiple: true }), port('music', 'audio')], outputs: [port('video', 'video')],
    params: [{ name: 'size', type: 'select', options: ['9:16', '16:9', '1:1', '3:4', '4:3', '9:16-720', '16:9-720', 'source'], default: '9:16' },
      { name: 'fit', type: 'select', options: ['crop', 'pad', 'blur'], default: 'crop' }, { name: 'imageSeconds', type: 'number', default: 3, min: 0.5, max: 60 }]
  },
  frame: { category: 'edit', inputs: [port('video', 'video', { required: true })], outputs: [port('image', 'image')], params: [{ name: 'time', type: 'number', default: 0, min: 0, max: 86400 }] },
  preview: { category: 'output', inputs: [port('value', 'any', { required: true })], outputs: [], params: [] }
}
export const EXEC_TYPES = new Set(Object.keys(NODE_DEFS))

/** 动态节点（第三方 API、ComfyUI）的端口由配置决定。 */
export function portsFor(node, context = {}) {
  const def = NODE_DEFS[node.type]
  if (!def) return { inputs: [], outputs: [] }
  if (node.type === 'http') {
    const api = context.apis?.find((item) => item.id === node.params?.apiId)
    if (!api) return { inputs: [], outputs: [] }
    return {
      inputs: api.inputs.map((input) => port(input.name, input.type === 'json' ? 'any' : input.type)),
      outputs: [port('out', api.output.type)]
    }
  }
  if (node.type === 'comfy') {
    const bindings = Array.isArray(node.params?.bindings) ? node.params.bindings : []
    return { inputs: bindings.filter((b) => ['text', 'image'].includes(b.type)).map((b) => port(b.name, b.type)), outputs: def.outputs }
  }
  return { inputs: def.inputs, outputs: def.outputs }
}

export function compatible(from, to) {
  if (to === 'any' || from === to) return true
  if (to === 'media') return ['image', 'video', 'media'].includes(from)
  if (to === 'text') return from === 'json'
  if (from === 'media') return ['image', 'video'].includes(to)
  return false
}

/** 取得运行目标节点的所有上游节点（含自身），并按拓扑顺序返回。 */
export function plan(nodes, edges, targets) {
  const exec = nodes.filter((node) => EXEC_TYPES.has(node.type))
  const byId = new Map(exec.map((node) => [node.id, node]))
  const wires = edges.filter((edge) => edge.toPort && edge.fromPort && byId.has(edge.from) && byId.has(edge.to))
  const wanted = new Set()
  const visit = (id) => {
    if (wanted.has(id)) return
    wanted.add(id)
    for (const edge of wires) if (edge.to === id) visit(edge.from)
  }
  for (const id of targets?.length ? targets : exec.map((node) => node.id)) if (byId.has(id)) visit(id)
  const order = []
  const state = new Map()
  const walk = (id) => {
    if (state.get(id) === 2) return
    if (state.get(id) === 1) throw graphError('工作流存在循环连线，请断开回路')
    state.set(id, 1)
    for (const edge of wires) if (edge.to === id && wanted.has(edge.from)) walk(edge.from)
    state.set(id, 2)
    order.push(byId.get(id))
  }
  for (const id of wanted) walk(id)
  return { order, wires }
}

const stable = (value) => JSON.stringify(value, (key, item) => item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.keys(item).sort().map((k) => [k, item[k]])) : item)
export const cacheKey = (node, inputs, extra = '') => createHash('sha256').update(stable([node.type, node.params || {}, inputs, extra])).digest('hex')

/** 把上游输出转换成目标端口需要的值。 */
function adapt(value, type) {
  if (value == null) return value
  if (type === 'text') {
    if (value.type === 'text') return value
    if (value.type === 'json') return { type: 'text', text: JSON.stringify(value.data, null, 2) }
  }
  return value
}

/**
 * 执行一次工作流。
 * ops[type](node, inputs, ctx) 返回输出对象 { portName: value }。
 * 值的形式：{ type:'text', text } | { type:'json', data } | { type:'image'|'video'|'audio', assetId }。
 */
export async function execute({ nodes, edges, targets, force = [], context = {}, ops, cache, onNode, signal, concurrency = 3 }) {
  const { order, wires } = plan(nodes, edges, targets)
  if (!order.length) throw graphError('没有可运行的节点。请添加生成、LLM、API 等节点并连线')
  const forced = new Set(force)
  const running = new Map()
  let active = 0
  const waiters = []
  const acquire = () => active < concurrency ? (active++, Promise.resolve()) : new Promise((resolve) => waiters.push(resolve))
  const release = () => { const next = waiters.shift(); if (next) next(); else active-- }
  const runNode = (node) => {
    if (running.has(node.id)) return running.get(node.id)
    const task = (async () => {
      const ports = portsFor(node, context)
      const upstream = wires.filter((edge) => edge.to === node.id)
      const results = new Map()
      await Promise.all(upstream.map(async (edge) => {
        const source = order.find((item) => item.id === edge.from)
        if (source) results.set(edge.from, await runNode(source))
      }))
      if (signal?.aborted) throw Object.assign(new Error('已停止'), { name: 'AbortError', code: 499 })
      const inputs = {}
      for (const input of ports.inputs) {
        const linked = upstream.filter((edge) => edge.toPort === input.name)
          .map((edge) => ({ edge, source: nodes.find((n) => n.id === edge.from) }))
          .sort((a, b) => (a.source?.x ?? 0) - (b.source?.x ?? 0) || (a.source?.y ?? 0) - (b.source?.y ?? 0))
        const values = linked.map(({ edge }) => adapt(results.get(edge.from)?.[edge.fromPort], input.type)).flat().filter((v) => v != null)
        if (input.required && !values.length) throw Object.assign(graphError('「' + (node.title || node.type) + '」缺少输入：' + input.name), { nodeId: node.id })
        if (values.length) inputs[input.name] = input.multiple ? values : values[0]
      }
      const key = cacheKey(node, inputs, context.versions?.[node.id] || '')
      const hit = !forced.has(node.id) && cache?.get(key)
      if (hit) {
        onNode?.(node.id, { status: 'cached', output: hit })
        return hit
      }
      const op = ops[node.type]
      if (!op) throw graphError('不支持的节点类型：' + node.type)
      await acquire()
      try {
        onNode?.(node.id, { status: 'running' })
        const result = await op(node, inputs, { signal, update: (patch) => onNode?.(node.id, patch) })
        cache?.set(key, result)
        onNode?.(node.id, { status: 'done', output: result })
        return result
      } finally { release() }
    })().catch((error) => {
      if (!error.reported) {
        error.reported = true
        error.nodeId ||= node.id
        onNode?.(node.id, { status: error.name === 'AbortError' ? 'cancelled' : 'failed', error: error.message })
      } else onNode?.(node.id, { status: 'skipped', error: '上游节点失败' })
      throw error
    })
    running.set(node.id, task)
    return task
  }
  const settled = await Promise.allSettled(order.map(runNode))
  const failure = settled.find((item) => item.status === 'rejected')
  if (failure) throw failure.reason
  const outputs = new Map()
  order.forEach((node, index) => outputs.set(node.id, settled[index].value))
  return outputs
}
