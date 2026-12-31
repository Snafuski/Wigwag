# Flight numbers: the ones the airlines really use at Kennedy, with the city they go to; never two aircraft with one callsign.
# The ones that end in letters are understood, typed or said, and their letters are never taken for taxiways.
import re, sys, json
from paths import *
from playwright.sync_api import sync_playwright
s = open(ROOT + '/sim/airports/KJFK/traffic.json').read(); al = re.findall(r'^\s*"([A-Z]{3})": \{ "terminal"', s, re.M)
R = {'EDV': (4600, 5600), 'RPA': (4300, 5900), 'DAL': (1, 2999), 'JBU': (1, 2999), 'AAL': (1, 3399)}
F = {a: {'dep': d, 'arr': r} for a, d, r in re.findall(r'^\s*"([A-Z]{3})": \{"dep": "([^"]*)", "arr": "([^"]*)"\}', s, re.M)}
real = {(a, k): {x.split()[0]: x.split()[1] for x in v.split(', ') if x} for a in F for k, v in F[a].items()}
with sync_playwright() as p:
    b = p.chromium.launch(); g = b.new_page(); steady(g)
    r = g.evaluate(r'''()=>{const s=__sim,S=s.S;S.paused=true;__seed(5);const out=[];let dup=0;for(const role of ['arr','dep'])for(let round=0;round<30;round++){S.targets=[];const on=new Set();
      for(let i=0;i<60;i++){const t=s.makeTarget(role);t.role=role;t.phase=role==='arr'?'final':'atgate';if(on.has(t.cs))dup++;on.add(t.cs);S.targets.push(t);out.push([role,t.al,t.cs.slice(3),t.dest||t.from||'',t.type,t.term])}}S.targets=[];const heard=[];
      for(const cs of ['EIN1LH','UAE5RQ','BEL1CP','BAW7NY','BAW11J','SWR14V','BAW04A','BAW17R','AIC31L','KAL086','ELY007','EIN106','DAL4'])for(const [w,want] of [['turn right on bravo, hold short of kilo','EX B HS K'],['cleared to land','CL']]){
       const say=s.sayText(cs).replace(/^Emmer its/,'emirates');for(const c of [cs,...(['BAW17R','AIC31L'].includes(cs)?[]:[cs.slice(3)]),say,cs.slice(0,3)+' '+cs.slice(3).split('').join(' ')]){__seed(3);S.targets=[];for(let i=0;i<50&&!S.targets.length;i++)s.spawnArrival();const t=S.targets[0];t.al=cs.slice(0,3);t.cs=cs;t.tagged=true;const h=s.hear(c+' '+w);heard.push([c,w,h&&h.cs===cs&&h.cmds.join(' ')===want,h&&h.cs,h&&h.cmds.join(' ')])}}
      return {out,dup,heard}}'''); b.close()
bad = []; n = 0; seen = {}
for role, a, num, city, type_, term in r['out']:
    n += 1; seen.setdefault(a, []).append(num); v = int(re.match(r'\d+', num)[0]); L = real.get((a, role), {})
    if a in R:
        if not R[a][0] <= v <= R[a][1]: bad.append((a, num, role))
        if a == 'RPA' and (term == 'T8') != num.startswith('4'): bad.append((a, num, term))
    elif num not in L: bad.append((a, num, role))
    if num in L and city and city != L[num]: bad.append((a, num, 'goes to', L[num], 'not', city))
bad += [tuple(h) for h in r['heard'] if not h[2]]
print(len(r['heard']), 'callsigns typed and said;', n, 'flights,', len(seen), 'airlines,', len(bad), 'wrong,', r['dup'], 'callsigns twice'); [print('  ', *x) for x in bad[:12]]
sys.exit(1 if bad or r['dup'] else 0)
