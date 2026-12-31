# The sim's date and time changed while aircraft are working: the strips, EDCTs and the crews' wheels up times go along with the clock.
from paths import *
from playwright.sync_api import sync_playwright
import sys
bad = []
def ok(name, x, got=''):
    print(('ok   ' if x else 'FAIL ') + name + ('' if x else f'  {got}')); bad.append(name) if not x else None
SETUP = r'''()=>{const s=__sim,S=s.S,V=s.VD;S.paused=true;s.VOICE.on=false;s.OPT.crew=false;S.cfg.arrAuto=S.cfg.depAuto=false;s.setRunways(['31R'],['31L']);S.targets=[];
 const d0=Date.UTC(2025,2,10,4);V.days=[0,1,2,3,4].map(i=>d0+i*864e5);V.metar=[];for(let h=0;h<120;h++)V.metar.push({t:(d0+h*36e5)/1000,raw:'KJFK 101651Z 31008KT 10SM FEW050 10/02 A3000'});V.loaded=true;
 for(let i=0;i<4;i++)document.getElementById('depnow').click();for(let i=0;i<2;i++)document.getElementById('arrnow').click();for(let i=0;i<20;i++)s.step(0.1);s.radarSweep();s.vsScan();s.renderStrips(true);s.vdSet(d0+12*36e5);s.vsScan();s.renderStrips(true)}'''
with sync_playwright() as p:
    b = p.chromium.launch(); g = b.new_page(viewport={'width': 1500, 'height': 900}); er = []; g.on('pageerror', lambda e: er.append(str(e)[:300]))
    g.goto(PAGE); g.wait_for_function('()=>window.__sim'); g.click('[data-a="w:strips"]'); g.evaluate(SETUP)
    T = lambda: g.evaluate("()=>Object.fromEntries([...document.querySelectorAll('.fs')].map(e=>[e.querySelector('[data-an=acid]').textContent,e.querySelector('[data-an=time]').textContent]))")
    CLK = lambda: g.evaluate("()=>document.querySelector('#vsroot .clk').textContent.slice(0,5)"); m = lambda x: int(x[-4:-2]) * 60 + int(x[-2:]); clk = lambda: int(CLK()[:2]) * 60 + int(CLK()[3:5])
    near = lambda x, y: min((x - y) % 1440, (y - x) % 1440) <= 1
    slide = lambda v: g.evaluate("v=>{const s=document.getElementById('vdslide');s.disabled=false;s.value=v;s.dispatchEvent(new Event('input',{bubbles:true}));}", v)
    a, c0 = T(), clk(); ok('strips with times', len(a) >= 5 and all(len(x) == 5 for x in a.values()), a); ok('about the time on the clock', all(min((m(x) - c0) % 1440, (c0 - m(x)) % 1440) <= 20 for x in a.values()), [CLK(), a])
    dep = [k for k, x in a.items() if x[0] == 'P']; g.evaluate("([a,b,c])=>{const s=__sim,n=+s.simNow();s.idsDo({do:'rel',cs:a,t:{kind:'at',at:n+20*60e3},edct:true});const t=s.S.targets.find(t=>t.cs===b);t.phase='taxi';t.wait={until:Infinity,z:'0000',at:n+30*60e3};s.VS.strips.find(x=>x.cs===c).w.time='P0101';s.vsScan();s.renderStrips(true)}", dep[:3])
    E = lambda: g.evaluate("([a,b])=>{const s=__sim,n=+s.simNow(),t=s.S.targets.find(t=>t.cs===b);return[Math.round((s.IDS.rel.find(r=>r.cs===a).t.at-n)/60e3),t.wait&&Math.round((t.wait.at-n)/60e3),document.querySelector('.fs[data-id=\"'+s.VS.strips.find(x=>x.cs===a).id+'\"] [data-an=edct]').textContent]}", dep[:2])
    e0 = E(); a = T()
    for name, go in (('the slider, later', lambda: slide(20 * 60)), ('the slider, past UTC midnight and back', lambda: (slide(23 * 60 + 30), slide(5 * 60 + 7))), ('another day', lambda: g.evaluate("()=>{const V=__sim.VD;__sim.vdSet(V.days[3]+9*36e5+17*60e3)}")), ('back to the current time', lambda: g.evaluate("()=>__sim.vdClear()"))):
        go(); c1 = clk(); n = T(); d = c1 - c0; ok(name + ': the clock moved', d != 0 or 'day' in name, [c0, c1]); ok(name + ': every strip with it', all(near(m(n[k]) - m(a[k]), d) for k in a if k != dep[2]), [d, a, n]); ok(name + ': one you wrote yourself stays', n[dep[2]] == 'P0101', n[dep[2]])
        e = E(); ok(name + ': an EDCT is as far off as it was', abs(e[0] - e0[0]) <= 1 and e[1] is not None and abs(e[1] - e0[1]) <= 1 and near(m(e[2]) - c1, 20), [e0, e, CLK()])
    g.evaluate("()=>{const s=__sim;for(let i=0;i<30;i++)s.step(0.1);s.vsScan()}"); ok('nobody has missed a time by it', not g.evaluate("()=>__sim.S.radio.some(r=>/missed our/.test(r.text))||__sim.IDS.msgs.some(m=>/MISSED/.test(m.text))"))
    ok('no errors on the page', not er, er); b.close()
print('clock:', 'FAILED' if bad else 'passed'); sys.exit(1 if bad else 0)
