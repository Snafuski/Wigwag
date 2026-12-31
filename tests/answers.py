# Who answers, and when: nobody off your frequency, one call at a time until you have answered it, and the ones that cannot wait straight away. Also who parks where,
# and which way round A and B a flight goes when it is only told to go to the ramp.
from paths import *
from playwright.sync_api import sync_playwright
import sys
bad = []
def ok(name, x, got=''):
    print(('ok   ' if x else 'FAIL ') + name + ('' if x else f'  {got}')); bad.append(name) if not x else None
FAKE = r'''window.asdexNative={ttsStatus:()=>Promise.resolve({ready:false,error:'no voices here'}),tts:()=>Promise.resolve({error:'no'}),stt:{status:()=>Promise.resolve({ready:false}),mic:()=>Promise.resolve(false),install:()=>Promise.resolve({}),hear:()=>Promise.resolve({text:''})}}'''
SET = r'''()=>{const s=__sim,S=s.S;S.paused=true;s.VOICE.on=false;s.OPT.crew=false;s.OPT.ops=s.OPT.tows=false;s.OPT.slips=false;S.cfg.arrAuto=S.cfg.depAuto=false;S.cfg.arrPerHr=S.cfg.depPerHr=0;s.setRunways(['22L'],['22R']);S.targets=[];S.radio.length=0;}'''
OFF = r'''()=>{const s=__sim,S=s.S,out=[];s.setRunways(['31R'],['31L']);
 const words=t=>t.cs.slice(0,3)+' '+t.cs.slice(3).split('').join(' ');
 for(const said of ['wobble the purple lantern','turn left heading two niner zero','cleared for takeoff']){S.targets=[];s.spawnDeparture();const t=S.targets[0];t.tagged=true;t.phase='climb';t.onDep=true;t.alt=2500;t.gs=200;S.radio.length=0;s.hear(words(t)+' '+said);out.push([said,S.radio.filter(r=>r.from===t.cs).map(r=>r.text)])}
 {S.targets=[];s.spawnDeparture();const t=S.targets[0];t.tagged=true;t.phase='climb';t.onDep=false;t.onTwr=true;t.alt=900;t.gs=170;S.radio.length=0;s.hear(words(t)+' contact departure');out.push(['on yours',S.radio.filter(r=>r.from===t.cs).map(r=>r.text)])}
 return out}'''
WHERE = r'''()=>{const s=__sim,S=s.S,out={rpa:{},back:[],ice:[],ga:[]};__seed(3);
 for(let i=0;i<500;i++){S.targets=[];s.spawnDeparture();const t=S.targets[0];if(!t)continue;if(t.al==='RPA'){const k=t.cs[3]+t.term;out.rpa[k]=(out.rpa[k]||0)+1}if(t.al==='ICE')out.ice.push(t.term)}
 // the same aircraft out again: its next flight is one of that terminal's
 for(let i=0;i<4000&&out.back.length<24;i++){S.targets=[];const o=s.baseTarget('RPA'+(i%2?4100:5100)+'','RPA','E75L','F',i%2?'T8':'T4'),n=s.freeGate(o.term,o);o.gateDest=o.gate=s.GATE_AT[n];o.node=n;o.pos=s.G.nodes[n].slice();o.gs=0;S.targets.push(o);o.role='arr';o.phase='parked';o.tagged=false;o.turnAt=S.t;s.spawnDeparture();const d=S.targets[0];if(d&&d.role==='dep'&&d.al==='RPA')out.back.push(d.cs[3]+d.term)}
 for(const [cs,ty] of [['EJA116','GL5T'],['LXJ610','E550'],['N123AB','SR22'],['EJA1','C68A']]){const t=s.baseTarget(cs,cs.slice(0,3),ty,'F',s.termOf(cs.slice(0,3),cs,'')||'');out.ga.push([cs,t.term,s.freeGate(t.term,t)!==undefined])}
 out.ice.push(s.baseTarget('ICE615','ICE','B763','D',s.termOf('ICE','ICE615','')).term);return out}'''
