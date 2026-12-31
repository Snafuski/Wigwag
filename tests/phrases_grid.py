from paths import *
from playwright.sync_api import sync_playwright
import json,sys
T=["taxi via @","taxi via @ to the ramp","taxi via @ to the gate","taxi via @ to terminal 7","taxi to terminal 7 via @","taxi to the ramp via @","taxi to the ramp, @","taxi @ to the ramp","taxi @","turn left on @","turn right @","left on alpha, @","left on alpha, right @","left alpha, right on @ to the ramp","taxi via alpha, @","taxi via alpha @","taxi via bravo, @ to the ramp","taxi via bravo and @","taxi via juliet, bravo, @","taxi via alpha, @, ramp","taxi via alpha, exit at @","taxi via alpha, enter at @","via @","via alpha @","ramp via @","proceed via @","continue via @","continue on alpha to @","taxi via @, hold short of bravo","taxi via alpha, hold short of @","hold short of @","@ to the ramp","enter the ramp at @","enter at @","use @","amend, taxi via @","taxi to parking via @","runway 31 left, taxi via @, bravo, juliet, zulu","runway 31 left, taxi via @ bravo juliet zulu","runway 31 left via @, bravo","taxi to runway 31 left via @, bravo","join bravo via @","taxi via @ and bravo","taxi via @, right on bravo","taxi via @, left bravo, juliet"]
V=["alpha 4","A4","Alpha four","alpha for","alpha fore","A 4","A-4","alpha-4","alpha 10","alpha 12","alpha ten","alpha one zero","alpha 1-0","kilo 3"]
with sync_playwright() as p:
    b=p.chromium.launch();g=b.new_page();g.goto('file://'+(sys.argv[1] if len(sys.argv)>1 else PAGE_FILE));g.wait_for_timeout(2500)
    r=g.evaluate(r"""([T,V])=>{const s=__sim,S=s.S,out=[];S.paused=true;s.setRunways(['22L'],['31L']);S.cfg.arrPerHr=S.cfg.depPerHr=0;const mk=arr=>{for(let i=0;i<900;i++){S.targets=[];arr?s.spawnArrival():s.spawnDeparture();const t=S.targets.find(x=>x.role===(arr?'arr':'dep'));if(t&&/^T[4578]/.test(t.term)){t.cs='DAL1234';t.tagged=true;t.phase=arr?'clear':'ready';t.gs=0;t.alt=0;t.onTwr=true;if(arr){t.pos=s.G.nodes[523].slice()}return t}}};
    for(const x of T){const row=[];for(const v of ['golf',...V]){mk(!/31 left|bravo juliet|left bravo|right on bravo|and bravo|via @$^/.test(x));const d=s.hearDry('Delta 1234, '+x.replace('@',v));row.push((d.cs?'':'NOCS ')+(d.cmds||[]).join(';'))}out.push([x,row])}return out}""",[T,V])
    bad=0
    N=['G','A4','A4','A4','A4','A4','A4','A4','A4','A10','A12','A10','A10','A10','K3']
    for x,row in r:
        base=row[0]
        for i,v in enumerate(V,1):
            want=__import__('re').sub(r'(?<![A-Z0-9])G(?![A-Z0-9])',N[i],base)
            if row[i]!=want: bad+=1;print(f'{x:48} {v:14} -> {row[i]!r:34} wanted {want!r}')
    print(bad,'wrong of',len(T)*len(V)); b.close(); sys.exit(1 if bad else 0)
