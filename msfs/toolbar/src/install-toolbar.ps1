# Builds the toolbar panel with Microsoft's own package tool from the MSFS 2024 SDK and copies it to the Community folder. Nothing else is changed.
$ErrorActionPreference = 'Stop'
function Stop-Here($t) { Write-Host $t -ForegroundColor Yellow; exit 1 }
if (Get-Process FlightSimulator2024 -ErrorAction SilentlyContinue) { Stop-Here 'MSFS 2024 is running. Close it first: a new button only shows after a restart, and the package tool may need the sim to itself.' }

# the package tool
$tool = $null
foreach ($d in @($env:MSFS2024_SDK, "$env:SystemDrive\MSFS 2024 SDK", 'D:\MSFS 2024 SDK', 'E:\MSFS 2024 SDK', $env:MSFS_SDK)) {
  if ($d) { $t = Join-Path $d 'Tools\bin\fspackagetool.exe'; if (Test-Path -LiteralPath $t) { $tool = $t; break } }
}
if (-not $tool) { Stop-Here "The MSFS 2024 SDK was not found. In MSFS 2024 turn on Developer Mode, then Help, SDK Installer (Core). Install it, then run this again." }
Write-Host "Package tool: $tool"

# the Community folder
$opt = @((Join-Path $env:APPDATA 'Microsoft Flight Simulator 2024\UserCfg.opt'), (Join-Path $env:LOCALAPPDATA 'Packages\Microsoft.Limitless_8wekyb3d8bbwe\LocalCache\UserCfg.opt')) | Where-Object { Test-Path -LiteralPath $_ }
$community = $null
foreach ($o in $opt) {
  $m = [regex]::Match((Get-Content -LiteralPath $o -Raw), '(?m)^\s*InstalledPackagesPath\s+"([^"]+)"')
  if ($m.Success) { $c = Join-Path $m.Groups[1].Value 'Community'; if (Test-Path -LiteralPath $c) { $community = $c; break } }
}
if (-not $community) { Stop-Here 'The MSFS 2024 Community folder was not found. Start the sim once, close it, then run this again.' }
Write-Host "Community folder: $community"

# build in a fresh temporary folder
$work = Join-Path $env:TEMP ('wigwag-tower-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'src') -Destination $work -Recurse
Write-Host 'Building. MSFS may open by itself for a moment: leave it alone, it closes again.'
$p = Start-Process -FilePath $tool -ArgumentList ('"' + (Join-Path $work 'wigwag-tower.xml') + '" -nomirroring') -WorkingDirectory $work -PassThru -Wait
$name = 'wigwag-ingamepanels-tower'; $out = Join-Path $work "Packages\$name"
$ready = { (Test-Path -LiteralPath (Join-Path $out 'layout.json')) -and (Test-Path -LiteralPath (Join-Path $out 'manifest.json')) -and (Get-ChildItem -LiteralPath $out -Recurse -Filter '*.spb' -ErrorAction SilentlyContinue) }
$end = (Get-Date).AddMinutes(6)
while (-not (& $ready) -and (Get-Date) -lt $end) { Start-Sleep -Seconds 2 }
if (-not (& $ready)) { Stop-Here "The package tool did not make the panel. Its own report, if any, is in $work. Tell Claude what is in that folder." }
Start-Sleep -Seconds 3

# into Community, over an earlier copy of this same panel
$to = Join-Path $community $name
if (-not (Test-Path -LiteralPath $to)) { New-Item -ItemType Directory -Path $to | Out-Null }
Copy-Item -Path (Join-Path $out '*') -Destination $to -Recurse -Force
Write-Host ''
Write-Host "Done: $to" -ForegroundColor Green
Write-Host 'Start MSFS 2024. The Wigwag button is in the toolbar at the top of the screen in a flight (if it is hidden, turn it on with the gear at the end of the toolbar).'
exit 0
