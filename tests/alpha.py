# Out of every way out of Terminal 8, "right on Alpha": the flight turns right onto Alpha where it comes out and stays on it. It does not go round by Bravo.
import sys
from paths import *
SAY = ' runway three one left, taxi right on alpha, kilo echo'
from playwright.sync_api import sync_playwright
JS = r'''(said)=>{const s=__sim,S=s.S,G=s.G,out=[];__seed(5);S.paused=true;s.VOICE.on=false;s.OPT.crew=false;s.OPT.slips=false;s.SLIP.next=1e12;s.OPT.ops=s.OPT.tows=false;S.cfg.arrPerHr=S.cfg.depPerHr=0;s.setRunways(['31R'],['31L']);
 const want=['T8:38','T8:12X','T8:40','T8:14','T8:1'],got={};for(let i=0;i<900&&Object.keys(got).length<want.length;i++){S.targets=[];s.spawnDeparture();const x=S.targets.find(q=>q.role==='dep');if(x&&x.gate&&want.includes(x.gate.id)&&!got[x.gate.id])got[x.gate.id]=x}
 const twy=['A','B'].map(n=>G.edges.filter(e=>e.kind==='twy'&&e.name===n).map(e=>e.pts)), away=(p,k)=>{let b=1e9;for(const L of twy[k])for(let i=1;i<L.length;i++){const a=L[i-1],c=L[i],d=[c[0]-a[0],c[1]-a[1]],l=d[0]*d[0]+d[1]*d[1]||1,u=Math.max(0,Math.min(1,((p[0]-a[0])*d[0]+(p[1]-a[1])*d[1])/l));b=Math.min(b,Math.hypot(a[0]+d[0]*u-p[0],a[1]+d[1]*u-p[1]))}return b};
 for(const k of want){const t=got[k];if(!t){out.push([k,'no flight']);continue}S.targets=[t];for(let i=0;i<14000&&t.phase!=='ready';i++){s.step(0.1);if(i===20)s.atc(t.cs+' PB')}s.step(1);const h0=t.hdg;
  s.hear(t.cs.slice(0,3)+' '+t.cs.slice(3).split('').join(' ')+said);let onB=0,far=0,last=t.pos.slice(),turn=0,h=t.hdg,at=null;for(let i=0;i<2600&&far<3500;i++){s.step(0.1);far+=Math.hypot(t.pos[0]-last[0],t.pos[1]-last[1]);last=t.pos.slice();turn+=((t.hdg-h+540)%360)-180;h=t.hdg;if(away(t.pos,1)<40&&away(t.pos,0)>90)onB++;if(at===null&&away(t.pos,0)<15&&far>150)at=Math.round(far)}
  out.push([k,t.phase,Math.round(far),'on B '+(onB/10).toFixed(0)+' s','turned '+Math.round(turn),'on A after '+at,t.phase==='taxi'&&onB<20&&turn>20&&far>2000])}
 return out}'''
with sync_playwright() as p:
    b = p.chromium.launch(); g = b.new_page(); er = []; g.on('pageerror', lambda e: er.append(str(e)[:300])); steady(g, *([sys.argv[1]] if len(sys.argv) > 1 else [])); o = g.evaluate(JS, SAY); b.close()
for r in o: print(*r)
print(er); sys.exit(1 if er or len(o) != 5 or not all(r[-1] is True for r in o) else 0)
