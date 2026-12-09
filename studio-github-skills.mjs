const github = 'https://github.com/';

export const githubSkills = [
  {
    id: 'github-openai-imagegen',
    repo: 'openai/skills',
    path: 'skills/.system/imagegen',
    category: 'image',
    name: 'OpenAI 图像生成与编辑',
    enName: 'OpenAI ImageGen',
    description: 'OpenAI 的 Codex 技能，涵盖广告图、产品图和插画的生成与局部修订。',
    enDescription: 'OpenAI’s Codex skill for generating and editing raster assets such as product photos and illustrations.'
  },
  {
    id: 'github-anthropic-canvas-design',
    repo: 'anthropics/skills',
    path: 'skills/canvas-design',
    category: 'image',
    name: 'Anthropic 海报与平面设计',
    enName: 'Anthropic Canvas Design',
    description: 'Anthropic 的平面设计示例，从视觉概念出发制作海报、插画和静态版面。',
    enDescription: 'Anthropic’s static-design workflow for translating a visual concept into a poster or illustration.'
  },
  {
    id: 'github-anthropic-pdf',
    repo: 'anthropics/skills',
    path: 'skills/pdf',
    category: 'planning',
    name: 'Anthropic PDF 内容整理',
    enName: 'Anthropic PDF',
    description: '整理 PDF 剧本、项目说明和拍摄资料时可参考的文字提取、合并和表单工作流。',
    enDescription: 'Extract text and tables, combine documents, and handle PDF forms in production materials.'
  },
  {
    id: 'github-hyperframes-video',
    repo: 'heygen-com/hyperframes',
    path: 'skills/hyperframes',
    category: 'video',
    name: 'HeyGen HyperFrames 视频制作',
    enName: 'HeyGen HyperFrames',
    description: 'HeyGen 的 HyperFrames 核心技能，使用 HTML 编排镜头、动画、字幕和图形，再逐帧渲染。',
    enDescription: 'HeyGen’s core HyperFrames workflow for composing and rendering video with HTML.'
  },
  {
    id: 'github-hyperframes-media',
    repo: 'heygen-com/hyperframes',
    path: 'skills/media-use',
    category: 'audio',
    name: 'HeyGen HyperFrames 素材与混音',
    enName: 'HeyGen HyperFrames Media Use',
    description: '为 HyperFrames 项目准备配乐、音效、旁白和图像，并在时间线上处理混音。',
    enDescription: 'Source or create music, sound effects, narration and visuals, then mix audio in HyperFrames.'
  },
  {
    id: 'github-remotion-best-practices',
    repo: 'remotion-dev/agent-plugin',
    path: 'skills/remotion-best-practices',
    category: 'video',
    name: 'Remotion 程序化视频',
    enName: 'Remotion Best Practices',
    description: 'Remotion 官方工作流入口，指引如何创建 React 视频、编排元素、预览和渲染。',
    enDescription: 'The official Remotion entry point for React video development, preview and rendering.'
  },
  {
    id: 'github-remotion-multimedia',
    repo: 'remotion-dev/agent-plugin',
    path: 'skills/remotion-multimedia',
    category: 'editing',
    name: 'Remotion 多媒体剪辑',
    enName: 'Remotion Multimedia',
    description: '用 Mediabunny 处理浏览器中的视频裁剪、裁切和媒体元数据。',
    enDescription: 'Use Mediabunny for browser-side trimming, cropping and media metadata.'
  },
  {
    id: 'github-elevenlabs-text-to-speech',
    repo: 'elevenlabs/skills',
    path: 'text-to-speech',
    category: 'audio',
    name: 'ElevenLabs 文字转配音',
    enName: 'ElevenLabs Text to Speech',
    description: 'ElevenLabs 的语音合成指南，介绍旁白、说话风格、音色和流式输出。',
    enDescription: 'ElevenLabs guidance for producing narration, choosing voice settings and streaming audio.'
  },
  {
    id: 'github-elevenlabs-speech-to-text',
    repo: 'elevenlabs/skills',
    path: 'speech-to-text',
    category: 'audio',
    name: 'ElevenLabs 转录与字幕',
    enName: 'ElevenLabs Speech to Text',
    description: 'ElevenLabs 的音视频转录技能，适用于台词提取、字幕生成及说话人标注。',
    enDescription: 'ElevenLabs audio and video transcription workflows for dialogue, subtitles and speaker labels.'
  },
  {
    id: 'github-gemini-omni-video',
    repo: 'google-gemini/gemini-skills',
    path: 'skills/gemini-omni-flash-api',
    category: 'video',
    name: 'Google Gemini Omni 视频生成',
    enName: 'Google Gemini Omni Video',
    description: 'Google 的 Gemini 视频 API 技能，覆盖参考素材生成、首尾帧过渡、续写与视频编辑。',
    enDescription: 'Google’s Gemini video API recipes for reference-guided shots, frame transitions, extensions and edits.'
  },
  {
    id: 'github-bytedance-seedance',
    repo: 'bytedance/agentkit-samples',
    path: 'skills/byted-seedance-video-generate',
    category: 'video',
    name: '字节跳动 Seedance 视频生成',
    enName: 'ByteDance Seedance Video Generation',
    description: '字节跳动 AgentKit 示例技能，介绍从文字、图像和参考素材生成 Seedance 视频。',
    enDescription: 'A ByteDance AgentKit sample for generating Seedance video from text, images or references.'
  },
  {
    id: 'github-scenario-gemini-image',
    repo: 'scenario-labs/skills',
    path: 'skills/scenario-gemini-image',
    category: 'image',
    name: 'Scenario Gemini 图像工作流',
    enName: 'Scenario Gemini Image',
    description: 'Scenario 的示例技能，使用 Gemini 图像模型进行参考图编辑、人物一致性和多图融合。',
    enDescription: 'Scenario workflows for Gemini reference edits, character consistency and image fusion.'
  },
  {
    id: 'github-agentara-video-storyboard',
    repo: 'fanshuning/agentara-skills',
    path: 'skills/aigc/video-storyboard',
    category: 'planning',
    name: 'Agentara 短片分镜',
    enName: 'Agentara Video Storyboard',
    description: '社区技能，为指定场景产出分镜板和对应视频提示词，并记录镜头时长及人物连续性。',
    enDescription: 'Community workflow for storyboard boards, shot timings and matched video prompts.'
  },
  {
    id: 'github-agent-video-editor',
    repo: 'kmilo93sd/agent-video-editor',
    path: 'skills/editing-videos',
    category: 'editing',
    name: 'Agent Video Editor 剪辑方法',
    enName: 'Agent Video Editor',
    description: '社区剪辑指南，涵盖切点、字幕停留时间、配乐音量和叙事节奏。',
    enDescription: 'Community guidance on cut timing, caption duration, music levels and editing rhythm.'
  },
  {
    id: 'github-agent-ffmpeg',
    repo: 'iamaanahmad/agents-video-editing-skills',
    path: 'skills/ffmpeg-essentials',
    category: 'editing',
    name: 'FFmpeg 剪辑基础',
    enName: 'FFmpeg Essentials',
    description: '社区技能，整理 FFmpeg 裁剪、拼接、缩放、变速和压缩的常用工作流。',
    enDescription: 'Community FFmpeg workflows for trimming, joining, resizing, retiming and compressing footage.'
  },
  {
    id: 'github-agent-video-qa',
    repo: 'iamaanahmad/agents-video-editing-skills',
    path: 'skills/video-qa',
    category: 'quality',
    name: '视频导出质检',
    enName: 'Video Export QA',
    description: '社区质检流程，用媒体探测和缩略图检查编码、分辨率、响度、静音和黑帧。',
    enDescription: 'Community delivery checks for codecs, resolution, loudness, silence and black frames.'
  }
].map(({ path, ...entry }) => ({
  ...entry,
  url: github + entry.repo + '/blob/main/' + path + '/SKILL.md',
  source: 'github'
}));

