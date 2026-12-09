// FFmpeg 媒体处理：检测、探测、渲染参数构建与执行。纯参数构建函数可以单独测试。
import { spawn as nodeSpawn, spawnSync } from 'node:child_process'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'

export const RENDER_SIZES = {
  '9:16': [1080, 1920], '16:9': [1920, 1080], '1:1': [1080, 1080], '3:4': [1080, 1440], '4:3': [1440, 1080],
  '9:16-720': [720, 1280], '16:9-720': [1280, 720]
}
export const FIT_MODES = ['crop', 'pad', 'blur']
export const QUALITY_CRF = { high: 18, standard: 22, small: 28 }
const CAPTION_SIZE = { small: 13, medium: 17, large: 22 }
const CAPTION_ALIGN = { bottom: 2, middle: 5, top: 8 }
const H264 = ['libx264', 'h264_mf', 'libopenh264', 'h264_nvenc', 'h264_qsv', 'h264_amf']

const mediaError = (message, code = 400) => Object.assign(new Error(message), { code })
const isFile = (path) => { try { return statSync(path).isFile() } catch { return false } }
const listDir = (path) => { try { return readdirSync(path) } catch { return [] } }

/** winget 安装的 FFmpeg 不一定在当前进程的 PATH 中，直接到包目录里找。 */
function wingetFfmpeg(local) {
  if (!local) return []
  const root = join(local, 'Microsoft', 'WinGet', 'Packages')
  return listDir(root).filter((name) => /ffmpeg/i.test(name)).flatMap((pkg) => {
    const base = join(root, pkg)
    return [join(base, 'bin', 'ffmpeg.exe'), ...listDir(base).map((inner) => join(base, inner, 'bin', 'ffmpeg.exe'))]
  })
}

/** 按优先级找可运行的 ffmpeg，返回能力信息或 { available: false }。 */
export function findFfmpeg({ configured = '', env = process.env, home = '', root = '', run = spawnSync } = {}) {
  const win = process.platform === 'win32'
  const exe = win ? 'ffmpeg.exe' : 'ffmpeg'
  const local = env.LOCALAPPDATA || ''
  const profile = env.USERPROFILE || env.HOME || ''
  const candidates = [
    configured, env.IKUN_FFMPEG,
    home && join(home, 'runtime', exe), root && join(root, 'dist', 'runtime', exe), root && join(root, 'ffmpeg', 'bin', exe),
    'ffmpeg',
    ...(win ? [
      'C:\\ffmpeg\\bin\\ffmpeg.exe', 'C:\\Program Files\\ffmpeg\\bin\\ffmpeg.exe', 'D:\\ffmpeg\\bin\\ffmpeg.exe',
      local && join(local, 'Microsoft', 'WinGet', 'Links', 'ffmpeg.exe'), ...wingetFfmpeg(local),
      profile && join(profile, 'scoop', 'shims', 'ffmpeg.exe'),
      'C:\\ProgramData\\chocolatey\\bin\\ffmpeg.exe'
    ] : ['/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg', '/opt/homebrew/bin/ffmpeg'])
  ].filter(Boolean)
  const tried = []
  for (const candidate of [...new Set(candidates)]) {
    if (candidate !== 'ffmpeg' && !isFile(candidate)) continue
    tried.push(candidate)
    const result = run(candidate, ['-hide_banner', '-version'], { encoding: 'utf8', timeout: 8000, windowsHide: true })
    if (result.status !== 0 || !/ffmpeg version/i.test(result.stdout || '')) continue
    const version = /ffmpeg version (\S+)/i.exec(result.stdout)?.[1] || ''
    const filters = run(candidate, ['-hide_banner', '-filters'], { encoding: 'utf8', timeout: 8000, windowsHide: true }).stdout || ''
    const encoders = run(candidate, ['-hide_banner', '-encoders'], { encoding: 'utf8', timeout: 8000, windowsHide: true }).stdout || ''
    const has = (list, name) => new RegExp('^\\s*\\S+\\s+' + name + '\\s', 'm').test(list)
    const sibling = candidate === 'ffmpeg' ? 'ffprobe' : join(dirname(candidate), win ? 'ffprobe.exe' : 'ffprobe')
    const probeOk = (sibling === 'ffprobe' || isFile(sibling)) &&
      run(sibling, ['-hide_banner', '-version'], { encoding: 'utf8', timeout: 8000, windowsHide: true }).status === 0
    return {
      available: true, path: candidate, version, ffprobe: probeOk ? sibling : '',
      subtitles: has(filters, 'subtitles'), drawtext: has(filters, 'drawtext'), xfade: has(filters, 'xfade'),
      encoder: H264.find((name) => has(encoders, name)) || '', encoders: H264.filter((name) => has(encoders, name)), aac: has(encoders, 'aac')
    }
  }
  return { available: false, tried, error: tried.length ? '找到的 FFmpeg 无法运行' : '未找到 FFmpeg' }
}