GA = r'''()=>{const s=__sim,S=s.S,r={};s.setRunways(['31R'],['31L']);S.targets=[];const t=s.baseTarget('EJA300','EJA','C68A','F','');const n=s.freeGate(t.term,t),g=s.GATE_AT[n];
 Object.assign(t,{role:'dep',phase:'atgate',node:n,gate:g,pos:s.G.nodes[n].slice(),hdg:g.hdg,rwy:'31L',gs:0,alt:0,tagged:true,tagAt:null,rampPushAt:S.t,readyCallAt:null});S.targets.push(t);
 for(let i=0;i<9000&&t.phase!=='ready';i++)s.step(.1);r.ready=t.phase;r.said=S.radio.filter(x=>x.from===t.cs).map(x=>x.text);r.fb=s.atc(t.cs+' T 31L');r.route=(t.pathNames||[]).filter((n,i,a)=>n&&n!==a[i-1]).join(' ');for(let i=0;i<20000&&t.phase!=='holding'&&!(t.stopReason||'').includes('31L');i++){s.step(.1);const h=t.stopReason||'';if(h.startsWith('hs:')&&t.gs<1&&!h.includes('31L'))s.atc(t.cs+' X '+h.slice(3).split(' - ')[0])}r.end=(t.stopReason||'').includes('31L')?'holding':t.phase;
 S.targets=[];s.spawnArrival();const a=S.targets[0];const o=s.baseTarget('EJA301','EJA','C68A','F','');Object.assign(a,{cs:o.cs,al:'EJA',type:'C68A',cat:'F',heavy:false,term:'GA',gateDest:null,landClr:true,onTwr:true});for(let i=0;i<9000&&a.phase!=='clear';i++)s.step(.1);s.atc(a.cs+' T RAMP');for(let i=0;i<20000&&a.phase!=='parked'&&a.phase!=='gone';i++){s.step(.1);const h=a.stopReason||'';if(h.startsWith('hs:')&&a.gs<1)s.atc(a.cs+' X '+h.slice(3).split(' - ')[0])}r.arr=a.phase;return r}'''
RING = r'''rws=>{const s=__sim,S=s.S,out=[];const cta=s.AP.cta;
 const against=t=>{let L=0;for(let k=0;k+1<t.path.length;k++){const nm=t.pathNames[k];if(nm!=='A'&&nm!=='B')continue;const a=[t.path[k][0]-cta[0],t.path[k][1]-cta[1]],d=[t.path[k+1][0]-t.path[k][0],t.path[k+1][1]-t.path[k][1]],l=Math.hypot(...d),c=a[0]*d[1]-a[1]*d[0];if(Math.abs(c)<0.5*Math.hypot(...a)*l)continue;if((c<0)!==(nm==='A'))L+=l}return Math.round(L)};
 for(const rw of rws)for(const term of ['T1','T4','T5','T8']){__seed(7);s.setRunways([rw],[{'31R':'31L','31L':'31R','22L':'22R','22R':'22L','4R':'4L','4L':'4R','13L':'13R','13R':'13L'}[rw]]);S.targets=[];let t=null;for(let i=0;i<20&&!t;i++){s.spawnArrival();t=S.targets.find(x=>x.role==='arr')}
  t.term=term;t.type='A320';t.cat='F';t.heavy=false;t.gateDest=null;const e=s.RWYEND[rw];t.pos=e.thr.map((v,i)=>v-e.dir[i]*6076*1.5);t.apr=null;t.onTwr=t.landClr=true;t.hdg=e.hdg;t.alt=400;t.gs=140;for(let i=0;i<2500&&t.phase!=='clear';i++)s.step(.2);
  s.atc(t.cs+' T RAMP');out.push([rw,term,t.exitName,t.path?(t.pathNames||[]).filter((n,i,a)=>n&&n!==a[i-1]).join(' '):'none',t.path?against(t):-1])}
 return out}'''
LEFT = r'''()=>{const s=__sim,S=s.S,out=[];s.setRunways(['4R'],['31L']);const go=(want,say)=>{__seed(7);S.targets=[];let t=null;for(let i=0;i<4000&&!t;i++){S.targets=[];s.spawnDeparture();const x=S.targets[0];if(x&&!x.heavy&&want(x)&&!(x.gate&&x.gate.pushOntoTwy))t=x}if(!t)return null;
   t.rampPushAt=S.t;t.tagged=true;t.tagAt=null;t.readyCallAt=null;S.radio.length=0;for(let i=0;i<12000&&t.phase!=='ready';i++)s.step(.1);say(t);let L=0;if(t.path)for(let i=1;i<t.path.length;i++)L+=Math.hypot(t.path[i][0]-t.path[i-1][0],t.path[i][1]-t.path[i-1][1]);const r=S.radio.filter(r=>r.from===t.cs).map(r=>r.text).slice(-1)[0],nm=(t.pathNames||[]).filter((n,i,a)=>n&&n!==a[i-1]).join(' ');let sharp=0;if(t.path)for(let i=5;i+5<t.path.length;i++){const h=(a,b)=>Math.atan2(b[0]-a[0],b[1]-a[1])*57.3,d=Math.abs(((h(t.path[i-5],t.path[i])-h(t.path[i],t.path[i+5])+540)%360)-180);sharp=Math.max(sharp,d)}return{t,r,nm,L:Math.round(L),sharp:Math.round(sharp)}};
  const W=t=>t.cs.slice(0,3)+' '+t.cs.slice(3).split('').join(' ')+' ';const a=go(x=>x.term==='T4'&&x.pos[0]<-700&&x.pos[1]>-1700,t=>s.hear(W(t)+'runway three one left at kilo echo, taxi left on bravo, kilo echo'));out.push(['A12',a&&a.nm,a&&a.r,a&&a.L]);
  for(const term of ['T1','T4','T5','T8']){const q=go(x=>x.term===term,t=>s.atc(t.cs+' T 31L@KD B KD'));if(q)for(let i=0;i<20000&&!(q.t.stopReason||'').includes('31L');i++)s.step(.1);out.push([term,q&&q.nm,q&&q.r,q&&(q.t.stopReason||''),q&&q.sharp,(s.vsScan(),(s.VS.strips.find(x=>x.cs===q.t.cs)||{}).bay)])}
  return out}'''
