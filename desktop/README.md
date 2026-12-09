# Windows 桌面宿主

IKUN Studio 继续使用现有 WinForms 和 WebView2。窗体使用系统原生标题栏、边框和标题按钮，让 Windows 处理拖动、双击最大化、边缘缩放与 Snap Layouts。系统托盘使用同一枚小坤子 ICO。桌面程序优先加载随包提供的固定版 WebView2，也可使用 Windows 已安装的 Evergreen WebView2 Runtime。[WinForms WebView2](https://learn.microsoft.com/microsoft-edge/webview2/gettingstarted/winforms) · [Windows Snap Layouts](https://learn.microsoft.com/windows/apps/desktop/modernize/ui/apply-snap-layout-menu)

构建时使用 `desktop/app.manifest`，并把 `desktop/ikun.exe.config` 复制到根目录作为 `IKUN Studio.exe.config`。两者配合让 .NET Framework 4.8 窗体启用 PerMonitorV2。窗体保存上次正常位置和最大化状态，找不到原屏幕时根据当前工作区重新放置。 [.NET Framework WinForms 高 DPI](https://learn.microsoft.com/dotnet/desktop/winforms/high-dpi-support-in-windows-forms?view=netframeworkdesktop-4.8)

- 桌面程序确认自己是首个实例后启动后端，随后创建窗体。项目中有 `server.mjs` 和有效的 `dist/ikun-node-path.txt` 时使用该文件指定的 Node。便携包使用 `dist/runtime/ikun-core.exe`。两种方式都默认使用 `dist/data`。
- 默认关闭窗口时缩到托盘，后台作业继续运行。同一数据目录只启动一个桌面实例，重复打开会恢复原窗口。托盘可恢复窗口、修改关闭行为、设置是否随 Windows 登录启动、明确退出应用。只有用户打开登录启动开关时才写当前账号的 Run 项。
- WebView2 加载失败时在桌面窗口内显示实际错误。原生桥只接受本机工作台页面的明确设置消息。
- 窗口偏好保存到现有数据目录子文件 data/desktop-window.ini，与模型凭据分别保存。验证时可用 IKUN_HOME、IKUN_PORT 和 WEBVIEW2_USER_DATA_FOLDER 独立指定目录及端口。

## 验收

只验证后端时，执行 `desktop/check-backend.ps1 -Executable '.\IKUN Studio.exe'`。脚本在安装目录内创建临时数据目录并使用本机空闲端口。它调用桌面程序共用的后端启动流程，检查健康接口、工作台 HTML 和 JavaScript，确认后台已退出，再清理临时目录。可用 `-ExpectedRuntime node` 或 `portable` 检查预期的后端方式。

在 Windows 桌面会话执行 `desktop/check-native.ps1 -Executable '.\IKUN Studio.exe'`，按需附加 `-ExpectedVersion`。脚本使用临时数据拉起后台和 WebView2，检查窗口样式及 PerMonitorV2，验证系统最大化、还原、托盘和窗口位置。

## 桌面启动入口

根目录的 `IKUN Studio.exe` 管理窗口、后端、单实例和托盘。固定版 WebView2 位于 `dist\runtime\webview2`。执行 `& '.\IKUN Studio.exe' --check-webview2` 可无窗口检查运行时，设置 `IKUN_STARTUP_TRACE` 可保存版本或错误。

## 在全新检出的源码中编译

1. 在 Windows x64 上安装 Node.js 26 和 .NET Framework 4.8，在仓库根目录运行 npm ci。
2. 下载 [Microsoft.Web.WebView2 1.0.3485.44](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.3485.44)。将 nupkg 解压到临时目录，把 lib/net462 下的 Microsoft.Web.WebView2.Core.dll、Microsoft.Web.WebView2.WinForms.dll 和 runtimes/win-x64/native 下的 WebView2Loader.dll 复制到同一个 SDK 目录。
3. 在仓库根目录运行下列命令，将路径换为实际的 SDK 目录。若需配套固定版 WebView2，加入 -FixedWebView2Dir 参数，传入微软运行时 CAB 完整解压后的目录。使用系统的 Evergreen 运行时可省略该参数。

    powershell.exe -NoProfile -File .\build\build-desktop.ps1 -WebView2Dir 'C:\dev\webview2-sdk'
