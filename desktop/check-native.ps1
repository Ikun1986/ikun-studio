param(
    [Parameter(Mandatory=$true)][string]$Executable,
    [string]$ExpectedVersion,
    [string]$NodeExecutable
)

$ErrorActionPreference = 'Stop'
$launcher = (Resolve-Path -LiteralPath $Executable).Path
$runRoot = Join-Path ([IO.Path]::GetTempPath()) ('ikun-native-test-' + [Guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($runRoot) | Out-Null
$runtimeState = Join-Path $runRoot 'data'
[IO.Directory]::CreateDirectory($runtimeState) | Out-Null
$config = Join-Path $runtimeState 'desktop-window.ini'
[IO.File]::WriteAllText($config, "closeToTray=true" + [Environment]::NewLine)

Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class IkunWindowCheck {
    [DllImport("user32.dll", EntryPoint="GetWindowLongW")]
    public static extern int GetWindowStyle(IntPtr window, int index);
    [DllImport("user32.dll")]
    public static extern IntPtr GetWindowDpiAwarenessContext(IntPtr window);
    [DllImport("user32.dll")]
    public static extern bool AreDpiAwarenessContextsEqual(IntPtr first, IntPtr second);
    [DllImport("user32.dll")]
    public static extern uint GetDpiForWindow(IntPtr window);
    [DllImport("user32.dll")]
    public static extern bool ShowWindow(IntPtr window, int command);
    [DllImport("user32.dll")]
    public static extern bool IsZoomed(IntPtr window);
    [DllImport("user32.dll")]
    public static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")]
    public static extern bool PostMessage(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);
}
'@

function Get-FreePort {
    $probe = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
    $probe.Start()
    try { $probe.LocalEndpoint.Port } finally { $probe.Stop() }
}

function Start-IsolatedWorkbench([int]$Port, [string]$Arguments, [string]$Trace) {
    $info = [Diagnostics.ProcessStartInfo]::new($launcher, $Arguments)
    $info.WorkingDirectory = Split-Path $launcher -Parent
    $info.UseShellExecute = $false
    $info.EnvironmentVariables['IKUN_HOME'] = $runRoot
    $info.EnvironmentVariables['IKUN_PORT'] = [string]$Port
    $info.EnvironmentVariables['WEBVIEW2_USER_DATA_FOLDER'] = Join-Path $runRoot 'WebView2'
    $info.EnvironmentVariables['IKUN_STARTUP_TRACE'] = $Trace
    if ($NodeExecutable) { $info.EnvironmentVariables['IKUN_NODE_EXE'] = $NodeExecutable }
    return [Diagnostics.Process]::Start($info)
}

function Get-HealthyApp([int]$Port) {
    Invoke-RestMethod "http://127.0.0.1:$Port/api/health" -TimeoutSec 1 -ErrorAction Stop
}

function Wait-For([scriptblock]$Condition, [int]$Seconds, [string]$Failure) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        if (& $Condition) { return }
        Start-Sleep -Milliseconds 200
    } while ([DateTime]::UtcNow -lt $deadline)
    throw $Failure
}

function Stop-TestProcess([Diagnostics.Process]$StartedProcess) {
    if ($StartedProcess -and !$StartedProcess.HasExited) {
        & taskkill.exe /PID $StartedProcess.Id /T /F | Out-Null
        $StartedProcess.WaitForExit(3000) | Out-Null
    }
}

$port = Get-FreePort
$screenshot = Join-Path $runRoot 'workbench.png'
$trace = Join-Path $runRoot 'launch.trace'
$process = Start-IsolatedWorkbench $port ('--shot="' + $screenshot + '"') $trace
try {
    Wait-For {
        if ($process.HasExited) { throw "Launcher exited with $($process.ExitCode)." }
        try { (Get-HealthyApp $port).app -eq 'ikun-studio' } catch { $false }
    } 25 'The launcher did not start the IKUN backend.'
    $health = Get-HealthyApp $port
    if ($ExpectedVersion -and $health.version -ne $ExpectedVersion) {
        throw "Expected version $ExpectedVersion but found $($health.version)."
    }

    Wait-For {
        (Test-Path -LiteralPath $screenshot) -and
            (Select-String -LiteralPath $trace -Pattern 'screenshot saved' -SimpleMatch -Quiet)
    } 28 'WebView2 did not create a workbench screenshot.'
    $process.Refresh()
    $handle = $process.MainWindowHandle
    if ($handle -eq [IntPtr]::Zero) { throw 'The launcher has no native window.' }
    $captionControls = 0x00CF0000
    $windowStyle = [IkunWindowCheck]::GetWindowStyle($handle, -16)
    if (($windowStyle -band $captionControls) -ne $captionControls) {
        throw 'The window lacks native caption, system menu, resize, minimize, or maximize styles.'
    }
    $context = [IkunWindowCheck]::GetWindowDpiAwarenessContext($handle)
    if (![IkunWindowCheck]::AreDpiAwarenessContextsEqual($context, [IntPtr](-4))) {
        throw "The launcher is not PerMonitorV2 DPI aware (context $context, window DPI $([IkunWindowCheck]::GetDpiForWindow($handle)))."
    }
    $dpi = [IkunWindowCheck]::GetDpiForWindow($handle)
    [IkunWindowCheck]::ShowWindow($handle, 3) | Out-Null
    Wait-For { [IkunWindowCheck]::IsZoomed($handle) } 3 'Native maximize failed.'
    [IkunWindowCheck]::ShowWindow($handle, 9) | Out-Null
    Wait-For { ![IkunWindowCheck]::IsZoomed($handle) } 3 'Native restore failed.'

    if (![IkunWindowCheck]::PostMessage($handle, 0x0112, [IntPtr]0xF060, [IntPtr]::Zero)) {
        throw 'The main window could not receive the Windows caption close command.'
    }
    Wait-For { ![IkunWindowCheck]::IsWindowVisible($handle) } 4 'Close-to-tray did not hide the window.'
    if ($process.HasExited -or (Get-HealthyApp $port).app -ne 'ikun-studio') {
        throw "Close-to-tray did not keep the owned backend alive (launcher exited: $($process.HasExited))."
    }
    if (!(Select-String -LiteralPath $config -Pattern '^bounds=-?\d+,-?\d+,\d+,\d+$' -Quiet)) {
        throw 'Normal window placement was not persisted.'
    }
    $duplicate = Start-IsolatedWorkbench $port '' (Join-Path $runRoot 'duplicate.trace')
    try {
        if (!$duplicate.WaitForExit(5000) -or $duplicate.ExitCode -ne 0) {
            throw 'A second launcher did not hand off to the existing window.'
        }
        Wait-For { [IkunWindowCheck]::IsWindowVisible($handle) } 4 'Reopening did not restore the same native window.'
    } finally { Stop-TestProcess $duplicate }

    [pscustomobject]@{
        Version = $health.version
        NativeWindow = $true
        PerMonitorV2 = $true
        MonitorDpi = $dpi
        NativeMaximizeAndRestore = $true
        CloseToTrayRetainedBackend = $true
        WindowPlacementPersisted = $true
        SingleInstanceRestoredFromTray = $true
        Screenshot = $screenshot
        Trace = $trace
    }
} catch {
    if (Test-Path -LiteralPath $trace) { Get-Content -LiteralPath $trace | Write-Host }
    throw
} finally { Stop-TestProcess $process }
