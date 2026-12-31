"""Where things are, for every test."""
import os, pathlib
TESTS = str(pathlib.Path(__file__).resolve().parent)
ROOT = str(pathlib.Path(TESTS).parent)
PAGE_FILE = os.environ.get('WIGWAG_PAGE', ROOT + '/sim/asdex_jfk.html')
PAGE = pathlib.Path(PAGE_FILE).as_uri()
OUT = TESTS + '/out'; os.makedirs(OUT, exist_ok=True)
# A page that does the same every time: chance runs from a seed (window.__seed(n) starts it again), the date stands still, and the page never runs
# the simulation by itself, only the steps a test asks for.
NOON = '2026-06-15T16:00:00Z'      # noon at Kennedy, a Monday
STEADY = '''(()=>{let a=1;window.__seed=n=>{a=n*7919+13};Math.random=()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
 window.requestAnimationFrame=()=>0;window.setInterval=()=>0;performance.now=()=>0})()'''
def steady(page, url=None):
    page.clock.set_fixed_time(NOON); page.add_init_script(STEADY); page.goto(url or PAGE); page.wait_for_function('() => window.__sim', polling=100)
