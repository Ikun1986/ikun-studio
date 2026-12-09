'use strict';
// IKUN Studio 创作工作流公共层：文案、共享状态、素材导入与选择、页面挂钩。
// 功能模块（wb-plans / wb-editor / wb-graph / wb-connect / wb-monitor）在此之后加载，并通过 WB 注册页面。
Object.assign(IKUN_I18N, {
  groupCreate: ['创作', 'Create'],
  groupLibrary: ['资源', 'Library'],
  groupExtend: ['扩展', 'Extensions'], groupOperate: ['运营', 'Analytics'],
  wbFilm: ['AI 短片', 'AI short film'],
  wbFilmGuide: ['一句话生成脚本和分镜，再逐镜生成画面、转成视频，最后自动合成成片。', 'Turn one sentence into a script and storyboard, render every shot, animate it and assemble the final cut.'],
  wbFilmIdea: ['一句话描述你的短片', 'Describe your short film in one sentence'],
  wbFilmIdeaHint: ['例如：一只橘猫在雨夜的便利店打工，遇见了来买关东煮的外星人。', 'e.g. An orange cat working night shifts at a convenience store meets an alien buying oden.'],
  wbFilmCreate: ['生成脚本与分镜', 'Write script & storyboard'],
  wbFilmWorking: ['正在写脚本和分镜，通常需要 20–60 秒…', 'Writing the script and storyboard, usually 20–60 s…'],
  wbFilmCost: ['这一步只调用语言模型。生成画面和视频前会再次确认，并按服务商规则计费。', 'This step only uses the language model. You will confirm again before images and videos are generated and billed.'],
  wbShotCount: ['镜头数', 'Shots'],
  wbSeconds: ['总时长', 'Length'],
  wbStyle: ['画面风格', 'Visual style'],
  wbStylePlaceholder: ['如：皮克斯 3D 动画、暖色调', 'e.g. Pixar-style 3D, warm palette'],
  wbTextModel: ['文本模型', 'Text model'],
  wbImageModel: ['图片模型', 'Image model'],
  wbVideoModel: ['视频模型', 'Video model'],
  wbMyFilms: ['我的短片', 'My short films'],
  wbNoFilms: ['还没有短片。写下一句创意开始吧。', 'No short films yet. Start with a one-line idea.'],
  wbStep1: ['脚本与分镜', 'Script & shots'], wbStep1Text: ['语言模型写脚本，拆成可直接生图的分镜', 'The language model writes the script and prompt-ready shots'],
  wbStep2: ['分镜画面', 'Shot images'], wbStep2Text: ['逐镜生成画面，不满意可单独重做或换素材', 'Render each shot; redo or swap any single one'],
  wbStep3: ['镜头视频', 'Shot videos'], wbStep3Text: ['以画面为首帧转成视频片段', 'Animate each image into a clip'],
  wbStep4: ['合成成片', 'Final cut'], wbStep4Text: ['按顺序拼接，加字幕和 BGM 导出', 'Assemble in order with captions and music'],
  wbPlans: ['策划板', 'Content board'],
  wbPlansGuide: ['从选题到发布管理每一条内容。拖动卡片切换阶段，点开编写脚本、分镜和发布清单。', 'Track every piece from idea to publish. Drag cards between stages; open one to write the script, shots and checklist.'],
  wbNewPlan: ['新建策划', 'New plan'],
  wbPlanTopic: ['选题与创意', 'Topic & idea'],
  wbPlanTopicHint: ['这条内容讲什么、给谁看、看完得到什么', 'What it is about, who it is for, what they get'],
  wbUntitledPlan: ['未命名策划', 'Untitled plan'],
  wbSearchPlans: ['搜索策划', 'Search plans'],
  wbAllPlatforms: ['全部平台', 'All platforms'],
  wbPlatform: ['发布平台', 'Platform'],
  wbStage: ['阶段', 'Stage'],
  wbPublishAt: ['计划发布', 'Publish date'],
  platform_douyin: ['抖音', 'Douyin'], platform_xiaohongshu: ['小红书', 'Xiaohongshu'], platform_bilibili: ['B站', 'Bilibili'],
  platform_youtube: ['YouTube', 'YouTube'], platform_vlog: ['个人 Vlog', 'Personal vlog'],
  stage_idea: ['选题', 'Idea'], stage_script: ['脚本', 'Script'], stage_storyboard: ['分镜', 'Storyboard'],
  stage_production: ['制作中', 'In production'], stage_ready: ['待发布', 'Ready'], stage_published: ['已发布', 'Published'],
  wbDropHere: ['拖到这里', 'Drop here'],
  wbScript: ['脚本', 'Script'], wbHook: ['开头钩子', 'Opening hook'], wbHookHint: ['前 3 秒让人停下来的一句话或一个画面', 'The line or image that stops the scroll in 3 seconds'],
  wbAiScript: ['AI 写脚本', 'AI script'], wbAiShots: ['AI 拆分镜', 'AI storyboard'], wbAiTitles: ['AI 标题文案', 'AI titles & copy'],
  wbAiWorking: ['AI 正在处理…', 'AI is working…'],
  wbShots: ['分镜', 'Shots'], wbAddShot: ['添加分镜', 'Add shot'], wbNoShots: ['还没有分镜。可以手动添加，或让 AI 根据脚本拆分。', 'No shots yet. Add them manually or let AI split the script.'],
  wbVisual: ['画面描述（可直接作为生图提示词）', 'Visual description (used as the image prompt)'],
  wbCamera: ['景别 / 运镜', 'Framing / camera'], wbDialogue: ['字幕 / 旁白', 'Caption / voice-over'], wbSecondsShort: ['秒', 's'],
  wbShotImage: ['生成画面', 'Render image'], wbShotVideo: ['转视频', 'Animate'], wbShotPick: ['选择素材', 'Choose asset'],
  wbShotChat: ['在对话中继续', 'Continue in chat'], wbMoveUp: ['上移', 'Move up'], wbMoveDown: ['下移', 'Move down'], wbRemoveShot: ['删除分镜', 'Remove shot'],
  wbImageLabel: ['画面', 'Image'], wbVideoLabel: ['视频', 'Video'], wbNotStarted: ['未生成', 'Not started'], wbDone: ['已完成', 'Done'],
  wbPublishCopy: ['发布文案', 'Publishing copy'], wbDescription: ['简介 / 正文', 'Description'], wbTags: ['话题标签', 'Hashtags'], wbTagsHint: ['用空格分隔，如 #露营 #vlog', 'Space separated, e.g. #camping #vlog'],
  wbChecklist: ['发布清单', 'Checklist'], wbAddCheck: ['添加一项后回车', 'Add an item and press Enter'], wbNotes: ['备注', 'Notes'],
  wbPipeline: ['制作流水线', 'Production pipeline'],
  wbRenderAllImages: ['生成全部分镜画面', 'Render all shot images'], wbRenderAllVideos: ['全部转为视频', 'Animate all shots'], wbCompose: ['合成成片', 'Assemble final cut'],
  wbUseReference: ['以分镜画面作为视频首帧', 'Use the shot image as the first frame'],
  wbConfirmImages: ['将为 {count} 个分镜提交生图任务（已有画面或正在生成的会跳过）。生成会按服务商规则计费，继续吗？', 'Submit image jobs for {count} shot(s)? Shots that already have an image are skipped. Generation is billed by the provider.'],
  wbConfirmVideos: ['将为 {count} 个分镜提交视频任务（已有视频或正在生成的会跳过）。视频生成通常较贵，继续吗？', 'Submit video jobs for {count} shot(s)? Existing or running ones are skipped. Video generation is usually expensive.'],
  wbSubmitted: ['已提交 {count} 个任务，跳过 {skipped} 个。可在任务中心查看进度。', 'Submitted {count} job(s), skipped {skipped}. Track them in Tasks.'],
  wbSomeFailed: ['{count} 个分镜未能提交：{reason}', '{count} shot(s) were not submitted: {reason}'],
  wbProgress: ['画面 {images}/{shots} · 视频 {videos}/{shots}', 'Images {images}/{shots} · Videos {videos}/{shots}'],
  wbFinal: ['成片', 'Final cut'], wbNoFinal: ['合成后在这里预览成片。', 'The final cut appears here after assembling.'],
  wbOpenInEditor: ['在剪辑台打开', 'Open in editor'], wbToCanvas: ['放到画布', 'Send to canvas'], wbDeletePlan: ['删除策划', 'Delete plan'],
  wbDeletePlanConfirm: ['删除「{title}」？已生成的素材会保留在素材库。', 'Delete “{title}”? Generated assets stay in the library.'],
  wbSaving: ['正在保存…', 'Saving…'], wbSavedAt: ['已自动保存', 'Saved automatically'], wbSaveFailed: ['保存失败', 'Save failed'],
  wbUseTitle: ['使用此标题', 'Use this title'], wbUseDescription: ['填入简介', 'Use description'], wbUseTags: ['填入标签', 'Use hashtags'],
  wbSuggestions: ['AI 建议', 'AI suggestions'],
  wbLoading: ['正在加载…', 'Loading…'],
  wbCanvas: ['画布', 'Canvas'], wbCanvasGuide: ['把灵感、提示词、素材和分镜摊在一张无限大的画布上，连线整理思路。', 'Lay out ideas, prompts, assets and shots on an infinite board and connect them.'],
  wbNewCanvas: ['新建画布', 'New canvas'], wbNoCanvas: ['还没有画布。', 'No canvases yet.'], wbNodes: ['{count} 个节点', '{count} node(s)'],
  wbOpen: ['打开', 'Open'], wbDeleteCanvas: ['删除画布', 'Delete canvas'], wbDeleteCanvasConfirm: ['删除画布「{title}」？画布上的素材仍保留在素材库。', 'Delete canvas “{title}”? Its assets stay in the library.'],
  wbBack: ['返回', 'Back'], wbAddNote: ['便签', 'Note'], wbAddPrompt: ['提示词卡', 'Prompt card'], wbAddAsset: ['素材', 'Asset'], wbAddGroup: ['分组框', 'Frame'],
  wbImportPlan: ['导入分镜', 'Import shots'], wbZoomIn: ['放大', 'Zoom in'], wbZoomOut: ['缩小', 'Zoom out'], wbZoomFit: ['适应画面', 'Fit to content'], wbZoomReset: ['重置为 100%', 'Reset to 100%'],
  wbDeleteSelected: ['删除所选', 'Delete selection'], wbAssetDrawer: ['素材抽屉', 'Asset drawer'],
  wbCanvasHint: ['双击空白处添加便签 · 拖动空白平移 · 滚轮缩放 · 拖节点右侧圆点连线 · Delete 删除', 'Double-click to add a note · drag empty space to pan · wheel to zoom · drag the right dot to connect · Delete removes'],
  wbCanvasEmpty: ['双击任意位置添加便签，或从右侧素材抽屉拖入图片和视频。', 'Double-click anywhere to add a note, or drag images and videos in from the drawer.'],
  wbNoteLabel: ['便签', 'Note'], wbPromptLabel: ['提示词', 'Prompt'], wbAssetLabel: ['素材', 'Asset'], wbShotLabel: ['分镜', 'Shot'], wbGroupLabel: ['分组', 'Frame'],
  wbToImage: ['生图', 'Image'], wbToVideoShort: ['生视频', 'Video'], wbToChat: ['引用到对话', 'Reference in chat'], wbToEditor: ['加入剪辑台', 'Add to editor'], wbOpenPlan: ['打开策划', 'Open plan'],
  wbMissingAsset: ['素材已删除', 'Asset removed'], wbEditHint: ['双击编辑', 'Double-click to edit'], wbDragAssets: ['拖入画布', 'Drag onto the canvas'],
  wbColor: ['颜色', 'Color'], wbDuplicate: ['复制', 'Duplicate'],
  wbEditor: ['剪辑台', 'Editor'], wbEditorGuide: ['用本机 FFmpeg 裁剪、拼接、转换画幅、烧录字幕和配乐，导出后自动回到素材库。', 'Trim, join, reframe, caption and score with local FFmpeg. Exports land back in the asset library.'],
  wbImport: ['导入素材', 'Import media'], wbFromPlan: ['从策划导入', 'From a plan'], wbClear: ['清空时间线', 'Clear timeline'],
  wbClearConfirm: ['清空当前时间线？素材不会被删除。', 'Clear the timeline? Assets are not deleted.'],
  wbBinSearch: ['搜索素材', 'Search media'], wbAllMedia: ['全部', 'All'], wbAddToTimeline: ['加入时间线', 'Add to timeline'],
  wbTimelineEmpty: ['从左侧素材拖到这里，或点素材上的 + 加入时间线。', 'Drag media here from the left, or press + on an item.'],
  wbPlayAll: ['播放整条', 'Play sequence'], wbStop: ['停止', 'Stop'], wbSetIn: ['设为入点', 'Set in'], wbSetOut: ['设为出点', 'Set out'], wbSplit: ['在此分割', 'Split here'],
  wbGrabFrame: ['截取当前帧', 'Grab frame'], wbExtractAudio: ['提取音频', 'Extract audio'], wbFrameSaved: ['已保存到素材库：{name}', 'Saved to the library: {name}'],
  wbClip: ['片段', 'Clip'], wbClipIn: ['入点（秒）', 'In (s)'], wbClipOut: ['出点（秒）', 'Out (s)'], wbClipDuration: ['显示时长（秒）', 'Duration (s)'], wbCaption: ['字幕', 'Caption'],
  wbCaptionHint: ['此片段播放期间显示的字幕，长句会按标点自动分段', 'Shown while this clip plays; long text is split at punctuation'],
  wbRemoveClip: ['移除片段', 'Remove clip'], wbSelectClip: ['选中时间线上的片段后在这里调整入点、出点和字幕。', 'Select a clip on the timeline to adjust in/out points and captions.'],
  wbExport: ['导出设置', 'Export'], wbSize: ['画幅', 'Frame'], wbFit: ['画面适配', 'Fit'], wbFps: ['帧率', 'Frame rate'], wbQuality: ['画质', 'Quality'],
  fit_crop: ['裁切填满', 'Crop to fill'], fit_pad: ['完整显示（黑边）', 'Fit (black bars)'], fit_blur: ['完整显示（模糊背景）', 'Fit (blurred background)'],
  quality_high: ['高', 'High'], quality_standard: ['标准', 'Standard'], quality_small: ['小文件', 'Small file'],
  size_source: ['跟随首个片段', 'Match first clip'], 'size_9:16': ['9:16 竖屏 1080×1920', '9:16 vertical 1080×1920'], 'size_16:9': ['16:9 横屏 1920×1080', '16:9 landscape 1920×1080'],
  'size_1:1': ['1:1 方形 1080×1080', '1:1 square 1080×1080'], 'size_3:4': ['3:4 小红书 1080×1440', '3:4 portrait 1080×1440'], 'size_4:3': ['4:3 1440×1080', '4:3 1440×1080'],
  'size_9:16-720': ['9:16 竖屏 720×1280', '9:16 vertical 720×1280'], 'size_16:9-720': ['16:9 横屏 1280×720', '16:9 landscape 1280×720'],
  wbBurnCaptions: ['烧录字幕', 'Burn in captions'], wbCaptionSize: ['字号', 'Size'], wbCaptionPos: ['位置', 'Position'],
  cap_small: ['小', 'Small'], cap_medium: ['中', 'Medium'], cap_large: ['大', 'Large'], pos_bottom: ['底部', 'Bottom'], pos_middle: ['居中', 'Middle'], pos_top: ['顶部', 'Top'],
  wbBgm: ['背景音乐', 'Music'], wbNoBgm: ['无', 'None'], wbBgmVolume: ['音乐音量', 'Music volume'], wbOriginalVolume: ['原声音量', 'Original audio'],
  wbFileName: ['文件名', 'File name'], wbExportNow: ['导出成片', 'Export video'], wbTotal: ['总时长 {value}', 'Total {value}'],
  wbExportQueued: ['已加入导出队列', 'Added to the export queue'], wbRenders: ['剪辑导出', 'Exports'], wbNoRenders: ['还没有导出记录。', 'No exports yet.'],
  wbRenderCancel: ['取消导出', 'Cancel export'], wbRemoveRecord: ['删除记录', 'Remove record'], wbResult: ['查看成片', 'View result'],
  wbFfmpegOk: ['FFmpeg {version}', 'FFmpeg {version}'], wbFfmpegMissing: ['未找到 FFmpeg', 'FFmpeg not found'], wbFfmpegSettings: ['FFmpeg 设置', 'FFmpeg settings'],
  wbFfmpegGuide: ['剪辑、截帧和合成成片需要本机 FFmpeg。推荐在 PowerShell 运行下面的命令安装，然后点「重新检测」；也可以填入 ffmpeg.exe 的完整路径。', 'Editing, frame grabs and the final cut need FFmpeg on this PC. Install it with the command below and press Re-detect, or enter the full path to ffmpeg.exe.'],
  wbFfmpegPath: ['ffmpeg.exe 路径（留空自动查找）', 'Path to ffmpeg.exe (blank = auto-detect)'], wbRedetect: ['重新检测', 'Re-detect'], wbCopyCommand: ['复制命令', 'Copy command'],
  wbPickAsset: ['选择素材', 'Choose an asset'], wbPickPlan: ['选择策划', 'Choose a plan'], wbNoPlans: ['还没有策划。', 'No plans yet.'],
  wbImported: ['已导入 {name}', 'Imported {name}'], wbImporting: ['正在导入 {name} · {percent}%', 'Importing {name} · {percent}%'],
  wbAssetMenu: ['素材操作', 'Asset actions'], wbMore: ['更多操作', 'More actions'], wbAssetName: ['名称', 'Name'],
  wbDeleteAsset: ['删除素材', 'Delete asset'], wbDeleteAssetConfirm: ['删除「{name}」？文件会移到数据目录的 trash 文件夹，可手动找回。', 'Delete “{name}”? The file moves to the trash folder in the data directory.'],
  wbAssetDeleted: ['已移到 trash', 'Moved to trash'],
  wbWorkflows: ['创作工作流', 'Workflows'],
  wbFilmCard: ['一句话做 AI 短片', 'One-line AI short'], wbPlansCard: ['选题、脚本、发布清单', 'Ideas, scripts, checklists'],
  wbCanvasCard: ['灵感与分镜白板', 'Moodboard & storyboard'], wbEditorCard: ['裁剪拼接、字幕配乐', 'Trim, join, caption, score'],
  wbShortcuts: ['快捷键', 'Keyboard shortcuts'], wbShortcutList: ['Ctrl+N 新建对话 · Ctrl+K 命令面板（搜索页面、操作、对话、策划和素材） · Ctrl+/ 快捷键 · Alt+1…7 切换页面（AI 创作、短片、策划板、节点画布、剪辑台、数据看板、模型接入） · 节点画布：双击添加节点、Ctrl+Enter 运行、Ctrl+Shift+Enter 运行所选、Delete 删除、Ctrl+D 复制、Ctrl+0 重置缩放、Esc 取消选择', 'Ctrl+N new chat · Ctrl+K command palette (pages, actions, chats, plans, assets) · Ctrl+/ shortcuts · Alt+1…7 switch pages · Node canvas: double-click adds a node, Ctrl+Enter runs, Ctrl+Shift+Enter runs selection, Delete, Ctrl+D duplicate, Ctrl+0 reset zoom, Esc deselect'],
  wbLanguageNeeded: ['请先在「设置 → 模型服务」配置语言模型。', 'Configure a language model under Settings → Models first.'],
  wbNeedModel: ['请先配置{kind}。', 'Configure a {kind} first.'],
  wbRemoveItem: ['移除此项', 'Remove item'],
  wbTypeVideo: ['视频', 'Video'], wbTypeImage: ['图片', 'Image'], wbTypeAudio: ['音频', 'Audio'], wbTypeFile: ['文件', 'File'],
  wbRegenerate: ['这个分镜已经有结果。重新生成会提交新任务并按服务商计费，旧结果仍保留在素材库。', 'This shot already has a result. Regenerating submits a new billed job; the old result stays in the library.'],
  wbParams: ['参数', 'Parameters'], wbDefault: ['默认', 'Default'],
  wbRegenerating: ['重新生成中', 'Regenerating'], wbShotNo: ['镜头 {n}', 'Shot {n}'],
  wbClipsAdded: ['已把 {count} 个分镜加入时间线。', 'Added {count} shot(s) to the timeline.'],
  wbPlanNoMedia: ['这个策划还没有生成好的分镜画面或视频。', 'This plan has no finished shot images or videos yet.'],
  wbToPlan: ['存为策划', 'Save as plan'], wbPlanCreated: ['已创建策划「{title}」。', 'Created plan “{title}”.'],
  wbToShot: ['设为分镜画面', 'Use in a shot'], wbPickShot: ['选择分镜', 'Choose a shot'], wbShotSet: ['已放入「{title}」第 {n} 个分镜。', 'Placed in shot {n} of “{title}”.'],
  wbNoShots: ['这个策划还没有分镜，先在策划里拆分镜。', 'This plan has no shots yet. Break it into shots first.'],
  wbToCanvasAsset: ['放到画布', 'Send to canvas'], wbPickCanvas: ['选择画布', 'Choose a canvas'], wbNewCanvasOption: ['新建画布', 'New canvas'],
  wbOpenSourcePlan: ['打开来源策划', 'Open source plan'],
  cnEnvTitle: ['在环境变量里找到 {count} 个模型凭据', 'Found {count} model credential(s) in environment variables'],
  cnEnvHint: ['按各服务商官方文档的变量名读取（如 OPENAI_API_KEY、DASHSCOPE_API_KEY、ARK_API_KEY）。导入时会验证 Key 并读取模型目录，密钥加密保存。', 'Read using each provider\'s documented variable names (e.g. OPENAI_API_KEY, DASHSCOPE_API_KEY, ARK_API_KEY). Importing verifies the key, reads the model list and stores the key encrypted.'],
  cnEnvImport: ['导入', 'Import'], cnEnvImportAll: ['全部导入', 'Import all'], cnEnvImporting: ['正在验证并导入…', 'Verifying and importing…'],
  cnEnvDone: ['已导入 {count} 个连接。', 'Imported {count} connection(s).'], cnEnvPartly: ['导入 {ok} 个，{failed} 个失败：{reason}', '{ok} imported, {failed} failed: {reason}'],
  cnEnvProcess: ['当前环境变量', 'Process environment'], cnEnvUser: ['用户环境变量', 'User environment'], cnEnvSystem: ['系统环境变量', 'System environment'],
  cnEnvNone: ['也可以用环境变量配置：设置 OPENAI_API_KEY、DASHSCOPE_API_KEY 等官方变量名，或在数据目录放一个 .env 文件，这里会自动发现。', 'You can also use environment variables: set documented names like OPENAI_API_KEY or DASHSCOPE_API_KEY, or put a .env file in the data folder, and they show up here.'],
  cnEnvExample: ['打开配置文件', 'Open config file'], cnEnvExampleDone: ['配置文件在 config 目录：', 'Config file in the config folder:'],
  cnEnvExampleHint: ['用记事本打开 config/.env，去掉需要那一行前面的 #、填上值，保存后重启工作台。自建网关填 IKUN_GATEWAY_URL 和 IKUN_GATEWAY_KEY 会自动接入；各服务商的 Key 回到这里点导入。.env.example 是说明模板，每次启动会按当前版本刷新。', 'Open config/.env in a text editor, uncomment the lines you need, fill in values, save and restart. IKUN_GATEWAY_URL and IKUN_GATEWAY_KEY connect your gateway automatically; provider keys are imported here. .env.example is the reference template and is refreshed on start.'],
  wbToJianying: ['导出到剪映', 'Send to CapCut'], wbToDavinci: ['导出到达芬奇', 'Send to DaVinci'], wbHandoffTitle: ['已导出', 'Exported'],
  wbHandoffJianying: ['剪映草稿「{name}」已生成，共 {clips} 个片段。', 'CapCut draft “{name}” created with {clips} clip(s).'],
  wbHandoffDavinci: ['达芬奇时间线已导出，共 {clips} 个片段。', 'DaVinci timeline exported with {clips} clip(s).'],
  wbHandoffFolder: ['位置', 'Location'], wbOpenExports: ['打开导出文件夹', 'Open exports folder'], wbHandoffWorking: ['正在导出…', 'Exporting…'],
  wbPluginOff: ['这个插件已停用，可以在「设置 → 插件」里开启。', 'This plugin is off. Turn it on in Settings → Plugins.']
});

