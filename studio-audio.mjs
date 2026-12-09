// 音频：配音（文字转语音，OpenAI 兼容的 /audio/speech）和语音识别字幕（/audio/transcriptions）。
// 走「模型接入」里已有的对话连接（OpenAI 官方、OpenAI 兼容服务、自建网关都可以），只需要在设置里选连接和模型。
// 设置放在 config/audio.json。
import { existsSync, readFileSync } from 'node:fs'

export const TTS_VOICES = ['alloy', 'ash', 'ballad', 'coral', 'echo', 'fable', 'nova', 'onyx', 'sage', 'shimmer', 'verse']
export const DEFAULT_AUDIO = {
  tts: { connectionId: '', model: '', voice: 'alloy', speed: 1, format: 'mp3', instructions: '' },
  asr: { connectionId: '', model: 'whisper-1', language: 'zh' }
}
const FORMATS = { mp3: 'audio/mpeg', wav: 'audio/wav', aac: 'audio/aac', opus: 'audio/ogg', flac: 'audio/flac' }
const text = (value, max) => String(value ?? '').trim().slice(0, max)

export function cleanAudio(input = {}) {
  const tts = input.tts || {}
  const asr = input.asr || {}
  const speed = Number(tts.speed)
  return {
    tts: { connectionId: text(tts.connectionId, 100), model: text(tts.model, 200), voice: text(tts.voice, 120) || 'alloy',
      speed: Number.isFinite(speed) && speed >= 0.25 && speed <= 4 ? Math.round(speed * 100) / 100 : 1,
      format: FORMATS[tts.format] ? tts.format : 'mp3', instructions: text(tts.instructions, 1000) },
    asr: { connectionId: text(asr.connectionId, 100), model: text(asr.model, 200) || 'whisper-1', language: text(asr.language, 12) }
  }
}

const srtTime = (seconds) => {
  const ms = Math.max(0, Math.round(Number(seconds) * 1000))
  const pad = (n, w = 2) => String(n).padStart(w, '0')
  return pad(Math.floor(ms / 3600000)) + ':' + pad(Math.floor(ms / 60000) % 60) + ':' + pad(Math.floor(ms / 1000) % 60) + ',' + pad(ms % 1000, 3)
}
export function segmentsToSrt(segments) {
  return segments.map((cue, i) => (i + 1) + '\n' + srtTime(cue.start) + ' --> ' + srtTime(cue.end) + '\n' + cue.text + '\n').join('\n')
}

/** 把识别结果里的长句按标点再切短，方便做字幕。 */
export function splitSegments(segments, maxChars = 18) {
  const out = []
  for (const seg of segments) {
    const content = String(seg.text || '').trim()
    if (!content) continue
    const parts = content.split(/(?<=[，。！？、；,.!?;])/).map((part) => part.trim()).filter(Boolean)
    const merged = []
    for (const part of parts) {
      if (merged.length && (merged.at(-1) + part).length <= maxChars) merged[merged.length - 1] += part
      else merged.push(part)
    }
    const total = merged.reduce((sum, part) => sum + part.length, 0) || 1
    let cursor = Number(seg.start) || 0
    const span = Math.max(0, (Number(seg.end) || cursor) - cursor)
    for (const part of merged) {
      const length = span * part.length / total
      out.push({ start: Math.round(cursor * 1000) / 1000, end: Math.round((cursor + length) * 1000) / 1000, text: part.replace(/[，。、；,;]$/, '') })
      cursor += length
    }
  }
  return out
}

/**
 * io: { settingsFile, writeJson, resolve(kind, connectionId) → { conf, key, url(path), headers }, fetchImpl }
 * resolve 负责找连接、校验是 OpenAI 风格接口并给出带鉴权的请求头。
 */
