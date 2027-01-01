# All the tests, four at a time, with one line for each.      python3 run.py          about two minutes
#                                                             python3 run.py full     the slow ones as well: runway exits, a dozen traffic runs, the simple controller
import subprocess, sys, time, os
from concurrent.futures import ThreadPoolExecutor
os.chdir(os.path.dirname(os.path.abspath(__file__))); os.makedirs('out', exist_ok=True)
T = [['phrases.py'], ['updater.py'], ['edct.py'], ['daytraffic.py'], ['answers.py'], ['phrases_parakeet.py'], ['phrases_grid.py'], ['pushbacks.py'], ['ramps.py'], ['strips.py'], ['crews.py'], ['voice.py'], ['clock.py'], ['weather.py'], ['squawks.py'], ['windows.py'], ['models.py'], ['discord.py'], ['msfs.py'], ['mbturn.py'], ['turnsgiven.py'], ['t4entry.py'], ['names.py'], ['flightnumbers.py'], ['landing.py'], ['flow.py'], ['emergencies.py'], ['rescue.py'], ['slick.py'], ['spins.py'], ['alpha.py'], ['finals.py'], ['rnav13.py'], ['nearside.py'], ['delays.py'], ['letin.py'], ['runways.py'], ['traffic.py']]
if 'full' in sys.argv: T += [['exits.py'], ['traffic.py', '--seeds', '2,3,4', '--crew'], ['controller.py', '31R/31L'], ['controller.py', '4R/4L']]
def go(t):
    t0 = time.time(); r = subprocess.run([sys.executable, *t], capture_output=True, text=True); name = ' '.join(t); open('out/' + name.replace(' ', '_').replace('/', '-') + '.log', 'w').write(r.stdout + r.stderr)
    return name, r.returncode, time.time() - t0, r.stdout + r.stderr
bad = 0; light = [t for t in T if t[0] not in ('runways.py', 'traffic.py')]; heavy = [t for t in T if t not in light]      # those two run four pages each themselves
for L, n in ((light, 4), (heavy, 1)):
    with ThreadPoolExecutor(n) as x:
        for name, rc, s, out in x.map(go, L):
            bad += rc != 0; print(f"{'ok  ' if rc == 0 else 'FAIL'} {name:44} {s:4.0f} s", flush=True)
            if rc: print('\n'.join('      ' + l[:220] for l in out.strip().splitlines()[-25:]))
print('ALL PASSED' if not bad else f'{bad} FAILED (the full output is in tests/out)'); sys.exit(1 if bad else 0)
