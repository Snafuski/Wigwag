# Airline radio names: every airline that flies here has one, the voice gets the ones it would mispronounce as they sound, the screen and recognition keep the real name.
import re, sys, json
from paths import *
from playwright.sync_api import sync_playwright
SAID = {'AVA': 'Ahviyonka', 'DLH': 'Looft hahnza', 'QFA': 'Quantus', 'CPA': 'Kuh thay', 'UAE': 'Emmer its', 'MSR': 'Egypt air', 'RAM': 'Royal Air Ma rock', 'ANA': 'All Nip pon', 'GLG': 'Guh lah puh gohs',
        'VIV': 'Aero en lahsess', 'CXA': 'Shyah men Air', 'GEC': 'Looft hahnza Cargo', 'ISR': 'Izz rare', 'DAL': 'Delta', 'BAW': 'Speedbird'}
FAA = {'ISR': 'Israir', 'UZB': 'Uzbek', 'CHG': 'Challenge', 'NOS': 'Moonflower', 'PGN': 'Peregrine', 'WGN': 'Western Global', 'BCS': 'Postman'}
F = open(ROOT + '/sim/airports/KJFK/traffic.json').read() + open(ROOT + '/sim/airports/KJFK/gates.json').read()
codes = sorted(set(re.findall(r'"([A-Z]{3})"', F)) - {'CGO', 'QAC', 'SQC', 'KSZ'})      # a terminal, and three the FAA list has no radio name for
with sync_playwright() as p:
    b = p.chromium.launch(); g = b.new_page(); steady(g)
    r = g.evaluate(r'''([said,codes])=>{const s=__sim,S=s.S;S.paused=true;s.VOICE.on=false;const out={say:{},none:codes.filter(c=>!s.CALLSIGN_SAY[c]),heard:{}};
      for(const a in said)out.say[a]=s.sayText(a+'423, runway 31L');
      for(const [a,names] of Object.entries({UZB:['uzbek','uzbekistan'],ISR:['israir'],DLH:['lufthansa'],AVA:['avianca'],CPA:['cathay'],BCS:['postman'],WGN:['western global']}))for(const n of names){__seed(3);S.targets=[];for(let i=0;i<50&&!S.targets.length;i++)s.spawnArrival();const t=S.targets[0];t.al=a;t.cs=a+'423';t.tagged=true;const h=s.hear(n+' four twenty three hold position');out.heard[n]=h&&h.cs}
      return out}''', [SAID, codes]); b.close()
    names = None
bad = [(a, r['say'][a]) for a in SAID if not r['say'][a].startswith(SAID[a] + ' four twenty three')] + [('no name', c) for c in r['none']] + [(n, c) for n, c in r['heard'].items() if not c]
print(len(SAID), 'spoken,', len(codes), 'airlines with a name,', len(r['heard']), 'heard;', len(bad), 'wrong'); [print('  ', *x) for x in bad]
sys.exit(1 if bad else 0)
