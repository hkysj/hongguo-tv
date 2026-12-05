# Preview helper (not part of the repo): load a URL in headless Edge and save the DOM.
param([string]$Url, [string]$Out)
$edge = Get-ChildItem 'C:\Program Files (x86)\Microsoft\Edge\Application' -Directory |
    Where-Object { Test-Path (Join-Path $_.FullName 'msedge.exe') } |
    Sort-Object { [version]$_.Name } | Select-Object -Last 1 |
    ForEach-Object { Join-Path $_.FullName 'msedge.exe' }
# A fresh profile every time: the browser would otherwise reuse yesterday's app.js.
$profile = Join-Path $env:TEMP 'fork-preview\profile-dump'
if (Test-Path $profile) { Remove-Item -Recurse -Force $profile }
if (Test-Path $Out) { Remove-Item $Out }
$browserArgs = @('--headless=new', '--disable-gpu', '--no-first-run', '--window-size=990,640',
    '--virtual-time-budget=8000', "--user-data-dir=$profile", '--dump-dom', $Url)
$p = Start-Process -FilePath $edge -ArgumentList $browserArgs -Wait -PassThru -NoNewWindow -RedirectStandardOutput $Out
if (Test-Path $Out) { 'ok ' + (Get-Item $Out).Length } else { 'no file; exit=' + $p.ExitCode }
