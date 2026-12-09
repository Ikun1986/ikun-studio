'use strict'

const $ = (id) => document.getElementById(id)
const api = async (path, options = {}) => {
  const res = await fetch(path, {
    headers: { 'content-type': 'application/json' },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'HTTP ' + res.status)
  return data
}
const setMsg = (el, text, kind = '') => {
  el.textContent = text || ''
  el.className = 'msg ' + kind
}
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const choice = (label, value) => new Option(label, value)
const short = { image: 'img', video: 'vid' }
const names = { image: 'AI 生图', video: 'AI 生视频' }
let settings

function showPanel(kind) {
  document.querySelectorAll('.tab').forEach((tab) => {
    const selected = tab.dataset.tab === kind
    tab.classList.toggle('active', selected)
    if (selected) tab.setAttribute('aria-current', 'page')
    else tab.removeAttribute('aria-current')
  })
  document.querySelectorAll('.panel').forEach((panel) => panel.classList.toggle('active', panel.id === 'panel-' + kind))
}
document.querySelectorAll('.tab').forEach((tab) => tab.addEventListener('click', () => showPanel(tab.dataset.tab)))

async function refreshHealth() {
  const dot = $('statusDot')
  try {
    const health = await api('/api/health')
    dot.className = 'dot ok'
    dot.title = health.providers?.text?.configured ? '本地服务在线，文本模型已配置' : '本地服务在线'
  } catch {
    dot.className = 'dot bad'
    dot.title = '本地服务不可用'
  }
  dot.setAttribute('aria-label', dot.title)
}

const profiles = (kind) => settings?.connections?.[kind] || []
const presets = (kind) => settings?.presets?.[kind] || {}
const selectedId = (kind) => $(short[kind] + 'Connection').value
const currentProfile = (kind) => profiles(kind).find((profile) => profile.id === selectedId(kind))
const presetInfo = (kind, profile) => presets(kind)[profile?.preset] || {}
const profileLabel = (kind, profile) => profile.name || presetInfo(kind, profile).name || profile.model || profile.id

function profileReady(profile) {
  if (!profile?.baseURL || (!profile.model && !profile.preset?.startsWith('custom'))) return false
  if (profile.auth === 'none') return true
  if (profile.auth === 'kling-jwt') return !!(profile.accessKey && profile.hasSecret)
  return !!profile.hasKey
}

function updateGenerationFields(kind) {
  const prefix = short[kind]
  const profile = currentProfile(kind)
  const cap = presetInfo(kind, profile)
  const ready = profileReady(profile)
  const info = $(prefix + 'ConnectionInfo')
  info.textContent = !profile ? '先在模型与设置中添加连接'
    : [profile.model, ready ? '已配置' : '待配置'].filter(Boolean).join(' · ')
  info.classList.toggle('needs-config', !ready)
  $(prefix + 'Model').placeholder = profile?.model || '使用连接中的模型'
  if (kind === 'image') {
    $('imgSizes').replaceChildren(...(cap.sizes || []).map((value) => choice(value, value)))
    $('imgReference').hidden = cap.supportsReference === false
  } else {
    $('vidDurations').replaceChildren(...(cap.durations || []).map((value) => choice(value + ' 秒', value)))
    $('vidAspects').replaceChildren(...(cap.ratios || []).map((value) => choice(value, value)))
    $('vidReference').hidden = cap.reference === 'none'
    $('vidRefRequired').textContent = cap.reference === 'required' ? '（必填）' : ''
    $('vidModeField').hidden = cap.mode !== true
    $('vidNegativeField').hidden = cap.negative !== true
    $('vidDuration').placeholder = cap.durations?.length ? cap.durations.join(' / ') : '模型默认'
    $('vidAspect').placeholder = cap.ratios?.length ? cap.ratios.join(' / ') : '模型默认'
  }
}
for (const kind of Object.keys(short)) {
  $(short[kind] + 'Connection').addEventListener('change', () => {
    updateGenerationFields(kind)
    setMsg($(short[kind] + 'Msg'), '')
  })
}

function updateGenerationConnections(kind, preferred) {
  const select = $(short[kind] + 'Connection')
  const previous = preferred || select.value || settings?.defaults?.[kind]
  const available = profiles(kind)
  select.replaceChildren(...available.map((profile) => choice(profileLabel(kind, profile), profile.id)))
  if (!available.length) select.add(choice('暂无连接', ''))
  if (available.some((profile) => profile.id === previous)) select.value = previous
  else if (available.some((profile) => profile.id === settings?.defaults?.[kind])) select.value = settings.defaults[kind]
  updateGenerationFields(kind)
}

async function loadSettings(preferredKind, preferredId) {
  settings = await api('/api/settings')
  for (const kind of Object.keys(short)) updateGenerationConnections(kind, kind === preferredKind ? preferredId : undefined)
}
function fillGeneralSettings() {
  const text = settings?.text || {}
  $('setTextBase').value = text.baseURL || ''
  $('setTextModel').value = text.model || ''
  $('setTextKey').value = ''
  $('setTextKey').placeholder = text.hasKey ? '已配置 ' + (text.apiKey || '') + '（留空保留）' : '输入 API Key'
  $('setSkillsDirs').value = (settings?.skillsDirs || []).join('\n')
}
const editingKind = () => $('connectionKind').value
const editingProfile = () => profiles(editingKind()).find((profile) => profile.id === $('connectionEdit').value)
const isCustomPreset = (id) => id.startsWith('custom') || Boolean(presets(editingKind())[id]?.custom)
const customExample = {
  submitPath: '/generate',
  body: { model: '{{model}}', prompt: '{{prompt}}', image: '{{reference}}' },
  resultPath: 'data.0.url'
}
function renderConnectionFields(profile, presetId = profile?.preset) {
  const kind = editingKind()
  const catalog = presets(kind)
  const preset = catalog[presetId] || {}
  $('connectionPreset').replaceChildren(...Object.entries(catalog).map(([id, item]) => choice(item.name || id, id)))
  if (presetId && catalog[presetId]) $('connectionPreset').value = presetId
  $('connectionName').value = profile?.name || preset.name || ''
  $('connectionBase').value = profile?.baseURL || preset.baseURL || ''
  $('connectionModel').value = profile?.model || preset.model || ''
  $('connectionAuth').value = profile?.auth || preset.auth || 'bearer'
  $('connectionKey').value = ''
  $('connectionKey').placeholder = profile?.hasKey ? '已配置 ' + (profile.apiKey || '') + '（留空保留）' : '输入 API Key'
  $('connectionAccess').value = profile?.accessKey || ''
  $('connectionSecret').value = ''
  $('connectionSecret').placeholder = profile?.hasSecret ? '已配置 ' + (profile.apiSecret || '') + '（留空保留）' : '输入 Secret Key'
  $('connectionHint').textContent = preset.hint || ''
  $('connectionDefault').checked = profile ? profile.id === settings?.defaults?.[kind] : !profiles(kind).length
  const isCustom = isCustomPreset(presetId || '')
  $('connectionModel').placeholder = isCustom ? '模板可直接填写模型，或留空' : '按服务商文档填写模型 ID'
  const example = kind === 'image' ? customExample : { ...customExample, resultPath: 'url' }
  $('connectionCustom').value = profile?.custom ? JSON.stringify(profile.custom, null, 2)
    : isCustom ? JSON.stringify(example, null, 2) : ''
  $('connectionCustomHelp').textContent = kind === 'video'
    ? 'resultPath 使用点路径。异步视频可追加 taskIdPath 和带 {{taskId}} 的 statusPath，并配置 statePath、successStates、failureStates。'
    : 'resultPath 使用点路径，例如 data.0.url。内嵌图片可将 resultType 设为 base64。'
  $('btnDeleteConnection').disabled = !profile || profile.id === settings?.defaults?.[kind]
  $('btnTestConnection').disabled = !profile
  toggleConnectionFields()
}
function toggleConnectionFields() {
  const auth = $('connectionAuth').value
  $('connectionKeyField').hidden = auth !== 'bearer' && auth !== 'api-key'
  $('connectionJwt').hidden = auth !== 'kling-jwt'
  $('connectionCustomField').hidden = !isCustomPreset($('connectionPreset').value)
}
function renderConnectionEditor(preferredId) {
  const kind = editingKind()
  const available = profiles(kind)
  const selected = preferredId ?? settings?.defaults?.[kind]
  $('connectionEdit').replaceChildren(choice('添加新连接', ''), ...available.map((profile) => choice(profileLabel(kind, profile), profile.id)))
  $('connectionEdit').value = available.some((profile) => profile.id === selected) ? selected : ''
  const firstPreset = Object.keys(presets(kind))[0]
  const profile = editingProfile()
  renderConnectionFields(profile, profile?.preset || firstPreset)
}
async function openDrawer(kind, id) {
  if (!$('drawer').open) $('drawer').showModal()
  if (kind) $('connectionKind').value = kind
  setMsg($('connectionMsg'), '')
  setMsg($('setMsg'), '')
  try {
    if (!settings) await loadSettings()
    fillGeneralSettings()
    renderConnectionEditor(id)
  } catch (error) {
    setMsg($('connectionMsg'), error.message, 'err')
  }
}
$('btnSettings').addEventListener('click', () => openDrawer())
$('btnCloseDrawer').addEventListener('click', () => $('drawer').close())
document.querySelectorAll('[data-edit-kind]').forEach((button) => button.addEventListener('click', () => {
  const kind = button.dataset.editKind
  openDrawer(kind, selectedId(kind))
}))
$('connectionKind').addEventListener('change', () => {
  setMsg($('connectionMsg'), '')
  renderConnectionEditor()
})
$('connectionEdit').addEventListener('change', () => {
  setMsg($('connectionMsg'), '')
  renderConnectionEditor($('connectionEdit').value)
})
$('connectionPreset').addEventListener('change', () => {
  const preset = $('connectionPreset').value
  $('connectionEdit').value = ''
  renderConnectionFields(undefined, preset)
  setMsg($('connectionMsg'), '')
})
$('connectionAuth').addEventListener('change', toggleConnectionFields)

async function testProvider(kind, target, connectionId) {
  setMsg($(target), '验证中…')
  try {
    const result = await api('/api/test', { method: 'POST', body: { kind, connectionId } })
    const details = [Number.isFinite(result.ms) ? result.ms + ' 毫秒' : '', Number.isFinite(result.models) ? result.models + ' 个模型' : ''].filter(Boolean)
    setMsg($(target), result.hint || (details.length ? '连接正常 · ' + details.join(' · ') : '验证通过'), result.hint ? '' : 'ok')
  } catch (error) {
    setMsg($(target), error.message, 'err')
  }
}
$('btnTestText').addEventListener('click', () => testProvider('text', 'testTextMsg'))
$('btnTestConnection').addEventListener('click', () => testProvider(editingKind(), 'connectionMsg', editingProfile()?.id))

$('btnSaveConnection').addEventListener('click', async () => {
  const button = $('btnSaveConnection')
  const kind = editingKind()
  const originalId = editingProfile()?.id
  const preset = $('connectionPreset').value
  const auth = $('connectionAuth').value
  const body = {
    kind, id: originalId, preset,
    name: $('connectionName').value.trim(), baseURL: $('connectionBase').value.trim(),
    model: $('connectionModel').value.trim(), auth,
    apiKey: ['bearer', 'api-key'].includes(auth) ? $('connectionKey').value.trim() : '',
    accessKey: auth === 'kling-jwt' ? $('connectionAccess').value.trim() : '',
    apiSecret: auth === 'kling-jwt' ? $('connectionSecret').value.trim() : '',
    setDefault: $('connectionDefault').checked
  }
  button.disabled = true
  setMsg($('connectionMsg'), '保存中…')
  try {
    if (isCustomPreset(preset)) {
      try { body.custom = JSON.parse($('connectionCustom').value) }
      catch { throw new Error('请求与结果映射需要填写有效的 JSON 对象') }
      if (!body.custom || typeof body.custom !== 'object' || Array.isArray(body.custom)) throw new Error('请求与结果映射需要填写 JSON 对象')
    }
    const out = await api('/api/connections', { method: 'PUT', body })
    const knownIds = new Set(profiles(kind).map((profile) => profile.id))
    const id = out.id || out.connection?.id || originalId
    await loadSettings(kind, id)
    const savedId = id || profiles(kind).find((profile) => !knownIds.has(profile.id))?.id
    if (savedId) updateGenerationConnections(kind, savedId)
    renderConnectionEditor(savedId)
    setMsg($('connectionMsg'), '连接已保存', 'ok')
  } catch (error) {
    setMsg($('connectionMsg'), error.message, 'err')
  } finally {
    button.disabled = false
  }
})

$('btnDeleteConnection').addEventListener('click', async () => {
  const kind = editingKind()
  const profile = editingProfile()
  if (!profile || !confirm('删除连接「' + profileLabel(kind, profile) + '」？')) return
  try {
    await api('/api/connections/' + kind + '/' + encodeURIComponent(profile.id), { method: 'DELETE' })
    await loadSettings()
    renderConnectionEditor()
    setMsg($('connectionMsg'), '连接已删除', 'ok')
  } catch (error) {
    setMsg($('connectionMsg'), error.message, 'err')
  }
})

$('btnSaveSettings').addEventListener('click', async () => {
  try {
    await api('/api/settings', {
      method: 'PUT',
      body: {
        text: { baseURL: $('setTextBase').value.trim(), model: $('setTextModel').value.trim(), apiKey: $('setTextKey').value.trim() },
        skillsDirs: $('setSkillsDirs').value.split('\n').map((v) => v.trim()).filter(Boolean)
      }
    })
    await loadSettings()
    fillGeneralSettings()
    setMsg($('setMsg'), '已保存', 'ok')
    await Promise.all([refreshHealth(), loadSkills()])
  } catch (error) {
    setMsg($('setMsg'), error.message, 'err')
  }
})

const uploads = { img: null, vid: null }
const uploadVersion = { img: 0, vid: 0 }
const supportedImage = /^(image\/png|image\/jpeg|image\/webp)$/
function setReference(prefix, url = '') {
  uploadVersion[prefix] += 1
  uploads[prefix] = null
  $(prefix + 'File').value = ''
  $(prefix + 'Ref').value = url
  updateReference(prefix)
}
function updateReference(prefix) {
  $(prefix + 'RefName').textContent = uploads[prefix]?.name || ''
  $(prefix + 'RefClear').hidden = !uploads[prefix] && !$(prefix + 'Ref').value
}
function getReference(prefix) {
  if ($(prefix + 'Reference').hidden) return undefined
  return uploads[prefix]?.data || $(prefix + 'Ref').value.trim() || undefined
}
for (const prefix of Object.values(short)) {
  $(prefix + 'RefClear').addEventListener('click', () => setReference(prefix))
  $(prefix + 'Ref').addEventListener('input', () => setReference(prefix, $(prefix + 'Ref').value))
  $(prefix + 'File').addEventListener('change', (event) => {
    const file = event.target.files[0]
    if (!file) return
    setReference(prefix)
    const version = uploadVersion[prefix]
    if (!supportedImage.test(file.type) || file.size > 10 * 1024 * 1024) {
      setMsg($(prefix + 'Msg'), '请选择不超过 10 MB 的 PNG、JPEG 或 WebP 图片', 'err')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (uploadVersion[prefix] !== version) return
      uploads[prefix] = { data: reader.result, name: file.name }
      updateReference(prefix)
      setMsg($(prefix + 'Msg'), '')
    }
    reader.onerror = () => setMsg($(prefix + 'Msg'), '读取图片失败', 'err')
    reader.readAsDataURL(file)
  })
}

async function assist(prefix, instructions, fallback, temperature) {
  const prompt = $(prefix + 'Prompt')
  const msg = $(prefix + 'Msg')
  setMsg(msg, '生成中…')
  try {
    const { content } = await api('/api/chat', {
      method: 'POST',
      body: { messages: [{ role: 'system', content: instructions }, { role: 'user', content: prompt.value.trim() || fallback }], temperature }
    })
    prompt.value = content.trim()
    setMsg(msg, '已填入提示词', 'ok')
  } catch (error) {
    setMsg(msg, error.message, 'err')
  }
}
$('btnAuxPrompt').addEventListener('click', () => assist('img',
  '你是 AI 绘图提示词工程师。把用户的想法写成一条高质量绘图提示词，包含主体、构图、镜头、光线、材质与风格。单段输出。保留用户使用的语言。',
  '一段适合短视频封面的画面', 0.8))
$('btnStoryboard').addEventListener('click', () => assist('vid',
  '你是短视频导演。用中文根据主题输出 4 个分镜，每行格式为镜头名｜画面描述｜运镜｜时长秒。只输出分镜。',
  '一个展示产品卖点的竖屏短视频', 0.9))

function localMedia(url, type) {
  const prefix = '/media/' + type + '/'
  if (typeof url !== 'string' || !url.startsWith(prefix)) return ''
  const name = url.slice(prefix.length)
  if (!name || /[/\\?#\r\n]/.test(name)) return ''
  try { return prefix + encodeURIComponent(decodeURIComponent(name)) }
  catch { return '' }
}
function imageCard(image) {
  const url = localMedia(image.url, 'images')
  if (!url) return ''
  const safe = esc(url)
  return '<article class="media-card">' +
    '<button type="button" class="image-preview" data-image-preview="' + safe + '" aria-label="预览原图"><img src="' + safe + '" alt="生成图片" loading="lazy"></button>' +
    '<div class="media-actions"><button class="link" data-video-frame="' + safe + '">用作视频首帧</button>' +
    '<a class="link" href="' + safe + '" download>下载</a></div></article>'
}
const emptyPreview = (text, video = false) => '<div class="preview-empty"><div class="preview-icon">' +
  (video
    ? '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/></svg>'
    : '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="m4 17 5-5 4 4 3-3 4 4"/><circle cx="15.5" cy="9" r="1.3"/></svg>') +
  '</div><strong>' + esc(text) + '</strong></div>'

$('btnClosePreview').addEventListener('click', () => $('previewDialog').close())
$('previewDialog').addEventListener('close', () => $('previewImage').removeAttribute('src'))
$('panel-image').addEventListener('click', (event) => {
  const preview = event.target.closest('[data-image-preview]')?.dataset.imagePreview
  if (preview) {
    $('previewImage').src = preview
    $('previewDownload').href = preview
    $('previewDialog').showModal()
    return
  }
  const frame = event.target.closest('[data-video-frame]')?.dataset.videoFrame
  if (!frame) return
  if (presetInfo('video', currentProfile('video')).reference === 'none') {
    const compatible = profiles('video').find((profile) => profileReady(profile) && ['optional', 'required'].includes(presetInfo('video', profile).reference))
    if (compatible) updateGenerationConnections('video', compatible.id)
  }
  showPanel('video')
  setReference('vid', frame)
  if ($('vidReference').hidden) setMsg($('vidMsg'), '首帧已选好，请切换到支持图生视频的连接', 'err')
  else setMsg($('vidMsg'), '已填入视频首帧', 'ok')
  $('vidPrompt').focus()
})

$('btnImage').addEventListener('click', async () => {
  const prompt = $('imgPrompt').value.trim()
  const msg = $('imgMsg')
  if (!prompt) return setMsg(msg, '请先填写提示词', 'err')
  if (!profileReady(currentProfile('image'))) return setMsg(msg, '请先在模型与设置中配置生图连接', 'err')
  if (!$('imgCount').reportValidity()) return
  const button = $('btnImage')
  button.disabled = true
  setMsg(msg, '正在生成图片…')
  try {
    const result = await api('/api/image', {
      method: 'POST',
      body: { connectionId: selectedId('image'), prompt, model: $('imgModel').value.trim(),
        size: $('imgSize').value.trim(), n: Number($('imgCount').value || 1), reference: getReference('img') }
    })
    $('imgResult').innerHTML = result.images.map(imageCard).join('') || emptyPreview('服务没有返回可预览的图片')
    setMsg(msg, result.images.length + ' 张图片已生成', 'ok')
    await loadGallery()
  } catch (error) {
    setMsg(msg, error.message, 'err')
  } finally {
    button.disabled = false
  }
})

function videoCard(video) {
  const url = localMedia(video.url, 'videos')
  if (!url) return ''
  const safe = esc(url)
  return '<article class="media-card"><video src="' + safe + '" controls preload="metadata"></video>' +
    '<div class="media-actions"><span class="media-name" title="' + esc(video.file) + '">' + esc(video.file) + '</span>' +
    '<a class="link" href="' + safe + '" download>下载</a></div></article>'
}
async function loadGallery() {
  const gallery = await api('/api/gallery')
  $('imgGalleryCount').textContent = gallery.images.length ? gallery.images.length + ' 张' : ''
  $('imgGallery').innerHTML = gallery.images.slice(0, 40).map(imageCard).join('') || '<p class="muted">暂无历史图片</p>'
  $('vidGallery').innerHTML = gallery.videos.slice(0, 20).map(videoCard).join('') || emptyPreview('生成完成后，视频会自动保存到这里', true)
}

const runningStatuses = new Set(['submitted', 'processing', 'pending', 'running', 'queued'])
const statusLabels = { submitted: '已提交', processing: '生成中', succeeded: '已完成', success: '已完成', succeed: '已完成', failed: '失败', pending: '等待中', running: '生成中', queued: '排队中' }
const activePolls = new Set()
let jobsRequest = 0
async function loadJobs() {
  const request = ++jobsRequest
  const { jobs } = await api('/api/jobs')
  if (request !== jobsRequest) return
  const videoJobs = jobs.filter((job) => job.kind === 'video')
  const active = videoJobs.filter((job) => runningStatuses.has(job.status))
  $('vidJobsCount').textContent = active.length ? active.length + ' 项进行中' : ''
  $('vidJobs').innerHTML = videoJobs.slice(0, 12).map((job) => {
    const result = localMedia(job.videoUrl, 'videos')
    const state = statusLabels[job.status] || job.status
    return '<article class="job"><div class="job-head"><strong>' + esc(job.providerName || '视频任务') + '</strong>' +
      '<span class="st ' + esc(job.status) + '">' + esc(state) + '</span></div>' +
      '<div class="p">' + esc((job.prompt || '').slice(0, 140)) + '</div>' +
      (job.error ? '<div class="msg err">' + esc(job.error) + '</div>' : '') +
      (result ? '<a class="link" href="' + esc(result) + '" download>下载成品</a>' : '') +
      (runningStatuses.has(job.status) ? '<button class="link" data-poll="' + esc(job.id) + '">继续查询</button>' : '') +
      '</article>'
  }).join('') || '<p class="muted">暂无视频任务</p>'
  active.forEach((job) => pollJob(job.id))
}

function pollJob(id) {
  if (!id || activePolls.has(id)) return
  activePolls.add(id)
  let failures = 0
  async function check() {
    let status
    try {
      status = await api('/api/video/status?jobId=' + encodeURIComponent(id))
    } catch (error) {
      failures += 1
      if (failures < 5) {
        setTimeout(check, 6000 * failures)
      } else {
        activePolls.delete(id)
        setMsg($('vidMsg'), '暂时无法查询任务，可在任务队列继续查询。' + error.message, 'err')
      }
      return
    }
    failures = 0
    if (status.status === 'succeeded' || status.status === 'failed') {
      try {
        await loadJobs()
        if (status.status === 'succeeded') {
          await loadGallery()
          setMsg($('vidMsg'), '视频已保存到工作区', 'ok')
        } else {
          setMsg($('vidMsg'), status.error || '视频任务生成失败', 'err')
        }
      } catch (error) {
        setMsg($('vidMsg'), error.message, 'err')
      } finally {
        activePolls.delete(id)
      }
      return
    }
    loadJobs().catch(() => {})
    setTimeout(check, 6000)
  }
  setTimeout(check, 1800)
}
$('vidJobs').addEventListener('click', (event) => {
  const id = event.target.closest('[data-poll]')?.dataset.poll
  if (id) {
    pollJob(id)
    setMsg($('vidMsg'), '正在查询任务…')
  }
})

$('btnVideo').addEventListener('click', async () => {
  const profile = currentProfile('video')
  const prompt = $('vidPrompt').value.trim()
  const msg = $('vidMsg')
  const reference = getReference('vid')
  if (!prompt) return setMsg(msg, '请先填写提示词', 'err')
  if (!profileReady(profile)) return setMsg(msg, '请先在模型与设置中配置生视频连接', 'err')
  if (presetInfo('video', profile).reference === 'required' && !reference) return setMsg(msg, '此连接需要一张首帧图片', 'err')
  if (!$('vidDuration').reportValidity()) return
  const button = $('btnVideo')
  button.disabled = true
  setMsg(msg, '正在提交…')
  try {
    const job = await api('/api/video', {
      method: 'POST',
      body: {
        connectionId: profile.id, prompt, model: $('vidModel').value.trim(),
        duration: $('vidDuration').value ? Number($('vidDuration').value) : undefined,
        aspect_ratio: $('vidAspect').value.trim() || undefined,
        mode: $('vidModeField').hidden ? undefined : $('vidMode').value || undefined,
        negative_prompt: $('vidNegativeField').hidden ? undefined : $('vidNegative').value.trim() || undefined,
        reference
      }
    })
    setMsg(msg, job.status === 'succeeded' ? '视频已保存到工作区' : '任务已提交', 'ok')
    await loadJobs()
    if (job.status === 'succeeded') await loadGallery()
    else if (job.status === 'failed') setMsg(msg, job.error || '视频任务生成失败', 'err')
    else pollJob(job.id)
  } catch (error) {
    setMsg(msg, error.message, 'err')
  } finally {
    button.disabled = false
  }
})


// ---------- 提示词库 ----------
let prompts = []
let currentPromptId = null

async function loadPrompts() {
  const q = $('promptSearch').value.trim()
  const { prompts: list } = await api(`/api/prompts?q=${encodeURIComponent(q)}`)
  prompts = list
  $('promptList').innerHTML = list.map((p) => `
    <div class="item ${p.id === currentPromptId ? 'active' : ''}" data-id="${p.id}">
      <div class="t">${p.favorite ? '★ ' : ''}${esc(p.title)}</div>
      <div class="d">${esc(p.content.slice(0, 80))}</div>
      <div class="d">${(p.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}<span class="tag">${esc(p.category)}</span></div>
    </div>`).join('') || '<div class="item muted">还没有提示词，点「新建」</div>'
  $('promptList').querySelectorAll('.item[data-id]').forEach((el) => {
    el.addEventListener('click', () => selectPrompt(el.dataset.id))
  })
}

function selectPrompt(id) {
  const p = prompts.find((x) => x.id === id)
  if (!p) return
  currentPromptId = id
  $('pTitle').value = p.title
  $('pCategory').value = p.category
  $('pTags').value = (p.tags || []).join(', ')
  $('pContent').value = p.content
  setMsg($('promptMsg'), '')
  loadPrompts()
}

$('btnNewPrompt').addEventListener('click', () => {
  currentPromptId = null
  $('pTitle').value = ''
  $('pCategory').value = ''
  $('pTags').value = ''
  $('pContent').value = ''
  setMsg($('promptMsg'), '新建中，填完点保存')
  $('pTitle').focus()
})

$('btnSavePrompt').addEventListener('click', async () => {
  const payload = {
    title: $('pTitle').value.trim(),
    category: $('pCategory').value.trim() || '未分类',
    tags: $('pTags').value,
    content: $('pContent').value
  }
  if (!payload.title) return setMsg($('promptMsg'), '标题必填', 'err')
  try {
    if (currentPromptId) {
      await api(`/api/prompts/${currentPromptId}`, { method: 'PUT', body: payload })
    } else {
      const created = await api('/api/prompts', { method: 'POST', body: payload })
      currentPromptId = created.id
    }
    setMsg($('promptMsg'), '已保存', 'ok')
    await loadPrompts()
    await refreshHealth()
  } catch (error) {
    setMsg($('promptMsg'), error.message, 'err')
  }
})

$('btnFavPrompt').addEventListener('click', async () => {
  if (!currentPromptId) return setMsg($('promptMsg'), '先选中一条', 'err')
  const p = prompts.find((x) => x.id === currentPromptId)
  await api(`/api/prompts/${currentPromptId}`, { method: 'PUT', body: { favorite: !p?.favorite } })
  await loadPrompts()
  setMsg($('promptMsg'), '已切换收藏', 'ok')
})

$('btnDelPrompt').addEventListener('click', async () => {
  if (!currentPromptId) return setMsg($('promptMsg'), '先选中一条', 'err')
  if (!confirm('确定删除这条提示词？')) return
  await api(`/api/prompts/${currentPromptId}`, { method: 'DELETE' })
  currentPromptId = null
  $('pTitle').value = ''; $('pCategory').value = ''; $('pTags').value = ''; $('pContent').value = ''
  setMsg($('promptMsg'), '已删除', 'ok')
  await loadPrompts()
  await refreshHealth()
})

$('btnInsertPrompt').addEventListener('click', () => {
  const text = $('pContent').value
  if (!text) return setMsg($('promptMsg'), '内容为空', 'err')
  $('imgPrompt').value = text
  $('vidPrompt').value = text
  setMsg($('promptMsg'), '已插入到生图/生视频面板', 'ok')
})

$('promptSearch').addEventListener('input', () => loadPrompts())

// ---------- Skill 合集 ----------
let skills = []

async function loadSkills() {
  try {
    const res = await api('/api/skills')
    skills = res.skills
    $('skillCount').textContent = `共 ${skills.length} 个`
    renderSkills()
  } catch (error) {
    $('skillCount').textContent = `加载失败：${error.message}`
  }
}

function renderSkills() {
  const kw = $('skillSearch').value.trim().toLowerCase()
  const list = skills.filter((s) => !kw || `${s.name} ${s.description} ${s.location || s.source}`.toLowerCase().includes(kw))
  $('skillList').innerHTML = list.map((s) => `
    <div class="item" data-dir="${esc(s.dir)}">
      <div class="t">${esc(s.name)}</div>
      <div class="d">${esc(s.description.slice(0, 120))}</div>
      <div class="d"><span class="tag">${esc(s.location || s.source)}</span><span class="tag">${s.lines} 行</span></div>
    </div>`).join('') || '<div class="item muted">没有匹配的 skill</div>'
  $('skillList').querySelectorAll('.item[data-dir]').forEach((el) => {
    el.addEventListener('click', async () => {
      $('skillList').querySelectorAll('.item').forEach((x) => x.classList.remove('active'))
      el.classList.add('active')
      const got = await api(`/api/skills/${encodeURIComponent(el.dataset.dir)}`)
      $('skillTitle').textContent = el.querySelector('.t').textContent
      $('skillBody').textContent = got.content
    })
  })
}
$('skillSearch').addEventListener('input', renderSkills)

// ---------- 启动 ----------
Promise.allSettled([refreshHealth(), loadSettings(), loadGallery(), loadJobs(), loadPrompts(), loadSkills()])
  .then((results) => {
    if (results[1].status === 'rejected') {
      const detail = results[1].reason.message
      setMsg($('imgMsg'), '模型连接加载失败：' + detail, 'err')
      setMsg($('vidMsg'), '模型连接加载失败：' + detail, 'err')
    }
  })

