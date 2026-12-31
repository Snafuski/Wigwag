# The day's real traffic, shown as a graph with the calendar: it counts what the schedule holds, follows the day and the time, and sets them.
from paths import *
from playwright.sync_api import sync_playwright
import sys
bad = []; er = []
def ok(name, x, got=''):
    print(('ok   ' if x else 'FAIL ') + name + ('' if x else f'  {got}')); bad.append(name) if not x else None
# weather for ten days round the clock change of March 8 2026; flights every 4 minutes from 6 am to 10 pm New York time, twice as many from 3 to 5 pm; none at all on the 10th
DATA = r'''()=>{const s=__sim,V=s.VD,d0=Date.UTC(2026,2,4,5);s.VOICE.on=false;V.metar=[];V.days=[];V.flights=[];V.loaded=true;V.where='a test';
 const at=(d,h,m)=>Date.UTC(2026,2,d,h+(d>8||(d===8&&h>=3)?4:5),m);
 for(let h=0;h<240;h++)V.metar.push({t:(d0+h*36e5)/1000,raw:'KJFK 101651Z 31008KT 10SM FEW050 10/02 A3000'});
 for(let d=4;d<13;d++){V.days.push(at(d,0,0));if(d===10)continue;for(let m=360,i=0;m<1320;m+=(m>=900&&m<1020)?2:4,i++)V.flights.push({d,m,i})}
 V.flights=V.flights.map(f=>({t:at(f.d,Math.floor(f.m/60),f.m%60),cs:'DAL'+(100+f.i),other:'KBOS',type:'B738',dep:f.i%3===0})).sort((a,b)=>a.t-b.t)}'''
with sync_playwright() as p:
    b = p.chromium.launch(); g = b.new_page(viewport={'width': 1500, 'height': 900}); g.on('pageerror', lambda e: er.append(str(e)[:300]))
    g.goto(PAGE); g.wait_for_function('()=>window.__sim'); g.evaluate(DATA)
    T = lambda i: g.inner_text('#' + i); J = lambda js: g.evaluate('()=>{const V=__sim.VD;return ' + js + '}')
    day = lambda d: g.locator('#vdcal [data-a="vd:day"]', has_text=str(d)).filter(has_not_text='1' if d < 10 else 'x').first.click()
    g.click('[data-a="w:sim"]'); g.click('#t-sim-date'); g.locator('[name=vdclock][value=pick]').check(force=True); day(5); g.locator('#vdslide').fill('900')
    n = J("[0,1].map(k=>V.flights.filter(f=>new Date(f.t-5*36e5).getUTCDate()===5&&+f.dep===k).length)")
    ok("the day's totals", T('vdka') == f'{n[0]} arrivals' and T('vdkd') == f'{n[1]} departures' and 'Thursday, March 5' in T('vddayt'), [n, T('vdka'), T('vdkd'), T('vddayt')])
    ok('the next two hours: 60 flights, 2 of 3 arriving', '15:00: 40 arrivals, 20 departures' in T('vdnext'), T('vdnext'))
    ok('and the totals when pointing at a day', g.get_attribute('#vdcal .sel', 'title') == f'{n[0]} arrivals, {n[1]} departures', g.get_attribute('#vdcal .sel', 'title'))
    box = g.locator('#vdplot').bounding_box(); X = lambda h, mins=1440: box['x'] + box['width'] * (h * 60 + 1) / mins; Y = box['y'] + 60
    g.mouse.move(X(16), Y); ok('pointing: the time and the rate, 30 flights an hour', '16:0' in T('vdtip') and '20 in, 10 out an hour' in T('vdtip') and 'Next 15 min:' in T('vdtip'), T('vdtip'))
    g.mouse.move(X(3), Y); ok('nothing in the night', '0 in, 0 out an hour' in T('vdtip'), T('vdtip'))
    g.mouse.click(X(9), Y); ok('a click sets the time', T('vdtime').startswith('09:00') and '2026-03-05' in T('vdbtn'), [T('vdtime'), T('vdbtn')])
    g.mouse.move(5, 5); ok('and the box goes away', not g.is_visible('#vdtip'))
    ok('the band is at that time', abs(g.evaluate("()=>{const p=document.getElementById('vdplot').getBoundingClientRect(),w=document.getElementById('vdwin').getBoundingClientRect();return (w.left-p.left)/p.width*24}") - 9) < .05)
    day(8); g.mouse.click(X(11, 1380), Y); ok('the 23 hour day: noon is noon', T('vdtime').startswith('12:0') and 'March 8' in T('vddayt'), [T('vdtime'), T('vddayt')])
    ok('its last flights are counted', g.inner_text('#vdka').split()[0] == str(n[0]), T('vdka'))
    day(10); ok('a day with none says so', 'no Kennedy flights for Tuesday, March 10' in T('vddayt') and not g.is_visible('#vdplot') and not g.is_visible('#vduse') and T('vdnext') == '', T('vddayt'))
    day(11); ok('and the next one is there again', g.is_visible('#vdplot') and g.is_visible('#vduse')); g.click('#vduse')
    ok('Fly these flights', J('V.traffic') == 'hist' and not g.is_visible('#vduse')); g.click('#t-sim-traffic'); ok('and Traffic agrees', g.is_checked('[name=vdsrc][value=hist]'))
    g.click('#t-sim-date'); J('(V.flights=null,0)'); day(6); ok('no flights file: said so', 'start vice once' in T('vddayt') and not g.is_visible('#vdplot'), T('vddayt'))
    ok('nothing wider than the window', g.evaluate("()=>{const b=document.querySelector('#sim .body');return b.scrollWidth<=b.clientWidth}")); g.set_viewport_size({'width': 1280, 'height': 640}); ok('fits a low screen', g.evaluate("()=>document.getElementById('sim').offsetHeight<=600"))
    b.close()
print('page errors', er); print('FAILED: ' + '; '.join(bad) if bad else 'all right'); sys.exit(bool(bad or er))
