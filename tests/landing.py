# An arrival about two miles out with no landing clearance asks for it, once; one that has it says nothing; a clearance given on that call is in time.
from paths import *
from playwright.sync_api import sync_playwright
import sys
JS = r'''()=>{const s=__sim,S=s.S,out=[];S.paused=true;s.VOICE.on=false;s.OPT.crew=false;S.cfg.arrAuto=S.cfg.depAuto=false;S.cfg.arrPerHr=S.cfg.depPerHr=0;
 for(const rw of ['31R','22L','4R','13L'])for(const mode of ['none','early','answer']){s.setRunways([rw],[{'31R':'31L','22L':'22R','4R':'4L','13L':'13R'}[rw]]);S.targets=[];S.radio.length=0;s.spawnArrival();const t=S.targets.find(x=>x.role==='arr'),e=s.RWYEND[t.rwy];      // the largest take the other runway
 
  let asked=[],ga=false,given=false;for(let i=0;i<9000&&['final'].includes(t.phase);i++){s.step(.1);const d=Math.hypot(t.pos[0]-e.thr[0],t.pos[1]-e.thr[1])/6076;
   if(mode==='early'&&t.onTwr&&d<4&&!given){given=true;s.atc(t.cs+' CL')}
   for(const r of S.radio)if(r.from===t.cs&&!r._s){r._s=1;if(/(one|two) mile final, runway \w+, .*cleared to land\?$/.test(r.text)){asked.push(+d.toFixed(2));if(mode==='answer')t._ansAt=S.t+8}if(/going around/i.test(r.text))ga=true}
   if(t._ansAt&&S.t>t._ansAt&&!given){given=true;s.atc(t.cs+' CL')}}
  out.push({rw,mode,asked,ga,end:t.phase})}
 return out}'''
with sync_playwright() as p:
    b = p.chromium.launch(); g = b.new_page(); er = []; g.on('pageerror', lambda e: er.append(str(e)[:300])); steady(g); o = g.evaluate(JS); b.close()
def ok(r):
    if r['mode'] == 'early': return not r['asked'] and not r['ga'] and r['end'] == 'rollout'
    n = len(r['asked']) == 1 and 1.6 < r['asked'][0] < 2.4
    return n and (r['ga'] if r['mode'] == 'none' else not r['ga'] and r['end'] == 'rollout')
bad = [r for r in o if not ok(r)]
print(len(o), 'approaches; asked at', [r['asked'] for r in o if r['asked']]); print('wrong:', bad, er); sys.exit(1 if bad or er else 0)
