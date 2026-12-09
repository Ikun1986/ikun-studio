// 按模型 ID 和模型目录推断模型能做什么：对话、生图还是生视频。
// 网关的 /models 通常只给 ID，所以目录里没有输出模态时按常见模型名判断。

const VIDEO_RE = /sora|veo-?\d|kling|seedance|hailuo|vidu|runway|pika|cogvideo|hunyuan-?video|mochi|ltx-?video|wan[\d.]*-?(?:t2v|i2v|vace|animate)|(?:^|[\/_.:-])(?:t2v|i2v|video)(?:[\/_.:-]|\d|$)/i
const IMAGE_RE = /gpt-image|dall-?e|flux|kolors|stable-?diffusion|sdxl|sd-?3|seedream|imagen|midjourney|qwen-image|cogview|ideogram|recraft|hidream|nano-?banana|wanx|(?:^|[\/_.:-])(?:t2i|image|img)(?:[\/_.:-]|\d|$)/i
const UNDERSTAND_RE = /vision|-vl\b|vl-|embed|caption|understand/i

/** 返回 'video' | 'image' | 'chat'。entry 是模型目录项（可带 outputModalities）。 */
export function modelKind(id, entry) {
  const out = Array.isArray(entry?.outputModalities) ? entry.outputModalities : []
  if (out.includes('video')) return 'video'
  if (out.includes('image') && !out.includes('text')) return 'image'
  if (out.length && out.includes('text') && !out.includes('image')) return 'chat'
  const name = String(id || '')
  if (!name || UNDERSTAND_RE.test(name)) return 'chat'
  if (VIDEO_RE.test(name)) return 'video'
  if (IMAGE_RE.test(name)) return 'image'
  return 'chat'
}

/** 一个文本连接上能看到的全部模型 ID：主模型、附加模型和目录里的模型。 */
export function connectionModelIds(conf, limit = 300) {
  const ids = [conf.model, ...(conf.extraModels || []), ...(conf.modelCatalog || []).map((entry) => entry.id)]
  return [...new Set(ids.filter((id) => typeof id === 'string' && id.trim()).map((id) => id.trim()))].slice(0, limit)
}

/** 按能力把一个文本连接上的模型分组。 */
export function splitByKind(conf) {
  const groups = { chat: [], image: [], video: [] }
  for (const id of connectionModelIds(conf)) {
    const entry = conf.modelCatalog?.find((item) => item.id === id)
    groups[modelKind(id, entry)].push(id)
  }
  return groups
}
