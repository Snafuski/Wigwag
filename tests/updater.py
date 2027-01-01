# New versions: picking and installing one (updater.js), and the notice in the page with its buttons. Also that the page takes up what was ticked in the installer.
from paths import *
from playwright.sync_api import sync_playwright
import os, subprocess, sys
bad = []; er = []
def ok(name, x, got=''):
    print(('ok   ' if x else 'FAIL ') + name + ('' if x else f'  {got}')); bad.append(name) if not x else None
r = subprocess.run(['node', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'updater.js')], capture_output=True, text=True); print(r.stdout + r.stderr[-1500:]); ok('the updater itself', r.returncode == 0)
STUB = r'''(()=>{let fn=()=>{};const did=window.__did=[];window.__st={version:'0.3.0',state:'idle',why:'',progress:0,canInstall:true,found:null,page:'p'};window.__set=o=>{Object.assign(__st,o);fn({...__st})};
 const never=()=>new Promise(()=>{}),any=()=>new Proxy({},{get:()=>never});      // the rest of the app: there, but it never answers
 window.asdexNative={app:'Wigwag',tts:never,ttsStatus:never,stt:any(),wx:any(),vice:any(),viceData:any(),choices:{read:()=>(CH),save:c=>did.push(['save',c])},update:{status:async()=>({...__st}),check:async()=>{did.push('check');__set({...window.__next});return {...__st}},install:async()=>{did.push('install');__set({state:'installing',progress:40});return {...__st}},page:()=>did.push('page'),onChange:f=>{fn=f}}};
 window.__next=NEXT})()'''
found = "{state:'found',found:{version:'0.4.0',notes:'',page:'x'}}"
def page(b, ch='null', nxt=found, first=''):
    c = b.new_context(viewport={'width': 1300, 'height': 800}); g = c.new_page(); g.on('pageerror', lambda e: er.append(str(e)[:300])); g.add_init_script(first + STUB.replace('CH', ch).replace('NEXT', nxt)); g.goto(PAGE); g.wait_for_function('()=>window.__sim'); return g
with sync_playwright() as p:
    b = p.chromium.launch(); g = page(b); vis = lambda i: g.is_visible('#' + i); T = lambda i: g.inner_text('#' + i); did = lambda: g.evaluate('__did')
    ok('no notice at first', not vis('updtoast')); g.wait_for_selector('#updtoast:not([hidden])', timeout=9000)
    ok('the notice', T('updhead') == 'Wigwag 0.4.0 is available' and 'You have 0.3.0. Updating ends this session.' in T('updmore') and T('updnow') == 'Update and restart', T('updtoast'))
    ok('nothing is installed unasked', did() == ['check'], did()); g.click('#updlater'); ok('Later puts it away', not vis('updtoast')); g.evaluate('__set({})'); ok('and it stays away', not vis('updtoast'))
    g.click('[data-a="w:about"]'); ok('About has it too', 'Version 0.3.0. Version 0.4.0 is out.' in T('updbox') and vis('updgo') and not vis('updlook'), T('updbox')); g.click('#updgo'); ok('the button installs, and shows how far it is', 'install' in did() and 'Downloading: 40%' in T('updsay') and g.is_disabled('#updgo'), T('updsay'))
    g.evaluate("__set({state:'found',why:'The update was not installed: no answer.'})"); ok('a failure is said', 'not installed: no answer' in T('updsay') and g.is_enabled('#updgo'), T('updsay')); g.evaluate("__set({why:'installer'})"); ok('a new app shell: the page with the installer', T('updgo') == 'Open the download page' and 'Wigwag-Setup.exe' in T('updsay')); g.click('#updgo'); ok('opens it', 'page' in did())
    g = page(b, nxt="{state:'latest'}", first="localStorage.setItem('wigwag.updates','0');"); g.wait_for_timeout(5000); ok('turned off: it does not look', did() == [] and not vis('updtoast')); g.click('[data-a="w:about"]'); ok('the box is off', not g.is_checked('#updauto')); g.click('#updlook'); ok('the button looks', did() == ['check'] and 'This is the newest' in T('updsay'), T('updsay'))
    g = page(b, nxt="{canInstall:false,...%s}" % found); g.wait_for_selector('#updtoast:not([hidden])', timeout=9000); ok('on a Mac: the download page', T('updnow') == 'Open the download page'); g.click('#updnow'); ok('opened', g.wait_for_function("()=>__did.includes('page')") and 'install' not in did())
    ch = "{at:'T1',iniBuilds:true,fsltl:false,folder:''}"; g = page(b, ch=ch); ok('the installer\'s choice is taken up', g.evaluate("localStorage.getItem('wigwag.msfsVersion')") == '1' and g.evaluate("localStorage.getItem('wigwag.msfsAuto')") == '0'); g.evaluate("localStorage.setItem('wigwag.msfsVersion','')"); g.reload(); g.wait_for_function('()=>window.__sim'); ok('once: a later change in the app stays', g.evaluate("localStorage.getItem('wigwag.msfsVersion')") == '')
    b.close()
print('page errors', er); print('FAILED: ' + '; '.join(bad) if bad else 'all right'); sys.exit(bool(bad or er))
