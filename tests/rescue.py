# Fire trucks and ambulances: where they wait, one clearance for the group, following the aircraft, surrounding it, the gate, the way home; the medics; what is said to them; the operations vehicles' base.
from paths import *
from playwright.sync_api import sync_playwright
from concurrent.futures import ThreadPoolExecutor
import sys
SET = r'''window.setUp=(seed,arr,dep)=>{const s=__sim,S=s.S;__seed(seed);S.paused=true;s.VOICE.on=false;s.OPT.crew=false;s.SLIP.next=1e12;s.OPT.slips=false;s.OPT.tows=false;s.OPT.ops=false;s.OPT.emRate=0;S.cfg.arrPerHr=S.cfg.depPerHr=0;s.setRunways([arr],[dep]);S.targets=[];s.FIRE.G=[];S.radio.length=0;return s};
window.arrival=s=>{let t;for(let i=0;i<80&&!t;i++){s.spawnArrival();t=s.S.targets.find(x=>x.role==='arr')}return t};
window.said=(s,cs)=>s.S.radio.filter(r=>(r.from||'').startsWith(cs)).map(r=>r.text).join(' / ');'''
RUN = r'''([id,arr,dep,seed,mins,all])=>{const s=setUp(seed,arr,dep),S=s.S,t=arrival(s),K=s.EMK.find(k=>k.id===id),o={id,arr,cs:t.cs,phases:[],hit:[],uncl:0,early:0,round:null,behind:0,ranWith:0,home:0,n:0,rows:[]};let began=false,prev=new Map(),jump=0;const rw=s.RWYEND[arr].rwy;
 for(let i=0;i<mins*600;i++){s.step(0.1);if(!began&&s.emFits(K,t))began=!!s.emBegin(K,t);
  if(t.phase==='final'&&t.onTwr&&!t.landClr&&t.em&&t.em.n)s.atc(t.cs+' CL');
  for(const g of s.FIRE.G){if(g.solo)continue;o.n=Math.max(o.n,s.FIRE.G.reduce((a,x)=>a+x.trucks.length,0));
   if(g.at&&g.gs<1){g._w=(g._w||0)+0.1;const r=g.at.r,own=r===rw&&g.phase!=='home';if(g._w>6&&(!own||g.said.req||g.said.late)){s.atc(g.lead.cs+(own?' ON '+arr:' X '+r.ids[0]));g._w=0}}
   for(const u of g.trucks){const p=prev.get(u.tid);if(p)jump=Math.max(jump,Math.hypot(u.pos[0]-p[0],u.pos[1]-p[1]));prev.set(u.tid,u.pos.slice());
    if(s.inPoly(u.pos,rw.poly)){if(!u.crossCleared.has(rw.name)&&g.phase!=='home')o.uncl++;if(!t.touch)o.early++}
    if(i%5===0)for(const q of S.targets){if(q.role==='veh'||q.alt>40)continue;if(s.hullGap(s.hullAt(q,q.pos,q.hdg),[u.pos,u.pos,u.pos,u.pos])<8)o.hit.push([u.cs,q.cs,g.phase])}}
   if(g.phase==='go'&&t.phase==='rollout'&&t.gs>25&&g.trucks.every(u=>s.inPoly(u.pos,rw.poly)))o.ranWith++;
   if(g.phase==='go'&&t.phase==='taxi')o.behind=Math.max(o.behind,Math.round(Math.hypot(g.lead.pos[0]-t.pos[0],g.lead.pos[1]-t.pos[1])*(t.gs>5&&g.gs>5?1:0)));
   if(g.phase==='work'&&g.doneAt&&!g.clearing&&S.t>g.doneAt-5&&!o.round){const f=t.hdg*Math.PI/180;o.round=s.FIRE.G.flatMap(x=>x.trucks).filter(u=>u.spot).map(u=>{const d=[u.pos[0]-t.pos[0],u.pos[1]-t.pos[1]],y=d[0]*Math.sin(f)+d[1]*Math.cos(f),x=d[0]*Math.cos(f)-d[1]*Math.sin(f);return Math.abs(x)>Math.abs(y)?(x>0?'right':'left'):(y>0?'nose':'tail')});o.rowWork=s.rescueRows()[0];if(t.gs)o.moving=1}}
  if(t.phase==='clear'&&t.emChk!=='wait'&&!t._sent&&i%50===0){t._sent=1;s.atc(t.cs+' FC');s.atc(t.cs+' T RAMP')}
  if(t.phase==='taxi'&&(t.stopReason||'').startsWith('hs:')&&i%50===0)s.atc(t.cs+' X '+t.stopReason.slice(3).split(' - ')[0]);
  const st=t.phase+'|'+s.FIRE.G.map(g=>g.phase).join();if(o.phases[o.phases.length-1]!==st)o.phases.push(st);if(began&&!s.FIRE.G.length&&(t.phase==='parked'||t.phase==='gone'))break}
 o.jump=jump;o.end=t.phase;o.left=s.FIRE.G.length;o.trucks=S.targets.filter(x=>x.arff).length;o.said=said(s,'RESCUE');o.crew=said(s,t.cs);o.leads=[...new Set(S.radio.filter(r=>/^RESCUE/.test(r.from||'')).map(r=>r.from))];o.ids=s.IDS.msgs.map(m=>m.text);o.sq=JSON.stringify(S.targets.map(x=>x.sq||x.bcn||''));o.err=S.errs||[];return o}'''
