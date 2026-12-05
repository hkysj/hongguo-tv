# Preview helper (not part of the repo): crop a region of a PNG and save it as PNG.
param([string]$Src, [string]$Dst, [int]$X = 0, [int]$Y = 0, [int]$W = 480, [int]$H = 1080)
Add-Type -AssemblyName System.Drawing
$image = [System.Drawing.Image]::FromFile($Src)
$rect = New-Object System.Drawing.Rectangle($X, $Y, [Math]::Min($W, $image.Width - $X), [Math]::Min($H, $image.Height - $Y))
$bitmap = New-Object System.Drawing.Bitmap($rect.Width, $rect.Height)
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$graphics.DrawImage($image, (New-Object System.Drawing.Rectangle(0, 0, $rect.Width, $rect.Height)), $rect, [System.Drawing.GraphicsUnit]::Pixel)
$bitmap.Save($Dst, [System.Drawing.Imaging.ImageFormat]::Png)
$graphics.Dispose(); $bitmap.Dispose(); $image.Dispose()
'ok ' + (Get-Item $Dst).Length
