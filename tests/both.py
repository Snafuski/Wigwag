# A page with the MSFS version of the airport in it as well, as the app has (the web page has only the airports themselves).
import json, os, sys
from paths import ROOT
sys.path.insert(0, ROOT + '/sim')
from airports import load
def both_page():
    A = ROOT + '/sim/airports'; ids = ['KJFK', 'KJFK-MSFS']
    data = {i: {f[:-5]: load(f'{A}/{i}/{f}') for f in sorted(os.listdir(f'{A}/{i}')) if f.endswith('.json')} for i in ids}
    s = open(ROOT + '/sim/src/shell.html').read().replace('/*CAB*/', '').replace('/*APP*/', open(ROOT + '/sim/src/app.js').read()).replace('/*AIRPORTS*/', json.dumps(data, separators=(',', ':')).replace('</', '<\\/'))
    os.makedirs(ROOT + '/tests/out', exist_ok=True); p = f'{ROOT}/tests/out/both-{os.getpid()}.html'; open(p, 'w').write(s); return p
