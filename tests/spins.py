# No planned route turns an aircraft round on the spot: ways in to every fifth stand from Alpha and Bravo, ways out from where every fifth push ends. And at
# Alpha 8 no Terminal 4 arrival goes out to the entrance point and swings round there.
from paths import *
from playwright.sync_api import sync_playwright
import sys
JS = r'''()=>{const s=__sim,S=s.S,G=s.G,bad=[];let n=0,a8=0;S.paused=true;s.VOICE.on=false;s.OPT.crew=false;s.setRunways(['22L'],['22R']);S.targets=[];s.spawnArrival();const a=S.targets.find(x=>x.role==='arr');
 const H=(a,b)=>(Math.atan2(b[0]-a[0],b[1]-a[1])*180/Math.PI+360)%360,dd=(a,b)=>((b-a+540)%360)-180;
 const look=(k,pts,h0)=>{n++;const P=pts.filter((q,i)=>!i||Math.hypot(q[0]-pts[i-1][0],q[1]-pts[i-1][1])>4);let h=h0===undefined?H(P[0],P[1]):h0;for(let i=h0===undefined?1:0;i<P.length-2;i++){const x=H(P[i],P[i+1]),d=Math.abs(dd(h,x));if(d>125){bad.push([k,P[i].map(Math.round).join(),Math.round(d)]);if(Math.hypot(P[i][0]-1224,P[i][1]-313)<150)a8++}h=x}};
 const st=G.edges.filter(e=>e.kind==='twy'&&/^[AB]$/.test(e.name||'')&&e.cw!==undefined&&e.len>700&&!e.closed).filter((e,i)=>i%11===0).map(e=>[e,(e.cw===(e.name==='A'))?e.pts:e.pts.slice().reverse()]);
 const gs=s.AP.gates.filter(g=>/^T\d/.test(g.term)&&!g.cargo);
 for(const g of gs.filter((g,i)=>i%5===0||/^T4:([3579]|1[0-5])$/.test(g.id)))for(const [e,p] of st){Object.assign(a,{phase:'taxi',role:'arr',term:g.term,gateDest:g,pos:[(p[0][0]+p[1][0])/2,(p[0][1]+p[1][1])/2],hdg:H(p[0],p[1]),path:p.map(q=>q.slice()),pi:0,pathNames:p.map(()=>e.name),pathKinds:p.map(()=>'twy'),rampIs:null});
   const r=s.buildTaxi(a,{kind:'gate',gate:g,via:[],holds:[],cross:[]});if(!r.err)look('in '+g.id,r.pts)}
 for(const g of gs.filter((g,i)=>i%5===2)){S.targets=[];s.spawnDeparture();const t=S.targets.find(x=>x.role==='dep');if(!t)continue;Object.assign(t,{gate:g,term:g.term,pos:G.nodes[g.node].slice(),hdg:g.hdg||0,heavy:false,type:'A321',cat:'D'});S.targets=[t];const P=s.pushPlan(t,'');if(!P)continue;
   Object.assign(t,{pos:P.pts[P.pts.length-1].slice(),hdg:P.hdg,node:P.node,pushed:P.node===undefined,suNose:null,push:null,phase:'ready'});if(P.nose)t.suNose={nose:P.nose,at:t.pos.slice()};const r=s.buildTaxi(t,{kind:'rwy',rwy:'22R',via:[],holds:[],cross:[]});if(!r.err)look('out '+g.id,r.pts,t.hdg)}
 return {n,a8,bad}}'''
with sync_playwright() as p:
    b = p.chromium.launch(); g = b.new_page(); er = []; g.on('pageerror', lambda e: er.append(str(e)[:300])); steady(g, *([sys.argv[1]] if len(sys.argv) > 1 else [])); o = g.evaluate(JS); b.close()
at = {}
for k, q, d in o['bad']: at.setdefault(q, []).append(k)
print(o['n'], 'routes;', len(o['bad']), 'with a turn on the spot,', o['a8'], 'of them at Alpha 8'); print({q: sorted(set(v))[:4] for q, v in at.items()}, er)
sys.exit(1 if er or o['n'] < 100 or o['a8'] or len(o['bad']) > 0.03 * o['n'] else 0)
