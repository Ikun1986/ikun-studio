# IKUN Studio 2.0 本机接口

服务绑定 127.0.0.1，默认端口 5178。Windows 宿主和浏览器备用入口共享数据目录。模型服务中心通过 `GET /api/models` 返回连接、模型、能力来源为用户配置的文本能力、媒体参数和默认连接。所有请求与生成记录均在本机保存。前端只能获取密钥状态和部分掩码。

## 连接

| 操作 | 入口和说明 |
| --- | --- |
| 查看预设与已保存连接 | `GET /api/settings` |
| 保存连接 | `PUT /api/connections`，提交 kind、id（新建省略）、preset、name、baseURL、model、auth、apiKey 和 setDefault。文本连接可加 extraModels 数组和 capabilityMode（auto 或 manual）。可暂时把主模型 ID 留空，通过发现结果加入模型。沿用既有密钥时留空，切换协议或域名时需重新提供。 |
| 读取模型目录 | `POST /api/test`，提交 kind、connectionId。响应包含 ids、modelFound 和 catalog。目录记录可以携带能力、输入输出模态、上下文及输出上限。可用 modelsPath 指定相对于 Base URL 的同源目录路径。 |
| 批量加入可对话模型 | `POST /api/connections/text/:id/models`，提交 `{"ids":["model-a","model-b"]}`。ID 须来自该连接的发现结果。连接尚未选定主模型时会采用第一项。 |
| 删除连接 | `DELETE /api/connections/:kind/:id`，旧版继承连接只允许编辑。 |

