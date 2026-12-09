import assert from 'node:assert/strict'
import { test } from 'node:test'
import { customStatus, customSubmit, validateCustom } from '../custom-provider.mjs'

function mockToolkit(responses) {
  const requests = []
  const toolkit = {
    endpoint: (base, path) => base + path,
    headers: (_conf, key) => ({ authorization: 'Bearer ' + key }),
    async request(url, options) {
      requests.push({ url, ...options })
      assert.ok(responses.length, '只发预期的服务商请求')
      return responses.shift()
    }
  }
  return { toolkit, requests }
}

test('同步自定义生图支持路径取数组、可选参考图和原生数值', async () => {
  const conf = {
    baseURL: 'https://example.invalid/v1',
    custom: {
      submitPath: '/run',
      body: { model: '{{model}}', prompt: '画面：{{prompt}}', input: { n: '{{n}}', reference: '{{reference}}' } },
      resultPath: 'output.images'
    }
  }
  const first = 'https://example.invalid/first.png'
  const second = 'https://example.invalid/second.png'
  const { toolkit, requests } = mockToolkit([{ output: { images: [first, second] } }])
  assert.deepEqual(await customSubmit(conf, 'sample-key', { model: 'sample', prompt: '山', n: 2 }, 'image', toolkit), [
    { url: first },
    { url: second }
  ])
  assert.deepEqual(requests, [{
    url: 'https://example.invalid/v1/run',
    method: 'POST',
    headers: { authorization: 'Bearer sample-key' },
    body: { model: 'sample', prompt: '画面：山', input: { n: 2 } }
  }])
})

test('异步自定义视频查询编码任务 ID，并区分处理中、成功和失败', async () => {
  const conf = {
    baseURL: 'https://example.invalid',
    custom: {
      submitPath: '/generate',
      body: { prompt: '{{prompt}}', seconds: '{{duration}}' },
      taskIdPath: 'data.id',
      statusPath: '/jobs/{{taskId}}',
      statePath: 'data.state',
      resultPath: 'data.result.0',
      resultType: 'base64',
      successStates: ['COMPLETED'],
      failureStates: ['ERROR'],
      errorPath: 'data.message'
    }
  }
  const id = 'job/123?mode=new'
  const { toolkit, requests } = mockToolkit([
    { data: { id, state: 'QUEUED' } },
    { data: { state: 'RUNNING' } },
    { data: { state: 'completed', result: ['YWJj'] } },
    { data: { state: 'ERROR', message: '模型不可用' } }
  ])
  assert.deepEqual(await customSubmit(conf, 'sample-key', { prompt: '山', duration: 5 }, 'video', toolkit), { taskId: id, status: 'submitted' })
  assert.deepEqual(await customStatus(conf, 'sample-key', id, toolkit), { taskId: id, status: 'processing' })
  assert.deepEqual(await customStatus(conf, 'sample-key', id, toolkit), { taskId: id, status: 'succeeded', base64: 'YWJj' })
  assert.deepEqual(await customStatus(conf, 'sample-key', id, toolkit), { taskId: id, status: 'failed', error: '模型不可用' })
  assert.equal(requests[0].body.seconds, 5)
  assert.ok(requests.slice(1).every((request) =>
    request.url === 'https://example.invalid/jobs/job%2F123%3Fmode%3Dnew' &&
    request.method === 'GET' && request.headers.authorization === 'Bearer sample-key'))
})

test('无效路径、未知变量、危险键和不成对的异步配置会被拒绝', () => {
  const base = { submitPath: '/run', body: { prompt: '{{prompt}}' } }
  assert.throws(() => validateCustom({ ...base, submitPath: '//example.invalid/run' }, 'image'), /相对路径/)
  assert.throws(() => validateCustom({ ...base, body: { text: '{{apiKey}}' } }, 'image'), /未知/)
  assert.throws(() => validateCustom({ ...base, body: JSON.parse('{"__proto__":1}') }, 'image'), /字段名/)
  assert.throws(() => validateCustom({ ...base, resultPath: 'data.constructor' }, 'image'), /点路径/)
  assert.throws(() => validateCustom({ ...base, taskIdPath: 'id' }, 'video'), /statusPath/)
  assert.throws(() => validateCustom({ ...base, taskIdPath: 'id', statusPath: '/job/{{taskId}}' }, 'image'), /只支持同步/)
})
