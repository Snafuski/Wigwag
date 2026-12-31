# Terminal 4 arrivals: the gates beside A8 are reached by A8, not by going on round to A10; the others keep to A10, A11 and A12.
import sys
from paths import *
from playwright.sync_api import sync_playwright
NEAR = '3 5 7 7A 7B 9 10 11 12 14 15 16'.split(); FAR = '20 20A 20B 22 24 26 28 30 32 34 36 38 42 46 48'.split()
JS = r'''()=>{const s=__sim,S=s.S;S.paused=true;s.VOICE.on=false;const out=[];let t;__seed(3);
 for(let i=0;i<500;i++){S.targets=[];s.spawnArrival();t=S.targets[0];if(t&&t.term==='T4'&&!t.heavy)break}
 const base=Object.assign({},t);
 for(const [where,pos,hdg] of [['A north of A8',[1947,1317.2],211],['A south of A8',[1947,1317.2],211],['A at A10',[732.5,-758.2],211]])for(const g of s.AP.gates.filter(g=>g.term==='T4'&&!g.remote))for(const cmd of ['T RAMP','T RAMP A','T RAMP A A10']){
  S.targets=[t];for(const k of Object.keys(t))delete t[k];Object.assign(t,base,{gateDest:g,tagged:true,pos:pos.slice(),hdg,alt:0,gs:0,phase:'clear',onGnd:true,onTwr:true,path:null});
  if(where==='A south of A8'){s.atc(t.cs+(/^(2[02468][AB]?|3[02468]|4[268])$/.test(g.name)?' T RAMP A A12':' T RAMP A A10'));let n=0;while(t.pos[1]>-150&&n++<3000)s.step(.1);if(n>=3000||S.targets.indexOf(t)<0){out.push([where,g.name,cmd,'did not get there',t.phase]);continue}}
  s.atc(t.cs+' '+cmd);out.push([where,g.name,cmd,t.entry||'',t.phase+' '+t.pos.map(Math.round)])}
 return out}'''
with sync_playwright() as p:
    b = p.chromium.launch(); g = b.new_page(); steady(g); R = g.evaluate(JS); b.close()
bad = []; seen = set()
for where, gate, cmd, entry, phase in R:
    seen.add(gate)
    if cmd.endswith('A10') : ok = entry == 'A10' or gate in FAR or (where == 'A at A10' and entry == '')      # told A10: A10 (the far side of the ramp cannot be reached from there)
    elif where == 'A north of A8': ok = (entry == 'A8') == (gate in NEAR)
    else: ok = entry in ('A10', 'A11', 'A12') or (where == 'A at A10' and entry == '')      # already by A8: it does not turn back for it
    if not ok: bad.append((where, gate, cmd, entry, phase))
print(len(R), 'clearances,', len(bad), 'wrong'); [print('  ', *x) for x in bad[:40]]
if not set(NEAR) <= seen: bad.append('gates missing')
sys.exit(1 if bad else 0)
