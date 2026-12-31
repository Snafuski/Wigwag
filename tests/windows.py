# The two windows with everything there is to set, Simulation and Settings: worked with the mouse and keyboard as a person would.
#   python3 windows.py            the test
#   python3 windows.py FOLDER     and a picture of every tab in that folder
from paths import *
from playwright.sync_api import sync_playwright
import sys
bad = []; PIC = sys.argv[1] if len(sys.argv) > 1 else None
def ok(name, x, got=''):
    print(('ok   ' if x else 'FAIL ') + name + ('' if x else f'  {got}')); bad.append(name) if not x else None
# a stand-in for the desktop app, with vice, other controllers, MSFS and speech there to use
NATIVE = r'''(()=>{const no=()=>{},cb={};window.__cb=cb;window.__calls=[];const did=(n,r)=>async(...a)=>{__calls.push([n,...a]);return r;};
 window.asdexNative={app:'Wigwag',vice:{status:async()=>({state:'off'}),sessions:did('sessions',{ok:true,sessions:[{name:'Evening',scenario:'JFK 31s'}]}),onPrecip:no,launch:did('launch'),goAround:did('ga'),connect:did('connect',{ok:true}),disconnect:did('disconnect'),command:did('command',{ok:true}),onStatus:f=>cb.vice=f,onTraffic:f=>cb.traffic=f},
 mp:{host:did('host',{port:8055,code:'ABCD',addresses:[{address:'192.0.2.1'}]}),join:did('join',{}),stop:did('stop'),leave:no,send:no,tell:no,onIn:no,kick:no},msfs:{onStatus:f=>cb.msfs=f,start:did('msfs',{state:'looking'}),stop:did('msfsoff',{}),profile:async()=>({}),feed:no},
 wx:{enable:no,onUpdate:no},tts:async()=>({}),ttsStatus:async()=>({state:'ready'}),stt:{status:async()=>({state:'ready',model:'vice'}),install:no,hear:async()=>({text:''}),mic:async()=>true}}})()'''
