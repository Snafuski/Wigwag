# Which exits arrivals take, on the side of their terminal, also with the usual one blocked.   exits.py          every runway
#                                                                                            exits.py 31R 4L   only those
from paths import *
from playwright.sync_api import sync_playwright
import sys
with sync_playwright() as p:
    b=p.chromium.launch();g=b.new_page();er=[];g.on('pageerror',lambda e:er.append(str(e)));g.goto('file://'+PAGE_FILE);g.wait_for_timeout(2500)
    r=g.evaluate(r"""rws=>{const s=__sim,S=s.S,out=[];S.paused=true;S.cfg.arrPerHr=S.cfg.depPerHr=0;s.OPT.ops=false;s.VOICE.on=false;const cta=s.AP.cta;
    for(const rw of rws){const end=s.RWYEND[rw],cross=(d,v)=>d[0]*v[1]-d[1]*v[0],hs=Math.sign(cross(end.dir,[cta[0]-end.thr[0],cta[1]-end.thr[1]]))>0?'L':'R';const cnt={};
      for(const block of [false,true]){const N=block?160:120;for(let i=0;i<N;i++){S.targets=[];s.spawnArrival();let t=S.targets.find(x=>x.role==='arr');if(!t){continue}
        const cargo=/CARGO|FDX|FEDEX|UPS|NCA|HANG|KOR/i.test(t.term||'')||(s.AP.gates.find(g=>g.term===t.term)||{}).cargo;if(cargo||!/^T\d/.test(t.term||'')){i-=.5;continue}
        t.rwy=rw;t.phase='rollout';t.pos=[end.thr[0]+end.dir[0]*200,end.thr[1]+end.dir[1]*200];t.hdg=(Math.atan2(end.dir[0],end.dir[1])*180/Math.PI+360)%360;t.gs=135;t.alt=40;t.touch=t.pos.slice();t.landClr=true;t.onTwr=true;t.path=null;t.roll=null;
        let k=0,put=false;while(k++<1500&&t.phase==='rollout'){if(block&&!put&&t.roll&&t.roll.n!==undefined){put=true;s.spawnArrival();const o=S.targets.find(x=>x!==t&&x.role==='arr');if(o){const L=s.exitLine?s.exitLine(t.roll.e,t.roll.n,650):null;const q=s.edgePts?s.edgePts(t.roll.e,t.roll.n):null;const P=L||q;const p=P[Math.min(P.length-1,Math.max(1,P.length>>1))];Object.assign(o,{phase:'clear',pos:p.slice(),gs:0,alt:0,path:null,rwy:rw,hdg:t.hdg});o._hold=1}}
          s.step(0.1);for(const o of S.targets)if(o._hold){o.gs=0}}
        if(!t.exitName){cnt['none '+t.phase]=(cnt['none '+t.phase]||0)+1;continue}
        const e=t.path&&(t.path.pts||t.path)||[t.pos];const q0=e[Math.min(e.length-1,Math.floor(e.length*0.7))],q=q0.p||q0,v=[q[0]-end.thr[0],q[1]-end.thr[1]],sd=cross(end.dir,v)>0?'L':'R';const K=(block?'blocked ':'')+(sd===hs?'home ':'WRONG ')+t.exitName;cnt[K]=(cnt[K]||0)+1}}
      out.push(rw+' home '+hs+' '+JSON.stringify(cnt))}return out}""",sys.argv[1:] or ['31R','31L','22L','22R','13L','13R','4R','4L'])
    for x in r:print(x)
    print(er);b.close()
    if er or any('WRONG' in x for x in r): sys.exit(1)