export const githubSkillSources = [
  ['openai/skills', 'OpenAI Codex Skills', 'OpenAI 维护的 Codex 技能目录。', 'OpenAI-maintained Codex skills.'],
  ['anthropics/skills', 'Anthropic Skills', 'Anthropic 发布的设计与文档处理示例。', 'Anthropic’s design and document examples.'],
  ['heygen-com/hyperframes', 'HeyGen HyperFrames', 'HeyGen 的 HTML 视频制作与渲染项目。', 'HeyGen’s HTML-based video production project.'],
  ['remotion-dev/agent-plugin', 'Remotion Agent Plugin', 'Remotion 官方插件与视频制作技能。', 'Remotion’s official agent plugin and video skills.'],
  ['elevenlabs/skills', 'ElevenLabs Skills', 'ElevenLabs 的音频、语音和转录技能。', 'ElevenLabs audio, voice and transcription skills.'],
  ['google-gemini/gemini-skills', 'Google Gemini Skills', 'Google 的 Gemini API 技能库。', 'Google’s Gemini API skills.'],
  ['bytedance/agentkit-samples', 'ByteDance AgentKit', '字节跳动 AgentKit 的示例与技能。', 'ByteDance AgentKit examples and skills.'],
  ['scenario-labs/skills', 'Scenario Skills', 'Scenario 的图像创作技能。', 'Scenario image-production skills.'],
  ['fanshuning/agentara-skills', 'Agentara Skills', '社区创作技能合集，包含分镜和生成流程。', 'Community creative skills including storyboards.'],
  ['kmilo93sd/agent-video-editor', 'Agent Video Editor', '社区维护的剪辑方法、模板和参考。', 'Community editing methods, templates and references.'],
  ['iamaanahmad/agents-video-editing-skills', 'Agent Video Editing Skills', '社区维护的剪辑、字幕、声音与交付质检指南。', 'Community editing, captioning, audio and video QA guides.']
].map(([repo, name, description, enDescription]) => ({ name, description, enDescription, url: github + repo }));