/** 页面注册表：views 渲染、titles 标题、mounts 挂载、enters/leaves 进出页面、polls 轮询、soft 局部刷新，api 供模块互相调用。 */
const WB = { views: {}, titles: {}, mounts: {}, enters: {}, leaves: {}, polls: {}, soft: {}, api: {} };

const STYLE_PRESETS = ['电影感写实', '皮克斯 3D 动画', '日系动漫', '国风水墨', '赛博朋克霓虹', '黏土定格动画', '水彩绘本', '复古胶片'];
const COLORS = ['yellow', 'blue', 'green', 'pink', 'purple', 'gray'];
const WB_PAGES = new Set(['film', 'plans', 'plan', 'canvas', 'editor', 'monitor', 'apis', 'connect', 'evolution']);
const storeKey = 'ikun.workbench.v1';
const stored = (() => { try { return JSON.parse(localStorage.getItem(storeKey) || '{}'); } catch { return {}; } })();
const wb = {
  data: null, plan: null, planId: '', dirty: new Set(), saveTimer: 0, saving: false, editSeq: 0, saveState: '',
  canvasId: '', canvas: null, canvasTimer: 0, canvasSaving: false, selected: new Set(), selectedEdge: '', drawer: stored.drawer !== false,
  editor: { clips: [], audio: [], texts: [], settings: {}, selected: -1, zoom: 40, ...(stored.editor || {}) }, durations: new Map(), history: { undo: [], redo: [] },
  film: { idea: '', platform: 'douyin', count: 5, seconds: 30, style: '', projectId: '', ...(stored.film || {}) },
  pipe: { textModel: '', imageModel: '', videoModel: '', imageParams: {}, videoParams: {}, useReference: true, compose: {}, ...(stored.pipe || {}) },
  busy: new Set(), pick: null, planQuery: '', planPlatform: '', binQuery: '', binType: '', signature: '', suggestions: null
};
wb.editor.selected = -1;
wb.editor.item = null;
if (!Array.isArray(wb.editor.audio)) wb.editor.audio = [];
if (!Array.isArray(wb.editor.texts)) wb.editor.texts = [];
wb.editor.settings = { size: '9:16', fit: 'crop', fps: 30, quality: 'standard', captions: { enabled: false, size: 'medium', position: 'bottom' }, bgm: { assetId: '', volume: 0.6 }, originalVolume: 1, name: '', projectId: '', ...(wb.editor.settings || {}) };