MED = r'''([seed,side])=>{const o={side};let s,S,t;if(side==='arr'){s=setUp(seed,'31L','31R');S=s.S;t=arrival(s)}else{s=setUp(seed,'31R','31L');S=s.S;for(let i=0;i<300&&!t;i++){S.targets=[];s.spawnDeparture();t=S.targets.find(q=>q.role==='dep'&&!q.heavy)}}
 const K=s.EMK.find(k=>k.id==='med');let began=false,vis=0,lab=0,near=1e9;for(let i=0;i<(side==='arr'?26:40)*600;i++){s.step(0.1);
  if(side==='dep'&&i%50===0){if(['gate','atgate'].includes(t.phase))s.atc(t.cs+' PB');else if(!t.goBack&&!t.taxiSpec)s.atc(t.cs+' T 31L')}
  if(!began&&(side==='arr'||t.phase==='taxi')&&s.emFits(K,t))began=!!s.emBegin(K,t);if(side==='arr'&&t.phase==='final'&&t.onTwr&&!t.landClr&&t.em&&t.em.n)s.atc(t.cs+' CL');if(t.phase==='clear'&&!t._sent&&i%50===0){t._sent=1;s.atc(t.cs+' FC');s.atc(t.cs+' T RAMP')}
  if(t.goBack&&t.role==='dep'&&i%50===0)s.atc(t.cs+' T RAMP');if(t.phase==='taxi'&&(t.stopReason||'').startsWith('hs:')&&i%50===0)s.atc(t.cs+' X '+t.stopReason.slice(3).split(' - ')[0]);
  const m=S.targets.find(x=>x.medic),g=s.FIRE.G.find(x=>x.solo);if(m){if(!m.hid)vis++;if(m._ask||(g.wantTwy&&i%80===0))s.atc(m.cs+' CROSS');if(t.phase==='parked')near=Math.min(near,Math.hypot(m.pos[0]-t.pos[0],m.pos[1]-t.pos[1]))}
  if(began&&t.phase==='parked'&&!s.FIRE.G.length)break}
 o.began=began;o.end=t.phase;o.vis=vis;o.near=Math.round(near);o.crew=said(s,t.cs);o.med=said(s,'MEDIC');o.ids=s.IDS.msgs.map(m=>m.text);o.arff=S.radio.some(r=>/^RESCUE/.test(r.from||''));o.left=s.FIRE.G.length;o.err=S.errs||[];return o}'''
