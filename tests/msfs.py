# The MSFS version of the airport is a switch, off until it is ticked: Terminal 7 open and no Terminal 6 with it on, and the choice is kept.
import os, pathlib
from playwright.sync_api import sync_playwright
from paths import *
from both import both_page
PG = both_page(); URL = pathlib.Path(PG).as_uri()
bad = []
def ok(c, what, got=''):
    if not c: bad.append((what, got))
ST = '''()=>{const s=__sim,o=[...document.querySelectorAll('#newap option')].map(x=>x.value);const T=new Set(s.G&&s.AP?s.AP.gates.map(g=>g.term):[]);return {o,on:document.getElementById('msfsver').checked,row:document.getElementById('msfsverrow').style.display,go:document.getElementById('newgo').textContent,t6:T.has('T6'),t7:T.has('T7'),n:T.size,open:(localStorage.getItem('wigwag.msfsVersion')||''),apt:localStorage.getItem('wigwag.airport')}}'''
with sync_playwright() as p:
    b = p.chromium.launch(); c = b.new_context(); g = c.new_page(); errs = []; g.on('pageerror', lambda e: errs.append(str(e))); steady(g, URL)
    r = g.evaluate(ST); print(r); ok(not r['on'], 'off to begin with', r); ok(r['o'] == ['KJFK'], 'one Kennedy in the list', r['o']); ok(r['n'] == 0 or r['t6'], 'Terminal 6 is there', r); ok(r['row'] == '', 'the switch shows', r)
    tick = lambda on: g.evaluate("on=>{const x=document.getElementById('msfsver');x.checked=on;x.onchange()}", on)
    def press():
        with g.expect_navigation(): g.evaluate("()=>document.getElementById('newgo').click()")
        g.wait_for_function('()=>window.__sim', polling=100)
    tick(True); ok(g.evaluate(ST)['go'] == 'Open the MSFS version', 'button', g.evaluate(ST)['go'])
    press(); r = g.evaluate(ST); print(r); ok(r['on'] and r['open'] == '1' and r['apt'] == 'KJFK', 'on after opening it', r); ok(r['n'] == 0 or (r['t7'] and not r['t6']), 'Terminal 7 and no 6', r); ok(r['o'] == ['KJFK'], 'still one in the list', r['o'])
    g.reload(); g.wait_for_function('()=>window.__sim', polling=100); r = g.evaluate(ST); ok(r['on'], 'kept', r)
    tick(False); ok(g.evaluate(ST)['go'] == 'Open the regular version', 'button back', g.evaluate(ST)['go']); press(); r = g.evaluate(ST); print(r); ok(not r['on'] and (r['n'] == 0 or r['t6']), 'off again', r)
    # what an older version kept
    g.evaluate("()=>{localStorage.removeItem('wigwag.msfsVersion');localStorage.setItem('wigwag.airport','KJFK-MSFS')}"); g.reload(); g.wait_for_function('()=>window.__sim', polling=100); r = g.evaluate(ST); ok(not r['on'] and (r['n'] == 0 or r['t6']), 'an old choice of it does not switch it on', r)
    ok(r['n'] > 0, 'terminals could be read', r)
    b.close()
os.remove(PG)
for x in bad: print('BAD', *x)
print('page errors', errs[:3]); print('msfs:', 'right' if not bad else f'{len(bad)} wrong'); raise SystemExit(1 if bad or errs else 0)
