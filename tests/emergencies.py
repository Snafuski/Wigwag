# Emergencies: every kind, on an aircraft it can happen to, carried through to the gate (or on its way); how often; what is asked and answered.
from paths import *
from playwright.sync_api import sync_playwright
from concurrent.futures import ThreadPoolExecutor
import sys
KINDS = r'''()=>__sim.EMK.flatMap(k=>k.on.map(o=>[k.id,o==='dep'?'dep':'arr']))'''
ONE = r'''([id,side,seed])=>{const s=__sim,S=s.S;__seed(seed);S.paused=true;s.VOICE.on=false;s.OPT.crew=false;s.SLIP.next=1e12;s.OPT.slips=false;s.OPT.ops=s.OPT.tows=false;S.cfg.arrPerHr=S.cfg.depPerHr=0;s.setRunways(['31R'],['31L']);S.targets=[];S.radio.length=0;S.wx={raw:'KJFK 011251Z 31010KT 1SM BR OVC006 12/11 A3000',atis:'A'};
 let t;if(side==='arr'){for(let i=0;i<50&&!t;i++){s.spawnArrival();t=S.targets[0]}}
 else{for(let i=0;i<300&&!t;i++){S.targets=[];s.spawnDeparture();const x=S.targets.find(q=>q.role==='dep');if(x&&!x.heavy)t=x}S.targets=[t];const e=s.RWYEND['31L'];Object.assign(t,{phase:'climb',rwy:'31L',pos:[e.far[0],e.far[1]],hdg:e.hdg,gs:180,alt:700,tagged:true,onTwr:true,path:null,tagAt:null,rampPushAt:null,readyCallAt:null})}
 const K=s.EMK.find(k=>k.id===id),T0=S.t,out={id,side,cs:t.cs,ev:[],fits:null};let began=false,last='',clr=0,max=0,holds=0;
 for(let i=0;i<48000;i++){s.step(0.1);if(!began&&s.emFits(K,t)){began=!!s.emBegin(K,t)}
  if(i%50===0)for(const g of s.FIRE.G)if(g.at&&g.gs<1)s.atc(g.lead.cs+' CROSS');if(t.phase!==last){out.ev.push([Math.round(S.t-T0),t.phase,t.rwy]);last=t.phase}if(t.ga&&t.ga.leg==='hold')holds++;
  if(t.phase==='final'&&t.onTwr&&!t.landClr&&!(id==='fuel'&&!out.ga)&&(t.em?t.em.n>=1:1)&&!(id==='fire'&&side==='arr'))s.atc(t.cs+' CL');if(id==='fuel'&&t.em&&t.em.n&&t.phase==='final'&&!out.ga){out.ga=1;s.atc(t.cs+' GA')}
  if(id==='bird'&&t.phase==='climb'&&S.t-T0>420)break;if(['taxi','clear','gone','parked'].includes(t.phase)||!S.targets.includes(t))break}
 out.began=began;out.holds=Math.round(holds/10);out.end=t.phase;out.dec=!!(t.em&&t.em.dec);out.touch=t.touch?1:0;out.said=S.radio.filter(r=>r.from===t.cs).map(r=>r.text);out.ids=s.IDS.msgs.map(m=>m.text).filter(x=>x.startsWith(t.cs));out.err=S.errs||[];out.t=Math.round(S.t-T0);return out}'''
MORE = r'''()=>{const s=__sim,S=s.S,o={};__seed(4);S.paused=true;s.VOICE.on=false;s.OPT.crew=false;s.SLIP.next=1e12;s.OPT.slips=false;s.setRunways(['31R'],['31L']);s.OPT.emRate=0;const run=n=>{for(let i=0;i<n*10;i++)s.step(0.1)};
 S.cfg.arrPerHr=30;S.cfg.depPerHr=0;run(1500);o.none=S.targets.filter(t=>t.em).length+(s.EMG.next?1:0);
 s.OPT.emRate=20;const N=new Set();for(let i=0;i<90*600;i++){s.step(0.1);for(const t of S.targets){if(t.em)N.add(t.cs);if(t.phase==='final'&&t.onTwr&&!t.landClr)t.landClr=true;if(t.phase==='clear')t.phase='gone'}}o.many=N.size;s.OPT.emRate=0;run(3);o.off=s.EMG.next;
 S.cfg.arrPerHr=0;S.targets=[];while(!S.targets.length)s.spawnArrival();const t=S.targets[0];run(1);s.emStart('fire');o.note=s.EMG.note;for(let i=0;i<6000&&!(t.em&&t.em.n);i++)s.step(0.1);o.picked=t.em&&t.em.id;const ask=x=>{const n=S.radio.length=0;s.hear(t.cs+' '+x);run(6);return S.radio.slice(n).filter(r=>r.from===t.cs).map(r=>r.text).join(' ')};
 o.souls=ask('say souls on board and fuel remaining');o.again=ask('say souls on board and fuel remaining');o.nature=ask('say nature of the emergency');o.decl=ask('are you declaring an emergency');o.trucks=ask('emergency equipment is standing by');return o}'''
