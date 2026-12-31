# 13L: the charted RNAV approach, round the curve, unless the weather is bad; then the charted ILS: KMCHI, BUZON, TELEX and in, at the
# charted heights, and its missed approach (600 ft, left to 4,000 toward Deer Park) and round again. What is flown and what the crew says agree.
import sys
from paths import *
from playwright.sync_api import sync_playwright
JS = r'''()=>{const s=__sim,S=s.S,out=[];__seed(3);S.paused=true;s.VOICE.on=false;s.OPT.crew=false;s.OPT.slips=false;s.SLIP.next=1e12;s.OPT.ops=s.OPT.tows=false;S.cfg.arrPerHr=S.cfg.depPerHr=0;
 const keep=S.wx;const W={clear:'KJFK 311751Z 13012KT 10SM FEW250 06/M06 A3019',marginal:'KJFK 311751Z 13012KT 4SM BR BKN018 06/04 A2990',low:'KJFK 311751Z 13012KT 6SM OVC007 06/05 A2980',fog:'KJFK 311751Z 13006KT 1SM BR OVC012 06/06 A2980'};
 for(const k in W){s.setRunways(['13L'],['13R']);S.wx={own:false,atis:'A',raw:W[k]};S.targets=[];S.radio.length=0;const L=[];
  if(s.wxSeeing().vmc!==(k==='clear'||k==='marginal'))out.push([k+' WEATHER NOT SET '+S.wx.raw,0,0,0,[],false,0,0]);
  for(let i=0;i<9000;i++){if(i%60===0)s.spawnArrival();s.step(0.5);for(const t of S.targets){if(t.role==='arr'&&t.phase==='final'){if(t.rwy==='13L'&&!t._m){t._m={cs:t.cs,off:0,curved:!!t.apr,on:t.fin?t.fin.on/6076:99};L.push(t._m)}t.landClr=true;if(t._m){const e=s.RWYEND['13L'],x=Math.abs((t.pos[0]-e.thr[0])*e.dir[1]-(t.pos[1]-e.thr[1])*e.dir[0])/6076;if(t._m)t._m.off=Math.max(t._m.off,x)}}else{if(t._m)t._m.done=t.phase;t.phase='gone'}}S.targets=S.targets.filter(t=>t.phase!=='gone')}
  const say={};for(const m of L){const r=S.radio.find(r=>r.from===m.cs&&/13L|one three left/i.test(r.text));if(r){m.say=/RNAV Zulu/.test(r.text)?'RNAV Zulu':/ILS/.test(r.text)?'ILS':r.text}}
  out.push([k,L.length,L.filter(m=>m.curved).length,+Math.max(...L.map(m=>m.off)).toFixed(2),[...new Set(L.map(m=>m.say).filter(Boolean))],L.filter(m=>m.done).every(m=>m.done==='rollout'),+Math.min(...L.map(m=>m.on)).toFixed(1),+Math.max(...L.map(m=>m.on)).toFixed(1)])}
 // the weather goes down with one part way round the curve and it comes back up with one on the ILS: each finishes the approach it is on, the next is on the other
 const one=()=>{let t=null;for(let i=0;i<60&&!t;i++){s.spawnArrival();t=S.targets.find(x=>x.role==='arr'&&x.rwy==='13L'&&!x._k);if(!t)S.targets=S.targets.filter(x=>x._k)}if(t)t._k=1;return t},run=(t,d)=>{for(let i=0;i<4000&&t.phase==='final'&&s.toGo(t)>d*6076;i++){t.landClr=true;s.step(0.5)}},turn=[];
 s.setRunways(['13L'],['13R']);for(const [a,b] of [['clear','fog'],['fog','clear']]){S.targets=[];S.wx={own:false,atis:'A',raw:W[a]};const t=one(),was=!!t.apr;run(t,9);S.wx={own:false,atis:'A',raw:W[b]};S.targets=[t];const p=t.pos.slice();s.step(0.5);const jump=Math.hypot(t.pos[0]-p[0],t.pos[1]-p[1]),still=!!t.apr===was;run(t,5.5);S.targets=[t];const u=(()=>{for(let i=0;i<80;i++){const u=one();if(u)return u;s.step(0.5)}})();const next=u?!!u.apr:null;S.targets=[t];run(t,0);turn.push([a+' to '+b,was,still,Math.round(jump),next,t.phase])}
 // the ILS against the chart: miles from each fix at the nearest, height there, the side it comes from, turns; then round again
 const fx={KMCHI:[40.626443,-74.045288],BUZON:[40.714932,-73.98457],TELEX:[40.711956,-73.909773],CAXUN:[40.694886,-73.872132]},NM=6076.12,e=s.RWYEND['13L'],ils=[];S.wx={own:false,atis:'A',raw:W.fog};S.targets=[];const t=one();S.targets=[t];const near={};let left=0,turnMax=0,h=t.hdg,dh=0,q=t.pos.slice(),jump=0,ga=null,top=0,east=0,legs=[],rejoin=null,lh=0,drop=0,al0=t.alt;
 const look=()=>{const dd=Math.abs(((t.hdg-h+540)%360)-180)/0.5;turnMax=Math.max(turnMax,dd);h=t.hdg;jump=Math.max(jump,Math.hypot(t.pos[0]-q[0],t.pos[1]-q[1]));q=t.pos.slice();if(t.phase!=='rollout')drop=Math.max(drop,Math.abs(t.alt-al0));al0=t.alt};
 S.radio.length=0;for(let i=0;i<4000&&t.phase==='final'&&s.toGo(t)>NM;i++){t.landClr=true;s.step(0.5);look();for(const k in fx){const p=s.geoFt(fx[k][1],fx[k][0]),d=Math.hypot(t.pos[0]-p[0],t.pos[1]-p[1])/NM;if(!near[k]||d<near[k][0])near[k]=[+d.toFixed(2),Math.round(t.alt),Math.round(t.gs)]}const x=(t.pos[0]-e.thr[0])*e.dir[1]-(t.pos[1]-e.thr[1])*e.dir[0];left=Math.min(left,x)}
 s.atc(t.cs+' GA');let turnAt=null;for(let i=0;i<6000&&t.phase==='goaround';i++){s.step(0.5);look();top=Math.max(top,t.alt);if(t.ga&&legs[legs.length-1]!==t.ga.leg)legs.push(t.ga.leg);if(turnAt===null&&t.ga&&t.ga.leg==='hdg'){turnAt=Math.round(t.alt);lh=Math.round(t.ga.hdg)}}
 rejoin=[t.phase,+(s.toGo(t)/NM).toFixed(1),Math.round(t.alt),t.fin?Math.round(Math.abs(((t.hdg-Math.atan2(t.fin.P[2][0]-t.fin.P[0][0],t.fin.P[2][1]-t.fin.P[0][1])*57.3+540)%360)-180)):999];for(let i=0;i<4000&&t.phase==='final';i++){t.landClr=true;s.step(0.5);look()}
 const ilsR={near,left:Math.round(left),turnMax:+turnMax.toFixed(1),jump:Math.round(jump),drop:Math.round(drop),turnAt,lh,top:Math.round(top),legs,rejoin,end:t.phase,errs:S.errs||[]};
 S.wx=keep;return {out,turn,ilsR}}'''
