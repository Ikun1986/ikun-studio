function chineseChat(name, baseURL, model, extra = {}) {
  return { name, baseURL, model, auth: 'bearer', protocol: 'openai-compatible', ...extra }
}

export const domesticTextPresets = {
  deepseek: chineseChat('DeepSeek 官方', 'https://api.deepseek.com', 'deepseek-flash', {
    extraModels: ['deepseek-v4-pro'],
    hint: '一个官方 API Key 可切换 Flash 和 Pro。模型目录包含厂商声明的输入类型和推理能力。',
    known: {
      'deepseek-flash': { vision: true, tools: true, streaming: true, reasoning: true },
      'deepseek-v4-pro': { vision: false, tools: true, streaming: true, reasoning: true }
    }
  }),
  'deepseek-ark': chineseChat('DeepSeek · 火山方舟', 'https://ark.cn-beijing.volces.com/api/v3', 'deepseek-v4-1-flash-261017', {
    extraModels: ['deepseek-v4-pro-ga-260813'],
    hint: '使用火山方舟 API Key，模型需在方舟账号开通。'
  }),
  'deepseek-dashscope': chineseChat('DeepSeek · 阿里云百炼', 'https://dashscope.aliyuncs.com/compatible-mode/v1', 'deepseek-v4.1-flash', {
    extraModels: ['deepseek-v4-pro'],
    hint: '默认北京，使用百炼的 API Key，并先在百炼开通对应模型。'
  }),
  'qwen-text': chineseChat('阿里云百炼 · 通义千问', 'https://dashscope.aliyuncs.com/compatible-mode/v1', 'qwen4-max', {
    hint: '默认中国站北京。可换成控制台提供的工作空间专属 Base URL。新加坡旧域名为 dashscope-intl.aliyuncs.com，同一地域的密钥和模型须匹配。'
  }),
  doubao: chineseChat('火山方舟 · 豆包', 'https://ark.cn-beijing.volces.com/api/v3', 'doubao-seed-2-1-pro-260915', {
    extraModels: ['doubao-seed-2-1-lite-260915'],
    hint: '使用方舟 API Key，也可手动填写已开通的推理接入点 ID。'
  }),
  moonshot: chineseChat('月之暗面 · Kimi', 'https://api.moonshot.cn/v1', 'kimi-k3.1-pro'),
  zhipu: chineseChat('智谱 BigModel · GLM', 'https://open.bigmodel.cn/api/paas/v4', 'glm-5.4', {
    extraModels: ['glm-5.3-flash'],
    known: { 'glm-5.4': { vision: true, tools: true, streaming: true, reasoning: true, structuredOutput: true } }
  }),
  minimax: chineseChat('稀宇科技 · MiniMax', 'https://api.minimax.cn/v1', 'MiniMax-M3.1-Flash', {
    extraModels: ['MiniMax-M4', 'MiniMax-M3']
  }),
  qianfan: chineseChat('百度智能云千帆 · 文心', 'https://qianfan.baidubce.com/v2', 'ernie-5.1', {
    extraModels: ['deepseek-v4.1-flash-1017', 'deepseek-v4-pro-0813']
  }),
  hunyuan: chineseChat('腾讯云 TokenHub · 混元', 'https://tokenhub.tencentmaas.com/v1', 'hy4'),
  spark: chineseChat('科大讯飞 · 星火 X2', 'https://spark-api-open.xf-yun.com/x2', 'spark-x', {
    hint: 'API Key 字段填写星火 HTTP APIpassword。官方未公开模型目录，可手动填写模型 ID。',
    known: { 'spark-x': { tools: true, streaming: true } }
  }),
  stepfun: chineseChat('阶跃星辰 · StepFun', 'https://api.stepfun.com/v1', 'step-3.5-flash'),
  baichuan: chineseChat('百川智能 · Baichuan', 'https://api.baichuan-ai.com/v1', 'Baichuan4-Air', {
    extraModels: ['Baichuan4-Turbo']
  }),
  modelscope: chineseChat('魔搭 · ModelScope', 'https://api-inference.modelscope.cn/v1', '', {
    hint: '填写模型页面的可推理模型 ID，或保存连接后尝试读取模型目录。'
  }),
  mimo: chineseChat('小米 · MiMo', 'https://api.xiaomimimo.com/v1', 'mimo-v2.6-flash', {
    extraModels: ['mimo-v2.6-pro'],
    known: {
      'mimo-v2.6-flash': { vision: true, tools: true, streaming: true, reasoning: true },
      'mimo-v2.6-pro': { vision: true, tools: true, streaming: true, reasoning: true }
    }
  }),
  'siliconflow-text': chineseChat('硅基流动 · SiliconFlow', 'https://api.siliconflow.cn/v1', 'deepseek-ai/DeepSeek-V4-Flash', {
    extraModels: ['deepseek-ai/DeepSeek-V4-Pro'],
    hint: '可通过同一连接添加账号可访问的多个 DeepSeek、Qwen 等模型。'
  })
}
