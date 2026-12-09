// 平台数据看板：从创作者中心接口响应中提取作品数据，YouTube Data API，B站公开接口；按时间保存快照。
import { createHash } from 'node:crypto'

export const MONITOR_PLATFORMS = {
  douyin: { name: '抖音', login: 'https://creator.douyin.com/creator-micro/content/manage', hosts: ['douyin.com', 'iesdouyin.com', 'snssdk.com'] },
  xiaohongshu: { name: '小红书', login: 'https://creator.xiaohongshu.com/new/note-manager', hosts: ['xiaohongshu.com', 'xhscdn.com'] },
  bilibili: { name: 'B站', login: 'https://member.bilibili.com/platform/upload-manager/article', hosts: ['bilibili.com'] },
  youtube: { name: 'YouTube', login: 'https://studio.youtube.com/', hosts: ['youtube.com', 'googleapis.com'] }
}

const monitorError = (message, code = 400) => Object.assign(new Error(message), { code })
const records = (value) => Array.isArray(value) ? value : []
const nowIso = () => new Date().toISOString()

const ID_KEYS = ['aweme_id', 'item_id', 'note_id', 'noteId', 'bvid', 'videoId', 'video_id', 'itemId', 'aid', 'id']
const TITLE_KEYS = ['title', 'display_title', 'desc', 'caption', 'name', 'description']
const METRICS = {
  views: ['play_count', 'playCount', 'view_count', 'viewCount', 'views', 'view', 'play', 'vv', 'read_count', 'readCount', 'impCount', 'imp_count', 'exposure', 'watch_count'],
  likes: ['digg_count', 'diggCount', 'like_count', 'likeCount', 'liked_count', 'likedCount', 'likes', 'like', 'likes_count'],
  comments: ['comment_count', 'commentCount', 'comments_count', 'comments', 'comment', 'reply', 'replies'],
  shares: ['share_count', 'shareCount', 'shares', 'share', 'forward_count', 'forwardCount'],
  favorites: ['collect_count', 'collectCount', 'collected_count', 'collectedCount', 'favorite', 'favorites', 'favorite_count', 'favoriteCount', 'fav', 'coin']
}
const NESTED = ['statistics', 'stat', 'stats', 'metrics', 'interact_info', 'interactInfo', 'data_info', 'note_data', 'counts', 'publicMetrics', 'Archive', 'archive', 'arc', 'note_card']
const COVER_KEYS = ['cover', 'cover_url', 'coverUrl', 'pic', 'thumbnail', 'thumbnails', 'image', 'images_list', 'video_cover']
const TIME_KEYS = ['create_time', 'ptime', 'pubtime', 'createTime', 'publish_time', 'publishTime', 'pubdate', 'ctime', 'post_time', 'time', 'publishedAt', 'timePublishedSeconds']
const FOLLOWER_KEYS = ['follower_count', 'followerCount', 'fans', 'fans_count', 'fansCount', 'follower', 'mfans', 'subscriberCount', 'subscriber_count']

function number(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const match = /^([\d.,]+)\s*(万|w|亿|k|m)?$/i.exec(value.trim())
    if (!match) return undefined
    const base = Number(match[1].replace(/,/g, ''))
    const unit = (match[2] || '').toLowerCase()
    return Math.round(base * ({ '万': 1e4, w: 1e4, '亿': 1e8, k: 1e3, m: 1e6 }[unit] || 1))
  }
  if (value && typeof value === 'object') return number(value.simpleText ?? value.value ?? value.count)
  return undefined
}
function text(value) {
  if (typeof value === 'string') return value
  if (value && typeof value === 'object') return text(value.simpleText ?? value.text ?? value.title ?? value.runs?.map((r) => r.text).join(''))
  return ''
}
function cover(value) {
  if (!value) return ''
  if (typeof value === 'string') return /^https?:\/\//.test(value) ? value : value.startsWith('//') ? 'https:' + value : ''
  if (Array.isArray(value)) return cover(value.at(-1))
  return cover(value.url_list?.[0] || value.url || value.urlDefault || value.thumbnails || value.high || value.medium || value.default)
}
function time(value) {
  const n = number(value)
  if (n) return new Date(n < 1e12 ? n * 1000 : n).toISOString()
  if (typeof value === 'string' && !Number.isNaN(Date.parse(value))) return new Date(value).toISOString()
  return ''
}

