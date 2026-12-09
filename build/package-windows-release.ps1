param([Parameter(Mandatory)][string] $OutputDirectory)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$root = Split-Path -Parent $PSScriptRoot
$temp = Join-Path $env:RUNNER_TEMP ('ikun-build-' + [Guid]::NewGuid().ToString('N'))
$payload = Join-Path $temp 'portable'
$licenseDir = Join-Path $payload 'licenses'
$sdk = Join-Path $temp 'sdk'
$runtime = Join-Path $temp 'webview'
$inno = Join-Path $temp 'inno'
$null = New-Item -ItemType Directory -Path $payload,$licenseDir,$sdk,$runtime,$inno,$OutputDirectory -Force
$OutputDirectory = (Resolve-Path -LiteralPath $OutputDirectory).Path

function Get-Download([string] $Url, [string] $Name, [string] $SHA256) {
    $file = Join-Path $temp $Name
    & curl.exe --fail --location --retry 3 --silent --show-error --output $file $Url
    if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ine $SHA256) {
        throw "Unexpected SHA-256 for $Name"
    }
    return $file
}

$nodeName = 'node-v26.13.1-win-x64.zip'
$nodeBase = 'https://nodejs.org/dist/v26.13.1'
$sums = Invoke-RestMethod "$nodeBase/SHASUMS256.txt"
$line = @($sums -split "\r?\n" | Where-Object { $_ -match '\snode-v26\.13\.1-win-x64\.zip$' })
if ($line.Count -ne 1) { throw 'Unable to find the official Node.js checksum.' }
$nodeZip = Get-Download "$nodeBase/$nodeName" $nodeName (($line[0] -split '\s+')[0])
Expand-Archive -LiteralPath $nodeZip -DestinationPath $temp
$nodeRoot = Join-Path $temp 'node-v26.13.1-win-x64'
$nodeExe = Join-Path $nodeRoot 'node.exe'
$env:Path = "$nodeRoot;$env:Path"

$sdkPkg = Get-Download 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3485.44/microsoft.web.webview2.1.0.3485.44.nupkg' 'sdk.zip' 'BC09150B179246AC90189649B13BE8E6B11B3AC200E817E18DF106E1F3CF489E'
Expand-Archive -LiteralPath $sdkPkg -DestinationPath (Join-Path $temp 'sdk-expanded')
$sdkFiles = Join-Path $temp 'sdk-expanded'
Copy-Item -LiteralPath (Join-Path $sdkFiles 'lib\net462\Microsoft.Web.WebView2.Core.dll'),(Join-Path $sdkFiles 'lib\net462\Microsoft.Web.WebView2.WinForms.dll'),(Join-Path $sdkFiles 'runtimes\win-x64\native\WebView2Loader.dll') -Destination $sdk
Copy-Item -LiteralPath (Join-Path $sdkFiles 'LICENSE.txt') -Destination (Join-Path $licenseDir 'WebView2-SDK-LICENSE.txt')
Copy-Item -LiteralPath (Join-Path $nodeRoot 'LICENSE') -Destination (Join-Path $licenseDir 'Node.js-LICENSE.txt')

$fixedVersion = '158.0.4370.61'
$cab = Get-Download 'https://msedge.sf.dl.delivery.mp.microsoft.com/filestreamingservice/files/fb04cb1e-4719-4b6d-adbd-c0733f160944/Microsoft.WebView2.FixedVersionRuntime.158.0.4370.61.x64.cab' 'webview2.cab' '46F5D06FA2D0709513F0E92DF5ECE1D95ACD22B2748BB17385BD35E8B0514567'
& expand.exe $cab '-F:*' $runtime | Out-Null
$fixedDir = Join-Path $runtime "Microsoft.WebView2.FixedVersionRuntime.$fixedVersion.x64"
$browser = Get-Item -LiteralPath (Join-Path $fixedDir 'msedgewebview2.exe')
if ($browser.VersionInfo.ProductVersion -ne $fixedVersion -or
    (Get-AuthenticodeSignature -LiteralPath $browser.FullName).Status -ne 'Valid' -or
    @(Get-ChildItem -LiteralPath (Join-Path $fixedDir 'locales') -Filter '*.pak' -File).Count -ne 168 -or
    !(Test-Path -LiteralPath (Join-Path $fixedDir 'locales\zh-CN.pak'))) {
    throw 'The fixed Microsoft WebView2 runtime failed verification.'
}