with sync_playwright() as p:
    b = p.chromium.launch(); er = []
    def page(fake=False):
        g = b.new_page(); g.on('pageerror', lambda e: er.append(str(e)[:300]))
        if fake: g.add_init_script(FAKE); g.goto(PAGE); g.wait_for_function('()=>window.__sim')
        else: steady(g)
        g.evaluate(SET); return g
    g = page(); o = g.evaluate(OFF); ok('a departure that has left your frequency does not answer', all(not r for _, r in o[:3]), o); ok('one still on it does', len(o[3][1]) == 1, o[3])
    w = g.evaluate(WHERE); ok('RPA: 4000s at T8, 5000s at T4', w['rpa'] and set(w['rpa']) <= {'4T8', '5T4'} and len(w['rpa']) == 2, w['rpa']); ok('and still so after a turnaround', len(w['back']) >= 10 and set(w['back']) <= {'4T8', '5T4'}, w['back'])
    ok('Icelandair is at T6', set(w['ice']) == {'T6'}, w['ice']); ok('business jets have a ramp of their own', all(t == 'GA' and f for _, t, f in w['ga']), w['ga']); g.close()
    g = page(); r = g.evaluate(GA); ok('a business jet gets out to the runway and in to its ramp', r['ready'] == 'ready' and r['end'] == 'holding' and r['arr'] in ('parked', 'gone'), r); print('     ', r['route'], r['said']); g.close()
    g = page(); o = g.evaluate(RING, ['31R', '4R', '22L', '13L']); ok('only told to taxi to the ramp: A clockwise, B counterclockwise', all(0 <= x[4] < 700 for x in o), [x for x in o if not 0 <= x[4] < 700])      # off 22L at J, the way over to A is 660 ft along B; g.close()
    g = page(); o = g.evaluate(LEFT); ok('stopped at its runway: its strip is in that bay', all(x[5] == 'R:31L' for x in o[1:]), o[1:]); ok('left on B out of A12', o[0][1] and o[0][3] < 3000 and 'left BRAVO' in (o[0][2] or ''), o[0]); ok('31L at KD by B, from every terminal', all(x[3].startswith('hs:') and 'KD' in x[1] and x[4] < 125 for x in o[1:]), o); g.close()
    # one call at a time, in the desktop app's time
    g = page(True); g.evaluate("()=>{const s=__sim,S=s.S;for(let i=0;i<4;i++)s.spawnDeparture();for(const t of S.targets){t.tagged=true;t.phase='ready'}S.radio.length=0;window.CS=S.targets.map(t=>t.cs);window.SAID=()=>S.radio.filter(r=>r.from).map(r=>r.from)}")
    g.evaluate("()=>{for(const c of CS.slice(0,3))__sim.radio(c,`Ground, ${c}, ready to taxi.`)}"); g.wait_for_timeout(4000); ok('three call at once: one is heard, the others wait', len(g.evaluate('SAID()')) == 1, g.evaluate('SAID()'))
    g.evaluate("()=>__sim.radio(CS[3],`${CS[3]}, going around, no landing clearance.`)"); g.wait_for_timeout(1500); ok('a go-around does not wait', g.evaluate('SAID()[1]===CS[3]'), g.evaluate('SAID()'))
    n = len(g.evaluate('SAID()')); g.evaluate("()=>__sim.atc(CS[0]+' HP')"); g.evaluate('()=>{window.N0=__sim.S.radio.length}'); g.wait_for_timeout(5000); x = g.evaluate("()=>__sim.S.radio.filter(r=>r.from).map(r=>[r.from,r.text])"); ok('you answer: the next one calls, and only that one', sum('ready to taxi' in t for _, t in x) == 2, x)
    g.wait_for_timeout(14000); x = g.evaluate("()=>__sim.S.radio.filter(r=>r.from).map(r=>[r.from,r.text])"); ok('no answer from you: the last one calls after a while', sum('ready to taxi' in t for _, t in x) == 3, x)
    ok('no errors on the page', not er, er); b.close()
print('answers:', 'FAILED' if bad else 'passed'); sys.exit(1 if bad else 0)
