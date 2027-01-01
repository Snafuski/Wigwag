# Departure flow: ground stops and call for release, by themselves and by hand; the IDS, the gate, the clock, and a second person's IDS.
from paths import *
from playwright.sync_api import sync_playwright
from concurrent.futures import ThreadPoolExecutor
import sys, json
SET = r'''window.SET=(h,mo)=>{const s=__sim,S=s.S,V=s.VD;S.paused=true;s.VOICE.on=false;s.OPT.crew=s.OPT.ops=s.OPT.tows=false;s.OPT.flow=true;S.cfg.arrAuto=S.cfg.depAuto=false;s.setRunways(['31R'],['31L']);S.targets=[];
 const d0=Date.UTC(2025,(mo||1)-1,10,5);V.days=[0,1,2,3,4].map(i=>d0+i*864e5);V.metar=[];for(let i=0;i<120;i++)V.metar.push({t:(d0+i*36e5)/1000,raw:'KJFK 101651Z 31008KT 10SM FEW050 10/02 A3000'});V.loaded=true;s.vdSet(d0+h*36e5)};
 window.RUN=n=>{for(let i=0;i<n*10;i++){__sim.step(0.1);if(i%10===9)__sim.idsShow&&tick()}};window.tick=()=>document.getElementById('tdw').classList.contains('show')&&__sim.tdwShow();
 window.DEP=(dest,fix)=>{const s=__sim,S=s.S;for(let i=0;i<4000;i++){const n=S.targets.length;s.spawnDeparture();const t=S.targets[S.targets.length-1];if(S.targets.length>n&&t.role==='dep'){t._k=1;if((dest?t.dest===dest:!fix||t.fix===fix)&&(t.gate&&!t.gate.pushOntoTwy))return t}S.targets=S.targets.filter(x=>x!==t)}return null}'''
bad = 0
def ok(w, x, more=''):
    global bad
    if not x: bad += 1; print('WRONG:', w, str(more)[:900])
def page(p, show=True):
    b = p.chromium.launch(); g = b.new_page(viewport={'width': 1400, 'height': 900}); g._er = []; g.on('pageerror', lambda e: g._er.append(str(e)[:300])); steady(g); g.evaluate(SET)
    if show: g.click('[data-a="w:tdw"]')
    return b, g
def auto(a):      # hours of it, by the hour of the day and the month
    h, mo, seed = a
    with sync_playwright() as p:
        b, g = page(p, False); r = g.evaluate(r'''([h,mo,seed])=>{const s=__sim,S=s.S;__seed(seed);SET(h,mo);const L=[],end=[];let most=0;for(let i=0;i<4*3600;i++){S.t+=1;const n=s.FLW.n;s.flwStep();if(s.FLW.n>n){const f=s.FLW.list[s.FLW.list.length-1];L.push([i,f.kind,f.ctr,f.dests.join(' '),f.fixes.join(' '),f.why,Math.round((f.end-s.simNow())/6e4)])}most=Math.max(most,s.FLW.list.filter(f=>f.kind==='gs').length)}return{L,most,msgs:s.IDS.msgs.map(m=>m.text)}}''', [h, mo, seed]); er = g._er; b.close(); return a, r, er
