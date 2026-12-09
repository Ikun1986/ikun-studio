# IKUN Studio

IKUN Studio 是一个 Windows AI 创作工作台。可以从一次对话或一条选题开始，接入自己的语言、图像和视频模型，再把分镜、素材、生成任务和成片放在同一个项目中管理。工作台运行在本机，调用云端模型和 MCP 服务时使用你接入的账号。

[下载 Windows x64 版](https://github.com/Ikun1986/ikun-studio/releases/latest) · [安装与使用指南](docs/GETTING-STARTED.md) · [模型与本机 API](docs/API.md)

## 界面预览

**AI 创作工作台**。从同一入口提交对话、图片或视频任务，再进入策划、短片、节点画布和剪辑流程。

![IKUN Studio 简体中文创作工作台，含创作输入和项目流程入口](docs/images/workbench.jpg)

**MCP 服务目录**。在一键登录筛选下可查看 Runway、Figma 和 Notion 预设。

![IKUN Studio 的 MCP 服务目录，展示三个一键 OAuth 登录预设](docs/images/mcp-services.jpg)

## 下载和启动

1. 从本仓库的 [Releases](https://github.com/Ikun1986/ikun-studio/releases) 下载 `IKUN-Studio-2.9.5-windows-x64.zip` 和对应的 `SHA256SUMS.txt`，按[安装指南](docs/GETTING-STARTED.md#下载与校验)校验压缩包。
2. 将 ZIP 整体解压到本地可写文件夹。保留根目录下的 `IKUN Studio.exe`、`IKUN Studio.exe.config` 和 `dist` 的相对位置。
3. 双击根目录的 **IKUN Studio.exe**。运行环境为 Windows x64 和 .NET Framework 4.8。包内含固定版 WebView2 和内嵌 Node 后端。Windows 10 用户请参照[固定版 WebView2 权限](docs/GETTING-STARTED.md#windows-10-固定版-webview2-权限)。

如需 Windows 安装向导，请选择 Release 中的 EXE 安装包。首次使用从左栏「模型接入」配置账号，回到工作台选模型发起对话、生图或生视频。需要剪辑、抽帧、探测素材时长或合成成片时，在「设置 → 环境依赖」查看 FFmpeg / FFprobe 是否可用。

## 能做什么

| 功能 | 使用场景 |
| --- | --- |
| 对话、AI 生图和生视频 | 在对话里切换语言、图像和视频模型。上传参考图、引用已有素材，按模型支持的能力设置尺寸、画幅或时长。 |
| 策划板与 AI 短片 | 写脚本、拆分镜头，逐镜生图或生成视频。自动流水线支持配音和成片合成，也可在检查点停下审片和重做。 |
| 节点画布 | 按端口连接文本、模型、第三方 API 与本机 ComfyUI 工作流，编排可重复运行的创作流程。 |
| 素材库和任务中心 | 按项目查预览、引用和下载素材，查看异步任务的实际状态及失败原因。 |
| 剪辑与导出 | 剪裁和拼接视频，添加字幕、文字、配音、音乐和转场，再导出成片。依赖本机 FFmpeg / FFprobe。 |
| 作品数据看板 | 在连接的平台同步作品数据和走势。支持抖音、小红书、B站和 YouTube，对应数据源需要账号权限或公开接口。 |
| Agent、MCP 和 Skills | 给 Agent 选择技能，通过审批调用配置过的工具。MCP 可发现和分类搜索工具，Skills 可预览并导入 GitHub 原始 `SKILL.md`。 |
| 模型接入与费用控制 | 按服务商预设、兼容 API 或自建网关接入。可设置单价、提交确认和月度预算。可用模型、调用参数和实际价格以服务商账号为准。 |

在兼容网关上可选择 OpenAI Chat Completions、OpenAI Responses、Anthropic Messages 或 Google Gemini 协议。媒体能力由对应连接的模型和接口决定。服务商预设、参数和协议说明见[模型接入文档](docs/API.md)。

## 2.9.5

- 根目录的 Windows 桌面入口使用篮球弹跳和圆形开屏。固定版 WebView2 随包提供，包含简体中文 `zh-CN.pak`。
- Runway、Figma 和 Notion 的 MCP 预设提供浏览器 OAuth 登录。服务目录区分可一键登录、可手动配置及仅提供官方指引的预设。发现工具后可按工具类型或关键词筛选。
- **Skills** 提供 16 个 GitHub 技能条目。可按分类浏览，在应用内阅读上游原始 Markdown，确认后导入本地供 Agent 使用。
- 真实账号授权和付费生成依赖用户的服务权限与额度，本次发布验证未发起真实厂商付费任务。

## 数据与凭据

在「设置 → 存储与数据」查看实际目录，桌面数据默认在 `dist\data`。退出工作台后备份配置目录和数据目录。在应用内保存的模型密钥由 Windows 当前用户加密保护，换电脑或账号后可能需要重新录入。请勿把含凭据的 `.env`、配置备份、登录会话或素材上传到公共仓库。更多说明见[配置与数据目录](config/README.md)和[环境变量与依赖](docs/ENV.md)。

## 从源码开发

在 Windows x64 使用 Node.js 26 和 .NET Framework 4.8 构建。运行 `npm ci` 安装项目开发依赖，然后按 Windows 宿主构建文档提供的 SDK 参数编译。也可用 `setup.cmd` 检测本机依赖。只启动开发服务时运行 `node server.mjs`，通过浏览器访问 `http://127.0.0.1:5178`。

- [Windows 宿主与构建验收](desktop/README.md)
- [上游源码与许可证](docs/UPSTREAM.md)
