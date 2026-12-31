import os, pathlib; os.chdir(os.path.dirname(os.path.abspath(__file__)))
# the cab's room, as triangles by material, out of Wigwag's own cab
from playwright.sync_api import sync_playwright
import json
JS='''()=>{const a=__sim.CAB.api,Z=a.Z,out={};Z.updateMatrixWorld(true);const inv=Z.matrixWorld.clone().invert(),skip=new Set();for(const t of a.trays){t.S.traverse(o=>skip.add(o));skip.add(t.hit)}
 const mon=new Map(a.mons.map(u=>[u.glass,u]));
 Z.traverse(o=>{if(!o.isMesh||skip.has(o))return;let p=o;while(p&&p!==Z){if(skip.has(p))return;p=p.parent}
  let m=o.material,key,c=m.color?[m.color.r,m.color.g,m.color.b]:[1,1,1],r=m.roughness??.9,me=m.metalness??0,em=m.isMeshBasicMaterial?1:0;const u=mon.get(o);if(u){key=u.s.kind==='asdex'&&u.s.mount==='console'?'SCREEN':'OFF';if(key==='OFF'){c=[.004,.004,.005];r=.25;em=0}}else key=[...c.map(v=>v.toFixed(3)),r,me,em].join();
  const g=o.geometry.index?o.geometry.toNonIndexed():o.geometry,P=g.attributes.position,N=g.attributes.normal,U=g.attributes.uv,M=inv.clone().multiply(o.matrixWorld),e=M.elements,nm=o.normalMatrix.clone().getNormalMatrix(M).elements,b=out[key]||(out[key]={c,r,me,em,p:[],n:[],u:[]});
  const flip=M.determinant()<0;for(let i=0;i<P.count;i++){const x=P.getX(i),y=P.getY(i),z=P.getZ(i);b.p.push(e[0]*x+e[4]*y+e[8]*z+e[12],e[1]*x+e[5]*y+e[9]*z+e[13],e[2]*x+e[6]*y+e[10]*z+e[14]);const a=N.getX(i),d=N.getY(i),f=N.getZ(i);let q=[nm[0]*a+nm[3]*d+nm[6]*f,nm[1]*a+nm[4]*d+nm[7]*f,nm[2]*a+nm[5]*d+nm[8]*f],l=Math.hypot(...q)||1;b.n.push(q[0]/l,q[1]/l,q[2]/l);b.u.push(U?U.getX(i):0,U?1-U.getY(i):0)}});return JSON.stringify(out)}'''
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']);g=b.new_page(viewport={'width':600,'height':400})
    g.goto(pathlib.Path('../../sim/asdex_jfk.html').resolve().as_uri());g.wait_for_timeout(2500);g.click('[data-a="cab"]');g.wait_for_timeout(2500);d=g.evaluate(JS);open('room.json','w').write(d);b.close()
d=json.loads(d)
for k,v in d.items():print(k,len(v['p'])//9)