function persist() {
  try {
    localStorage.setItem(storeKey, JSON.stringify({ editor: { clips: wb.editor.clips, audio: wb.editor.audio, texts: wb.editor.texts, settings: wb.editor.settings, zoom: wb.editor.zoom }, film: wb.film, pipe: wb.pipe, drawer: wb.drawer }));
  } catch { /* storage is optional */ }
}
const uid = () => (globalThis.crypto?.randomUUID?.() || (Date.now().toString(36) + Math.random().toString(36).slice(2))).replace(/[^\w-]/g, '');
const field = (label, control, extra = '') => '<label class="field' + extra + '"><span>' + h(label) + '</span>' + control + '</label>';
const selectHtml = (attrs, values, current) => '<select ' + attrs + '>' + opts(values, current) + '</select>';
const projectOptions = () => [{ value: '', label: t('noProject') }, ...summary.projects.map((p) => ({ value: p.id, label: p.name }))];
const platformOptions = () => Object.keys(wb.data?.platforms || { douyin: 1, xiaohongshu: 1, bilibili: 1, youtube: 1, vlog: 1 }).map((id) => ({ value: id, label: t('platform_' + id) }));
const formatTime = (value) => {
  const s = Math.max(0, Number(value) || 0);
  const m = Math.floor(s / 60);
  return m + ':' + (s - m * 60).toFixed(1).padStart(4, '0');
};
const isTyping = () => {
  const el = document.activeElement;
  return el && (el.matches('input, textarea, select, [contenteditable=true]'));
};
const typeKey = (type) => ({ video: 'wbTypeVideo', image: 'wbTypeImage', audio: 'wbTypeAudio' })[type] || 'wbTypeFile';
function modelsOf(type) { return models.models.filter((m) => m.type === type && m.enabled !== false); }
function chooseModel(type, id) {
  const list = modelsOf(type);
  const preferred = globalThis.ikunApp?.settings?.creative?.models?.[type];
  return list.find((m) => m.id === id) || (preferred && list.find((m) => m.id === preferred)) ||
    list.find((m) => m.id === models.defaults[type] || m.connectionId === models.defaults[type]) || list[0];
}
function modelSelect(attr, type, current) {
  const list = modelsOf(type);
  if (!list.length) return '<p class="hint row-error">' + h('wbNeedModel', { kind: t(type === 'chat' ? 'wbTextModel' : type === 'image' ? 'wbImageModel' : 'wbVideoModel') }) + '</p>' + action('configureModel', 'model-settings', '', { variant: 'micro' });
  const picked = chooseModel(type, current);
  return selectHtml(attr, list.map((m) => ({ value: m.id, label: (m.name || m.model) + (m.configured === false ? ' · ' + t('notConfigured') : '') })), picked?.id);
}
function modelRef(type, id) {
  const m = chooseModel(type, id);
  if (!m) throw new Error(t('wbNeedModel', { kind: t(type === 'chat' ? 'wbTextModel' : type === 'image' ? 'wbImageModel' : 'wbVideoModel') }));
  if (m.configured === false) throw new Error(t('unconfigured'));
  return { connectionId: m.connectionId, model: m.model };
}
function assetThumb(asset, cls = '') {
  const url = asset && assetUrl(asset.url);
  if (!url) return '<div class="wb-thumb wb-thumb--empty ' + cls + '">' + icon('image') + '</div>';
  const type = mediaType(asset);
  if (type === 'image') return '<img class="wb-thumb ' + cls + '" loading="lazy" src="' + esc(url) + '" alt="' + esc(asset.name || '') + '">';
  if (type === 'video') return '<video class="wb-thumb ' + cls + '" muted preload="metadata" playsinline src="' + esc(url) + '#t=0.1"></video>';
  if (type === 'audio') return '<div class="wb-thumb wb-thumb--audio ' + cls + '">' + icon('music') + '</div>';
  return '<div class="wb-thumb wb-thumb--empty ' + cls + '">' + icon('file') + '</div>';
}
function busyButton(label, name, id, opt = {}) {
  const key = name + ':' + (id || '');
  const busy = wb.busy.has(key);
  return '<button type="button" class="button ' + (opt.variant ?? 'micro') + (busy ? ' is-busy' : '') + '" data-action="' + name + '"' + (id ? ' data-id="' + esc(id) + '"' : '') + (busy || opt.disabled ? ' disabled' : '') + '>' +
    (busy ? '<span class="wb-spinner" aria-hidden="true"></span>' : opt.iconName ? icon(opt.iconName) : '') + h(busy && opt.busyLabel ? opt.busyLabel : label) + '</button>';
}
async function withBusy(key, fn) {
  if (wb.busy.has(key)) return;
  wb.busy.add(key);
  rerenderSoft();
  try { return await fn(); } finally { wb.busy.delete(key); rerenderSoft(); }
}
function rerenderSoft() {
  if (WB.soft[page]) return WB.soft[page]();
  if (WB_PAGES.has(page) && page !== 'canvas') renderPage();
}

