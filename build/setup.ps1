param(
    [switch] $SkipInstall,   # 不安装缺少的依赖，只检测
    [switch] $SkipBuild,     # 不重新生成桌面程序
    [switch] $NoShortcut,    # 不创建快捷方式
    [switch] $Yes,           # 需要关闭正在运行的工作台时不再询问
    [string] $WebView2Dir    # 可选的 WebView2 SDK DLL 目录
)
# IKUN Studio 一键配置：检测并安装运行环境、重新生成桌面程序、创建带图标的快捷方式。
# 兼容 Windows PowerShell 5.1。可重复运行，已就绪的步骤会跳过。

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $root 'dist'
$exe = Join-Path $root 'IKUN Studio.exe'
$script:problems = @()

function Step($text) { Write-Host ''; Write-Host ('== ' + $text) -ForegroundColor Cyan }
function Ok($text) { Write-Host ('  [OK] ' + $text) -ForegroundColor Green }
function Warn($text) { Write-Host ('  [!]  ' + $text) -ForegroundColor Yellow; $script:problems += $text }
function Info($text) { Write-Host ('       ' + $text) }

function Refresh-Path {
    $machine = [Environment]::GetEnvironmentVariable('Path', 'Machine')
    $user = [Environment]::GetEnvironmentVariable('Path', 'User')
    $env:Path = ($machine, $user, (Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links')) -join ';'
}

function Test-Winget { return [bool](Get-Command winget -ErrorAction SilentlyContinue) }

function Install-Package($id, $name) {
    if ($SkipInstall) { Warn ($name + ' 未安装（已按 -SkipInstall 跳过安装）'); return $false }
    if (!(Test-Winget)) { Warn ('没有 winget，无法自动安装 ' + $name + '。请从 Microsoft Store 安装「应用安装程序」后重试，或手动安装。'); return $false }
    Info ('正在用 winget 安装 ' + $name + ' ……')
    & winget install --id $id -e --source winget --accept-source-agreements --accept-package-agreements --disable-interactivity
    $code = $LASTEXITCODE
    Refresh-Path
    if ($code -eq 0 -or $code -eq -1978335189) { Ok ($name + ' 安装完成'); return $true }
    Warn ($name + ' 安装失败（winget 退出代码 ' + $code + '）')
    return $false
}

# ---------- 0. 解除锁定 ----------
# 从网络或同步工具拿到的文件带有「来自网络」标记，双击 exe 会弹「无法验证发布者」。项目里的程序文件统一解除锁定（不包括 data 数据和 node_modules）。
Step '解除程序文件的网络标记'
$unblocked = 0
foreach ($item in (Get-ChildItem -LiteralPath $root -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.FullName -notmatch '\\(node_modules|data|backups)\\' })) {
    if (Get-Item -LiteralPath $item.FullName -Stream Zone.Identifier -ErrorAction SilentlyContinue) { Unblock-File -LiteralPath $item.FullName -ErrorAction SilentlyContinue; $unblocked++ }
}
Ok ('已解除 ' + $unblocked + ' 个文件的网络标记')

# ---------- 1. Node.js ----------
Step '检查 Node.js（重新生成桌面程序和源码运行需要）'
$nodeFile = Join-Path $dist 'ikun-node-path.txt'
$node = $null
if (Test-Path -LiteralPath $nodeFile) {
    $saved = (Get-Content -LiteralPath $nodeFile -Raw).Trim()
    if ($saved -and (Test-Path -LiteralPath $saved)) { $node = $saved }
}
if (!$node) { $cmd = Get-Command node -ErrorAction SilentlyContinue; if ($cmd) { $node = $cmd.Source } }
if (!$node) {
    if (Install-Package 'OpenJS.NodeJS.LTS' 'Node.js LTS') {
        $cmd = Get-Command node -ErrorAction SilentlyContinue
        if ($cmd) { $node = $cmd.Source } elseif (Test-Path 'C:\Program Files\nodejs\node.exe') { $node = 'C:\Program Files\nodejs\node.exe' }
    }
}
if ($node) {
    $version = (& $node --version).Trim()
    $major = [int]($version.TrimStart('v').Split('.')[0])
    if ($major -lt 22) { Warn ('Node.js ' + $version + ' 太旧，需要 22 或更高版本') } else { Ok ('Node.js ' + $version + '  ' + $node) }
    [IO.Directory]::CreateDirectory($dist) | Out-Null
    [IO.File]::WriteAllText($nodeFile, $node, (New-Object Text.UTF8Encoding $false))
} else { Warn '没有可用的 Node.js' }

# ---------- 2. FFmpeg ----------
Step '检查 FFmpeg（剪辑导出、截帧、拼接成片需要）'
function Find-Ffmpeg {
    $cmd = Get-Command ffmpeg -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    $link = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links\ffmpeg.exe'
    if (Test-Path -LiteralPath $link) { return $link }
    $packages = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Packages'
    if (Test-Path -LiteralPath $packages) {
        $found = Get-ChildItem -LiteralPath $packages -Filter 'ffmpeg.exe' -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($found) { return $found.FullName }
    }
    return $null
}
$ffmpeg = Find-Ffmpeg
if (!$ffmpeg -and (Install-Package 'Gyan.FFmpeg' 'FFmpeg')) { $ffmpeg = Find-Ffmpeg }
if ($ffmpeg) { Ok ('FFmpeg  ' + $ffmpeg) } elseif (!$SkipInstall) { Warn '没有找到 FFmpeg' }

# ---------- 3. WebView2 运行时 ----------
Step '检查 WebView2 运行时（桌面窗口需要）'
$guid = '{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
$fixedWebView2 = Join-Path $dist 'runtime\webview2\msedgewebview2.exe'
$webview = if (Test-Path -LiteralPath $fixedWebView2 -PathType Leaf) {
    (Get-Item -LiteralPath $fixedWebView2).VersionInfo.ProductVersion + '（随包运行时）'
} else { $null }
foreach ($key in @("HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\$guid", "HKLM:\SOFTWARE\Microsoft\EdgeUpdate\Clients\$guid", "HKCU:\Software\Microsoft\EdgeUpdate\Clients\$guid")) {
    if ($webview) { break }
    $pv = (Get-ItemProperty -Path $key -Name pv -ErrorAction SilentlyContinue).pv
    if ($pv -and $pv -ne '0.0.0.0') { $webview = $pv; break }
}
if (!$webview -and (Install-Package 'Microsoft.EdgeWebView2Runtime' 'WebView2 运行时')) { $webview = '已安装' }
if ($webview) { Ok ('WebView2 ' + $webview) }

# ---------- 4. 构建依赖 ----------
Step '检查构建工具'
$csc = Join-Path $env:windir 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (Test-Path -LiteralPath $csc) { Ok '.NET Framework 编译器' } else { Warn '缺少 .NET Framework 4.x 编译器（csc.exe），无法重新生成桌面程序' }
$needModules = !(Test-Path -LiteralPath (Join-Path $root 'node_modules\postject')) -or !(Test-Path -LiteralPath (Join-Path $root 'node_modules\resedit'))
if ($needModules -and $node -and !$SkipInstall) {
    Info '安装构建所需的 npm 包（postject、resedit）……'
    $npm = Join-Path (Split-Path -Parent $node) 'npm.cmd'
    if (!(Test-Path -LiteralPath $npm)) { $npm = 'npm' }
    $env:ELECTRON_SKIP_BINARY_DOWNLOAD = '1'
    Push-Location $root
    try { & $npm install --no-audit --no-fund; if ($LASTEXITCODE) { Warn 'npm install 失败' } else { Ok 'npm 依赖已安装' } } finally { Pop-Location }
} elseif (!$needModules) { Ok 'npm 构建依赖' }

# ---------- 5. 重新生成桌面程序 ----------
if (!$SkipBuild) {
    Step '重新生成桌面程序'
    $binaries = @($exe, (Join-Path $dist 'ikun.exe'), (Join-Path $dist 'runtime\ikun-core.exe'), (Join-Path $dist 'ikun-core.exe'))
    $running = Get-Process 'IKUN Studio', ikun, ikun-core -ErrorAction SilentlyContinue | Where-Object { $_.Path -in $binaries }
    if ($running) {
        $answer = if ($Yes) { 'y' } else { Read-Host '工作台正在运行，需要先关闭。现在关闭吗？进行中的生成任务会在下次启动时继续查询 (y/N)' }
        if ($answer -match '^[yY]') { $running | Stop-Process -Force; Start-Sleep -Seconds 2 } else { Warn '工作台仍在运行，已跳过重新生成'; $SkipBuild = $true }
    }
    if (!$SkipBuild) {
        if (!$node) { Warn '没有 Node.js，无法重新生成' }
        else {
            try {
                $buildArgs = @{ NodeExe = $node }
                if ($WebView2Dir) { $buildArgs.WebView2Dir = $WebView2Dir }
                & (Join-Path $PSScriptRoot 'build-desktop.ps1') @buildArgs
                Ok '桌面程序已生成'
            } catch { Warn ('重新生成失败：' + $_.Exception.Message) }
        }
    }
}

# ---------- 6. 快捷方式与图标 ----------
if (!$NoShortcut) {
    Step '创建快捷方式'
    if (Test-Path -LiteralPath $exe) {
        $shell = New-Object -ComObject WScript.Shell
        $targets = @(
            (Join-Path ([Environment]::GetFolderPath('Desktop')) 'IKUN Studio.lnk'),
            (Join-Path ([Environment]::GetFolderPath('Programs')) 'IKUN Studio.lnk')
        )
        foreach ($path in $targets) {
            $link = $shell.CreateShortcut($path)
            $link.TargetPath = $exe
            $link.WorkingDirectory = $root
            $link.IconLocation = $exe + ',0'
            $link.Description = 'IKUN Studio 多模态创作工作台'
            $link.Save()
            Ok $path
        }
    } else { Warn '根目录的 IKUN Studio.exe 尚未生成，未创建快捷方式' }
}

Step '完成'
if ($script:problems.Count) {
    Write-Host '以下项目需要处理：' -ForegroundColor Yellow
    foreach ($item in $script:problems) { Write-Host ('  - ' + $item) -ForegroundColor Yellow }
    exit 1
}
Write-Host ('环境已配置好。双击桌面上的「IKUN Studio」快捷方式，或直接打开 ' + $exe) -ForegroundColor Green
