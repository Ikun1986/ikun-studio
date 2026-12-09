// 密钥库：打开配置时一次解开所有密钥，不再每个密钥启动一次 PowerShell
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { createVault } from '../studio-vault.mjs'

function fakeExec() {
  const calls = []
  const exec = (file, args, options) => {
    const op = options.env.IKUN_DPAPI_OP
    calls.push(op)
    const input = String(options.input)
    if (op === 'protect') return Buffer.from('enc:' + input).toString('base64')
    if (op === 'unprotect-many') return '﻿' + JSON.stringify(JSON.parse(input).map((v) => Buffer.from(v, 'base64').toString().replace(/^enc:/, '')))
    return Buffer.from(input, 'base64').toString().replace(/^enc:/, '')
  }
  return { exec, calls }
}

test('密钥库：多个密钥一次解开，结果和逐个解开一致', { skip: process.platform !== 'win32' && !process.env.NODE_OPTIONS?.includes('dpapi-shim') }, () => {
  const seal = createVault(fakeExec().exec, join)
  const sealed = seal.seal({ text: { apiKey: 'sk-a' }, connections: { image: [{ id: '1', apiKey: 'sk-b' }, { id: '2', apiKey: 'sk-c', apiSecret: 'sec-d' }] } })
  assert.match(sealed.text.apiKey, /^dpapi:v1:/)

  const { exec, calls } = fakeExec()
  const vault = createVault(exec, join)
  const opened = vault.open(sealed)
  assert.equal(opened.text.apiKey, 'sk-a')
  assert.deepEqual(opened.connections.image.map((c) => [c.apiKey, c.apiSecret]), [['sk-b', undefined], ['sk-c', 'sec-d']])
  assert.deepEqual(calls, ['unprotect-many'], '只启动一次 PowerShell')
  vault.open(sealed)
  assert.equal(calls.length, 1, '解开过的密钥会缓存')

  // 批量解开失败时退回逐个解开
  const broken = { calls: [] }
  const fallback = createVault((file, args, options) => {
    broken.calls.push(options.env.IKUN_DPAPI_OP)
    if (options.env.IKUN_DPAPI_OP === 'unprotect-many') throw new Error('boom')
    return Buffer.from(String(options.input), 'base64').toString().replace(/^enc:/, '')
  }, join)
  assert.equal(fallback.open(sealed).connections.image[1].apiSecret, 'sec-d')
  assert.equal(broken.calls.filter((op) => op === 'unprotect').length, 4)
})
