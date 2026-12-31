# The same spoken instructions as t100, written the way vice's Parakeet model writes them: lower case, no punctuation,
# every number in words (callsign numbers both digit by digit and in groups).  python3 phrases_parakeet.py [show]
from paths import *
import asyncio, json, re, sys
from playwright.async_api import async_playwright
import importlib.util
spec = importlib.util.spec_from_file_location('t100', TESTS+'/phrases.py')
src = open(TESTS+'/phrases.py').read(); JS = re.search(r"JS = r'''(.*?)'''", src, re.S).group(1)
P0 = json.load(open(TESTS+'/phrases.json'))
ONES = 'zero one two three four five six seven eight nine'.split(); TEENS = 'ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(); TENS = '- - twenty thirty forty fifty sixty seventy eighty ninety'.split()
digits = lambda s: ' '.join('niner' if (c == '9' and len(s) > 2 and False) else ONES[int(c)] for c in s)
def two(n): n = int(n); return ONES[n] if n < 10 else TEENS[n - 10] if n < 20 else TENS[n // 10] + ('' if n % 10 == 0 else ' ' + ONES[n % 10])
def grouped(s):
    if len(s) == 3: return ONES[int(s[0])] + ' ' + (two(s[1:]) if s[1] != '0' else 'oh ' + ONES[int(s[2])])
    if len(s) == 4: return two(s[:2]) + ' ' + (two(s[2:]) if s[2] != '0' else 'oh ' + ONES[int(s[3])])
    return two(s) if len(s) == 2 else digits(s)
def spoken(text, group):
    t = text.lower(); first = [True]
    t = re.sub(r'(\d)l\b', r'\1 left', re.sub(r'(\d)r\b', r'\1 right', re.sub(r'(\d)c\b', r'\1 center', t))); t = re.sub(r'\ba(\d{3})\b', r'a \1', t)
    def num(m):
        s = m.group(0); g = group and first[0] and len(s) >= 3; first[0] = False
        return grouped(s) if g else digits(s)
    t = re.sub(r'\d+', num, t)
    return re.sub(r'\s+', ' ', re.sub(r"[^a-z' ]", ' ', t)).strip()
PH = []
for state, cs, text, want in P0:
    for g in (False, True):
        s = spoken(text, g)
        if not any(s == p[2] for p in PH): PH.append([state, cs, s, want])
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
        await pg.goto(PAGE); await pg.wait_for_timeout(1200)
        o = await pg.evaluate('(P) => {' + JS.split('(P) => {', 1)[1], PH); bad = 0
        for r in o:
            if len(r) < 5: print('??', r); bad += 1; continue
            state, text, cs, cmds, want = r; ok = cs is not None and cmds == want
            if not ok: bad += 1
            if not ok or 'show' in sys.argv: print(('ok   ' if ok else 'MISS ') + f'[{state}] "{text}"\n       -> {cs} {cmds}' + ('' if ok else f'   wanted {want}'))
        print(len(o) - bad, 'of', len(o), 'understood as wanted, written the way the Parakeet model writes', errs)
        await b.close(); sys.exit(1 if bad or errs else 0)
asyncio.run(main())
