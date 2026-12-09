'use strict';
// 设置页扩展：常规、创作默认值、网络、剪辑与导出、通知、存储与数据、关于；以及这些设置在界面上的生效。
(() => {
  Object.assign(IKUN_I18N, {
    creative: ['创作默认值', 'Creative defaults'], network: ['网络与代理', 'Network & proxy'], editing: ['剪辑与导出', 'Editing & export'],
    notifications: ['通知', 'Notifications'], storage: ['存储与数据', 'Storage & data'],
    stFontScale: ['界面大小', 'Interface size'], stScaleBrowser: ['在浏览器中打开时请用 Ctrl + / Ctrl - 缩放；桌面版会直接生效。', 'In a browser use Ctrl + / Ctrl -; the desktop app applies this directly.'], stScale_0_9: ['紧凑 90%', 'Compact 90%'], stScale_1: ['标准 100%', 'Standard 100%'], stScale_1_1: ['较大 110%', 'Larger 110%'], stScale_1_2: ['特大 120%', 'Largest 120%'],
    stStartPage: ['启动后打开', 'Open on start'], stSendKey: ['发送消息', 'Send message'], stSendEnter: ['Enter 发送，Shift+Enter 换行', 'Enter sends, Shift+Enter for a new line'],
    stSendCtrl: ['Ctrl+Enter 发送，Enter 换行', 'Ctrl+Enter sends, Enter for a new line'], stReduceMotion: ['减少动画效果', 'Reduce motion'],
    stUi: ['界面与操作', 'Interface'],
    usage: ['用量统计', 'Usage'], shortcuts: ['快捷键', 'Shortcuts'], stSearch: ['搜索设置', 'Search settings'],
    assistant: ['AI 助手', 'AI assistant'],
    plugins: ['插件', 'Plugins'], stPluginsBuiltin: ['内置插件', 'Built-in plugins'],
    stPluginsBuiltinHint: ['AI 助手和开放 API 都能调用已开启的插件；剪辑台和策划里也有「导出到剪映 / 达芬奇」按钮。', 'The AI assistant and the Open API can use enabled plugins; the editor and plans also have “Send to CapCut / DaVinci” buttons.'],
    stFound: ['已找到', 'Found'], stNotFound: ['没有找到', 'Not found'],
    stJianyingDrafts: ['剪映草稿文件夹', 'CapCut drafts folder'], stJianyingDraftsHint: ['留空自动查找。在剪映「全局设置 → 草稿位置」可以看到；找不到时草稿会先放进工作台的导出文件夹。', 'Leave empty to detect. See JianyingPro Settings → Draft location; if not found, drafts go to the workbench exports folder.'],
    stBlenderPath: ['blender.exe 路径', 'Path to blender.exe'], stBlenderPathHint: ['留空自动查找 Program Files 和 Steam 里的 Blender。', 'Leave empty to look in Program Files and Steam.'],
    stPythonPath: ['Python（达芬奇脚本用）', 'Python (for DaVinci scripts)'], stPythonPathHint: ['调色渲染需要 DaVinci Resolve Studio（付费版）和 Python 3.6–3.11，并在达芬奇「偏好设置 → 系统 → 常规」把外部脚本设为「本地」。免费版请用「导出达芬奇时间线」。留空使用 py 启动器。', 'Grading needs DaVinci Resolve Studio and Python 3.6–3.11, with Preferences → System → General → External scripting set to Local. On the free version use “Export DaVinci timeline”. Leave empty to use the py launcher.'],
    stResolveFound: ['已安装 DaVinci Resolve', 'DaVinci Resolve installed'], stResolveMissing: ['没有找到 DaVinci Resolve', 'DaVinci Resolve not found'],
    stSavePaths: ['保存路径', 'Save paths'], stPluginsCustom: ['我的插件', 'My plugins'],
    stPluginsCustomHint: ['把插件放进插件文件夹：每个插件一个子文件夹，里面放 plugin.json 声明工具和要运行的命令。工作台通过标准输入传 JSON 参数，读取最后一行 JSON 结果；写进输出文件夹的图片、视频、音频会自动进素材库。新插件默认不开启。', 'Put each plugin in its own subfolder of the plugins folder with a plugin.json listing its tools and commands. The workbench passes JSON on stdin and reads the last JSON line of output; images, videos and audio written to the output folder go into the library. New plugins start disabled.'],
    stNoCustomPlugins: ['还没有自定义插件。', 'No custom plugins yet.'], stOpenPlugins: ['打开插件文件夹', 'Open plugins folder'], stCreateExample: ['创建示例插件', 'Create example plugin'],
    stPluginsMcp: ['通过 MCP 接入', 'Via MCP'], stPluginsMcpHint: ['想让 AI 在 Blender 里实时建模、在达芬奇里精细调色，可以在「MCP 服务」里添加社区的 Blender MCP 和 DaVinci Resolve MCP，AI 助手会自动用上。', 'For live modeling in Blender or detailed grading in Resolve, add the community Blender MCP and DaVinci Resolve MCP under MCP services; the AI assistant picks them up automatically.'],
    stOpenMcp: ['去添加 MCP', 'Add MCP'], stPluginTools: ['工具', 'Tools'],
    stAssistantTools: ['对话即创作', 'Create from chat'],
    stAssistantToolsHint: ['在「AI 创作」里直接说“画一张…”“做个 30 秒短片”，模型会自己调用生图、生视频、策划和剪辑工具，结果直接显示在对话里。需要模型支持工具调用。', 'Just say “draw…” or “make a 30-second film” in AI chat: the model calls the image, video, planning and editing tools itself and the results appear in the chat. Needs a model with tool calling.'],
    stApproval: ['执行前确认', 'Ask before running'],
    stApprovalHint: ['会产生费用的生图、生视频、批量分镜和外部工具，默认先问你；查看类、建策划、本机剪辑直接执行。', 'Billed image/video jobs, batch shots and outside tools ask first by default; browsing, planning and local editing run directly.'],
    stApprovalPaid: ['只确认会计费的操作（推荐）', 'Only billed actions (recommended)'], stApprovalAlways: ['每次调用工具都确认', 'Every tool call'], stApprovalNever: ['全部自动执行', 'Never ask'],
    stMaxSteps: ['单条消息最多调用', 'Tool calls per message'], stMaxStepsHint: ['防止模型反复调用工具。到上限后会停下，你可以继续发消息让它接着做。', 'Stops runaway tool use. When reached, send another message to continue.'],
    stSteps: ['{n} 次', '{n} calls'],
    stContextMemory: ['上下文与记忆', 'Context & memory'],
    stContextTokens: ['上下文预算', 'Context budget'], stContextTokensHint: ['每次发给模型的对话内容上限。按你所用模型的上下文长度选，越大越费 token。', 'The most conversation sent to the model per message. Match your model\'s context window; bigger costs more tokens.'],
    stAutoCompact: ['自动压缩长对话', 'Auto-compact long chats'], stAutoCompactHint: ['快超出预算时，把较早的消息压缩成摘要，再继续对话。', 'Near the budget, older messages are summarized so the chat can continue.'],
    stMemory: ['长期记忆', 'Long-term memory'], stMemoryHint: ['把下面的记忆带进每次对话，模型会记得你的风格、角色设定和偏好。', 'Bring the memories below into every chat so the model remembers your style, characters and preferences.'],
    stAutoMemory: ['允许 AI 自己记住', 'Let the AI remember'], stAutoMemoryHint: ['对话中你说到长期有效的偏好时，AI 会调用「记住」，记录出现在对话和下面的列表里，可以随时删除。', 'When you mention a lasting preference, the AI calls “remember”; it shows in the chat and the list below, and you can delete it anytime.'],
    stMemories: ['记忆列表', 'Memories'], stMemoriesEmpty: ['还没有记忆。可以手动添加，比如“我的账号做美食探店，画面偏暖色胶片感”。', 'No memories yet. Add one, e.g. “My channel reviews restaurants; I like warm film-look visuals.”'],
    stAddMemory: ['添加记忆', 'Add memory'], stEditMemory: ['编辑记忆', 'Edit memory'], stMemoryText: ['内容', 'Text'], stMemoryScope: ['适用范围', 'Applies to'],
    stAllProjects: ['所有对话', 'All chats'], stBySource_assistant: ['AI 记下', 'Saved by AI'], stBySource_user: ['手动添加', 'Added by you'],
    stDeleteMemory: ['删除', 'Delete'], stEdit: ['编辑', 'Edit'],
    openApi: ['开放 API', 'Open API'], stOpenApiService: ['服务开关', 'Service'],
    stOpenApiEnable: ['允许其他 AI 工具调用', 'Let other AI tools call IKUN Studio'],
    stOpenApiEnableHint: ['开启后，Claude、Cursor 等支持 MCP 的工具可以用令牌调用本机工作台：对话、生图、生视频、做短片、剪辑。只监听本机，不对局域网开放。', 'Claude, Cursor and other MCP clients can then use this computer\'s workbench with the token: chat, images, videos, short films and editing. Local only, never exposed to the network.'],
    stOpenApiBilling: ['外部调用生成的图片和视频，会按你在模型服务里配置的服务商计费，结果都进素材库，对话记录在「开放 API 调用」里。', 'Images and videos generated by outside tools are billed by your configured providers; results land in the library and are logged in the “开放 API 调用” chat.'],
    stToken: ['访问令牌', 'Access token'], stTokenHint: ['像密码一样保管。重新生成后，旧令牌立即失效，已接入的工具需要更新。', 'Treat it like a password. Regenerating revokes the old token immediately; update connected tools.'],
    stCopy: ['复制', 'Copy'], stShow: ['显示', 'Show'], stHide: ['隐藏', 'Hide'], stRegenerate: ['重新生成', 'Regenerate'],
    stRegenerateConfirm: ['重新生成后，所有已接入的工具都要换成新令牌，确定吗？', 'Every connected tool will need the new token. Continue?'],
    stConnectClients: ['接入其他 AI 工具', 'Connect AI tools'], stConnectHint: ['复制对应工具的配置。工作台需要保持运行。', 'Copy the config for your tool. Keep the workbench running.'],
    stClientClaudeCode: ['Claude Code', 'Claude Code'], stClientClaudeCodeHint: ['在终端运行这条命令。', 'Run this in a terminal.'],
    stClientCursor: ['Cursor / Windsurf 等', 'Cursor, Windsurf and others'], stClientCursorHint: ['支持远程 MCP 地址的工具，粘贴到 MCP 配置文件。', 'For tools that accept a remote MCP URL: paste into the MCP config.'],
    stClientDesktop: ['Claude Desktop 等', 'Claude Desktop and others'], stClientDesktopHint: ['只支持命令行 MCP 的工具：加到 claude_desktop_config.json。令牌由工作台自动读取。', 'For tools that only launch command-line MCP servers: add to claude_desktop_config.json. The token is read automatically.'],
    stClientRest: ['REST / 函数调用', 'REST / function calling'], stClientRestHint: ['Dify、n8n、Coze 等可以直接用 HTTP 调用；GET /api/open/tools 返回 OpenAI 函数格式的工具清单。', 'Dify, n8n, Coze and others can call over HTTP; GET /api/open/tools returns the tools in OpenAI function format.'],
    stOpenTools: ['开放的工具', 'Exposed tools'], stReadOnly: ['只读', 'Read-only'], stOpenApiOff: ['开启后显示令牌和接入配置。', 'Turn it on to see the token and client configs.'],
    stGroupPrefs: ['偏好', 'Preferences'], stGroupCreate: ['创作', 'Creation'], stGroupModels: ['模型与工具', 'Models & tools'], stGroupSystem: ['系统', 'System'],
    stAppearance: ['外观', 'Appearance'], stThemeHint: ['跟随系统时随 Windows 深浅色自动切换。', 'System follows the Windows light/dark setting.'],
    stAccent: ['主题色', 'Accent color'], stAccentHint: ['按钮、链接、选中状态使用的颜色。', 'Used for buttons, links and selection.'],
    accent_ink: ['墨黑', 'Ink'], accent_court: ['球场橙', 'Court orange'], accent_blue: ['海蓝', 'Blue'], accent_violet: ['葡萄紫', 'Violet'], accent_teal: ['青碧', 'Teal'], accent_green: ['松绿', 'Green'], accent_orange: ['琥珀', 'Amber'], accent_rose: ['玫红', 'Rose'],
    stScaleHint: ['整体缩放界面，等同于浏览器缩放。', 'Zooms the whole interface, like browser zoom.'], stReduceMotionHint: ['关闭过渡和加载动画。', 'Turns off transitions and loading animations.'],
    stBehavior: ['语言与操作', 'Language & input'], stStartPageHint: ['打开工作台时先显示的页面。', 'The page shown when the workbench opens.'],
    stNoModel: ['还没有接入模型？', 'No models yet?'], stNoModelHint: ['在「模型接入」里粘贴 API Key 即可使用。', 'Paste an API key on the Models page.'],
    stProxyModeHint: ['设置后端访问模型服务商、YouTube 等外网时的线路。', 'How the backend reaches providers, YouTube and other external services.'],
    stProxyOffShort: ['直连', 'Direct'], stProxySystemShort: ['系统代理', 'System'], stMissing: ['未找到', 'Not found'],
    stNotifySystemHint: ['桌面版显示为托盘气泡，点击回到工作台。', 'Tray balloon in the desktop app; click to return.'], stNotifyBackgroundHint: ['窗口在前台时改为应用内提示。', 'Shows an in-app message when the window is in front.'],
    stDiskLeft: ['磁盘剩余', 'Disk free'], stDiskOf: ['共 {total}', 'of {total}'], stUsageDetail: ['各类文件', 'By type'], stCleanCacheShort: ['节点运行缓存', 'Node run cache'],
    stImportHint: ['选择导出的 .json 备份文件，导入前可选择要恢复的内容。', 'Choose an exported .json backup; you can pick what to restore.'],
    stDaily: ['近 30 天任务数', 'Tasks, last 30 days'], stDailyHint: ['包括对话、Agent、图片和视频生成任务。', 'Chat, Agent, image and video jobs.'], stTaskCount: ['{count} 个任务', '{count} tasks'], stToday: ['今天', 'Today'],
    stTotalTasks: ['任务总数', 'Total tasks'], stSucceeded: ['成功', 'Succeeded'], stFailed: ['失败', 'Failed'], stSuccessRate: ['成功率', 'Success rate'],
    stByKind: ['按类型', 'By type'], stByModel: ['常用模型', 'Most used models'], stNoTasks: ['还没有任务记录。', 'No tasks yet.'],
    stScGeneral: ['全局', 'Global'], stScComposer: ['AI 创作输入框', 'Composer'], stScCanvas: ['节点画布', 'Node canvas'], stScEditor: ['剪辑台时间线', 'Editor timeline'],
    scNewChat: ['新建对话', 'New chat'], scSearch: ['命令面板：跳转页面、执行操作、搜索对话 / 策划 / 素材', 'Command palette: jump to pages, run actions, find chats / plans / assets'], scShortcuts: ['查看快捷键', 'Show shortcuts'], scSettings: ['打开设置', 'Open settings'], scSettingsSearch: ['在设置页搜索设置', 'Search settings (on the settings page)'], scPages: ['切换到第 1–7 个页面', 'Switch to pages 1–7'], scClose: ['关闭对话框 / 面板', 'Close dialog or panel'],
    scSend: ['发送', 'Send'], scNewline: ['换行', 'New line'], scPaste: ['粘贴图片或文件', 'Paste images or files'],
    scPalette: ['添加节点', 'Add node'], scRun: ['运行画布', 'Run canvas'], scRunSel: ['运行所选节点', 'Run selected nodes'], scDelete: ['删除所选', 'Delete selection'], scDuplicate: ['复制所选', 'Duplicate selection'],
    scZoomReset: ['重置缩放', 'Reset zoom'], scZoom: ['缩放画布', 'Zoom'], scDeselect: ['取消选择', 'Deselect'], scClipDelete: ['删除选中的片段', 'Remove the selected clip'], scClipSelect: ['选中片段', 'Select clip'],
    kbdDouble: ['双击空白处', 'Double-click empty space'], kbdWheel: ['滚轮', 'Mouse wheel'],
    stCloseToTrayHint: ['点关闭按钮时缩到托盘，生成任务在后台继续。', 'Closing hides to the tray; jobs keep running.'], stLaunchHint: ['登录 Windows 后自动启动工作台。', 'Start the workbench when you sign in to Windows.'],
    stHostOld: ['桌面程序需要更新', 'Desktop app needs a rebuild'], stHostOldHint: ['退出后运行 build\\build-desktop.ps1，才能使用登录同步、托盘通知和界面缩放。', 'Exit, then run build\\build-desktop.ps1 to enable sign-in sync, tray notifications and zoom.'],
    stFeaturesHint: ['关闭的功能会从侧栏和创作模式中隐藏，已有记录不受影响。', 'Disabled features are hidden from the sidebar and modes; existing records are kept.'],
    stFeatAgent: ['可调用工具的智能体对话。', 'Agents that can call tools.'], stFeatImage: ['AI 创作里的生图模式。', 'Image mode in AI chat.'], stFeatVideo: ['AI 创作里的生视频模式。', 'Video mode in AI chat.'],
    stFeatSkills: ['给 Agent 加载的专项能力。', 'Skills loaded into Agents.'], stFeatMcp: ['接入外部工具服务。', 'External tool servers.'],
    stAboutInfo: ['信息', 'Info'],
    environment: ['环境依赖', 'Environment'], envSummary: ['运行环境', 'Runtime'], envReady: ['必需环境已就绪', 'Required tools are ready'], envNotReady: ['缺少必需环境', 'Required tools missing'],
    envCount: ['{ok} / {total} 项可用', '{ok} of {total} available'], envInstallAll: ['一键安装缺少的必需环境', 'Install missing required tools'], envRecheck: ['重新检测', 'Check again'],
    envNoWinget: ['没有找到 winget，无法一键安装。请从 Microsoft Store 安装或更新「应用安装程序」，或点「下载」按钮手动安装。', 'winget was not found, so one-click install is unavailable. Install or update “App Installer” from the Microsoft Store, or use the download links.'],
    envCore: ['必需', 'Required'], envCoreHint: ['缺少时对应功能无法使用。', 'Features stop working without these.'], envTools: ['构建与安装工具', 'Build & install tools'], envToolsHint: ['重新生成桌面程序、一键安装时需要。', 'Needed to rebuild the desktop app and for one-click installs.'],
    envOptional: ['可选', 'Optional'], envOptionalHint: ['用到相关功能时再装。', 'Install when you need the feature.'],
    envOk: ['已就绪', 'Ready'], envPartial: ['部分可用', 'Partial'], envNa: ['不适用', 'N/A'], envMissing: ['未安装', 'Not installed'], envMissingRequired: ['缺少', 'Missing'], envInstalling: ['安装中', 'Installing'],
    envInstall: ['一键安装', 'Install'], envDownload: ['下载', 'Download'], envSite: ['官网', 'Website'], envComfy: ['设置地址', 'Set address'],
    envLog: ['安装日志', 'Install log'], envLogDone: ['安装完成 · 日志', 'Installed · log'], envLogFailed: ['安装失败 · 查看日志', 'Install failed · log'],
    envDetail_packaged: ['打包版内置运行时', 'Bundled runtime'], envDetail_source: ['源码运行', 'Running from source'], envDetail_noFfprobe: ['缺少 ffprobe，时长检测不可用', 'ffprobe missing; duration probing unavailable'],
    env_node: ['Node.js 运行时', 'Node.js runtime'], envDesc_node: ['运行工作台后端。打包版已内置，源码运行（start.cmd）和重新构建时需要本机 Node.js。', 'Runs the backend. Bundled in the packaged build; needed for start.cmd and rebuilding.'],
    env_ffmpeg: ['FFmpeg', 'FFmpeg'], envDesc_ffmpeg: ['剪辑台导出、截取画面、拼接成片、提取音频都需要。', 'Needed for export, frame grabs, joining clips and audio extraction.'],
    env_webview2: ['WebView2 运行时', 'WebView2 Runtime'], envDesc_webview2: ['桌面版窗口和创作者中心登录窗口使用的浏览器内核。Windows 11 通常自带。', 'The browser engine for the desktop window and sign-in windows. Usually built into Windows 11.'],
    env_winget: ['winget 包管理器', 'winget'], envDesc_winget: ['用于本页的一键安装。', 'Used for one-click installs on this page.'],
    env_dotnet: ['.NET Framework 编译器', '.NET Framework compiler'], envDesc_dotnet: ['重新生成桌面程序（build-desktop.ps1）时使用，Windows 自带。', 'Used by build-desktop.ps1; included with Windows.'],
    env_comfyui: ['ComfyUI', 'ComfyUI'], envDesc_comfyui: ['节点画布的「ComfyUI 工作流」节点需要本机运行 ComfyUI。', 'The ComfyUI workflow node needs ComfyUI running locally.'],
    env_ollama: ['Ollama', 'Ollama'], envDesc_ollama: ['在本机运行开源大模型，模型接入里选「Ollama」即可使用。', 'Runs open models locally; connect it on the Models page.'],
    env_jianying: ['剪映专业版', 'JianyingPro (CapCut China)'], envDesc_jianying: ['「导出到剪映」插件把草稿写进剪映的草稿文件夹。剪映 5 及以上都能打开。', 'The CapCut plugin writes drafts into JianyingPro\'s drafts folder; version 5 and later can open them.'],
    env_davinci: ['DaVinci Resolve', 'DaVinci Resolve'], envDesc_davinci: ['导出时间线（FCPXML）免费版就能导入；调色渲染需要 Studio 付费版，并在偏好设置里把外部脚本设为「本地」。需要从官网下载安装。', 'The free version imports exported FCPXML timelines; grading needs Studio with external scripting set to Local. Download from the official site.'],
    env_python: ['Python', 'Python'], envDesc_python: ['达芬奇 Studio 的调色脚本和自定义 Python 插件使用。达芬奇要求 3.6–3.11，推荐 3.11。', 'Used by the DaVinci Studio grading script and custom Python plugins. Resolve needs 3.6–3.11; 3.11 recommended.'],
    env_blender: ['Blender', 'Blender'], envDesc_blender: ['「Blender 渲染 / 脚本」插件在后台调用。', 'Run in the background by the Blender render/script plugin tools.'],
    env_uv: ['uv（uvx）', 'uv (uvx)'], envDesc_uv: ['在「MCP 服务」接入社区 Blender MCP 时，用 uvx blender-mcp 启动。', 'Launches the community Blender MCP (uvx blender-mcp) from the MCP page.'],
    envPlugins: ['插件与 AI 工具', 'Plugins & AI tools'], envPluginsHint: ['都是可选的：用到哪个插件就装哪个。装好后点「重新检测」。', 'All optional: install what your plugins need, then click Recheck.'],
    envDetail_noDrafts: ['没有找到剪映草稿文件夹：装好剪映并打开一次，或在「设置 → 插件」里填写。', 'No JianyingPro drafts folder: install and open it once, or set it in Settings → Plugins.'],
    envDetail_pythonResolve: ['这个版本达芬奇脚本用不了，请再装 Python 3.11。', 'Resolve scripting cannot use this version; install Python 3.11 as well.'],
    env_git: ['Git', 'Git'], envDesc_git: ['导入 GitHub 上的 Skills、管理项目版本时使用。', 'For importing GitHub skills and versioning projects.'],
    envSetup: ['一键配置脚本', 'Setup script'], envSetupScript: ['在项目目录双击 setup.cmd', 'Double-click setup.cmd in the project folder'],
    envSetupScriptHint: ['自动安装缺少的 Node.js、FFmpeg、WebView2，重新生成桌面程序，并在桌面和开始菜单创建带图标的快捷方式。', 'Installs missing Node.js, FFmpeg and WebView2, rebuilds the desktop app and adds Desktop and Start-menu shortcuts with the app icon.'], stQuickConnect: ['快速接入', 'Quick connect'], stQuickConnectHint: ['常见服务商已按官方文档预设，粘贴 API Key 即可；这里用于中转地址、多账号和自定义模型。', 'Common providers are preset from official docs, just paste a key; use this page for relays, multiple accounts and custom models.'], stShortcutsHint: ['所有快捷键一览。', 'All keyboard shortcuts.'], stDocs: ['使用文档', 'Documentation'], stDocsHint: ['项目目录下的 README.md 和 docs 文件夹。', 'README.md and the docs folder in the project directory.'],
    pasteHintCtrl: ['Ctrl+Enter 发送 · Enter 换行 · 可拖入或粘贴文件', 'Ctrl+Enter to send · Enter for a new line · Drop or paste files'],
    settingsGuide: ['外观与操作习惯、创作默认值、模型服务、网络代理、剪辑导出、通知、存储备份和桌面行为。', 'Appearance, creative defaults, models, network proxy, export, notifications, storage, backup and desktop behavior.'],
    stSaved: ['设置已保存', 'Settings saved'], stSaveNetwork: ['保存网络设置', 'Save network settings'],
    // 创作默认值
    stModels: ['默认模型', 'Default models'], stModelsHint: ['新对话、AI 短片和节点画布在没有单独选择时使用这里的模型。留空则跟随「模型服务」里的默认连接。', 'Used by new chats, AI short films and the node canvas when nothing else is picked. Leave blank to follow the default connection in Models.'],
    stFollowDefault: ['跟随模型服务默认', 'Follow model service default'], stChatModel: ['对话模型', 'Chat model'], stImageModel: ['图片模型', 'Image model'], stVideoModel: ['视频模型', 'Video model'],
    stGenParams: ['生成默认参数', 'Generation defaults'], stImageParams: ['图片', 'Image'], stVideoParams: ['视频', 'Video'], stParamsHint: ['选项来自当前默认模型；换了模型后，不支持的值会自动忽略。', 'Options come from the current default model; unsupported values are ignored after switching models.'],
    stNoParams: ['当前默认模型没有可选参数。', 'The current default model has no options.'],
    stPrompts: ['提示词', 'Prompts'], stSystemPrompt: ['对话全局系统提示词', 'Global system prompt for chat'], stSystemPromptHint: ['每次对话和 Agent 都会带上，例如账号定位、语气、禁用词。', 'Sent with every chat and Agent request, e.g. channel persona, tone, banned words.'],
    stImageSuffix: ['生图提示词后缀', 'Image prompt suffix'], stVideoSuffix: ['生视频提示词后缀', 'Video prompt suffix'], stSuffixHint: ['自动加在生图 / 生视频提示词末尾（AI 创作、短片和节点画布都生效），例如「高清，电影感光影」。', 'Appended to every image / video prompt (chat, short films and the node canvas), e.g. "high detail, cinematic lighting".'],
    stFilm: ['短片与策划', 'Short films & plans'], stDefaultProject: ['新对话默认项目', 'Default project for new chats'],
    // 网络
    stProxyMode: ['代理', 'Proxy'], stProxyOff: ['不使用代理（直连）', 'No proxy (direct)'], stProxySystem: ['使用系统代理（Clash、v2rayN 等开启「系统代理」时）', 'Use the system proxy (when Clash, v2rayN etc. set it)'],
    stProxyCustom: ['自定义代理', 'Custom proxy'], stProxyUrl: ['代理地址', 'Proxy address'], stProxyUrlHint: ['支持 http://、https:// 和 socks5://，可带账号：http://用户:密码@127.0.0.1:7890', 'http://, https:// and socks5:// are supported, with optional credentials.'],
    stBypass: ['不走代理的地址（逗号分隔，支持 *）', 'Bypass list (comma separated, * allowed)'], stBypassHint: ['本机地址（localhost、127.0.0.1）始终直连，ComfyUI、Ollama 不受影响。', 'Local addresses always connect directly, so ComfyUI and Ollama are unaffected.'],
    stTimeout: ['等待服务商响应（秒）', 'Wait for provider response (s)'], stConnectTimeout: ['建立连接超时（秒）', 'Connect timeout (s)'],
    stNetworkNow: ['当前：{state}', 'Now: {state}'], stDirect: ['直连', 'direct'], stViaProxy: ['经代理 {proxy}', 'via {proxy}'], stSystemNone: ['系统没有开启代理，当前直连', 'no system proxy is on, so direct'],
    stTest: ['测试连通性', 'Test connectivity'], stTestHint: ['收到任何 HTTP 响应（包括 401 未授权）都说明网络是通的。', 'Any HTTP response (even 401 Unauthorized) means the network path works.'],
    stTestCustom: ['也可以测试一个网址', 'Or test a URL'], stReachable: ['可连接 · HTTP {status} · {ms} ms', 'Reachable · HTTP {status} · {ms} ms'], stUnreachable: ['连不上：{error}', 'Unreachable: {error}'],
    stNetworkDesktop: ['登录同步窗口（创作者中心）使用 Windows 系统代理设置，不受这里影响。', 'Creator-center sign-in windows use the Windows system proxy, not this setting.'],
    // 剪辑与导出
    stFfmpeg: ['FFmpeg', 'FFmpeg'], stFfmpegOk: ['已找到 FFmpeg {version}', 'FFmpeg {version} found'], stFfmpegMissing: ['没有找到 FFmpeg。剪辑、截帧和成片合成需要它，推荐运行 winget install Gyan.FFmpeg。', 'FFmpeg not found. Editing, frames and film assembly need it; try winget install Gyan.FFmpeg.'],
    stFfmpegPath: ['ffmpeg.exe 路径（留空自动查找）', 'ffmpeg.exe path (blank = auto)'], stDetect: ['检测', 'Detect'],
    stEncoder: ['视频编码器', 'Video encoder'], stEncoderHint: ['显卡编码更快。选了显卡编码但导出失败时，会自动改用默认编码器重试。', 'GPU encoding is faster. If a GPU encoder fails, the export retries with the default encoder.'],
    enc_auto: ['自动（推荐）', 'Automatic (recommended)'], enc_libx264: ['CPU · x264（画质最好）', 'CPU · x264 (best quality)'], enc_h264_nvenc: ['NVIDIA 显卡 · NVENC', 'NVIDIA GPU · NVENC'],
    enc_h264_qsv: ['Intel 核显 · Quick Sync', 'Intel GPU · Quick Sync'], enc_h264_amf: ['AMD 显卡 · AMF', 'AMD GPU · AMF'], enc_h264_mf: ['Windows Media Foundation', 'Windows Media Foundation'], enc_libopenh264: ['OpenH264', 'OpenH264'],
    stEncUnavailable: ['（当前 FFmpeg 不支持）', ' (not in this FFmpeg build)'],
    stExportDefaults: ['剪辑台默认导出', 'Default export'], stExportDir: ['导出后另存一份到文件夹（可选）', 'Also save exports to a folder (optional)'], stExportDirHint: ['成品仍会登记在素材库；这里填写后会额外复制一份，同名文件自动编号。', 'Exports still go to the library; a copy is also saved here, numbered if the name exists.'],
    stOpen: ['打开', 'Open'],
    // 通知
    stNotifySystem: ['显示系统通知（桌面版为托盘气泡）', 'Show system notifications (tray balloon in the desktop app)'], stNotifySound: ['播放提示音', 'Play a sound'],
    stNotifyBackground: ['只在窗口不在前台时提醒', 'Only when the window is in the background'], stNotifyEvents: ['提醒这些事件', 'Notify me about'],
    stEvTasks: ['生成任务完成或失败（对话、短片）', 'Generation jobs finish or fail (chat, films)'], stEvRenders: ['剪辑导出完成或失败', 'Exports finish or fail'],
    stEvGraph: ['节点画布运行结束', 'Node canvas runs finish'], stEvMonitor: ['数据看板同步到新数据', 'Analytics syncs new data'], stNotifyTest: ['发送测试通知', 'Send a test notification'],
    stNotifyBlocked: ['浏览器拒绝了通知权限，请在浏览器设置里允许。', 'The browser blocked notifications; allow them in browser settings.'],
    ntTaskDone: ['{kind}生成完成', '{kind} ready'], ntTaskFailed: ['{kind}生成失败', '{kind} failed'], ntRenderDone: ['导出完成', 'Export finished'], ntRenderFailed: ['导出失败', 'Export failed'],
    ntGraphDone: ['节点画布运行完成', 'Canvas run finished'], ntGraphFailed: ['节点画布运行失败', 'Canvas run failed'], ntMonitor: ['数据已同步', 'Data synced'], ntTest: ['这是一条测试通知', 'This is a test notification'],
    kind_chat: ['文本', 'Text'], kind_agent: ['Agent ', 'Agent '], kind_image: ['图片', 'Image'], kind_video: ['视频', 'Video'],
    // 存储
    stUsage: ['占用空间', 'Disk usage'], stDataDir: ['数据目录', 'Data folder'], stConfigDir: ['配置目录', 'Config folder'], stOpenConfig: ['打开配置目录', 'Open config folder'],
    stConfigHint: ['管理启动变量、Agent、流水线和创作默认值。', 'Manage startup variables, agents, pipelines, and creation defaults.'], stDiskFree: ['磁盘剩余 {free} / 共 {total}', '{free} free of {total}'],
    stLocations: ['目录与配置文件', 'Folders and configuration files'],
    stEnvPersonal: ['个人环境配置', 'Personal environment file'],
    stEnvLocal: ['本机环境覆盖', 'Local environment overrides'],
    stEnvTemplate: ['环境配置示例', 'Environment template'],
    st_images: ['图片', 'Images'], st_videos: ['视频', 'Videos'], st_attachments: ['附件与音频', 'Attachments & audio'], st_trash: ['回收站（删除的素材）', 'Trash (deleted assets)'], st_tmp: ['临时文件', 'Temporary files'], st_other: ['设置与记录', 'Settings & records'],
    stFiles: ['{count} 个文件', '{count} files'], stCleanTrash: ['清空回收站', 'Empty trash'], stCleanTmp: ['清理临时文件', 'Clear temporary files'],
    stCacheTitle: ['节点运行缓存', 'Node run cache'], stCleanCache: ['清除节点运行缓存（{count} 条）', 'Clear node run cache ({count})'], stCacheHint: ['缓存让输入没变的节点不重复生成和计费；清除后下次运行会重新调用服务商。', 'The cache keeps unchanged nodes from being regenerated and billed again; after clearing, the next run calls providers again.'],
    stTrashConfirm: ['永久删除回收站里的 {count} 个文件？无法恢复。', 'Permanently delete {count} files in the trash? This cannot be undone.'],
    stCleaned: ['已清理 {count} 个文件，释放 {size}', 'Removed {count} files, freed {size}'], stCacheCleared: ['已清除 {count} 条缓存', 'Cleared {count} cache entries'],
    stBackup: ['备份与迁移', 'Backup & transfer'], stBackupHint: ['备份包含本页的全部设置、策划、画布和第三方 API 配置，不含 API Key、素材文件和对话。迁移到新电脑后需重新填写 Key。', 'Includes these settings, plans, canvases and third-party API configs. API keys, media files and chats are not included; re-enter keys on a new PC.'],
    stExportBackup: ['导出备份', 'Export backup'], stImportBackup: ['导入备份', 'Import backup'], stRestoreTitle: ['导入备份', 'Import backup'],
    stRestoreSettings: ['覆盖当前设置', 'Replace current settings'], stRestoreData: ['添加备份里的策划、画布和 API（已有的跳过）', 'Add plans, canvases and APIs from the backup (existing ones are skipped)'],
    stRestoreInfo: ['备份时间 {time} · 版本 {version} · {plans} 个策划、{canvases} 个画布、{apis} 个 API', 'Exported {time} · version {version} · {plans} plans, {canvases} canvases, {apis} APIs'],
    stRestored: ['已导入：{plans} 个策划、{canvases} 个画布、{apis} 个 API', 'Imported {plans} plans, {canvases} canvases, {apis} APIs'], stBadBackup: ['无法读取这个备份文件', 'Could not read this backup file'],
    stOpenFolder: ['打开文件夹', 'Open folder'], stOpenedPath: ['文件夹位置：{path}', 'Folder: {path}'],
    // 关于
    stVersion: ['版本 {version}', 'Version {version}'], stShortcuts: ['快捷键', 'Shortcuts']
  });

  const app = { settings: null, payload: null, storage: null, network: null, loaded: false, started: false };
  globalThis.ikunApp = app;

  // ---------- 读取与保存 ----------
  async function load() {
    app.payload = await api('/app-settings');
    app.settings = app.payload.settings;
    applyUi();
    if (!app.loaded) firstLoad();
    app.loaded = true;
  }
  let saveTimer = 0;
  let pending = {};
  const deepSet = (target, path, value) => {
    const keys = path.split('.');
    let node = target;
    for (const key of keys.slice(0, -1)) node = node[key] ||= {};
    node[keys.at(-1)] = value;
  };
  function queue(path, value, delay = 500) {
    deepSet(pending, path, value);
    deepSet(app.settings, path, value);
    applyUi();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => void flush(), delay);
  }
  async function flush(extra = {}) {
    clearTimeout(saveTimer);
    const body = { ...pending, ...extra };
    pending = {};
    try {
      app.payload = await api('/app-settings', { method: 'PUT', body });
      app.settings = app.payload.settings;
      applyDefaults(body);
      applyUi();
      showToast(t('stSaved'));
      return true;
    } catch (error) {
      showToast(error.message, true);
      await load().catch(() => {});
      if (page === 'settings') renderPage();
      return false;
    }
  }

  // ---------- 生效 ----------
  function applyUi() {
    const ui = app.settings?.ui;
    if (!ui) return;
    // 桌面版用 WebView2 原生缩放（坐标、拖拽保持准确）；浏览器里用 Ctrl + / Ctrl - 调整。
    if (window.chrome?.webview && app.appliedScale !== ui.fontScale) { app.appliedScale = ui.fontScale; nativeMessage('ikun:desktop:zoom:' + ui.fontScale); }
    document.documentElement.classList.toggle('reduce-motion', Boolean(ui.reduceMotion));
    if (ui.accent && ui.accent !== 'ink') document.documentElement.dataset.accent = ui.accent;
    else delete document.documentElement.dataset.accent;
    if (app.appliedSendKey !== ui.sendKey) { app.appliedSendKey = ui.sendKey; if (byId('composerStatus')) composerHint(); }
  }
  /** 设置改动后同步到各页面已有的草稿（短片表单、剪辑台导出参数）。 */
  function applyDefaults(changed) {
    const c = app.settings.creative;
    if (changed.creative && ['platform', 'style', 'shotCount', 'seconds', 'projectId'].some((k) => k in changed.creative)) {
      Object.assign(wb.film, { platform: c.platform, style: c.style, count: c.shotCount, seconds: c.seconds, projectId: c.projectId || wb.film.projectId });
    }
    if (changed.editor) {
      const e = app.settings.editor;
      Object.assign(wb.editor.settings, { size: e.size, fit: e.fit, fps: e.fps, quality: e.quality });
    }
    if (changed.creative?.models) { wb.pipe.textModel = ''; wb.pipe.imageModel = ''; wb.pipe.videoModel = ''; }
    persist();
  }
  function firstLoad() {
    const c = app.settings.creative;
    const e = app.settings.editor;
    let stored = {};
    try { stored = JSON.parse(localStorage.getItem('ikun.workbench.v1') || '{}'); } catch { /* 没有本地草稿 */ }
    if (!stored.film) Object.assign(wb.film, { platform: c.platform, style: c.style, count: c.shotCount, seconds: c.seconds, projectId: c.projectId });
    if (!stored.editor?.settings) Object.assign(wb.editor.settings, { size: e.size, fit: e.fit, fps: e.fps, quality: e.quality });
    if (!app.started) {
      app.started = true;
      const start = app.settings.ui.startPage;
      if (start && start !== 'chat' && page === 'chat' && !conversationId) selectPage(start);
    }
  }
  /** 给 AI 创作里新选中的模型填上默认参数（只填模型支持的值）。 */
  app.defaultOptions = (model) => {
    if (!app.settings || !model) return null;
    const defaults = model.type === 'image' ? app.settings.creative.image : model.type === 'video' ? app.settings.creative.video : null;
    if (!defaults) return null;
    const supported = model.parameters || {};
    const out = {};
    for (const [key, value] of Object.entries(defaults)) {
      if (value === '' || !Array.isArray(supported[key])) continue;
      if (supported[key].some((item) => String(typeof item === 'object' ? item.value : item) === String(value))) out[key] = value;
    }
    return Object.keys(out).length ? out : null;
  };

  // ---------- 小工具 ----------
  const bytes = (n) => {
    const v = Number(n) || 0;
    if (v < 1024) return v + ' B';
    const units = ['KB', 'MB', 'GB', 'TB'];
    let x = v / 1024, i = 0;
    while (x >= 1024 && i < units.length - 1) { x /= 1024; i++; }
    return (x >= 100 ? x.toFixed(0) : x.toFixed(1)) + ' ' + units[i];
  };
  // 参考 LobeUI Form：卡片分组，每行左侧标题与说明、右侧控件；长控件放在下方整行。
  const label = (key) => IKUN_I18N[key] ? h(key) : esc(key);
  const row = (title, desc, control, { stack = false, id = '' } = {}) => '<div class="st-row' + (stack ? ' stack' : '') + '"' + (id ? ' id="' + id + '"' : '') + '><div class="st-row-text"><strong>' + label(title) + '</strong>' +
    (desc ? '<small>' + label(desc) + '</small>' : '') + '</div><div class="st-row-control">' + control + '</div></div>';
  const card = (title, rows, hint = '') => '<section class="st-card-wrap"><header><h3>' + label(title) + '</h3>' + (hint ? '<p>' + label(hint) + '</p>' : '') + '</header><div class="st-card">' + rows + '</div></section>';
  const select = (path, options, value, attrs = '') => '<select data-app="' + path + '"' + attrs + '>' + options.map((o) => '<option value="' + esc(o.value) + '"' + (String(o.value) === String(value) ? ' selected' : '') + '>' + esc(o.label) + '</option>').join('') + '</select>';
  const toggle = (attrs, checked, aria) => '<label class="st-switch"><input type="checkbox" role="switch" ' + attrs + (checked ? ' checked' : '') + ' aria-label="' + esc(aria) + '"><i aria-hidden="true"></i></label>';
  const sw = (path, title, desc, value) => row(title, desc, toggle('data-app="' + path + '"', value, t(title)));
  const loading = () => '<div class="st-card"><p class="hint st-pad">' + h('wbLoading') + '</p></div>';
  const PAGES = ['chat', 'film', 'plans', 'canvas', 'editor', 'monitor', 'assets', 'projects', 'tasks'];
  const PAGE_LABEL = { chat: 'workspace', film: 'wbFilm', plans: 'wbPlans', canvas: 'wbCanvas', editor: 'wbEditor', monitor: 'wbMonitor', assets: 'assets', projects: 'projects', tasks: 'tasks' };
  const ACCENTS = ['ink', 'court', 'blue', 'violet', 'teal', 'green', 'orange', 'rose'];

  // ---------- 各分组 ----------
  function preferences() {
    const ui = app.settings?.ui;
    const accent = ui?.accent || 'ink';
    const swatches = '<div class="st-swatches" role="radiogroup" aria-label="' + h('stAccent') + '">' + ACCENTS.map((name) => '<button type="button" class="st-swatch accent-' + name + (accent === name ? ' on' : '') +
      '" role="radio" aria-checked="' + (accent === name) + '" data-action="st-accent" data-id="' + name + '" title="' + h('accent_' + name) + '" aria-label="' + h('accent_' + name) + '">' + icon('check') + '</button>').join('') + '</div>';
    return card('stAppearance',
        row('appearance', 'stThemeHint', '<select id="themeSelect" data-label="switchTheme">' + opts(['light', 'dark', 'system'].map((value) => ({ value, label: t(value) })), theme) + '</select>') +
        row('stAccent', 'stAccentHint', swatches) +
        (ui ? row('stFontScale', window.chrome?.webview ? 'stScaleHint' : 'stScaleBrowser', select('ui.fontScale', [0.9, 1, 1.1, 1.2].map((v) => ({ value: v, label: t('stScale_' + String(v).replace('.', '_')) })), ui.fontScale)) +
          sw('ui.reduceMotion', 'stReduceMotion', 'stReduceMotionHint', ui.reduceMotion) : '')) +
      card('stBehavior',
        row('language', '', '<select id="languageSelect" data-label="switchLanguage">' + opts([{ value: 'zh-CN', label: '简体中文' }, { value: 'en-US', label: 'English (US)' }], locale) + '</select>') +
        (ui ? row('stStartPage', 'stStartPageHint', select('ui.startPage', PAGES.map((p) => ({ value: p, label: t(PAGE_LABEL[p]) })), ui.startPage)) +
          row('stSendKey', '', select('ui.sendKey', [{ value: 'enter', label: t('stSendEnter') }, { value: 'ctrlEnter', label: t('stSendCtrl') }], ui.sendKey)) : ''));
  }

  function paramControls(kind) {
    const model = chooseModel(kind);
    const values = app.settings.creative[kind];
    const keys = kind === 'image' ? ['size', 'aspect_ratio'] : ['duration', 'aspect_ratio'];
    const labels = { size: 'wbImgSize', aspect_ratio: 'wbAspect', duration: 'wbDuration' };
    const rows = keys.map((key) => {
      const list = model?.parameters?.[key];
      if (!Array.isArray(list) || !list.length) return '';
      const items = list.map((item) => typeof item === 'object' ? { value: item.value, label: item.label || item.value } : { value: item, label: String(item) + (key === 'duration' ? 's' : '') });
      return row((kind === 'image' ? t('stImageParams') : t('stVideoParams')) + ' · ' + t(IKUN_I18N[labels[key]] ? labels[key] : 'param_' + key), '', select('creative.' + kind + '.' + key, [{ value: '', label: t('wbDefault') }, ...items], values[key]));
    }).join('');
    return rows || row(kind === 'image' ? 'stImageParams' : 'stVideoParams', 'stNoParams', '');
  }
  function creative() {
    const c = app.settings?.creative;
    if (!c) return loading();
    const modelSelect = (kind, labelKey) => row(labelKey, '', select('creative.models.' + kind, [{ value: '', label: t('stFollowDefault') }, ...modelsOf(kind).map((m) => ({ value: m.id, label: (m.name || m.model) + (m.configured === false ? ' · ' + t('notConfigured') : '') }))], c.models[kind]));
    return card('stModels', modelSelect('chat', 'stChatModel') + modelSelect('image', 'stImageModel') + modelSelect('video', 'stVideoModel') +
        row('stNoModel', 'stNoModelHint', action('wbConnect', 'go-page', 'connect', { iconName: 'plug' })), 'stModelsHint') +
      card('stGenParams', paramControls('image') + paramControls('video'), 'stParamsHint') +
      card('stPrompts', row('stSystemPrompt', 'stSystemPromptHint', '<textarea data-app="creative.systemPrompt" rows="4" maxlength="8000">' + esc(c.systemPrompt) + '</textarea>', { stack: true }) +
        row('stImageSuffix', 'stSuffixHint', '<input data-app="creative.imageSuffix" maxlength="600" placeholder="高清，电影感光影" value="' + esc(c.imageSuffix) + '">') +
        row('stVideoSuffix', '', '<input data-app="creative.videoSuffix" maxlength="600" placeholder="运镜平稳，光影细腻" value="' + esc(c.videoSuffix) + '">')) +
      card('stFilm', row('wbPlatform', '', select('creative.platform', ['douyin', 'xiaohongshu', 'bilibili', 'youtube', 'vlog'].map((p) => ({ value: p, label: t('platform_' + p) })), c.platform)) +
        row('wbStyle', '', '<input data-app="creative.style" maxlength="80" list="stStyles" value="' + esc(c.style) + '"><datalist id="stStyles">' + STYLE_PRESETS.map((s) => '<option value="' + esc(s) + '">').join('') + '</datalist>') +
        row('wbShotCount', '', '<input type="number" data-app="creative.shotCount" min="2" max="12" value="' + esc(c.shotCount) + '">') +
        row('wbSeconds', '', '<input type="number" data-app="creative.seconds" min="10" max="180" step="5" value="' + esc(c.seconds) + '">') +
        row('stDefaultProject', '', select('creative.projectId', [{ value: '', label: t('noProject') }, ...summary.projects.map((p) => ({ value: p.id, label: p.name }))], c.projectId)));
  }

  function networkState() {
    const n = app.payload?.network;
    if (!n) return '';
    const state = n.mode === 'off' ? t('stDirect') : n.proxy ? t('stViaProxy', { proxy: n.proxy }) : n.mode === 'system' ? t('stSystemNone') : t('stDirect');
    return '<span class="st-pill' + (n.proxy ? ' on' : '') + '">' + h('stNetworkNow', { state }) + '</span>';
  }
  function testResults() {
    if (!app.network) return '';
    if (app.network === 'busy') return '<p class="hint st-pad"><span class="wb-spinner"></span> ' + h('wbRunRunning') + '</p>';
    return app.network.map((r) => row(r.name, '', '<span class="' + (r.ok ? 'status completed' : 'status failed') + '">' + esc(r.ok ? t('stReachable', { status: r.status, ms: r.ms }) : t('stUnreachable', { error: r.error })) + '</span>')).join('');
  }
  function network() {
    const n = app.settings?.network;
    if (!n) return loading();
    const seg = (value, key) => '<label class="st-seg-item"><input type="radio" name="stProxyMode" value="' + value + '"' + (n.proxyMode === value ? ' checked' : '') + '><span>' + h(key) + '</span></label>';
    return card('stProxyMode', row('stProxyMode', 'stProxyModeHint', '<div class="st-seg">' + seg('off', 'stProxyOffShort') + seg('system', 'stProxySystemShort') + seg('custom', 'stProxyCustom') + '</div>') +
        row('stProxyUrl', 'stProxyUrlHint', '<input id="stProxyUrl" spellcheck="false" placeholder="http://127.0.0.1:7890" value="' + esc(n.proxyUrl) + '"' + (n.proxyMode === 'custom' ? '' : ' disabled') + '>') +
        row('stBypass', 'stBypassHint', '<input id="stBypass" spellcheck="false" value="' + esc(n.bypass) + '">', { stack: true }) +
        row('stTimeout', '', '<input id="stTimeout" type="number" min="30" max="1800" step="10" value="' + esc(n.timeout) + '">') +
        row('stConnectTimeout', '', '<input id="stConnectTimeout" type="number" min="3" max="120" value="' + esc(n.connectTimeout) + '">') +
        '<div class="st-row st-actions">' + networkState() + action('stSaveNetwork', 'st-save-network', '', { variant: 'primary' }) + '</div>', 'stNetworkDesktop') +
      card('stTest', row('stTestCustom', 'stTestHint', '<span class="st-inline"><input id="stTestUrl" spellcheck="false" placeholder="https://…">' + action('stTest', 'st-test-network', '') + '</span>', { stack: true }) +
        '<div id="stTestResults">' + testResults() + '</div>');
  }

  function editing() {
    const e = app.settings?.editor;
    if (!e) return loading();
    const f = app.payload.ffmpeg || {};
    const available = f.encoders || [];
    const encoders = ['auto', 'libx264', 'h264_nvenc', 'h264_qsv', 'h264_amf', 'h264_mf', 'libopenh264'];
    return card('stFfmpeg',
        row('stFfmpeg', f.available ? t('stFfmpegOk', { version: f.version }) + ' · ' + f.path : 'stFfmpegMissing', f.available ? '<span class="status completed">' + h('wbConnected') + '</span>' : '<span class="status failed">' + h('stMissing') + '</span>') +
        row('stFfmpegPath', '', '<span class="st-inline"><input id="stFfmpegPath" spellcheck="false" placeholder="C:\\ffmpeg\\bin\\ffmpeg.exe" value="' + esc(app.payload.ffmpegPath || '') + '">' + action('stDetect', 'st-ffmpeg', '') + '</span>', { stack: true }) +
        row('stEncoder', 'stEncoderHint', select('editor.encoder', encoders.map((v) => ({ value: v, label: t('enc_' + v) + (v !== 'auto' && f.available && !available.includes(v) ? t('stEncUnavailable') : '') })), e.encoder))) +
      card('stExportDefaults',
        row('wbSize', '', select('editor.size', ['9:16', '16:9', '1:1', '3:4', '4:3', '9:16-720', '16:9-720', 'source'].map((v) => ({ value: v, label: t('size_' + v) })), e.size)) +
        row('wbFit', '', select('editor.fit', ['crop', 'pad', 'blur'].map((v) => ({ value: v, label: t('fit_' + v) })), e.fit)) +
        row('wbFps', '', select('editor.fps', [24, 25, 30, 50, 60].map((v) => ({ value: v, label: v + ' fps' })), e.fps)) +
        row('wbQuality', '', select('editor.quality', ['high', 'standard', 'small'].map((v) => ({ value: v, label: t('quality_' + v) })), e.quality)) +
        row('stExportDir', 'stExportDirHint', '<span class="st-inline"><input data-app="editor.exportDir" spellcheck="false" placeholder="D:\\Videos\\ikun" value="' + esc(e.exportDir) + '">' +
          (e.exportDir ? action('stOpen', 'st-open-folder', 'exports') : '') + '</span>', { stack: true }));
  }

  function notifications() {
    const n = app.settings?.notify;
    if (!n) return loading();
    return card('notifications', sw('notify.system', 'stNotifySystem', 'stNotifySystemHint', n.system) + sw('notify.sound', 'stNotifySound', '', n.sound) + sw('notify.onlyBackground', 'stNotifyBackground', 'stNotifyBackgroundHint', n.onlyBackground)) +
      card('stNotifyEvents', sw('notify.tasks', 'stEvTasks', '', n.tasks) + sw('notify.renders', 'stEvRenders', '', n.renders) + sw('notify.graph', 'stEvGraph', '', n.graph) + sw('notify.monitor', 'stEvMonitor', '', n.monitor) +
        '<div class="st-row st-actions">' + action('stNotifyTest', 'st-notify-test', '') + '</div>');
  }

  function storage() {
    const s = app.storage;
    const paths = app.payload?.paths || {};
    const folders = [
      ['stDataDir', paths.data || s?.path, 'data'],
      ['stConfigDir', paths.config, 'config']
    ].filter(([, path]) => path).map(([name, path, target]) =>
      row(name, path, action(target === 'config' ? 'stOpenConfig' : 'stOpenFolder', 'st-open-folder', target, { iconName: 'folder' }))
    ).join('');
    const files = [
      ['stEnvPersonal', paths.envFile], ['stEnvLocal', paths.envLocalFile], ['stEnvTemplate', paths.envExampleFile]
    ].filter(([, path]) => path).map(([name, path]) => row(name, path, '')).join('');
    const locations = folders || files ? card('stLocations', folders + files) : '';
    if (!s) return locations + loading();
    const keys = ['videos', 'images', 'attachments', 'trash', 'tmp'];
    const max = Math.max(1, ...keys.map((k) => s.sizes[k].bytes), s.other.bytes);
    const usage = (key, info, buttons = '') => '<div class="st-row st-usage"><div class="st-row-text"><strong>' + h('st_' + key) + '</strong><small>' + esc(bytes(info.bytes)) +
      (info.files !== undefined ? ' · ' + h('stFiles', { count: info.files }) : '') + '</small><div class="st-bar"><i style="width:' + Math.max(info.bytes ? 1.5 : 0, info.bytes / max * 100).toFixed(1) + '%"></i></div></div><div class="st-row-control">' + buttons + '</div></div>';
    const open = (target) => '<button type="button" class="icon-button" data-action="st-open-folder" data-id="' + target + '" title="' + h('stOpenFolder') + '" aria-label="' + h('stOpenFolder') + '">' + icon('folder') + '</button>';
    return '<div class="st-hero"><div><span>' + h('stUsage') + '</span><strong>' + esc(bytes(s.total.bytes)) + '</strong></div>' +
        (s.disk ? '<div><span>' + h('stDiskLeft') + '</span><strong>' + esc(bytes(s.disk.free)) + '</strong><small>' + h('stDiskOf', { total: bytes(s.disk.total) }) + '</small></div>' : '') + '</div>' +
      locations +
      card('stUsageDetail', usage('videos', s.sizes.videos, open('videos')) + usage('images', s.sizes.images, open('images')) + usage('attachments', s.sizes.attachments, open('attachments')) +
        usage('trash', s.sizes.trash, open('trash') + action('stCleanTrash', 'st-clean', 'trash', { variant: 'micro danger', disabled: !s.sizes.trash.files })) +
        usage('tmp', s.sizes.tmp, action('stCleanTmp', 'st-clean', 'tmp', { disabled: !s.sizes.tmp.files })) + usage('other', s.other)) +
      card('stCacheTitle', row('stCleanCacheShort', 'stCacheHint', '<button type="button" class="button micro" data-action="st-clean" data-id="cache"' + (s.cacheEntries ? '' : ' disabled') + '>' + h('stCleanCache', { count: s.cacheEntries }) + '</button>')) +
      card('stBackup', row('stExportBackup', 'stBackupHint', action('stExportBackup', 'st-backup', '', { iconName: 'download' })) + row('stImportBackup', 'stImportHint', action('stImportBackup', 'st-restore', '', { iconName: 'file' })));
  }

  /** 用量统计（参考 Cherry Studio）：按任务记录统计次数、成功率、模型与每日趋势。 */
  function usage() {
    const tasks = summary.tasks;
    const done = tasks.filter((x) => x.status === 'completed');
    const failed = tasks.filter((x) => x.status === 'failed');
    const rate = done.length + failed.length ? Math.round(done.length / (done.length + failed.length) * 100) : 0;
    const kinds = ['chat', 'agent', 'image', 'video'];
    const byKind = Object.fromEntries(kinds.map((k) => [k, tasks.filter((x) => (x.kind || 'chat') === k).length]));
    const models = new Map();
    for (const x of tasks) { const key = x.model || '—'; models.set(key, (models.get(key) || 0) + 1); }
    const topModels = [...models.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
    const maxModel = Math.max(1, ...topModels.map(([, n]) => n));
    const days = [];
    const today = new Date(); today.setHours(0, 0, 0, 0);
    for (let i = 29; i >= 0; i--) {
      const start = today.getTime() - i * 864e5;
      days.push({ start, n: tasks.filter((x) => { const at = Date.parse(x.createdAt); return at >= start && at < start + 864e5; }).length });
    }
    const maxDay = Math.max(1, ...days.map((d) => d.n));
    const kpi = (key, value) => '<div><span>' + h(key) + '</span><strong>' + esc(String(value)) + '</strong></div>';
    const bars = '<div class="st-days" role="img" aria-label="' + h('stDaily') + '">' + days.map((d) => {
      const date = new Date(d.start);
      return '<span title="' + esc((date.getMonth() + 1) + '/' + date.getDate() + ' · ' + t('stTaskCount', { count: d.n })) + '"><i style="height:' + (d.n ? Math.max(4, d.n / maxDay * 100) : 0) + '%"></i></span>';
    }).join('') + '</div><div class="st-days-axis"><span>' + esc(new Date(days[0].start).toLocaleDateString(locale)) + '</span><span>' + h('stToday') + '</span></div>';
    return '<div class="st-hero">' + kpi('stTotalTasks', tasks.length) + kpi('stSucceeded', done.length) + kpi('stFailed', failed.length) + kpi('stSuccessRate', rate + '%') + '</div>' +
      card('stDaily', '<div class="st-pad">' + bars + '</div>', 'stDailyHint') +
      card('stByKind', kinds.map((k) => row('kind_' + k, '', '<span class="st-num">' + byKind[k] + '</span>')).join('')) +
      card('stByModel', topModels.length ? topModels.map(([name, n]) => '<div class="st-row st-usage"><div class="st-row-text"><strong>' + esc(name) + '</strong><div class="st-bar"><i style="width:' + (n / maxModel * 100).toFixed(1) + '%"></i></div></div><div class="st-row-control"><span class="st-num">' + n + '</span></div></div>').join('')
        : '<p class="hint st-pad">' + h('stNoTasks') + '</p>');
  }

  const SHORTCUTS = [
    ['stScGeneral', [['Ctrl+N', 'scNewChat'], ['Ctrl+K', 'scSearch'], ['Ctrl+/', 'scShortcuts'], ['Ctrl+,', 'scSettings'], ['Ctrl+F', 'scSettingsSearch'], ['Alt+1…7', 'scPages'], ['Esc', 'scClose']]],
    ['stScComposer', [['Enter', 'scSend'], ['Shift+Enter', 'scNewline'], ['Ctrl+V', 'scPaste']]],
    ['stScCanvas', [['@kbdDouble', 'scPalette'], ['Ctrl+Enter', 'scRun'], ['Ctrl+Shift+Enter', 'scRunSel'], ['Delete', 'scDelete'], ['Ctrl+D', 'scDuplicate'], ['Ctrl+0', 'scZoomReset'], ['@kbdWheel', 'scZoom'], ['Esc', 'scDeselect']]],
    ['stScEditor', [['Delete', 'scClipDelete'], ['Enter', 'scClipSelect']]]
  ];
  const keysHtml = (combo) => combo.startsWith('@') ? '<kbd>' + h(combo.slice(1)) + '</kbd>' : combo.split('+').map((k) => '<kbd>' + esc(k) + '</kbd>').join('<em>+</em>');
  function shortcuts() {
    const ctrl = app.settings?.ui?.sendKey === 'ctrlEnter';
    return SHORTCUTS.map(([title, list]) => card(title, list.map(([keys, desc]) => {
      const combo = title === 'stScComposer' && ctrl ? ({ Enter: 'Ctrl+Enter', 'Shift+Enter': 'Enter' }[keys] || keys) : keys;
      return row(desc, '', '<span class="st-keys">' + keysHtml(combo) + '</span>');
    }).join(''))).join('');
  }

  // ---------- 环境依赖（参考 Cherry Studio「环境依赖」：检测并一键安装运行所需工具） ----------
  const ENV_ICON = { node: 'N', ffmpeg: 'FF', webview2: 'WV', winget: 'W', dotnet: '.N', comfyui: 'C', ollama: 'Ol', git: 'G', jianying: '剪', davinci: 'Da', python: 'Py', blender: 'Bl', uv: 'uv' };
  const ENV_KEY = { node: 'nodejs', ffmpeg: 'ffmpeg', webview2: 'webview2', winget: 'winget', dotnet: 'dotnet', comfyui: 'comfyui', ollama: 'ollama', git: 'git', jianying: 'jianying', davinci: 'davinci', python: 'python', blender: 'blender', uv: 'uv' };
  function envRow(item) {
    const job = item.job;
    const running = job?.status === 'running';
    const pill = running ? '<span class="status running"><span class="wb-spinner"></span> ' + h('envInstalling') + '</span>'
      : item.status === 'ok' ? '<span class="status completed">' + h('envOk') + '</span>'
        : item.status === 'warn' ? '<span class="status">' + h('envPartial') + '</span>'
          : item.status === 'na' ? '<span class="status">' + h('envNa') + '</span>'
            : '<span class="status ' + (item.required ? 'failed' : '') + '">' + h(item.required ? 'envMissingRequired' : 'envMissing') + '</span>';
    const detail = [item.version ? 'v' + item.version.replace(/^v/, '') : '', item.detail && IKUN_I18N['envDetail_' + item.detail] ? t('envDetail_' + item.detail) : item.detail, item.path].filter(Boolean).join(' · ');
    const buttons = (item.status !== 'ok' && item.status !== 'na' && item.install && !running ? action('envInstall', 'env-install', item.id, { variant: 'micro primary' }) : '') +
      (item.link ? '<a class="button micro" href="' + esc(item.link) + '" target="_blank" rel="noopener noreferrer">' + h(item.status === 'ok' ? 'envSite' : 'envDownload') + '</a>' : '') +
      (item.id === 'comfyui' ? action('envComfy', 'go-page', 'apis') : '');
    const log = job ? '<details class="env-log"' + (running || job.status === 'failed' ? ' open' : '') + '><summary>' + h(job.status === 'failed' ? 'envLogFailed' : job.status === 'completed' ? 'envLogDone' : 'envLog') + '</summary><pre>' + esc(job.log || '') + (job.error ? '\n' + esc(job.error) : '') + '</pre></details>' : '';
    return '<div class="st-row env-row"><div class="st-row-text"><span class="env-title">' + serviceIcon(ENV_KEY[item.id], ENV_ICON[item.id] || item.id.slice(0, 2)) + '<strong>' + h('env_' + item.id) + '</strong>' + pill + '</span>' +
      '<small>' + h('envDesc_' + item.id) + '</small>' + (detail ? '<small class="env-detail">' + esc(detail) + '</small>' : '') + log + '</div><div class="st-row-control">' + buttons + '</div></div>';
  }
  function environment() {
    const e = app.env;
    if (!e) return loading();
    if (e.error) return card('environment', '<p class="row-error st-pad">' + esc(e.error) + '</p>');
    const missing = e.items.filter((item) => item.required && item.status === 'missing' && item.install);
    const ready = e.items.filter((item) => item.required).every((item) => item.status === 'ok' || item.status === 'na');
    const group = (key) => e.items.filter((item) => item.group === key).map(envRow).join('');
    return '<div class="st-hero env-hero"><div><span>' + h('envSummary') + '</span><strong>' + h(ready ? 'envReady' : 'envNotReady') + '</strong><small>' +
        h('envCount', { ok: e.items.filter((i) => i.status === 'ok').length, total: e.items.filter((i) => i.status !== 'na').length }) + '</small></div>' +
        '<div class="env-hero-actions">' + (missing.length ? action('envInstallAll', 'env-install-all', '', { variant: 'primary' }) : '') + action('envRecheck', 'env-recheck', '', { iconName: 'refresh' }) + '</div></div>' +
      (e.platform === 'win32' && !e.winget ? '<p class="hint row-error">' + h('envNoWinget') + '</p>' : '') +
      card('envCore', group('core'), 'envCoreHint') + card('envTools', group('tools'), 'envToolsHint') + card('envOptional', group('optional'), 'envOptionalHint') + card('envPlugins', group('plugins'), 'envPluginsHint') +
      card('envSetup', row('envSetupScript', 'envSetupScriptHint', '<code class="env-cmd">setup.cmd</code>'));
  }
  let envPoll = 0;
  async function loadEnv() {
    try { app.env = await api('/environment'); } catch (error) { app.env = { error: error.message }; }
    clearTimeout(envPoll);
    if (app.env.items?.some((item) => item.job?.status === 'running')) envPoll = setTimeout(async () => { await loadEnv(); if (page === 'settings' && settingsTab === 'environment' && !query) rerender(); }, 1500);
  }

  function desktop() {
    if (browserWithoutDesktop) return card('desktop', '<p class="hint st-pad">' + h('desktopOnly') + '</p>');
    return card('desktop', row('closeToTray', 'stCloseToTrayHint', toggle('data-desktop="close-to-tray"', desktopSettings.closeToTray, t('closeToTray'))) +
      row('launchAtLogin', 'stLaunchHint', toggle('data-desktop="launch-at-login"', desktopSettings.launchAtLogin, t('launchAtLogin'))) +
      (desktopSettings.monitor ? '' : row('stHostOld', 'stHostOldHint', '')));
  }
  function features() {
    const flags = [['agent', 'agents', 'stFeatAgent'], ['image', 'image', 'stFeatImage'], ['video', 'video', 'stFeatVideo'], ['skills', 'skills', 'stFeatSkills'], ['mcp', 'mcp', 'stFeatMcp']];
    return card('featureSwitches', flags.map(([name, key, desc]) => row(key, desc, toggle('data-feature="' + name + '"', summary.features[name] !== false, t(key)))).join(''), 'stFeaturesHint');
  }

  function about() {
    const v = app.payload?.version || '';
    return '<div class="st-about"><img src="/icon.png" width="64" height="64" alt=""><div><h3>IKUN Studio</h3><p>' + h('stVersion', { version: v }) + '</p><p class="hint">' + h('aboutGuide') + '</p></div></div>' +
      card('stAboutInfo', (app.payload ? row('stDataDir', app.payload.paths.data, action('stOpenFolder', 'st-open-folder', 'data', { iconName: 'folder' })) : '') +
        row('stConfigDir', 'stConfigHint', action('stOpenConfig', 'st-open-folder', 'config', { iconName: 'folder' })) +
        row('stShortcuts', 'stShortcutsHint', '<button type="button" class="button micro" data-action="settings-tab" data-id="shortcuts">' + icon('keyboard') + h('stShortcuts') + '</button>') +
        row('stDocs', 'stDocsHint', ''));
  }

  // ---------- AI 助手（对话即创作） ----------
  function assistantSection() {
    const a = app.settings?.assistant;
    if (!a) return loading();
    return card('stAssistantIdentity',
      row('stAssistantName', 'stAssistantNameHint', '<input data-app="assistant.name" maxlength="20" value="' + esc(a.name || 'IKUN') + '" class="bg-num">') +
      sw('assistant.evolve', 'stEvolve', 'stEvolveHint', a.evolve !== false) +
      sw('assistant.evolveAuto', 'stEvolveAuto', 'stEvolveAutoHint', a.evolveAuto !== false) +
      row('stEvolveEvery', 'stEvolveEveryHint', select('assistant.evolveEvery', [5, 10, 20, 50].map((n) => ({ value: n, label: t('stEvolveEveryN', { n }) })), a.evolveEvery || 10)) +
      row('evoTitle', '', '<button type="button" class="button micro" data-action="go-page" data-id="evolution">' + h('evoOpen') + '</button>')) +
      card('stAssistantTools',
      sw('assistant.tools', 'stAssistantTools', 'stAssistantToolsHint', a.tools) +
      row('stApproval', 'stApprovalHint', select('assistant.approval', [{ value: 'paid', label: t('stApprovalPaid') }, { value: 'always', label: t('stApprovalAlways') }, { value: 'never', label: t('stApprovalNever') }], a.approval)) +
      row('stMaxSteps', 'stMaxStepsHint', select('assistant.maxSteps', [3, 6, 10, 20].map((n) => ({ value: n, label: t('stSteps', { n }) })), a.maxSteps))) +
      card('stContextMemory',
        row('stContextTokens', 'stContextTokensHint', select('assistant.contextTokens', [8000, 16000, 32000, 64000, 128000, 200000].map((n) => ({ value: n, label: Math.round(n / 1000) + 'K' })), a.contextTokens)) +
        sw('assistant.autoCompact', 'stAutoCompact', 'stAutoCompactHint', a.autoCompact) +
        sw('assistant.memory', 'stMemory', 'stMemoryHint', a.memory) +
        sw('assistant.autoMemory', 'stAutoMemory', 'stAutoMemoryHint', a.autoMemory)) +
      memoryList();
  }
  function memoryList() {
    const list = app.memories;
    if (!list) { void loadMemories(); return loading(); }
    const projectName = (id) => summary.projects.find((p) => p.id === id)?.name || '';
    const rows = list.map((m) => '<div class="st-row st-memory"><div class="st-row-text"><strong>' + esc(m.text) + '</strong><small>' +
      esc([m.projectId ? projectName(m.projectId) : t('stAllProjects'), t('stBySource_' + m.source), dateTime(m.updatedAt, true)].filter(Boolean).join(' · ')) + '</small></div><div class="st-row-control">' +
      action('stEdit', 'st-memory-edit', m.id) + action('stDeleteMemory', 'st-memory-delete', m.id, { variant: 'micro danger' }) + '</div></div>').join('');
    return '<section class="st-card-wrap"><header><h3>' + h('stMemories') + '</h3><div>' + action('stAddMemory', 'st-memory-edit', '', { variant: 'primary', iconName: 'plus' }) + '</div></header><div class="st-card">' +
      (rows || '<p class="hint st-pad">' + h('stMemoriesEmpty') + '</p>') + '</div></section>';
  }
  async function loadMemories() {
    if (app.memoriesLoading) return;
    app.memoriesLoading = true;
    try { app.memories = (await api('/studio/memories')).memories; } catch (error) { app.memories = []; showToast(error.message, true); }
    app.memoriesLoading = false;
    rerender();
  }
  Object.assign(actions, {
    'st-memory-edit': (id) => {
      const m = id ? app.memories.find((x) => x.id === id) : null;
      const projects = [{ value: '', label: t('stAllProjects') }, ...summary.projects.map((p) => ({ value: p.id, label: p.name }))];
      showDialog(m ? 'stEditMemory' : 'stAddMemory', '<label class="field"><span>' + h('stMemoryText') + '</span><textarea name="text" rows="3" maxlength="500" required>' + esc(m?.text || '') + '</textarea></label>' +
        '<label class="field"><span>' + h('stMemoryScope') + '</span><select name="project">' + projects.map((o) => '<option value="' + esc(o.value) + '"' + ((m?.projectId || '') === o.value ? ' selected' : '') + '>' + esc(o.label) + '</option>').join('') + '</select></label>', async (data) => {
        await api('/studio/memories', { method: 'PUT', body: { id: m?.id, text: data.get('text').trim(), projectId: data.get('project') } });
        app.memories = null;
        rerender();
      });
    },
    'st-memory-delete': async (id) => {
      await api('/studio/memories/' + asId(id), { method: 'DELETE' });
      app.memories = app.memories.filter((m) => m.id !== id);
      rerender();
    }
  });

  // ---------- 插件 ----------
  function pluginsSection() {
    const p = app.plugins;
    if (!p) { void loadPlugins(); return loading(); }
    if (p.error) return card('plugins', '<p class="row-error st-pad">' + esc(p.error) + '</p>');
    const found = (ok) => '<span class="wb-chip-status ' + (ok ? 'completed' : 'idle') + '">' + h(ok ? 'stFound' : 'stNotFound') + '</span>';
    const toolList = (tools) => '<small class="st-tools">' + h('stPluginTools') + '：' + tools.map((tool) => esc(tool.title)).join('、') + '</small>';
    const extra = {
      jianying: row('stJianyingDrafts', 'stJianyingDraftsHint', '<input id="stPathJianying" maxlength="700" value="' + esc(p.paths.jianyingDrafts) + '" placeholder="' + esc(p.detected.jianyingDrafts || '%LOCALAPPDATA%\\JianyingPro\\User Data\\Projects\\com.lveditor.draft') + '">' + found(p.detected.jianyingDrafts), { stack: true }),
      davinci: row('stPythonPath', 'stPythonPathHint', '<input id="stPathPython" maxlength="700" value="' + esc(p.paths.python) + '" placeholder="py">' +
        '<span class="wb-chip-status ' + (p.detected.resolve ? 'completed' : 'idle') + '">' + h(p.detected.resolve ? 'stResolveFound' : 'stResolveMissing') + '</span>', { stack: true }),
      blender: row('stBlenderPath', 'stBlenderPathHint', '<input id="stPathBlender" maxlength="700" value="' + esc(p.paths.blender) + '" placeholder="' + esc(p.detected.blender || 'C:\\Program Files\\Blender Foundation\\Blender 4.5\\blender.exe') + '">' + found(p.detected.blender), { stack: true })
    };
    const builtin = card('stPluginsBuiltin', p.builtin.map((plugin) =>
      '<div class="st-row"><div class="st-row-text"><strong>' + esc(locale === 'en-US' ? plugin.enName : plugin.name) + '</strong><small>' + esc(plugin.description) + '</small>' + toolList(plugin.tools) + '</div><div class="st-row-control">' +
      toggle('data-plugin-enable="' + plugin.id + '"', plugin.enabled, plugin.name) + '</div></div>' + (plugin.enabled ? extra[plugin.id] : '')).join('') +
      '<div class="st-row"><div class="st-row-text"></div><div class="st-row-control">' + action('stSavePaths', 'st-plugin-paths', '', { variant: 'primary' }) + '</div></div>', 'stPluginsBuiltinHint');
    const custom = card('stPluginsCustom', (p.custom.length ? p.custom.map((plugin) => '<div class="st-row"><div class="st-row-text"><strong>' + esc(plugin.name) + (plugin.version ? ' <span class="muted">' + esc(plugin.version) + '</span>' : '') + '</strong><small>' +
      esc(plugin.error || plugin.description || '') + '</small>' + (plugin.tools.length ? toolList(plugin.tools) : '') + '</div><div class="st-row-control">' + (plugin.error ? '' : toggle('data-plugin-enable="' + plugin.id + '"', plugin.enabled, plugin.name)) + '</div></div>').join('')
      : '<p class="hint st-pad">' + h('stNoCustomPlugins') + '</p>') +
      '<div class="st-row"><div class="st-row-text"></div><div class="st-row-control">' + action('stOpenPlugins', 'st-open-folder', 'plugins', { iconName: 'folder' }) + action('stCreateExample', 'st-plugin-example', '', { iconName: 'plus' }) + '</div></div>', 'stPluginsCustomHint');
    const mcp = card('stPluginsMcp', row('stPluginsMcp', 'stPluginsMcpHint', action('stOpenMcp', 'go-page', 'mcp', { iconName: 'mcp' })));
    return builtin + custom + mcp;
  }
  async function loadPlugins() {
    if (app.pluginsLoading) return;
    app.pluginsLoading = true;
    try { app.plugins = await api('/plugins'); } catch (error) { app.plugins = { error: error.message }; }
    app.pluginsLoading = false;
    rerender();
  }
  async function savePlugins(body) {
    try { app.plugins = await api('/plugins', { method: 'PUT', body }); showToast(t('saved')); } catch (error) { showToast(error.message, true); }
    rerender();
  }
  document.addEventListener('change', (event) => {
    const id = event.target.dataset?.pluginEnable;
    if (id) void savePlugins({ enabled: { [id]: event.target.checked } });
  });
  Object.assign(actions, {
    'st-plugin-paths': () => savePlugins({ paths: { jianyingDrafts: byId('stPathJianying')?.value.trim(), blender: byId('stPathBlender')?.value.trim(), python: byId('stPathPython')?.value.trim() } }),
    'st-plugin-example': async () => { try { app.plugins = await api('/plugins/example', { method: 'POST', body: {} }); } catch (error) { showToast(error.message, true); } rerender(); }
  });

  // ---------- 开放 API（MCP 服务器） ----------
  // 令牌隐藏时，配置片段里的令牌也打码显示；复制按钮始终复制完整内容。
  const codeBlock = (text) => '<div class="st-code"><pre>' + esc(app.openApiShow || !app.openApi?.token ? text : text.split(app.openApi.token).join(app.openApi.token.slice(0, 9) + '••••••')) + '</pre><button type="button" class="button micro" data-action="wb-copy-command" data-id="' + esc(text) + '">' + h('stCopy') + '</button></div>';
  function openApiSection() {
    const o = app.openApi;
    if (!o) { void loadOpenApi(); return loading(); }
    if (o.error) return card('openApi', '<p class="row-error st-pad">' + esc(o.error) + '</p>');
    const head = card('stOpenApiService', row('stOpenApiEnable', 'stOpenApiEnableHint', toggle('data-open-api="enabled"', o.enabled, t('stOpenApiEnable'))) +
      '<p class="hint st-pad">' + h('stOpenApiBilling') + '</p>');
    if (!o.enabled) return head + '<p class="hint">' + h('stOpenApiOff') + '</p>';
    const shown = app.openApiShow;
    const token = shown ? o.token : o.token.slice(0, 9) + '•'.repeat(18);
    const tokenRow = row('stToken', 'stTokenHint', '<code class="st-token">' + esc(token) + '</code>' +
      '<button type="button" class="button micro" data-action="st-token-show">' + h(shown ? 'stHide' : 'stShow') + '</button>' +
      '<button type="button" class="button micro" data-action="wb-copy-command" data-id="' + esc(o.token) + '">' + h('stCopy') + '</button>' +
      '<button type="button" class="button micro danger" data-action="st-token-regen">' + h('stRegenerate') + '</button>');
    const c = o.clients;
    const clients = card('stConnectClients',
      row('MCP URL', '', codeBlock(c.url), { stack: true }) +
      row('stClientClaudeCode', 'stClientClaudeCodeHint', codeBlock(c.claudeCode), { stack: true }) +
      row('stClientCursor', 'stClientCursorHint', codeBlock(c.cursor), { stack: true }) +
      row('stClientDesktop', 'stClientDesktopHint', codeBlock(c.claudeDesktop), { stack: true }) +
      row('stClientRest', 'stClientRestHint', codeBlock(c.curl), { stack: true }), 'stConnectHint');
    const tools = card('stOpenTools', o.tools.map((tool) => row(tool.title, tool.description, '<code>' + esc(tool.name) + '</code>' + (tool.readOnly ? '<span class="wb-badge">' + h('stReadOnly') + '</span>' : ''))).join(''));
    return head + card('stToken', tokenRow) + clients + tools;
  }
  async function loadOpenApi() {
    if (app.openApiLoading) return;
    app.openApiLoading = true;
    try { app.openApi = await api('/open-api'); } catch (error) { app.openApi = { error: error.message }; }
    app.openApiLoading = false;
    rerender();
  }
  async function saveOpenApi(body) {
    try { app.openApi = await api('/open-api', { method: 'PUT', body }); } catch (error) { showToast(error.message, true); }
    rerender();
  }
  document.addEventListener('change', (event) => {
    if (event.target.dataset?.openApi === 'enabled') void saveOpenApi({ enabled: event.target.checked });
  });
  Object.assign(actions, {
    'st-token-show': () => { app.openApiShow = !app.openApiShow; rerender(); },
    'st-token-regen': () => showDialog('stRegenerate', '<p>' + h('stRegenerateConfirm') + '</p>', async () => { app.openApiShow = true; await saveOpenApi({ regenerate: true }); }, { confirm: 'stRegenerate' })
  });

  // ---------- 布局：分组导航 + 搜索（参考 Cherry Studio 分组、ComfyUI 设置搜索） ----------
  const NAV = [
    ['stGroupPrefs', [['preferences', 'settings'], ['notifications', 'alert'], ['shortcuts', 'keyboard'], ['usage', 'chart'], ['budget', 'chart']]],
    ['stGroupCreate', [['assistant', 'agent'], ['creative', 'spark'], ['audio', 'music'], ['editing', 'scissors']]],
    ['stGroupModels', [['providers', 'plug'], ['tools', 'mcp'], ['plugins', 'frame'], ['openApi', 'api'], ['featureSwitches', 'check']]],
    ['stGroupSystem', [['environment', 'plug'], ['network', 'refresh'], ['storage', 'folder'], ['desktop', 'panel'], ['about', 'note']]]
  ];
  const SEARCHABLE = ['environment', 'assistant', 'plugins', 'openApi', 'preferences', 'notifications', 'shortcuts', 'creative', 'editing', 'featureSwitches', 'network', 'storage', 'desktop', 'about'];
  let query = '';
  function searchResults(sections) {
    return SEARCHABLE.filter((tab) => sections[tab]).map((tab) => '<section class="st-result" data-tab="' + tab + '"><button type="button" class="st-result-head" data-action="settings-tab" data-id="' + tab + '">' + h(tab) + icon('chevron') + '</button>' + sections[tab]() + '</section>').join('') +
      '<p class="empty-state" id="stNoResults" hidden>' + h('noMatches') + '</p>';
  }
  function filterResults() {
    const box = byId('stContent');
    if (!box || !query) return;
    const q = query.toLocaleLowerCase(locale);
    let any = false;
    for (const section of box.querySelectorAll('.st-result')) {
      const tabHit = t(section.dataset.tab).toLocaleLowerCase(locale).includes(q);
      let sectionAny = false;
      for (const wrap of section.querySelectorAll('.st-card-wrap')) {
        const titleHit = wrap.querySelector('header')?.textContent.toLocaleLowerCase(locale).includes(q);
        let wrapAny = false;
        for (const r of wrap.querySelectorAll('.st-row')) {
          const hit = tabHit || titleHit || r.textContent.toLocaleLowerCase(locale).includes(q) || [...r.querySelectorAll('option')].some((o) => o.textContent.toLocaleLowerCase(locale).includes(q));
          r.hidden = !hit;
          wrapAny ||= hit;
        }
        wrap.hidden = !wrapAny;
        sectionAny ||= wrapAny;
      }
      for (const extra of section.querySelectorAll('.st-hero, .st-about')) extra.hidden = !tabHit;
      section.hidden = !sectionAny && !tabHit;
      any ||= !section.hidden;
    }
    byId('stNoResults').hidden = any;
  }
  function renderLayout(sections, current) {
    const tabs = new Set(Object.keys(sections));
    const nav = NAV.map(([group, items]) => {
      const visible = items.filter(([tab]) => tabs.has(tab));
      if (!visible.length) return '';
      return '<p class="st-nav-group">' + h(group) + '</p>' + visible.map(([tab, glyph]) => '<button type="button" class="nav-item' + (!query && current === tab ? ' current' : '') + '" data-action="settings-tab" data-id="' + tab + '"' + (!query && current === tab ? ' aria-current="page"' : '') + '>' + icon(glyph) + '<span>' + h(tab) + '</span></button>').join('');
    }).join('');
    const lead = current === 'providers' ? card('stQuickConnect', row('wbConnect', 'stQuickConnectHint', action('wbConnect', 'go-page', 'connect', { variant: 'primary', iconName: 'plug' }))) : '';
    const body = query ? searchResults(sections) : '<h2 class="st-title">' + h(current) + '</h2>' + lead + sections[current]();
    return pageHeading('settings', 'settingsGuide') + '<div class="settings-layout st-layout"><nav class="settings-navigation st-nav" aria-label="' + h('settings') + '">' +
      '<label class="st-search">' + icon('search') + '<input id="stSearch" type="search" placeholder="' + h('stSearch') + '" aria-label="' + h('stSearch') + '" value="' + esc(query) + '" autocomplete="off"></label>' + nav +
      '</nav><div class="settings-content st-content" id="stContent">' + body + '</div></div>';
  }

  globalThis.ikunSettings = {
    renderLayout,
    about,
    ui: { row, card, label },
    sections: { preferences, creative, network, editing, notifications, storage, usage, shortcuts, desktop, featureSwitches: features, environment, openApi: openApiSection, assistant: assistantSection, plugins: pluginsSection }
  };

  // ---------- 交互 ----------
  const rerender = () => { if (page === 'settings') renderPage(); };
  document.addEventListener('change', (event) => {
    const el = event.target;
    if (el.name === 'stProxyMode') {
      app.settings.network.proxyMode = el.value;
      const url = byId('stProxyUrl');
      if (url) url.disabled = el.value !== 'custom';
      return;
    }
    const path = el.dataset?.app;
    if (!path || !app.settings) return;
    let value = el.type === 'checkbox' ? el.checked : el.value;
    if (el.type === 'number' || ['ui.fontScale', 'editor.fps', 'assistant.maxSteps', 'assistant.contextTokens', 'assistant.evolveEvery'].includes(path)) value = Number(value);
    if (path === 'notify.system' && value && !window.chrome?.webview && 'Notification' in window && Notification.permission === 'default') void Notification.requestPermission();
    queue(path, value, el.tagName === 'TEXTAREA' || el.type === 'text' || !el.type ? 300 : 100);
    if (['creative.models.image', 'creative.models.video', 'editor.exportDir'].includes(path)) setTimeout(rerender, 700);
  });
  Object.assign(actions, {
    'st-save-network': async () => {
      const ok = await flush({ network: {
        proxyMode: app.settings.network.proxyMode, proxyUrl: byId('stProxyUrl').value.trim(), bypass: byId('stBypass').value.trim(),
        timeout: Number(byId('stTimeout').value), connectTimeout: Number(byId('stConnectTimeout').value)
      } });
      if (ok) rerender();
    },
    'st-test-network': async () => {
      app.network = 'busy';
      byId('stTestResults').innerHTML = testResults();
      try {
        const result = await api('/app-settings/network-test', { method: 'POST', body: { url: byId('stTestUrl').value.trim() } });
        app.network = result.results;
        app.payload.network = result.network;
      } catch (error) { app.network = null; showToast(error.message, true); }
      const box = byId('stTestResults');
      if (box) box.innerHTML = testResults();
    },
    'st-ffmpeg': async () => { if (await flush({ ffmpegPath: byId('stFfmpegPath').value.trim() })) rerender(); },
    'st-open-folder': async (target) => {
      const result = await api('/app-settings/open-folder', { method: 'POST', body: { target } });
      if (!result.ok) showToast(t('stOpenedPath', { path: result.path }));
    },
    'st-clean': async (target) => {
      const run = async () => {
        const result = await api('/app-settings/storage/clean', { method: 'POST', body: { target } });
        showToast(target === 'cache' ? t('stCacheCleared', { count: result.cleared }) : t('stCleaned', { count: result.cleared, size: bytes(result.bytes) }));
        app.storage = await api('/app-settings/storage');
        rerender();
      };
      if (target === 'trash') showDialog('stCleanTrash', '<p>' + h('stTrashConfirm', { count: app.storage?.sizes.trash.files || 0 }) + '</p>', run, { confirm: 'stCleanTrash' });
      else await run();
    },
    'st-backup': async () => {
      const data = await api('/app-settings/backup');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      const d = new Date();
      link.download = 'ikun-studio-backup-' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '.json';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    },
    'st-restore': () => pickFiles('.json,application/json', async ([file]) => {
      if (!file) return;
      let backup;
      try { backup = JSON.parse(await file.text()); } catch { return showToast(t('stBadBackup'), true); }
      if (backup?.kind !== 'ikun-studio-backup') return showToast(t('stBadBackup'), true);
      const w = backup.workbench || {};
      showDialog('stRestoreTitle', '<p class="hint">' + h('stRestoreInfo', { time: dateTime(backup.exportedAt, true), version: backup.version || '?', plans: records(w.plans).length, canvases: records(w.canvases).length, apis: records(w.apis).length }) + '</p>' +
        '<label class="checkbox"><input type="checkbox" name="settings" checked>' + h('stRestoreSettings') + '</label><label class="checkbox"><input type="checkbox" name="data" checked>' + h('stRestoreData') + '</label>', async (form) => {
        const result = await api('/app-settings/restore', { method: 'POST', body: { backup, settings: form.get('settings') === 'on', data: form.get('data') === 'on' } });
        await load();
        showToast(t('stRestored', result));
        rerender();
      }, { confirm: 'stImportBackup' });
    }),
    'st-notify-test': () => notify('IKUN Studio', t('ntTest'), true, true),
    'st-accent': (name) => { queue('ui.accent', name, 50); rerender(); },
    'env-install': async (target) => { await api('/environment/install', { method: 'POST', body: { target } }); await loadEnv(); rerender(); },
    'env-install-all': async () => {
      const missing = (app.env?.items || []).filter((item) => item.required && item.status === 'missing' && item.install);
      for (const item of missing) await api('/environment/install', { method: 'POST', body: { target: item.id } }).catch((error) => showToast(error.message, true));
      await loadEnv(); rerender();
    },
    'env-recheck': async () => { app.env = null; rerender(); await loadEnv(); rerender(); }
  });

  // 打开设置页时加载需要的数据
  const baseEnter = globalThis.ikunWorkbench.enter;
  globalThis.ikunWorkbench.enter = async (current) => {
    await baseEnter(current);
    if (current !== 'settings') return;
    try {
      await load();
      if (settingsTab === 'storage' || !app.storage) app.storage = await api('/app-settings/storage');
      if (settingsTab === 'environment' || !app.env) await loadEnv();
    } catch (error) { showToast(error.message, true); }
    rerender();
  };
  document.addEventListener('input', (event) => {
    if (event.target.id !== 'stSearch') return;
    query = event.target.value.trim();
    const caret = event.target.selectionStart;
    renderPage();
    const input = byId('stSearch');
    input?.focus();
    input?.setSelectionRange(caret, caret);
  });
  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === ',') { event.preventDefault(); selectPage('settings'); return; }
    if (page !== 'settings') return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') { event.preventDefault(); byId('stSearch')?.focus(); }
    else if (event.key === 'Escape' && event.target.id === 'stSearch' && query) { event.preventDefault(); query = ''; rerender(); byId('stSearch')?.focus(); }
  });
  WB.mounts.settings = () => filterResults();
  document.addEventListener('click', (event) => {
    const tab = event.target.closest('[data-action="settings-tab"]');
    if (tab && query) { query = ''; setTimeout(rerender, 0); }
    if (tab?.dataset.id === 'environment') setTimeout(async () => { await loadEnv(); rerender(); }, 0);
    if (tab?.dataset.id === 'storage') setTimeout(async () => { app.storage = await api('/app-settings/storage').catch(() => app.storage); rerender(); }, 0);
  });

  // ---------- 通知 ----------
  let audio = null;
  function chime(ok) {
    try {
      audio ||= new AudioContext();
      const now = audio.currentTime;
      (ok ? [660, 880] : [440, 330]).forEach((freq, i) => {
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, now + i * 0.16);
        gain.gain.exponentialRampToValueAtTime(0.18, now + i * 0.16 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.16 + 0.3);
        osc.connect(gain).connect(audio.destination);
        osc.start(now + i * 0.16);
        osc.stop(now + i * 0.16 + 0.32);
      });
    } catch { /* 没有音频设备 */ }
  }
  function notify(title, body, ok = true, force = false) {
    const n = app.settings?.notify;
    if (!n) return;
    const focused = document.hasFocus() && !document.hidden;
    if (!force && n.onlyBackground && focused) { showToast(title + (body ? ' · ' + body : ''), !ok); return; }
    if (n.sound) chime(ok);
    if (!n.system) { showToast(title + (body ? ' · ' + body : ''), !ok); return; }
    if (window.chrome?.webview && desktopSettings.notify) { nativeMessage('ikun:notify:' + title + '\n' + (body || '')); return; }
    if ('Notification' in window) {
      if (Notification.permission === 'granted') { new Notification(title, { body, icon: '/icon.png' }); return; }
      if (Notification.permission === 'default') { void Notification.requestPermission().then((p) => { if (p === 'granted') new Notification(title, { body, icon: '/icon.png' }); }); return; }
      if (force) showToast(t('stNotifyBlocked'), true);
    }
    showToast(title + (body ? ' · ' + body : ''), !ok);
  }
  app.notify = notify;

  const BUSY = new Set(['queued', 'running', 'submitted', 'downloading', 'waitingApproval', 'unknown']);
  const seenTasks = new Map();
  const seenRenders = new Map();
  let baseline = false;
  let renderPoll = 0;
  function watch() {
    if (!app.settings) return;
    for (const task of summary.tasks) {
      const before = seenTasks.get(task.id);
      seenTasks.set(task.id, task.status);
      if (!baseline || !app.settings.notify.tasks || !before || !BUSY.has(before) || BUSY.has(task.status)) continue;
      if (!['completed', 'failed'].includes(task.status)) continue;
      const conv = summary.conversations.find((c) => c.id === task.conversationId);
      const kind = t('kind_' + (task.kind || 'chat'));
      notify(t(task.status === 'completed' ? 'ntTaskDone' : 'ntTaskFailed', { kind }), [conv?.title, task.error].filter(Boolean).join(' · '), task.status === 'completed');
    }
    const renders = records(wb.data?.renders);
    for (const row of renders) {
      const before = seenRenders.get(row.id);
      seenRenders.set(row.id, row.status);
      if (!baseline || !app.settings.notify.renders || !before || !['queued', 'running'].includes(before) || !['completed', 'failed'].includes(row.status)) continue;
      notify(t(row.status === 'completed' ? 'ntRenderDone' : 'ntRenderFailed'), [row.name, row.error || row.warning].filter(Boolean).join(' · '), row.status === 'completed');
    }
    baseline = true;
    // 离开剪辑台后，导出仍在进行时低频查询，保证完成时能提醒
    const active = renders.some((row) => ['queued', 'running'].includes(row.status));
    if (active && page !== 'editor' && Date.now() - renderPoll > 4000) {
      renderPoll = Date.now();
      void loadData().catch(() => {});
    }
  }
  setInterval(watch, 2000);
  window.addEventListener('ikun:graph-finished', (event) => {
    if (!app.settings?.notify.graph) return;
    const { title, status, error } = event.detail || {};
    if (status === 'cancelled') return;
    notify(t(status === 'completed' ? 'ntGraphDone' : 'ntGraphFailed'), [title, error].filter(Boolean).join(' · '), status === 'completed');
  });
  window.addEventListener('ikun:monitor-synced', (event) => {
    if (!app.settings?.notify.monitor) return;
    const { platform, works } = event.detail || {};
    notify(t('ntMonitor'), t('wbCaptured', { name: t('platform_' + platform), count: works }), true);
  });

  // 启动时读取设置（界面大小、启动页等需要尽早生效）
  const boot = () => { void load().catch(() => setTimeout(boot, 1500)); };
  boot();
})();
