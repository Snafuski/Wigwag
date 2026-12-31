# Builds "Wigwag" for Windows on this PC.
# It downloads three things, each from its publisher, and checks every download against a known checksum:
#   1. Electron, the app shell                    github.com/electron/electron    (official release)
#   2. sherpa-onnx, the speech engine             registry.npmjs.org              (official package)
#   3. Kokoro, the voice model vice also uses     github.com/k2-fsa/sherpa-onnx   (official release)
# Nothing is installed outside this folder. To remove everything, delete this folder.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$name = 'Wigwag'
$EV = '45.8.2'; $SV = '1.12.40'
$items = @(
  @{ what = 'app shell (160 MB)';     file = "electron-v$EV-win32-x64.zip";    url = "https://github.com/electron/electron/releases/download/v$EV/electron-v$EV-win32-x64.zip";                                   sha = '995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3' },
  @{ what = 'speech engine (10 MB)';  file = "sherpa-onnx-win-x64-$SV.tgz";    url = "https://registry.npmjs.org/sherpa-onnx-win-x64/-/sherpa-onnx-win-x64-$SV.tgz";                                           sha = 'dc8e9b0d7cb017584e60c747e9666362dde5f632697a6ed211c731464753f04c' },
  @{ what = 'voice model (350 MB)';   file = 'kokoro-multi-lang-v1_0.tar.bz2'; url = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-multi-lang-v1_0.tar.bz2';                      sha = '554078e536e7f426be00f3bda601307dbc26b3baa3607af962abe61fe167c25c' }
)
function Find-Tool($names) { foreach ($n in $names) { $c = Get-Command $n -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1; if ($c) { return $c.Source } }; return $null }
function Test-Sum($path, $sha) { (Test-Path -LiteralPath $path) -and ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLower() -eq $sha) }

try {
  if (-not (Test-Path -LiteralPath (Join-Path $here 'app'))) { throw "The 'app' folder is missing. Unzip the whole kit first, then run build-windows.cmd from inside it." }
  $tar = Find-Tool @('tar.exe', 'tar')
  if (-not $tar) { throw 'This needs the tar program that comes with Windows 10 (version 1803 or later) and Windows 11.' }
  $curl = Find-Tool @('curl.exe')
  if (-not $curl -and $env:OS -ne 'Windows_NT') { $curl = Find-Tool @('curl') }

  $dl = Join-Path $here '.downloads'
  New-Item -ItemType Directory -Force -Path $dl | Out-Null
  foreach ($i in $items) {
    $f = Join-Path $dl $i.file
    if (Test-Sum $f $i.sha) { Write-Host "  have the $($i.what)"; continue }
    Write-Host "  downloading the $($i.what) ..."
    if ($curl) { & $curl -L --fail --retry 3 --progress-bar -o $f $i.url; if ($LASTEXITCODE -ne 0) { throw "The download of the $($i.what) failed. Check the internet connection and run this again." } }
    else { Invoke-WebRequest -Uri $i.url -OutFile $f -UseBasicParsing }
    if (-not (Test-Sum $f $i.sha)) { Remove-Item -LiteralPath $f -Force -ErrorAction SilentlyContinue; throw "The $($i.what) did not match its checksum, so it was thrown away. Run this again." }
  }

  Write-Host '  putting the app together ...'
  $build = Join-Path $here '.asdex-build'
  if (Test-Path -LiteralPath $build) { Remove-Item -LiteralPath $build -Recurse -Force }
  $out = Join-Path $build $name
  New-Item -ItemType Directory -Force -Path $out | Out-Null
  Expand-Archive -LiteralPath (Join-Path $dl $items[0].file) -DestinationPath $out -Force
  Rename-Item -LiteralPath (Join-Path $out 'electron.exe') -NewName "$name.exe"
  $res = Join-Path $out 'resources'
  $stock = Join-Path $res 'default_app.asar'
  if (Test-Path -LiteralPath $stock) { Remove-Item -LiteralPath $stock -Force }
  Copy-Item -LiteralPath (Join-Path $here 'app') -Destination (Join-Path $res 'app') -Recurse
  $engine = Join-Path (Join-Path (Join-Path $res 'app') 'node_modules') 'sherpa-onnx-win-x64'
  New-Item -ItemType Directory -Force -Path $engine | Out-Null
  & $tar -xzf (Join-Path $dl $items[1].file) -C $engine --strip-components 1
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath (Join-Path $engine 'sherpa-onnx.node'))) { throw 'The speech engine could not be unpacked.' }
  $models = Join-Path $res 'models'
  New-Item -ItemType Directory -Force -Path $models | Out-Null
  Copy-Item -LiteralPath (Join-Path $dl $items[2].file) -Destination (Join-Path $models $items[2].file)

  $final = Join-Path $here $name
  if (Test-Path -LiteralPath $final) { Remove-Item -LiteralPath $final -Recurse -Force }
  Move-Item -LiteralPath $out -Destination $final
  Remove-Item -LiteralPath $build -Recurse -Force
  Write-Host ''
  Write-Host "Done. The program is in the '$name' folder here: open it and run '$name.exe'."
  Write-Host 'The first start unpacks the voices, which takes about a minute.'
}
catch {
  Write-Host ''
  Write-Host "STOPPED: $($_.Exception.Message)" -ForegroundColor Red
  exit 1
}
