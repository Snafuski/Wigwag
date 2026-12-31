# What the weather does: braking reports only when it warrants them, and slightly longer or slower landings, taxiing and takeoffs.
from paths import *
from playwright.sync_api import sync_playwright
import sys
JS = r'''()=>{const s=__sim,S=s.S,out={};S.paused=true;s.VOICE.on=false;s.SLIP.next=1e12;s.OPT.slips=false;s.OPT.ops=s.OPT.tows=false;S.cfg.arrPerHr=S.cfg.depPerHr=0;s.setRunways(['31R'],['31L']);
 const W={dry:'KJFK 011251Z 31008KT 10SM FEW040 15/04 A3000',none:'',hot:'KJFK 011251Z 31008KT 10SM FEW040 35/20 A2990',windy:'KJFK 011251Z 31024KT 10SM FEW040 15/04 A2990',lrain:'KJFK 011251Z 31008KT 5SM -RA BKN020 15/14 A2990',rain:'KJFK 011251Z 31008KT 3SM RA BR BKN020 15/14 A2990',hrain:'KJFK 011251Z 31008KT 2SM +RA BR BKN020 15/14 A2990',warmsn:'KJFK 011251Z 31008KT 5SM -SN BKN020 04/01 A2990',lsnow:'KJFK 011251Z 31008KT 3SM -SN BKN020 M01/M02 A2990',snow:'KJFK 011251Z 31008KT 1SM SN BKN020 M01/M02 A2990',hsnow:'KJFK 011251Z 31008KT 1/2SM +SN VV008 M02/M03 A2990',fzra:'KJFK 011251Z 31008KT 3SM FZRA BKN020 M01/M02 A2990',rmk:'KJFK 011251Z 31008KT 10SM FEW040 15/04 A3000 RMK SNB20E45',vcsh:'KJFK 011251Z 31008KT 10SM VCSH FEW040 15/04 A3000',blsn:'KJFK 011251Z 31008KT 10SM FEW040 M05/M10 A3000'};
 for(const [k,raw] of Object.entries(W)){__seed(3);S.wx={raw,atis:'A'};S.targets=[];S.radio.length=0;s.IDS.msgs=[];for(const q in s.BRK.by)delete s.BRK.by[q];const p={...s.wxPerf()};s.OPT.crew=true;s.CREW.next=1e12;let roll=[],said=[],late=0;
  for(let n=0;n<8;n++){S.targets=[];while(!S.targets.length)s.spawnArrival();const t=S.targets[0];t.landClr=true;t.type='A320';t.heavy=false;t.cat='F';for(let i=0;i<6000&&!['clear','taxi'].includes(t.phase);i++)s.step(0.1);const e=s.RWYEND[t.rwy];if(!t.touch)late++;roll.push((t.pos[0]-e.thr[0])*e.dir[0]+(t.pos[1]-e.thr[1])*e.dir[1])}
  said=S.radio.filter(r=>/braking action/i.test(r.text)).map(r=>r.text);const d={type:'A320',cat:'F',rwy:'31L',phase:'lined',wt:0.5},R=s.rollOf(d);
  out[k]={p,far:Math.round(roll.reduce((a,b)=>a+b)/8),late,said,ids:s.IDS.msgs.map(m=>m.text).filter(x=>/BRAKING/.test(x)),ft:Math.round(R.ft),kt:Math.round(R.kt),app:Math.round(s.finalKt({rwy:'31R'},0)),stop:Math.round(s.stopFt(130,30)),taxi:+s.taxiMax({taxiKt:20,rampKt:5}).toFixed(1),adv:s.wxCat?(s.wxCat(raw)||{flags:[]}).flags:[]}}
 // asked, and asked for
 S.wx={raw:W.snow,atis:'A'};s.OPT.crew=false;S.targets=[];S.radio.length=0;while(!S.targets.length)s.spawnArrival();const t=S.targets[0];const run=f=>{for(let i=0;i<9000&&!f();i++)s.step(0.1)};run(()=>t.onTwr);s.hear(t.cs+' braking action medium reported by a Boeing 737');s.hear(t.cs+' runway 31 right cleared to land, report braking action');run(()=>['clear','taxi'].includes(t.phase));let m=0;run(()=>++m>100);out.ask=S.radio.filter(r=>r.from===t.cs).map(r=>r.text);
 S.wx={raw:W.dry,atis:'A'};S.targets=[];while(!S.targets.length)s.spawnArrival();const u=S.targets[0];u.landClr=true;run(()=>u.phase==='exit');s.hear(u.cs+' how was the braking');m=0;run(()=>++m>100);out.good=S.radio.filter(r=>r.from===u.cs).map(r=>r.text);return out}'''
with sync_playwright() as p:
    b = p.chromium.launch(); g = b.new_page(); er = []; g.on('pageerror', lambda e: er.append(str(e)[:300])); steady(g); o = g.evaluate(JS); b.close()
bad = 0
def ok(w, x, more=''):
    global bad
    if not x: bad += 1; print('WRONG:', w, str(more)[:700])
ok('no errors', not er, er); D = o['dry']
for k in ('dry', 'none', 'hot', 'windy', 'lrain', 'rain', 'warmsn', 'rmk', 'vcsh', 'blsn'): ok(f'{k}: no braking reports', not o[k]['said'] and not o[k]['ids'], o[k])
for k in ('hrain', 'lsnow', 'snow', 'hsnow', 'fzra'): ok(f'{k}: reported, not by everyone', 1 <= len(o[k]['said']) <= 6 and o[k]['ids'], o[k])
ok('no weather at all changes nothing', all(abs(o['none'][q] - D[q]) < 12 for q in ('ft', 'kt', 'app', 'stop', 'taxi')) and D['app'] == 132 and D['taxi'] == 20, [o['none'], D])
ok('hot: a longer takeoff, by 15 percent at most', 1.05 < o['hot']['ft'] / D['ft'] < 1.15, [o['hot']['ft'], D['ft']]); ok('cold: shorter', o['blsn']['ft'] < D['ft']); ok('wind on the nose: slower over the ground', 116 <= o['windy']['app'] < 128 and o['windy']['ft'] < D['ft'], o['windy'])
ok('stops in more room as it gets worse', D['stop'] < o['lrain']['stop'] < o['rain']['stop'] < o['hrain']['stop'] < o['hsnow']['stop'] < 1.45 * D['stop'], [o[k]['stop'] for k in o if 'stop' in o[k]]); ok('and taxis slower', D['taxi'] > o['rain']['taxi'] > o['snow']['taxi'] > 0.6 * D['taxi'], o['snow'])
ok('snow: off the runway further on, all of them off it', o['hsnow']['far'] >= D['far'] and not any(o[k]['late'] for k in W) if (W := [k for k in o if k not in ('ask', 'good')]) else 0, {k: o[k]['far'] for k in W})
ok('asked for on final: told on the way off', sum('raking action' in x for x in o['ask']) == 1 and any('let you know' in x or 'will do' in x for x in o['ask']), o['ask']); ok('asked when dry: good', any('action good' in x for x in o['good']), o['good'])
print({k: [o[k]['far'], o[k]['ft'], o[k]['app'], len(o[k]['said'])] for k in W}); print(o['snow']['said'], o['snow']['ids'][:1], o['ask']); print('slick:', 'FAILED' if bad else 'passed'); sys.exit(1 if bad else 0)
