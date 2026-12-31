#!/bin/bash
# Builds "Wigwag.app" in this folder. Run it in Terminal:  bash build-mac.command
#
# It downloads three things (about 500 MB), checks each one against a known checksum, and puts them together:
#   1. Electron, the app shell                   github.com/electron/electron    (official release)
#   2. sherpa-onnx, the speech engine            registry.npmjs.org              (official package)
#   3. Kokoro, the voice model vice also uses    github.com/k2-fsa/sherpa-onnx   (official release)
# Nothing is installed outside this folder. Finished downloads are kept in .downloads, so a second run is quick.
#
#   bash build-mac.command         build the app
#   bash build-mac.command test    run the built app's self test and write a report
set -euo pipefail
cd "$(dirname "$0")"
HERE="$PWD"

EV=45.8.2
SV=1.12.40
case "${ASDEX_ARCH:-$(uname -m)}" in
  arm64)  EA=arm64; ESUM=4b70082b29acbb746d1a0d4f20290ca7f988f2c07a29a2082b2b3b88bac79b1e; SSUM=a3e5bc07933c0192a627795092a11cdf0c124e22290accd552349e300761b5d3 ;;
  x86_64) EA=x64;   ESUM=5f24b6b10fdc4c40ca1ff4927cc4f7f29a3743f63230a4970d10c282f5b8ab2f; SSUM=37b93a9476a419efd1de0dfd953a3bc25f7290e5d02e341b2d277dca64207ce8 ;;
  *) echo "This Mac's processor ($(uname -m)) is not supported."; exit 1 ;;
esac
MSUM=554078e536e7f426be00f3bda601307dbc26b3baa3607af962abe61fe167c25c

if [ ! -f "$HERE/app/main.js" ]; then echo "The app folder is missing. Keep build-mac.command next to the app folder."; exit 1; fi

if [ "${1:-}" = "test" ]; then
  if [ ! -d "$HERE/Wigwag.app" ]; then echo "Build the app first:  bash build-mac.command"; exit 1; fi
  echo "Running the self test (about a minute). You should hear three pilots."
  ASDEX_SELFTEST=1 ASDEX_SELFTEST_OUT="$HERE/selftest" "$HERE/Wigwag.app/Contents/MacOS/Electron" 2>&1 | grep SELFTEST || true
  echo "The report and a picture of the window are in: $HERE/selftest"
  exit 0
fi

sum() { shasum -a 256 "$1" | cut -d' ' -f1; }
fetch() { # url, file, checksum, label
  if [ -f "$2" ] && [ "$(sum "$2")" = "$3" ]; then echo "  have $4"; return; fi
  echo "  downloading $4"
  curl -L --fail --retry 3 --progress-bar -o "$2.part" "$1"
  if [ "$(sum "$2.part")" != "$3" ]; then
    rm -f "$2.part"
    echo "  $4 did not match its checksum, so nothing was built. Please try again."
    exit 1
  fi
  mv "$2.part" "$2"
}

echo "1/4 Downloads ($EA)"
mkdir -p "$HERE/.downloads"
fetch "https://github.com/electron/electron/releases/download/v$EV/electron-v$EV-darwin-$EA.zip" "$HERE/.downloads/electron-$EV-$EA.zip" "$ESUM" "app shell (120 MB)"
fetch "https://registry.npmjs.org/sherpa-onnx-darwin-$EA/-/sherpa-onnx-darwin-$EA-$SV.tgz" "$HERE/.downloads/sherpa-$SV-$EA.tgz" "$SSUM" "speech engine (20 MB)"
fetch "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-multi-lang-v1_0.tar.bz2" "$HERE/.downloads/kokoro-multi-lang-v1_0.tar.bz2" "$MSUM" "voice model (350 MB)"

echo "2/4 Putting the app together"
rm -rf "$HERE/.asdex-build"
mkdir "$HERE/.asdex-build"
ditto -x -k "$HERE/.downloads/electron-$EV-$EA.zip" "$HERE/.asdex-build"
mv "$HERE/.asdex-build/Electron.app" "$HERE/.asdex-build/Wigwag.app"
R="$HERE/.asdex-build/Wigwag.app/Contents/Resources"
rm -f "$R/default_app.asar"
cp -R "$HERE/app" "$R/app"
[ -f "$HERE/app/asdex.icns" ] && cp "$HERE/app/asdex.icns" "$R/electron.icns"
mkdir -p "$R/app/node_modules/sherpa-onnx-darwin-$EA"
tar -xzf "$HERE/.downloads/sherpa-$SV-$EA.tgz" -C "$R/app/node_modules/sherpa-onnx-darwin-$EA" --strip-components 1
mkdir -p "$R/models"
tar -xjf "$HERE/.downloads/kokoro-multi-lang-v1_0.tar.bz2" -C "$R/models"

echo "3/4 Naming and signing it for this Mac"
P="$HERE/.asdex-build/Wigwag.app/Contents/Info.plist"
plutil -replace CFBundleName -string "Wigwag" "$P"
plutil -replace CFBundleDisplayName -string "Wigwag" "$P"
plutil -replace CFBundleIdentifier -string "local.wigwag" "$P"
xattr -cr "$HERE/.asdex-build/Wigwag.app"
chmod +x "$R/app/bin/asdex-parakeet-darwin-"* 2>/dev/null || true
codesign --force --sign - "$R/app/bin/asdex-parakeet-darwin-"* >/dev/null 2>&1 || true
codesign --force --sign - "$R/app/node_modules/sherpa-onnx-darwin-$EA"/*.dylib "$R/app/node_modules/sherpa-onnx-darwin-$EA"/*.node >/dev/null 2>&1 || true
if ! codesign --force --deep --sign - "$HERE/.asdex-build/Wigwag.app" >"$HERE/.downloads/codesign.log" 2>&1; then
  echo "  signing failed:"; tail -5 "$HERE/.downloads/codesign.log"; exit 1
fi

echo "4/4 Done"
rm -rf "$HERE/Wigwag.app"
mv "$HERE/.asdex-build/Wigwag.app" "$HERE/Wigwag.app"
rmdir "$HERE/.asdex-build" 2>/dev/null || true
echo
echo "Built: $HERE/Wigwag.app"
echo "Double click it to open, or drag it to Applications first."
echo "If something is wrong, run:  bash build-mac.command test"
open -R "$HERE/Wigwag.app" 2>/dev/null || true
