# IKUN Studio 安装与使用指南

本指南适用于 **IKUN Studio 2.9.5 Windows x64 安装版和便携版**。日常运行使用 .NET Framework 4.8，包内已提供固定版 WebView2 和 Node 后端。缺少 .NET Framework 时可从微软下载运行时。[.NET Framework 4.8 下载](https://dotnet.microsoft.com/en-us/download/dotnet-framework/net48)

## 使用 EXE 安装

1. 到 [Windows x64 发布页](https://github.com/Ikun1986/ikun-studio/releases/tag/v2.9.5) 下载 `IKUN-Studio-2.9.5-windows-x64-setup.exe` 和 `SHA256SUMS.txt`。将 PowerShell 中 `Get-FileHash -Algorithm SHA256` 的结果与安装包对应的校验值比对。
2. 双击安装包，按向导安装。默认位置是 `%LOCALAPPDATA%\Programs\IKUN Studio`，可从开始菜单或该目录中的 **IKUN Studio.exe** 启动。
3. 安装器随附内嵌 Node 后端和简体中文 WebView2 固定运行时，并设置 Windows 所需的 WebView2 文件夹权限。手动解压便携 ZIP 的用户请看下面的权限步骤。

## 下载与校验

1. 在本仓库 GitHub 的 **Releases** 页面找到 **v2.9.5**，下载资产 `IKUN-Studio-2.9.5-windows-x64.zip` 和 `SHA256SUMS.txt`，放到同一目录。生成好的便携 ZIP 和自动生成的源码压缩包在发布页分别列出。
2. 在下载目录打开 PowerShell，计算 ZIP 的 SHA-256。

   ```powershell
   (Get-FileHash -LiteralPath '.\IKUN-Studio-2.9.5-windows-x64.zip' -Algorithm SHA256).Hash
   Get-Content -LiteralPath '.\SHA256SUMS.txt'
   ```

   将第一条输出与校验文件中对应文件名的 64 位十六进制值比对。若不同，请从同一发布页重新下载并校验。
3. 将 ZIP 完整解压到本机的可写目录。保留下列相对位置后双击 **IKUN Studio.exe**。

   ```text
   IKUN Studio.exe
   IKUN Studio.exe.config
   dist/
     runtime/
       ikun-core.exe
       webview2/
   ```

   可将根目录的 EXE 建立快捷方式。升级时先从系统托盘退出工作台，备份现有配置和数据，再把新版本解压到新目录。 本版 IKUN Studio 启动器没有 Authenticode 签名，Windows 可能显示发布者提示。请核对下载页面和 ZIP 的 SHA-256。

### Windows 10 固定版 WebView2 权限

本包带 **WebView2 158.0.4370.61**，版本文件夹内有包括 `zh-CN.pak` 在内的 168 个语言 PAK。Microsoft 要求 Windows 10 上的非打包 Win32 应用为 WebView2 120 及以上的固定运行时授予两个应用包组读取和执行权限。使用 Windows 10 时，在已解压的根目录打开 PowerShell，运行以下命令后再启动。命令只针对固定运行时文件夹，使用当前安装目录可获得的修改权限。

```powershell
icacls '.\dist\runtime\webview2' /grant '*S-1-15-2-2:(OI)(CI)(RX)'
icacls '.\dist\runtime\webview2' /grant '*S-1-15-2-1:(OI)(CI)(RX)'
```

如果提示拒绝访问，请用对该文件夹有权限的账户重新执行。若以后自行更换到固定版 WebView2 159 或更高版本，Microsoft 的相同权限要求覆盖 Windows 10 和 Windows 11。 [Microsoft 固定版分发说明](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution) · [WebView2 159 变更说明](https://learn.microsoft.com/en-us/microsoft-edge/webview2/release-notes/runtime/159)

## 接入第一个模型

1. 打开左栏「模型接入」，选择你的服务商，输入该服务商的 API Key 后点击「接入」。有自建网关时用「自建网关 / 中转」填写接口地址、协议和模型名。
2. 回到工作台新建对话，在下方选择对话、Agent、生图或生视频对应的模型。检查模型是否支持参考图、文生视频或图生视频，再在右侧设置该模型可用的参数。
3. 发起一次简短测试。生成任务可在「任务」页看真实状态，结果可在会话中复用，也可从「素材库」按项目查找。
4. 需要设上限时，到「设置 → 预算与费用」配置单价和预算策略。不同接口的可用额度和计费由服务商决定。预算记录依赖你填写的价格。

可从「设置 → 模型服务」查看多账号连接及自定义模型。[模型与本机 API](API.md) · [凭据来源与环境变量](ENV.md)

## 从脚本到成片

1. 用「策划板」整理选题、脚本和分镜，或在「AI 短片」页选择自动流水线。
2. 选择模型并生成镜头。需要审片时使用流水线检查点，修正分镜或重做单个镜头后继续。
3. 在「设置 → 配音与字幕」接入支持相应语音接口的账号。需要配音或字幕时，在策划板或剪辑台执行相应动作。
4. 剪辑台能调整画面、文字和音频轨，添加转场、字幕与 BGM，输出成片。剪辑、抽帧、时长检测和合成需要 FFmpeg / FFprobe，日常对话和仅提交图片、视频生成任务可直接使用模型接口。

需要本机处理媒体时，可在 PowerShell 安装 FFmpeg。

```powershell
winget install --id Gyan.FFmpeg -e
```

安装后重新打开应用，在「设置 → 环境依赖」检测。用其他方式安装时，可在剪辑台或设置中指定 `ffmpeg.exe`，并保留同一安装目录的 `ffprobe.exe`。[FFmpeg 下载页](https://ffmpeg.org/download.html)

## MCP 和 Skills

- **MCP 服务**。从服务目录搜索预设。Runway、Figma 和 Notion 可点「OAuth 登录」，在系统浏览器选择账号并确认授权，完成后回到「我的连接」。其他预设可按状态选择凭据配置或查看官方指引。点「发现工具」后可按分类或名称筛选。
- **Skills**。选择 GitHub、内置或本地来源，再按分类或搜索词查找。GitHub 卡片的「查看原文」在应用内展示原始 `SKILL.md`。确认后可「导入到本地」，再在 Agent 设置中选用。导入内容是 Markdown，条目所需的外部命令、附件和服务需自行确认。
- Agent 请求调用生成或 MCP 工具时，工作台会请求审批。首次连接前请检查服务域名、浏览器账号和授权范围。

## 数据、迁移与排错

- **备份**。从 Windows 托盘退出工作台，再备份「设置 → 存储与数据」中显示的配置目录和数据目录，桌面版默认数据目录为 `dist\data`。配置备份可能含有明文环境凭据，请放在仅自己可访问的位置。
- **迁移**。应用内保存的模型凭据与当前 Windows 用户关联。换电脑或换账号时，迁移项目、对话和素材后，重新输入模型密钥并检查 MCP 登录状态。
- **访问范围**。使用云端模型或 MCP 时，所用提示词、素材或工具输入会按操作发送给对应服务。请只在有权限的服务中使用该内容。不要在公开 Issue、日志截图或导出的工程中粘贴 API Key、OAuth 令牌、授权链接或登录 Cookie。
- **打不开**。核对 EXE、同名 `.config` 和 `dist` 是否都已完整解压。确认系统架构、.NET Framework 和 WebView2 文件。Windows 10 再核对本页权限步骤。反馈时提供应用版本、Windows 版本、错误码及脱敏日志。

在应用根目录可用以下命令查看固定版 WebView2 状态。该检查可在命令行完成。

```powershell
& '.\IKUN Studio.exe' --check-webview2
```

本次发布验证覆盖本机便携包和模拟接口流程。其他 Windows 版本、厂商真实授权和付费生成结果取决于本机环境、账号权限与服务状态。