def go(js, arg=None):
    with sync_playwright() as p:
        b = p.chromium.launch(); g = b.new_page(); er = []; g.on('pageerror', lambda e: er.append(str(e)[:300])); steady(g); r = g.evaluate(js, arg) if arg is not None else g.evaluate(js); b.close(); return r, er
def some(L):
    with sync_playwright() as p:
        b = p.chromium.launch(); g = b.new_page(); er = []; g.on('pageerror', lambda e: er.append(str(e)[:300])); out = []
        for a in L: steady(g); out.append(g.evaluate(ONE, a))
        b.close(); return out, er
bad = 0
def ok(w, x, more=''):
    global bad
    if not x: bad += 1; print('WRONG:', w, str(more)[:900])
KK = [k + [11 + i] for i, k in enumerate(go(KINDS)[0])]
with ThreadPoolExecutor(4) as x: parts = list(x.map(some, [KK[i::3] for i in range(3)])); m, er2 = go(MORE)
R = [r for p in parts for r in p[0]]; ok('no errors', not er2 and not any(p[1] for p in parts), [er2, [p[1] for p in parts]])
back = {'elec', 'gearup', 'slats', 'fire', 'smoke', 'med', 'birdret', 'engine', 'pipe', 'trim'}; hold = {('elec', 'dep'), ('gearup', 'dep'), ('geardn', 'arr'), ('hyd', 'arr'), ('nav', 'arr')}
for r in R:
    n = (r['id'], r['side']); say = ' '.join(r['said']); ok(f'{n} happens and is said', r['began'] and r['said'] and r['ids'], r); ok(f'{n} no fault', not r['err'], r['err'])
    if r['side'] == 'arr' or r['id'] in back: ok(f'{n} lands and clears the runway', r['touch'] and r['end'] in ('taxi', 'clear'), r)
    if n in hold: ok(f'{n} holds', r['holds'] > 20, r)
    if r['id'] in ('fire', 'engine', 'pipe', 'trim'): ok(f'{n} declares', 'emergency' in say or 'pan-pan' in say, say)
    if n == ('fire', 'arr'): ok('declared: lands with no clearance', 'we have to land' in say, say)
    if n == ('fuel', 'arr'): ok('minimum fuel is not an emergency until it is sent round', 'minimum fuel' in say and 'fuel critical' in say, say)
    if 'show' in sys.argv: print(n, r['t'], 's', r['ev'], 'hold', r['holds'], '\n    ', '\n     '.join(r['said']), '\n     IDS:', ' | '.join(r['ids']))
ok('none unless asked for', m['none'] == 0, m); ok('many when set to many', m['many'] >= 8, m); ok('and none again', not m['off'], m); ok('waits for an aircraft it can happen to', 'waiting' in m['note'] and m['picked'] == 'fire', m)
ok('souls and fuel, the same each time', 'souls on board' in m['souls'] and 'pounds of fuel' in m['souls'] and m['souls'] == m['again'], m); ok('the nature', 'Engine fire' in m['nature'], m); ok('declaring', 'Affirmative' in m['decl'], m); ok('trucks: roger', m['trucks'] and 'Unable' not in m['trucks'] and 'Say again' not in m['trucks'], m)
print(len(R), 'emergencies,', m['many'], 'in an hour and a half at 20 an hour;', m['souls']); print('emergencies:', 'FAILED' if bad else 'passed'); sys.exit(1 if bad else 0)