def hand(_):
    o = {}
    with sync_playwright() as p:
        b, g = page(p); g.click('[data-tab=rel]'); J = g.evaluate
        J("()=>{__seed(5);SET(12);__sim.FLW.next=1e12;window.B=DEP('KBOS');window.C=DEP('KORD');window.L=DEP('EGLL')||DEP('LFPG');RUN(2)}"); J("()=>{__sim.FLW.next=1e12;__sim.FLW.on=true}")
        g.fill('#flwfor', 'nowhere'); g.click('#flwgo'); o['bad'] = g.inner_text('#flwnote'); g.fill('#flwfor', 'bos'); g.fill('#flwuntil', '+30'); g.fill('#flwwhy', 'thunderstorms'); g.click('#flwgo')
        g.select_option('#flwkind', 'cfr'); g.fill('#flwfor', 'ord'); g.fill('#flwuntil', '+90'); g.press('#flwuntil', 'Enter'); J('()=>RUN(3)')
        o['list'] = g.locator('#flwlist .fl').all_inner_texts(); o['rows'] = g.locator('#idsrel tr').all_inner_texts(); o['first'] = g.locator('#twmsgs .l button').first.inner_text(); o['call'] = g.locator('[data-relask]').all_inner_texts(); g.screenshot(path='out/flow.png') if False else None
        o['held'] = J("()=>[__sim.vsHeld(B),__sim.vsHeld(C),__sim.vsHeld(L)]"); J("()=>{B.rampPushAt=__sim.S.t;C.rampPushAt=__sim.S.t;RUN(200)}"); o['phase'] = J('()=>[B.phase,C.phase]')
        o['strips'] = J("()=>{__sim.vsScan();__sim.renderStrips(true);return [...document.querySelectorAll('.fs')].map(e=>e.innerText).join(' ')}")
        J("()=>{C.phase='holding';C.path=null;C.rampPush=false}"); g.click('[data-relask]'); o['asking'] = J("()=>{const x=document.querySelector('#idsrel').innerText;return x}"); J('()=>RUN(45)')
        o['time'] = J("()=>{const r=__sim.IDS.rel.find(r=>r.cs===C.cs);return r.t&&(r.t.at-__sim.simNow())/6e4}"); o['msg'] = J("()=>__sim.IDS.msgs.map(m=>m.text)"); o['cs'] = J('()=>[B.cs,C.cs,L.cs]')
        o['told'] = J("()=>{const s=__sim,r=s.IDS.rel.find(r=>r.cs===C.cs),z=new Date(r.t.at).toISOString().slice(11,16).replace(':',''),a=r.t.at;s.atc(C.cs+' REL '+z);const q=s.IDS.rel.find(r=>r.cs===C.cs);s.atc(C.cs+' REL');return [q.t.at===a,!!s.IDS.rel.find(r=>r.cs===C.cs&&r.t)]}")
        o['shift'] = J("()=>{const s=__sim,V=s.VD,m=()=>[...s.FLW.list.map(f=>Math.round((f.end-s.simNow())/6e4)),Math.round((s.IDS.rel.find(r=>r.cs===C.cs).t.at-s.simNow())/6e4)],a=m();V&&s.vdSet(V.days[2]+17*36e5);return [a,m()]}")
        pack = J('()=>JSON.stringify(__sim.idsPack())')
        # off it goes: one too late, one in a ground stop
        J("()=>{const s=__sim;s.IDS.rel.find(r=>r.cs===C.cs).t.at=+s.simNow()-9*6e4;RUN(1)}"); o['again'] = g.locator('[data-relask]').all_inner_texts(); J("()=>{for(const t of [B,C]){t.phase='climb';t.alt=900}tick()}"); o['late'] = J("()=>__sim.IDS.msgs.map(m=>m.text).slice(0,3)")
        J("()=>{window.D=DEP('KBOS');RUN(2)}"); o['new'] = J("()=>[!!__sim.IDS.rel.find(r=>r.cs===D.cs&&r.gs),__sim.vsHeld(D)]"); g.click('[data-tab=panel]'); J('()=>tick()'); o['box'] = g.inner_text('#tw_gs'); g.click('[data-tab=rel]')
        o['go'] = J("()=>{const st=__sim.VS.strips.find(x=>x.cs===D.cs)||(__sim.vsScan(),__sim.VS.strips.find(x=>x.cs===D.cs));st.push='go';const a=__sim.vsHeld(D);st.push='';return a}")
        J("()=>{window.E=DEP('KBOS');RUN(2)}"); J("()=>{document.querySelector('[data-reldel=\"'+E.cs+'\"]').click();RUN(5)}"); o['del'] = J("()=>[!!__sim.IDS.rel.find(r=>r.cs===E.cs),__sim.vsHeld(E)]")
        g.click('[data-flwend]'); J('()=>RUN(3)'); o['over'] = J("()=>[__sim.vsHeld(D),!!__sim.IDS.rel.find(r=>r.cs===D.cs),__sim.IDS.msgs[0].text,__sim.FLW.list.length]")
        J("()=>{__sim.IDS.msgs.length=0;__sim.FLW.list[0].end=+__sim.simNow()+3000;RUN(6)}"); o['ends'] = J("()=>[__sim.FLW.list.length,__sim.IDS.msgs.map(m=>m.text)]")
        o['via'] = J("()=>{const s=__sim,t=DEP('','WHI');s.idsDo({do:'flow',kind:'cfr',for:'WHITE DIXIE',end:+s.simNow()+36e5,why:'volume'});RUN(2);const r=s.IDS.rel.find(r=>r.cs===t.cs);const x=[r&&r.ctr,s.flwSay(s.FLW.list[0])];s.newStandalone();return [...x,s.FLW.list.length,s.IDS.rel.length]}"); o['er'] = g._er
        o['switch'] = J("()=>{const s=__sim;s.setRunways(['31R'],['31L']);s.flwAdd({kind:'gs',dests:['KBOS'],why:'X',min:30,auto:true});s.flwAdd({kind:'gs',dests:['KORD'],why:'X',min:30});s.OPT.flow=false;RUN(3);return s.FLW.list.map(f=>f.dests[0])}")
        b.close(); b, g = page(p); g.click('[data-tab=rel]'); o['guest'] = g.evaluate("p=>{SET(12);__sim.idsTake(JSON.parse(p));__sim.idsShow();return [document.querySelector('#flwlist').innerText,document.querySelector('#idsrel').innerText]}", pack); o['er'] += g._er; b.close()
    return o
