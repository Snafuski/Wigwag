# Runs the sim with a simple controller for a simulated hour or so and measures the things changed after the first live session.
from paths import *
import asyncio, json, sys
from playwright.async_api import async_playwright
CFG = sys.argv[1] if len(sys.argv) > 1 else '31R/31L'
JS = r'''(cfg) => { const s = window.__sim, S = s.S, NM = 6076.12; const [arr, dep] = cfg.split('/');
  S.paused = true; S.targets = []; s.setRunways(arr.split(','), dep.split(',')); S.cfg.arrPerHr = 30; S.cfg.depPerHr = 30; S.cfg.arrAuto = true; S.cfg.depAuto = true; s.VOICE.on = false;
  const out = { landings: [], lineups: [], reversals: [], jitter: [], calls: [], maxShown: 0, fb: {} };
  const seen = new Map(); const said = new Set();
  const along = (t, e) => (t.pos[0] - e.thr[0]) * e.dir[0] + (t.pos[1] - e.thr[1]) * e.dir[1];
  const hdgDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  for (let i = 0; i < 36000 * 1.2; i++) {   // 0.1 s steps
    s.step(0.1);
    if (i % 10 === 0) {
      s.radarSweep();
      for (const t of S.targets) {
        if (!t.cs) continue; let m = seen.get(t); if (!m) seen.set(t, (m = { ph: '', lastH: null, turn: 0, jit: 0, n: 0 }));
        // what happened
        if (m.ph !== t.phase) {
          const e = s.RWYEND[t.rwy];
          if (t.phase === 'rollout') { m.t0 = S.t; m.v0 = t.gs; }
          if (t.phase === 'clear' && m.t0) out.landings.push({ rwy: t.rwy, heavy: !!t.heavy, exit: t.exitName, secs: Math.round(S.t - m.t0), over: Math.round(m.v0), ft: Math.round(along(t, e)) });
          if (t.phase === 'lined' || (t.phase === 'takeoff' && m.ph !== 'lined')) { const st = e.start, a = (t.pos[0] - st[0]) * e.dir[0] + (t.pos[1] - st[1]) * e.dir[1]; out.lineups.push([t.rwy, Math.round(a), m.minAlong === undefined ? null : Math.round(a - m.minAlong)]); }
          m.ph = t.phase;
        }
        // controller
        if (t.role === 'arr') {
          if (t.phase === 'final' && t.onTwr && !t.landClr) { const r = s.atc(t.cs + ' CL'); if (r) out.fb[r] = (out.fb[r] || 0) + 1; }
          if (t.phase === 'final' && !t.onTwr && !m.tried) { m.tried = 1; const r = s.atc(t.cs + ' CL'); out.calls.push(['before the call', r]); }
          if (t.phase === 'clear' && !m.tx) { m.tx = 1; const r = s.atc(t.cs + ' T RAMP'); if (r) out.fb[r] = (out.fb[r] || 0) + 1; }
          if (t.stopReason && t.stopReason.startsWith('hs:') && (!m.hsT || S.t - m.hsT > 30)) { m.hsT = S.t; const r_ = t._hsRwy; out.arrX = (out.arrX || 0) + 1; if (r_ && !S.targets.some(a => a !== t && a.role !== 'veh' && r_.ids.includes(a.rwy) && ['rollout', 'takeoff', 'final'].includes(a.phase) && Math.hypot(a.pos[0] - t.pos[0], a.pos[1] - t.pos[1]) < 3 * 6076)) s.atc(t.cs + ' X'); }
        } else if (t.role === 'dep') {
          if (t.phase === 'ready' && !m.tx) { m.tx = 1; const r = s.atc(t.cs + ' T ' + t.rwy); if (r) { out.fb[r] = (out.fb[r] || 0) + 1; } }
          if (t.stopReason && t.stopReason.startsWith('hs:') && m.hs !== t.stopReason) { m.hs = t.stopReason; const ids = t.stopReason.slice(3).split(' - ').join('/').split('/'); if (ids.includes(t.rwy)) s.atc(t.cs + ' CTO'); else s.atc(t.cs + ' X ' + ids[0]); }
          if (t.phase === 'holding' && (!m.cto || S.t - m.cto > 25)) { m.cto = S.t || 1; s.atc(t.cs + ' CTO'); }
          // a new route half way there, the way a controller changes his mind: does it turn round?
          if (t.phase === 'taxi' && t.gs > 8 && !m.re && t.path && t.pi > 3 && t.pi < t.path.length - 6 && Math.random() < 0.02) {
            m.re = 1; const before = t.hdg; s.atc(t.cs + ' T ' + t.rwy);
            if (t.path && t.path.length > 2) { let worst = 0, acc = 0; for (let k = 0; k + 1 < t.path.length && acc < 500; k++) { const d = [t.path[k + 1][0] - t.path[k][0], t.path[k + 1][1] - t.path[k][1]], L = Math.hypot(d[0], d[1]); if (L < 3) continue; acc += L; worst = Math.max(worst, hdgDiff(Math.atan2(d[0], d[1]) * 180 / Math.PI, before)); } out.reversals.push(Math.round(worst)); }
          }
        }
        if (t.phase === 'lineup' && t.rwy && s.RWYEND[t.rwy]) { const e = s.RWYEND[t.rwy], st = e.start, a = (t.pos[0] - st[0]) * e.dir[0] + (t.pos[1] - st[1]) * e.dir[1], lat = Math.abs((t.pos[0] - st[0]) * -e.dir[1] + (t.pos[1] - st[1]) * e.dir[0]); if (lat < 60) m.minAlong = Math.min(m.minAlong === undefined ? 1e9 : m.minAlong, a); }
        // shown heading while taxiing: how much it swings from one second to the next, against the raw heading
        if (t.phase === 'taxi' && t.gs > 6 && t.disp) { if (m.lastH !== null) { m.jit += hdgDiff(t.dispHdg, m.lastH); m.raw += hdgDiff(t.hdg, m.lastRaw); m.n++; } else m.raw = 0; m.lastH = t.dispHdg; m.lastRaw = t.hdg; } else m.lastH = null;
        if (t.disp && (t.phase === 'final' || t.phase === 'climb' || t.phase === 'goaround')) out.maxShown = Math.max(out.maxShown, Math.hypot(t.pos[0], t.pos[1]) / NM);
        if (t.role === 'arr' && t.onTwr && !said.has(t)) { said.add(t); out.calls.push(['called at nm', +(Math.hypot(t.pos[0] - s.RWYEND[t.rwy].thr[0], t.pos[1] - s.RWYEND[t.rwy].thr[1]) / NM).toFixed(1)]); }
      }
    }
  }
  let J = 0, R = 0, n = 0; for (const m of seen.values()) { J += m.jit || 0; R += m.raw || 0; n += m.n; }
  out.jitter = [+(J / n).toFixed(2), +(R / n).toFixed(2), n]; out.ph = {}; out.dbg = S.targets.filter(t => t.role === 'arr' && ['exit','rollout','clear','taxi'].includes(t.phase)).map(t => [t.cs, t.phase, t.pos.map(Math.round), Math.round(t.gs), t.exitName, t._cause || '', t._ahead ? t._ahead.cs : '', t.stopReason || '', t.term, t.pi, t.path ? t.path.length : 0, t.hold ? 'HOLD' : '']); out.inS = S.targets.filter(t => t.role === 'arr').length; for (const [t, m] of seen) if (t.role === 'arr') out.ph[m.ph + (m.t0 ? '+t0' : '')] = (out.ph[m.ph + (m.t0 ? '+t0' : '')] || 0) + 1;
  return out; }'''
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width':1400,'height':900}); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
        await pg.goto('file://' + (sys.argv[2] if len(sys.argv) > 2 else PAGE_FILE)); await pg.wait_for_timeout(1500)
        o = await pg.evaluate(JS, CFG)
        L = o['landings']; import statistics as st, collections; print('arrivals that held short of a runway and were crossed (attempts)', o.get('arrX',0)); print('END', o.get('inS'), *['\n   ' + json.dumps(x) for x in o.get('dbg', [])]); print('arrivals by last phase', o['ph'], 'landings recorded', len(L))
        for hv in (False, True):
            g = [x for x in L if x['heavy'] == hv]
            if g: print(('heavy ' if hv else 'narrow'), 'landings', len(g), 'threshold to clear median', st.median(x['secs'] for x in g), 's; over the threshold', st.median(x['over'] for x in g), 'kt; exits', dict(collections.Counter(x['exit'] for x in g)), 'clear at ft', sorted(set(round(x['ft'], -2) for x in g))[:8])
        lu = o['lineups']; print('lined up, ft from the runway end:', dict(collections.Counter((r, round(a, -1)) for r, a, _ in lu)), '| furthest any went back toward the end after reaching the centreline:', max([a - (a - b) if False else b for r, a, b in lu if b is not None] or [0]))
        rv = o['reversals']; print('new route while taxiing:', len(rv), 'cases; sharpest turn in the next 500 ft, degrees:', sorted(rv)[-8:], '| over 150:', sum(1 for x in rv if x > 150))
        print('shown heading change per second while taxiing: %.2f deg (raw route heading %.2f), %d samples' % tuple(o['jitter']))
        c = o['calls']; print('arrival calls:', collections.Counter(x[0] for x in c), 'called at', sorted(x[1] for x in c if x[0] == 'called at nm')[:3], '..', sorted(x[1] for x in c if x[0] == 'called at nm')[-3:], '| CL before the call ->', set(x[1] for x in c if x[0] == 'before the call'))
        print('furthest an airborne target was shown: %.1f nm' % o['maxShown'], '| scope feedback:', o['fb'], '| errs', errs)
        await b.close()
asyncio.run(main())
