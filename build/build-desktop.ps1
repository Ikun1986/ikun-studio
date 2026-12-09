param(
    [string] $WebView2Dir,
    [string] $NodeExe = 'node.exe',
    [string] $FixedWebView2Dir
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $root 'dist'
$work = Join-Path $root 'desktop\build-out'
$hostExe = Join-Path $root 'IKUN Studio.exe'
$coreExe = Join-Path $dist 'runtime\ikun-core.exe'
$version = (Get-Content -Raw -LiteralPath (Join-Path $root 'package.json') | ConvertFrom-Json).version
if ($version -notmatch '^(\d+\.\d+\.\d+)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$') {
    throw 'package.json must contain a valid desktop product version.'
}
$fileVersion = $Matches[1] + '.0'
if (!$WebView2Dir) {
    $WebView2Dir = if (Test-Path -LiteralPath (Join-Path $work 'Microsoft.Web.WebView2.Core.dll')) { $work } else { $dist }
}
$WebView2Dir = [IO.Path]::GetFullPath($WebView2Dir)
$dependencies = @('Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll', 'WebView2Loader.dll')
foreach ($file in $dependencies) {
    if (!(Test-Path -LiteralPath (Join-Path $WebView2Dir $file) -PathType Leaf)) {
        throw "Missing WebView2 SDK file $file in $WebView2Dir. Pass -WebView2Dir with the existing runtime DLL bundle."
    }
}
if ($FixedWebView2Dir) {
    $FixedWebView2Dir = (Resolve-Path -LiteralPath $FixedWebView2Dir).Path
    $browserFiles = @('msedgewebview2.exe', 'msedge.dll', 'Locales\en-US.pak', 'Locales\zh-CN.pak')
    foreach ($file in $browserFiles) {
        if (!(Test-Path -LiteralPath (Join-Path $FixedWebView2Dir $file) -PathType Leaf)) {
            throw "Fixed WebView2 runtime is missing $file."
        }
    }
    $fixedOutput = Join-Path $dist 'runtime\webview2'
    if (Test-Path -LiteralPath $fixedOutput) {
        $existing = Join-Path $fixedOutput 'msedgewebview2.exe'
        $candidate = Join-Path $FixedWebView2Dir 'msedgewebview2.exe'
        if (!(Test-Path -LiteralPath $existing) -or
            (Get-FileHash -LiteralPath $existing).Hash -ne (Get-FileHash -LiteralPath $candidate).Hash) {
            throw 'An existing Fixed WebView2 runtime has a different version. Build the replacement in a clean output directory.'
        }
    }
}
foreach ($file in @($hostExe, (Join-Path $dist 'ikun.exe'), $coreExe, (Join-Path $dist 'ikun-core.exe'))) {
    if (Get-Process 'IKUN Studio',ikun,ikun-core -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $file }) {
        throw "Close the running build first: $file"
    }
}

[IO.Directory]::CreateDirectory($work) | Out-Null
[IO.Directory]::CreateDirectory($dist) | Out-Null
& $NodeExe (Join-Path $root 'build\build.mjs')
if ($LASTEXITCODE) { throw "Node SEA build failed ($LASTEXITCODE)" }

$csc = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$compileDir = Join-Path $work ('host-' + [Guid]::NewGuid().ToString('N'))
$out = Join-Path $compileDir 'IKUN Studio.exe'
$assemblyInfo = Join-Path $compileDir 'AssemblyInfo.cs'
$ico = Join-Path $root 'build\icon.ico'
$manifest = Join-Path $root 'desktop\app.manifest'
$arguments = @(
    '-nologo', '-target:winexe', '-platform:x64', '-optimize+', "-out:$out",
    "-win32icon:$ico", "-win32manifest:$manifest",
    '-r:System.dll', '-r:System.Core.dll', '-r:System.Windows.Forms.dll', '-r:System.Drawing.dll',
    "-r:$(Join-Path $WebView2Dir 'Microsoft.Web.WebView2.Core.dll')",
    "-r:$(Join-Path $WebView2Dir 'Microsoft.Web.WebView2.WinForms.dll')",
    (Join-Path $root 'desktop\Host.cs'),
    (Join-Path $root 'desktop\BasketballSplash.cs'), $assemblyInfo
)
[IO.Directory]::CreateDirectory($compileDir) | Out-Null
try {
    $assemblyAttributes = @"
using System.Reflection;
[assembly: AssemblyTitle("IKUN Studio")]
[assembly: AssemblyProduct("IKUN Studio")]
[assembly: AssemblyVersion("$fileVersion")]
[assembly: AssemblyFileVersion("$fileVersion")]
[assembly: AssemblyInformationalVersion("$version")]
"@
    [IO.File]::WriteAllText($assemblyInfo, $assemblyAttributes)
    & $csc @arguments
    if ($LASTEXITCODE) { throw "Desktop host failed to compile ($LASTEXITCODE)" }
    Copy-Item -LiteralPath $out -Destination $hostExe -Force
} finally {
    [IO.File]::Delete($out)
    [IO.File]::Delete($assemblyInfo)
    [IO.Directory]::Delete($compileDir)
}
Copy-Item -LiteralPath $ico,(Join-Path $root 'public\icon.png') -Destination $dist -Force
Copy-Item -LiteralPath (Join-Path $root 'desktop\ikun.exe.config') -Destination ($hostExe + '.config') -Force
foreach ($file in $dependencies) {
    $inputPath = Join-Path $WebView2Dir $file
    $outputPath = Join-Path $dist $file
    if ($inputPath -ne $outputPath) {
        Copy-Item -LiteralPath $inputPath -Destination $outputPath -Force
    }
}
if ($FixedWebView2Dir -and $FixedWebView2Dir -ne $fixedOutput) {
    [void][IO.Directory]::CreateDirectory($fixedOutput)
    Get-ChildItem -LiteralPath $FixedWebView2Dir -Force | ForEach-Object {
        Copy-Item -LiteralPath $_.FullName -Destination $fixedOutput -Recurse -Force
    }
    # Windows 10 WebView2 AppContainer requires read and execute access.
    icacls.exe $fixedOutput /grant '*S-1-15-2-1:(OI)(CI)(RX)' '*S-1-15-2-2:(OI)(CI)(RX)' | Out-Null
    if ($LASTEXITCODE) { throw 'Unable to configure access to the packaged WebView2 runtime.' }
}
Get-Item -LiteralPath $hostExe,$coreExe | Select-Object FullName,Length
