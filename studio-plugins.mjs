// 插件：把工作台的素材和时间线交给外部工具继续做。
// 内置：剪映草稿、达芬奇（FCPXML 时间线 + Studio 版脚本调色渲染）、Blender（命令行渲染与脚本）。
// 自定义：data\plugins\<文件夹>\plugin.json 声明工具，工作台按需启动命令行程序，用 JSON 交换参数和结果。
// 剪映草稿的 JSON 结构参照开源项目 pyJianYingDraft（Apache-2.0，https://github.com/GuanYixuan/pyJianYingDraft）。
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import { randomUUID } from 'node:crypto'

const pluginError = (message, code = 400) => Object.assign(new Error(message), { code })
const bounded = (value, limit) => String(value ?? '').trim().slice(0, limit)
const num = (value, min, max, fallback) => {
  const n = Number(value)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}
const hex = () => randomUUID().replace(/-/g, '')
const safeName = (value) => bounded(value, 60).replace(/[\x00-\x1f\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim() || 'IKUN'
const stamp = () => new Date().toISOString().replace(/\D/g, '').slice(0, 14)
const CANVAS = { '9:16': [1080, 1920], '16:9': [1920, 1080], '1:1': [1080, 1080], '3:4': [1080, 1440], '4:3': [1440, 1080] }

const str = (description, extra = {}) => ({ type: 'string', description, ...extra })
const clipsSchema = {
  type: 'array', description: 'Clips in order (or pass plan_id instead)', items: { type: 'object', additionalProperties: false, required: ['asset_id'], properties: {
    asset_id: str('Image or video asset id'), start: { type: 'number', description: 'Trim start (s)' }, end: { type: 'number', description: 'Trim end (s)' },
    duration: { type: 'number', description: 'Seconds to show an image' }, caption: str('Caption for this clip') } }
}
const timelineProps = {
  plan_id: str('Use the shots of this plan (their videos, else images) with their captions'), clips: clipsSchema,
  name: str('Name of the project / timeline'), size: str('9:16, 16:9, 1:1, 3:4 or 4:3 (default: from the plan or the first clip)'),
  bgm_asset_id: str('Optional audio asset id for background music')
}
/** 达芬奇 Studio 调色预设（CDL）。 */
export const LOOKS = {
  warm_film: { title: '暖色胶片', slope: [1.06, 1.0, 0.9], offset: [0.02, 0.0, -0.02], power: [1.0, 1.0, 1.05], saturation: 0.9 },
  teal_orange: { title: '青橙电影', slope: [1.08, 1.0, 0.95], offset: [0.0, 0.01, 0.03], power: [0.95, 1.0, 1.05], saturation: 1.1 },
  cool_moody: { title: '冷调情绪', slope: [0.92, 0.98, 1.08], offset: [-0.01, 0.0, 0.02], power: [1.08, 1.05, 1.0], saturation: 0.85 },
  high_contrast: { title: '高对比', slope: [1.15, 1.15, 1.15], offset: [-0.04, -0.04, -0.04], power: [1.1, 1.1, 1.1], saturation: 1.05 },
  faded_retro: { title: '复古褪色', slope: [0.9, 0.88, 0.82], offset: [0.06, 0.05, 0.04], power: [0.92, 0.95, 1.0], saturation: 0.75 },
  bw: { title: '黑白', slope: [1.05, 1.05, 1.05], offset: [0, 0, 0], power: [1.05, 1.05, 1.05], saturation: 0 }
}

export const BUILTIN_PLUGINS = [
  { id: 'jianying', name: '剪映', enName: 'CapCut (JianyingPro)', description: '把时间线（含字幕和配乐）生成剪映草稿，打开剪映就能接着剪。', docs: 'https://github.com/GuanYixuan/pyJianYingDraft' },
  { id: 'davinci', name: 'DaVinci Resolve 达芬奇', enName: 'DaVinci Resolve', description: '免费版：导出 FCPXML 时间线和 SRT 字幕，在达芬奇里导入。Studio 版：直接导入时间线、套调色风格或 LUT、渲染并取回成片。', docs: 'https://www.blackmagicdesign.com/products/davinciresolve' },
  { id: 'blender', name: 'Blender', enName: 'Blender', description: '在后台渲染 .blend 工程（单帧图片或动画视频），或运行 Blender Python 脚本建模，结果进素材库。', docs: 'https://docs.blender.org/manual/en/latest/advanced/command_line/' }
]

export const PLUGIN_TOOLS = [
  { plugin: 'jianying', name: 'jianying_export', title: '导出剪映草稿', local: true,
    description: 'Create a JianyingPro (CapCut China) draft from a plan or a list of clips: video track, captions and background music. The user opens JianyingPro to keep editing.',
    inputSchema: { type: 'object', additionalProperties: false, properties: timelineProps } },
  { plugin: 'davinci', name: 'davinci_export', title: '导出达芬奇时间线', local: true,
    description: 'Write an FCPXML timeline plus an SRT caption file that DaVinci Resolve (free or Studio) can import via File > Import > Timeline.',
    inputSchema: { type: 'object', additionalProperties: false, properties: timelineProps } },
  { plugin: 'davinci', name: 'davinci_grade', title: '达芬奇调色渲染', local: false,
    description: 'DaVinci Resolve Studio only: import the timeline into the open Resolve project, apply a color look (CDL preset) or a .cube LUT to every clip, optionally render and bring the result back into the library.',
    inputSchema: { type: 'object', additionalProperties: false, properties: { ...timelineProps,
      look: str('Color look: ' + Object.entries(LOOKS).map(([id, look]) => id + ' (' + look.title + ')').join(', '), { enum: Object.keys(LOOKS) }),
      lut_path: str('Optional absolute path of a .cube LUT'), render: { type: 'boolean', description: 'Render to MP4 and import the result (default false)' } } } },
  { plugin: 'blender', name: 'blender_render', title: 'Blender 渲染', local: false,
    description: 'Render a .blend file in the background with Blender: one frame as PNG, or the animation as MP4. The output is imported into the library.',
    inputSchema: { type: 'object', additionalProperties: false, required: ['blend_file'], properties: {
      blend_file: str('Absolute path of the .blend file'), frame: { type: 'integer', description: 'Frame to render (default: current frame)' },
      animation: { type: 'boolean', description: 'Render the whole animation to MP4' }, engine: str('CYCLES, BLENDER_EEVEE_NEXT or BLENDER_WORKBENCH'),
      resolution_x: { type: 'integer' }, resolution_y: { type: 'integer' }, samples: { type: 'integer', description: 'Cycles samples' } } } },
  { plugin: 'blender', name: 'blender_script', title: 'Blender 脚本', local: false,
    description: 'Run Blender Python (bpy) headless to build or change a scene, e.g. model objects, add lights and a camera. Optionally open a .blend first, save the result as a .blend and render a preview frame.',
    inputSchema: { type: 'object', additionalProperties: false, required: ['code'], properties: {
      code: str('Python code using bpy'), blend_file: str('Optional .blend to open first'), save_as: str('Optional absolute path to save the .blend'),
      render_preview: { type: 'boolean', description: 'Render one PNG preview of the result and import it' } } } }
]

// ---------- 剪映草稿模板（pyJianYingDraft assets，Apache-2.0）----------
const MATERIAL_KINDS = ['ai_translates', 'audio_balances', 'audio_effects', 'audio_fades', 'audio_track_indexes', 'audios', 'beats', 'canvases', 'chromas', 'color_curves',
  'digital_humans', 'drafts', 'effects', 'flowers', 'green_screens', 'handwrites', 'hsl', 'images', 'log_color_wheels', 'loudnesses', 'manual_deformations', 'masks',
  'material_animations', 'material_colors', 'multi_language_refs', 'placeholders', 'plugin_effects', 'primary_color_wheels', 'realtime_denoises', 'shapes', 'smart_crops',
  'smart_relights', 'sound_channel_mappings', 'speeds', 'stickers', 'tail_leaders', 'text_templates', 'texts', 'time_marks', 'transitions', 'video_effects', 'video_trackings',
  'videos', 'vocal_beautifys', 'vocal_separations']
function draftContent(width, height, fps) {
  const platform = { app_id: 3704, app_source: 'lv', app_version: '5.9.0', os: 'windows' }
  return {
    canvas_config: { height, ratio: 'original', width }, color_space: 0,
    config: { adjust_max_index: 1, attachment_info: [], combination_max_index: 1, export_range: null, extract_audio_last_index: 1, lyrics_recognition_id: '',
      lyrics_sync: true, lyrics_taskinfo: [], maintrack_adsorb: true, material_save_mode: 0, multi_language_current: 'none', multi_language_list: [],
      multi_language_main: 'none', multi_language_mode: 'none', original_sound_last_index: 1, record_audio_last_index: 1, sticker_max_index: 1,
      subtitle_keywords_config: null, subtitle_recognition_id: '', subtitle_sync: true, subtitle_taskinfo: [], system_font_list: [], video_mute: false, zoom_info_params: null },
    cover: null, create_time: 0, duration: 0, extra_info: null, fps, free_render_index_mode_on: false, group_container: null,
    id: randomUUID().toUpperCase(), keyframe_graph_list: [],
    keyframes: { adjusts: [], audios: [], effects: [], filters: [], handwrites: [], stickers: [], texts: [], videos: [] },
    last_modified_platform: platform, platform,
    materials: { ...Object.fromEntries(MATERIAL_KINDS.map((kind) => [kind, []])), common_mask: [] },
    mutable_config: null, name: '', new_version: '110.0.0', relationships: [], render_index_track_mode_on: false, retouch_cover: null,
    source: 'default', static_cover_image_path: '', time_marks: null, tracks: [], update_time: 0, version: 360000
  }
}
function draftMeta(name, duration) {
  return {
    cloud_package_completed_time: '', draft_cloud_capcut_purchase_info: '', draft_cloud_last_action_download: false, draft_cloud_materials: [],
    draft_cloud_purchase_info: '', draft_cloud_template_id: '', draft_cloud_tutorial_info: '', draft_cloud_videocut_purchase_info: '', draft_cover: '',
    draft_deeplink_url: '', draft_enterprise_info: { draft_enterprise_extra: '', draft_enterprise_id: '', draft_enterprise_name: '', enterprise_material: [] },
    draft_fold_path: '', draft_id: randomUUID().toUpperCase(), draft_is_ai_packaging_used: false, draft_is_ai_shorts: false, draft_is_ai_translate: false,
    draft_is_article_video_draft: false, draft_is_from_deeplink: 'false', draft_is_invisible: false,
    draft_materials: [0, 1, 2, 3, 6, 7, 8].map((type) => ({ type, value: [] })), draft_materials_copied_info: [], draft_name: name, draft_new_version: '',
    draft_removable_storage_device: '', draft_root_path: '', draft_segment_extra_info: [], draft_type: '', tm_draft_cloud_completed: '',
    tm_draft_cloud_modified: 0, tm_draft_removed: 0, tm_duration: duration
  }
}
const baseSegment = (materialId, target) => ({
  enable_adjust: true, enable_color_correct_adjust: false, enable_color_curves: true, enable_color_match_adjust: false, enable_color_wheels: true,
  enable_lut: true, enable_smart_color_adjust: false, last_nonzero_volume: 1.0, reverse: false, track_attribute: 0, track_render_index: 0, visible: true,
  id: hex(), material_id: materialId, target_timerange: target, common_keyframes: [], keyframe_refs: []
})
const clipSettings = (y = 0) => ({ alpha: 1.0, flip: { horizontal: false, vertical: false }, rotation: 0.0, scale: { x: 1.0, y: 1.0 }, transform: { x: 0.0, y } })
const speedMaterial = () => ({ curve_speed: null, id: hex(), mode: 0, speed: 1.0, type: 'speed' })

/** 按 pyJianYingDraft 的结构生成剪映草稿 JSON。clips 的时间单位为秒。 */
export function buildJianyingDraft({ name, width, height, fps = 30, clips, bgm }) {
  const us = (seconds) => Math.round(seconds * 1e6)
  const content = draftContent(width, height, fps)
  const m = content.materials
  const videoTrack = { attribute: 0, flag: 0, id: hex(), is_default_name: true, name: '', segments: [], type: 'video' }
  const textTrack = { attribute: 0, flag: 0, id: hex(), is_default_name: true, name: '', segments: [], type: 'text' }
  const audioTrack = { attribute: 0, flag: 0, id: hex(), is_default_name: true, name: '', segments: [], type: 'audio' }
  let cursor = 0
  for (const clip of clips) {
    const length = us(clip.length)
    const target = { start: cursor, duration: length }
    const material = {
      audio_fade: null, category_id: '', category_name: 'local', check_flag: 63487,
      crop: { upper_left_x: 0.0, upper_left_y: 0.0, upper_right_x: 1.0, upper_right_y: 0.0, lower_left_x: 0.0, lower_left_y: 1.0, lower_right_x: 1.0, lower_right_y: 1.0 },
      crop_ratio: 'free', crop_scale: 1.0, duration: clip.kind === 'image' ? 10800000000 : us(clip.sourceDuration), height: clip.height || height, id: hex(),
      local_material_id: '', material_id: '', material_name: clip.name, media_path: '', path: clip.path, type: clip.kind === 'image' ? 'photo' : 'video', width: clip.width || width
    }
    material.material_id = material.id
    const speed = speedMaterial()
    m.videos.push(material)
    m.speeds.push(speed)
    videoTrack.segments.push({ ...baseSegment(material.id, target), source_timerange: { start: clip.kind === 'image' ? 0 : us(clip.start), duration: length },
      speed: 1.0, volume: 1.0, extra_material_refs: [speed.id], is_tone_modify: false, clip: clipSettings(), uniform_scale: { on: true, value: 1.0 },
      hdr_settings: { intensity: 1.0, mode: 1, nits: 1000 } })
    if (clip.caption) {
      const text = clip.caption
      const styles = [{ fill: { alpha: 1.0, content: { render_type: 'solid', solid: { alpha: 1.0, color: [1.0, 1.0, 1.0] } } }, range: [0, text.length],
        size: 8.0, bold: false, italic: false, underline: false, strokes: [{ content: { solid: { alpha: 1.0, color: [0.0, 0.0, 0.0] } }, width: 0.08 }] }]
      const textMaterial = { id: hex(), content: JSON.stringify({ styles, text }), typesetting: 0, alignment: 1, letter_spacing: 0, line_spacing: 0.02, line_feed: 1,
        line_max_width: 0.82, force_apply_line_max_width: false, check_flag: 15, type: 'subtitle', global_alpha: 1.0 }
      m.texts.push(textMaterial)
      textTrack.segments.push({ ...baseSegment(textMaterial.id, { ...target }), source_timerange: null, speed: 1.0, volume: 1.0, extra_material_refs: [hex()],
        is_tone_modify: false, clip: clipSettings(-0.8), uniform_scale: { on: true, value: 1.0 } })
    }
    cursor += length
  }
  if (bgm) {
    const length = Math.min(cursor, us(bgm.duration || clips.reduce((sum, c) => sum + c.length, 0)))
    const audio = { app_id: 0, category_id: '', category_name: 'local', check_flag: 3, copyright_limit_type: 'none', duration: us(bgm.duration || length / 1e6),
      effect_id: '', formula_id: '', id: hex(), local_material_id: '', music_id: '', name: bgm.name, path: bgm.path, source_platform: 0, type: 'extract_music', wave_points: [] }
    audio.local_material_id = audio.id
    audio.music_id = audio.id
    const speed = speedMaterial()
    m.audios.push(audio)
    m.speeds.push(speed)
    audioTrack.segments.push({ ...baseSegment(audio.id, { start: 0, duration: length }), source_timerange: { start: 0, duration: length }, speed: 1.0, volume: 0.6,
      extra_material_refs: [speed.id], is_tone_modify: false, clip: null, hdr_settings: null })
  }
  content.tracks = [videoTrack, ...(audioTrack.segments.length ? [audioTrack] : []), ...(textTrack.segments.length ? [textTrack] : [])]
  content.tracks.forEach((track, index) => track.segments.forEach((segment) => { segment.render_index = index; segment.track_render_index = 0 }))
  content.duration = cursor
  return { content, meta: draftMeta(name, cursor) }
}

// ---------- FCPXML（达芬奇 / Final Cut 都能导入）----------
const xml = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const fileUrl = (path) => 'file://' + (path.startsWith('/') ? '' : '/') + encodeURI(path.replace(/\\/g, '/')).replace(/#/g, '%23').replace(/\?/g, '%3F')
export function buildFcpxml({ name, width, height, fps = 30, clips, bgm }) {
  const t = (seconds) => Math.max(0, Math.round(seconds * fps)) + '/' + fps + 's'
  const assets = []
  const ids = new Map()
  const assetFor = (item, kind) => {
    if (ids.has(item.path)) return ids.get(item.path)
    const id = 'r' + (ids.size + 2)
    ids.set(item.path, id)
    const duration = kind === 'image' ? '0s' : t(item.sourceDuration || item.duration || 0)
    assets.push('    <asset id="' + id + '" name="' + xml(item.name) + '" start="0s" duration="' + duration + '"' +
      (kind === 'audio' ? ' hasAudio="1" audioSources="1" audioChannels="2"' : ' hasVideo="1" format="r1"' + (kind === 'video' && item.hasAudio !== false ? ' hasAudio="1" audioSources="1" audioChannels="2"' : '')) +
      '>\n      <media-rep kind="original-media" src="' + xml(fileUrl(item.path)) + '"/>\n    </asset>')
    return id
  }
  let offset = 0
  const spine = clips.map((clip, index) => {
    const ref = assetFor(clip, clip.kind)
    const start = clip.kind === 'image' ? 0 : clip.start
    const music = index === 0 && bgm ? '\n        <asset-clip ref="' + assetFor(bgm, 'audio') + '" lane="-1" offset="' + t(start) + '" start="0s" duration="' +
      t(Math.min(clips.reduce((sum, c) => sum + c.length, 0), bgm.duration || Infinity)) + '" name="' + xml(bgm.name) + '" audioRole="music"/>\n      ' : ''
    const tag = clip.kind === 'image' ? 'video' : 'asset-clip'
    const line = '      <' + tag + ' ref="' + ref + '" offset="' + t(offset) + '" start="' + t(start) + '" duration="' + t(clip.length) + '" name="' + xml(clip.name) + '"' +
      (music ? '>' + music + '</' + tag + '>' : '/>')
    offset += clip.length
    return line
  })
  return '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE fcpxml>\n<fcpxml version="1.9">\n  <resources>\n' +
    '    <format id="r1" name="FFVideoFormat' + height + 'p' + fps + '" frameDuration="1/' + fps + 's" width="' + width + '" height="' + height + '"/>\n' + assets.join('\n') + '\n  </resources>\n' +
    '  <library>\n    <event name="IKUN Studio">\n      <project name="' + xml(name) + '">\n        <sequence format="r1" duration="' + t(offset) + '" tcStart="0s" tcFormat="NDF" audioLayout="stereo" audioRate="48k">\n' +
    '          <spine>\n' + spine.map((line) => '    ' + line).join('\n') + '\n          </spine>\n        </sequence>\n      </project>\n    </event>\n  </library>\n</fcpxml>\n'
}
export function buildSrt(clips) {
  const stamp = (seconds) => {
    const ms = Math.round(seconds * 1000)
    const pad = (n, w = 2) => String(n).padStart(w, '0')
    return pad(Math.floor(ms / 3600000)) + ':' + pad(Math.floor(ms / 60000) % 60) + ':' + pad(Math.floor(ms / 1000) % 60) + ',' + pad(ms % 1000, 3)
  }
  let at = 0
  const lines = []
  for (const clip of clips) {
    if (clip.caption) lines.push(lines.length / 4 + 1, stamp(at) + ' --> ' + stamp(at + clip.length), clip.caption, '')
    at += clip.length
  }
  return lines.join('\r\n')
}

// ---------- 达芬奇 Studio 脚本 ----------
const RESOLVE_SCRIPT = String.raw`
sys, json, os, time = __import__('sys'), __import__('json'), __import__('os'), __import__('time')
args = json.loads(sys.stdin.read())
def out(value):
    print(json.dumps(value, ensure_ascii=False)); sys.exit(0)
try:
    dvr = __import__('DaVinciResolveScript')
except Exception as error:
    out({"error": "找不到达芬奇脚本模块：" + str(error) + "。请确认安装了 DaVinci Resolve Studio，并使用 Python 3.6-3.11。"})
resolve = dvr.scriptapp("Resolve")
if not resolve:
    out({"error": "连不上达芬奇。请先打开 DaVinci Resolve Studio，并在 偏好设置 > 系统 > 常规 把“外部脚本使用”设为“本地”。免费版不支持外部脚本。"})
pm = resolve.GetProjectManager()
project = pm.GetCurrentProject() or pm.CreateProject(args["name"])
media_pool = project.GetMediaPool()
timeline = media_pool.ImportTimelineFromFile(args["fcpxml"], {"timelineName": args["name"], "importSourceClips": True})
if not timeline:
    out({"error": "达芬奇没能导入时间线：" + args["fcpxml"]})
project.SetCurrentTimeline(timeline)
if args.get("srt"):
    try:
        imported = media_pool.ImportMedia([args["srt"]])
        if imported: media_pool.AppendToTimeline(imported)
    except Exception:
        pass
graded = 0
for index in range(1, (timeline.GetTrackCount("video") or 0) + 1):
    for item in timeline.GetItemListInTrack("video", index) or []:
        if args.get("lut") and item.SetLUT(1, args["lut"]): graded += 1
        elif args.get("cdl") and item.SetCDL(args["cdl"]): graded += 1
result = {"project": project.GetName(), "timeline": timeline.GetName(), "graded": graded}
if args.get("render"):
    project.SetRenderSettings({"TargetDir": args["render_dir"], "CustomName": args["name"]})
    try: project.SetCurrentRenderFormatAndCodec("mp4", "H264")
    except Exception: pass
    job = project.AddRenderJob()
    if not job or not project.StartRendering(job):
        out({**result, "error": "达芬奇没能开始渲染，请检查渲染设置"})
    while project.IsRenderingInProgress():
        time.sleep(1)
    files = [os.path.join(args["render_dir"], f) for f in os.listdir(args["render_dir"]) if f.startswith(args["name"])]
    result["files"] = files
resolve.OpenPage("color")
out(result)
`

// ---------- Blender 脚本 ----------
const BLENDER_SETUP = String.raw`
bpy, json, os, sys, traceback = __import__('bpy'), __import__('json'), __import__('os'), __import__('sys'), __import__('traceback')
args = json.loads(os.environ["IKUN_BLENDER_ARGS"])
scene = bpy.context.scene
try:
    if args.get("code"):
        exec(compile(args["code"], "<ikun>", "exec"), {"bpy": bpy, "__name__": "__main__"})
    if args.get("engine"): scene.render.engine = args["engine"]
    if args.get("resolution_x"): scene.render.resolution_x = int(args["resolution_x"])
    if args.get("resolution_y"): scene.render.resolution_y = int(args["resolution_y"])
    if args.get("samples") and scene.render.engine == "CYCLES": scene.cycles.samples = int(args["samples"])
    if args.get("save_as"): bpy.ops.wm.save_as_mainfile(filepath=args["save_as"])
    if args.get("render"):
        if scene.camera is None:
            raise RuntimeError("场景里没有摄像机，无法渲染")
        scene.render.filepath = args["output"]
        if args.get("animation"):
            scene.render.image_settings.file_format = "FFMPEG"
            scene.render.ffmpeg.format = "MPEG4"
            scene.render.ffmpeg.codec = "H264"
            bpy.ops.render.render(animation=True)
        else:
            scene.render.image_settings.file_format = "PNG"
            if args.get("frame") is not None: scene.frame_set(int(args["frame"]))
            bpy.ops.render.render(write_still=True)
    print("IKUN_RESULT " + json.dumps({"ok": True, "objects": len(bpy.data.objects), "frame": scene.frame_current}))
except Exception as error:
    print("IKUN_RESULT " + json.dumps({"error": str(error), "trace": traceback.format_exc()[-1500:]}))
`

export function createPlugins(io) {
  const { studio, workbench } = io
  const env = io.env || process.env
  let config = { enabled: { jianying: true, davinci: true, blender: true }, paths: { jianyingDrafts: '', blender: '', python: '' }, ...(io.readConfig() || {}) }
  config.enabled = { jianying: true, davinci: true, blender: true, ...config.enabled }
  config.paths = { jianyingDrafts: '', blender: '', python: '', ...config.paths }
  const save = () => io.writeConfig(config)
  const exportsDir = (kind) => {
    const dir = join(io.dataDir, 'exports', kind)
    mkdirSync(dir, { recursive: true })
    return dir
  }

  // ---------- 路径探测 ----------
  const isFile = (path) => { try { return statSync(path).isFile() } catch { return false } }
  const isDir = (path) => { try { return statSync(path).isDirectory() } catch { return false } }
  function jianyingDrafts() {
    if (config.paths.jianyingDrafts) return config.paths.jianyingDrafts
    const local = env.LOCALAPPDATA
    const candidates = local ? [join(local, 'JianyingPro', 'User Data', 'Projects', 'com.lveditor.draft')] : []
    return candidates.find(isDir) || ''
  }
  function blenderPath() {
    if (config.paths.blender) return config.paths.blender
    if (io.platform === 'win32') {
      for (const root of [env.ProgramFiles, env['ProgramFiles(x86)']].filter(Boolean)) {
        const base = join(root, 'Blender Foundation')
        if (!isDir(base)) continue
        const versions = readdirSync(base).filter((name) => /^Blender/i.test(name)).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
        for (const name of versions) if (isFile(join(base, name, 'blender.exe'))) return join(base, name, 'blender.exe')
      }
      const steam = join(env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Steam', 'steamapps', 'common', 'Blender', 'blender.exe')
      return isFile(steam) ? steam : ''
    }
    return io.which?.('blender') || ''
  }
  function resolvePaths() {
    const program = env.PROGRAMDATA || 'C:\\ProgramData'
    const api = join(program, 'Blackmagic Design', 'DaVinci Resolve', 'Support', 'Developer', 'Scripting')
    const lib = join(env.ProgramFiles || 'C:\\Program Files', 'Blackmagic Design', 'DaVinci Resolve', 'fusionscript.dll')
    return { api, lib, installed: isDir(api) || isFile(lib) }
  }

  // ---------- 用户插件 ----------
  const pluginRoot = () => join(io.dataDir, 'plugins')
  function customPlugins() {
    const root = pluginRoot()
    if (!isDir(root)) return []
    const found = []
    for (const dir of readdirSync(root)) {
      const file = join(root, dir, 'plugin.json')
      if (!isFile(file)) continue
      try {
        const spec = JSON.parse(readFileSync(file, 'utf8'))
        const id = bounded(spec.id || dir, 40).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
        if (!id || BUILTIN_PLUGINS.some((p) => p.id === id)) continue
        const tools = (Array.isArray(spec.tools) ? spec.tools : []).slice(0, 20).flatMap((tool) => {
          const short = bounded(tool?.name, 40).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
          if (!short || !tool.command) return []
          return [{ plugin: id, name: ('plugin_' + id + '_' + short).slice(0, 64), title: bounded(tool.title || tool.name, 60), local: false, custom: true,
            description: bounded(tool.description, 1000) || short, inputSchema: tool.parameters && typeof tool.parameters === 'object' ? tool.parameters : { type: 'object', properties: {} },
            command: String(tool.command), args: Array.isArray(tool.args) ? tool.args.map(String) : [], timeout: num(tool.timeout, 5, 7200, 600), dir: join(root, dir) }]
        })
        found.push({ id, name: bounded(spec.name || id, 60), description: bounded(spec.description, 500), version: bounded(spec.version, 20), dir: join(root, dir), tools })
      } catch (error) { found.push({ id: dir, name: dir, error: '插件清单无法读取：' + error.message, tools: [] }) }
    }
    return found
  }
  const enabledFor = (id, custom) => custom ? config.enabled[id] === true : config.enabled[id] !== false
  function tools() {
    return [...PLUGIN_TOOLS.filter((tool) => enabledFor(tool.plugin)), ...customPlugins().filter((p) => enabledFor(p.id, true)).flatMap((p) => p.tools)]
  }
  /** 会运行外部程序（达芬奇、Blender、用户插件）的工具；只写文件的导出不算。 */
  const external = (name) => tools().some((tool) => tool.name === name && !tool.local)

  // ---------- 时间线 ----------
  async function timeline(args) {
    let items = Array.isArray(args.clips) ? args.clips : []
    let name = args.name
    let size = args.size
    if (args.plan_id) {
      const plan = workbench.getPlan(bounded(args.plan_id, 80))
      items = plan.shots.map((shot) => ({ asset_id: shot.videoAssetId || shot.imageAssetId, duration: shot.duration, caption: shot.dialogue })).filter((shot) => shot.asset_id)
      name ||= plan.title
      size ||= plan.platformInfo?.size
    }
    if (!items.length) throw pluginError('没有可导出的片段：请提供 clips，或者先给策划生成分镜画面')
    const clips = []
    for (const item of items.slice(0, 300)) {
      const record = studio.asset(bounded(item.asset_id, 80))
      const path = io.assetFile(record)
      if (!path) throw pluginError('素材文件不存在：' + record.name, 404)
      const kind = String(record.mime || '').split('/')[0]
      if (!['image', 'video'].includes(kind)) throw pluginError('只能放图片或视频：' + record.name)
      let info = {}
      try { info = await workbench.probe(record.id) } catch { /* 没有 FFmpeg 时用默认值 */ }
      const sourceDuration = kind === 'video' ? Number(info.duration) || num(item.duration, 0.5, 600, 5) : 0
      const start = kind === 'video' ? num(item.start, 0, sourceDuration, 0) : 0
      const end = kind === 'video' ? num(item.end, start + 0.1, sourceDuration, sourceDuration) : 0
      const length = kind === 'video' ? end - start : num(item.duration, 0.5, 600, 3)
      clips.push({ id: record.id, name: record.name, path, kind, width: info.width || 0, height: info.height || 0, start, sourceDuration, length, caption: bounded(item.caption, 300), hasAudio: info.hasAudio !== false })
    }
    let bgm = null
    if (args.bgm_asset_id) {
      const record = studio.asset(bounded(args.bgm_asset_id, 80))
      const path = io.assetFile(record)
      if (!path) throw pluginError('配乐文件不存在', 404)
      let info = {}
      try { info = await workbench.probe(record.id) } catch { /* 默认 */ }
      bgm = { name: record.name, path, duration: Number(info.duration) || 0 }
    }
    const [width, height] = CANVAS[size] || (clips[0].width && clips[0].height ? [clips[0].width, clips[0].height] : CANVAS['9:16'])
    return { name: safeName(name || clips[0].name.replace(extname(clips[0].name), '')), width, height, clips, bgm }
  }

  async function runProcess(command, args, { input = '', cwd, extraEnv = {}, timeout = 600, signal } = {}) {
    return new Promise((done, fail) => {
      let child
      try {
        child = io.spawn(command, args, { cwd, env: { ...process.env, ...extraEnv }, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
      } catch (error) { return fail(pluginError('无法启动 ' + command + '：' + error.message, 500)) }
      let stdout = '', stderr = ''
      const timer = setTimeout(() => { child.kill(); fail(pluginError(basename(command) + ' 运行超时（' + timeout + ' 秒）', 504)) }, timeout * 1000)
      const abort = () => { child.kill(); fail(Object.assign(new Error('已停止'), { name: 'AbortError', code: 499 })) }
      signal?.addEventListener('abort', abort, { once: true })
      child.stdout.on('data', (chunk) => { stdout = (stdout + chunk).slice(-200000) })
      child.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-20000) })
      child.on('error', (error) => { clearTimeout(timer); fail(pluginError(error.code === 'ENOENT' ? '找不到程序：' + command : error.message, error.code === 'ENOENT' ? 404 : 500)) })
      child.on('close', (code) => { clearTimeout(timer); signal?.removeEventListener('abort', abort); done({ code, stdout, stderr }) })
      child.stdin.on('error', () => { /* 子进程提前退出 */ })
      child.stdin.end(input)
    })
  }
  async function importOutputs(files, projectId) {
    const saved = []
    for (const file of files.filter(isFile).slice(0, 20)) saved.push(await io.importLocal(file, projectId || ''))
    return saved.map((record) => ({ id: record.id, name: record.name, type: String(record.mime || '').split('/')[0] }))
  }

  // ---------- 内置工具 ----------
  const handlers = {
    jianying_export: async (args) => {
      const line = await timeline(args)
      const root = jianyingDrafts()
      const target = root || exportsDir('jianying')
      let folder = join(target, line.name)
      if (existsSync(folder)) folder = join(target, line.name + ' ' + stamp())
      mkdirSync(folder, { recursive: true })
      const { content, meta } = buildJianyingDraft({ ...line, name: basename(folder) })
      writeFileSync(join(folder, 'draft_content.json'), JSON.stringify(content, null, 4), 'utf8')
      writeFileSync(join(folder, 'draft_meta_info.json'), JSON.stringify(meta, null, 4), 'utf8')
      return { draft: basename(folder), folder, clips: line.clips.length, captions: line.clips.filter((c) => c.caption).length, seconds: Math.round(content.duration / 1e5) / 10,
        hint: root ? '打开剪映，在草稿列表里找到「' + basename(folder) + '」（看不到时重启剪映刷新列表）。' : '没有找到剪映草稿文件夹，草稿先放在了这里；请在「设置 → 插件」填写剪映草稿文件夹，或把整个文件夹复制到剪映草稿目录。' }
    },
    davinci_export: async (args) => {
      const line = await timeline(args)
      const dir = join(exportsDir('davinci'), line.name + ' ' + stamp())
      mkdirSync(dir, { recursive: true })
      const fcpxml = join(dir, line.name + '.fcpxml')
      writeFileSync(fcpxml, buildFcpxml(line), 'utf8')
      const srt = line.clips.some((c) => c.caption) ? join(dir, line.name + '.srt') : ''
      if (srt) writeFileSync(srt, '\ufeff' + buildSrt(line.clips), 'utf8')
      return { fcpxml, srt: srt || undefined, folder: dir, clips: line.clips.length,
        hint: '在达芬奇里：文件 → 导入 → 时间线，选择这个 .fcpxml；字幕在媒体池导入 .srt 后拖到时间线。' }
    },
    davinci_grade: async (args, ctx = {}) => {
      if (io.platform !== 'win32') throw pluginError('达芬奇脚本目前只支持 Windows')
      const paths = resolvePaths()
      if (!paths.installed) throw pluginError('没有找到 DaVinci Resolve。这个工具需要 DaVinci Resolve Studio（付费版）；免费版请用「导出达芬奇时间线」。', 404)
      const exported = await handlers.davinci_export(args)
      const look = args.look && LOOKS[args.look]
      const cdl = look ? { NodeIndex: '1', Slope: look.slope.join(' '), Offset: look.offset.join(' '), Power: look.power.join(' '), Saturation: String(look.saturation) } : null
      const lut = bounded(args.lut_path, 1000)
      if (lut && !isFile(lut)) throw pluginError('LUT 文件不存在：' + lut, 404)
      const renderDir = args.render ? join(exported.folder, 'render') : ''
      if (renderDir) mkdirSync(renderDir, { recursive: true })
      const name = basename(exported.fcpxml, '.fcpxml')
      const python = config.paths.python || 'py'
      const pyArgs = python === 'py' ? ['-3', '-c', RESOLVE_SCRIPT] : ['-c', RESOLVE_SCRIPT]
      const result = await runProcess(python, pyArgs, {
        input: JSON.stringify({ name, fcpxml: exported.fcpxml, srt: exported.srt, lut, cdl, render: Boolean(args.render), render_dir: renderDir }),
        extraEnv: { RESOLVE_SCRIPT_API: paths.api, RESOLVE_SCRIPT_LIB: paths.lib, PYTHONPATH: [join(paths.api, 'Modules'), process.env.PYTHONPATH].filter(Boolean).join(';'), PYTHONIOENCODING: 'utf-8' },
        timeout: args.render ? 3600 : 300, signal: ctx.signal
      })
      let out
      try { out = JSON.parse(result.stdout.trim().split('\n').at(-1)) } catch { throw pluginError('达芬奇脚本没有返回结果：' + (result.stderr || result.stdout).slice(-600), 502) }
      if (out.error) throw pluginError(out.error, 502)
      const imported = out.files?.length ? await importOutputs(out.files, ctx.projectId) : []
      return { ...out, look: look?.title, lut: lut || undefined, fcpxml: exported.fcpxml, imported }
    },
    blender_render: async (args, ctx = {}) => {
      const blender = blenderPath()
      if (!blender) throw pluginError('没有找到 Blender。请安装 Blender，或在「设置 → 插件」填写 blender.exe 的路径。', 404)
      const file = bounded(args.blend_file, 1000)
      if (!isFile(file)) throw pluginError('.blend 文件不存在：' + file, 404)
      const dir = join(exportsDir('blender'), safeName(basename(file, '.blend')) + ' ' + stamp())
      mkdirSync(dir, { recursive: true })
      return runBlender(blender, file, { ...args, render: true, output: join(dir, args.animation ? 'render_' : 'frame_'), code: '' }, dir, ctx)
    },
    blender_script: async (args, ctx = {}) => {
      const blender = blenderPath()
      if (!blender) throw pluginError('没有找到 Blender。请安装 Blender，或在「设置 → 插件」填写 blender.exe 的路径。', 404)
      const file = bounded(args.blend_file, 1000)
      if (file && !isFile(file)) throw pluginError('.blend 文件不存在：' + file, 404)
      const dir = join(exportsDir('blender'), 'script ' + stamp())
      mkdirSync(dir, { recursive: true })
      const saveAs = bounded(args.save_as, 1000) || join(dir, 'scene.blend')
      return runBlender(blender, file, { code: String(args.code || ''), save_as: saveAs, render: Boolean(args.render_preview), output: join(dir, 'preview_') }, dir, ctx)
    }
  }
  async function runBlender(blender, file, options, dir, ctx) {
    const cli = ['--factory-startup', '-b', ...(file ? [file] : []), '--python-expr', BLENDER_SETUP]
    const result = await runProcess(blender, cli, { extraEnv: { IKUN_BLENDER_ARGS: JSON.stringify(options) }, timeout: options.animation ? 7200 : 1800, signal: ctx.signal })
    const line = result.stdout.split('\n').reverse().find((row) => row.startsWith('IKUN_RESULT '))
    if (!line) throw pluginError('Blender 没有完成：' + (result.stderr || result.stdout).slice(-800), 502)
    const out = JSON.parse(line.slice('IKUN_RESULT '.length))
    if (out.error) throw pluginError('Blender 脚本出错：' + out.error + (out.trace ? '\n' + out.trace : ''), 422)
    const files = isDir(dir) ? readdirSync(dir).filter((name) => /\.(png|mp4)$/i.test(name)).map((name) => join(dir, name)) : []
    const imported = await importOutputs(files, ctx.projectId)
    return { ...out, folder: dir, saved: options.save_as && isFile(options.save_as) ? options.save_as : undefined, imported }
  }

  async function runCustom(tool, args, ctx = {}) {
    const dir = join(exportsDir('plugins'), tool.plugin + ' ' + stamp())
    mkdirSync(dir, { recursive: true })
    const result = await runProcess(tool.command, tool.args, { cwd: tool.dir, timeout: tool.timeout, signal: ctx.signal,
      input: JSON.stringify({ tool: tool.name, arguments: args, output_dir: dir }), extraEnv: { IKUN_OUTPUT_DIR: dir, IKUN_DATA: io.dataDir, PYTHONIOENCODING: 'utf-8' } })
    const last = result.stdout.trim().split('\n').at(-1) || ''
    let out
    try { out = JSON.parse(last) } catch { out = { output: result.stdout.slice(-4000) } }
    if (result.code !== 0 && !out.error) out.error = '插件退出码 ' + result.code + '：' + result.stderr.slice(-600)
    if (out.error) throw pluginError(String(out.error).slice(0, 1000), 422)
    const files = [...(Array.isArray(out.files) ? out.files.map(String) : []), ...readdirSync(dir).map((name) => join(dir, name))]
    out.imported = await importOutputs([...new Set(files)].filter((path) => /\.(png|jpe?g|webp|mp4|mov|webm|mp3|wav|m4a)$/i.test(path)), ctx.projectId)
    return out
  }

  async function call(name, args = {}, ctx = {}) {
    const tool = tools().find((item) => item.name === name)
    if (!tool) throw pluginError('插件工具不存在或未启用：' + name, 404)
    if (tool.custom) return runCustom(tool, args, ctx)
    return handlers[name](args, ctx)
  }

  // ---------- 设置页 ----------
  function status() {
    const resolve = resolvePaths()
    return {
      builtin: BUILTIN_PLUGINS.map((p) => ({ ...p, enabled: enabledFor(p.id), tools: PLUGIN_TOOLS.filter((tool) => tool.plugin === p.id).map(({ name, title, description, local }) => ({ name, title, description, local })) })),
      custom: customPlugins().map((p) => ({ id: p.id, name: p.name, description: p.description, version: p.version, error: p.error, enabled: enabledFor(p.id, true), dir: p.dir,
        tools: p.tools.map(({ name, title, description }) => ({ name, title, description })) })),
      paths: { ...config.paths },
      detected: { jianyingDrafts: jianyingDrafts(), blender: blenderPath(), resolve: resolve.installed, platform: io.platform },
      folder: pluginRoot(), looks: Object.fromEntries(Object.entries(LOOKS).map(([id, look]) => [id, look.title]))
    }
  }
  function update(body = {}) {
    if (body.enabled && typeof body.enabled === 'object') {
      for (const [id, value] of Object.entries(body.enabled)) if (typeof value === 'boolean' && /^[a-z0-9_]{1,40}$/.test(id)) config.enabled[id] = value
    }
    if (body.paths && typeof body.paths === 'object') {
      for (const key of ['jianyingDrafts', 'blender', 'python']) {
        if (body.paths[key] === undefined) continue
        const value = bounded(body.paths[key], 700)
        if (value && key !== 'python' && !/^(?:[a-zA-Z]:[\\/]|\\\\|\/)/.test(value)) throw pluginError('请填写绝对路径')
        config.paths[key] = value
      }
    }
    save()
    mkdirSync(pluginRoot(), { recursive: true })
    return status()
  }
  return { tools, call, external, status, update, folder: pluginRoot }
}

/** 示例插件：放到 data\plugins\hello\ 下即可在设置里看到。 */
export const EXAMPLE_PLUGIN = {
  'plugin.json': JSON.stringify({
    id: 'hello', name: '示例插件', version: '1.0.0', description: '演示插件怎么写：读取参数，写出文件，返回 JSON。',
    tools: [{ name: 'echo', title: '回显文字', description: 'Write the given text into a .txt file and return it.', command: 'node', args: ['main.mjs'], timeout: 30,
      parameters: { type: 'object', properties: { text: { type: 'string', description: 'Text to write' } }, required: ['text'] } }]
  }, null, 2),
  'main.mjs': [
    "// 标准输入：{ tool, arguments, output_dir }；标准输出最后一行打印 JSON 结果。",
    "// 写进 output_dir 的图片、视频、音频会自动进素材库；出错时返回 { \"error\": \"原因\" }。",
    "import { readFileSync, writeFileSync } from 'node:fs'",
    "import { join } from 'node:path'",
    "const input = JSON.parse(readFileSync(0, 'utf8'))",
    "const file = join(input.output_dir, 'echo.txt')",
    "writeFileSync(file, String(input.arguments.text || ''))",
    "console.log(JSON.stringify({ ok: true, file }))",
    ''
  ].join('\n')
}
