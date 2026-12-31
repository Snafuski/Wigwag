import os; os.chdir(os.path.dirname(os.path.abspath(__file__)))
import json, subprocess, sys
from airports import split, bundle
# the layout check runs on every build: no ramp over a taxiway, every stand on a ramp. A failed check stops the build.
split('data/jfk_airport.json', 'KJFK')
r = subprocess.run([sys.executable, 'fns/check_layout.py', 'data/jfk_airport.json'], capture_output=True, text=True)
if r.returncode:
    print(r.stdout[-3000:], r.stderr[-1500:]); sys.exit('layout check failed: not built')
print(r.stdout.strip().splitlines()[-1])
import msfs_variant; msfs_variant.make()
cab = open('../cab/cab.bundle.js').read().replace('</script','<\\/script')
shell = open('src/shell.html').read().replace('/*CAB*/', cab).replace('/*APP*/', open('src/app.js').read())
# wigwag_app.html: for the desktop app, which reads its airports folder. asdex_jfk.html: the web page, with the airports inside.
open('wigwag_app.html', 'w').write(shell.replace('/*AIRPORTS*/', '{}'))
web = shell.replace('/*AIRPORTS*/', json.dumps(bundle(), separators=(',', ':')).replace('</', '<\\/'))
open('asdex_jfk.html', 'w').write(web); print(len(web), len(shell))
