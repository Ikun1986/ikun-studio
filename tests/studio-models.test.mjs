import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

import { parseModelCatalog } from '../studio-provider-catalog.mjs'

test('catalog reports explicit capabilities and keeps an ID-only model unknown', () => {
  const rows = parseModelCatalog({ data: [
    { id: 'basic' },
    { id: 'photo', input_modalities: ['text', 'image'], supports_streaming: false, effort: { supported_levels: ['high'] } },
    { id: 'read-only', type: 'embedding', output_modalities: ['embedding'] }
  ] }, { kind: 'text', preset: 'deepseek' })
  assert.deepEqual(rows[0].capabilities, {})
  assert.deepEqual(rows[1].capabilities, { vision: true, streaming: false, reasoning: true })
  assert.equal(rows[2].selectable, false)
  assert.equal(parseModelCatalog({ unknown: [] }), null)
  assert.deepEqual(parseModelCatalog({ models: [] }), [])
  const ali = parseModelCatalog({ output: { models: [
    { model: 'qwen-local', capabilities: ['TG', 'VU'], features: ['function-calling'], model_info: { context_window: 32000 } }
  ] } }, { kind: 'text', preset: 'qwen-text' })[0]
  assert.equal(ali.capabilities.tools, true)
  assert.equal(ali.capabilities.vision, true)
  assert.equal(ali.contextWindow, 32000)
})