export function createAudio({ settingsFile, writeJson, resolve, fetchImpl = fetch }) {
  const read = () => { try { return existsSync(settingsFile) ? JSON.parse(readFileSync(settingsFile, 'utf8').replace(/^﻿/, '')) : {} } catch { return {} } }
  const settings = () => cleanAudio({ tts: { ...DEFAULT_AUDIO.tts, ...read().tts }, asr: { ...DEFAULT_AUDIO.asr, ...read().asr } })
  function save(input = {}) {
    const current = settings()
    const clean = cleanAudio({ tts: { ...current.tts, ...(input.tts || {}) }, asr: { ...current.asr, ...(input.asr || {}) } })
    writeJson(settingsFile, { ...clean, _说明: '配音（tts）和语音识别（asr）用的连接和模型。connectionId 留空表示用默认对话连接。model 例如 tts-1、gpt-4o-mini-tts、FunAudioLLM/CosyVoice2-0.5B；识别 whisper-1。' })
    return clean
  }
  function ready(pick = {}) {
    const s = settings().tts
    if (!(pick.model || s.model)) return false
    try { resolve('tts', pick.connectionId || s.connectionId); return true } catch { return false }
  }
  async function failure(response) {
    const body = await response.text().catch(() => '')
    let detail = body.slice(0, 300)
    try { const data = JSON.parse(body); detail = data.error?.message || data.message || data.error || detail } catch {}
    return Object.assign(new Error('音频接口返回 HTTP ' + response.status + (detail ? '：' + String(detail).slice(0, 300) : '')), { code: response.status === 401 || response.status === 403 ? 400 : 502 })
  }

  /** 文字转语音。返回 { bytes, mime, model, voice, chars }。 */
  async function speak({ text: input, voice, model, connectionId, speed, signal } = {}) {
    const s = settings().tts
    const content = text(input, 4000)
    if (!content) throw Object.assign(new Error('没有要配音的文字'), { code: 400 })
    const useModel = text(model, 200) || s.model
    if (!useModel) throw Object.assign(new Error('请先在「设置 → 配音与字幕」里填写配音模型'), { code: 400 })
    const target = resolve('tts', connectionId || s.connectionId)
    const body = { model: useModel, input: content, voice: text(voice, 120) || s.voice, response_format: s.format, speed: Number(speed) || s.speed,
      ...(s.instructions && /gpt-4o/.test(useModel) ? { instructions: s.instructions } : {}) }
    const response = await fetchImpl(target.url('/audio/speech'), { method: 'POST', headers: { ...target.headers, 'content-type': 'application/json' }, body: JSON.stringify(body),
      redirect: 'error', signal: signal || AbortSignal.timeout(120000) })
    if (!response.ok) throw await failure(response)
    const type = String(response.headers.get('content-type') || '')
    if (type.includes('json')) {
      // 部分服务返回 JSON（Base64 或下载地址）
      const data = await response.json()
      const b64 = data.audio || data.data?.audio || data.b64_json
      if (!b64) throw Object.assign(new Error('配音接口没有返回音频'), { code: 502 })
      return { bytes: Buffer.from(b64, /^[0-9a-f]+$/i.test(b64) ? 'hex' : 'base64'), mime: FORMATS[s.format], model: useModel, voice: body.voice, chars: content.length }
    }
    const bytes = Buffer.from(await response.arrayBuffer())
    if (bytes.length < 64) throw Object.assign(new Error('配音接口返回的音频是空的'), { code: 502 })
    return { bytes, mime: type.startsWith('audio/') ? type.split(';')[0] : FORMATS[s.format], model: useModel, voice: body.voice, chars: content.length }
  }

  /** 语音识别。返回 { segments: [{start, end, text}], text, model }。 */
  async function transcribe({ bytes, name = 'audio.mp3', mime = 'audio/mpeg', model, connectionId, language, signal } = {}) {
    const s = settings().asr
    if (!bytes?.length) throw Object.assign(new Error('没有可识别的音频'), { code: 400 })
    const target = resolve('asr', connectionId || s.connectionId)
    const form = new FormData()
    form.append('file', new Blob([bytes], { type: mime }), name)
    form.append('model', text(model, 200) || s.model)
    form.append('response_format', 'verbose_json')
    form.append('timestamp_granularities[]', 'segment')
    if (language || s.language) form.append('language', language || s.language)
    const response = await fetchImpl(target.url('/audio/transcriptions'), { method: 'POST', headers: target.headers, body: form, redirect: 'error', signal: signal || AbortSignal.timeout(300000) })
    if (!response.ok) throw await failure(response)
    const raw = await response.text()
    let data
    try { data = JSON.parse(raw) } catch { data = { text: raw } }
    const segments = Array.isArray(data.segments) && data.segments.length
      ? data.segments.map((seg) => ({ start: Number(seg.start) || 0, end: Number(seg.end) || 0, text: String(seg.text || '').trim() })).filter((seg) => seg.text)
      : String(data.text || '').trim() ? [{ start: 0, end: Number(data.duration) || 0, text: String(data.text).trim() }] : []
    return { segments, text: String(data.text || segments.map((seg) => seg.text).join('')), duration: Number(data.duration) || (segments.at(-1)?.end ?? 0), model: text(model, 200) || s.model }
  }

  return { settings, save, ready, speak, transcribe }
}
