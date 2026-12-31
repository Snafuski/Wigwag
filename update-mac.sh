#!/bin/bash
# Puts the build into the Wigwag.app on this Mac: only files that changed. Quit Wigwag first, or reopen it after.
#   ./update-mac.sh ["/path/to/Wigwag.app"]
set -euo pipefail; cd "$(dirname "$0")"
APP="${1:-$HOME/Desktop/ASDE-X/Wigwag.app}"; T="$APP/Contents/Resources/app"
[ -f "$T/main.js" ] || { echo "No Wigwag at $APP"; exit 1; }
python3 - "$T" <<'P'
import os,sys,shutil,filecmp
T=sys.argv[1];n=0
for r,_,fs in os.walk('desktop/app'):
    for f in fs:
        if f=='.DS_Store': continue
        s=os.path.join(r,f);d=os.path.join(T,os.path.relpath(s,'desktop/app'))
        if os.path.exists(d) and filecmp.cmp(s,d,False): continue
        os.makedirs(os.path.dirname(d),exist_ok=True); shutil.copyfile(s,d+'.part'); shutil.copymode(d if os.path.exists(d) else s,d+'.part'); os.replace(d+'.part',d); n+=1; print(' ',os.path.relpath(d,T))
print(n,'files changed')
P
