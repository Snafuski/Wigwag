# Delays, ground stops and gate holds: what is understood, what the crew says, and that an aircraft told to hold does not push until it is let go.
import sys
from paths import *
from playwright.sync_api import sync_playwright
P = {  # said: understood as, [answer at a gate ground pushes from]
 'hold push': ['HP PUSH', 'Holding at the gate'], 'hold your push': ['HP PUSH', 'Holding at the gate'], 'hold the pushback': ['HP PUSH', 'Holding at the gate'], 'hold off on the push': ['HP PUSH', 'Holding at the gate'],
 'do not push': ['HP PUSH', 'Holding at the gate'], "don't push": ['HP PUSH', 'Holding at the gate'], 'do not push yet': ['HP PUSH', 'Holding at the gate'], 'negative push': ['HP PUSH', 'Holding at the gate'], 'delay your push': ['HP PUSH', 'Holding at the gate'],
 'push not approved': ['HP PUSH', 'Holding at the gate'], 'unable push at this time': ['HP PUSH', 'Holding at the gate'], 'hold position': ['HP', 'Holding at the gate'], 'hold at the gate': ['HP', 'Holding at the gate'],
 'standby for pushback': ['STBY', 'Standing by'], 'stand by for push': ['STBY', 'Standing by'], 'standby push': ['STBY', 'Standing by'],
 'expect push in one five minutes': ['DLY PUSH 15 -', 'Expecting our push in 15 minutes'],
 'push approved': ['PUSH', 'Push approved'], 'push back approved tail east': ['PUSH E', 'Push approved, tail'], 'no delay push approved': ['EXP;PUSH', 'Without delay, push approved'],
 'ground delay program in effect': ['DLY GDP - -', 'Copy the ground delay, standing by for our time'], 'ground delay in effect': ['DLY GDP - -', 'Copy the ground delay, standing by for our time'],
 'ground delay program in effect expect departure clearance time one niner four five': ['EDCT 1945', '1945 for wheels up'], 'wheels up time one niner four five': ['EDCT 1945', '1945 for wheels up'], 'wheels up at 1945': ['EDCT 1945', '1945 for wheels up'],
 'you have a 1945 release time': ['EDCT 1945', '1945 for wheels up'], 'expect departure clearance time 1945': ['EDCT 1945', '1945 for wheels up'],
 'ground stop': ['DLY GS - - HOLD', 'Copy the ground stop, holding at the gate'], 'hold position ground stop in effect for boston': ['DLY GS - - HOLD', 'Copy the ground stop, holding at the gate'], "there's a ground stop for your destination": ['DLY GS - - HOLD', 'Copy the ground stop, holding at the gate'],
 'ground stop in effect expect further information at 2130': ['DLY GS - 2130 HOLD', "Copy the ground stop, we'll expect an update at 2130, holding at the gate"],
 'the ground stop has been cancelled': ['REL', 'Released'], 'the ground stop is lifted released for departure': ['REL', 'Released'],
 'gate hold in effect expect a thirty minute delay': ['DLY GATE 30 - HOLD', 'Copy the gate hold, expecting a 30 minute delay, holding at the gate'],
 'hold for release': ['DLY REL - -', 'Holding for release'], 'hold for release expect three zero minute departure delay': ['DLY REL 30 -', 'Holding for release, expecting a 30 minute delay'],
 'expect a one five minute delay': ['DLY - 15 -', 'Copy the 15 minute delay'], 'expect a 30 to 45 minute delay due to traffic': ['DLY - 30-45 -', 'Copy the 30 to 45 minute delay'], 'expect an hour delay': ['DLY - 60 -', 'Copy the 1 hour delay'], 'delay is two hours': ['DLY - 120 -', 'Copy the 2 hour delay'],
 'hold position expect one five minute delay': ['HP;DLY - 15 -', 'Holding at the gate, copy the 15 minute delay'], 'released for departure': ['REL', 'Released'] }