语言连接支持 OpenAI Chat Completions、Anthropic Messages、Gemini GenerateContent 和自定义同步 HTTP。Ollama 使用自身的 OpenAI 兼容路由，Base URL 填到 /v1。图片和视频沿用既有适配器。 [OpenAI](https://developers.openai.com/api/docs) · [Anthropic](https://platform.claude.com/docs/en/api/messages) · [Gemini](https://ai.google.dev/api/generate-content)

自动探测不发送生成请求。目录仅返回模型 ID 时，未声明的能力显示为未知。已核对的厂商预设可以补充部分能力。连接的主模型支持手动覆盖视觉、工具调用和流式能力，其余模型分别使用自己的目录元数据。目录明确标出仅支持向量或媒体生成的项目时，该项目不能作为对话模型导入。

## 国内厂商

- DeepSeek 官方连接预填 `deepseek-flash` 和 `deepseek-v4-pro`。百炼、方舟、硅基流动和千帆也可接入各自账号有权限的 DeepSeek 模型，按对应厂商配置 API Key。 [DeepSeek 官方 API](https://api-docs.deepseek.com/) · [DeepSeek 模型目录](https://api-docs.deepseek.com/api/list-models/) · [百炼 DeepSeek](https://help.aliyun.com/zh/model-studio/deepseek-api) · [方舟模型清单](https://console.volcengine.com/ark/region%3Acn-beijing/docs/model-list)
- 文本预设包括通义千问、豆包、Kimi、智谱 GLM、MiniMax、文心、混元、星火、阶跃、小米 MiMo、百川、魔搭和硅基流动。模型可用性取决于连接所用账号、地域和服务开通状态。 [百炼](https://help.aliyun.com/zh/model-studio/compatibility-of-openai-with-dashscope) · [Kimi](https://platform.kimi.com/docs/api/list-models) · [智谱](https://docs.bigmodel.cn/cn/guide/start/quick-start) · [MiniMax](https://platform.minimax.cn/docs/api-reference/text-openai-api) · [千帆](https://cloud.baidu.com/doc/qianfan-api/s/Amwbl43sp) · [腾讯 TokenHub](https://cloud.tencent.com/document/product/1823/130079) · [星火](https://www.xfyun.cn/doc/spark/X1http.html) · [阶跃](https://github.com/stepfun-ai/Step-3.5-Flash/blob/main/README.zh-CN.md) · [小米](https://mimo.mi.com/docs/zh-CN/api/model/list-models-get) · [百川](https://platform.baichuan-ai.com/docs/text-EmbeddingAn) · [魔搭](https://modelscope.cn/docs/model-service/API-Inference/intro) · [硅基流动](https://docs.siliconflow.cn/docs/usercases/use-siliconcloud-in-metis)

对话使用自定义 REST 时，可把请求声明为 `{"submitPath":"/chat","body":{"model":"{{model}}","messages":"{{messages}}"},"resultPath":"output.text"}`。`{{messages}}` 会保留数组结构，`{{prompt}}` 是最后一条用户文字。此适配器读取同步文字结果。凭据填写专用鉴权字段。

自定义 HTTP 支持 JSON 提交模板、返回字段映射、同步 URL/Base64 与视频任务轮询。服务商凭据填鉴权字段。连接使用受保护的专用密钥字段，自定义模板本身是公开配置。自建端点可在可信本地环境选无鉴权。

## 对话与生成

| 操作 | 路径 |
| --- | --- |
| 项目、对话、任务、素材、Agent 总览 | `GET /api/studio` |
| 新建项目 | `POST /api/studio/projects` |
| 新建、查看、更新、删除对话 | `POST /api/studio/conversations`；`GET/PATCH/DELETE /api/studio/conversations/:id` |
| 提交一条创作请求 | `POST /api/studio/conversations/:id/send` |
| 上传本地附件（10 MB） | `POST /api/studio/assets`，提交 name、mime、Base64 data、可选 projectId |
| 读取已归档附件 | `GET /api/studio/assets/:id/content`，支持字节范围 |
| 停止本地等待、重试、确认 Agent 工具 | `POST /api/studio/tasks/:id/cancel`、`/retry`、`/approval` |
| 主题、语言、功能开关 | `PUT /api/studio/preferences` |

提交须包含 requestId 和 mode，mode 可为 chat、agent、image 或 video。text、assetIds、connectionId、model、agentId 和 parameters 根据模式提供。重复 requestId 返回同一个任务。背景任务使用轮询，界面显示实际文本流、状态和失败信息。带远端任务号的视频重启后续查。远端是否受理无法判断时标记未知，避免重复收费。停止本地状态查询与远端取消分开处理。

## Agent 和 MCP

`PUT /api/studio/agents` 创建或更新 Agent。可为 Agent 绑定启用真实工具调用的语言连接、系统提示词、Skills 和可选生成/MCP 工具。模型只会提出调用，每一次真实工具执行要求用户在同一任务审批。媒体工具与手动请求共用生成适配器。

`PUT /api/studio/mcp` 添加 Streamable HTTP 或 STDIO 连接，`GET /api/studio/mcp/:id/tools` 初始化并发现工具。STDIO 使用用户明确填入的本机绝对 EXE 和固定 argv。模型只能请求已连接的工具，不能改命令，输入按发现的 schema 校验。HTTP 凭据由 DPAPI 保存。 [MCP 传输协议](https://modelcontextprotocol.io/specification/2025-06-18/basic/transports)

## 创作工作流（2.3）

| 操作 | 路径 |
| --- | --- |
| 策划、画布、导出记录、平台模板与 FFmpeg 状态 | `GET /api/workbench` |
| 新建、查看、更新、删除策划 | `POST /api/workbench/plans`；`GET/PATCH/DELETE /api/workbench/plans/:id` |
| AI 写脚本、拆分镜、生成标题文案 | `POST /api/workbench/plans/:id/ai`，action 为 script、shots 或 titles，可带 connectionId、model |
| 一句话生成短片策划 | `POST /api/workbench/films`，提交 idea、platform、count、seconds、style、connectionId、model |
| 逐镜生成画面或视频 | `POST /api/workbench/plans/:id/generate`，step 为 image 或 video，可带 shotIds、overwrite、parameters、useReference |
| 按分镜顺序合成成片 | `POST /api/workbench/plans/:id/compose`，提交 size、fit、captions、bgm |
| 剪辑导出 | `POST /api/workbench/renders`；`POST /api/workbench/renders/:id/cancel`；`DELETE /api/workbench/renders/:id` |
| 探测时长、尺寸和音轨 | `GET /api/workbench/assets/:id/probe` |
| 截取视频帧 / 提取音频 | `POST /api/workbench/frame`（assetId、time）；`POST /api/workbench/audio`（assetId） |
| 画布 | `POST /api/workbench/canvases`；`GET/PUT/DELETE /api/workbench/canvases/:id` |
| 指定 FFmpeg 路径 | `PUT /api/workbench/settings`，提交 ffmpegPath，留空自动查找 |
| 大文件导入（最大 8 GB） | `POST /api/workbench/import?name=文件名&projectId=`，请求体为文件原始字节 |
| 重命名、移动、删除素材 | `PATCH /api/studio/assets/:id`（name、projectId）；`DELETE /api/studio/assets/:id` 把文件移到 `data\trash` |

逐镜生成仍调用 `/api/studio/conversations/:id/send`，每个短片共用一个对话，任务出现在任务中心并按服务商计费。生成结果自动回填到分镜；手动指定的素材优先于任务结果。

剪辑导出的 clips 为 `[{assetId, start, end, duration, caption}]`，视频用入点和出点，图片用 duration。size 可为 9:16、16:9、1:1、3:4、4:3、9:16-720、16:9-720 或 source；fit 为 crop、pad 或 blur；quality 为 high、standard 或 small。没有音轨的片段自动补静音，字幕按片段时长烧录。导出一次只运行一个，完成后登记为素材。

FFmpeg 查找顺序：设置中的路径、`IKUN_FFMPEG`、`dist\runtime\ffmpeg.exe`、PATH、常见安装目录和 winget 包目录。缺少 FFmpeg 时，策划、画布和生成照常可用，剪辑、截帧和合成会提示安装。

## 2.4：一键接入、节点工作流、第三方 API、数据看板

| 操作 | 路径 |
| --- | --- |
| 官方预设、Key 获取页、文档和接入状态 | `GET /api/connections/guide` |
| 一键接入 | `POST /api/connections/quick`，提交 kind（text、image、video）、preset、apiKey（可灵国内版为 accessKey、apiSecret），可选 baseURL、setDefault |
| 节点类型、已保存的 API、ComfyUI 地址 | `GET /api/workbench/nodes` |
| 运行画布 / 查询状态 / 停止 | `POST /api/workbench/canvases/:id/run`（nodeIds 只运行这些节点及其上游，forceIds 忽略缓存，force 全部重跑）；`GET …/run`；`POST …/stop` |
| 第三方 API 列表、新建、修改、删除 | `GET/POST /api/workbench/apis`；`PUT/DELETE /api/workbench/apis/:id` |
| 测试第三方 API | `POST /api/workbench/apis/:id/test`，提交 values |
| 解析 cURL | `POST /api/workbench/apis/curl`，提交 command |
| ComfyUI 检测 / 保存地址 | `GET /api/workbench/comfy`；`PUT /api/workbench/comfy`（url） |
| 分析 ComfyUI API 格式工作流 | `POST /api/workbench/comfy/analyze`，提交 workflow |
| 看板汇总 | `GET /api/monitor` |
| 宿主转发创作者中心数据 | `POST /api/monitor/ingest`（platform、url、body），只接受该平台域名下的来源 |
| 同步设置 / API 同步 / 清除 | `PUT /api/monitor/:platform/settings`；`POST /api/monitor/:platform/sync`（youtube、bilibili）；`DELETE /api/monitor/:platform` |

画布节点保存在画布的 nodes 中，可执行节点带 params；连线带 fromPort、toPort 时是数据连线，否则是白板连线。值的形式为 `{type:'text',text}`、`{type:'json',data}` 或 `{type:'image'|'video'|'audio',assetId}`。生图、生视频和 LLM 节点通过现有生成适配器提交，任务和计费与对话中相同；结果登记到素材库。缓存键由节点类型、参数、输入值（及第三方 API 的修改时间）计算，结果保存在 `data\workbench-state.json`。

第三方 API 定义：name、method、url、headers（`[{name,value}]`，Authorization 等自动加密）、body（JSON 模板）、inputs（`[{name,type}]`，type 为 text、image、json）、output（type、path）、poll（enabled、url 含 `{{taskId}}`、taskIdPath、statusPath、resultPath、done、failed、interval、timeout）。

## 2.5：应用设置

| 操作 | 路径 |
| --- | --- |
| 读取设置、当前网络状态、FFmpeg 信息、数据目录、版本 | `GET /api/app-settings` |
| 保存设置（可只提交改动的分组和字段；`ffmpegPath` 一并保存 FFmpeg 路径） | `PUT /api/app-settings` |
| 测试连通性（可提交 url 测试单个网址） | `POST /api/app-settings/network-test` |
| 存储占用 | `GET /api/app-settings/storage` |
| 清理（target 为 trash、tmp、cache） | `POST /api/app-settings/storage/clean` |
| 打开文件夹（target 为 data、images、videos、attachments、trash、backups、exports） | `POST /api/app-settings/open-folder` |
| 导出备份 / 导入备份（settings、data 控制是否恢复设置和内容） | `GET /api/app-settings/backup`；`POST /api/app-settings/restore` |

设置分组：ui（fontScale、startPage、reduceMotion、sendKey）、creative（models、image、video、systemPrompt、imageSuffix、videoSuffix、platform、style、shotCount、seconds、projectId）、network（proxyMode：off / system / custom，proxyUrl、bypass、timeout、connectTimeout）、editor（size、fit、fps、quality、encoder、exportDir）、notify（system、sound、onlyBackground、tasks、renders、graph、monitor）。网络设置通过替换 Node 内置 fetch 的全局连接器生效，默认设置时恢复原连接器。

## 2.5：环境依赖与图标

| 操作 | 路径 |
| --- | --- |
| 检测环境（Node.js、FFmpeg、WebView2、winget、.NET、ComfyUI、Ollama、Git） | `GET /api/environment` |
| 用 winget 安装（target 为 ffmpeg、webview2、node、ollama、git） | `POST /api/environment/install` |
| 安装进度与日志 | `GET /api/environment/jobs/:id` |
| 服务官网图标（只接受白名单域名，缓存 30 天） | `GET /api/icons/:domain` |

## 2.6：开放 API（MCP 服务器）

在「设置 → 开放 API」开启后，工作台把自己的能力开放给其他 AI 工具。所有请求都要带 `Authorization: Bearer <令牌>`，令牌在设置页生成，可随时重新生成（旧令牌立即失效）。只监听 `127.0.0.1`。

| 地址 | 说明 |
| --- | --- |
| `POST /mcp` | MCP Streamable HTTP（JSON-RPC 2.0）：`initialize`、`ping`、`tools/list`、`tools/call`；通知返回 202 |
| `GET /api/open/tools` | 工具清单，OpenAI 函数调用格式（`type: function`） |
| `POST /api/open/tools/<name>` | 直接调用某个工具，请求体就是参数对象，返回工具结果 |
| `GET/PUT /api/open-api` | 设置页用：开关 `{ enabled }`、`{ regenerate: true }`，返回令牌和各客户端的接入配置 |

工具：`ikun_status`、`list_models`、`chat`、`generate_image`（默认等待结果）、`generate_video`（默认立即返回任务号）、`get_task`、`list_assets`、`import_file`（按本机绝对路径复制进素材库）、`create_film`、`list_plans`、`get_plan`、`plan_generate`、`plan_compose`、`edit_video`、`get_render`、`list_canvases`、`run_canvas`。生成结果返回素材的 `id`、`url` 和本机文件 `path`，外部调用都记在「开放 API 调用」对话里。

只支持命令行 MCP 的客户端（如 Claude Desktop）用内置的 stdio 桥：`ikun-core.exe --mcp-stdio --home <数据根> --port <端口>`。它逐行转发 JSON-RPC 到正在运行的工作台，并自己读取令牌；工作台没开时返回明确的错误。

## 2.6：对话即创作、上下文与记忆

- 「AI 创作」的普通对话里，支持工具调用的模型可以直接调用工作台工具（与开放 API 同一套实现）：`generate_image`、`generate_video`、`create_plan`、`plan_generate`、`plan_compose`、`edit_video`、`list_assets` 等，外加 `remember`（记住）和已启用的 MCP 连接（`call_mcp`）。替用户发起的生成请求在对话里隐藏，工具调用折叠显示；结果回到同一对话。是否先确认由 `app-settings.assistant.approval` 决定：`paid`（只确认会计费 / 调外部程序的）、`always`、`never`。
- `POST /api/studio/conversations/:id/context`：`{ action: 'compact' | 'clear' | 'restore' }`。`GET /api/studio/conversations/:id` 额外返回 `context: { tokens, budget, messages, summarized, cleared }`。发给模型的历史按 `assistant.contextTokens` 预算截取，`assistant.autoCompact` 开启时超出 75% 会把较早的消息压缩成摘要。
- 长期记忆：`GET /api/studio/memories`、`PUT /api/studio/memories`（`{ id?, text, projectId? }`）、`DELETE /api/studio/memories/:id`。`assistant.memory` 开启时，全局记忆和当前项目的记忆会带进每次对话的系统提示。

## 2.6：插件

| 地址 | 说明 |
| --- | --- |
| `GET/PUT /api/plugins` | 插件状态（内置、自定义、探测到的路径）；`{ enabled: { id: bool }, paths: { jianyingDrafts, blender, python } }` |
| `POST /api/plugins/tools/<name>` | 调用插件工具 |
| `POST /api/plugins/example` | 在 `data\plugins\hello` 生成示例插件 |

内置工具：`jianying_export`（剪映草稿，按 pyJianYingDraft 的格式生成，支持剪映 5 及以上）、`davinci_export`（FCPXML 1.9 + SRT，达芬奇免费版也能导入）、`davinci_grade`（仅 DaVinci Resolve Studio：用官方脚本接口导入时间线、套 CDL 调色预设或 LUT、可渲染并取回成片）、`blender_render`、`blender_script`（后台运行 Blender）。时间线参数二选一：`plan_id`，或 `clips: [{ asset_id, start, end, duration, caption }]`；另可带 `name`、`size`、`bgm_asset_id`。

自定义插件：`data\plugins\<文件夹>\plugin.json` 声明 `tools: [{ name, title, description, parameters, command, args, timeout }]`。调用时在插件文件夹里启动 `command args`，标准输入是 `{ tool, arguments, output_dir }`，标准输出最后一行应为 JSON 结果（出错时 `{ "error": "原因" }`）；写进 `output_dir` 的图片、视频、音频自动导入素材库。新插件默认停用，在设置里开启后才会出现在 AI 助手和开放 API 的工具里，且「只确认会计费的操作」模式下每次调用都先确认。