/** 在任意 JSON 中找出“作品”对象和“账号”对象。结构变化时依靠字段名启发式识别。 */
export function extractWorks(payload) {
  const works = new Map()
  let account = null
  const seen = new WeakSet()
  const walk = (node, depth) => {
    if (!node || typeof node !== 'object' || depth > 12 || seen.has(node)) return
    seen.add(node)
    if (Array.isArray(node)) { for (const item of node.slice(0, 500)) walk(item, depth + 1); return }
    const pools = [node, ...NESTED.map((key) => node[key]).filter((v) => v && typeof v === 'object' && !Array.isArray(v))]
    const pick = (keys) => { for (const pool of pools) for (const key of keys) if (pool[key] !== undefined && pool[key] !== null) return pool[key]; return undefined }
    const metrics = {}
    for (const [field, keys] of Object.entries(METRICS)) {
      const value = number(pick(keys))
      if (value !== undefined && value >= 0) metrics[field] = value
    }
    let idKey
    let idValue
    for (const pool of pools) {
      idKey = ID_KEYS.find((key) => typeof pool[key] === 'string' || typeof pool[key] === 'number')
      if (idKey) { idValue = pool[idKey]; break }
    }
    const title = text(pick(TITLE_KEYS))
    const metricCount = Object.keys(metrics).length
    if (idKey && metricCount >= 1 && (title || metricCount >= 2) && idKey !== 'id' || (idKey === 'id' && metricCount >= 2 && title)) {
      const id = String(idValue)
      const previous = works.get(id)
      works.set(id, {
        id, title: (title || previous?.title || '').slice(0, 300), cover: cover(pick(COVER_KEYS)) || cover(node.video?.cover || node.video?.origin_cover) || previous?.cover || '',
        publishedAt: time(pick(TIME_KEYS)) || previous?.publishedAt || '',
        metrics: { ...previous?.metrics, ...Object.fromEntries(Object.entries(metrics).map(([k, v]) => [k, Math.max(v, previous?.metrics?.[k] || 0)])) }
      })
    }
    const followers = number(pick(FOLLOWER_KEYS))
    const nickname = text(node.nickname ?? node.uname ?? node.nick_name ?? node.author_name ?? node.channelTitle ?? node.userName)
    if (followers !== undefined && nickname && (!account || followers >= account.followers)) account = { name: nickname.slice(0, 80), followers, avatar: cover(node.avatar ?? node.face ?? node.avatar_thumb ?? node.image) }
    for (const value of Object.values(node)) if (value && typeof value === 'object') walk(value, depth + 1)
  }
  walk(payload, 0)
  return { works: [...works.values()], account }
}

function workUrl(platform, id) {
  return {
    douyin: 'https://www.douyin.com/video/' + id, xiaohongshu: 'https://www.xiaohongshu.com/explore/' + id,
    bilibili: /^BV/i.test(id) ? 'https://www.bilibili.com/video/' + id : 'https://www.bilibili.com/video/av' + id,
    youtube: 'https://www.youtube.com/watch?v=' + id
  }[platform]
}

