param([string]$Executable = (Join-Path (Split-Path -Parent $PSScriptRoot) 'IKUN Studio.exe'))

$ErrorActionPreference = 'Stop'
$exe = (Resolve-Path -LiteralPath $Executable).Path
$processName = [IO.Path]::GetFileNameWithoutExtension($exe)
$host_p = @(Get-Process -Name $processName -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe })
if (!$host_p.Count) {
  Start-Process -FilePath $exe -WorkingDirectory (Split-Path -Parent $exe)
  Start-Sleep -Seconds 11
  $host_p = @(Get-Process -Name $processName -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe })
}
if (!$host_p.Count) { throw "Desktop host not running: $exe" }

$childrenByParent = Get-CimInstance Win32_Process | Group-Object -Property ParentProcessId -AsHashTable -AsString
$descendants = @(
  $pending = [Collections.Generic.Queue[uint32]]::new()
  $seen = [Collections.Generic.HashSet[uint32]]::new()
  foreach ($process in $host_p) {
    if ($seen.Add($process.Id)) { $pending.Enqueue($process.Id) }
  }
  while ($pending.Count) {
    $parentId = [string]$pending.Dequeue()
    foreach ($process in $childrenByParent[$parentId]) {
      if ($seen.Add($process.ProcessId)) {
        $pending.Enqueue($process.ProcessId)
        $process
      }
    }
  }
)
$core_p = $descendants | Where-Object { $_.Name -in 'ikun-core.exe', 'node.exe' }
Write-Output ('宿主: ' + ($host_p | Measure-Object).Count + '  标题: ' + (($host_p | Where-Object { $_.MainWindowTitle }) | Select-Object -First 1).MainWindowTitle)
Write-Output ('后端: ' + ($core_p | Measure-Object).Count)
$port = 5178
$customPort = 0
if ([int]::TryParse($env:IKUN_PORT, [ref]$customPort) -and $customPort -ge 1 -and $customPort -le 65535) {
  $port = $customPort
}
try { $r = Invoke-RestMethod "http://127.0.0.1:$port/api/health" -TimeoutSec 3; Write-Output ('health app=' + $r.app + ' skills=' + $r.counts.skills) } catch { Write-Output ('health 失败: ' + $_.Exception.Message) }
Write-Output '--- WebView2 子进程类型统计 ---'
$procs = $descendants | Where-Object { $_.Name -eq 'msedgewebview2.exe' }
$kinds = @{}
foreach ($p in $procs) {
  $cl = [string]$p.CommandLine
  $kind = 'browser'
  if ($cl -match '--type=([a-zA-Z0-9-]+)') { $kind = $matches[1] }
  if ($kinds.ContainsKey($kind)) { $kinds[$kind] = $kinds[$kind] + 1 } else { $kinds[$kind] = 1 }
}
foreach ($k in $kinds.Keys) { Write-Output ('  ' + $k + ': ' + $kinds[$k]) }
$gpu = $procs | Where-Object { [string]$_.CommandLine -match '--type=gpu-process' }
if ($gpu) {
  Write-Output ('GPU 进程存活: ' + ($gpu | Measure-Object).Count + ' 个')
  $gl = [string]($gpu | Select-Object -First 1).CommandLine
  if ($gl -match '--disable-gpu') { Write-Output '警告: 命令行含 --disable-gpu' } else { Write-Output 'GPU 加速未被禁用（无 --disable-gpu）' }
} else { Write-Output '没有 GPU 进程 → 可能走了软渲染' }
Write-Output '--- 显卡占用 ---'
$nvsmi = 'C:\Windows\System32\nvidia-smi.exe'
if (Test-Path $nvsmi) { & $nvsmi --query-gpu=name,utilization.gpu,memory.used --format=csv,noheader }
