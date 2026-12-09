param(
    [Parameter(Mandatory = $true)][string] $Executable,
    [ValidateSet('node', 'portable')][string] $ExpectedRuntime,
    [string] $ScratchParent
)

$ErrorActionPreference = 'Stop'
$launcher = (Resolve-Path -LiteralPath $Executable).Path
$signature = [Text.Encoding]::ASCII.GetString([Text.Encoding]::Unicode.GetBytes('--check-backend'))
$binary = [Text.Encoding]::ASCII.GetString([IO.File]::ReadAllBytes($launcher))
if (!$binary.Contains($signature)) {
    throw 'This build does not provide --check-backend. It was not started.'
}

if (-not ('IkunCheckErrorMode' -as [type])) {
    Add-Type @'
using System.Runtime.InteropServices;
public static class IkunCheckErrorMode {
    [DllImport("kernel32.dll")] public static extern uint SetErrorMode(uint mode);
}
'@
}
$errorMode = [IkunCheckErrorMode]::SetErrorMode(0x8003)
[IkunCheckErrorMode]::SetErrorMode($errorMode -bor 0x8003) | Out-Null

$probe = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
$probe.Start()
try { $port = $probe.LocalEndpoint.Port } finally { $probe.Stop() }

if (!$ScratchParent) { $ScratchParent = Split-Path $launcher -Parent }
$scratchBase = (Resolve-Path -LiteralPath $ScratchParent).Path
$scratchName = '.ikun-backend-check-' + [Guid]::NewGuid().ToString('N')
$testRoot = Join-Path $scratchBase $scratchName
[IO.Directory]::CreateDirectory($testRoot) | Out-Null
$trace = Join-Path $testRoot 'startup.trace'
$info = [Diagnostics.ProcessStartInfo]::new($launcher, '--check-backend')
$info.WorkingDirectory = Split-Path $launcher -Parent
$info.UseShellExecute = $false
$info.CreateNoWindow = $true
$info.RedirectStandardError = $true
$info.EnvironmentVariables['IKUN_HOME'] = $testRoot
$info.EnvironmentVariables['IKUN_PORT'] = [string]$port
$info.EnvironmentVariables['IKUN_STARTUP_TRACE'] = $trace
# An embedded parent can leave this set. The desktop child must still listen.
$info.EnvironmentVariables['IKUN_EMBEDDED'] = '1'

$process = $null
try {
    $process = [Diagnostics.Process]::Start($info)
    $stderr = $process.StandardError.ReadToEndAsync()
    if (!$process.WaitForExit(22000)) { throw 'The backend self-check timed out.' }
    if (Test-Path -LiteralPath $trace) { Get-Content -LiteralPath $trace }
    if ($process.ExitCode -ne 0) {
        if ($stderr.Result.Trim()) { Write-Output $stderr.Result.Trim() }
        throw ('Backend self-check failed with exit code 0x{0:X8}.' -f $process.ExitCode)
    }
    if (!(Test-Path -LiteralPath $trace) -or ![IO.File]::ReadAllText($trace).Contains('backend check passed')) {
        throw 'The launcher did not report completion of the no-window check.'
    }
    if ($ExpectedRuntime) {
        $description = if ($ExpectedRuntime -eq 'node') { 'configured Node' } else { 'portable' }
        if (![IO.File]::ReadAllText($trace).Contains("$description backend process started")) {
            throw "The expected $ExpectedRuntime backend was not started."
        }
    }
    foreach ($name in @('images', 'videos', 'attachments')) {
        if (![IO.Directory]::Exists((Join-Path $testRoot "data/$name"))) {
            throw "The backend did not initialize its isolated $name directory."
        }
    }
    $socket = [Net.Sockets.TcpClient]::new()
    try {
        try { $socket.Connect([Net.IPAddress]::Loopback, $port) } catch [Net.Sockets.SocketException] { }
        if ($socket.Connected) { throw 'The test backend was still listening after the launcher exited.' }
    } finally { $socket.Dispose() }
    [pscustomobject]@{ Executable = $launcher; ExpectedRuntime = $ExpectedRuntime; Port = $port; HealthAndAssets = $true }
} finally {
    if ($process) {
        if (!$process.HasExited) {
            & taskkill.exe /PID $process.Id /T /F | Out-Null
            $process.WaitForExit(2000) | Out-Null
        }
        $process.Dispose()
    }
    [IkunCheckErrorMode]::SetErrorMode($errorMode) | Out-Null
    $resolved = Get-Item -LiteralPath $testRoot
    if ($resolved.Parent.FullName -eq $scratchBase -and $resolved.Name -eq $scratchName -and !$resolved.LinkType) {
        Remove-Item -LiteralPath $resolved.FullName -Recurse -Force
    }
}