async function loadData() {
  wb.data = await api('/workbench');
  return wb.data;
}

// ---------- 资产导入（大文件流式） ----------
const uploadBox = document.createElement('div');
uploadBox.className = 'wb-upload';
uploadBox.hidden = true;
uploadBox.setAttribute('role', 'status');
document.body.append(uploadBox);
function importFile(file, projectId = '', onDone) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const query = new URLSearchParams({ name: file.name });
    if (projectId) query.set('projectId', projectId);
    xhr.open('POST', '/api/workbench/import?' + query.toString());
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    uploadBox.hidden = false;
    uploadBox.innerHTML = '<span>' + h('wbImporting', { name: file.name, percent: 0 }) + '</span><progress max="100" value="0"></progress>';
    xhr.upload.addEventListener('progress', (event) => {
      if (!event.lengthComputable) return;
      const percent = Math.round(event.loaded / event.total * 100);
      uploadBox.firstElementChild.textContent = t('wbImporting', { name: file.name, percent });
      uploadBox.lastElementChild.value = percent;
    });
    xhr.addEventListener('load', () => {
      uploadBox.hidden = true;
      let data = null;
      try { data = JSON.parse(xhr.responseText); } catch { /* handled below */ }
      if (xhr.status >= 200 && xhr.status < 300 && data?.id) {
        summary.assets = [data, ...summary.assets.filter((a) => a.id !== data.id)];
        onDone?.(data);
        resolve(data);
      } else reject(new Error(data?.error || ('HTTP ' + xhr.status)));
    });
    xhr.addEventListener('error', () => { uploadBox.hidden = true; reject(new Error(t('offline'))); });
    xhr.send(file);
  });
}
const importable = (file) => /^(video|audio)\//.test(file.type) || /\.(mp4|mov|m4v|webm|mp3|wav|m4a|aac|ogg|flac)$/i.test(file.name) || (file.type.startsWith('image/') && file.size > 10 * 1024 * 1024 && /\.(png|jpe?g|webp)$/i.test(file.name));
async function importMany(files, projectId = '') {
  const done = [];
  for (const file of files) {
    try {
      if (importable(file) || /^image\/(png|jpeg|webp)$/.test(file.type)) done.push(await importFile(file, projectId));
      else showToast(t('incompatible') + ' ' + file.name, true);
    } catch (error) { showToast(file.name + '：' + error.message, true); }
  }
  if (done.length) showToast(t('uploaded', { count: done.length }));
  void refresh();
  return done;
}
function pickFiles(accept, handler) {
  const input = document.createElement('input');
  input.type = 'file';
  input.multiple = true;
  input.accept = accept;
  input.addEventListener('change', () => handler(Array.from(input.files || [])));
  input.click();
}

