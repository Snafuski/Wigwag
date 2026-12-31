# Gate sizes and push direction. 1) every airline's types only ever get stands that take them. 2) every stand, every runway: the push ends facing
# the stand's fixed way out, a route exists, and it sets off the way the nose points.
from paths import *
import asyncio,json
from playwright.async_api import async_playwright
JS=r'''()=>{const s=window.__sim,S=s.S,G=s.G,bad=[],sz={},none={};let n=0,ns=0;S.paused=true;S.cfg.arrPerHr=S.cfg.depPerHr=0;s.VOICE.on=false;s.OPT.ops=false;
s.setRunways(['31R'],['31L']);
for(let k=0;k<4000;k++){S.targets=[];s.spawnDeparture();const t=S.targets.find(x=>x.role==='dep');if(!t)continue;ns++;const w=s.spanOf(t);if(w>t.gate.max+2){const q=t.type+' '+t.al+' '+t.gate.id+' '+t.gate.max;none[q]=(none[q]||0)+1}if(t.type==='A388'||t.type==='B752'){const q=t.type+' '+t.al+' '+t.gate.id;sz[q]=(sz[q]||0)+1}}
const dd=(a,b)=>Math.abs(((a-b+540)%360)-180),brg=(a,b)=>(Math.atan2(b[0]-a[0],b[1]-a[1])*180/Math.PI+360)%360;
for(const [l,d] of [['31R','31L'],['22L','22R'],['13L','13R'],['4R','4L']]){s.setRunways([l],[d]);
for(const g of s.AP.gates.filter(g=>g.pushTo&&!g.hangar))for(const ty of [['B738',0,'D'],['A333',1,'B']]){if((g.max||999)<(ty[1]?198:117))continue;S.targets=[];let t=null;for(let k=0;k<40&&!t;k++){s.spawnDeparture();t=S.targets.find(x=>x.role==='dep')}
t.type=ty[0];t.heavy=!!ty[1];t.cat='C';t.gate=g;t.node=g.node;t.pos=G.nodes[g.node].slice();t.hdg=g.hdg;t.term=g.term;t.rwy=d;const p=s.pushPlan(t,'');n++;
const e=p.pts[p.pts.length-1];const pr=(g.pushReal||[]).find(x=>x.for==='all'||ty[1]);if(dd(p.hdg,pr?pr.hdg:s.startupOf(t,g).hdg)>5)bad.push([d,g.id,ty[0],'faces '+Math.round(p.hdg)+' not '+Math.round(g.pushHdg)]);
t.pos=e.slice();t.hdg=p.hdg;t.phase='ready';t.pushed=true;t.node=undefined;t.suNose=p.nose?{nose:p.nose,at:t.pos.slice()}:null;let r;try{r=s.buildTaxi(t,s.parseTaxiDest(t,d))}catch(e){r={err:String(e)}}
if(r.err){bad.push([d,g.id,ty[0],r.err]);continue}
let L=0,q=null;for(let i=0;i+1<r.pts.length;i++){L+=Math.hypot(r.pts[i+1][0]-r.pts[i][0],r.pts[i+1][1]-r.pts[i][1]);if(L>90){q=r.pts[i+1];break}}
if(q&&dd(p.hdg,brg(e,q))>(p.long?110:75))bad.push([d,g.id,ty[0],'sets off '+Math.round(dd(p.hdg,brg(e,q)))+' off the nose'])}}
return {ns,none,sz,n,bad}}'''
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch();pg=await b.new_page();er=[];pg.on('pageerror',lambda e:er.append(str(e)))
        await pg.goto(PAGE);await pg.wait_for_timeout(1500);o=await pg.evaluate(JS)
        print('spawned',o['ns'],'too big for the stand:',o['none']);print(o['sz']);print('pushes',o['n'],'bad',len(o['bad']))
        import collections
        c=collections.defaultdict(list)
        for x in o['bad']:c[(x[1],x[3])].append(x[0]+x[2])
        for k,v in c.items():print(k,v)
        await b.close();print(er)
        if o['bad'] or o['none'] or er: raise SystemExit(1)
asyncio.run(main())
