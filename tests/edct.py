# EDCTs by themselves: under a ground delay program or metering every flight to that airport has one on its strip; a center's release time goes there too.
from paths import *
from playwright.sync_api import sync_playwright
import re, sys
src = open(os.path.join(TESTS, 'flow.py')).read(); exec(src[src.index("SET = r'''"):src.index("bad = 0")]); bad = []; er = []
def ok(name, x, got=''):
    print(('ok   ' if x else 'FAIL ') + name + ('' if x else f'  {got}')); bad.append(name) if not x else None
LOOK = r'''window.LOOK=t=>{const s=__sim;s.vsScan();s.renderStrips(true);const st=s.VS.strips.find(x=>x.cs===t.cs),r=s.IDS.rel.find(r=>r.cs===t.cs&&!r.done),e=document.querySelector('.fs[data-id="'+st.id+'"]');
 return {edct:st.f.edct,shown:(e.querySelector('[data-an=edct]')||{}).innerText,text:e.innerText,bay:st.bay,min:r&&r.t?(r.t.at-s.simNow())/6e4:null,rel:r&&r.t?new Date(r.t.at).toISOString().slice(11,16).replace(':',''):'',is:!!(r&&r.edct),held:s.vsHeld(t)}};
 window.FLOW=(kind,f,min)=>{const s=__sim;s.idsDo({do:'flow',kind,for:f,end:+s.simNow()+min*6e4,why:'volume'});RUN(2)}'''
