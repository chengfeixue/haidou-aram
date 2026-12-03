# Persistent Windows 10/11 WinRT Local OCR Worker (zh-Hans-CN)
# Reads JSON lines on stdin: {"imagePath":"C:\\...\\frame.png","rois":[{"x":0.2,"y":0.37,"w":0.16,"h":0.085},...]}
# Writes JSON lines on stdout: {"texts":["...","...","..."],"elapsedMs":52}

$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Runtime.WindowsRuntime

$null = [Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrResult, Windows.Media.Ocr, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

function Await-WinRT($WinRtTask, $ResultType) {
    $netTask = $asTaskGeneric.MakeGenericMethod($ResultType).Invoke($null, @($WinRtTask))
    $netTask.Wait(-1) | Out-Null
    return $netTask.Result
}

$ocrEngine = $null
try {
    $lang = New-Object Windows.Globalization.Language('zh-Hans-CN')
    if ([Windows.Media.Ocr.OcrEngine]::IsLanguageSupported($lang)) {
        $ocrEngine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang)
    }
} catch {
    $ocrEngine = $null
}
if (-not $ocrEngine) {
    $ocrEngine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
}
if (-not $ocrEngine) {
    Write-Output '{"error":"Windows WinRT OCR 引擎不可用，请在 Windows 设置 -> 时间和语言 中确认已安装中文(简体)语言包"}'
    [Console]::Out.Flush()
    exit 1
}

function Invoke-OcrBitmap([System.Drawing.Bitmap]$bmp) {
    $ms = New-Object System.IO.MemoryStream
    try {
        $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
        $ms.Position = 0
        $ras = [System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($ms)
        try {
            $decoder = Await-WinRT ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($ras)) ([Windows.Graphics.Imaging.BitmapDecoder])
            $softBmp = Await-WinRT ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
            $res = Await-WinRT ($ocrEngine.RecognizeAsync($softBmp)) ([Windows.Media.Ocr.OcrResult])
            $lines = @()
            foreach ($line in $res.Lines) {
                $lines += $line.Text
            }
            return ($lines -join "`n")
        } finally {
            $ras.Dispose()
        }
    } finally {
        $ms.Dispose()
    }
}

Write-Output '{"ready":true}'
[Console]::Out.Flush()

while ($null -ne ($rawLine = [Console]::In.ReadLine())) {
    if ([string]::IsNullOrWhiteSpace($rawLine)) { continue }
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    try {
        $req = $rawLine | ConvertFrom-Json
        $imgPath = $req.imagePath
        $rois = $req.rois
        $texts = @()

        # Read via byte buffer to avoid Windows file locking on temp PNGs
        $rawBytes = [System.IO.File]::ReadAllBytes($imgPath)
        $srcStream = New-Object System.IO.MemoryStream(, $rawBytes)
        try {
            $src = New-Object System.Drawing.Bitmap($srcStream)
            try {
                $W = $src.Width
                $H = $src.Height
                foreach ($roi in $rois) {
                    $rx = [Math]::Max(0, [Math]::Min($W - 2, [int][Math]::Round($roi.x * $W)))
                    $ry = [Math]::Max(0, [Math]::Min($H - 2, [int][Math]::Round($roi.y * $H)))
                    $rw = [Math]::Max(2, [Math]::Min($W - $rx, [int][Math]::Round($roi.w * $W)))
                    $rh = [Math]::Max(2, [Math]::Min($H - $ry, [int][Math]::Round($roi.h * $H)))

                    # Upscale 2x for sharper stylized game UI fonts
                    $crop = New-Object System.Drawing.Bitmap(($rw * 2), ($rh * 2))
                    try {
                        $g = [System.Drawing.Graphics]::FromImage($crop)
                        try {
                            $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
                            $g.DrawImage($src, (New-Object System.Drawing.Rectangle(0, 0, ($rw * 2), ($rh * 2))), (New-Object System.Drawing.Rectangle($rx, $ry, $rw, $rh)), [System.Drawing.GraphicsUnit]::Pixel)
                        } finally {
                            $g.Dispose()
                        }
                        $texts += (Invoke-OcrBitmap $crop)
                    } finally {
                        $crop.Dispose()
                    }
                }
            } finally {
                $src.Dispose()
            }
        } finally {
            $srcStream.Dispose()
        }

        $sw.Stop()
        $outObj = @{ texts = $texts; elapsedMs = [int]$sw.ElapsedMilliseconds }
        Write-Output ($outObj | ConvertTo-Json -Compress)
    } catch {
        $sw.Stop()
        $errObj = @{ error = $_.Exception.Message; texts = @(); elapsedMs = [int]$sw.ElapsedMilliseconds }
        Write-Output ($errObj | ConvertTo-Json -Compress)
    }
    [Console]::Out.Flush()
}
