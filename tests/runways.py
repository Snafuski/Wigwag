# Can every runway be used? 1) from stands all over the airport, every departure runway has a route; 2) every taxiway that meets a runway near its
# departure end can be given as the entry, and is the one used; 3) the entries on the charts, as a controller says them; 4) with no arrivals,
# departures really take off from each one.      python3 runways.py
from paths import *
from playwright.sync_api import sync_playwright
import sys
from concurrent.futures import ThreadPoolExecutor
ENDS = ['4L', '4R', '13L', '13R', '22L', '22R', '31L', '31R']; OPP = {'4L': '4R', '4R': '4L', '13L': '13R', '13R': '13L', '22L': '22R', '22R': '22L', '31L': '31R', '31R': '31L'}
# [departure runway, taxi command after the callsign, the last taxiway of the route]
CHART = [('4L', 'T 4L', 'K1'), ('4L', 'T 4L@K1', 'K1'), ('4L', 'T 4L@K2', 'K2'), ('4L', 'T 4L@K3', 'K3'), ('4L', 'T 4L A K', 'K1'), ('4L', 'T 4L A K K1', 'K1'), ('4L', 'T 4L A K K2', 'K2'),
         ('4L', 'T 4L A K K3', 'K3'), ('4L', 'T 4L A K1', 'K1'), ('4L', 'T 4L A K2', 'K2'), ('4L', 'T 4L A K3', 'K3'), ('4L', 'T 4L B K3', 'K3'), ('4R', 'T 4R', 'Z'), ('4R', 'T 4R@Z', 'Z'), ('13L', 'T 13L@C3', 'C3'), ('13L', 'T 13L@U3', 'U3')]
PUT = r'''const s=__sim,S=s.S,G=s.G;S.paused=true;s.VOICE.on=false;__seed(1);
 const put=(g,d)=>{S.targets=[];let t=null;for(let k=0;k<80&&!t;k++){s.spawnDeparture();t=S.targets.find(x=>x.role==='dep')}if(!t)return null;S.targets=[t];t.type='B738';t.heavy=false;t.cat='C';t.gate=g;t.node=g.node;t.pos=G.nodes[g.node].slice();t.hdg=g.hdg;t.term=g.term;t.rwy=d;
  const p=s.pushPlan(t,'');t.pos=p.pts[p.pts.length-1].slice();t.hdg=p.hdg;t.phase='ready';t.pushed=true;t.tagged=true;t.tagAt=null;t.node=undefined;t.suNose=p.nose?{nose:p.nose,at:t.pos.slice()}:null;return t};
 const last=(names)=>names.filter(Boolean).pop(),gates=s.AP.gates.filter(g=>g.pushTo&&!g.hangar&&/^T\d/.test(g.term)&&(g.max||999)>=117);'''
ROUTES = '([d,l,chart])=>{' + PUT + r'''const bad=[];let n=0;s.setRunways([l],[d]);
 for(const g of gates.filter((_,i)=>i%5===0)){const t=put(g,d);n++;const r=s.buildTaxi(t,s.parseTaxiDest(t,d));if(r.err)bad.push(g.id+': '+r.err)}
 const end=s.RWYEND[d],along=q=>(q[0]-end.start[0])*end.dir[0]+(q[1]-end.start[1])*end.dir[1],g=gates.find(x=>x.term==='T4')||gates[0];
 const names=new Set();for(const q of s.runwayNodes(d))if(along(G.nodes[q])<2500)for(const i of G.adj[q]){const e=G.edges[i];if(e.name&&!e.rwy&&e.kind==='twy'&&!e.closed)names.add(e.name)}
 for(const v of names){const t=put(g,d);n++;const r=s.buildTaxi(t,s.parseTaxiDest(t,d+'@'+v));if(r.err)bad.push('at '+v+': '+r.err);else if(last(r.names)!==v)bad.push('at '+v+': comes on at '+last(r.names))}
 for(const [,c,want] of chart){const t=put(g,d);n++;const e=s.atc(t.cs+' '+c),got=t.phase==='taxi'?last(t.pathNames||[]):'no route'+(e?' '+e:'');if(got!==want)bad.push('"'+c+'": '+got+', wanted '+want)}
 return {n,entries:[...names],bad}}'''
FLY = r'''([l,d])=>{const s=__sim,S=s.S;S.paused=true;s.VOICE.on=false;s.OPT.crew=false;__seed(1);s.setRunways([l],[d]);S.targets=[];S.cfg.arrAuto=false;S.cfg.arrPerHr=0;S.cfg.depAuto=true;S.cfg.depPerHr=30;const M=new Map();let up=0,i=0;
 for(;i<27000&&up<2;i++){s.step(0.1);if(i%10)continue;s.radarSweep();for(const t of S.targets){if(t.role!=='dep'||t.tow||!t.cs)continue;const q=M.get(t)||{at:-99};M.set(t,q);if(t.phase==='climb'&&!q.up){q.up=1;if(t.rwy===d)up++}if(S.t-q.at<20)continue;
  const h=(t.stopReason||'').startsWith('hs:')?t.stopReason.slice(3).split(' - ').join('/').split('/'):null;let c=null;if(t.phase==='ready'&&!q.tx){q.tx=1;c=' T '+t.rwy}else if(t.phase==='holding'||(h&&h.includes(t.rwy)))c=' CTO';else if(h)c=' X '+h[0];if(c){q.at=S.t;s.atc(t.cs+c)}}}
 return [up,Math.round(i/600),(S.errs||[]).slice(0,3)]}'''
def one(d):
    with sync_playwright() as p:
        b = p.chromium.launch(); g = b.new_page(); er = []; g.on('pageerror', lambda e: er.append(str(e)[:200])); steady(g)
        r = g.evaluate(ROUTES, [d, OPP[d], [c for c in CHART if c[0] == d]]); f = g.evaluate(FLY, [OPP[d], d]); b.close(); return d, r, f, er
if __name__ == '__main__':
    fail = 0
    with ThreadPoolExecutor(4) as x:
        for d, r, f, er in x.map(one, ENDS):
            ok = not r['bad'] and f[0] >= 2 and not f[2] and not er; fail += not ok
            print(('ok   ' if ok else 'FAIL ') + f"{d:4} {r['n']} routes, entries {' '.join(r['entries'])} | {f[0]} took off within {f[1]} min", '' if ok else (r['bad'][:12], f[2], er))
    print('runways:', 'FAILED' if fail else 'passed'); sys.exit(1 if fail else 0)