// ---------- 通用素材选择 ----------
function assetPicker(types, onPick, title = 'wbPickAsset') {
  const list = summary.assets.filter((asset) => types.includes(mediaType(asset)));
  wb.pick = onPick;
  showDialog(title, list.length ? '<div class="wb-pick-grid">' + list.map((asset) => '<button type="button" class="wb-pick" data-action="wb-pick" data-id="' + esc(asset.id) + '">' +
    assetThumb(asset) + '<span>' + esc(asset.name || '') + '</span></button>').join('') + '</div>' : '<p class="empty-state">' + h('assetEmpty') + '</p>');
  byId('dialog').classList.add('wide');
}
function planPicker(onPick) {
  const plans = records(wb.data?.plans);
  wb.pick = onPick;
  showDialog('wbPickPlan', plans.length ? '<div class="dialog-list">' + plans.map((p) => '<button type="button" data-action="wb-pick" data-id="' + esc(p.id) + '"><span>' + esc(p.title || t('wbUntitledPlan')) + '</span><span class="muted">' + h('platform_' + p.platform) + ' · ' + p.shots + ' ' + h('wbShots') + '</span></button>').join('') + '</div>' : '<p class="empty-state">' + h('wbNoPlans') + '</p>');
}

// ---------- 素材菜单 ----------
function assetMenu(id) {
  const asset = findAsset(id);
  if (!asset) return;
  const type = mediaType(asset);
  const buttons = [
    type === 'video' || type === 'image' ? action('wbToEditor', 'wb-asset-editor', id) : '',
    type === 'video' || type === 'image' ? action('wbToShot', 'wb-asset-shot', id) : '',
    action('wbToCanvasAsset', 'wb-asset-canvas', id),
    type === 'video' ? action('wbGrabFrame', 'wb-asset-frame', id) : '',
    type === 'video' ? action('wbExtractAudio', 'wb-asset-audio', id) : '',
    action('wbDeleteAsset', 'wb-asset-delete', id, { variant: 'micro danger' })
  ].join('');
  showDialog('wbAssetMenu', '<div class="wb-asset-head">' + assetThumb(asset) + '<p class="hint">' + esc([t(typeKey(type)), asset.size ? (asset.size / 1048576).toFixed(1) + ' MB' : '', dateTime(asset.createdAt, true)].filter(Boolean).join(' · ')) + '</p></div>' +
    field('wbAssetName', '<input name="name" maxlength="200" value="' + esc(asset.name || '') + '">') +
    field('project', '<select name="project">' + opts(projectOptions(), asset.projectId || '') + '</select>') + '<div class="button-row">' + buttons + '</div>', async (data) => {
    await api('/studio/assets/' + asId(id), { method: 'PATCH', body: { name: data.get('name').trim(), projectId: data.get('project') } });
    await refresh();
    if (page === 'assets') renderPage();
    showToast(t('saved'));
  });
}


