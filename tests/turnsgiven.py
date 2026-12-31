# Left or right on Alpha or Bravo is the controller's to give: wherever a taxiway meets one of them the pilot takes the turn, whichever side the gate is.
# Every such turn is tried for every passenger gate, four pages at a time: a gate whose lead-in line is sharp, or close behind the aircraft, once had the turn refused.
from paths import *
from playwright.sync_api import sync_playwright
from concurrent.futures import ThreadPoolExecutor
import sys
ST=1 if 'full' in sys.argv else 4      # a quarter of them, a different quarter of the gates at each place; all with "full"
def part(k):
  with sync_playwright() as p:
    b=p.chromium.launch(); g=b.new_page(); er=[]; g.on('pageerror',lambda e:er.append(str(e))); steady(g)
    r=g.evaluate(r'''([K,ST])=>{const s=__sim,S=s.S,G=s.G,o={},ex=[];S.paused=true;s.VOICE.on=false;s.OPT.crew=s.OPT.slips=s.OPT.ops=s.OPT.tows=false;s.SLIP.next=1e12;S.cfg.arrPerHr=S.cfg.depPerHr=0;
 const D=(a,b)=>((b-a+540)%360+360)%360-180;let n=0;
 // places: on a taxiway 150-300 ft short of a junction with A or B, facing it
 const P=[];G.nodes.forEach((q,i)=>{for(const nm of ['A','B']){const on=G.adj[i].map(k=>G.edges[k]).filter(e=>e.name===nm&&e.kind==='twy');if(!on.length)continue;for(const k of G.adj[i]){const e=G.edges[k];if(e.kind!=='twy'||e.rwy||!e.name||e.name===nm||['A','B'].includes(e.name)||e.len<160||e.closed)continue;const d=s.edgeDirs(e,i),h=(d[0]+180)%360,pt=(e.a===i?e.pts:e.pts.slice().reverse());let L=0,j=1;for(;j<pt.length;j++){L+=Math.hypot(pt[j][0]-pt[j-1][0],pt[j][1]-pt[j-1][1]);if(L>150)break}
  if(j>=pt.length)j=pt.length-1;const a=pt[j-1],c=pt[j],dd=Math.hypot(c[0]-a[0],c[1]-a[1]),bk=L-150,u=[(a[0]-c[0])/dd,(a[1]-c[1])/dd],pos=[c[0]+u[0]*Math.max(0,bk),c[1]+u[1]*Math.max(0,bk)],hd=(Math.atan2(u[0],u[1])*180/Math.PI+360)%360;
  for(const dir of ['left','right']){const can=on.some(x=>{const z=D(h,s.edgeDirs(x,i)[0]);return Math.abs(z)>30&&Math.abs(z)<100&&(z>0)===(dir==='right')});if(can)P.push([e.name,nm,pos,hd,dir])}}}});
 const GS=(s.AP.gates||[]).filter(g=>/^T\d/.test(g.id));__seed(3);S.targets=[];let base=null;while(!base){S.targets=[];s.spawnArrival();base=S.targets[0]}const keep={...base};let c0=0;
 for(const [en,nm,pos,hd,dir] of P)for(const gate of GS){const ci=c0++;if(Math.floor(ci/ST)%4!==K||ci%ST!==(P.findIndex(q=>q[2]===pos&&q[4]===dir)%ST))continue;n++;const term=gate.term,t=base;for(const k in t)if(!(k in keep))delete t[k];Object.assign(t,keep,{term,gateDest:gate,gate,type:'A320',cat:'F',heavy:false,clearedRwy:new Set(),crossCleared:new Set()});S.targets=[t];S.radio.length=0;t.tagged=true;t.pos=pos.slice();t.hdg=hd;t.alt=0;t.gs=0;t.onGnd=true;t.onTwr=false;t.phase='clear';t.path=null;t.landClr=false;t.exitName=en;t.exMid=true;t.rwy='31L';
  s.hear(t.cs.slice(0,3)+' '+t.cs.slice(3).split('').join(' ')+' taxi to the ramp '+dir+' on '+(nm==='A'?'alpha':'bravo'));const R=S.radio.filter(r=>r.from===t.cs).map(r=>r.text).join(' / '),w=(t.pathNames||[]).filter((x,i,a)=>x&&x!==a[i-1]).join(' ');
  const c=/unable/i.test(R)?'refused':!s.turnTaken(t,{pts:t.path,names:t.pathNames},nm,dir[0].toUpperCase())?'other way':'ok';o[c]=(o[c]||0)+1;if(c!=='ok')ex.push([en,nm,dir,term,gate.id,pos.map(Math.round).join(),Math.round(hd),c,w,R].join(' '))}
 return {places:P.length,n,o,ex}}''',[k,ST]); b.close(); return r,er
with ThreadPoolExecutor(4) as x: OUT=list(x.map(part,range(4)))
N=sum(r['n'] for r,_ in OUT); er=[y for _,e in OUT for y in e]; ex=[y for r,_ in OUT for y in r['ex']]
bad=ex
for x in bad[:40]: print('BAD',x[:300])
print('page errors',er[:3]); print(f"turns given: {N-len(bad)} of {N} right")
raise SystemExit(1 if bad or er or N<4000 else 0)