// B站 WBI 签名（公开网页接口需要）
const MIXIN = [46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13, 37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4, 22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52]
export function wbiSign(params, imgKey, subKey, now = Math.floor(Date.now() / 1000)) {
  const raw = imgKey + subKey
  const mixin = MIXIN.map((i) => raw[i]).join('').slice(0, 32)
  const query = Object.keys({ ...params, wts: now }).sort().map((key) => {
    const value = String(key === 'wts' ? now : params[key]).replace(/[!'()*]/g, '')
    return encodeURIComponent(key) + '=' + encodeURIComponent(value)
  }).join('&')
  return query + '&w_rid=' + createHash('md5').update(query + mixin).digest('hex')
}

export function createMonitor({ read, save, seal = (v) => v, open = (v) => v, fetch: fetcher = fetch }) {
  let state = (() => {
    const value = read() || {}
    return { schema: 1, accounts: value.accounts || {}, works: value.works || {}, captures: value.captures || {}, settings: value.settings || {} }
  })()
  const commit = (fn) => { const draft = structuredClone(state); const r = fn(draft); save(draft); state = draft; return r }

  function snapshotPush(list, point, limit = 180) {
    const last = list.at(-1)
    // 同一小时内只保留最新一个点
    if (last && last.at.slice(0, 13) === point.at.slice(0, 13)) list[list.length - 1] = point
    else list.push(point)
    if (list.length > limit) list.splice(0, list.length - limit)
  }
  function store(platform, { works, account }, source) {
    if (!MONITOR_PLATFORMS[platform]) throw monitorError('未知平台')
    if (!works.length && !account) return { works: 0 }
    const at = nowIso()
    return commit((draft) => {
      const bucket = draft.works[platform] ||= {}
      for (const work of works.slice(0, 2000)) {
        const row = bucket[work.id] ||= { id: work.id, history: [] }
        Object.assign(row, { title: work.title || row.title || '', cover: work.cover || row.cover || '', publishedAt: work.publishedAt || row.publishedAt || '',
          url: work.url || row.url || workUrl(platform, work.id), metrics: { ...row.metrics, ...work.metrics }, updatedAt: at })
        snapshotPush(row.history, { at, ...row.metrics })
      }
      const accountRow = draft.accounts[platform] ||= { history: [] }
      if (account) {
        Object.assign(accountRow, { name: account.name || accountRow.name, avatar: account.avatar || accountRow.avatar, followers: account.followers ?? accountRow.followers })
        if (account.followers !== undefined) snapshotPush(accountRow.history, { at, followers: account.followers })
      }
      Object.assign(accountRow, { lastSync: at, source })
      return { works: works.length, account: Boolean(account) }
    })
  }

  /** 桌面宿主把创作者中心页面里的 JSON 响应转发到这里。 */
  function ingest({ platform, url, body }) {
    if (!MONITOR_PLATFORMS[platform]) throw monitorError('未知平台')
    let host
    try { host = new URL(url).hostname } catch { throw monitorError('来源地址无效') }
    if (!MONITOR_PLATFORMS[platform].hosts.some((h) => host === h || host.endsWith('.' + h))) throw monitorError('来源不属于该平台', 403)
    let payload = body
    if (typeof body === 'string') {
      const trimmed = body.replace(/^\)\]\}'\n?/, '').trim()
      try { payload = JSON.parse(trimmed) } catch { return { works: 0 } }
    }
    const found = extractWorks(payload)
    found.works.forEach((work) => { work.url = workUrl(platform, work.id) })
    const result = store(platform, found, 'login')
    if (result.works || result.account) commit((draft) => { draft.captures[platform] = { at: nowIso(), url: url.slice(0, 300) } })
    return { ...result, total: Object.keys(state.works[platform] || {}).length }
  }

  async function getJson(url, headers = {}) {
    let response
    try { response = await fetcher(url, { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36', ...headers }, signal: AbortSignal.timeout(20000) }) }
    catch (error) { throw monitorError('网络请求失败：' + (error.cause?.code || error.message), 502) }
    const data = await response.json().catch(() => null)
    if (!response.ok) throw monitorError((data?.error?.message || data?.message || 'HTTP ' + response.status), response.status === 403 ? 403 : 502)
    return data
  }

  async function syncYoutube() {
    const conf = state.settings.youtube
    if (!conf?.apiKey || !conf.channel) throw monitorError('请先填写 YouTube Data API Key 和频道（@handle 或 UC 开头的频道 ID）')
    const key = open(conf.apiKey)
    const api = 'https://www.googleapis.com/youtube/v3/'
    const channel = conf.channel.trim()
    const query = /^UC[\w-]{20,}$/.test(channel) ? 'id=' + channel : 'forHandle=' + encodeURIComponent(channel.startsWith('@') ? channel : '@' + channel)
    const info = await getJson(api + 'channels?part=snippet,statistics,contentDetails&' + query + '&key=' + key)
    const item = info?.items?.[0]
    if (!item) throw monitorError('找不到这个 YouTube 频道', 404)
    const uploads = item.contentDetails?.relatedPlaylists?.uploads
    const ids = []
    let page = ''
    for (let i = 0; i < 4 && uploads; i++) {
      const list = await getJson(api + 'playlistItems?part=contentDetails&maxResults=50&playlistId=' + uploads + (page ? '&pageToken=' + page : '') + '&key=' + key)
      ids.push(...records(list.items).map((entry) => entry.contentDetails?.videoId).filter(Boolean))
      page = list.nextPageToken
      if (!page) break
    }
    const works = []
    for (let i = 0; i < ids.length; i += 50) {
      const batch = await getJson(api + 'videos?part=snippet,statistics&id=' + ids.slice(i, i + 50).join(',') + '&key=' + key)
      for (const video of records(batch.items)) {
        const s = video.statistics || {}
        works.push({ id: video.id, title: video.snippet?.title || '', cover: video.snippet?.thumbnails?.medium?.url || '', publishedAt: video.snippet?.publishedAt || '',
          url: workUrl('youtube', video.id), metrics: Object.fromEntries(Object.entries({ views: s.viewCount, likes: s.likeCount, comments: s.commentCount, favorites: s.favoriteCount }).filter(([, v]) => v !== undefined).map(([k, v]) => [k, Number(v)])) })
      }
    }
    const stats = item.statistics || {}
    return store('youtube', { works, account: { name: item.snippet?.title || channel, avatar: item.snippet?.thumbnails?.default?.url || '', followers: stats.hiddenSubscriberCount ? undefined : Number(stats.subscriberCount || 0) } }, 'api')
  }

  async function syncBilibili() {
    const mid = String(state.settings.bilibili?.mid || '').trim()
    if (!/^\d{1,20}$/.test(mid)) throw monitorError('请填写 B站 UID（个人空间网址里的数字）')
    const headers = { referer: 'https://space.bilibili.com/' + mid, origin: 'https://space.bilibili.com' }
    const nav = await getJson('https://api.bilibili.com/x/web-interface/nav', headers)
    const keyOf = (url) => String(url || '').split('/').pop().split('.')[0]
    const img = keyOf(nav?.data?.wbi_img?.img_url)
    const sub = keyOf(nav?.data?.wbi_img?.sub_url)
    if (!img || !sub) throw monitorError('B站接口暂时不可用，请改用「登录同步」', 502)
    const stat = await getJson('https://api.bilibili.com/x/relation/stat?vmid=' + mid, headers).catch(() => null)
    const card = await getJson('https://api.bilibili.com/x/web-interface/card?mid=' + mid, headers).catch(() => null)
    const works = []
    for (let pn = 1; pn <= 4; pn++) {
      const list = await getJson('https://api.bilibili.com/x/space/wbi/arc/search?' + wbiSign({ mid, pn, ps: 50, order: 'pubdate' }, img, sub), headers)
      if (list?.code !== 0) throw monitorError('B站拒绝了公开查询（' + (list?.message || list?.code) + '）。请在桌面版使用「登录同步」', 502)
      const vlist = records(list.data?.list?.vlist)
      for (const v of vlist) works.push({ id: v.bvid, title: v.title, cover: v.pic?.startsWith('//') ? 'https:' + v.pic : v.pic, publishedAt: v.created ? new Date(v.created * 1000).toISOString() : '',
        url: workUrl('bilibili', v.bvid), metrics: { views: number(v.play) ?? 0, comments: v.comment ?? 0, favorites: v.favorites ?? 0 } })
      if (vlist.length < 50) break
    }
    return store('bilibili', { works, account: { name: card?.data?.card?.name || 'UID ' + mid, avatar: card?.data?.card?.face || '', followers: stat?.data?.follower } }, 'api')
  }

  function configure(platform, body) {
    if (!MONITOR_PLATFORMS[platform]) throw monitorError('未知平台')
    return commit((draft) => {
      const current = draft.settings[platform] || {}
      if (platform === 'youtube') {
        const key = String(body.apiKey || '').trim()
        draft.settings.youtube = { ...current, channel: String(body.channel ?? current.channel ?? '').trim().slice(0, 100),
          ...(key && !key.startsWith('••••') ? { apiKey: seal(key), keyPreview: key.slice(-4) } : {}) }
      } else if (platform === 'bilibili') {
        draft.settings.bilibili = { ...current, mid: String(body.mid ?? current.mid ?? '').trim().slice(0, 20) }
      }
      return publicSettings(draft.settings)
    })
  }
  const publicSettings = (settings) => ({
    youtube: { channel: settings.youtube?.channel || '', hasKey: Boolean(settings.youtube?.apiKey), keyPreview: settings.youtube?.keyPreview || '' },
    bilibili: { mid: settings.bilibili?.mid || '' }
  })
  async function sync(platform) {
    if (platform === 'youtube') return syncYoutube()
    if (platform === 'bilibili') return syncBilibili()
    throw monitorError('该平台需要在桌面版中「登录同步」')
  }
  function clear(platform) {
    if (!MONITOR_PLATFORMS[platform]) throw monitorError('未知平台')
    return commit((draft) => { delete draft.works[platform]; delete draft.accounts[platform]; delete draft.captures[platform]; return { ok: true } })
  }
  function summary() {
    const platforms = Object.fromEntries(Object.entries(MONITOR_PLATFORMS).map(([id, p]) => {
      const works = Object.values(state.works[id] || {})
      const totals = { views: 0, likes: 0, comments: 0, shares: 0, favorites: 0 }
      for (const work of works) for (const k of Object.keys(totals)) totals[k] += work.metrics?.[k] || 0
      return [id, { name: p.name, login: p.login, account: state.accounts[id] || null, totals, count: works.length, capture: state.captures[id] || null }]
    }))
    const works = Object.entries(state.works).flatMap(([platform, bucket]) => Object.values(bucket).map((work) => {
      const history = work.history || []
      const day = Date.now() - 864e5
      const before = [...history].reverse().find((p) => Date.parse(p.at) <= day) || history[0]
      const delta = before ? Object.fromEntries(Object.keys(work.metrics || {}).map((k) => [k, (work.metrics[k] || 0) - (before[k] || 0)])) : {}
      return { platform, id: work.id, title: work.title, cover: work.cover, url: work.url, publishedAt: work.publishedAt, updatedAt: work.updatedAt, metrics: work.metrics || {}, delta, history: history.slice(-60) }
    }))
    return { platforms, works, settings: publicSettings(state.settings) }
  }
  return { summary, ingest, sync, configure, clear, store }
}
