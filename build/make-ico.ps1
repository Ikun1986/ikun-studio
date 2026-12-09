# 生成多尺寸 ICO（PNG 压缩条目，Windows Vista+ 支持）；PowerShell 5.1 兼容写法
Add-Type -AssemblyName System.Drawing

$src = Join-Path $PSScriptRoot 'icon.png'
$out = Join-Path $PSScriptRoot 'icon.ico'
$sizes = @(16, 24, 32, 48, 64, 128, 256)

$img = [System.Drawing.Image]::FromFile($src)
$entries = New-Object System.Collections.ArrayList

foreach ($s in $sizes) {
    $bmp = New-Object System.Drawing.Bitmap -ArgumentList $s, $s, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.DrawImage($img, 0, 0, $s, $s)
    $g.Dispose()
    $ms = New-Object System.IO.MemoryStream
    $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
    $bytes = $ms.ToArray()
    $ms.Dispose()
    $bmp.Dispose()
    $w = $s
    if ($s -ge 256) { $w = 0 }
    [void]$entries.Add([pscustomobject]@{ Size = $w; Bytes = $bytes })
}
$img.Dispose()

$fs = [System.IO.File]::Create($out)
$bw = New-Object System.IO.BinaryWriter($fs)

$bw.Write([UInt16]0)          # reserved
$bw.Write([UInt16]1)          # type = icon
$bw.Write([UInt16]$entries.Count)

$offset = 6 + 16 * $entries.Count
foreach ($e in $entries) {
    $bw.Write([Byte]$e.Size)   # width
    $bw.Write([Byte]$e.Size)   # height
    $bw.Write([Byte]0)         # colorCount
    $bw.Write([Byte]0)         # reserved
    $bw.Write([UInt16]1)       # planes
    $bw.Write([UInt16]32)      # bitCount
    $bw.Write([UInt32]$e.Bytes.Length)
    $bw.Write([UInt32]$offset)
    $offset = $offset + $e.Bytes.Length
}
foreach ($e in $entries) { $bw.Write($e.Bytes) }

$bw.Flush()
$bw.Close()
$fs.Close()

Write-Output ("ICO: {0} bytes, {1} sizes" -f (Get-Item $out).Length, $entries.Count)
