# Spoken instructions: what each phrase is understood as. Run with "show" to list everything.
from paths import *
import asyncio, json, sys
from playwright.async_api import async_playwright
PHRASES = json.load(open(TESTS+'/phrases.json'))
JS = r'''(P) => { const s = window.__sim, S = s.S; S.paused = true; S.targets = []; s.setRunways(['31R'], ['31L']); s.VOICE.on = false; S.cfg.arrPerHr = 0; S.cfg.depPerHr = 0;
  const mk = (cs, type) => { for (let i = 0; i < 400; i++) { s.spawnDeparture(); const t = S.targets[S.targets.length - 1]; if (t && t.term === 'T4' && !t._mine) { t._mine = 1; s.usedCsDel && s.usedCsDel(t.cs); t.cs = cs; t.tagged = true; return t; } } return null; };
  const out = [];
  for (const [state, cs, text, want] of P) {
    S.targets = S.targets.filter(t => t._keep);
    let t = mk(cs, ''); if (!t) { out.push([text, 'NO AIRCRAFT']); continue; }
    if (state === 'ready') { t.phase = 'ready'; t.pushed = false; }
    else if (state === 'hs31L') { t.phase = 'holding'; t.rwy = '31L'; }
    else if (state === 'final') { t.role = 'arr'; t.phase = 'final'; t.rwy = '31R'; t.onTwr = true; t.landClr = false; t.pos = [s.RWYEND['31R'].thr[0] - s.RWYEND['31R'].dir[0] * 18000, s.RWYEND['31R'].thr[1] - s.RWYEND['31R'].dir[1] * 18000]; t.alt = 900; t.gs = 140; t.gate = null; }
    const d = s.hearDry(text); out.push([state, text, d.cs, d.cmds, want]);
  }
  return out; }'''
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
        await pg.goto(PAGE); await pg.wait_for_timeout(1200)
        o = await pg.evaluate(JS, PHRASES); bad = 0
        for r in o:
            if len(r) < 5: print('??', r); continue
            state, text, cs, cmds, want = r; ok = cs is not None and cmds == want
            if not ok: bad += 1
            if not ok or 'show' in sys.argv: print(('ok   ' if ok else 'MISS ') + f'[{state}] "{text}"\n       -> {cs} {cmds}' + ('' if ok else f'   wanted {want}'))
        print(len(o) - bad, 'of', len(o), 'understood as wanted', errs)
        await b.close(); sys.exit(1 if bad or errs else 0)
asyncio.run(main())
