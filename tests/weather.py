# The date picker finds days whose wind calls for the runways in use, for every runway setup, and says so.      python3 weather.py
# The reports are made up: every hour for 40 days, the wind going slowly round, with calm and variable spells. WIGWAG_METAR=file.json uses real ones.
from paths import *
from playwright.sync_api import sync_playwright
import sys, json, re, math, time
bad = []
def ok(name, x, got=''):
    print(('ok   ' if x else 'FAIL ') + name + ('' if x else f'  {got}')); bad.append(name) if not x else None
T0 = 1741579200; M = []
for h in range(40 * 24):
    d, k = int((h * 7) % 360 / 10) * 10 or 360, h % 37; w = '00000KT' if k in (3, 4) else 'VRB03KT' if k in (12, 13) else f'{d:03}{6 + h % 14:02}KT'; M.append({'t': T0 + h * 3600, 'raw': f'KJFK 101651Z {w} 10SM FEW050 10/02 A3000'})
if os.environ.get('WIGWAG_METAR'): M = json.load(open(os.environ['WIGWAG_METAR']))
with sync_playwright() as p:
    b = p.chromium.launch(); g = b.new_page(viewport={'width': 1500, 'height': 900}); er = []; g.on('pageerror', lambda e: er.append(str(e)[:300]))
    g.goto(PAGE); g.wait_for_function('()=>window.__sim')
    g.evaluate("M=>{const s=__sim,V=s.VD;s.S.paused=s.S.fresh=true;V.metar=M;V.days=s.vdDays();V.loaded=true;s.vdShow()}", M)
    hdg = g.evaluate("()=>Object.fromEntries(Object.entries(__sim.RWYEND).map(([k,e])=>[k,e.hdg]))"); C = json.load(open(ROOT + '/sim/airports/KJFK/airport.json'))['runways']['configs']; off = lambda a, b: abs((a - b + 540) % 360 - 180)
    for a, d in C:
        H = {round(hdg[r]) for r in a + d}; mid = math.degrees(math.atan2(sum(math.sin(math.radians(h)) for h in H), sum(math.cos(math.radians(h)) for h in H))) % 360; t0 = time.time()
        L = g.evaluate("([a,d])=>{const s=__sim;s.vdClear();s.setRunways(a,d);const o=[];for(let i=0;i<12;i++)o.push([s.vdRefresh(),s.S.wx.raw,s.vdFits(s.S.wx.raw)]);return o}", [a, d]); W = [re.search(r'(\d{3}|VRB)(\d\d+)(?:G\d+)?KT', x[1]) for x in L]
        ok(f"landing {'+'.join(a)}, departing {'+'.join(d)}: 12 picks, all with the wind for it ({(time.time() - t0) / 12 * 1000:.0f} ms each)", all(x[0] and w and w[1] != 'VRB' and int(w[2]) >= 5 and off(int(w[1]), mid) <= 31 and x[2].startswith('Suits') for x, w in zip(L, W)), [x[1] for x in L])
    # the way it is used: the clock set to a picked date, then the runways changed before play
    R = g.evaluate("()=>{const s=__sim;s.vdClear();s.setRunways(['31R'],['31L']);const r=document.querySelector('input[name=vdclock][value=pick]');r.checked=true;r.dispatchEvent(new Event('change',{bubbles:true}));const a=s.vdSuits(s.S.wx.raw),d0=s.VD.start;s.setRunways(['22L'],['22R']);const b=s.vdSuits(s.S.wx.raw),d1=s.VD.start;s.vdSet(s.VD.days[5]+12*36e5);const d2=s.VD.start;s.setRunways(['4R'],['4L']);const kept=s.VD.start===d2;s.vdRefresh();const d4=s.VD.start;s.setRunways(['4R'],['4L']);const same=s.VD.start===d4;s.S.fresh=false;const d3=s.VD.start;s.setRunways(['31R'],['31L']);return{a,b,same,moved:d1!==d0,kept,held:s.VD.start===d3,fit:s.vdFits(s.S.wx.raw),shown:(document.getElementById('vdfit')||{}).textContent}}")
    ok('picking a date starts on one that suits', R['a'], R); ok('other runways before play: picks again', R['b'] and R['moved'], R); ok('a day you chose yourself stays', R['kept'], R); ok('the same runways again: no new date', R['same'], R); ok('once started, the clock is left alone', R['held'], R); ok('and it says the wind is for the others', '4R' in R['fit'] and R['shown'] == R['fit'], R)
    ok('no errors on the page', not er, er); b.close()
print('weather:', 'FAILED' if bad else 'passed'); sys.exit(1 if bad else 0)
