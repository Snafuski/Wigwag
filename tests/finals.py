# Turning onto final and slowing down, against real Kennedy landings: where they join and from which side, speeds on the way in by type and by crew,
# smooth turns, room between them all the way, nobody crossing the parallel's final, and a change of runway part way round.
import sys, json
from paths import *
from playwright.sync_api import sync_playwright
JS = r'''([arr,seed,n])=>{const s=__sim,S=s.S,NM=6076.12;__seed(seed);S.paused=true;s.VOICE.on=false;s.OPT.crew=false;s.OPT.slips=false;s.SLIP.next=1e12;s.OPT.ops=s.OPT.tows=false;s.setRunways(arr,['31L']);S.cfg.arrPerHr=S.cfg.depPerHr=0;S.targets=[];
 const L=new Map(),bad=[],min={path:99,real:99};let next=0,sw=null;
 for(let i=0;i<n;i++){if(S.t>=next){next=S.t+20;s.spawnArrival()}
  s.step(0.5);const F=S.targets.filter(t=>t.role==='arr'&&t.phase==='final');for(const t of F){t.landClr=true;t.onTwr=true;const e=s.RWYEND[t.rwy],d=[t.pos[0]-e.thr[0],t.pos[1]-e.thr[1]],al=-(d[0]*e.dir[0]+d[1]*e.dir[1])/NM,x=(d[0]*e.dir[1]-d[1]*e.dir[0]);let r=L.get(t.tid);if(!r){r={type:t.type,rwy:t.rwy,joins:t.fin?t.fin.on/NM:null,side:t.fin?t.fin.side:0,pts:[],turn:0,h:t.hdg,p:t.pos.slice(),jump:0,ov:0};L.set(t.tid,r)}
   const dh=Math.abs(((t.hdg-r.h+540)%360)-180)/0.5;r.turn=Math.max(r.turn,dh);r.h=t.hdg;r.jump=Math.max(r.jump,Math.hypot(t.pos[0]-r.p[0],t.pos[1]-r.p[1])/(t.gs*1.6878*0.5));r.p=t.pos.slice();if(i%4===0)r.pts.push([+al.toFixed(2),Math.round(x),Math.round(t.gs),Math.round(t.alt),+(s.toGo(t)/NM).toFixed(2)])}
  if(i%10===0)for(const a of F)for(const b of F)if(a.cs<b.cs&&a.rwy===b.rwy){const g=Math.abs(s.toGo(a)-s.toGo(b))/NM,r=Math.hypot(a.pos[0]-b.pos[0],a.pos[1]-b.pos[1])/NM;min.path=Math.min(min.path,g);if(r<min.real){min.real=r;min.who=[a.cs,b.cs,s.toGo(a)/NM,s.toGo(b)/NM].join(' ')}}
  for(const t of S.targets)if(t.role==='arr'&&t.phase!=='final'){t.phase='gone'}S.targets=S.targets.filter(t=>t.phase!=='gone')}
 return {L:[...L.values()],min}}'''
SW = r'''()=>{const s=__sim,S=s.S;__seed(9);S.targets=[];s.setRunways(['31L'],['31R']);let t=null;for(let i=0;i<60&&!t;i++){S.targets=[];s.spawnArrival();const x=S.targets.find(q=>q.role==='arr');if(x&&x.fin&&x.fin.on<7*6076)t=x}if(!t)return null;S.targets=[t];while(s.toGo(t)>s.turningIn(t)*0+8.5*6076)s.step(0.5);t.onTwr=true;const h=t.pos.slice();t.rwy='31R';let far=0;for(let i=0;i<900&&t.phase==='final';i++){t.landClr=true;const p=t.pos.slice();s.step(0.5);far=Math.max(far,Math.hypot(t.pos[0]-p[0],t.pos[1]-p[1]))}const e=s.RWYEND['31R'],x=(t.pos[0]-e.thr[0])*e.dir[1]-(t.pos[1]-e.thr[1])*e.dir[0];return {phase:t.phase,x:Math.round(x),far:Math.round(far)}}'''
def pc(x, p): x = sorted(x); return x[min(len(x) - 1, int(p * len(x)))] if x else None
def at(r, d):
    for a, b in zip(r['pts'], r['pts'][1:]):
        if a[4] >= d > b[4]: return b
bad = []
def ok(n, c, x=''): print('ok  ' if c else 'BAD ', n, x); c or bad.append(n)
from concurrent.futures import ThreadPoolExecutor
er = []
def page(job):
    with sync_playwright() as p:
        b = p.chromium.launch(); g = b.new_page(); g.on('pageerror', lambda e: er.append(str(e)[:300])); steady(g); r = g.evaluate(SW) if job is None else g.evaluate(JS, [job[0], 4, job[1]]); b.close(); return r
JOBS = [(['31R'], 26000), (['31L'], 14000), (['4R'], 9000), (['31R', '31L'], 9000), (['22L'], 4000), (['13L'], 4000), None]
if 1:
    with ThreadPoolExecutor(4) as x: OUT = list(x.map(page, JOBS))
    for (arr, n), o in zip(JOBS[:-1], OUT):
        L = o['L']; D = [r for r in L if r['pts'][-1][4] < .3]; tag = '/'.join(arr)
        j = [r['joins'] for r in L if r['joins']]; print('==', tag, len(L), 'arrivals; join', [round(pc(j, q), 1) for q in (.05, .25, .5, .75, .95)] if j else 'straight in', 'closest', o['min'])
        ok(tag + ' no jumps and no sharp turns', max(r['jump'] for r in L) < 1.6 and max(r['turn'] for r in L) < 4.5, (round(max(r['jump'] for r in L), 2), round(max(r['turn'] for r in L), 1)))
        ok(tag + ' apart', o['min']['real'] > 2.4)
        for d in (10, 8, 6, 5, 4, 2):
            v = [at(r, d)[2] for r in D if at(r, d)]; h = [at(r, d)[3] for r in D if at(r, d)]; print('   %2d mi  %d %d %d kt   %d %d %d ft' % (d, pc(v, .1), pc(v, .5), pc(v, .9), pc(h, .1), pc(h, .5), pc(h, .9)))
        if arr[0] != '13L': ok(tag + ' on the line inside 3 miles', all(abs(q[1]) < 60 for r in D for q in r['pts'] if q[4] < 3))
        if len(arr) == 2: ok('each from its own side', all((r['side'] <= 0) == (r['rwy'] == '31L') or not r['side'] for r in L))
        if arr == ['31R']:
            m = {}
            for r in D: m.setdefault(r['type'], []).append(at(r, 1)[2])
            print('  ', {k: (len(v), pc(v, .5)) for k, v in m.items() if len(v) > 3})
            v = {d: [at(r, d)[2] for r in D if at(r, d)] for d in (8, 6, 5, 4, 2)}; w = {8: (163, 36), 6: (154, 36), 5: (143, 33), 4: (132, 26), 2: (128, 20)}      # the real ones: middle, and from the lowest tenth to the highest
            for d in w: ok('speed at %d miles as it is' % d, abs(pc(v[d], .5) - w[d][0]) <= 8 and abs(pc(v[d], .9) - pc(v[d], .1) - w[d][1]) <= 14, (pc(v[d], .5), pc(v[d], .9) - pc(v[d], .1)))
        if arr[0] in ('22L', '13L'): ok(tag + ' as before', not j)
    o = OUT[-1]; ok('sent to the other runway while turning in', o and o['phase'] == 'rollout' and abs(o['x']) < 40 and o['far'] < 260, o)
print(er, bad); sys.exit(1 if er or bad else 0)
