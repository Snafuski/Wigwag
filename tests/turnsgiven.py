# Left or right on Alpha or Bravo is the controller's to give: wherever a taxiway meets one of them the pilot takes the turn, whichever side the gate is.
# KNOWN GAP: with other traffic (seeds 3, 5, 6, 8, 10, 14) one to three of the 288 are still refused or taken the other way, such as A11 right on B to T4.
from paths import *
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(); g=b.new_page(); er=[]; g.on('pageerror',lambda e:er.append(str(e))); steady(g)
    r=g.evaluate(r'''()=>{const s=__sim,S=s.S,G=s.G,o={},ex=[];S.paused=true;s.VOICE.on=false;s.OPT.crew=s.OPT.slips=s.OPT.ops=s.OPT.tows=false;s.SLIP.next=1e12;S.cfg.arrPerHr=S.cfg.depPerHr=0;
 const D=(a,b)=>((b-a+540)%360+360)%360-180;let n=0;
 // places: on a taxiway 150-300 ft short of a junction with A or B, facing it
 const P=[];G.nodes.forEach((q,i)=>{for(const nm of ['A','B']){const on=G.adj[i].map(k=>G.edges[k]).filter(e=>e.name===nm&&e.kind==='twy');if(!on.length)continue;for(const k of G.adj[i]){const e=G.edges[k];if(e.kind!=='twy'||e.rwy||!e.name||e.name===nm||['A','B'].includes(e.name)||e.len<160||e.closed)continue;const d=s.edgeDirs(e,i),h=(d[0]+180)%360,pt=(e.a===i?e.pts:e.pts.slice().reverse());let L=0,j=1;for(;j<pt.length;j++){L+=Math.hypot(pt[j][0]-pt[j-1][0],pt[j][1]-pt[j-1][1]);if(L>150)break}
  if(j>=pt.length)j=pt.length-1;const a=pt[j-1],c=pt[j],dd=Math.hypot(c[0]-a[0],c[1]-a[1]),bk=L-150,u=[(a[0]-c[0])/dd,(a[1]-c[1])/dd],pos=[c[0]+u[0]*Math.max(0,bk),c[1]+u[1]*Math.max(0,bk)],hd=(Math.atan2(u[0],u[1])*180/Math.PI+360)%360;
  for(const dir of ['left','right']){const can=on.some(x=>{const z=D(h,s.edgeDirs(x,i)[0]);return Math.abs(z)>30&&Math.abs(z)<100&&(z>0)===(dir==='right')});if(can)P.push([e.name,nm,pos,hd,dir])}}}});
 for(const [en,nm,pos,hd,dir] of P)for(const term of ['T8','T4','T1']){n++;__seed(9);let t;for(let i=0;i<300;i++){S.targets=[];s.spawnArrival();t=S.targets[0];if(t&&t.term===term)break;t=null}if(!t)continue;S.radio.length=0;t.tagged=true;t.pos=pos.slice();t.hdg=hd;t.alt=0;t.gs=0;t.onGnd=true;t.onTwr=false;t.phase='clear';t.path=null;t.landClr=false;t.exitName=en;t.exMid=true;t.rwy='31L';
  s.hear(t.cs.slice(0,3)+' '+t.cs.slice(3).split('').join(' ')+' taxi to the ramp '+dir+' on '+(nm==='A'?'alpha':'bravo'));const R=S.radio.filter(r=>r.from===t.cs).map(r=>r.text).join(' / '),w=(t.pathNames||[]).filter((x,i,a)=>x&&x!==a[i-1]).join(' ');
  const c=/unable/i.test(R)?'refused':!s.turnTaken(t,{pts:t.path,names:t.pathNames},nm,dir[0].toUpperCase())?'other way':'ok';o[c]=(o[c]||0)+1;if(c!=='ok')ex.push([en,nm,dir,term,pos.map(Math.round).join(),Math.round(hd),c,w,R].join(' '))}
 return {places:P.length,n,o,ex}}''')
    # the two there are reasons for: out of the mouth of its own ramp (S), and nearly back on itself (P onto Bravo northwest)
    bad=[x for x in r['ex'] if not x.startswith(('S B left T8','S B right T8','P B left T4'))]
    for x in bad: print('BAD',x[:300])
    print('page errors',er[:3]); print(f"turns given: {r['n']-len(bad)} of {r['n']} right")
    b.close()
raise SystemExit(1 if bad or er or r['n']<200 else 0)