MORE = r'''()=>{const o={};let s=setUp(8,'31R','31L'),S=s.S,t=arrival(s);const go=n=>{for(let i=0;i<n*10;i++)s.step(0.1)};const ask=x=>{S.radio.length=0;s.hear(x);return S.radio.filter(r=>r.from).map(r=>r.from+': '+r.text).join(' / ')};go(1);
 // by hand from the IDS page, then the rest
 s.idsDo({do:'fire',cs:t.cs});o.few=S.targets.filter(x=>x.arff).length;s.idsDo({do:'fire',cs:t.cs});o.all=S.targets.filter(x=>x.arff).length;o.row=s.rescueRows()[0];o.pack=JSON.stringify(s.idsPack()).includes('"resc"');
 const g=s.FIRE.G.find(x=>x.chief);t.apr&&(t._hold=1);let k=0;while(!g.at&&k++<4000){s.step(0.1);if(t.phase==='final'&&!t.landClr&&t.onTwr)t.landClr=true}const w=g.lead.cs.replace(/\D/g,''),say=['zero','one','two','three','four','five','six','seven'][+w];o.at=!!g.at;o.lead=g.lead.cs;
 o.cont=ask(`rescue ${say} continue`);o.hold=ask(`rescue ${say} hold short runway three one right`);o.on=ask(`rescue ${say} proceed on runway three one right behind the traffic`);o.group=s.FIRE.G.filter(x=>x.ac===t).every(x=>x.trucks.every(u=>u.crossCleared.has('13L - 31R')));
 o.pos=ask(`rescue ${say} say position`);const before=g.trucks.some(u=>s.inPoly(u.pos,s.RWYEND['31R'].rwy.poly));if(!t.touch){s.goAround?s.goAround(t):s.atc(t.cs+' GA');s.atc(t.cs+' GA');go(3);o.void=t.phase==='goaround'?!g.lead.crossCleared.has('13L - 31R'):'landed '+t.phase}o.before=before;
 o.home=ask(`rescue ${say} return to the station`);o.going=s.FIRE.G.every(x=>x.phase==='home');s.atc(t.cs+' X');s.OPT.ops=false;go(30);o.stay=S.targets.filter(x=>x.arff).length;
 for(let i=0;i<9000&&s.FIRE.G.length;i++){s.step(0.1);for(const x of s.FIRE.G)if(x.at)s.atc(x.lead.cs+' X '+x.at.r.ids[0])}o.gone=S.targets.filter(x=>x.arff).length;o.err=S.errs||[];return o}'''
QUIET = r'''()=>{const s=setUp(3,'31R','31L'),S=s.S,t=arrival(s),K=s.EMK.find(k=>k.id==='fire');let b=false;for(let i=0;i<14*600;i++){s.step(0.1);if(!b&&s.emFits(K,t))b=!!s.emBegin(K,t);if(t.phase==='final'&&t.onTwr&&!t.landClr&&t.em&&t.em.n)s.atc(t.cs+' CL')}return {said:S.radio.filter(r=>/^RESCUE/.test(r.from||'')).map(r=>Math.round(r.t)+' '+r.text),phase:t.phase,err:S.errs||[]}}'''
OPSV = r'''()=>{const s=setUp(5,'31R','31L'),S=s.S,o={ends:0,far:0,hid:0,seen:0};s.OPT.ops=true;const b=s.geoFt(-73.8116,40.6495);let was=new Map();for(let i=0;i<70*600;i++){s.step(0.1);for(const v of S.targets){if(!v.ops||v.arff)continue;o.seen++;if(v.hid)o.hid++;if(v.opsPark&&!was.get(v.tid)){o.ends++;const d=Math.hypot(v.pos[0]-b[0],v.pos[1]-b[1]);o.far=Math.max(o.far,Math.round(d))}was.set(v.tid,!!v.opsPark);if((v.stopReason||'').startsWith('hs:')&&i%100===0)s.atc(v.cs+' X '+v.stopReason.slice(3).split(' - ')[0])}}o.err=S.errs||[];return o}'''
def go(a):
    js, arg = a
    with sync_playwright() as p:
        b = p.chromium.launch(); g = b.new_page(); er = []; g.on('pageerror', lambda e: er.append(str(e)[:300])); steady(g); g.evaluate('()=>{' + SET + '}'); r = g.evaluate(js, arg) if arg is not None else g.evaluate(js); b.close(); return r, er
bad = 0
def ok(w, x, more=''):
    global bad
    if not x: bad += 1; print('WRONG:', w, str(more)[:1500])
