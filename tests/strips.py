# The flight strip board, worked with the mouse and keyboard as a person would, and the radar window after the page starts again.
from paths import *
from playwright.sync_api import sync_playwright
import sys
bad = []
def ok(name, x, got=''):
    print(('ok   ' if x else 'FAIL ') + name + ('' if x else f'  {got}')); bad.append(name) if not x else None
SETUP = r'''()=>{const s=__sim,S=s.S;S.paused=true;s.VOICE.on=false;s.OPT.crew=false;S.cfg.arrAuto=S.cfg.depAuto=false;s.setRunways(['31R'],['31L']);S.targets=[];
 for(let i=0;i<5;i++)document.getElementById('depnow').click();for(let i=0;i<3;i++)document.getElementById('arrnow').click();for(let i=0;i<20;i++)s.step(0.1);s.radarSweep();s.vsScan();s.renderStrips(true)}'''
with sync_playwright() as p:
    b = p.chromium.launch(); cx = b.new_context(viewport={'width': 1500, 'height': 900}); g = cx.new_page(); er = []; g.on('pageerror', lambda e: er.append(str(e)[:300]))
    g.goto(PAGE); g.wait_for_function('()=>window.__sim'); g.click('[data-a="w:strips"]'); g.evaluate(SETUP)
    B = lambda k: g.evaluate("k=>__sim.VS.strips.filter(s=>s.bay===k&&s.kind!=='div').map(s=>s.cs)", k)
    F = lambda cs, k: f'.fs[data-id="{g.evaluate("c=>__sim.VS.strips.find(s=>s.cs===c).id", cs)}"] [data-an="{k}"]'
    T = lambda cs, js: g.evaluate("([c,j])=>{const s=__sim,t=s.S.targets.find(x=>x.cs===c);const r=(new Function('t','s',j))(t,s);s.vsScan();s.renderStrips(true);return r}", [cs, js])
    def drag(a, to, dy=0):
        x = g.locator(a).bounding_box(); y = g.locator(to).bounding_box(); g.mouse.move(x['x'] + 8, x['y'] + 6); g.mouse.down(); g.mouse.move(x['x'] + 30, x['y'] + 20); g.mouse.move(y['x'] + 60, y['y'] + dy, steps=4); g.mouse.up()
    def write(cs, k, v, key='Enter'):
        g.locator(F(cs, k)).click(); g.keyboard.type(v); g.keyboard.press(key)
    heads = g.locator('.vsbay h4 span').all_inner_texts(); ok('bays: ramp, taxi, EDCT hold and each runway', [h.split(' (')[0] for h in heads] == ['RAMP / CLEARANCE', 'TAXI', 'EDCT HOLD', 'RUNWAY 31L DEPARTURES', 'RUNWAY 31R ARRIVALS'], heads)
    ok('departures start with the ramp, arrivals on their runway', len(B('RAMP')) == 5 and len(B('R:31R')) >= 1, [B('RAMP'), B('R:31R')])
    r = B('RAMP'); drag(F(r[4], 'acid'), F(r[0], 'acid'), -4); ok('drag to the top of the bay', B('RAMP') == [r[4]] + r[:4], B('RAMP'))
    g.click('[data-undo]'); ok('undo puts it back', B('RAMP') == r, B('RAMP'))
    drag(F(r[1], 'route'), '.fslist[data-bay="R:31L"]', 100); ok('drag to another bay, taking hold of a field', B('R:31L') == [r[1]] and not g.locator('.fs input').count(), B('R:31L'))
    keys = ['acid', 'cid', 'eq', 'sq', 'from', 'to', 'alt', 'hdg', 'spd', 'sid', 'rwy', 'gate', 'time', 'route', 'rmk']; g.locator(F(r[2], 'acid')).click(); got = []
    for _ in range(16): got.append(g.evaluate("()=>document.activeElement.parentNode.dataset.an")); g.keyboard.type('X1'); g.keyboard.press('Tab')
    g.keyboard.press('Escape'); w = g.evaluate("c=>__sim.VS.strips.find(s=>s.cs===c).w", r[2]); ok('every field can be written in, by Tab', all(w.get(k) == 'X1' for k in keys + ['edct']) and len(set(got)) == 16, [got, w])
    a = B('R:31R')[0]; g.locator(F(a, 'exit')).click(); g.keyboard.type('JX'); g.keyboard.press('Escape'); ok('Esc leaves it as it was', not g.evaluate("c=>__sim.VS.strips.find(s=>s.cs===c).w.exit", a))
    write(a, 'hdg', '310'); ok('what you wrote stays', (g.wait_for_timeout(2500), g.inner_text(F(a, 'hdg')))[1] == '310'); g.locator(F(a, 'hdg')).click(); g.keyboard.press('Delete'); g.keyboard.press('Enter'); ok('and goes when cleared, back to its own', g.inner_text(F(a, 'hdg')) in ('313', '314'), g.inner_text(F(a, 'hdg')))
    x = g.evaluate("()=>__sim.VS.strips.filter(s=>s.kind!=='div').map(s=>[s.cs,s.kind,s.f.alt,s.f.hdg,s.f.spd,'via' in s.f])"); ok('altitude, heading and speed are filled in, no taxi route', all(q[2] and q[3] and q[4] and not q[5] for q in x), x); print('    ', x[:4])
    T(r[4], "t.twrHdg={h:290,turn:''}"); ok('a heading you give a departure goes on its strip', g.inner_text(F(r[4], 'hdg')) == '290'); T(r[4], "t.twrHdg=null")
    write(r[3], 'edct', '+30'); rel = g.evaluate("c=>__sim.IDS.rel.find(x=>x.cs===c&&x.edct)", r[3]); ok('an EDCT goes in the releases and the strip to EDCT Hold', bool(rel) and r[3] in B('EDCT'), [rel, B('EDCT')])
    T(r[3], "s.IDS.rel.find(x=>x.cs===t.cs).t.at=Date.now()+60e3"); ok('and on again when its window opens', r[3] in B('RAMP'), B('EDCT')); g.click('[data-undo]'); ok('undo takes the release back', not g.evaluate("c=>__sim.IDS.rel.some(x=>x.cs===c)", r[3]))
    T(r[0], "t.phase='taxi';t.wait={until:Infinity,z:'2359',at:+Date.now()+40*60e3}"); ok('a crew with a wheels up time goes there by itself', r[0] in B('EDCT'), B('EDCT')); T(r[0], "t.wait=null"); ok('and to Taxi after it', r[0] in B('TAXI'), B('TAXI'))
    T(r[0], "t.goBack=true"); T(r[1], "t.wait={until:s.S.t+600}"); ok('no strip says by itself what its aircraft is doing', g.locator('.fr i').count() == 0 and all(x.strip().isdigit() for x in g.locator('.fs:not(.div) .fr').all_inner_texts()), g.locator('.fr').all_inner_texts()); T(r[1], "t.wait=null"); T(r[0], "t.goBack=false;t.phase='holding'"); ok('at the runway: on to its bay', r[0] in B('R:31L'), B('R:31L'))
    drag(F(r[4], 'acid'), '.fslist[data-bay="EDCT"]', 60); g.wait_for_timeout(100); ok('put in EDCT Hold by hand: asks for the time', g.evaluate("()=>(document.activeElement.parentNode.dataset||{}).an") == 'edct'); g.keyboard.press('Escape'); T(r[4], "t.phase='ready'"); ok('and stays there', r[4] in B('EDCT'), B('EDCT'))
    drag(F(r[4], 'acid'), '.fslist[data-bay="TAXI"]', 60); g.wait_for_timeout(1300); ok('until you move it', r[4] in B('TAXI'), B('TAXI'))
    g.locator(F(r[4], 'acid')).click(button='right'); g.click('#vsmenu >> text=Remove'); g.wait_for_timeout(1500); ok('Remove is for good', r[4] not in g.evaluate("()=>__sim.VS.strips.map(s=>s.cs)")); g.click('[data-undo]'); ok('unless undone', r[4] in B('TAXI'))
    g.click('[data-add="TAXI"]'); g.click('#vsmenu >> text=divider'); g.keyboard.type('Via Bravo'); g.keyboard.press('Enter'); ok('a divider', g.locator('.fs.div', has_text='Via Bravo').count() == 1)
    g.click('[data-add="TAXI"]'); g.click('#vsmenu >> text=blank'); g.keyboard.type('N1'); g.keyboard.press('Enter'); ok('a blank strip', g.locator('.fs.blank [data-an=acid]').inner_text() == 'N1')
    g.evaluate("()=>{__sim.setRunways(['22L'],['22R']);__sim.vsScan();__sim.renderStrips(true)}"); heads = g.locator('.vsbay h4 span').all_inner_texts(); ok('new runways, new bays; an old one while it has strips', any('22R DEPARTURES' in h for h in heads) and any('22L ARRIVALS' in h for h in heads) and any(h.startswith('RUNWAY 31R (') for h in heads), heads)
    g.set_viewport_size({'width': 700, 'height': 700}); g.wait_for_timeout(200); x = g.locator('#strips').bounding_box(); ok('whole on a small screen', x['x'] >= 0 and x['x'] + x['width'] <= 700 and x['y'] + x['height'] <= 701, x); g.set_viewport_size({'width': 1500, 'height': 900})
    paper = g.evaluate("()=>__sim.vsPaper().map(s=>s.bay)"); ok('the tower cab has every strip', len(paper) == g.evaluate("()=>__sim.VS.strips.length") and set(paper) <= {'CD', 'GC', 'LC'}, paper)
    # pushbacks by strip: a page that starts again, its departures ready to push at once
    g.evaluate(SETUP); RDY = "()=>{const s=__sim;for(const t of s.S.targets)if(t.phase==='atgate'&&!(t.gate||{}).pushOntoTwy){t.tagged=true;t.tagAt=null;t.rampPushAt=s.S.t}}"; RUN = "n=>{const s=__sim;for(let i=0;i<n*10;i++){s.step(0.1);if(i%10===0)s.vsScan()}s.renderStrips(true)}"; PH = lambda c: g.evaluate("c=>(__sim.S.targets.find(t=>t.cs===c)||{}).phase", c)
    LET = lambda c: PH(c) != 'atgate' or not g.evaluate("c=>__sim.vsHeld(__sim.S.targets.find(t=>t.cs===c))", c)      # pushing, or ramp has only the alley to wait for
    RD = "c=>{const t=__sim.S.targets.find(x=>x.cs===c);return !(t.gate||{}).pushOntoTwy}"; g.click('[data-push]'); r = [c for c in B('RAMP') if g.evaluate(RD, c)]; g.evaluate(RDY); g.evaluate(RUN, 200)
    ok('by strip: all wait at the gate', len(r) >= 3 and all(PH(c) == 'atgate' and not LET(c) for c in r), [r, [PH(c) for c in r]])
    drag(F(r[0], 'acid'), '.fslist[data-bay="TAXI"]', 60); ok('dragged to Taxi: let go', LET(r[0])); g.click('[data-undo]'); ok('undo: it waits again', not LET(r[0]))
    drag(F(r[0], 'acid'), '.fslist[data-bay="TAXI"]', 60); g.evaluate(RUN, 60); ok('it pushes, its strip stays in Taxi, the rest wait', LET(r[0]) and r[0] in B('TAXI') and all(PH(c) == 'atgate' for c in r[1:]), [PH(c) for c in r])
    drag(F(r[1], 'acid'), '.fslist[data-bay="TAXI"]', 60); drag(F(r[1], 'acid'), '.fslist[data-bay="RAMP"]', 60); g.evaluate(RUN, 60); ok('dragged back: it waits', PH(r[1]) == 'atgate', PH(r[1]))
    g.click('[data-push]'); g.locator(F(r[2], 'acid')).click(button='right'); g.click('#vsmenu >> text=Hold at the gate'); g.evaluate(RUN, 600); ok('back on auto: ramp pushes them, all but one held by itself', any(PH(c) != 'atgate' for c in r) and LET(r[1]) and PH(r[2]) == 'atgate' and not LET(r[2]), [PH(c) for c in r])
    g.locator(F(r[2], 'acid')).click(button='right'); g.click('#vsmenu >> text=Let it push'); g.evaluate(RUN, 400); ok('until it is let go', LET(r[2]), PH(r[2]))
    # the radar: left open, and the page starts again, as it does on another airport or an edited scenario
    g.click('[data-a="w:strips"]'); g.click('[data-a="w:rdr"]'); R = "()=>__sim.RDR_UI.tracks.size"; A = "()=>__sim.S.targets.some(t=>t.alt>100&&t.phase==='final')"
    g.evaluate("()=>{__sim.S.cfg.arrAuto=__sim.S.cfg.depAuto=true}")
    for n in (2, 4): g.click('[data-a="w:sim"]'); g.click('#t-sim-traffic'); g.select_option('#cfgsel', str(n)); g.click('#t-sim-session'); g.click('#newgo'); g.click('[data-x=sim]'); g.click('#tpause'); g.wait_for_timeout(2500); ok(f'radar: aircraft after a new simulation ({n})', g.evaluate(A) and g.evaluate(R))
    g.reload(); g.wait_for_function('()=>window.__sim'); g.click('#tpause'); g.wait_for_timeout(3000); ok('radar: aircraft after the page starts again', g.evaluate(A) and g.evaluate(R)); ok('no errors on the page', not er, er); b.close()
print('strips:', 'FAILED' if bad else 'passed'); sys.exit(1 if bad else 0)