with ThreadPoolExecutor(4) as x: h = x.submit(hand, 0); A = list(x.map(auto, [(9, 7, 1), (17, 7, 2), (17, 1, 3), (8, 1, 4), (0, 1, 5), (12, 10, 6)])); o = h.result()
for a, r, er in A:
    L = r['L']; ok(f'{a} no errors', not er, er)
    if a[0] == 0: ok('none at night', not L, L); continue
    ok(f'{a} a few in four hours', 4 <= len(L) <= 13, L); ok(f'{a} first not at once', not L or L[0][0] >= 480, L); ok(f'{a} one ground stop at a time', r['most'] <= 1, r['most']); ok(f'{a} reasons in season', not any(('THUNDER' in x[5] and a[1] == 1) or ('SNOW' in x[5] and a[1] == 7) for x in L), L); ok(f'{a} times', all(24 <= x[6] <= {'gdp': 180, 'met': 120}.get(x[1], 90) for x in L), L)
L = [x for a, r, e in A for x in r['L']]; ok('delay programs and metering too', {x[1] for x in L} == {'gs', 'gdp', 'met', 'cfr'}, L); n = sum(x[1] == 'gs' for x in L); ok('both kinds, releases the more', 2 <= n < len(L) - n, [n, len(L)])
B, C, E = o['cs']; R = '\n'.join(o['rows'])
ok('no errors', not o['er'], o['er']); ok('a wrong place is said', 'NOWHERE' in o['bad'], o['bad']); ok('the red message comes first', 'GROUND STOP BOS' in o['first'], o['first']); ok('both listed', len(o['list']) == 2 and 'GROUND STOP BOS UNTIL' in o['list'][0] and 'THUNDERSTORMS' in o['list'][0] and 'ZAU CALL FOR RELEASE ORD' in o['list'][1], o['list'])
ok('its flights are in the releases, others not', B in R and C in R and E not in R and 'STOPPED UNTIL' in R and 'NOT RELEASED' in R, R); ok('only the released one has a call button', o['call'] == ['Call ZAU'], o['call']); ok('the ramp keeps the stopped one', o['held'] == [True, False, False] and o['phase'][0] == 'atgate' and o['phase'][1] != 'atgate', [o['held'], o['phase']])
ok('nothing about it on the strips', not any(w in o['strips'].upper() for w in ('STOP', 'CFR', 'RELEASE')), o['strips']); ok('calling', 'CALLING ZAU' in o['asking'], o['asking']); ok('a time it can make', o['time'] and 1 < o['time'] <= 10, o['time']); ok('and a message', any(f'ZAU: {C} RELEASED AT' in x for x in o['msg']), o['msg'])
ok('told to the crew, the time stays the center\'s', o['told'] == [True, True], o['told']); ok('the clock moved: as far off as before', all(abs(x - y) <= 1 for x, y in zip(*o['shift'])), o['shift']); ok('missed: call again', o['again'] == ['Call ZAU'], o['again']); ok('off late, off in a stop', any(C in x and 'LATE' in x for x in o['late']) and any(B in x and 'GROUND STOP BOS' in x for x in o['late']), o['late'])
ok('a new one is caught', o['new'] == [True, True], o['new']); ok('in the box on the panel', 'GROUND STOP BOS' in o['box'] and 'CALL FOR RELEASE ORD' in o['box'], o['box']); ok('Let it push goes over it', o['go'] is False); ok('deleted stays deleted', o['del'] == [False, False], o['del']); ok('ended by hand: free', o['over'][:2] == [False, False] and 'IS OVER' in o['over'][2] and o['over'][3] == 1, o['over']); ok('ends by the clock', o['ends'][0] == 0 and any('IS OVER' in x for x in o['ends'][1]), o['ends'])
ok('by departure fix, and gone in a new session', o['via'][0] == 'ZDC' and 'WHITE/DIXIE' in o['via'][1] and o['via'][2:] == [0, 0], o['via']); ok('switched off: yours stay', o['switch'] == ['KORD'], o['switch']); ok("on a second person's IDS", 'GROUND STOP BOS' in o['guest'][0] and B in o['guest'][1] and 'STOPPED UNTIL' in o['guest'][1], o['guest'])
if 'show' in sys.argv: [print(a, *r['L'], sep='\n   ') for a, r, e in A]; print(json.dumps(o, indent=1)[:5000])
print('flow:', 'FAILED' if bad else 'passed'); sys.exit(1 if bad else 0)
