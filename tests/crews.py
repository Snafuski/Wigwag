# What crews say and do not say, and where they are going: TO and FROM on every strip, silence at the departure runway, one check in when told to contact tower.
from paths import *
from playwright.sync_api import sync_playwright
import sys
JS = r'''()=>{const s=__sim,S=s.S,out={};S.paused=true;s.VOICE.on=false;s.OPT.crew=false;s.OPT.slips=false;s.setRunways(['31R'],['31L']);__seed(1);
 // plenty of traffic: where each one goes
 const R=[];S.cfg.arrPerHr=S.cfg.depPerHr=0;for(let i=0;i<260;i++){S.targets=[];i%2?s.spawnArrival():s.spawnDeparture();const t=S.targets[0];if(!t)continue;s.VS.strips=[];s.vsScan();const f=(s.VS.strips[0]||{}).f||{};R.push([t.role,t.al,t.type,f.from,f.to,t.fix])}out.R=R;
 // one departure taxis to its runway and is left there
 const go=say=>{let t;for(let i=0;i<200;i++){S.targets=[];s.spawnDeparture();t=S.targets.find(x=>x.role==='dep'&&/^T[458]/.test(x.term)&&!x.gate.pushOntoTwy);if(t)break}S.radio.length=0;t.tagged=true;t.tagAt=null;t.rampPushAt=S.t;const until=(f,n)=>{for(let i=0;i<n*5&&!f();i++)s.step(0.2);return f()};
  const a=until(()=>t.phase==='ready'||(t.phase==='taxi'&&t.rampSelf&&t.rampSelf.called),1500);s.hear(t.cs+' taxi to runway 31 left');const at=until(()=>t.phase==='holding'||(t.stopReason||'').startsWith('hs:'),2400);if(say)s.hear(t.cs+' '+say);until(()=>false,240);return{a,at,phase:t.phase,why:t.stopReason,rwy:t.rwy,said:S.radio.filter(r=>r.from===t.cs).map(r=>r.text)}};
 out.quiet=go('');out.monitor=go('monitor tower 119.1');out.contact=go('contact tower 119.1');return out}'''
with sync_playwright() as p:
    b = p.chromium.launch(); g = b.new_page(); er = []; g.on('pageerror', lambda e: er.append(str(e)[:300])); steady(g); o = g.evaluate(JS); b.close()
bad = 0
def ok(what, x, more=''):
    global bad
    if not x: bad += 1; print('WRONG:', what, more)
blank = [r for r in o['R'] if not r[3] or not r[4] or r[3] == r[4]]; D = [r for r in o['R'] if r[0] == 'dep']
ok('TO and FROM on every strip', not blank and len(o['R']) > 200, blank[:8]); ok('many places', len({r[4] for r in D}) > 25); ok('an exit for each', all(r[5] for r in D))
short = lambda q: [x for x in q['said'] if 'holding short' in x.lower() and '31L' in x]
for k in ('quiet', 'monitor', 'contact'): ok(f'{k}: it gets there', o[k]['at'] and o[k]['a'], o[k]); ok(f'{k}: no holding short call', not short(o[k]), o[k]['said'])
ok('monitor: only the readback after that', not any('Tower, ' in x for x in o['monitor']['said']), o['monitor']['said']); ok('contact: one check in', sum('Tower, ' in x and 'Ground' not in x for x in o['contact']['said']) == 1, o['contact']['said']); ok('no errors on the page', not er, er)
print(len(o['R']), 'aircraft, to', len({r[4] for r in D}), 'places;', o['contact']['said'][-2:]); print('crews:', 'FAILED' if bad else 'passed'); sys.exit(1 if bad else 0)