Push-Location -LiteralPath $root
try {
    & (Join-Path $nodeRoot 'npm.cmd') ci --ignore-scripts --no-audit --no-fund
    & (Join-Path $nodeRoot 'npm.cmd') test
    & '.\build\build-desktop.ps1' -WebView2Dir $sdk -NodeExe $nodeExe -FixedWebView2Dir $fixedDir
    Copy-Item -LiteralPath 'IKUN Studio.exe','IKUN Studio.exe.config','dist','LICENSE','THIRD-PARTY-NOTICES.md' -Destination $payload -Recurse
    $guide = (Get-Content -LiteralPath 'docs\GETTING-STARTED.md' -Raw) -replace '\((API|ENV)\.md\)', '(<https://github.com/Ikun1986/ikun-studio/blob/main/docs/$1.md>)'
    Set-Content -LiteralPath (Join-Path $payload 'README.md') -Value $guide -Encoding utf8
    $env:IKUN_CONFIG_DIR = Join-Path $temp 'smoke-config'
    $env:IKUN_WORKSPACE = $temp
    $env:IKUN_NO_SELF_UPDATE = '1'
    $hostExe = Join-Path $payload 'IKUN Studio.exe'
    & '.\desktop\check-backend.ps1' -Executable $hostExe -ExpectedRuntime portable -ScratchParent $temp
    $check = [Diagnostics.ProcessStartInfo]::new($hostExe, '--check-webview2')
    $check.UseShellExecute = $false
    $check.CreateNoWindow = $true
    $trace = Join-Path $temp 'webview2-check.log'
    $check.EnvironmentVariables['IKUN_STARTUP_TRACE'] = $trace
    $proc = [Diagnostics.Process]::Start($check)
    try {
        if (!$proc.WaitForExit(15000)) { $proc.Kill(); throw 'WebView2 probe timed out' }
        if ($proc.ExitCode -or (Get-Content -LiteralPath $trace -Raw) -notmatch '\(packaged\), language=zh-CN') { throw 'WebView2 probe failed' }
    } finally { $proc.Dispose() }

    $version = (Get-Content -LiteralPath package.json -Raw | ConvertFrom-Json).version
    $zip = Join-Path $OutputDirectory "IKUN-Studio-$version-windows-x64.zip"
    & tar.exe -a -cf $zip -C $payload .
    $compilerSetup = Get-Download 'https://github.com/jrsoftware/issrc/releases/download/is-7_1_1/innosetup-7.1.1-x64.exe' 'inno-setup.exe' '8A5A6711C3766A6E5FB74F280BA0E3551E719CE94538D901FDBD1F8F9920B3F0'
    $innoSig = Get-AuthenticodeSignature -LiteralPath $compilerSetup
    if ($innoSig.Status -ne 'Valid' -or $innoSig.SignerCertificate.Subject -notmatch 'Pyrsys') { throw 'Invalid Inno Setup signature' }
    $installCompiler = Start-Process -FilePath $compilerSetup -ArgumentList "/PORTABLE=1 /CURRENTUSER /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP- /DIR=`"$inno`"" -Wait -PassThru -WindowStyle Hidden
    if ($installCompiler.ExitCode) { throw 'Inno Setup compiler extraction failed' }
    & (Join-Path $inno 'ISCC.exe') /Qp "/DPayloadDir=$payload" "/DArtifactDir=$OutputDirectory" '.\build\installer\IKUN-Studio.iss'
    $setup = Join-Path $OutputDirectory "IKUN-Studio-$version-windows-x64-setup.exe"
    $testDir = Join-Path $temp 'installed'
    $testSetup = Start-Process -FilePath $setup -ArgumentList "/SP- /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /DIR=`"$testDir`"" -Wait -PassThru -WindowStyle Hidden
    if ($testSetup.ExitCode) { throw 'Windows x64 installer smoke test failed' }
    & '.\desktop\check-backend.ps1' -Executable (Join-Path $testDir 'IKUN Studio.exe') -ExpectedRuntime portable -ScratchParent $temp
    $checksums = foreach ($asset in $setup,$zip) {
        $hash = (Get-FileHash -LiteralPath $asset -Algorithm SHA256).Hash.ToLowerInvariant()
        "$hash  $(Split-Path -Leaf $asset)"
    }
    $checksums | Set-Content -LiteralPath (Join-Path $OutputDirectory 'SHA256SUMS.txt') -Encoding ascii
} finally {
    Pop-Location
}