with sync_playwright() as p:
    b = p.chromium.launch(); g = b.new_page(viewport={'width': 1400, 'height': 900}); g.on('pageerror', lambda e: er.append(str(e)[:300])); steady(g); g.evaluate(SET); g.evaluate(LOOK); J = g.evaluate
    g.click('[data-a="w:strips"]'); J("()=>{__seed(5);SET(12);const F=__sim.FLW;F.on=true;F.next=1e12;window.B=DEP('KBOS');window.B2=DEP('KBOS');window.T=DEP('KBOS');T.phase='taxi';window.C=DEP('KORD');window.M=DEP('KATL');window.L=DEP('KLAX');RUN(2)}"); look = lambda t: J(f'()=>LOOK({t})')
    ok('nothing before', all(look(t)['edct'] == '' for t in ('B', 'C', 'M', 'L')))
    J("()=>FLOW('gdp','BOS',120)"); x = [look(t) for t in ('B', 'B2', 'T')]
    ok('a delay program: each of its flights has an EDCT, on the strip as in the releases', all(re.fullmatch(r'\d{4}', q['edct']) and q['edct'] == q['rel'] and q['edct'] in q['shown'] and q['is'] for q in x), x)
    ok('apart, and ones they can make', all(20 < q['min'] < 100 for q in x[:2]) and x[2]['min'] > 11 and all(abs(a['min'] - c['min']) > 3.9 for i, a in enumerate(x) for c in x[:i]), x); ok('the strip goes to EDCT Hold', all(q['bay'] == 'EDCT' for q in x), x)
    ok('others have none', look('C')['edct'] == '' and look('L')['edct'] == ''); ok('no status words on it', not re.search('DELAY|METER|STOP|GDP|PROGRAM', ' '.join(q['text'] for q in x).upper()), x)
    J("()=>{B.rampPushAt=__sim.S.t;__sim.IDS.rel.find(r=>r.cs===B.cs).t.at=+__sim.simNow()+40*6e4}"); ok('kept at the gate until 25 minutes before', look('B')['held']); J("()=>{__sim.IDS.rel.find(r=>r.cs===B.cs).t.at=+__sim.simNow()+24*6e4}"); ok('and let go then', not look('B')['held'])
    was = look('B2')['edct']; J('()=>RUN(30)'); ok('the time stays as it is', look('B2')['edct'] == was)
    J("()=>{window.N=DEP('KBOS');RUN(2)}"); ok('a new flight gets its own', look('N')['is'] and any(N in m for N in [J('()=>N.cs')] for m in J('()=>__sim.IDS.msgs.map(m=>m.text)')), J('()=>__sim.IDS.msgs.map(m=>m.text)'))
    J("()=>{__sim.IDS.rel.find(r=>r.cs===T.cs).t.at=+__sim.simNow()-8*6e4;RUN(2)}"); q = look('T'); ok('missed: a new one by itself', q['min'] and q['min'] > 5 and any('MISSED ITS EDCT, NEW ONE ' + q['edct'] in m for m in J('()=>__sim.IDS.msgs.map(m=>m.text)')), q)
    # yours goes over it
    def write(t, v):
        i = J(f"()=>{{LOOK({t});return __sim.VS.strips.find(s=>s.cs==={t}.cs).id}}"); g.click(f'.fs[data-id="{i}"] [data-an=edct]'); g.keyboard.press('Control+A'); g.keyboard.press('Delete'); g.keyboard.type(v) if v else None; g.keyboard.press('Enter'); J('()=>RUN(3)')
    write('B2', '+55'); q = look('B2'); ok('written over: yours stays', 53 < q['min'] < 56, q); write('N', ''); q = look('N'); ok('cleared: it has none, and may push', q['edct'] == '' and not q['held'], q)
    z = look('B')['edct']; J("z=>{__sim.atc(B.cs+' EDCT '+z)}", z); ok('told to the crew', look('B')['edct'] == z and J('()=>B.wait&&B.wait.z') == z)
    J("()=>{window.A1=DEP('KBOS');RUN(2)}"); J("()=>{__sim.FLW.list[0].end=+__sim.simNow()-1;RUN(3)}"); ok('over: one nobody was told is free again; yours and the crew\'s stay', look('A1')['edct'] == '' and not look('A1')['held'] and look('B2')['edct'] != '' and look('B')['edct'] == z, [look(t) for t in ('A1', 'B2', 'B')])
    # metering, a stop over it, the clock
    J("()=>FLOW('met','ATL',90)"); q = look('M'); ok('metering: an EDCT, not far off', q['is'] and 20 < q['min'] < 45 and q['edct'] == q['rel'], q); ok('said as it is', 'METERING ATL' in J('()=>__sim.flwSay(__sim.FLW.list[0])'), J('()=>__sim.flwSay(__sim.FLW.list[0])'))
    J("()=>FLOW('gs','ATL',60)"); q = look('M'); ok('a ground stop on top: no time inside it', q['edct'] == '' and q['held'], q); J("()=>{__sim.flwEnd(__sim.FLW.list.find(f=>f.kind==='gs'));RUN(2)}"); q = look('M'); ok('and a time again after it', q['is'] and q['min'] > 15, q)
    a = look('M')['min']; J("()=>{const V=__sim.VD;__sim.vdSet(V.days[2]+17*36e5)}"); q = look('M'); ok('the clock moved: as far off as before', abs(q['min'] - a) < 1.1 and q['edct'] == q['rel'], [a, q])
    # a center's release time
    J("()=>FLOW('cfr','ORD',90)"); ok('call for release: nothing until the center answers', look('C')['edct'] == ''); J("()=>{__sim.idsDo({do:'relask',cs:C.cs});RUN(45)}"); q = look('C'); ok('then its time is on the strip', q['edct'] and q['edct'] == q['rel'] and not q['is'], q)
    write('C', ''); ok('cleared: it can be called again', look('C')['edct'] == '' and J('()=>{const r=__sim.IDS.rel.find(r=>r.cs===C.cs);return !!r&&!!r.ctr&&!r.t}'))
    J('()=>__sim.renderStrips(true)'); g.wait_for_timeout(100); g.locator('#strips').screenshot(path=os.path.join(TESTS, 'out', 'edct.png')) if os.path.isdir(os.path.join(TESTS, 'out')) else None
    pack = J('()=>JSON.stringify(__sim.idsPack())'); k = J("p=>{const s=__sim;s.idsTake(JSON.parse(p));return s.FLW.list.map(f=>f.kind)}", pack); ok("the same kinds on a second person's IDS", k == ['met', 'cfr'], k)
    b.close()
print('page errors', er); print('FAILED: ' + '; '.join(bad) if bad else 'all right'); sys.exit(bool(bad or er))