DAYS = r'''()=>{const V=__sim.VD,d0=Date.UTC(2025,2,10,4);V.days=[0,1,2,3,4].map(i=>d0+i*864e5);V.metar=[];for(let h=0;h<120;h++)V.metar.push({t:(d0+h*36e5)/1000,raw:'KJFK 101651Z 31008KT 10SM FEW050 10/02 A3000'});V.loaded=true;V.where='a test'}'''
with sync_playwright() as p:
    b = p.chromium.launch(); er = []
    def page(w=1500, h=900, init='', scale=1):
        c = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=scale); g = c.new_page(); g.on('pageerror', lambda e: er.append(str(e)[:300]))
        if init: g.add_init_script(init)
        g.goto(PAGE); g.wait_for_function('()=>window.__sim'); g.evaluate("()=>{const s=__sim;s.VOICE.on=false}"); return g
    g = page(); tab = lambda w, k: g.click(f'#t-{w}-{k}'); S = lambda js: g.evaluate('()=>{const s=__sim,S=s.S;return ' + js + '}'); seg = lambda n, v: g.locator(f'[name={n}][value={v}]').check(force=True)
    ok('one button in the bar for each window', g.evaluate("()=>[...document.querySelectorAll('#top [data-a^=\"w:\"]')].map(b=>b.dataset.a)").count('w:sim') == 1 and not g.locator('#top [data-a="new"],#top [data-a="w:launch"],#top [data-a="w:scen"]').count())
    g.wait_for_timeout(1500); still = "!!S.paused&&!S.targets.length&&S.t===1"; ok('starts paused, with no aircraft', S(still) and g.get_attribute('#tpause', 'title') == 'Resume simulation' and 'Paused' in g.inner_text('#radio'), S('[S.paused,S.targets.length,S.t]'))
    S("s.setRunways(['4R'],['4L'])"); g.wait_for_timeout(500); ok('setting it up makes none', S(still)); g.click('#tpause'); g.wait_for_timeout(700); ok('play: they come, on the runways chosen by then', not S('S.paused') and S("S.targets.filter(t=>t.role==='dep'&&!t.tow).length>=2&&S.targets.some(t=>t.phase==='final')&&S.targets.filter(t=>t.phase==='final').every(t=>t.rwy==='4R')&&S.targets.filter(t=>t.role==='dep'&&!t.tow).every(t=>t.rwy==='4L')"), S("S.targets.map(t=>[t.role,t.phase,t.rwy])"))
    n = S('S.targets.length'); g.click('#tpause'); g.wait_for_timeout(300); g.click('#tpause'); g.wait_for_timeout(400); ok('pausing again later adds none of its own', S('S.targets.length') <= n + 1)
    g.click('[data-a="w:sim"]'); ok('opens on Traffic', g.is_visible('#cfgsel') and g.get_attribute('#t-sim-traffic', 'aria-selected') == 'true')
    # every control is on exactly one tab, and can be reached there
    ids = 'cfgsel arrset depset arr dep arrnow depnow simrate|newap newgo|scenpos sceninfo'.split('|'); seen = {}
    for k in ('traffic', 'date', 'real', 'session', 'info'):
        tab('sim', k); ok(f'{k}: only that tab shows', g.locator('#sim .tp:visible').count() == 1)
        for i in ' '.join(ids).split(): seen[i] = seen.get(i, 0) + g.is_visible('#' + i)
        ok(f'{k}: nothing wider than the window', g.evaluate("()=>{const b=document.querySelector('#sim .body');return b.scrollWidth<=b.clientWidth}"))
    ok('each control on one tab', all(v == 1 for v in seen.values()), seen)
    tab('sim', 'traffic'); g.select_option('#cfgsel', '2'); c = S('[S.cfg.arr,S.cfg.dep]'); on = g.evaluate("()=>['arr','dep'].map(k=>[...document.querySelectorAll(`[data-rw=${k}]:checked`)].map(x=>x.value))")
    ok('a runway setup sets the runways at once', c == on and all(c), [c, on]); off = next(x for x in ('4R', '13L', '22L') if x not in c[0]); g.locator(f'[data-rw=arr][value="{off}"]').check(force=True)
    ok('a runway of your own', off in S('S.cfg.arr') and g.input_value('#cfgsel') == '' and off in g.inner_text('#sim header span'), [S('S.cfg.arr'), g.input_value('#cfgsel')])
    n = S('S.targets.length'); g.click('#depnow'); ok('Launch one', S('S.targets.length') == n + 1); g.locator('#arr').fill('32'); ok('the rate', S('S.cfg.arrPerHr') == 32 and g.inner_text('#arrv') == '32')
    ok('one line for each side', g.evaluate("()=>['arr','dep'].every(k=>Math.abs(document.getElementById(k).getBoundingClientRect().top-document.getElementById(k+'now').getBoundingClientRect().top)<12)"))
    seg('arrmode', 'manual'); ok('Manual: the rate does not apply', S('S.cfg.arrAuto') is False and g.is_disabled('#arr') and g.is_enabled('#arrnow')); seg('arrmode', 'auto'); ok('and Automatic again', S('S.cfg.arrAuto') is True and g.is_enabled('#arr'))
    g.locator('#simrate').fill('4'); ok('speed', S('S.rate') == 4); g.locator('#simrate').fill('1')
    seg('pushmode', 'strip'); g.click('[data-a="w:strips"]'); ok('pushbacks by strip, and the board says so', S('s.OPT.stripPush') is True and 'BY STRIP' in g.inner_text('[data-push]')); g.click('[data-push]'); ok('set on the board, and the window says so', g.is_checked('[name=pushmode][value=auto]')); g.click('[data-a="w:strips"]')
    # date and weather
    tab('sim', 'date'); g.evaluate(DAYS); g.wait_for_timeout(1700); ok('on Now there is no date to set', g.is_visible('#vdrow') and not g.is_visible('#vdslide')); seg('vdclock', 'pick'); ok('a date and time I pick: date, time and calendar', all(g.is_visible(x) for x in ('#vdbtn', '#vdslide', '#vdcal')) and S('!!s.VD.start'))
    g.locator('#vdcal [data-a="vd:day"]:not(:disabled)').nth(1).click(); g.locator('#vdslide').fill('720'); t = g.inner_text('#vdtime'); ok('the time, New York and Zulu', '12:00' in t and 'New York' in t and '1600Z' in t, t); ok('the day', 'Mar 11' in g.inner_text('#vdbtn') or '03' in g.inner_text('#vdbtn'), g.inner_text('#vdbtn'))
    g.locator('#vdcal [data-a="vd:day"]:not(:disabled)').nth(2).focus(); g.wait_for_timeout(1700); ok('the calendar is not drawn anew under your hands', g.evaluate("()=>document.activeElement.dataset.a") == 'vd:day')
    g.click('#vdbtn'); ok('the calendar folds away', not g.is_visible('#vdcal')); g.click('#vdbtn'); ok('METAR of the day', '31008KT' in g.inner_text('#scenwx')); g.click('[data-a="vd:refresh"]'); ok('one that suits the runways', S('!!s.VD.start')); seg('vdclock', 'now'); ok('back to Now', not S('!!s.VD.start') and not g.is_visible('#vdslide'))
    tab('sim', 'real'); was = S("['crew','slips','tows','ops','cat2'].map(k=>!!s.OPT[k])"); [g.locator(f'[data-o={k}]').click() for k in ('crew', 'slips', 'tows', 'ops', 'cat2')]; ok('realism: all five', S("['crew','slips','tows','ops','cat2'].map(k=>!!s.OPT[k])") == [not x for x in was])
    tab('sim', 'session'); r = S('[S.cfg.arr,S.cfg.dep]'); g.click('#newgo'); g.wait_for_timeout(800); ok('Start fresh keeps your runways, clears the scope and waits, paused', S('[S.cfg.arr,S.cfg.dep]') == r and S('S.paused&&!S.targets.length')); g.click('#tpause'); g.wait_for_timeout(500); ok('and play sets it going', S('!S.paused&&S.targets.length>=2')); ok('and the window stays', g.is_visible('#newgo')); ok('no desktop app: said so', g.is_visible('#novice') and not g.is_visible('#vicebox'))
    # keyboard, and what is remembered
    g.focus('#t-sim-session'); g.keyboard.press('ArrowRight'); ok('arrow keys go along the tabs', g.is_visible('#scenpos') and g.evaluate("()=>document.activeElement.id") == 't-sim-info'); g.keyboard.press('Escape')
    g.click('[data-x=sim]'); ok('closes', not g.is_visible('#sim')); g.keyboard.press('Control+d'); ok('Ctrl+D opens Settings', g.is_visible('#setg'))
    for k in ('speak', 'voices', 'display'): tab('setg', k); ok(f'{k}: fits across', g.evaluate("()=>{const b=document.querySelector('#setg .body');return b.scrollWidth<=b.clientWidth}"))
    g.select_option('#aidsel', 'a380'); ok('taxi chart, with what goes with it', S('s.OPT.aid') == 'a380' and g.is_visible('#aidmore')); g.select_option('#aidsel', ''); ok('none', S('s.OPT.aid') == '' and not g.is_visible('#aidmore')); g.click('[data-a="w:stand"]'); ok('the stand editor', g.is_visible('#stand'))
    g.reload(); g.wait_for_function('()=>window.__sim'); ok('comes back on the same tab', g.is_visible('#aidsel'))
    g.evaluate("()=>{const s=__sim;s.OPT.win={launch:{open:true,x:200,y:80},scen:{open:true}};localStorage.setItem(Object.keys(localStorage).find(k=>{try{return JSON.parse(localStorage[k]).win}catch(e){}}),JSON.stringify(s.OPT))}"); g.reload(); g.wait_for_function('()=>window.__sim'); ok('left open in the version before: Simulation, in its place', g.is_visible('#sim') and abs(g.locator('#sim').bounding_box()['x'] - 200) < 3)
    # small screens
    for w, h in ((1280, 720), (1024, 600)):
        g.set_viewport_size({'width': w, 'height': h}); x = g.locator('#sim').bounding_box(); ok(f'{w} x {h}: opens whole on the screen', x['x'] + x['width'] <= w and x['height'] <= h - 38, x)
    # the desktop app
    g = page(init=NATIVE); g.click('[data-a="w:sim"]'); tab('sim', 'session'); L = [' '.join(g.inner_text(f'#{x} summary').split()) for x in ('vicebox', 'mpbox', 'msfsbox')]; ok('three things to connect to, closed, each with how it stands', L == ['A vice session not connected', 'Other controllers working alone', 'Tower view in MSFS 2024 off'] and not g.is_visible('#vicego'), L); ok('the live METAR switch', g.evaluate("()=>document.getElementById('livewxopt').style.display") == '')
    g.click('#vicebox summary'); g.fill('#vicehost', 'localhost'); g.click('#vicefind'); g.wait_for_timeout(100); ok('vice: sessions found', 'Evening' in g.inner_text('#vicesess')); g.focus('#viceinit'); g.keyboard.press('Control+a'); g.keyboard.type('AB'); ok('typing stays in the box', g.input_value('#viceinit') == 'AB' and 'AB' not in S("String(s.preview||'')"))
    g.click('#vicego'); g.wait_for_timeout(100); ok('and connects', g.evaluate("()=>__calls.some(c=>c[0]==='connect'&&c[1].session==='Evening')"))
    g.evaluate("()=>__cb.vice({state:'connected',info:{session:'Evening',scenario:'JFK 31s',tcw:'TWR',arr:['31R'],dep:['31L'],departures:'vice',privileged:true}})"); g.wait_for_timeout(200); ok('signed on: said on the line', 'connected to Evening' in g.inner_text('#vicestate')); tab('sim', 'traffic'); ok('and what vice sets cannot be set here', all(g.is_disabled(x) for x in ('#cfgsel', '#arr', '#dep', '#arrnow', '#depnow', '#simrate')), [x for x in ('#cfgsel', '#arr', '#dep', '#arrnow', '#depnow', '#simrate') if not g.is_disabled(x)])
    g.evaluate("()=>__cb.traffic({seq:1,paused:false,rate:1,planes:[],aircraft:[],tracks:[],arrivals:[]})"); ok('vice sets the pause while joined', not S('S.paused')); g.evaluate("()=>document.getElementById('newgo').click()"); g.evaluate("()=>__cb.traffic({seq:2,paused:false,rate:1,planes:[],aircraft:[],tracks:[],arrivals:[]})"); ok('started fresh: a last word from vice does not set it going', S('S.paused&&!S.targets.length'))
    g.evaluate("()=>__cb.vice({state:'off'})"); g.wait_for_timeout(200); ok('signed off: yours again', g.is_enabled('#cfgsel') and g.is_enabled('#arr')); tab('sim', 'session'); g.click('#mpbox summary'); g.click('#mphost'); g.wait_for_timeout(200); ok('hosting', 'ABCD' in g.inner_text('#mpmsg') and 'hosting' in g.inner_text('#mpstate')); g.click('#mphost'); g.wait_for_timeout(100); ok('and not', g.inner_text('#mpstate') == 'working alone')
    g.click('#msfsbox summary'); g.click('#msfsgo'); g.wait_for_timeout(200); ok('MSFS', g.inner_text('#msfsstate') == 'connected', g.inner_text('#msfsstate')); g.click('#msfsgo'); g.wait_for_timeout(100); ok('MSFS off', g.inner_text('#msfsstate') == 'off')
    # out of the main window
    g = page(init='window.__popTest=true'); g.click('[data-a="w:sim"]')
    with g.expect_popup() as q: g.click('[data-pop=sim]')
    q = q.value; q.wait_for_selector('#cfgsel'); q.click('#t-sim-date'); q.click('#t-sim-traffic'); q.select_option('#cfgsel', '3'); ok('a window of its own: tabs and runways work', g.evaluate("()=>{const c=__sim.S.cfg;return c.arr.length&&c.dep.length}") and q.input_value('#cfgsel') == '3')
    if PIC:
        import os; os.makedirs(PIC, exist_ok=True); g = page(scale=2, init=NATIVE); g.evaluate(DAYS); g.click('[data-a="w:sim"]')
        for w, K in (('sim', 'traffic date real session info'), ('setg', 'speak voices display')):
            for k in K.split():
                g.click(f'#t-{w}-{k}')
                if k == 'date': g.locator('[name=vdclock][value=pick]').check(force=True); g.wait_for_timeout(200)
                g.locator('#' + w).screenshot(path=f'{PIC}/{w}-{k}.png')
            if w == 'sim':
                g.click('#t-sim-session')
                for x in ('vicebox', 'mpbox', 'msfsbox'): g.click(f'#{x} summary'); g.locator(f'#{x}').screenshot(path=f'{PIC}/open-{x}.png'); g.click(f'#{x} summary')
            g.click(f'[data-x={w}]'); g.click('[data-a="w:setg"]') if w == 'sim' else None
        g.click('[data-a="w:sim"]'); g.click('#t-sim-traffic'); g.screenshot(path=f'{PIC}/whole.png')
    ok('no errors on the page', not er, er); b.close()
print('windows:', 'FAILED' if bad else 'passed'); sys.exit(1 if bad else 0)
