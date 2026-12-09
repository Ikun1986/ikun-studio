// 自我进化：反思产出经验、去重加分、注入提示词、反馈加减分与自动停用、撤销
import assert from 'node:assert/strict'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { writeFileSync, renameSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createEvolution, parseJsonReply } from '../studio-evolution.mjs'

const writeJson = (file, value) => { writeFileSync(file + '.tmp', JSON.stringify(value)); renameSync(file + '.tmp', file) }

test('parseJsonReply 兼容思考标签和代码块', () => {
  assert.deepEqual(parseJsonReply('<think>嗯 {x}</think>```json\n{"add":[]}\n```'), { add: [] })
})

test('复盘 → 经验 → 注入 → 反馈 → 停用 → 撤销', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'ikun-evo-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  let n = 0
  let clock = 1
  const replies = [
    { add: [{ kind: 'preference', text: '画面默认用 9:16 竖屏和暖色调', tags: ['画幅'] }, { kind: 'pitfall', text: '可灵模型不支持 4:3 画幅，改用 16:9' }, { kind: 'dance', text: '无效类型' }] },
    { add: [{ kind: 'preference', text: '画面默认用9:16竖屏和暖色调' }], retire: [] }
  ]
  let seen = ''
  const settings = { enabled: true, autoAdopt: true, every: 3 }
  const userMessages = [{ text: '我喜欢竖屏，颜色暖一点', at: new Date(Date.UTC(2026, 11, 9)).toISOString(), conversationId: 'c1' }]
  const evo = createEvolution({
    file: join(dir, 'evolution.json'), mdFile: join(dir, 'config', '经验.md'), writeJson, newId: () => 'id' + (++n), now: () => new Date(Date.UTC(2026, 11, 9, 0, 0, clock++)).toISOString(),
    settings: () => settings,
    history: () => ({ userMessages, tasks: [{ kind: 'video', model: 'kling-v2', status: 'failed', error: '不支持 4:3', at: new Date(Date.UTC(2026, 11, 9)).toISOString() }] }),
    think: async (messages) => { seen = messages[1].content; return JSON.stringify(replies.shift()) }
  })
  const first = await evo.reflect({ force: true })
  assert.equal(first.added, 2, '无效类型被丢弃')
  assert.match(seen, /我喜欢竖屏/)
  assert.match(seen, /不支持 4:3/)
  assert.match(await readFile(join(dir, 'config', '经验.md'), 'utf8'), /你的偏好[\s\S]*9:16/)
  // 同一条经验再次被总结：不新增，只加分（没有新材料时不复盘）
  assert.match((await evo.reflect({ force: true })).note, /没有可学的/)
  userMessages.push({ text: '还是竖屏好看', at: new Date(Date.UTC(2027, 0, 1)).toISOString(), conversationId: 'c2' })
  const again = await evo.reflect({ force: true })
  assert.equal(again.added, 1)
  const pref = evo.summary().lessons.find((l) => l.kind === 'preference')
  assert.equal(pref.score, 2)
  assert.equal(evo.summary().lessons.length, 2)
  // 注入：偏好总会带上；和问题相关的坑也会带上
  const prompt = evo.prompt({ query: '用可灵做一个 4:3 的视频', conversationId: 'c9' })
  assert.match(prompt, /9:16/)
  assert.match(prompt, /可灵模型不支持/)
  // 反馈不好：这次对话用到的经验减分，降到 -2 自动停用
  for (let i = 0; i < 4; i++) evo.feedback({ rating: -1, conversationId: 'c9', note: '不想要竖屏' })
  const retired = evo.summary().lessons.find((l) => l.kind === 'preference')
  assert.equal(retired.status, 'retired')
  assert.ok(!evo.prompt({ query: '随便', conversationId: 'c10' }).includes('9:16'))
  // 撤销停用
  const change = evo.summary().changes.find((c) => c.type === 'retire')
  evo.undo(change.id)
  assert.equal(evo.summary().lessons.find((l) => l.kind === 'preference').status, 'active')
  assert.throws(() => evo.undo(change.id), /已经撤销过/)
  // 关闭后不注入
  settings.enabled = false
  assert.equal(evo.prompt({ query: '竖屏' }), '')
})