JS = r'''(P)=>{const s=__sim,S=s.S,o={say:[]};S.paused=true;s.VOICE.on=false;s.OPT.crew=s.OPT.slips=s.OPT.ops=s.OPT.tows=false;s.SLIP.next=1e12;S.cfg.arrPerHr=S.cfg.depPerHr=0;s.setRunways(['31R'],['31L']);s.FLW.list=[];s.FLW.next=1e12;
 const mk=(twy,cs)=>{S.targets=[];for(let i=0;i<4000;i++){s.spawnDeparture();const t=S.targets[S.targets.length-1];if(t&&t.gate&&!t.heavy&&!!t.gate.pushOntoTwy===twy){S.targets=[t];t.cs=cs;t.al=cs.slice(0,3);t.tagged=true;t.tagAt=null;t.readyCallAt=null;t.rampPushAt=null;t.wait=null;S.radio.length=0;return t}S.targets=[]}};
 const run=n=>{for(let i=0;i<n*10;i++)s.step(.1)},W='American 2980 ',said=t=>S.radio.filter(r=>r.from===t.cs).map(r=>r.text).join(' | ');
 for(const q in P){const t=mk(true,'AAL2980'),m=(s.hearDry(W+q).cmds||[]).join(';');s.hear(W+q);run(1);o.say.push([q,m,said(t)])}
 const pushed=t=>t.phase!=='atgate';
 {const t=mk(true,'AAL2980');s.hear(W+'push approved');run(1);s.hear(W+'hold your push');run(90);const a=pushed(t);s.hear(W+'push approved');run(60);o.twy=[a,pushed(t)]}      // approved, then stopped before it moved, then approved again
 for(const [k,hold,go] of [['ramp','ground stop in effect','released for departure'],['ramp2','hold position','push approved'],['ramp3','gate hold in effect','the ground stop has been lifted']]){const t=mk(false,'AAL2980');s.hear(W+hold);t.rampPushAt=S.t+5;run(90);const a=pushed(t);s.hear(W+go);run(60);o[k]=[a,pushed(t),said(t)]}
 {const t=mk(false,'AAL2980');t.rampPushAt=S.t+5;run(60);o.free=pushed(t)}
 {const t=mk(false,'AAL2980'),z=m=>new Date(+s.simNow()+m*6e4).toISOString().slice(11,16).replace(':','');s.hear(W+'gate hold expect departure clearance time '+z(27));t.rampPushAt=S.t+5;run(60);const a=pushed(t);t.wait.at-=3*6e4;run(60);o.edct=[a,pushed(t),said(t)]}
 {const t=mk(false,'AAL2980');t.rampPushAt=S.t;for(let i=0;i<9000&&t.phase!=='ready';i++)s.step(.1);const q=[];for(const x of ['ground stop in effect','taxi via alpha kilo, ground stop in effect for your destination','ground stop in effect for your destination'])q.push([(s.hearDry(W+x).cmds||[]).join(';')]);S.radio.length=0;s.hear(W+'hold push');q.push(said(t));o.ready=q}
 return o}'''
with sync_playwright() as p:
    b = p.chromium.launch(); g = b.new_page(); er = []; g.on('pageerror', lambda e: er.append(str(e)[:200])); steady(g, sys.argv[1] if len(sys.argv) > 1 else None); o = g.evaluate(JS, P); b.close()
bad = 0
def ok(n, c, d=''):
    global bad; bad += not c; print('ok   ' if c else 'WRONG', n, '' if c else d)
for q, m, a in o['say']: ok(q, m == P[q][0] and a.startswith(P[q][1]) and ('|' not in a) and 'holding position, holding' not in a.lower(), (m, a))
ok('approved, held before it moved, approved again', o['twy'] == [False, True], o['twy'])
for k in ('ramp', 'ramp2', 'ramp3'): ok('its ramp does not push it until it is let go ' + k, o[k][:2] == [False, True], o[k]); print('      ', o[k][2])
ok('and one not told pushes', o['free']); ok('held with a wheels up time: pushes 25 minutes before it', o['edct'][:2] == [False, True], o['edct']); print('      ', o['edct'][2])
r = o['ready']; ok('taxi and a ground stop mentioned: it taxis', r[1][0].startswith('T 31L A K') and 'HOLD' not in r[1][0] and 'DLY GS' in r[1][0], r); ok('already off the gate', r[3].startswith('Holding position'), r); print('      ', r)
sys.exit(1 if bad or er else 0)