function collect(child, signal) {
  return new Promise((resolve, reject) => {
    let stdout = ''
    let stderr = ''
    child.stdout?.setEncoding('utf8').on('data', (chunk) => { stdout += chunk; if (stdout.length > 4e6) stdout = stdout.slice(-4e6) })
    child.stderr?.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; if (stderr.length > 2e5) stderr = stderr.slice(-2e5) })
    const abort = () => child.kill()
    signal?.addEventListener('abort', abort, { once: true })
    child.on('error', reject)
    child.on('close', (code) => {
      signal?.removeEventListener('abort', abort)
      resolve({ code, stdout, stderr })
    })
  })
}

const seconds = (value) => {
  const match = /(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(value || '')
  return match ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) : 0
}

/** 探测时长、尺寸、音轨。没有 ffprobe 时解析 ffmpeg -i 输出。 */
export async function probeMedia(tool, path, { spawn = nodeSpawn } = {}) {
  if (!tool?.available) throw mediaError('请先安装或指定 FFmpeg', 412)
  if (!isFile(path)) throw mediaError('素材文件不存在', 404)
  if (tool.ffprobe) {
    const child = spawn(tool.ffprobe, ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', path], { windowsHide: true })
    const { code, stdout } = await collect(child)
    if (code === 0) {
      let data
      try { data = JSON.parse(stdout) } catch { data = null }
      if (data) {
        const video = data.streams?.find((s) => s.codec_type === 'video' && s.disposition?.attached_pic !== 1)
        const audio = data.streams?.find((s) => s.codec_type === 'audio')
        const rate = String(video?.avg_frame_rate || video?.r_frame_rate || '')
        const [num, den] = rate.split('/').map(Number)
        const rotation = Math.abs(Number(video?.tags?.rotate || video?.side_data_list?.find((s) => s.rotation !== undefined)?.rotation || 0))
        const swap = rotation === 90 || rotation === 270
        return {
          duration: Number(data.format?.duration) || Number(video?.duration) || 0,
          width: Number(swap ? video?.height : video?.width) || 0, height: Number(swap ? video?.width : video?.height) || 0,
          fps: num && den ? Math.round((num / den) * 100) / 100 : 0, hasVideo: Boolean(video), hasAudio: Boolean(audio)
        }
      }
    }
  }
  const child = spawn(tool.path, ['-hide_banner', '-i', path], { windowsHide: true })
  const { stderr } = await collect(child)
  const videoLine = /Stream #.*?Video: [^\n]*/.exec(stderr)?.[0] || ''
  const size = /(\d{2,5})x(\d{2,5})/.exec(videoLine)
  const fps = /([\d.]+) fps/.exec(videoLine)
  if (!/Input #0/.test(stderr)) throw mediaError('FFmpeg 无法读取此文件')
  return {
    duration: seconds(/Duration: ([\d:.]+)/.exec(stderr)?.[1]),
    width: size ? Number(size[1]) : 0, height: size ? Number(size[2]) : 0, fps: fps ? Number(fps[1]) : 0,
    hasVideo: Boolean(videoLine), hasAudio: /Stream #.*?Audio:/.test(stderr)
  }
}

const even = (value) => Math.max(2, Math.round(value / 2) * 2)
const num = (value) => Number(value.toFixed(3))

function srtTime(value) {
  const ms = Math.max(0, Math.round(value * 1000))
  const pad = (n, w = 2) => String(n).padStart(w, '0')
  return pad(Math.floor(ms / 3600000)) + ':' + pad(Math.floor(ms / 60000) % 60) + ':' + pad(Math.floor(ms / 1000) % 60) + ',' + pad(ms % 1000, 3)
}

/** 将长字幕按句读拆成多段，平均分配到片段时长内。 */
export function captionCues(text, start, length, maxChars = 22) {
  const clean = String(text || '').replace(/\r/g, '').trim()
  if (!clean || length <= 0) return []
  const parts = clean.split(/\n+|(?<=[。！？!?；;])/).map((s) => s.trim()).filter(Boolean)
  const merged = []
  for (const part of parts) {
    if (merged.length && (merged.at(-1) + part).length <= maxChars) merged[merged.length - 1] += part
    else merged.push(part)
  }
  const total = merged.reduce((sum, part) => sum + part.length, 0) || 1
  let cursor = start
  return merged.map((part, index) => {
    const span = index === merged.length - 1 ? start + length - cursor : length * (part.length / total)
    const cue = { start: cursor, end: cursor + span, text: part }
    cursor += span
    return cue
  })
}

export const TRANSITIONS = ['fade', 'dissolve', 'wipeleft', 'wiperight', 'slideleft', 'slideright', 'circleopen', 'fadeblack']

const assTime = (value) => {
  const cs = Math.max(0, Math.round(value * 100))
  return Math.floor(cs / 360000) + ':' + String(Math.floor(cs / 6000) % 60).padStart(2, '0') + ':' + String(Math.floor(cs / 100) % 60).padStart(2, '0') + '.' + String(cs % 100).padStart(2, '0')
}
const assText = (value) => String(value).replace(/\\/g, '＼').replace(/[{}]/g, '').replace(/\r?\n/g, '\\N')

/**
 * 构建 FFmpeg 渲染命令。
 * clips: [{ path, kind: 'video'|'image', start, length, hasAudio, caption, cues?, voice?: { path }, transition?: { type, duration } }]
 *   transition 是这个片段到下一个片段的转场（xfade），会和下一个片段重叠 duration 秒。
 * audioTracks: [{ path, at, start, length, volume }] 音频轨（配音、音效），按时间线位置混入，也会让背景音乐让位。
 * overlays: [{ text, start, end, position, size }] 文字轨（标题、说明文字）。
 * 返回 { args, duration, files }，files 需写入 cwd（字幕文件等），输出路径用 output。
 */
export function buildRender({ clips, width, height, fps = 30, fit = 'crop', crf = 22, encoder = 'libx264',
  captions = { enabled: false }, subtitleMode = 'subtitles', fontFile = '', originalVolume = 1,
  bgm = null, voiceVolume = 1, duck = true, audioTracks = [], overlays = [], xfade = true, output }) {
  if (!Array.isArray(clips) || !clips.length) throw mediaError('请至少加入一个片段')
  if (!FIT_MODES.includes(fit)) throw mediaError('未知画面适配方式')
  const W = even(width)
  const H = even(height)
  const args = ['-hide_banner', '-y', '-nostats', '-progress', 'pipe:1']
  const filters = []
  const files = []
  let input = 0
  const cues = []
  // 转场：和下一个片段重叠，时长不超过两个片段较短者的一半
  const overlap = clips.map((clip, i) => {
    const next = clips[i + 1]
    if (!xfade || !next || !TRANSITIONS.includes(clip.transition?.type)) return 0
    return num(Math.min(Math.max(0.1, Number(clip.transition.duration) || 0.5), num(clip.length) / 2, num(next.length) / 2))
  })
  const starts = []
  let cursor = 0
  clips.forEach((clip, i) => {
    const length = num(clip.length)
    if (!(length > 0)) throw mediaError('第 ' + (i + 1) + ' 个片段时长无效')
    starts.push(cursor)
    cursor += length - overlap[i]
  })
  const total = num(cursor)
  clips.forEach((clip, i) => {
    const length = num(clip.length)
    if (clip.kind === 'image') args.push('-loop', '1', '-framerate', String(fps), '-t', String(length), '-i', clip.path)
    else args.push('-ss', String(num(clip.start || 0)), '-t', String(length), '-i', clip.path)
    const videoIndex = input++
    let audioRef
    if (clip.kind !== 'image' && clip.hasAudio && originalVolume > 0) audioRef = videoIndex + ':a:0'
    else {
      args.push('-f', 'lavfi', '-t', String(length), '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000')
      audioRef = (input++) + ':a'
    }
    const tail = ',setsar=1,fps=' + fps + ',format=yuv420p,tpad=stop_mode=clone:stop_duration=' + length + ',trim=duration=' + length + ',setpts=PTS-STARTPTS[v' + i + ']'
    if (fit === 'crop') filters.push('[' + videoIndex + ':v]scale=' + W + ':' + H + ':force_original_aspect_ratio=increase,crop=' + W + ':' + H + tail)
    else if (fit === 'pad') filters.push('[' + videoIndex + ':v]scale=' + W + ':' + H + ':force_original_aspect_ratio=decrease,pad=' + W + ':' + H + ':(ow-iw)/2:(oh-ih)/2:color=black' + tail)
    else filters.push('[' + videoIndex + ':v]split=2[bg' + i + '][fg' + i + '];[bg' + i + ']scale=' + W + ':' + H + ':force_original_aspect_ratio=increase,crop=' + W + ':' + H + ',boxblur=24:2[bb' + i + '];[fg' + i + ']scale=' + W + ':' + H + ':force_original_aspect_ratio=decrease[ff' + i + '];[bb' + i + '][ff' + i + ']overlay=(W-w)/2:(H-h)/2' + tail)
    const volume = audioRef.endsWith(':a:0') && originalVolume !== 1 ? ',volume=' + originalVolume : ''
    filters.push('[' + audioRef + ']aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo' + volume + ',apad,atrim=0:' + length + ',asetpts=PTS-STARTPTS[a' + i + ']')
    // 字幕：有语音识别出的时间轴（clip.cues）就按它；否则把文字按长度均分到这个片段（不含转场重叠部分）
    const shown = length - overlap[i]
    if (captions.enabled && Array.isArray(clip.cues) && clip.cues.length) {
      for (const cue of clip.cues) {
        const start = Math.max(0, num(cue.start))
        const end = Math.min(length, num(cue.end))
        if (end > start && String(cue.text || '').trim()) cues.push({ start: starts[i] + start, end: starts[i] + end, text: String(cue.text).trim() })
      }
    } else if (captions.enabled && clip.caption) cues.push(...captionCues(clip.caption, starts[i], shown, W < H ? 14 : 22))
  })
  // 画面：没有转场的相邻片段直接拼接，有转场的用 xfade；声音对应用 concat / acrossfade
  let vLabel = '[v0]'
  let aLabel = '[a0]'
  let run = num(clips[0].length)
  if (!overlap.some((d) => d > 0)) {
    // 没有转场：一次拼接
    filters.push(clips.map((_, i) => '[v' + i + '][a' + i + ']').join('') + 'concat=n=' + clips.length + ':v=1:a=1[vc][ac]')
  } else for (let i = 1; i < clips.length; i++) {
    const d = overlap[i - 1]
    if (d > 0) {
      filters.push(vLabel + '[v' + i + ']xfade=transition=' + clips[i - 1].transition.type + ':duration=' + d + ':offset=' + num(run - d) + '[vx' + i + ']')
      filters.push(aLabel + '[a' + i + ']acrossfade=d=' + d + ':c1=tri:c2=tri[ax' + i + ']')
    } else {
      filters.push(vLabel + '[v' + i + ']concat=n=2:v=1:a=0[vx' + i + ']')
      filters.push(aLabel + '[a' + i + ']concat=n=2:v=0:a=1[ax' + i + ']')
    }
    vLabel = '[vx' + i + ']'
    aLabel = '[ax' + i + ']'
    run = num(run + num(clips[i].length) - d)
  }
  if (overlap.some((d) => d > 0)) filters.push(vLabel + 'null[vc]', aLabel + 'anull[ac]')

  // 人声轨：片段配音（按片段起点）+ 音频轨（按时间线位置），统一延迟后混成一条
  const narration = []
  clips.forEach((clip, i) => {
    if (!clip.voice?.path) return
    args.push('-i', clip.voice.path)
    narration.push({ ref: input++, at: starts[i], length: num(clip.length) - overlap[i], volume: voiceVolume, start: 0 })
  })
  for (const item of Array.isArray(audioTracks) ? audioTracks : []) {
    if (!item?.path || !(Number(item.at) < total)) continue
    args.push('-i', item.path)
    narration.push({ ref: input++, at: Math.max(0, num(Number(item.at) || 0)), start: Math.max(0, num(Number(item.start) || 0)), length: item.length > 0 ? num(item.length) : null, volume: Number.isFinite(Number(item.volume)) ? Number(item.volume) : 1 })
  }
  const hasVoice = narration.length > 0
  if (hasVoice) {
    narration.forEach((n, k) => {
      const ms = Math.round(n.at * 1000)
      const trim = 'atrim=start=' + n.start + (n.length ? ':duration=' + n.length : '') + ',asetpts=PTS-STARTPTS'
      filters.push('[' + n.ref + ':a:0]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,' + trim + ',volume=' + num(n.volume) + ',adelay=' + ms + '|' + ms + '[n' + k + ']')
    })
    const inputs = narration.map((_, k) => '[n' + k + ']').join('')
    filters.push((narration.length > 1 ? inputs + 'amix=inputs=' + narration.length + ':duration=longest:dropout_transition=0:normalize=0,' : inputs) + 'apad,atrim=0:' + total + '[vb]')
  }

  // 字幕和文字轨：烧录 ASS（字幕一种样式，文字轨按位置各一种样式）
  const texts = (Array.isArray(overlays) ? overlays : []).map((o) => ({ start: Math.max(0, num(Number(o.start) || 0)), end: Math.min(total, num(Number(o.end) || 0)), text: String(o.text || '').trim(),
    position: CAPTION_ALIGN[o.position] ? o.position : 'top', size: CAPTION_SIZE[o.size] ? o.size : 'large' })).filter((o) => o.text && o.end > o.start)
  let videoOut = '[vc]'
  if (cues.length || texts.length) {
    const capSize = CAPTION_SIZE[captions.size] || CAPTION_SIZE.medium
    const capAlign = CAPTION_ALIGN[captions.position] || CAPTION_ALIGN.bottom
    const px = (size) => Math.round(Math.min(W, H) * size / 288 * 1.15)
    if (subtitleMode === 'subtitles') {
      const margin = Math.round(H * 0.06)
      const style = (name, size, align, bold = -1) => 'Style: ' + name + ',Microsoft YaHei,' + px(size) + ',&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,' + bold + ',0,0,0,100,100,0,0,1,' + Math.max(2, Math.round(px(size) / 12)) + ',0,' + align + ',' + Math.round(W * 0.06) + ',' + Math.round(W * 0.06) + ',' + (align === 5 ? 0 : margin) + ',1'
      const styles = [style('Caption', capSize, capAlign)]
      for (const position of Object.keys(CAPTION_ALIGN)) for (const size of Object.keys(CAPTION_SIZE)) styles.push(style('T_' + position + '_' + size, CAPTION_SIZE[size] * (size === 'large' ? 1.25 : 1.1), CAPTION_ALIGN[position]))
      const events = [...cues.map((cue) => ['Caption', cue]), ...texts.map((o) => ['T_' + o.position + '_' + o.size, o])]
        .map(([name, cue]) => 'Dialogue: 0,' + assTime(cue.start) + ',' + assTime(cue.end) + ',' + name + ',,0,0,0,,' + assText(cue.text))
      files.push({ name: 'captions.ass', content: ['[Script Info]', 'ScriptType: v4.00+', 'PlayResX: ' + W, 'PlayResY: ' + H, 'WrapStyle: 0', 'ScaledBorderAndShadow: yes', '',
        '[V4+ Styles]', 'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
        ...styles, '', '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text', ...events, ''].join('\n') })
      files.push({ name: 'captions.srt', content: cues.map((cue, n) => (n + 1) + '\n' + srtTime(cue.start) + ' --> ' + srtTime(cue.end) + '\n' + cue.text + '\n').join('\n') })
      filters.push('[vc]subtitles=filename=captions.ass[vs]')
      videoOut = '[vs]'
    } else if (subtitleMode === 'drawtext' && fontFile) {
      const font = fontFile.replace(/\\/g, '/').replace(/:/g, '\\:')
      const yOf = (align) => align === 2 ? 'h-th-' + Math.round(H * 0.08) : align === 8 ? String(Math.round(H * 0.08)) : '(h-th)/2'
      let chain = '[vc]'
      const all = [...cues.map((cue) => ({ ...cue, size: capSize, align: capAlign })), ...texts.map((o) => ({ ...o, size: CAPTION_SIZE[o.size] * 1.2, align: CAPTION_ALIGN[o.position] }))]
      all.forEach((cue, n) => {
        files.push({ name: 'caption' + n + '.txt', content: cue.text })
        chain += (n ? ',' : '') + 'drawtext=fontfile=\'' + font + '\':textfile=caption' + n + '.txt:fontcolor=white:fontsize=' + px(cue.size) +
          ':borderw=3:bordercolor=black:x=(w-tw)/2:y=' + yOf(cue.align) + ':enable=\'between(t,' + num(cue.start) + ',' + num(cue.end) + ')\''
      })
      filters.push(chain + '[vs]')
      videoOut = '[vs]'
    } else throw mediaError('当前 FFmpeg 不支持烧录字幕（缺少 subtitles/drawtext 滤镜）')
  }
  let audioOut = '[ac]'
  const ducking = hasVoice && bgm?.path && duck !== false
  if (hasVoice) filters.push(ducking ? '[vb]asplit=2[vm][vk]' : '[vb]anull[vm]')
  if (bgm?.path) {
    args.push('-stream_loop', '-1', '-i', bgm.path)
    const fade = Math.max(0, total - 2)
    filters.push('[' + input + ':a:0]atrim=0:' + total + ',asetpts=PTS-STARTPTS,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,volume=' + num(bgm.volume ?? 0.6) + ',afade=t=out:st=' + num(fade) + ':d=2[bg]')
    // 有人声时背景音乐自动让位（侧链压缩）
    if (ducking) filters.push('[bg][vk]sidechaincompress=threshold=0.03:ratio=10:attack=15:release=400:makeup=1[bgd]')
    input++
  }
  const mixes = ['[ac]', ...(hasVoice ? ['[vm]'] : []), ...(bgm?.path ? [ducking ? '[bgd]' : '[bg]'] : [])]
  if (mixes.length > 1) {
    filters.push(mixes.join('') + 'amix=inputs=' + mixes.length + ':duration=first:dropout_transition=0:normalize=0[am]')
    audioOut = '[am]'
  }
  const codec = encoder === 'libx264' ? ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(crf)]
    : encoder === 'libopenh264' ? ['-c:v', 'libopenh264', '-b:v', crf <= 18 ? '12M' : crf <= 22 ? '8M' : '4M']
      : encoder ? ['-c:v', encoder, '-b:v', crf <= 18 ? '12M' : crf <= 22 ? '8M' : '4M'] : (() => { throw mediaError('FFmpeg 缺少 H.264 编码器') })()
  args.push('-filter_complex', filters.join(';'), '-map', videoOut, '-map', audioOut, ...codec,
    '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-t', String(total), output)
  return { args, duration: total, files, cues: cues.length }
}

/** 执行 FFmpeg，按 -progress 输出回报进度（0-100）。 */
export async function runFfmpeg(tool, args, { cwd, duration = 0, onProgress, signal, spawn = nodeSpawn } = {}) {
  if (!tool?.available) throw mediaError('请先安装或指定 FFmpeg', 412)
  const child = spawn(tool.path, args, { cwd, windowsHide: true })
  let buffer = ''
  child.stdout?.setEncoding('utf8').on('data', (chunk) => {
    buffer += chunk
    const lines = buffer.split('\n')
    buffer = lines.pop()
    for (const line of lines) {
      const match = /^out_time_(?:us|ms)=(\d+)/.exec(line.trim())
      if (match && duration > 0) onProgress?.(Math.min(99, Math.max(0, Math.round(Number(match[1]) / 1e6 / duration * 100))))
    }
  })
  const { code, stderr } = await collect(child, signal)
  if (signal?.aborted) throw Object.assign(new Error('已取消'), { name: 'AbortError', code: 499 })
  if (code !== 0) {
    const lines = stderr.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
    const useful = lines.filter((line) => /error|invalid|no such|not found|unable|failed|cannot|does not/i.test(line)).slice(-3)
    throw mediaError('FFmpeg 处理失败：' + (useful.join(' | ') || lines.slice(-2).join(' | ') || '退出码 ' + code).slice(0, 600), 422)
  }
  onProgress?.(100)
}

/** Windows 常见中文字体，drawtext 回退时使用。 */
export function systemFont() {
  const list = process.platform === 'win32'
    ? ['C:\\Windows\\Fonts\\msyhbd.ttc', 'C:\\Windows\\Fonts\\msyh.ttc', 'C:\\Windows\\Fonts\\simhei.ttf', 'C:\\Windows\\Fonts\\arial.ttf']
    : ['/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf']
  return list.find((path) => existsSync(path)) || ''
}
