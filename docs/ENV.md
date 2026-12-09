# 环境变量与依赖

## 模型凭据（可选）

工作台会按各服务商官方文档 / 官方 SDK 使用的变量名读取 API Key。在「模型接入」页顶部能看到检测结果，点「导入」会验证 Key、读取模型目录，并把密钥加密保存（之后可以删掉环境变量）。

同名凭据按以下顺序读取。界面会显示实际发现来源。

1. 启动工作台时已有的进程环境变量。
2. 配置目录的 `.env.local`，其次是同目录的 `.env`。
3. Windows 用户环境变量，随后是系统环境变量。
4. 数据根目录或程序目录里原有的 `.env` 文件。

在「模型接入 → 查看环境配置示例」可查看配置文件的实际路径。把值写入个人环境文件或本机覆盖文件，刷新「模型接入」后导入。启动变量和网关自动接入见 [配置与数据目录](../config/README.md)。

| 服务商 | 变量名 | 用于 |
| --- | --- | --- |
| OpenAI | `OPENAI_API_KEY`（可选 `OPENAI_BASE_URL`） | 对话、生图 |
| Anthropic | `ANTHROPIC_API_KEY`（可选 `ANTHROPIC_BASE_URL`） | 对话 |
| Google Gemini | `GEMINI_API_KEY` 或 `GOOGLE_API_KEY` | 对话、生图、Omni 视频 |
| DeepSeek 官方 | `DEEPSEEK_API_KEY` | 对话 |
| 阿里云百炼 | `DASHSCOPE_API_KEY` | 通义千问、DeepSeek（百炼）、Qwen Image、万相视频 |
| 火山方舟 | `ARK_API_KEY` | 豆包、DeepSeek（方舟）、Seedream、Seedance |
| 月之暗面 Kimi | `MOONSHOT_API_KEY`（也认 `KIMI_API_KEY`） | 对话 |
| 智谱 GLM | `ZAI_API_KEY`（也认旧名 `ZHIPUAI_API_KEY`） | 对话 |
| 腾讯 TokenHub / 混元 | `TOKENHUB_API_KEY` 或 `HUNYUAN_API_KEY` | 对话 |
| 百度千帆 | `QIANFAN_API_KEY` | 对话 |
| MiniMax | `MINIMAX_API_KEY` | 对话 |
| 讯飞星火 | `SPARK_API_PASSWORD` | 对话（填 HTTP APIPassword） |
| 阶跃星辰 | `STEPFUN_API_KEY` | 对话 |
| 百川 | `BAICHUAN_API_KEY` | 对话 |
| 魔搭 ModelScope | `MODELSCOPE_API_KEY` 或 `MODELSCOPE_SDK_TOKEN` | 对话 |
| 小米 MiMo | `MIMO_API_KEY` | 对话 |
| 硅基流动 | `SILICONFLOW_API_KEY` | 对话、生图 |
| 可灵 4.0 | `KLING_API_KEY` | 视频 |
| 可灵官方 JWT | `KLING_ACCESS_KEY` + `KLING_SECRET_KEY` | 视频 |
| Ollama | `OLLAMA_HOST` | 本机模型地址 |

OpenAI、Anthropic、Gemini、阿里云百炼、火山方舟、Kimi、智谱、腾讯混元的变量名出自各自官方文档；其余是社区通用写法。

在 Windows PowerShell 当前会话设置环境变量后，从同一终端启动工作台。

```powershell
$env:DASHSCOPE_API_KEY = 'YOUR_API_KEY'
& '.\IKUN Studio.exe'
```

如果 Windows 用户环境是凭据的有效来源，更新后刷新「模型接入」即可重新检测。若同名变量已被启动进程继承，更新启动环境后重新打开工作台。

macOS 或 Linux 运行源码时，在同一终端设置环境变量并启动 Node。

```sh
export DASHSCOPE_API_KEY='YOUR_API_KEY'
node server.mjs
```

## 软件依赖

「设置 → 环境依赖」会检查可用组件。Windows 桌面窗口需要 .NET Framework 4.8，以及随包的固定版 WebView2 或系统 Evergreen WebView2。便携包的后端已内嵌 Node，源码运行和构建使用本机 Node。

剪辑和合成需要 FFmpeg。ComfyUI、Ollama、Git 及插件相关的剪映专业版、Python、Blender 和 uv 按功能选装。若使用 DaVinci Resolve，请从官网下载安装。相关调色渲染功能需要 DaVinci Resolve Studio。
