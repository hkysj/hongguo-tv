# Preview helper (not part of the repo): screenshot a URL with headless Edge.
# Started through Start-Process because a direct CreateProcess from this shell
# makes the browser exit at once without writing anything.
param([string]$Url, [string]$Out, [int]$Scale = 2, [string]$Size = '960,540')
$edge = Get-ChildItem 'C:\Program Files (x86)\Microsoft\Edge\Application' -Directory |
    Where-Object { Test-Path (Join-Path $_.FullName 'msedge.exe') } |
    Sort-Object { [version]$_.Name } | Select-Object -Last 1 |
    ForEach-Object { Join-Path $_.FullName 'msedge.exe' }
# A fresh profile every time: the browser would otherwise reuse yesterday's app.js.
$profile = Join-Path $env:TEMP 'fork-preview\profile-shot'
if (Test-Path $profile) { Remove-Item -Recurse -Force $profile }
if (Test-Path $Out) { Remove-Item $Out }
$browserArgs = @('--headless=new', '--disable-gpu', '--no-first-run', '--hide-scrollbars',
    "--window-size=$Size", "--force-device-scale-factor=$Scale", '--virtual-time-budget=10000',
    "--user-data-dir=$profile", "--screenshot=$Out", $Url)
$p = Start-Process -FilePath $edge -ArgumentList $browserArgs -Wait -PassThru -NoNewWindow
if (Test-Path $Out) { 'ok ' + (Get-Item $Out).Length } else { 'no file; exit=' + $p.ExitCode }