test('one connection discovers multiple IDs, submits with each model’s capabilities, and supports a custom text endpoint', { timeout: 25000 }, async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'ikun-model-profile-'))
  const posts = []
  let catalogReads = 0
  const wire = createServer(async (req, res) => {
    let body = ''
    for await (const part of req) body += part
    const json = (value, status = 200) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value))
    if (req.method === 'GET' && req.url === '/service/catalog') {
      catalogReads++
      return json({ models: [
        { id: 'one', supports_streaming: true },
        { id: 'many:vision', supports_streaming: false, input_modalities: ['image', 'text'], context_window: 65536 },
        { id: 'unknown' }, { id: 'private-vector', type: 'embedding' }
      ] })
    }
    if (['/service/chat/completions', '/deepseek/chat/completions'].includes(req.url) && req.method === 'POST') {
      posts.push(JSON.parse(body))
      return json({ choices: [{ message: { content: 'compatible ok' } }] })
    }
    if (req.url === '/custom/reply' && req.method === 'POST') {
      posts.push(JSON.parse(body))
      return json({ response: { value: 'custom ok' } })
    }
    if (req.url === '/deepseek/models' && req.method === 'GET') {
      return json({ data: [
        { id: 'deepseek-flash', input_modalities: ['text', 'image'], output_modalities: ['text'] },
        { id: 'deepseek-v4-pro', input_modalities: ['text'], output_modalities: ['text'] }
      ] })
    }
    return json({ error: { message: 'Not registered in this local fixture' } }, 404)
  })
  wire.listen(0, '127.0.0.1')
  await once(wire, 'listening')
  const provider = 'http://127.0.0.1:' + wire.address().port
  const app = spawn(process.execPath, [fileURLToPath(new URL('../server.mjs', import.meta.url))], {
    windowsHide: true, env: { ...process.env, IKUN_HOME: root, IKUN_CONFIG_DIR: root + '/config', IKUN_PORT: '0', IKUN_EMBEDDED: '' }, stdio: ['ignore', 'pipe', 'pipe']
  })
  let output = ''
  app.stdout.on('data', (part) => { output += part })
  app.stderr.on('data', (part) => { output += part })
  t.after(async () => {
    if (app.exitCode === null && app.signalCode === null) {
      const close = once(app, 'exit')
      app.kill()
      await close
    }
    await new Promise((resolve) => wire.close(resolve))
    await rm(root, { recursive: true, force: true })
  })
  const waitFor = async (fn) => {
    for (let tries = 0; tries < 60; tries++) {
      const result = await fn()
      if (result) return result
      await delay(125)
    }
    throw new Error('The local fixture did not finish its task')
  }
  const base = await waitFor(() => {
    if (app.exitCode !== null) throw new Error(output)
    return /http:\/\/127\.0\.0\.1:\d+/.exec(output)?.[0]
  })
  const req = async (path, method = 'GET', body) => {
    const response = await fetch(base + path, { method, headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body) })
    return { status: response.status, data: await response.json() }
  }
  const api = async (...args) => {
    const { status, data } = await req(...args)
    assert.equal(status, 200, JSON.stringify(data))
    return data
  }

  const presets = (await api('/api/settings')).presets.text
  assert.equal(presets.deepseek.model, 'deepseek-flash')
  assert.deepEqual(presets.deepseek.extraModels, ['deepseek-v4-pro'])
  for (const name of ['qwen-text', 'doubao', 'moonshot', 'zhipu', 'minimax', 'qianfan', 'hunyuan', 'spark', 'stepfun', 'mimo']) {
    assert.ok(presets[name]?.baseURL, name)
  }
  const connection = (await api('/api/connections', 'PUT', {
    kind: 'text', name: 'catalogue fixture', preset: 'openai-compatible', baseURL: provider + '/service',
    auth: 'none', modelsPath: '/catalog', capabilityMode: 'auto'
  })).connection
  const missing = await api('/api/test', 'POST', { kind: 'text', connectionId: connection.id })
  assert.equal(missing.verified, true)
  assert.equal(catalogReads, 1)
  assert.deepEqual(missing.ids, ['one', 'many:vision', 'unknown'])
  assert.equal(missing.catalog.at(-1).selectable, false)
  assert.equal((await req('/api/connections/text/' + connection.id + '/models', 'POST', { ids: ['private-vector'] })).status, 400)
  const added = (await api('/api/connections/text/' + connection.id + '/models', 'POST', { ids: missing.ids })).connection
  assert.equal(added.model, 'one')
  assert.deepEqual(added.extraModels, ['many:vision', 'unknown'])
  const list = (await api('/api/models')).models.filter((item) => item.connectionId === connection.id)
  assert.equal(list[0].id, connection.id)
  assert.equal(list[1].model, 'many:vision')
  assert.deepEqual(list[1].capabilities, ['vision'])
  assert.deepEqual(list[1].capabilityFlags, { vision: true, streaming: false })
  assert.equal(list[1].capabilitySource, 'catalog')
  assert.equal(list[2].capabilityStatus, 'unknown')

  const thread = await api('/api/studio/conversations', 'POST', { title: 'model registry test' })
  const path = '/api/studio/conversations/' + thread.id
  async function send(requestId, conf, text) {
    const { task } = await api(path + '/send', 'POST', {
      requestId, mode: 'chat', connectionId: conf.connectionId || conf.id, model: conf.model, text
    })
    return waitFor(async () => {
      const found = (await api('/api/studio')).tasks.find((item) => item.id === task.id)
      if (found?.status === 'failed') throw new Error(found.error)
      return found?.status === 'completed' ? (await api(path)).messages.find((item) => item.taskId === task.id && item.role === 'assistant') : null
    })
  }
  assert.equal((await send('catalogue-vision-sample', list[1], 'hello')).text, 'compatible ok')
  assert.equal(posts[0].model, 'many:vision')
  assert.equal(posts[0].stream, false)

  const custom = (await api('/api/connections', 'PUT', {
    kind: 'text', name: 'mapped text', preset: 'custom', baseURL: provider + '/custom', auth: 'none',
    custom: { submitPath: '/reply', body: { query: '{{prompt}}', history: '{{messages}}' }, resultPath: 'response.value' }
  })).connection
  assert.equal((await api('/api/test', 'POST', { kind: 'text', connectionId: custom.id })).verified, false)
  assert.equal((await send('custom-text-wire-sample', custom, 'template hello')).text, 'custom ok')
  assert.equal(posts[1].query, 'template hello')
  assert.ok(posts[1].history.some((item) => item.content === 'template hello'))

  await api('/api/connections', 'PUT', {
    kind: 'text', id: connection.id, name: connection.name, preset: connection.preset, baseURL: connection.baseURL,
    auth: 'none', model: 'many:vision', modelsPath: '/catalog', capabilityMode: 'manual', capabilities: []
  })
  const overridden = (await api('/api/models')).models.find((item) => item.id === connection.id)
  assert.equal(overridden.capabilitySource, 'manual')
  assert.equal(overridden.capabilityFlags.vision, false)

  const deepseek = (await api('/api/connections', 'PUT', {
    kind: 'text', preset: 'deepseek', baseURL: provider + '/deepseek', auth: 'none', model: 'deepseek-flash'
  })).connection
  assert.deepEqual(deepseek.extraModels, ['deepseek-v4-pro'])
  assert.equal((await api('/api/test', 'POST', { kind: 'text', connectionId: deepseek.id })).models, 2)
  const deepseekModels = (await api('/api/models')).models.filter((item) => item.connectionId === deepseek.id)
  assert.equal(deepseekModels[0].capabilityFlags.vision, true)
  assert.equal(deepseekModels[1].capabilityFlags.vision, false)
  assert.equal((await send('deepseek-pro-profile-check', deepseekModels[1], 'hello pro')).text, 'compatible ok')
  assert.equal(posts[2].model, 'deepseek-v4-pro')
})
