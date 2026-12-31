# The files of an airport's folder. split() takes what the map tools make (data/<iata>_airport.json) and writes map.json, radar.json and
# gates.json (the gates' sizes, headings and airlines, the last from data/<ICAO>_gate_airlines.json). The other files there (airport.json,
# traffic.json, departures.json, vice.json) are written by hand and are not touched.
import json, sys, os, re
SIZE = {'r': 'regional', 'n': 'narrow', 'w': 'wide', 's': 'super'}
MOVED = [('hdg', 'nose'), ('max', 'maxWingspan'), ('pushHdg', 'pushFaces'), ('exitVia', 'leaveBy')]      # from the map to gates.json
def plain(t):      # comments and spare commas out, as the program reads it
    t = re.sub(r'"(?:\\.|[^"\\\n])*"|//[^\n]*|/\*.*?\*/', lambda m: m.group(0) if m.group(0)[0] == '"' else ' ', t, flags=re.S)
    return re.sub(r'"(?:\\.|[^"\\\n])*"|,(?=\s*[}\]])', lambda m: m.group(0) if m.group(0)[0] == '"' else '', t, flags=re.S)
def load(p): return json.loads(plain(open(p, encoding='utf-8').read()))
def split(src, icao):
    a = json.load(open(src)); d = f'airports/{icao}'; os.makedirs(d, exist_ok=True)
    stars = a.pop('stars', None); a.pop('dep', None); a.pop('fixRules', None)
    j = lambda o: json.dumps(o, separators=(',', ':'))
    who = {}
    try:
        for al, G in json.load(open(f'data/{icao}_gate_airlines.json')).items():
            for g, n in G.items(): who.setdefault(g, {})[al] = n
    except FileNotFoundError: pass
    rows = {}
    for g in a['gates']:
        e = {new: g.pop(old) for old, new in MOVED if old in g}
        if g.pop('remote', False): e['hardStand'] = True
        b = g.pop('blocks', []); m = g.pop('mix', None)
        if b: e['blocks'] = b
        if m: e['size'] = {SIZE[k]: v for k, v in m.items()}
        w = who.get(g['id'])
        if w: e['airlines'] = dict(sorted(w.items(), key=lambda x: -x[1]))
        rows.setdefault(g['term'], []).append((g['id'], e))
    out = ['// Every gate: how it is parked on, what fits, and who uses it. The names are explained in README.txt.',
           '// To change one, put only that gate and what is different in a gates.json of your own (see Examples).', '{']
    n = sum(len(r) for r in rows.values()); i = 0
    for t, r in rows.items():
        out.append(f'\n  // {t}')
        for k, e in r: i += 1; out.append(f'  {json.dumps(k)}: {json.dumps(e)}' + (',' if i < n else ''))
    open(f'{d}/gates.json', 'w').write('\n'.join(out) + '\n}\n')
    open(f'{d}/map.json', 'w').write('{\n' + ',\n'.join(f' {json.dumps(k)}:{j(v)}' for k, v in a.items()) + '\n}\n')
    if stars: open(f'{d}/radar.json', 'w').write(j(stars) + '\n')
def bundle(root='airports'):      # every airport folder, as the web page carries them
    return {i: {f[:-5]: load(f'{root}/{i}/{f}') for f in sorted(os.listdir(f'{root}/{i}')) if f.endswith('.json')} for i in sorted(os.listdir(root)) if re.fullmatch('[A-Z][A-Z0-9]{3}', i)}
if __name__ == '__main__': split(*sys.argv[1:3])