J = [(RUN, ['fire', '31R', '31L', 3, 34]), (RUN, ['flaps', '22L', '22R', 4, 36]), (RUN, ['hyd', '4R', '4L', 5, 44]), (RUN, ['geardn', '13L', '13R', 7, 60]), (RUN, ['smoke', '22L', '22R', 12, 40]), (MED, [6, 'arr']), (MED, [9, 'dep']), (MORE, None), (OPSV, None), (QUIET, None), (OPSV.replace('setUp(5,', 'setUp(7,'), None)]
with ThreadPoolExecutor(4) as x: R = list(x.map(go, J))
for r, er in R[:5]:
    n = r['id'] + ' ' + r['arr']; serious = r['id'] != 'flaps'; S = r['said']
    if 'show' in sys.argv: print(n, r['phases'], r['round'], r['behind'], r['ranWith'], '\n   ', S.replace(' / ', '\n    '), '\n   ', r['ids'])
    ok(n + ' no fault', not er and not r['err'], [er, r['err']]); ok(n + ' parks', r['end'] in ('parked', 'gone'), r['phases']); ok(n + ' trucks go home and are gone', not r['left'] and not r['trucks'], [r['left'], r['phases'][-3:]])
    ok(n + ' nobody drives into an aircraft', not r['hit'], r['hit'][:5]); ok(n + ' never on the runway uncleared', not r['uncl'], r['uncl']); ok(n + ' not on the runway before it lands', not r['early'], r['early']); ok(n + ' moves smoothly', r['jump'] < 13, r['jump'])
    ok(n + ' only the leads talk', set(r['leads']) <= {'RESCUE1', 'RESCUE5'}, r['leads']); ok(n + ' follows it down the runway', r['ranWith'] > 20, r['ranWith']); ok(n + ' follows it to the gate', 0 < r['behind'] < 900, r['behind']); ok(n + ' asks to follow', 'request to follow' in S, S)
    ok(n + ' how many go', r['n'] == (7 if serious else 3 if r['n'] == 3 else 0), r['n'])
    if serious: ok(n + ' surrounds it', r['round'] and {'left', 'right', 'tail', 'nose'} <= set(r['round']) and not r.get('moving'), r['round']); ok(n + ' waits for them', 'holding here for the trucks' in r['crew'] and ('safe to taxi' in S or 'the tug has' in S), [r['crew'], S])
    else: ok(n + ' is not stopped for them', not r['round'] and 'stopping on the runway' not in r['crew'], r)
for r, er in R[5:7]:
    n = 'medical ' + r['side']; ok(n, r['began'] and r['end'] == 'parked' and not er and not r['err'] and not r['left'], [r, er]); ok(n + ' medics at the aircraft', r['near'] < 300, r['near']); ok(n + ' no fire trucks', not r['arff']); ok(n + ' on the IDS', any('MEDICS AT GATE' in m for m in r['ids']), r['ids'])
    if r['side'] == 'dep': ok('asks to go back', 'back to the gate' in r['crew'] and 'paramedics' in r['crew'], r['crew'])
    if 'show' in sys.argv: print(n, r)
m, er = R[7]; print(m) if 'show' in sys.argv else None
ok('by hand', not er and not m['err'], [er, m['err']]); ok('some, then all', m['few'] == 3 and m['all'] == 7, m); ok('on the shared page', m['pack'] and m['row']['n'] == 7, m['row']); ok('waits short', m['at'], m); ok('continue is not a clearance', 'Verify' in m['cont'], m['cont']); ok('hold short', 'old short' in m['hold'] or 'olding' in m['hold'], m['hold'])
ok('one clearance for all', m['on'].split(' / ')[-1].startswith(m['lead']) and m['on'].count('Proceed on runway 31R') == 1 and m['group'], [m['on'], m['group']]); ok('position', 'olding short' in m['pos'], m['pos']); ok('a go-around takes it back', m.get('void') is True, m.get('void')); ok('home when told', 'station' in m['home'] and m['going'], m); ok('stay with OPS switched off', m['stay'] == 7, m['stay']); ok('gone at the end', m['gone'] == 0, m['gone'])
v, er = R[8]; v2, er2 = R[-1]; er = er + er2; v = {'ends': v['ends'] + v2['ends'], 'far': max(v['far'], v2['far']), 'hid': v['hid'] + v2['hid'], 'seen': v['seen'] + v2['seen'], 'err': v['err'] + v2['err']}      # two different hours: when a shift ends is chance
print(v) if 'show' in sys.argv else None
ok('operations vehicles', not er and not v['err'] and v['ends'] >= 3 and v['far'] < 600 and 0 < v['hid'] < v['seen'], [v, er])
q, er = R[9]; print(q) if 'show' in sys.argv else None
ok('asks again when not answered', not er and not q['err'] and sum('request' in x for x in q['said']) >= 3, q)
print('WRONG' if bad else 'all right:', bad or 'fire trucks, ambulances and the operations base'); sys.exit(1 if bad else 0)
