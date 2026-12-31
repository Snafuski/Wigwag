# An arrival is let into the ramp when it can be on its stand before the other one gets in its way, and not when it cannot: a Terminal 4 arrival for gate 53 (or 34)
# at the ramp's edge while an aircraft pushes from each other stand in turn. Everybody gets where they are going and nobody touches.
from paths import *
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import sync_playwright
import sys
JS = r'''([dest,part,parts])=>{const s=__sim,S=s.S,G=s.G,out=[];S.paused=true;s.VOICE.on=false;s.OPT.crew=false;s.OPT.ops=false;s.OPT.tows=false;S.cfg.arrAuto=S.cfg.depAuto=false;S.cfg.arrPerHr=S.cfg.depPerHr=0;s.setRunways(['22L'],['22R']);
 const H=(a,b)=>(Math.atan2(b[0]-a[0],b[1]-a[1])*180/Math.PI+360)%360,g=s.AP.gates.find(x=>x.id==='T4:'+dest);
 const A=G.edges.filter(e=>e.kind==='twy'&&e.name==='A'&&e.cw!==undefined&&!e.closed&&e.len>120).map(e=>e.cw?e.pts:e.pts.slice().reverse());
 const others=s.AP.gates.filter(x=>x.term==='T4'&&x!==g&&!x.remote&&!(g.blocks||[]).includes(x.id)&&!(x.blocks||[]).includes(g.id)).filter((x,i)=>i%2===0).filter((x,i)=>i%parts===part);
 for(const og of others){__seed(5);S.targets=[];S.radio.length=0;s.spawnDeparture();const o=S.targets.find(x=>x.role==='dep');s.spawnArrival();const t=S.targets.find(x=>x.role==='arr');S.targets=[o,t];
  Object.assign(o,{gate:og,term:'T4',pos:G.nodes[og.node].slice(),hdg:og.hdg||0,heavy:false,type:'A321',cat:'D',phase:'atgate',rwy:'22R',rampKt:7});const P=s.pushPlan(o,'');if(!P)continue;
  Object.assign(o,{phase:'push',push:{pts:P.pts,i:0,hdg:P.hdg,node:P.node,done:false,kt:2.4,fwdFrom:P.fwdFrom,nose:P.nose,long:P.long}});
  Object.assign(t,{term:'T4',gateDest:g,heavy:false,type:'A321',cat:'D',alt:0,gs:0,rampKt:7,onTwr:true,onGnd:true,rampIs:null});let best=null;
  for(const p of A){Object.assign(t,{phase:'taxi',pos:p[0].slice(),hdg:H(p[0],p[1]),path:p.map(q=>q.slice()),pi:0,pathNames:p.map(()=>'A'),pathKinds:p.map(()=>'twy')});const r=s.buildTaxi(t,{kind:'gate',gate:g,via:[],holds:[],cross:[]});if(r.err)continue;const q=Object.assign(Object.create(Object.getPrototypeOf(t)),t);s.setPath(q,r);if(!(q.rampFrom>0))continue;const d=s.pathRemainingTo(q,q.rampFrom);if(d>500&&(!best||d<best.d))best={d,p,r}}
  if(!best)continue;const p=best.p;Object.assign(t,{pos:p[0].slice(),hdg:H(p[0],p[1])});t.parking=g;t.taxiSpec={kind:'gate',gate:g};s.setPath(t,best.r);
  let held=0,gap=1e9,min=0,entry=t.entry,parked=0,outAt=0;for(let i=0;i<9000&&!(parked&&outAt);i++){s.step(.2);S.targets=S.targets.filter(x=>x===o||x===t);if(t._cause==='ramp'&&t.gs<.3)held+=.2;if(t.phase==='parked'&&!parked)parked=Math.round(S.t);
   if(['taxi','push'].includes(t.phase)&&Math.hypot(t.pos[0]-o.pos[0],t.pos[1]-o.pos[1])<400&&(t.gs>.3||o.gs>.3)&&i%3===0)gap=Math.min(gap,s.hullGap(s.hullAt(t,t.pos,t.hdg),s.hullAt(o,o.pos,o.hdg)));
   if(o.phase==='ready'&&!o._tx&&S.t-(o._r||(o._r=S.t))>3){o._tx=1;s.atc(o.cs+' T 22R')}if(o.phase==='taxi'&&!o.rampIs&&(o._out||0)>400||['holding','gone'].includes(o.phase))outAt=outAt||1}
  out.push({from:og.id,held:Math.round(held),parked:!!parked,out:!!outAt,gap:gap>1e8?null:Math.round(gap),entry,end:[t.phase,o.phase]})}
 return out}'''
def run(a):
    with sync_playwright() as p:
        b = p.chromium.launch(); g = b.new_page(); er = []; g.on('pageerror', lambda e: er.append(str(e)[:300])); steady(g); o = g.evaluate(JS, a); b.close()
        for r in o: r['to'] = a[0]
        return o, er
jobs = [['53', 0, 2], ['53', 1, 2], ['34', 0, 2], ['34', 1, 2]]
with ThreadPoolExecutor(4) as x: R = list(x.map(run, jobs))
o = [r for a, _ in R for r in a]; er = [e for _, x in R for e in x]
bad = [r for r in o if not r['parked'] or not r['out'] or (r['gap'] is not None and r['gap'] < 3)]
h = [r['held'] for r in o]; print(len(o), 'arrivals;', sum(x < 5 for x in h), 'straight in; held in all', sum(h), 's; longest', max(h)); print('held:', [(r['from'], r['to'], r['held'], r["entry"]) for r in o if r['held'] >= 5]); print('wrong:', bad, er)
sys.exit(1 if bad or er or len(o) < 30 or sum(x < 5 for x in h) < 0.6 * len(o) else 0)
