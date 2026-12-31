# Busy traffic, the same every time for the same seed: how much gets through, and who is at the head of what is stuck. With --crew nobody
# takes a crew that cannot go yet out of the line, so no takeoffs is not a failure there: the lines under it say who was in the way and why.
#   python3 traffic.py [landing/departing ...] [--seeds 1,2] [--rate 25] [--minutes 45]
from paths import *
from playwright.sync_api import sync_playwright
import argparse, json, sys
from concurrent.futures import ThreadPoolExecutor
A = argparse.ArgumentParser(); A.add_argument('cfg', nargs='*', default=['31R/31L', '22L/22R', '4R/4L', '13L/13R']); A.add_argument('--seeds', default='1'); A.add_argument('--rate', type=int, default=25); A.add_argument('--minutes', type=int, default=45); A.add_argument('--crew', action='store_true', help='crews with wheels up times, fuel to burn and so on')
JS = r'''([l,d,rate,min,seed,crew])=>{const s=__sim,S=s.S;S.paused=true;s.VOICE.on=false;s.OPT.crew=crew;__seed(seed);s.setRunways(l.split(','),d.split(','));S.targets=[];S.cfg.arrAuto=S.cfg.depAuto=true;S.cfg.arrPerHr=S.cfg.depPerHr=rate;S.nextArr=S.nextDep=0;
 const M=new Map(),o={landed:0,parked:0,tookOff:0,goArounds:0,refused:{},heads:{},stuckMin:0};
 for(let i=0;i<min*600;i++){s.step(0.1);if(i%10)continue;s.radarSweep();
  for(const t of S.targets){if(!t.cs||t.tow||t.role==='veh')continue;const q=M.get(t)||{at:-99,still:0,s:{}};M.set(t,q);const once=(p,k)=>{if(t.phase===p&&!q.s[p]){q.s[p]=1;o[k]++}};if(t.role==='arr'){once('rollout','landed');once('parked','parked');once('goaround','goArounds')}else once('takeoff','tookOff');
   q.still=t.phase==='taxi'&&t.gs<1?q.still+1:0;if(S.t-q.at<20)continue;const h=(t.stopReason||'').startsWith('hs:')?t.stopReason.slice(3).split(' - ').join('/').split('/'):null;let c=null;
   if(t.phase==='final'&&t.onTwr&&!t.landClr)c=' CL';else if(t.role==='arr'&&t.phase==='clear')c=' T RAMP';else if(t.role==='dep'&&t.phase==='ready'&&!q.tx){q.tx=1;c=' T '+t.rwy}else if(t.role==='dep'&&(t.phase==='holding'||(h&&h.includes(t.rwy))))c=' CTO';else if(h)c=' X '+h[0];
   if(c){q.at=S.t;const r=s.atc(t.cs+c);if(r)o.refused[c.trim().split(' ')[0]+': '+r]=(o.refused[c.trim().split(' ')[0]+': '+r]||0)+1}}
  const st=S.targets.filter(t=>(M.get(t)||{}).still>300);if(st.length)o.stuckMin+=st.length/60;
  for(const t of st){const w=s.waitsFor(t);if(w&&st.includes(w))continue;const k=`${t.role} for ${t.role==='arr'?(t.gateDest||{}).id||t.term:t.rwy}: ${t.goBack?'the crew wants to go back to the gate, ':t.wait?(t.wait.z?'the crew has a wheels up time, ':'the crew has fuel to burn, '):''}${t.stopReason||t._cause||'?'}${w?' behind '+(w.cs||'a vehicle')+' '+w.phase:''}`;o.heads[k]=(o.heads[k]||0)+1}}
 o.stuckMin=Math.round(o.stuckMin);o.heads=Object.entries(o.heads).sort((a,b)=>b[1]-a[1]).slice(0,4).map(([k,v])=>k+' ('+Math.round(v/60)+' min)');o.errs=(S.errs||[]).slice(0,5);o.mark=S.targets.map(t=>t.cs+t.pos.map(Math.round)).join();return o}'''
def run(a, cfg, seed):
    with sync_playwright() as p:
        b = p.chromium.launch(); g = b.new_page(); er = []; g.on('pageerror', lambda e: er.append(str(e)[:200])); steady(g)
        o = g.evaluate(JS, [*cfg.split('/'), a.rate, a.minutes, seed, a.crew]); b.close(); o['errs'] += er; return cfg, seed, o
if __name__ == '__main__':
    a = A.parse_args(); bad = 0
    with ThreadPoolExecutor(4) as x:
        for cfg, seed, o in x.map(lambda q: run(a, *q), [(c, int(n)) for c in a.cfg for n in a.seeds.split(',')]):
            ok = o['landed'] and (o['tookOff'] or a.crew) and not o['errs'] and not o['refused']; bad += not ok; import hashlib
            print(f"{'ok  ' if ok else 'FAIL'} {cfg:9} seed {seed}: landed {o['landed']}, parked {o['parked']}, took off {o['tookOff']}, went around {o['goArounds']}, aircraft-minutes stuck over 5 min {o['stuckMin']} [{hashlib.md5(o['mark'].encode()).hexdigest()[:6]}]", o['refused'] or '', o['errs'] or '')
            for h in o['heads']: print('       held up:', h)
    print('traffic:', 'FAILED' if bad else 'passed'); sys.exit(1 if bad else 0)
