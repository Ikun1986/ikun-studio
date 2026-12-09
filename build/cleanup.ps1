# IKUN Studio 清理旧版本：关掉还在后台运行的旧后台和旧窗口，删除旧备份、旧的临时文件和旧的打包后台，然后用新版本打开。
# 兼容 Windows PowerShell 5.1。删除前会列出清单并让你确认。
$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
$rootFull = [IO.Path]::GetFullPath($root).TrimEnd('\') + '\'
$launcher = Join-Path $root 'IKUN Studio.exe'
$dist = Join-Path $root 'dist'
Write-Host ''
Write-Host '== IKUN Studio 清理旧版本' -ForegroundColor Cyan
Write-Host ('   项目文件夹：' + $rootFull)

# ---------- 要删除的内容 ----------
$targets = @()
$backups = Join-Path $root 'backups'
if (Test-Path -LiteralPath $backups) { $targets += Get-ChildItem -LiteralPath $backups -Force | ForEach-Object { $_.FullName } }
foreach ($name in @('_tmp', '_tmp-patch-ui.mjs', '_tmp-server.log')) {
    $path = Join-Path $root $name
    if (Test-Path -LiteralPath $path) { $targets += $path }
}
function Size-Of($path) {
    if (Test-Path -LiteralPath $path -PathType Leaf) { return (Get-Item -LiteralPath $path).Length }
    return (Get-ChildItem -LiteralPath $path -Recurse -Force -File -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
}
$total = 0
Write-Host ''
Write-Host '将要删除（不能恢复）：' -ForegroundColor Yellow
if (!$targets.Count) { Write-Host '   没有旧备份或旧文件' }
foreach ($t in $targets) {
    $size = [double](Size-Of $t)
    $total += $size
    Write-Host ('   ' + $t.Substring($rootFull.Length) + '  (' + [Math]::Round($size / 1MB, 1) + ' MB)')
}
Write-Host ('   合计约 ' + [Math]::Round($total / 1MB, 1) + ' MB')
Write-Host ''
Write-Host '还会关掉正在运行的工作台窗口和后台（包括旧版本的后台）。你的作品、素材、设置和模型 Key 都在 dist\data，不会删除。' -ForegroundColor Yellow
$answer = Read-Host '确认清理吗？输入 Y 回车继续，其他键取消'
if ($answer -notmatch '^[yY]') { Write-Host '已取消，什么都没改。'; exit 0 }

# ---------- 关掉旧窗口和旧后台 ----------
Write-Host ''
Write-Host '== 关闭工作台进程' -ForegroundColor Cyan
$serverScript = [IO.Path]::Combine($rootFull, 'server.mjs')
$installedExecutables = @($launcher, (Join-Path $dist 'ikun.exe'), (Join-Path $dist 'runtime\ikun-core.exe'), (Join-Path $dist 'ikun-core.exe'))
$procs = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
    ($_.ExecutablePath -in $installedExecutables) -or
    ($_.Name -eq 'node.exe' -and $_.CommandLine -and $_.CommandLine.IndexOf($serverScript, [StringComparison]::OrdinalIgnoreCase) -ge 0)
}
$port = if ($env:IKUN_PORT) { [int]$env:IKUN_PORT } else { 5178 }
foreach ($p in $procs) {
    try { Stop-Process -Id $p.ProcessId -Force -ErrorAction Stop; Write-Host ('   [OK] 已关闭 ' + $p.Name + ' (PID ' + $p.ProcessId + ')') -ForegroundColor Green }
    catch { Write-Host ('   [!]  关不掉 ' + $p.Name + ' (PID ' + $p.ProcessId + ')：' + $_.Exception.Message) -ForegroundColor Yellow }
}
if (!$procs) { Write-Host '   没有正在运行的工作台进程' }
for ($i = 0; $i -lt 30; $i++) {
    if (!(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)) { break }
    Start-Sleep -Milliseconds 300
}
$still = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($still) {
    $who = Get-Process -Id $still.OwningProcess -ErrorAction SilentlyContinue
    Write-Host ('   [!]  端口 ' + $port + ' 仍被 ' + $(if ($who) { $who.ProcessName + ' (PID ' + $who.Id + ')' } else { 'PID ' + $still.OwningProcess }) + ' 占用。') -ForegroundColor Yellow
}

# ---------- 删除 ----------
Write-Host ''
Write-Host '== 删除旧备份和旧文件' -ForegroundColor Cyan
foreach ($t in $targets) {
    try { Remove-Item -LiteralPath $t -Recurse -Force -ErrorAction Stop; Write-Host ('   [OK] ' + $t.Substring($rootFull.Length)) -ForegroundColor Green }
    catch { Write-Host ('   [!]  没删掉 ' + $t.Substring($rootFull.Length) + '：' + $_.Exception.Message) -ForegroundColor Yellow }
}
if ((Test-Path -LiteralPath $backups) -and !(Get-ChildItem -LiteralPath $backups -Force)) { Remove-Item -LiteralPath $backups -Force -ErrorAction SilentlyContinue }

# ---------- 解除网络标记 ----------
Get-ChildItem -LiteralPath $root -Recurse -File -ErrorAction SilentlyContinue |
    Where-Object { $_.FullName -notmatch '\\(node_modules|data)\\' } |
    ForEach-Object { Unblock-File -LiteralPath $_.FullName -ErrorAction SilentlyContinue }
Write-Host '   [OK] 已解除程序文件的网络标记' -ForegroundColor Green

# ---------- 用新版本打开 ----------
Write-Host ''
if (Test-Path -LiteralPath $launcher) {
    Start-Process -FilePath $launcher -WorkingDirectory $root
    Write-Host '== 完成，正在打开新版本工作台。' -ForegroundColor Cyan
} else { Write-Host '== 完成。' -ForegroundColor Cyan }
Start-Sleep -Seconds 3
