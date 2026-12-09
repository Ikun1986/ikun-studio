// 智能体自我进化：从你的反馈（👍 / 👎 和备注）、生成任务的成败、对话里的纠正和偏好中总结「经验」，
// 之后的对话、Agent 和流水线写分镜时自动带上这些经验；经验用得好会加分，被否定会减分，分数太低自动停用。
// 每次学习都留有变更记录，可以撤销。数据在 data/evolution.json，同时导出一份可读的 config/evolution/经验.md。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export const LESSON_KINDS = ['preference', 'technique', 'pitfall', 'workflow']
const KIND_NAMES = { preference: '你的偏好', technique: '有效做法', pitfall: '要避开的坑', workflow: '工作流程' }
const MAX_LESSONS = 200
const MAX_EVENTS = 500
const text = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
const norm = (value) => String(value || '').toLowerCase().replace(/[\s，。,.!！?？、；;：:"'“”‘’（）()]/g, '')

/** 从模型回复里取出 JSON 对象（兼容代码块和前后说明文字）。 */
export function parseJsonReply(reply) {
  const raw = String(reply || '').replace(/<think>[\s\S]*?<\/think>/g, '')
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(raw)
  const body = fenced ? fenced[1] : raw
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('模型没有返回 JSON')
  return JSON.parse(body.slice(start, end + 1))
}

/** 关键词：中文按 2 字切片，英文按单词。用来挑和当前对话相关的经验。 */
function keywords(value) {
  const s = String(value || '').toLowerCase()
  const out = new Set(s.match(/[a-z0-9][a-z0-9.+-]{1,}/g) || [])
  const han = s.replace(/[^一-鿿]/g, '')
  for (let i = 0; i < han.length - 1; i++) out.add(han.slice(i, i + 2))
  return out
}

/**
 * io: { file, mdFile, writeJson, newId, now, settings() → { enabled, autoAdopt, every }, think(messages) → Promise<string>,
 *       history() → { userMessages: [{ text, at, conversationId }], tasks: [{ kind, model, status, error, at }] }, log }
 */
export function createEvolution(io) {
  const { file, mdFile, writeJson, newId, now = () => new Date().toISOString(), log = console } = io
  const read = () => { try { return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {} } catch { return {} } }
  const raw = read()
  let state = {
    lessons: Array.isArray(raw.lessons) ? raw.lessons : [], events: Array.isArray(raw.events) ? raw.events : [],
    changes: Array.isArray(raw.changes) ? raw.changes : [], applied: raw.applied && typeof raw.applied === 'object' ? raw.applied : {},
    lastReflectAt: raw.lastReflectAt || '', reflections: Number(raw.reflections) || 0, lastError: raw.lastError || ''
  }
  let thinking = null

  function save() {
    state.events = state.events.slice(-MAX_EVENTS)
    state.changes = state.changes.slice(-100)
    const keys = Object.keys(state.applied)
    if (keys.length > 300) for (const key of keys.slice(0, keys.length - 300)) delete state.applied[key]
    writeJson(file, state)
    if (mdFile) {
      try {
        mkdirSync(dirname(mdFile), { recursive: true })
        const active = state.lessons.filter((l) => l.status === 'active')
        const lines = ['# IKUN 学到的经验', '', '由工作台自动整理，可在「进化」页里修改、停用或删除。这个文件只用来查看，改它不会生效。', '']
        for (const kind of LESSON_KINDS) {
          const list = active.filter((l) => l.kind === kind)
          if (!list.length) continue
          lines.push('## ' + KIND_NAMES[kind], '')
          for (const l of list) lines.push('- ' + l.text + '（得分 ' + l.score + '，用过 ' + l.uses + ' 次）')
          lines.push('')
        }
        writeFileSync(mdFile, lines.join('\r\n'), 'utf8')
      } catch (error) { log.warn('经验文件没能写出：' + error.message) }
    }
  }

  const find = (id) => {
    const row = state.lessons.find((l) => l.id === id)
    if (!row) throw Object.assign(new Error('找不到这条经验'), { code: 404 })
    return row
  }
  function change(type, before, after, reason = '') {
    state.changes.push({ id: newId(), at: now(), type, before: before ? { ...before } : null, after: after ? { ...after } : null, reason: text(reason, 200) })
  }
  function similar(textValue) {
    const n = norm(textValue)
    return state.lessons.find((l) => l.status !== 'archived' && (norm(l.text) === n || (n.length > 8 && (norm(l.text).includes(n) || n.includes(norm(l.text))))))
  }
  function addLesson({ kind, text: content, tags = [], source = 'reflection', why = '' }, status) {
    const body = text(content, 300)
    if (!body || !LESSON_KINDS.includes(kind)) return null
    const existing = similar(body)
    if (existing) {
      // 同一条经验再次被总结出来：加分，必要时重新启用
      const before = { ...existing }
      existing.score += 1
      if (existing.status === 'retired') existing.status = 'active'
      existing.updatedAt = now()
      change('reinforce', before, existing, why)
      return existing
    }
    const row = { id: newId(), kind, text: body, tags: (Array.isArray(tags) ? tags : []).map((t) => text(t, 20)).filter(Boolean).slice(0, 6),
      status, score: 1, uses: 0, source, createdAt: now(), updatedAt: now() }
    state.lessons.unshift(row)
    if (state.lessons.length > MAX_LESSONS) {
      // 超出上限时先丢最低分的停用经验
      const victim = [...state.lessons].reverse().find((l) => l.status !== 'active') || state.lessons.at(-1)
      state.lessons = state.lessons.filter((l) => l !== victim)
    }
    change('add', null, row, why)
    return row
  }

  /** 生成要放进系统提示词的经验，并记下这个对话用了哪些（反馈时据此加减分）。 */
  function prompt({ query = '', mode = 'chat', conversationId = '' } = {}) {
    if (!io.settings().enabled) return ''
    const active = state.lessons.filter((l) => l.status === 'active')
    if (!active.length) return ''
    const words = keywords(query + ' ' + mode)
    const scored = active.map((l) => {
      let rel = 0
      for (const w of keywords(l.text + ' ' + l.tags.join(' '))) if (words.has(w)) rel++
      return { l, rank: (l.kind === 'preference' ? 3 : 0) + rel * 2 + Math.min(5, l.score) }
    }).sort((a, b) => b.rank - a.rank)
    const picked = []
    let size = 0
    for (const { l, rank } of scored) {
      if (picked.length >= 15 || size + l.text.length > 1800) break
      if (rank <= 1 && l.kind !== 'preference') continue
      picked.push(l)
      size += l.text.length
    }
    if (!picked.length) return ''
    if (conversationId) state.applied[conversationId] = [...new Set([...(state.applied[conversationId] || []), ...picked.map((l) => l.id)])].slice(-40)
    for (const l of picked) l.uses += 1
    save()
    return '从和这位用户过往合作中学到的经验（默认遵循；用户这次明确提出不同要求时以用户为准）：\n' +
      LESSON_KINDS.map((kind) => picked.filter((l) => l.kind === kind).map((l) => '- [' + KIND_NAMES[kind] + '] ' + l.text).join('\n')).filter(Boolean).join('\n')
  }

  /** 记录反馈。rating: 1 好 / -1 不好；note 是用户补充的话。 */
  function feedback({ rating, note = '', conversationId = '', messageId = '', excerpt = '', mode = '', model = '' }) {
    const r = Number(rating) > 0 ? 1 : Number(rating) < 0 ? -1 : 0
    if (!r && !text(note, 10)) throw Object.assign(new Error('请选择好或不好，或写一句备注'), { code: 400 })
    // 这次对话用到的经验跟着加减分；不好的连续两次以上自动停用
    for (const id of state.applied[conversationId] || []) {
      const l = state.lessons.find((x) => x.id === id && x.status === 'active')
      if (!l) continue
      l.score += r
      if (l.score <= -2) { const before = { ...l }; l.status = 'retired'; change('retire', before, l, '反馈多次不好，自动停用') }
    }
    state.events.push({ id: newId(), at: now(), type: 'feedback', rating: r, note: text(note, 500), conversationId, messageId, excerpt: text(excerpt, 400), mode, model })
    save()
    maybeReflect()
    return { ok: true }
  }

  function pendingCount() {
    const since = state.lastReflectAt
    const feedbacks = state.events.filter((e) => !since || e.at > since).length
    let messages = 0
    try { messages = io.history().userMessages.filter((m) => !since || m.at > since).length } catch {}
    return feedbacks * 2 + messages
  }
  function maybeReflect() {
    const s = io.settings()
    if (!s.enabled || thinking) return
    if (pendingCount() >= s.every) void reflect().catch(() => {})
  }

  /** 反思：把最近的反馈、任务结果、用户说过的话交给模型，总结新增 / 修改 / 停用哪些经验。 */
  async function reflect({ force = false } = {}) {
    if (thinking) return thinking
    const s = io.settings()
    if (!s.enabled && !force) throw Object.assign(new Error('自我进化已关闭'), { code: 409 })
    thinking = (async () => {
      const since = state.lastReflectAt
      const history = io.history()
      const userMessages = history.userMessages.filter((m) => !since || m.at > since).slice(-40)
      const tasks = history.tasks.filter((t) => !since || t.at > since).slice(-80)
      const feedbacks = state.events.filter((e) => !since || e.at > since).slice(-40)
      if (!userMessages.length && !tasks.length && !feedbacks.length) return { added: 0, updated: 0, retired: 0, note: '最近没有新的对话、反馈或任务，没有可学的' }
      const failed = tasks.filter((t) => t.status === 'failed')
      const byModel = {}
      for (const t of tasks) {
        const key = t.kind + ' · ' + (t.model || '未知模型')
        byModel[key] ||= { ok: 0, failed: 0 }
        byModel[key][t.status === 'completed' ? 'ok' : t.status === 'failed' ? 'failed' : 'ok'] += t.status === 'completed' || t.status === 'failed' ? 1 : 0
      }
      const current = state.lessons.filter((l) => l.status === 'active' || l.status === 'pending').slice(0, 60)
      const material = [
        '## 现有经验（id：类型：内容：得分）', current.map((l) => l.id + '：' + l.kind + '：' + l.text + '：' + l.score).join('\n') || '（暂无）',
        '## 用户最近说的话（按时间）', userMessages.map((m) => '- ' + text(m.text, 300)).join('\n') || '（无）',
        '## 用户对结果的反馈', feedbacks.map((f) => '- ' + (f.rating > 0 ? '👍 好' : f.rating < 0 ? '👎 不好' : '备注') + (f.note ? '：' + f.note : '') + (f.excerpt ? '（针对：' + f.excerpt + '）' : '')).join('\n') || '（无）',
        '## 生成任务结果', Object.entries(byModel).map(([k, v]) => '- ' + k + '：成功 ' + v.ok + '，失败 ' + v.failed).join('\n') || '（无）',
        failed.length ? '## 失败原因\n' + failed.slice(-15).map((t) => '- ' + t.kind + ' · ' + (t.model || '') + '：' + text(t.error, 200)).join('\n') : ''
      ].filter(Boolean).join('\n\n')
      const reply = await io.think([
        { role: 'system', content: '你是视频创作助手的「复盘」模块。根据材料总结出对以后合作真正有用的经验，帮助助手越用越懂这位用户。\n' +
          '经验类型：preference（用户的稳定偏好，如画风、画幅、语气、时长）、technique（证明有效的提示词或参数做法）、pitfall（会失败或被用户否定的做法及原因）、workflow（用户习惯的创作步骤）。\n' +
          '要求：只总结有证据的、可复用的经验，一条一句话、具体可执行；不要记录一次性的内容、隐私、密钥或个人敏感信息；和现有经验重复的不要新增；现有经验被新证据推翻时用 update 改写或 retire 停用。宁缺毋滥，最多新增 6 条。\n' +
          '只输出 JSON：{"add":[{"kind":"preference","text":"…","tags":["画风"],"why":"依据"}],"update":[{"id":"…","text":"…","why":"…"}],"retire":[{"id":"…","why":"…"}]}' },
        { role: 'user', content: material }
      ])
      const data = parseJsonReply(reply)
      const status = s.autoAdopt ? 'active' : 'pending'
      let added = 0, updated = 0, retired = 0
      for (const item of (Array.isArray(data.add) ? data.add : []).slice(0, 6)) if (addLesson({ ...item, source: 'reflection' }, status)) added++
      for (const item of Array.isArray(data.update) ? data.update : []) {
        const l = state.lessons.find((x) => x.id === item?.id)
        const body = text(item?.text, 300)
        if (!l || !body || body === l.text) continue
        const before = { ...l }
        l.text = body
        l.updatedAt = now()
        change('update', before, l, item.why)
        updated++
      }
      for (const item of Array.isArray(data.retire) ? data.retire : []) {
        const l = state.lessons.find((x) => x.id === item?.id && x.status !== 'retired')
        if (!l) continue
        const before = { ...l }
        l.status = 'retired'
        l.updatedAt = now()
        change('retire', before, l, item.why)
        retired++
      }
      state.lastReflectAt = now()
      state.reflections += 1
      state.lastError = ''
      save()
      return { added, updated, retired }
    })()
    try { return await thinking }
    catch (error) {
      state.lastError = String(error.message || error).slice(0, 300)
      save()
      throw error
    } finally { thinking = null }
  }

  function editLesson(id, body = {}) {
    const l = find(id)
    const before = { ...l }
    if (body.text !== undefined) { const t = text(body.text, 300); if (!t) throw Object.assign(new Error('经验内容不能为空'), { code: 400 }); l.text = t }
    if (body.kind !== undefined && LESSON_KINDS.includes(body.kind)) l.kind = body.kind
    if (body.status !== undefined && ['active', 'pending', 'retired'].includes(body.status)) l.status = body.status
    l.updatedAt = now()
    change('edit', before, l, '手动修改')
    save()
    return l
  }
  function createLesson(body = {}) {
    const row = addLesson({ kind: LESSON_KINDS.includes(body.kind) ? body.kind : 'preference', text: body.text, source: 'manual' }, 'active')
    if (!row) throw Object.assign(new Error('请写下经验内容'), { code: 400 })
    save()
    return row
  }
  function removeLesson(id) {
    const l = find(id)
    state.lessons = state.lessons.filter((x) => x.id !== id)
    change('remove', l, null, '手动删除')
    save()
    return { ok: true }
  }
  /** 撤销一次变更：恢复到变更前的样子。 */
  function undo(changeId) {
    const c = state.changes.find((x) => x.id === changeId)
    if (!c) throw Object.assign(new Error('找不到这次变更'), { code: 404 })
    if (c.undone) throw Object.assign(new Error('这次变更已经撤销过'), { code: 409 })
    if (!c.before) state.lessons = state.lessons.filter((l) => l.id !== c.after.id)
    else {
      const index = state.lessons.findIndex((l) => l.id === c.before.id)
      if (index >= 0) state.lessons[index] = { ...c.before }
      else state.lessons.unshift({ ...c.before })
    }
    c.undone = true
    save()
    return { ok: true }
  }

  function summary() {
    const s = io.settings()
    return {
      enabled: s.enabled, autoAdopt: s.autoAdopt, every: s.every, thinking: Boolean(thinking), pending: pendingCount(),
      lastReflectAt: state.lastReflectAt, reflections: state.reflections, lastError: state.lastError,
      lessons: state.lessons, changes: state.changes.slice(-30).reverse(),
      feedback: { good: state.events.filter((e) => e.rating > 0).length, bad: state.events.filter((e) => e.rating < 0).length }
    }
  }

  return { prompt, feedback, reflect, maybeReflect, editLesson, createLesson, removeLesson, undo, summary }
}
