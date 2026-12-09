const GEMINI_REVISION = { 'Api-Revision': '2026-05-20' }

async function geminiInput({ prompt, reference }, pictureData) {
  const content = [{ type: 'text', text: prompt }]
  if (reference) {
    const { mime, data } = await pictureData(reference)
    content.unshift({ type: 'image', mime_type: mime, data })
  }
  return content
}

function geminiOutput(reply, type) {
  return (reply.steps || [])
    .filter((step) => step.type === 'model_output')
    .flatMap((step) => step.content || [])
    .filter((item) => item.type === type)
}

export async function generateGeminiImage(conf, key, input, { providerCall, pictureData }) {
  const reply = await providerCall(conf, key, '/interactions', {
    model: input.model || conf.model || 'gemini-nano-banana-2.1',
    input: await geminiInput(input, pictureData),
    response_format: { type: 'image', aspect_ratio: input.size || undefined }
  }, GEMINI_REVISION)
  return geminiOutput(reply, 'image')
    .filter((item) => typeof item.data === 'string' && item.data)
    .map((item) => ({ base64: item.data }))
}

function geminiVideoReply(reply, conf) {
  const output = geminiOutput(reply, 'video')[0]
  if (output?.data) return { status: 'succeeded', base64: output.data }
  if (output?.uri) {
    const base = new URL(conf.baseURL.replace(/\/?$/, '/'))
    const url = URL.parse(output.uri, base)
    const file = url?.pathname.startsWith(base.pathname)
      && url.pathname.slice(base.pathname.length).match(/^(files\/[\w-]+)(?::download)?$/)
    if (url?.origin === base.origin && file) return { status: 'submitted', taskId: file[1] }
    return { status: 'failed', error: 'Gemini 返回了无法识别的视频文件地址' }
  }
  if (['in_progress', 'pending'].includes(reply.status) && reply.id) {
    return { status: 'submitted', taskId: 'interactions/' + reply.id }
  }
  return { status: 'failed', error: reply.error?.message || 'Gemini 没有返回视频' }
}

export async function submitGeminiVideo(conf, key, input, { providerCall, pictureData }) {
  const reply = await providerCall(conf, key, '/interactions', {
    model: input.model || conf.model || 'gemini-omni-1.2-flash',
    input: await geminiInput(input, pictureData),
    response_format: {
      type: 'video',
      delivery: 'uri',
      aspect_ratio: input.aspect_ratio || undefined,
      duration: input.duration ? `${input.duration}s` : undefined,
      resolution: '720p'
    },
    generation_config: input.reference ? { video_config: { task: 'image_to_video' } } : undefined
  }, GEMINI_REVISION)
  return geminiVideoReply(reply, conf)
}

export async function queryGeminiVideo(job, conf, key, { providerCall }) {
  if (!/^(?:files|interactions)\/[\w-]+$/.test(job.taskId)) {
    return { status: 'failed', error: 'Gemini 返回了无法查询的任务编号' }
  }
  const path = '/' + job.taskId
  if (job.taskId.startsWith('interactions/')) {
    const reply = await providerCall(conf, key, path, undefined, GEMINI_REVISION)
    return geminiVideoReply(reply, conf)
  }
  const file = await providerCall(conf, key, path)
  if (file.state === 'ACTIVE') {
    return { status: 'succeeded', url: conf.baseURL.replace(/\/$/, '') + path + ':download?alt=media' }
  }
  if (file.state === 'FAILED') return { status: 'failed', error: file.error?.message || 'Gemini 视频处理失败' }
  return { status: 'submitted', taskId: job.taskId }
}

export async function submitKlingOfficial(conf, key, input, { providerCall, pictureData }) {
  const { reference, duration, aspect_ratio, negative_prompt } = input
  const model = encodeURIComponent(input.model || conf.model || 'kling-4.0')
  const prompt = negative_prompt ? `${input.prompt}\n避免出现：${negative_prompt}` : input.prompt
  const settings = { duration, resolution: '720p', aspect_ratio: aspect_ratio || undefined }
  let path = '/text-to-video/' + model
  let body = { prompt, settings }
  if (reference) {
    let url = reference
    if (reference.startsWith('data:')) {
      const { mime, data } = await pictureData(reference)
      if (!['image/png', 'image/jpeg'].includes(mime)) throw new Error('可灵官方首帧支持 PNG 和 JPEG')
      url = data
    }
    path = '/omni-video/' + model
    body = { contents: [{ type: 'prompt', text: prompt }, { type: 'first_frame', id: 'first_frame', url }], settings }
  }
  const reply = await providerCall(conf, key, path, body)
  if (reply.code !== 0 || !reply.data?.id) throw new Error(reply.message || '可灵没有返回任务编号')
  return { taskId: String(reply.data.id) }
}

export async function queryKlingOfficial(job, conf, key, { providerCall, videoResult }) {
  const reply = await providerCall(conf, key, '/tasks?task_ids=' + encodeURIComponent(job.taskId))
  if (reply.code !== 0) throw new Error(reply.message || '可灵任务查询失败')
  const task = reply.data?.find((item) => String(item.id) === String(job.taskId))
  if (!task) return videoResult('failed', undefined, '可灵没有返回对应的任务')
  const output = task.outputs?.find((item) => item.type === 'video')
  return videoResult(task.status, output?.url, task.message)
}
