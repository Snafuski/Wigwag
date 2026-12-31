#!/bin/bash
# Everything: the cab, the simulator page (with the airport layout check), the desktop app folder and the two kits.
set -euo pipefail; cd "$(dirname "$0")"; ROOT="$PWD"; PY="$ROOT/.venv/bin/python"; [ -x "$PY" ] || PY=python3
(cd cab && npx esbuild cab.js --bundle --minify --format=iife --global-name=WigwagCab --outfile=cab.bundle.js --log-level=error)
node --check sim/src/app.js
"$PY" sim/build.py
cp sim/wigwag_app.html desktop/app/web/index.html
cp -R sim/airports/. desktop/app/airports/
[ "${1:-}" = "kits" ] || { echo "Built. Web page: sim/asdex_jfk.html. For the kits: ./build.sh kits"; exit 0; }
mkdir -p kits
for k in mac windows; do D="kits/Wigwag $k"; mkdir -p "$D/app"; cp -R desktop/app/. "$D/app/"; cp -R "desktop/$k/." "$D/"; cp LICENSE "$D/LICENSE.txt"
  (cd kits; rm -f "$k.new.zip"; zip -qry -X "$k.new.zip" "Wigwag $k"; mv -f "$k.new.zip" "Wigwag $k.zip"); done
echo "Kits: kits/Wigwag mac.zip, kits/Wigwag windows.zip"