Object.assign(actions, {
    'go-page': (target) => { closeDialog(); selectPage(target); },
    'wb-pick': (id) => { const fn = wb.pick; wb.pick = null; closeDialog(); fn?.(id); },
    'wb-asset-menu': assetMenu,
    'wb-asset-frame': async (id) => {
      const asset = findAsset(id);
      showDialog('wbGrabFrame', '<video class="wb-frame-preview" id="wbFramePreview" controls preload="metadata" playsinline src="' + esc(assetUrl(asset.url)) + '"></video>' +
        field('wbClipIn', '<input name="time" id="wbFrameTime" type="number" min="0" step="0.1" value="0">'), async (data) => {
        const saved = await api('/workbench/frame', { method: 'POST', body: { assetId: id, time: Number(data.get('time')) || 0 } });
        await refresh();
        showToast(t('wbFrameSaved', { name: saved.name || asset?.name }));
        if (page === 'assets') renderPage();
      }, { confirm: 'wbGrabFrame' });
      byId('wbFramePreview')?.addEventListener('timeupdate', (e) => { byId('wbFrameTime').value = e.target.currentTime.toFixed(1); });
    },
    'wb-asset-audio': async (id) => {
      closeDialog();
      const saved = await api('/workbench/audio', { method: 'POST', body: { assetId: id } });
      await refresh();
      showToast(t('wbFrameSaved', { name: saved.name }));
      if (page === 'assets') renderPage();
    },
    'wb-asset-delete': (id) => {
      const asset = findAsset(id);
      showDialog('wbDeleteAsset', '<p>' + h('wbDeleteAssetConfirm', { name: asset?.name || id }) + '</p>', async () => {
        await api('/studio/assets/' + asId(id), { method: 'DELETE' });
        summary.assets = summary.assets.filter((a) => a.id !== id);
        draftAssets = draftAssets.filter((a) => a !== id);
        await refresh();
        renderPage();
        showToast(t('wbAssetDeleted'));
      }, { confirm: 'wbDeleteAsset' });
    },
    'wb-asset-shot': async (id) => {
      const kind = mediaType(findAsset(id)) === 'video' ? 'videoAssetId' : 'imageAssetId';
      if (!wb.data) await loadData();
      planPicker(async (planId) => {
        if (wb.plan?.id === planId) await WB.api.flushPlan?.();
        const p = await api('/workbench/plans/' + asId(planId));
        if (!p.shots.length) return showToast(t('wbNoShots'), true);
        wb.pick = async (shotId) => {
          const saved = await api('/workbench/plans/' + asId(planId), { method: 'PATCH', body: { shots: p.shots.map((s) => ({ id: s.id, ...(s.id === shotId ? { [kind]: id } : {}) })) } });
          if (wb.plan?.id === planId) wb.plan = saved;
          await loadData();
          showToast(t('wbShotSet', { title: p.title || t('wbUntitledPlan'), n: p.shots.findIndex((s) => s.id === shotId) + 1 }));
          if (['plan', 'plans', 'film'].includes(page)) renderPage();
        };
        showDialog('wbPickShot', '<div class="dialog-list">' + p.shots.map((s, i) => '<button type="button" data-action="wb-pick" data-id="' + esc(s.id) + '"><span>' + (i + 1) + '. ' + esc(s.visual.slice(0, 60) || t('wbShotNo', { n: i + 1 })) + '</span><span class="muted">' +
          h(s[kind] ? 'wbDone' : 'wbNotStarted') + '</span></button>').join('') + '</div>');
      });
    },
    'wb-asset-canvas': async (id) => {
      if (!wb.data) await loadData();
      const canvases = records(wb.data?.canvases);
      wb.pick = async (canvasId) => {
        const target = canvasId === 'new'
          ? await api('/workbench/canvases', { method: 'POST', body: { title: findAsset(id)?.name || t('wbCanvas'), projectId: findAsset(id)?.projectId || '' } })
          : await api('/workbench/canvases/' + asId(canvasId));
        if (wb.canvasId === target.id) await WB.api.flushCanvas?.();
        const fresh = canvasId === 'new' ? target : await api('/workbench/canvases/' + asId(target.id));
        const right = fresh.nodes.reduce((max, n) => Math.max(max, n.x + n.w), -340) + 60;
        const top = fresh.nodes.length ? Math.min(...fresh.nodes.map((n) => n.y)) : 0;
        const node = { id: uid(), type: 'load', title: (findAsset(id)?.name || '').slice(0, 40), x: right, y: top, w: 260, h: 280, params: { assetId: id } };
        await api('/workbench/canvases/' + asId(fresh.id), { method: 'PUT', body: { nodes: [...fresh.nodes, node] } });
        if (wb.canvasId === fresh.id) wb.canvas = null;
        await WB.api.openCanvas(fresh.id, { fit: true });
      };
      showDialog('wbPickCanvas', '<div class="dialog-list"><button type="button" data-action="wb-pick" data-id="new"><span>' + icon('plus') + h('wbNewCanvasOption') + '</span></button>' +
        canvases.map((c) => '<button type="button" data-action="wb-pick" data-id="' + esc(c.id) + '"><span>' + esc(c.title) + '</span><span class="muted">' + h('wbNodes', { count: c.nodes }) + '</span></button>').join('') + '</div>');
    },
    'wb-message-plan': async (messageId) => {
      const message = messages.find((m) => m.id === messageId);
      if (!message?.text) return;
      const text = message.text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
      const title = (conversation?.title || text.split('\n').find((line) => line.trim()) || '').replace(/^[#\s*]+/, '').slice(0, 40);
      const plan = await api('/workbench/plans', { method: 'POST', body: { title, topic: text.slice(0, 2000), script: text.length > 300 ? text : '', projectId: conversation?.projectId || '', stage: text.length > 300 ? 'script' : 'idea' } });
      await loadData();
      showToast(t('wbPlanCreated', { title: plan.title }));
      await WB.api.openPlan(plan.id);
    },
    'wb-handoff': async (ref) => {
      const [tool, source] = ref.split('|');
      const body = source === 'editor' ? WB.api.editorTimeline?.() : { plan_id: source };
      if (!body) return;
      showToast(t('wbHandoffWorking'));
      try {
        const out = await api('/plugins/tools/' + tool, { method: 'POST', body });
        const isDraft = tool === 'jianying_export';
        const where = out.folder || '';
        showDialog('wbHandoffTitle', '<p>' + h(isDraft ? 'wbHandoffJianying' : 'wbHandoffDavinci', { name: out.draft || '', clips: out.clips }) + '</p>' +
          '<p class="hint">' + esc(out.hint || '') + '</p>' + field('wbHandoffFolder', '<div class="st-code"><pre>' + esc([where, out.fcpxml, out.srt].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join('\n')) + '</pre>' +
          '<button type="button" class="button micro" data-action="wb-copy-command" data-id="' + esc(where) + '">' + h('copy') + '</button></div>') +
          '<div class="button-row">' + action('wbOpenExports', 'st-open-folder', 'pluginExports', { iconName: 'folder' }) + '</div>');
      } catch (error) { showToast(/未启用/.test(error.message) ? t('wbPluginOff') : error.message, true); }
    },
    'wb-copy-command': async (cmd) => { await navigator.clipboard.writeText(cmd); showToast(t('copied')); },
    'wb-shortcuts': () => showDialog('wbShortcuts', '<p>' + h('wbShortcutList') + '</p>')
});

document.addEventListener('keydown', (event) => {
  if (byId('dialog').open || event.isComposing) return;
  if ((event.ctrlKey || event.metaKey) && event.key === '/') { event.preventDefault(); actions['wb-shortcuts'](); return; }
  if (event.altKey && !event.ctrlKey && /^[1-7]$/.test(event.key)) {
    event.preventDefault();
    selectPage(['chat', 'film', 'plans', 'canvas', 'editor', 'monitor', 'connect'][Number(event.key) - 1]);
  }
});

// ---------- 与 studio.js 的挂钩 ----------
const pageGroup = (current) => current === 'plan' ? 'plans' : current;
setInterval(() => {
  if (document.hidden) return;
  const fn = WB.polls[page];
  if (fn) void Promise.resolve().then(fn).catch(() => { /* 离线状态由主刷新显示 */ });
}, 2500);
window.addEventListener('beforeunload', () => { for (const fn of Object.values(WB.leaves)) fn('unload'); persist(); });

globalThis.ikunWorkbench = {
  get views() { return WB.views; },
  title: (current) => WB.titles[current]?.() || null,
  mounted(current, content) {
    content.classList.remove('bleed');
    content.firstElementChild?.classList.toggle('wide', ['plans', 'plan', 'editor', 'monitor', 'apis', 'connect'].includes(current));
    WB.mounts[current]?.(content);
  },
  async enter(current) {
    try { await WB.enters[current]?.(); } catch (error) { showToast(error.message, true); }
  },
  leave(previous) { WB.leaves[previous]?.(previous); },
  renderList: () => WB.api.renderList?.() || '',
  importFile, importable, assetMenu, pages: WB_PAGES, group: pageGroup
};

// ---------- 服务商图标：从官网读取 favicon（后端缓存），加载失败时保留文字徽标 ----------
const SERVICE_DOMAINS = {
  openai: 'openai.com', anthropic: 'anthropic.com', gemini: 'gemini.google.com', omni: 'gemini.google.com', google: 'google.com', deepseek: 'deepseek.com',
  'deepseek-ark': 'volcengine.com', 'deepseek-dashscope': 'aliyun.com', 'qwen-text': 'aliyun.com', qwen: 'aliyun.com', 'wan-t2v': 'aliyun.com', 'wan-i2v': 'aliyun.com', bailian: 'aliyun.com',
  doubao: 'volcengine.com', seedream: 'volcengine.com', seedance: 'volcengine.com', volcengine: 'volcengine.com', moonshot: 'kimi.com', kimi: 'kimi.com',
  zhipu: 'bigmodel.cn', minimax: 'minimaxi.com', qianfan: 'cloud.baidu.com', baidu: 'baidu.com', hunyuan: 'cloud.tencent.com', tencent: 'tencent.com',
  spark: 'xfyun.cn', stepfun: 'stepfun.com', baichuan: 'baichuan-ai.com', modelscope: 'modelscope.cn', mimo: 'mi.com', 'siliconflow-text': 'siliconflow.cn', siliconflow: 'siliconflow.cn',
  ollama: 'ollama.com', 'kling-v4': 'klingai.com', 'kling-cn': 'klingai.com', kling: 'klingai.com', amap: 'amap.com', fal: 'fal.ai', exa: 'exa.ai', tavily: 'tavily.com',
  perplexity: 'perplexity.ai', firecrawl: 'firecrawl.dev', microsoft: 'microsoft.com', context7: 'context7.com', runway: 'runwayml.com', elevenlabs: 'elevenlabs.io',
  figma: 'figma.com', notion: 'notion.so', canva: 'canva.com', lark: 'feishu.cn', comfyui: 'comfy.org',
  nodejs: 'nodejs.org', ffmpeg: 'ffmpeg.org', webview2: 'microsoft.com', winget: 'microsoft.com', dotnet: 'microsoft.com', git: 'git-scm.com',
  douyin: 'douyin.com', xiaohongshu: 'xiaohongshu.com', bilibili: 'bilibili.com', youtube: 'youtube.com',
  jianying: 'capcut.cn', davinci: 'blackmagicdesign.com', python: 'python.org', blender: 'blender.org', uv: 'astral.sh'
};
/** 服务图标：文字徽标打底，官网图标加载成功后覆盖在上面。 */
const failedIcons = new Set();
function serviceIcon(key, mark, extraClass = '') {
  const found = SERVICE_DOMAINS[key] || SERVICE_DOMAINS[String(key || '').split('-')[0]];
  const domain = found && !failedIcons.has(found) ? found : '';
  return '<span class="catalog-icon catalog-icon--service svc-icon ' + extraClass + '" aria-hidden="true"><b>' + esc(mark) + '</b>' +
    (domain ? '<img class="svc-img" src="/api/icons/' + domain + '" alt="" loading="lazy" decoding="async">' : '') + '</span>';
}
document.addEventListener('load', (event) => {
  const img = event.target;
  if (img instanceof HTMLImageElement && img.classList.contains('svc-img') && img.naturalWidth > 1) img.parentElement?.classList.add('has-img');
}, true);
document.addEventListener('error', (event) => {
  const img = event.target;
  if (!(img instanceof HTMLImageElement) || !img.classList.contains('svc-img')) return;
  failedIcons.add(img.getAttribute('src').split('/').pop());
  img.remove();
}, true);
