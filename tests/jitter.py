from paths import *
import sys
src=open(TESTS+'/busy.py').read()
src=src.replace("const heldAsk=()=>{","const heldAsk=()=>{out.jn=out.jn||{n:0,rev:0,jump:0,snap:0,ex:[]};for(const t of S.targets){if(!t.disp||t.role==='veh'||t.phase!=='taxi'||t.back){t._q=null;continue;}const q=t._q,n={p:t.disp.slice(),h:t.dispHdg,r:t.pos.slice(),v:0};if(q&&t.gs>.5){const j=out.jn;j.n++;const mv=Math.hypot(n.p[0]-q.p[0],n.p[1]-q.p[1]),rl=Math.hypot(n.r[0]-q.r[0],n.r[1]-q.r[1]);const dh=((n.h-q.h+540)%360)-180;n.v=dh;if(q.v*dh<0&&Math.abs(dh)>2&&Math.abs(q.v)>2){j.rev++;if(j.ex.length<12)j.ex.push([t.cs,t.role,(t.gate||t.gateDest||{}).id,t.pos.map(Math.round).join(),Math.round(q.v),Math.round(dh)])}if(mv>rl*1.5+6)j.jump++;if(Math.abs(dh)>25)j.snap++;}t._q=n;} ",1)
src=src.replace("if (i % 10 === 0) { heldAsk();","{ heldAsk();").replace("print('FB'","print('JIT',json.dumps(o.get('jn')));print('FB'",1)
exec(compile(src,'jit','exec'))
