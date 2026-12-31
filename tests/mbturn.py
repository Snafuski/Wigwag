# Mike Bravo and Bravo: every turn there is one an aircraft makes, both ways, without going round by another taxiway to do it.
from playwright.sync_api import sync_playwright
from paths import *
import os, pathlib
from both import both_page
PG = both_page()
JS = r'''()=>{const s=__sim,S=s.S,G=s.G,bad=[];let n=0;S.paused=true;s.VOICE.on=false;s.OPT.crew=s.OPT.slips=s.OPT.ops=s.OPT.tows=false;s.SLIP.next=1e12;S.cfg.arrPerHr=S.cfg.depPerHr=0;s.setRunways(['31L'],['31R']);
 const say=(t,w)=>{S.radio.length=0;s.hear(t.cs.slice(0,3)+' '+t.cs.slice(3).split('').join(' ')+' '+w);return S.radio.filter(r=>r.from===t.cs).map(r=>r.text).join(' / ')};
 const way=t=>(t.pathNames||[]).filter((x,i,a)=>x&&x!==a[i-1]).join(' ');
 const put=(role,term,pos,hdg)=>{__seed(3);let t;for(let i=0;i<500;i++){S.targets=[];role==='arr'?s.spawnArrival():s.spawnDeparture();t=S.targets[0];if(t&&(!term||t.term===term))break;t=null}
  if(!t)return null;
  t.tagged=true;t.pos=pos.slice();t.hdg=hdg;t.alt=0;t.gs=0;t.onGnd=true;t.onTwr=false;t.pushed=true;t.rampPushAt=null;t.node=undefined;t.path=null;t.stopReason='';t.landClr=false;t.phase=role==='arr'?'clear':'ready';if(role==='arr'){t.exitName='MB';t.rwy='31L'}return t};
 const near=[-4553,-88];
 // off the runway: [terminal, words, the way it must begin, readback]
 for(const [term,w,re] of [['T4','taxi to the ramp right on bravo',/^MB B K/],['T5','taxi to the ramp right on bravo',/^MB B K/],['T8','taxi to the ramp left on bravo',/^MB B /],['T1','taxi to the ramp left on bravo',/^MB B /],['T8','taxi to the ramp via mike bravo, bravo, mike, alpha',/^MB B M A/],['T8','taxi to the ramp via mike bravo, alpha',/^MB A/]]){
  n++;const t=put('arr',term,near,4),r=say(t,w);if(!re.test(way(t))||/unable/i.test(r))bad.push(['off the runway',term,w,way(t),r]);}
 // the turn is the controller's to give: right on Bravo is taken whichever side the gate is, and it gets there
 for(const term of ['T1','T4','T5','T6','T7','T8'])for(const [d,re] of [['right',/^MB B (K|M)/],['left',/^MB B/]]){n++;const t=put('arr',term,near,4);if(!t){n--;continue}const r=say(t,'taxi to the ramp '+d+' on bravo');
  if(!re.test(way(t))||/unable/i.test(r)||!new RegExp('^'+d+' BRAVO','i').test(r)){bad.push([d+' on Bravo',term,way(t),r]);continue}
  for(let i=0;i<450;i++)s.step(.1);const side=t.pos[0]>-4500?'right':'left';if(side!==d)bad.push([d+' on Bravo',term,'went the other way',t.pos.map(Math.round).join()]);
  const g=t.path&&t.path[t.path.length-1];if(!g||!t.gateDest||Math.hypot(g[0]-G.nodes[t.gateDest.node][0],g[1]-G.nodes[t.gateDest.node][1])>400)bad.push([d+' on Bravo',term,'does not end at its gate'])}
 // along Bravo and onto Mike Bravo: it drives it, and the way it goes is the way it was told
 for(const [nm,pos,hdg,w,re,end] of [['from the southeast to Alpha',[-4205,-181],301,'taxi to the ramp via bravo, mike bravo, alpha',/^B MB A/],['from the northwest to Alpha',[-4735,300],152,'taxi to the ramp via bravo, mike bravo, alpha',/^B MB A/],
   ['from the southeast to 31L',[-4205,-181],301,'runway three one left taxi via bravo, mike bravo',/^B MB$/,1],['from the northwest to 31L',[-4735,300],152,'runway three one left taxi via bravo, mike bravo',/^B MB$/,1]]){
  for(const [ty,cat] of [['A320','F'],['B77W','B']]){n++;const t=put(end?'dep':'arr',end?null:'T8',pos,hdg);t.type=ty;t.cat=cat;t.heavy=cat!=='F';const r=say(t,w);if(!re.test(way(t))){bad.push([nm,ty,way(t),r]);continue}
   let far=0;for(let i=0;i<(end?900:700);i++){s.step(.1);far=Math.max(far,t.pos[1]-Math.max(pos[1],end?120:3000))}
   if(end&&!(Math.hypot(t.pos[0]+4545,t.pos[1]+20)<90&&t.gs<1))bad.push([nm,ty,'not at the hold line',t.pos.map(Math.round).join(),t.stopReason]);if(end&&far>60)bad.push([nm,ty,'went on past Mike Bravo',Math.round(far)]);}}
 return {n,bad}}'''
with sync_playwright() as p:
    b = p.chromium.launch(); errs = []; tot = 0; bad = []
    for ap in ('KJFK', 'KJFK-MSFS'):
        g = b.new_page(); g.on('pageerror', lambda e: errs.append(str(e)))
        if ap != 'KJFK': g.add_init_script("localStorage.setItem('wigwag.msfsVersion','1')")
        steady(g, pathlib.Path(PG).as_uri()); r = g.evaluate(JS); tot += r['n']; bad += [[ap] + x for x in r['bad']]; g.close()
    b.close()
os.remove(PG)
for x in bad: print('BAD', x)
print('page errors', errs[:3]); print(f'mbturn: {tot - len(bad)} of {tot} right')
raise SystemExit(1 if bad or errs else 0)
