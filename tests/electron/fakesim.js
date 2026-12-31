// stands in for MSFS 2024: enough of the SimConnect protocol to check what Wigwag sends
const net=require('net'),fs=require('fs');const st={created:[],set:{},events:[],removed:0,reqs:[],fail:0,times:[]};let nextObj=1000;
const titles=['FSLTL_B738_CFM_DAL','FSLTL_A320_CFM_JBU','FSLTL_A321_CFM_AAL','FSLTL_E75L_GE_AAL','FSLTL_E75L_GE_DAL','FSLTL_CRJ9_GE_DAL','FSLTL_B77W_GE_ANA','FSLTL_A333_RR_EIN','FSLTL_A320_ZZZZ','FSLTL_B738_ZZZZ','FSLTL_A333_ZZZZ','FSLTL_BAD_B739_DAL','Boeing 747-8f Asobo'],tugs=['ASO_Pushback_Blue','ASO_CarFacillity01_Black'];
net.createServer(c=>{let b=Buffer.alloc(0);const send=(id,body)=>{const h=Buffer.alloc(12);h.writeInt32LE(12+body.length,0);h.writeInt32LE(6,4);h.writeInt32LE(id,8);c.write(Buffer.concat([h,body]))},u=(...v)=>{const x=Buffer.alloc(4*v.length);v.forEach((q,i)=>x.writeUInt32LE(q>>>0,4*i));return x},f=(...v)=>{const x=Buffer.alloc(8*v.length);v.forEach((q,i)=>x.writeDoubleLE(q,8*i));return x},s256=t=>{const x=Buffer.alloc(256);x.write(t);return x};
c.on('error',()=>{});setInterval(()=>{if(!c.destroyed&&st.open)send(7,u(0,50,0,0,0))},25);setInterval(()=>{if(c.destroyed||!st.open)return;for(const r of st.reqs)send(8,Buffer.concat([u(r.req,r.obj,r.def,0,0,1,3),r.def===3?f(43200,100,2025):r.def===5?Buffer.concat([s256('Wigwag Kennedy Tower'),f(40.64,-73.78,13,13,90)]):f(12.5,9.2,0.3)]))},1000);
c.on('data',d=>{b=Buffer.concat([b,d]);while(b.length>=4&&b.length>=b.readInt32LE(0)){const n=b.readInt32LE(0),m=b.subarray(0,n);b=b.subarray(n);const t=m.readUInt32LE(8)&0xffff,sid=m.readUInt32LE(12),p=m.subarray(16),str=o=>p.subarray(o,o+256).toString().split('\0')[0];
if(t===1){st.open=true;send(2,Buffer.concat([s256('SunRise fake'),u(12,2,0,0,12,2,0,0,0,0)]))}
else if(t===0x5b){const req=p.readUInt32LE(0),L=p.readUInt32LE(4)===2?titles:tugs;send(38,Buffer.concat([u(req,L.length,0,1),...L.flatMap(x=>[s256(x),s256('')])]))}
else if(t===0x59){const n=str(0);if(/BAD/.test(n)){st.fail++;send(1,u(22,sid,0));continue}const o=nextObj++;st.created.push([n,p.subarray(512,524).toString().split('\0')[0],p.readDoubleLE(524).toFixed(5),p.readDoubleLE(532).toFixed(5)]);send(12,u(p.readUInt32LE(p.length-4),o))}
else if(t===0x5a){const o=nextObj++;st.created.push(['TUG '+str(0)]);send(12,u(p.readUInt32LE(p.length-4),o));}
else if(t===0x0e)st.reqs.push({req:p.readUInt32LE(0),def:p.readUInt32LE(4),obj:p.readUInt32LE(8)});
else if(t===0x10){const o=p.readUInt32LE(4),v=[];for(let i=0;i<6;i++)v.push(p.readDoubleLE(20+8*i));(st.set[o]=st.set[o]||[]).push([Date.now(),...v])}
else if(t===0x05)st.events.push([p.readUInt32LE(0),p.readUInt32LE(4),p.readUInt32LE(8)]);
else if(t===0x2c)st.removed++;
else if(t===0x5f){st.acq=str(0);st.camst=1;send(41,u(1,0))}else if(t===0x60){st.rel=(st.rel||0)+1;st.camst=0;send(41,u(0,1))}else if(t===0x61)send(41,u(st.camst||0,st.camst?0:1));
else if(t===0x62){st.cam=[p.readDoubleLE(0),p.readDoubleLE(8),p.readDoubleLE(16),p.readUInt32LE(24),p.readFloatLE(56),p.readFloatLE(64),p.readDoubleLE(76),p.readUInt32LE(84),n];st.camn=(st.camn||0)+1;st.last=Buffer.from(p.subarray(0,84))}else if(t===0x63&&st.last)send(40,st.last);}});}).listen(5599,'127.0.0.1');
setInterval(()=>fs.writeFileSync('/tmp/fakesim.json',JSON.stringify(st)),2000);
