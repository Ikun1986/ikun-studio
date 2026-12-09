// Vendor-published endpoints only. Guide entries require a console, local setup, or OAuth.
const aliyunDocs = 'https://help.aliyun.com/zh/model-studio/token-plan-overview';

function bailian(id, name, enName, category, service, description, enDescription) {
  return {
    id, name: '阿里云百炼 · ' + name, enName: 'Alibaba Model Studio · ' + enName,
    region: 'cn', category, description, enDescription,
    transport: 'http', auth: 'bearer', credential: '百炼 API Key（DASHSCOPE_API_KEY）',
    enCredential: 'Model Studio API key (DASHSCOPE_API_KEY)',
    url: 'https://dashscope.aliyuncs.com/api/v1/mcps/' + service + '/mcp', docs: aliyunDocs
  };
}

export const MCP_PRESETS = [
  bailian('bailian-image', '图像生成', 'Image generation', 'creative', 'TextGenerateImage',
    '根据文字描述生成画面，适合分镜和视觉素材。', 'Generate images from text for storyboards and visual assets.'),
  bailian('bailian-video', '视频生成', 'Video generation', 'creative', 'VideoGenerate',
    '提交 AI 视频生成任务。', 'Submit AI video generation tasks.'),
  bailian('bailian-tts', '语音合成', 'Speech synthesis', 'creative', 'TextGenerateSpeech',
    '把台词或旁白文本合成为语音。', 'Turn dialogue or narration into speech.'),
  bailian('bailian-asr', '语音识别', 'Speech recognition', 'creative', 'SpeechGenerateText',
    '转写语音素材，用于整理台词和字幕。', 'Transcribe speech for dialogue and captions.'),
  bailian('bailian-search', '联网搜索增强版', 'Enhanced web search', 'search', 'EnhancedSearch',
    '查找公开网页和资料。', 'Find public pages and source material.'),
  bailian('bailian-webfetch', '网页解析', 'Web page extraction', 'search', 'WebFetch',
    '提取网页正文，便于阅读和整理资料。', 'Extract page content for reading and research.'),
  bailian('bailian-vertical', '垂类搜索', 'Vertical search', 'search', 'VerticalSearch',
    '查询特定主题和领域的信息。', 'Search information in specialized domains.'),
  {
    id: 'zhipu-search', name: '智谱 GLM · 联网搜索', enName: 'Zhipu GLM · Web search',
    region: 'cn', category: 'search', description: '检索网页、新闻和实时公开信息。',
    enDescription: 'Find pages, news, and current public information.',
    transport: 'http', auth: 'bearer', credential: 'GLM Coding Plan API Key', enCredential: 'GLM Coding Plan API key',
    url: 'https://open.bigmodel.cn/api/mcp/web_search_prime/mcp',
    docs: 'https://docs.bigmodel.cn/cn/coding-plan/mcp/search-mcp-server'
  },
  {
    id: 'baidu-qianfan-search', name: '百度千帆 · 智能搜索', enName: 'Baidu Qianfan · AI search',
    region: 'cn', category: 'search', description: '检索百度搜索资料并获取智能搜索结果。',
    enDescription: 'Retrieve Baidu search sources and AI search results.',
    transport: 'http', auth: 'bearer', credential: '百度千帆 API Key', enCredential: 'Baidu Qianfan API key',
    url: 'https://qianfan.baidubce.com/v2/ai_search/mcp',
    docs: 'https://cloud.baidu.com/doc/qianfan/s/Omh4su4s0'
  },
  {
    id: 'amap', name: '高德地图', enName: 'Amap',
    region: 'cn', category: 'search', description: '查找取景地、地点信息、出行路线和天气。',
    enDescription: 'Find filming locations, place details, routes, and weather.',
    transport: 'http', auth: 'query', tokenQuery: 'key', credential: '高德地图 API Key', enCredential: 'Amap API key',
    url: 'https://mcp.amap.com/mcp', docs: 'https://lbs.amap.com/api/mcp-server/gettingstarted'
  },
  {
    id: 'baidu-maps', name: '百度地图', enName: 'Baidu Maps',
    region: 'cn', category: 'search', description: '查询地点、路线和地理编码，适合拍摄选址。',
    enDescription: 'Look up places, routes, and geocodes for location scouting.',
    transport: 'http', auth: 'query', tokenQuery: 'ak', credential: '百度地图服务端 AK', enCredential: 'Baidu Maps server AK',
    url: 'https://mcp.map.baidu.com/mcp', docs: 'https://github.com/baidu-maps/mcp/blob/main/README_zh.md#http-远程传输接入'
  },
  {
    id: 'tencent-maps', name: '腾讯位置服务', enName: 'Tencent Location Service',
    region: 'cn', category: 'search', description: '通过官方 SSE 服务查询地点、路线和附近设施。',
    enDescription: 'Find places, routes, and nearby services through the official SSE endpoint.',
    transport: 'sse', auth: 'query', tokenQuery: 'key', credential: '腾讯位置服务 WebService Key',
    enCredential: 'Tencent Location Service WebService key',
    url: 'https://mcp.map.qq.com/sse', docs: 'https://developer.cloud.tencent.com/article/2651594'
  },
  {
    id: 'fal', name: 'fal · 多媒体生成', enName: 'fal · Media generation',
    region: 'global', category: 'creative', description: '查找并调用 fal 平台的图像、视频与音频模型。',
    enDescription: 'Find and run image, video, and audio models on fal.',
    transport: 'http', auth: 'bearer', credential: 'fal API Key（FAL_KEY）', enCredential: 'fal API key (FAL_KEY)',
    url: 'https://mcp.fal.ai/mcp', docs: 'https://blog.fal.ai/connect-your-ai-to-1-000-models-with-the-fal-mcp-server/'
  },
  {
    id: 'exa', name: 'Exa · 网页搜索', enName: 'Exa · Web search',
    region: 'global', category: 'search', description: '搜索公开网页，适合查找参考资料。',
    enDescription: 'Search public pages for research and reference material.',
    transport: 'http', auth: 'none',
    url: 'https://mcp.exa.ai/mcp', docs: 'https://exa.ai/mcp'
  },
  {
    id: 'tavily', name: 'Tavily · 搜索与提取', enName: 'Tavily · Search and extraction',
    region: 'global', category: 'search', description: '搜索网页、抓取正文和梳理站点结构。',
    enDescription: 'Search, extract page content, and map websites.',
    transport: 'http', auth: 'bearer', credential: 'Tavily API Key', enCredential: 'Tavily API key',
    url: 'https://mcp.tavily.com/mcp/', docs: 'https://github.com/tavily-ai/tavily-mcp#remote-mcp-server'
  },
  {
    id: 'perplexity', name: 'Perplexity · 搜索研究', enName: 'Perplexity · Search and research',
    region: 'global', category: 'search', description: '搜索实时网页并进行多来源研究。',
    enDescription: 'Search the live web and research across multiple sources.',
    transport: 'http', auth: 'bearer', credential: 'Perplexity API Key', enCredential: 'Perplexity API key',
    url: 'https://api.perplexity.ai/mcp', docs: 'https://github.com/perplexityai/modelcontextprotocol#remote-mcp-server-recommended'
  },
  {
    id: 'firecrawl', name: 'Firecrawl · 网页提取', enName: 'Firecrawl · Web extraction',
    region: 'global', category: 'search', description: '从网页提取可用于研究的结构化内容。',
    enDescription: 'Extract structured content from web pages for research.',
    transport: 'http', auth: 'bearer', credential: 'Firecrawl API Key', enCredential: 'Firecrawl API key',
    url: 'https://mcp.firecrawl.dev/v2/mcp', docs: 'https://docs.firecrawl.dev/mcp-server/keyless#add-an-api-key'
  },
  {
    id: 'openai-docs', name: 'OpenAI 官方文档', enName: 'OpenAI developer docs',
    region: 'global', category: 'development', description: '搜索和阅读 OpenAI 开发文档及接口说明。',
    enDescription: 'Search and read OpenAI developer documentation and API guides.',
    transport: 'http', auth: 'none',
    url: 'https://developers.openai.com/mcp', docs: 'https://developers.openai.com/learn/docs-mcp'
  },
  {
    id: 'microsoft-learn', name: 'Microsoft Learn', enName: 'Microsoft Learn',
    region: 'global', category: 'development', description: '查询 Windows、Azure、.NET 的官方文档和示例。',
    enDescription: 'Find official Windows, Azure, and .NET documentation and examples.',
    transport: 'http', auth: 'none',
    url: 'https://learn.microsoft.com/api/mcp', docs: 'https://learn.microsoft.com/training/support/mcp'
  },
  {
    id: 'context7', name: 'Context7 · 开发文档', enName: 'Context7 · Developer docs',
    region: 'global', category: 'development', description: '按库与版本查找最新文档及代码示例。',
    enDescription: 'Find library documentation and code examples by version.',
    transport: 'http', auth: 'bearer', credential: 'Context7 API Key', enCredential: 'Context7 API key',
    url: 'https://mcp.context7.com/mcp', docs: 'https://context7.com/docs/resources/all-clients'
  },
  {
    id: 'github-readonly', name: 'GitHub · 只读', enName: 'GitHub · Read only',
    region: 'global', category: 'development', description: '使用只读工具浏览授权的仓库、问题和合并请求。',
    enDescription: 'Browse permitted repositories, issues, and pull requests with read-only tools.',
    transport: 'http', auth: 'bearer', credential: 'GitHub 细粒度个人访问令牌', enCredential: 'GitHub fine-grained personal access token',
    url: 'https://api.githubcopilot.com/mcp/readonly', docs: 'https://github.com/github/github-mcp-server/blob/main/docs/remote-server.md'
  },
  {
    id: 'runway', name: 'Runway · 视频创作', enName: 'Runway · Video creation',
    region: 'global', category: 'creative', description: '需要通过 Runway 账号进行 OAuth 登录。',
    enDescription: 'Requires OAuth sign-in with a Runway account.',
    transport: 'http', auth: 'oauth', oauthAvailable: true,
    url: 'https://mcp.runwayml.com/mcp', docs: 'https://help.runwayml.com/hc/en-us/articles/51931843164691-Connecting-to-Runway-MCP'
  },
  {
    id: 'elevenlabs', name: 'ElevenLabs · 语音与音频', enName: 'ElevenLabs · Speech and audio',
    region: 'global', category: 'creative', description: '语音和音频服务，需要登录 ElevenLabs 工作区。',
    enDescription: 'Speech and audio tools require OAuth sign-in to an ElevenLabs workspace.',
    transport: 'http', auth: 'oauth', guideOnly: true,
    url: 'https://api.elevenlabs.io/v1/mcp', docs: 'https://elevenlabs.io/docs/eleven-api/resources/mcp-server'
  },
  {
    id: 'figma', name: 'Figma · 设计稿', enName: 'Figma · Design files',
    region: 'global', category: 'creative', description: '访问设计稿需要通过 Figma 账号授权。',
    enDescription: 'Access to design files requires OAuth sign-in with a Figma account.',
    transport: 'http', auth: 'oauth', oauthAvailable: true,
    url: 'https://mcp.figma.com/mcp', docs: 'https://developers.figma.com/docs/figma-mcp-server/remote-server-installation/'
  },
  {
    id: 'notion', name: 'Notion · 内容工作区', enName: 'Notion · Content workspace',
    region: 'global', category: 'productivity', description: '在授权范围内访问 Notion 页面和数据库，需要 OAuth 登录。',
    enDescription: 'Work with permitted Notion pages and databases after OAuth sign-in.',
    transport: 'http', auth: 'oauth', oauthAvailable: true,
    url: 'https://mcp.notion.com/mcp', docs: 'https://developers.notion.com/guides/mcp/get-started-with-mcp'
  },
  {
    id: 'canva', name: 'Canva · 设计与演示', enName: 'Canva · Design and presentations',
    region: 'global', category: 'creative', description: '访问 Canva 设计需要通过 Canva 开发者应用进行 OAuth 授权。',
    enDescription: 'Access to Canva designs requires OAuth authorization through a Canva developer app.',
    transport: 'http', auth: 'oauth', guideOnly: true,
    url: 'https://api.canva.com/connect/v1/mcp', docs: 'https://www.canva.dev/blog/developers/canva-mcp-ga/'
  },
  {
    id: 'google-drive', name: 'Google Drive · 云端文件', enName: 'Google Drive · Cloud files',
    region: 'global', category: 'productivity', description: '通过 Google Workspace 授权访问云盘中的项目资料。',
    enDescription: 'Access Drive project files with Google Workspace authorization.',
    transport: 'http', auth: 'oauth', guideOnly: true,
    url: 'https://drivemcp.googleapis.com/mcp/v1', docs: 'https://docs.cloud.google.com/mcp/supported-products'
  },
  {
    id: 'google-docs', name: 'Google Docs · 文档', enName: 'Google Docs · Documents',
    region: 'global', category: 'productivity', description: '通过 Google Workspace 授权处理剧本和协作文档。',
    enDescription: 'Work with scripts and shared documents using Google Workspace authorization.',
    transport: 'http', auth: 'oauth', guideOnly: true,
    url: 'https://docsmcp.googleapis.com/mcp/v1', docs: 'https://docs.cloud.google.com/mcp/supported-products'
  },
  {
    id: 'minimax', name: 'MiniMax · 图像、视频与语音', enName: 'MiniMax · Image, video and speech',
    region: 'cn', category: 'creative', description: '按官方说明安装 MiniMax MCP，再添加本地 stdio 服务。',
    enDescription: 'Install the official MiniMax MCP server, then add it as a local stdio service.',
    transport: 'stdio', auth: 'manual', guideOnly: true, url: '', docs: 'https://github.com/MiniMax-AI/MiniMax-MCP'
  },
  {
    id: 'blender-mcp', name: 'Blender · AI 建模', enName: 'Blender · AI modeling',
    region: 'global', category: 'creative', description: '社区开源的 Blender MCP：在 Blender 里装插件并启动服务，再添加本地 stdio 命令 uvx blender-mcp，AI 就能建模、布景、调材质。',
    enDescription: 'Community Blender MCP: install its Blender add-on and start it, then add the local stdio command uvx blender-mcp so the AI can model, stage and texture scenes.',
    transport: 'stdio', auth: 'manual', guideOnly: true, url: '', docs: 'https://github.com/ahujasid/blender-mcp'
  },
  {
    id: 'davinci-resolve-mcp', name: 'DaVinci Resolve · 剪辑调色', enName: 'DaVinci Resolve · Editing and grading',
    region: 'global', category: 'creative', description: '社区开源的达芬奇 MCP，通过官方脚本接口控制时间线、调色和渲染。需要 DaVinci Resolve Studio（付费版），并在偏好设置里把外部脚本设为本地。',
    enDescription: 'Community DaVinci Resolve MCP that drives timelines, grading and renders through the official scripting API. Needs DaVinci Resolve Studio with external scripting set to Local.',
    transport: 'stdio', auth: 'manual', guideOnly: true, url: '', docs: 'https://github.com/samuelgursky/davinci-resolve-mcp'
  },
  {
    id: 'zhipu-vision', name: '智谱 GLM · 视觉理解', enName: 'Zhipu GLM · Vision',
    region: 'cn', category: 'creative', description: '官方工具以本地 stdio 运行，可分析图片和视频。',
    enDescription: 'The official tool runs over local stdio and analyzes images and video.',
    transport: 'stdio', auth: 'manual', guideOnly: true, url: '', docs: 'https://docs.bigmodel.cn/cn/coding-plan/mcp/vision-mcp-server'
  },
  {
    id: 'volcengine', name: '火山引擎 · MCP 广场', enName: 'Volcengine · MCP marketplace',
    region: 'cn', category: 'search', description: '先在火山引擎部署目标工具，再添加控制台生成的服务地址。',
    enDescription: 'Deploy the required tool in Volcengine, then add the endpoint issued by the console.',
    auth: 'manual', guideOnly: true, url: '', docs: 'https://docs.volcengine.com/docs/ai-agent-tools/mcp-tool-user-guide?lang=zh'
  },
  {
    id: 'lark', name: '飞书 · 远程工具', enName: 'Feishu · Remote tools',
    region: 'cn', category: 'productivity', description: '在飞书集成平台创建服务，并按租户要求完成工具授权。',
    enDescription: 'Create a service in the Feishu integration platform and authorize its tools under your tenant’s policy.',
    auth: 'manual', guideOnly: true, url: '', docs: 'https://aily.feishu.cn/hc/1u7kleqg_1u2nhgav'
  },
  {
    id: 'tencent-market', name: '腾讯云 · MCP 广场', enName: 'Tencent Cloud · MCP marketplace',
    region: 'cn', category: 'productivity', description: '在腾讯云开通服务后，可添加控制台生成的专属 SSE 地址。',
    enDescription: 'Activate a service in Tencent Cloud to obtain its account-specific SSE endpoint.',
    auth: 'manual', guideOnly: true, url: '', docs: 'https://cloud.tencent.com/document/product/1212/123193'
  },
  {
    id: 'kimi', name: 'Kimi Code · MCP 客户端', enName: 'Kimi Code · MCP client',
    region: 'cn', category: 'development', description: '官方说明介绍 Kimi Code 作为 MCP 客户端接入工具。Kimi 模型在模型连接中配置。',
    enDescription: 'Kimi Code documents connecting to tools as a client. Configure Kimi models under model connections.',
    auth: 'manual', guideOnly: true, url: '', docs: 'https://www.kimi.com/code/docs/en/kimi-code-cli/customization/mcp'
  },
  {
    id: 'deepseek', name: 'DeepSeek · 模型工具调用', enName: 'DeepSeek · Model tool calls',
    region: 'cn', category: 'development', description: '官方提供模型工具调用 API。DeepSeek 模型在模型连接中配置。',
    enDescription: 'DeepSeek provides tool calls through its model API. Configure models under model connections.',
    auth: 'manual', guideOnly: true, url: '', docs: 'https://api-docs.deepseek.com/guides/tool_calls/'
  }
];
