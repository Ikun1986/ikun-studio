// 官方接入说明：每个预设的 Key 获取页、官方文档、推荐模型（按优先级匹配模型目录）与地区。
// 接入地址与默认模型保存在 server.mjs / studio-provider-presets.mjs 的预设里，这里只放引导信息。
const ark = 'https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey'
const bailian = 'https://bailian.console.aliyun.com/?tab=model#/api-key'
const aistudio = 'https://aistudio.google.com/apikey'
const silicon = 'https://cloud.siliconflow.cn/account/ak'

export const providerGuide = {
  text: {
    openai: { region: 'global', keyUrl: 'https://platform.openai.com/api-keys', docs: 'https://developers.openai.com/api/docs/models', recommend: [/^gpt-6\.2-astra$/, /^gpt-6\.2-sol$/, /^gpt-6(\.\d)?-(astra|sol)$/, /^gpt-6/] },
    anthropic: { region: 'global', keyUrl: 'https://platform.claude.com/settings/keys', docs: 'https://platform.claude.com/docs/en/about-claude/models/overview', recommend: [/^claude-sonnet-5/, /^claude-fable-5/, /^claude-opus/, /^claude-haiku/] },
    gemini: { region: 'global', keyUrl: aistudio, docs: 'https://ai.google.dev/gemini-api/docs/models', recommend: [/^gemini-3\.8-flash$/, /^gemini-4-argon$/, /^gemini-\d(\.\d)?-flash$/, /^gemini-/] },
    deepseek: { region: 'cn', keyUrl: 'https://platform.deepseek.com/api_keys', docs: 'https://api-docs.deepseek.com/' },
    'deepseek-ark': { region: 'cn', keyUrl: ark, docs: 'https://www.volcengine.com/docs/82379' },
    'deepseek-dashscope': { region: 'cn', keyUrl: bailian, docs: 'https://help.aliyun.com/zh/model-studio/deepseek-api' },
    'qwen-text': { region: 'cn', keyUrl: bailian, docs: 'https://help.aliyun.com/zh/model-studio/compatibility-of-openai-with-dashscope', recommend: [/^qwen\d?(\.\d)?-max$/, /^qwen\d?(\.\d)?-plus$/, /^qwen/] },
    doubao: { region: 'cn', keyUrl: ark, docs: 'https://www.volcengine.com/docs/82379' },
    moonshot: { region: 'cn', keyUrl: 'https://platform.moonshot.cn/console/api-keys', docs: 'https://platform.kimi.com/docs/api/list-models', recommend: [/^kimi-k\d/, /^kimi/] },
    zhipu: { region: 'cn', keyUrl: 'https://bigmodel.cn/usercenter/proj-mgmt/apikeys', docs: 'https://docs.bigmodel.cn/cn/guide/start/quick-start' },
    minimax: { region: 'cn', keyUrl: 'https://platform.minimaxi.com/user-center/basic-information/interface-key', docs: 'https://platform.minimax.cn/docs/api-reference/text-openai-api' },
    qianfan: { region: 'cn', keyUrl: 'https://console.bce.baidu.com/iam/#/iam/apikey/list', docs: 'https://cloud.baidu.com/doc/qianfan-api/s/Amwbl43sp' },
    hunyuan: { region: 'cn', keyUrl: 'https://console.cloud.tencent.com/', docs: 'https://cloud.tencent.com/document/product/1823/130079' },
    spark: { region: 'cn', keyUrl: 'https://console.xfyun.cn/services/bmx1', docs: 'https://www.xfyun.cn/doc/spark/X1http.html', keyLabel: 'APIPassword' },
    stepfun: { region: 'cn', keyUrl: 'https://platform.stepfun.com/interface-key', docs: 'https://platform.stepfun.com/docs' },
    baichuan: { region: 'cn', keyUrl: 'https://platform.baichuan-ai.com/console/apikey', docs: 'https://platform.baichuan-ai.com/docs/api' },
    modelscope: { region: 'cn', keyUrl: 'https://modelscope.cn/my/myaccesstoken', docs: 'https://modelscope.cn/docs/model-service/API-Inference/intro', recommend: [/Qwen.*Instruct/i, /DeepSeek/i] },
    mimo: { region: 'cn', keyUrl: 'https://mimo.mi.com/', docs: 'https://mimo.mi.com/docs/zh-CN/api/model/list-models-get' },
    'siliconflow-text': { region: 'cn', keyUrl: silicon, docs: 'https://docs.siliconflow.cn/' },
    ollama: { region: 'local', keyUrl: 'https://ollama.com/download', docs: 'https://github.com/ollama/ollama/blob/main/docs/openai.md', noKey: true }
  },
  image: {
    openai: { region: 'global', keyUrl: 'https://platform.openai.com/api-keys', docs: 'https://developers.openai.com/api/docs/guides/image-generation' },
    gemini: { region: 'global', keyUrl: aistudio, docs: 'https://ai.google.dev/gemini-api/docs/image-generation' },
    seedream: { region: 'cn', keyUrl: ark, docs: 'https://www.volcengine.com/docs/82379' },
    qwen: { region: 'cn', keyUrl: bailian, docs: 'https://help.aliyun.com/zh/model-studio/' },
    siliconflow: { region: 'cn', keyUrl: silicon, docs: 'https://docs.siliconflow.cn/' }
  },
  video: {
    'kling-v4': { region: 'global', keyUrl: 'https://app.klingai.com/global/dev', docs: 'https://app.klingai.com/global/dev/document-api' },
    'kling-cn': { region: 'cn', keyUrl: 'https://app.klingai.com/cn/dev', docs: 'https://app.klingai.com/cn/dev/document-api', jwt: true },
    omni: { region: 'global', keyUrl: aistudio, docs: 'https://ai.google.dev/gemini-api/docs/video' },
    seedance: { region: 'cn', keyUrl: ark, docs: 'https://www.volcengine.com/docs/82379' },
    'wan-t2v': { region: 'cn', keyUrl: bailian, docs: 'https://help.aliyun.com/zh/model-studio/' },
    'wan-i2v': { region: 'cn', keyUrl: bailian, docs: 'https://help.aliyun.com/zh/model-studio/' }
  }
}

/** 根据推荐规则从模型目录挑一个默认模型。 */
export function pickRecommended(kind, preset, ids) {
  const rules = providerGuide[kind]?.[preset]?.recommend || []
  for (const rule of rules) {
    const hit = ids.find((id) => rule.test(id))
    if (hit) return hit
  }
  return ids[0] || ''
}

/** 前端只需要可序列化的部分。 */
export function publicGuide() {
  const out = {}
  for (const [kind, entries] of Object.entries(providerGuide)) {
    out[kind] = Object.fromEntries(Object.entries(entries).map(([id, { recommend, ...rest }]) => [id, rest]))
  }
  return out
}
