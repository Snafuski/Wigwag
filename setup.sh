#!/bin/bash
# Once, after unpacking: what the build and the tests need. Python 3.9+ and Node 18+ must be there already.
set -euo pipefail; cd "$(dirname "$0")"
python3 -m venv .venv; .venv/bin/pip -q install shapely numpy playwright
.venv/bin/playwright install chromium
(cd cab && npm ci --silent)
[ -d .git ] || { git init -q && git add -A && git commit -qm "Wigwag, moved from the Claude chat" || echo "git: set your name and email, then commit"; }
./build.sh