with sync_playwright() as p:
    b = p.chromium.launch(); g = b.new_page(); er = []; g.on('pageerror', lambda e: er.append(str(e)[:300])); steady(g); o = g.evaluate(JS); b.close()
bad = []
c = o['ilsR']; print(c); n = c['near']
for w, ok in {'over the fixes (inside the turns)': n['KMCHI'][0] < 1 and n['BUZON'][0] < .4 and n['TELEX'][0] < .4 and n['CAXUN'][0] < .1, 'charted heights': abs(n['BUZON'][1] - 2900) < 120 and abs(n['TELEX'][1] - 2100) < 120 and abs(n['CAXUN'][1] - 1500) < 60,
              'from the south, never through the final': c['left'] > -80, 'smooth': c['turnMax'] < 4.5 and c['jump'] < 250 and c['drop'] < 40, 'missed approach': 600 <= c['turnAt'] <= 1000 and 60 < c['lh'] < 80 and 3950 < c['top'] <= 4001,
              'back by the same route and lands': c['legs'] == ['out', 'hdg', 'toap'] and c['rejoin'][0] == 'final' and 15 < c['rejoin'][1] < 17 and c['rejoin'][3] < 60 and c['end'] == 'rollout' and not c['errs']}.items(): print('ok  ' if ok else 'BAD ', 'ILS', w); ok or bad.append(w)
for k, was, still, jump, nxt, end in o['turn']:
    ok = was == (k == 'clear to fog') and still and jump < 250 and nxt == (not was) and end == 'rollout'; print('ok  ' if ok else 'BAD ', 'weather', k, was, still, jump, nxt, end); ok or bad.append(k)
for k, n, curved, off, say, landed, near, most in o['out']:
    rnav = k in ('clear', 'marginal'); ok = n > 5 and landed and (curved == n and off > 2 and say == ['RNAV Zulu'] if rnav else curved == 0 and 5 < off < 11 and 5.5 < near <= most < 6.7 and say == ['ILS'])
    print('ok  ' if ok else 'BAD ', k, n, 'arrivals,', curved, 'on the curve, furthest off the straight final', off, 'mi, joins from', near, 'to', most, 'says', say); ok or bad.append(k)
print(er); sys.exit(1 if bad or er else 0)
