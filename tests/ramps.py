# Ramp control holds a push for an arrival that is about to come in beside it: on short final, rolling out, turning off or taxiing, not for one still far out.
from paths import *
from playwright.sync_api import sync_playwright
import sys
JS = r'''()=>{const s=__sim,S=s.S,out=[];S.paused=true;s.VOICE.on=false;s.OPT.crew=false;S.cfg.arrAuto=S.cfg.depAuto=false;const D=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
 for(const [l,d] of [['31R','31L'],['22L','22R'],['4R','4L'],['13L','13R']]){s.setRunways([l],[d]);__seed(1);let n=0;
  for(let k=0;k<120&&n<7;k++){S.targets=[];s.spawnDeparture();s.spawnArrival();const t=S.targets.find(x=>x.role==='dep'),o=S.targets.find(x=>x.role==='arr');if(!t||!o||!t.gate||t.gate.pushOntoTwy||t.gate.cargo)continue;
   const at=g=>s.G.nodes[g.node],g=s.AP.gates.find(g=>g.term===t.gate.term&&g!==t.gate&&D(at(g),at(t.gate))<300&&!(t.gate.blocks||[]).includes(g.id));if(!g||!s.pushClear(Object.assign({},t),''))continue;
   const e=s.RWYEND[l],r={cs:t.gate.id+' '+l};o.term=g.term;o.gateDest=g;const far=nm=>{o._view=null;o.apr=null;o.gs=140;o.pos=[e.thr[0]-e.dir[0]*nm*6076,e.thr[1]-e.dir[1]*nm*6076];o.hdg=e.hdg;const q=Object.assign({},t,{_pw0:0});return s.pushClear(q,'')};
   r.far=far(12);r.near=far(0.5);const c=o._view;r.ft=c&&c.path&&c.rampFrom>=0?Math.round(s.pathRemainingTo(c,c.rampFrom)+c.lead):-1;const w=Object.assign({},t,{_pw0:S.t-1000});r.late=s.pushClear(w,'');out.push(r);n++}}
 return out}'''
with sync_playwright() as p:
    b = p.chromium.launch(); g = b.new_page(); er = []; g.on('pageerror', lambda e: er.append(str(e)[:300])); steady(g); o = g.evaluate(JS); b.close()
bad = [r for r in o if not r['far'] or r['ft'] < 0 or r['near'] != (r['ft'] >= 10000) or not r['late']]
print(len(o), 'pushes,', sum(not r['near'] for r in o), 'held for one on short final less than 10,000 ft from the ramp; none for one 12 miles out, nor after a quarter of an hour'); print('wrong:', bad, er)
sys.exit(1 if bad or er or sum(not r['near'] for r in o) < 5 else 0)
