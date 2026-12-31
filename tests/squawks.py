# Beacon codes: from the blocks of the center a flight departs from (FAA Order JO 7110.66H), never two alike, never a reserved one.      python3 squawks.py
from paths import *
from playwright.sync_api import sync_playwright
import sys
bad = []
def ok(name, x, got=''):
    print(('ok   ' if x else 'FAIL ') + name + ('' if x else f'  {got}')); bad.append(name) if not x else None
with sync_playwright() as p:
    b = p.chromium.launch(); g = b.new_page(); er = []; g.on('pageerror', lambda e: er.append(str(e)[:300])); g.goto(PAGE); g.wait_for_function('()=>window.__sim')
    many = lambda f, t, n=300: g.evaluate("([f,t,n])=>{const o=[];for(let i=0;i<n;i++){const x={};__sim.giveCode(x,f,t);o.push(x.beacon)}return o}", [f, t, n]); B = lambda L: {x[:2] for x in L}
    EXT = {'11', '15', '16', '17', '26', '27', '30', '33', '71'}
    L = many('KJFK', 'KLAX', 1000); n = sum(x[:2] in EXT for x in L) / 10; ok('Kennedy to Los Angeles: New York\'s external blocks, nearly always the primary ones', 88 < n < 98 and B(L) - EXT <= {'10', '22', '23', '40', '66', '67', '76', '77'}, [n, B(L)])
    ok('to Philadelphia, the same center: internal', B(many('KJFK', 'KPHL')) == {'42'}, B(many('KJFK', 'KPHL')))
    ok('from Boston', {'34', '35'} <= B(many('KBOS', 'KJFK')) <= {'34', '35', '13', '14', '20', '73', '24', '70'}, B(many('KBOS', 'KJFK'))); L = many('KDEN', 'KJFK'); ok('from Denver: a part of a block is kept to', all('2212' <= x <= '2235' for x in L if x[:2] == '22'), L)
    ok('from London, Cancun, Kingston', B(many('EGLL', 'KJFK')) == {'07', '24', '72'} and '61' in B(many('MMUN', 'KJFK')) and B(many('MKJP', 'KJFK')) == {'67'})
    ALL = sum((many(f, 'KJFK', 60) for f in g.evaluate("()=>Object.keys(__sim.BCN).map(z=>Object.keys(__sim.CENTER_OF).find(a=>__sim.CENTER_OF[a]===z))")), []); ok('four octal digits, never one ending in 00, 1200s, 75, 7601 to 7607, 7701 to 7707 or 7777', all(len(x) == 4 and set(x) <= set('01234567') and x[2:] != '00' and x[:2] not in ('12', '44', '50', '54', '61', '64', '75') and x[:3] not in ('760', '770') and x != '7777' for x in ALL), ALL)
    R = g.evaluate("()=>{const s=__sim,S=s.S;s.VOICE.on=false;S.paused=false;for(let i=0;i<3000;i++)s.step(0.5);S.paused=true;return S.targets.filter(t=>t.role==='arr'||t.role==='dep').map(t=>[t.cs,t.role,t.beacon,t.role==='dep'?t.dest:t.from,!!t.tow||t.phase==='parked'])}")
    fl = [r for r in R if r[2] != '2000']; ok(f'25 minutes of traffic: {len(fl)} flights with a code, all different', len(fl) > 6 and len({r[2] for r in fl}) == len(fl), R); ok('only a parked or towed aircraft is without one', all(r[4] for r in R if r[2] == '2000'), [r for r in R if r[2] == '2000'])
    dep = [r for r in fl if r[1] == 'dep']; ok('and every departure has a New York code', dep and all(r[2][:2] in EXT | {'10', '22', '23', '40', '66', '67', '76', '77', '42'} for r in dep), dep)
    ok('no errors on the page', not er, er); b.close()
print('squawks:', 'FAILED' if bad else 'passed'); sys.exit(1 if bad else 0)
