# Speaking: when a recording ends, the second listen, and words that are only like what was said. The recognizer is a stand-in that answers what the test tells it.
from paths import *
from playwright.sync_api import sync_playwright
import sys
FAKE = r'''window.HEARD=[];window.SAYS=[];window.asdexNative={ttsStatus:()=>Promise.resolve({ready:false,error:'no voices here'}),tts:()=>Promise.resolve({error:'no'}),stt:{status:()=>Promise.resolve({ready:true,installed:true,engine:'parakeet'}),mic:()=>Promise.resolve(false),install:()=>Promise.resolve({}),hear:x=>{HEARD.push(x);return Promise.resolve({text:SAYS.shift()||''})}}}'''
JS = r'''async()=>{const s=__sim,S=s.S,T=s.STT,out={};S.paused=true;s.VOICE.on=false;s.OPT.crew=false;s.SLIP.next=1e12;s.setRunways(['31R'],['31L']);let t=null;for(let i=0;i<300&&!t;i++){S.targets=[];s.spawnDeparture();t=S.targets.find(x=>x.role==='dep')}
 const mk=(cs,ph)=>{const c=Object.assign(Object.create(Object.getPrototypeOf(t)),t,{cs,phase:ph,tagged:true,gs:0,id:cs,onTwr:ph==='lined'});S.targets.push(c);return c};S.targets=[];mk('DAL123','lined');mk('RPA4359','ready');mk('JBU1520','ready');mk('AAL349','ready');mk('AAL18','ready');mk('JBU49','ready');
 const dry=x=>{const m=s.hearDry(x);return[m.cs,(m.cmds||[]).join(';')]};out.dry={};for(const x of ['Delta 123 cancelled takeoff clearance','Delta 123 canceling your take-off clearance','breck radar forty three fifty nine say again','jet blue fity twenty monitor tower','jetblue fifteen twenty switched to departure','american three forty nine taxi via alpha','united 77 taxi via alpha','american five forty nine taxi via alpha','american three ninety four taxi via alpha','delta one two three contact kenned tower one one nine point one','Delta one two three Saygate','Delta 123 go get some coffee','Delta 12 cross-run with 3.1','delta one two three Canairsi climb runway three one left cleared for takeoff','Delta 123 I think across the way is nice'])out.dry[x]=dry(x);
 // the end of a recording
 const R=16000,talk=(sec,quiet)=>{const a=new Float32Array(R*(sec+quiet));for(let i=0;i<a.length;i++)a[i]=(Math.sin(i*0.7)*0.5+Math.sin(i*0.13)*0.5)*(i<R*sec?0.3*(0.6+0.4*Math.sin(i/1500)):0)+0.004*Math.sin(i*1.9);return[a]};out.quiet=[s.endsQuiet(talk(2,0.25),R),s.endsQuiet(talk(2,0.05),R),s.endsQuiet(talk(2,0),R),s.endsQuiet([new Float32Array(100)],R)];
 // the second listen
 const x=talk(1,0.1)[0],n=async(...says)=>{HEARD.length=0;SAYS=says;const r=await s.hearSamples(x);return[r.text,HEARD.length,HEARD[1]?HEARD[1].length-x.length:0]};
 out.clear=await n('Delta 123 cleared for takeoff','no');out.second=await n('the to one two free','Delta 123 cleared for takeoff');out.neither=await n('mumble','grumble');out.sound=await n('Delta one two three go rownd','xx');out.empty=await n('','Delta 123 go around');
 // the key: let go and pressed again before the end of the word is one transmission
 T.stream={getTracks:()=>[]};T.ctx={state:'running',sampleRate:R,close:()=>Promise.resolve()};T.ok=true;const w=ms=>new Promise(r=>realTimeout(r,ms));SAYS=[];HEARD.length=0;T.pre=[];
 await s.micStart();T.chunks.push(talk(1,0)[0]);let p=s.micStop();await w(60);await s.micStart();await w(700);out.again=[T.down,HEARD.length];T.chunks.push(talk(1,0.3)[0]);await s.micStop();out.end=[T.down,HEARD.length>0];
 HEARD.length=0;await s.micStart();T.chunks.push(talk(1,0)[0]);p=s.micStop();await w(150);out.tail=T.down;T.chunks.push(talk(0,0.3)[0]);await p;out.tail2=[T.down,HEARD.length>0&&HEARD[0].length/R];return out}'''
with sync_playwright() as p:
    b = p.chromium.launch(); g = b.new_page(); er = []; g.on('pageerror', lambda e: er.append(str(e)[:300])); g.add_init_script(FAKE + ';window.realTimeout=setTimeout.bind(window)')
    g.goto(PAGE); g.wait_for_function('()=>window.__sim'); o = g.evaluate(JS); b.close()
bad = 0
def ok(what, x, more=''):
    global bad
    if not x: bad += 1; print('WRONG:', what, more)
D = o['dry']; want = {'Delta 123 cancelled takeoff clearance': ['DAL123', 'CTC'], 'Delta 123 canceling your take-off clearance': ['DAL123', 'CTC'], 'american three forty nine taxi via alpha': ['AAL349', None], 'breck radar forty three fifty nine say again': ['RPA4359', None], 'jet blue fity twenty monitor tower': ['JBU1520', None], 'jetblue fifteen twenty switched to departure': ['JBU1520', None], 'united 77 taxi via alpha': [None, None], 'american three ninety four taxi via alpha': [None, None], 'delta one two three contact kenned tower one one nine point one': ['DAL123', 'TO 119.1'], 'Delta one two three Saygate': ['DAL123', 'PARKING'], 'Delta 123 go get some coffee': ['DAL123', '']}
for k, (cs, c) in want.items(): ok(k, D[k][0] == cs and (c is None or D[k][1] == c), D[k])
ok('nothing that sounds like a crossing is one', 'X ' not in D['Delta 123 I think across the way is nice'][1], D['Delta 123 I think across the way is nice'])
ok('no crossing without its side', 'X ' not in D['Delta 12 cross-run with 3.1'][1], D['Delta 12 cross-run with 3.1']); C = D['delta one two three Canairsi climb runway three one left cleared for takeoff']; ok('Canarsie', C[1] == 'CLIMB CANARSIE;CTO', C)
ok('it listens on until the voice has stopped', o['quiet'] == [True, False, False, False], o['quiet'])
ok('understood: heard once', o['clear'] == ['Delta 123 cleared for takeoff', 1, 0], o['clear']); ok('not understood: a second time, with silence around it', o['second'] == ['Delta 123 cleared for takeoff', 2, 9600], o['second']); ok('neither: the first', o['neither'][:2] == ['mumble', 2], o['neither']); ok('by its sound', o['sound'][0].startswith('Delta one two three go'), o['sound']); ok('nothing heard at first', o['empty'][0] == 'Delta 123 go around', o['empty'])
ok('pressed again: it goes on', o['again'] == [True, 0], o['again']); ok('and ends', o['end'] == [False, True], o['end']); ok('the last word is waited for', o['tail'] is True and o['tail2'][0] is False and o['tail2'][1] > 1.2, [o['tail'], o['tail2']]); ok('no errors on the page', not er, er)
print('voice:', 'FAILED' if bad else 'passed'); sys.exit(1 if bad else 0)
