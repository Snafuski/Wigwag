# Taxi to a runway by a last taxiway that meets it on both sides (31L by Alpha, Kilo): it stops at the near side. Not over the runway by another taxiway (KE, K4) and back up from the far side.
import sys
from paths import *
from playwright.sync_api import sync_playwright
from concurrent.futures import ThreadPoolExecutor
JS = r'''([rw,terms])=>{const s=__sim,S=s.S,out=[];S.paused=true;s.VOICE.on=false;s.OPT.crew=false;s.OPT.slips=false;s.SLIP.next=1e12;s.OPT.ops=s.OPT.tows=false;S.cfg.arrPerHr=S.cfg.depPerHr=0;s.setRunways([],[rw]);
 const names=[...new Set(s.G.edges.filter(e=>e.kind==='twy'&&!e.rwy&&e.name&&!/^(A|B)$/.test(e.name)).map(e=>e.name))].filter(n=>s.G.edges.some(e=>e.name===n&&e.pts.some(p=>s.inPoly(p,s.RWYEND[rw].rwy.poly))));
 for(const term of terms){__seed(4);let t=null;S.targets=[];for(let i=0;i<4000&&!t;i++){S.targets=[];s.spawnDeparture();const x=S.targets[0];if(x&&x.term===term&&!x.heavy&&!(x.gate&&x.gate.pushOntoTwy))t=x}if(!t)continue;t.rampPushAt=S.t;t.tagged=true;t.tagAt=null;t.readyCallAt=null;for(let i=0;i<9000&&t.phase!=='ready';i++)s.step(.1);const keep={...t,pos:t.pos.slice()};
  for(const via of ['A','B'])for(const n of names){for(const k in t)if(!(k in keep))delete t[k];Object.assign(t,keep,{pos:keep.pos.slice()});s.atc(`${t.cs} T ${rw} ${via} ${n}`);if(!t.path||t.phase!=='taxi'){continue}
   let on=false,loop=[];for(let i=0;i<t.path.length;i++){if(s.inPoly(t.path[i],s.RWYEND[rw].rwy.poly))on=true;else if(on&&t.pathNames[i]&&t.pathNames[i]!==n&&!/^\d|RWY/.test(t.pathNames[i])&&!loop.includes(t.pathNames[i]))loop.push(t.pathNames[i])}
   out.push([rw,term,via,n,loop.join(' '),Math.round(t.path.reduce((a,p,i)=>a+(i?Math.hypot(p[0]-t.path[i-1][0],p[1]-t.path[i-1][1]):0),0))])}}
 return out}'''
def go(a):
    with sync_playwright() as p:
        b = p.chromium.launch(); g = b.new_page(); er = []; g.on('pageerror', lambda e: er.append(str(e)[:200])); steady(g, sys.argv[1] if len(sys.argv) > 1 else None); r = g.evaluate(JS, a); b.close(); return r, er
with ThreadPoolExecutor(4) as x: R = list(x.map(go, [[r, ['T1', 'T4', 'T5', 'T8']] for r in ('31L', '13R', '4L', '22R', '31R', '13L', '4R', '22L')]))
rows = [q for r, _ in R for q in r]; loops = [q for q in rows if q[4] and q[3] not in ('C1', 'C3') and q[2:4] != ['B', 'YA']]      # C1 and C3 are on the far side: those have to cross. Bravo does not lead to YA
k = [q for q in rows if q[0] == '31L' and q[3] == 'K']
print(len(rows), 'clearances,', len(loops), 'go over the runway by another taxiway and back:')
for q in loops: print('  ', *q)
print('31L by A or B and K:', k)
sys.exit(1 if loops or len(k) < 6 or any(e for _, e in R) else 0)
