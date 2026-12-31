# Discord Rich Presence against a stand-in for the Discord app: hello, the card, no more than one in a few seconds, back after Discord restarts, a wrong ID said, cleared when turned off.
from paths import *
import re, subprocess, sys
JS = r'''
const {Discord}=require(process.argv[1]),net=require('net'),fs=require('fs'),os=require('os'),path=require('path');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wigdc')),pipe=process.platform==='win32'?'\\\\?\\pipe\\wigdc-'+process.pid:path.join(dir,'discord-ipc-0');
let bad=0;const ok=(c,w)=>{if(!c){bad++;console.log('WRONG:',w)}},wait=ms=>new Promise(r=>setTimeout(r,ms)),fr=(k,m)=>{const b=Buffer.from(JSON.stringify(m)),h=Buffer.alloc(8);h.writeInt32LE(k,0);h.writeInt32LE(b.length,4);return Buffer.concat([h,b])};
let got=[],socks=[],refuse=false,closed=0;const serve=()=>new Promise(r=>{const s=net.createServer(c=>{socks.push(c);c.on('error',()=>{});c.on('close',()=>closed++);let b=Buffer.alloc(0);c.on('data',d=>{b=Buffer.concat([b,d]);while(b.length>=8&&b.length>=8+b.readInt32LE(4)){const n=b.readInt32LE(4),k=b.readInt32LE(0),m=JSON.parse(b.subarray(8,8+n));b=b.subarray(8+n);got.push([k,m]);
  if(k===0){if(refuse){c.end(fr(2,{code:4000,message:'Invalid Client ID'}))}else{const f=fr(1,{cmd:'DISPATCH',evt:'READY',data:{user:{username:'tester'}}});c.write(f.subarray(0,5));setTimeout(()=>c.write(Buffer.concat([f.subarray(5),fr(3,{x:1})])),20)}}}})});s.listen(pipe,()=>r(s))});
(async()=>{const d=new Discord({places:()=>[path.join(dir,'nothing-there'),pipe],again:150,gap:300}),ID='123456789012345678';
 ok(d.set('abc').state==='bad','letters taken as an ID');ok(d.set('').state==='off','not off');d.show({details:'Kennedy Tower and Ground (KJFK)',state:'Landing 31R'});d.set(ID);await wait(80);ok(d.status().state==='waiting','no Discord: should wait');
 let s=await serve();await wait(400);ok(d.status().state==='on'&&d.status().who==='tester','not on once Discord is there');ok(got[0][0]===0&&got[0][1].client_id===ID&&got[0][1].v===1,'hello');ok(got.some(x=>x[0]===4&&x[1].x===1),'ping not answered');
 let A=got.filter(x=>x[1].cmd==='SET_ACTIVITY');ok(A.length===1&&A[0][1].args.activity.details==='Kennedy Tower and Ground (KJFK)'&&A[0][1].args.activity.timestamps.start>1e12&&A[0][1].args.pid===process.pid,'the card');
 await wait(350);d.show({details:'Kennedy Tower and Ground (KJFK)',state:'Landing 31R'});for(let i=0;i<10;i++)d.show({details:'Kennedy Tower (KJFK)',state:'Landing 22L '+i,party:[2,3]});await wait(500);A=got.filter(x=>x[1].cmd==='SET_ACTIVITY');ok(A.length===3&&A[2][1].args.activity.state==='Landing 22L 9'&&A[2][1].args.activity.party.size.join()==='2,3','too many, or the last one missing: '+A.length);
 socks.forEach(c=>c.destroy());await new Promise(r=>s.close(r));await wait(60);ok(d.status().state==='waiting','Discord closed: should wait');got=[];s=await serve();await wait(500);ok(d.status().state==='on'&&got.some(x=>x[1].cmd==='SET_ACTIVITY'),'not back after a restart');
 const c0=closed;d.set('');await wait(80);ok(closed===c0+1&&d.status().state==='off','pipe left open when turned off');refuse=true;d.set(ID);await wait(200);ok(d.status().state==='refused'&&/did not recognize/.test(d.status().why),'wrong ID not said');
 d.stop();s.close();try{fs.rmSync(dir,{recursive:true})}catch(e){}console.log(bad?bad+' wrong':'the card shows, updates, comes back after a restart, and goes away');process.exit(bad?1:0)})();
'''
r = subprocess.run(['node', '-e', JS, os.path.join(TESTS, '..', 'desktop', 'app', 'discord.js')], timeout=60).returncode
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(); g = b.new_page(); steady(g); c = g.evaluate("()=>{const s=__sim;s.setRunways(['31R'],['31L']);s.S.paused=true;const a=s.discordCard();s.S.paused=false;return [a,s.discordCard(),s.DISCORD_ID,!document.getElementById('dcid')&&!document.body.innerText.includes(s.DISCORD_ID),document.getElementById('dcon').checked]}"); b.close()
print(c); sys.exit(1 if r or not re.fullmatch(r'\d{17,20}', c[2]) or c[3] is not True or c[4] or c[0]['state'] != 'Paused' or c[1]['state'] != 'Landing 31R, departing 31L' or c[1]['details'] != 'Kennedy Tower and Ground (KJFK)' else 0)
