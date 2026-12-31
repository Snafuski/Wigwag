# The MSFS version of Kennedy (airports/KJFK-MSFS): Kennedy as it stands in the iniBuilds scenery, made from airports/KJFK at every build.
# No Terminal 6 and no new Terminal 1, Terminal 2 closed and gone, Terminal 7 open. Gates 10 and 12 of Terminal 7 are set out from the ones beside them.
import json, os, re, math
from airports import load
from shapely.geometry import Polygon, box
SRC, OUT = 'airports/KJFK', 'airports/KJFK-MSFS'
def fill(m, q):      # ramp added, joined to the ramp it touches
    rings = lambda g: [[[round(x, 1), round(y, 1)] for x, y in r.coords[:-1]] for r in [g.exterior, *[i for i in g.interiors if Polygon(i).area > 400]]]
    keep = []
    for a in m['aprons']:
        g = Polygon(a[0], a[1:]).buffer(0)
        if g.buffer(3).intersects(q): q = q.union(g.buffer(1)).buffer(3, join_style=2).buffer(-4, join_style=2)
        else: keep.append(a)
    m['aprons'] = keep + [rings(g) for g in (q.geoms if q.geom_type != 'Polygon' else [q]) if g.area > 500]
def make():
    os.makedirs(OUT, exist_ok=True); j = lambda o: json.dumps(o, separators=(',', ':'))
    m = load(f'{SRC}/map.json'); N = m['graph']['nodes']; E = m['graph']['edges']; gate = {g['id']: g for g in m['gates']}
    cen = lambda r: Polygon(r).representative_point()
    # the two new terminals off the map, and ramp where their airside part stood
    t1n = Polygon([(-3140, 1560), (-1650, 1560), (-1650, -1050), (-3140, -1050)]); t6 = max((b for b in m['buildings'] if box(-900, 2400, 300, 3420).contains(cen(b))), key=lambda b: Polygon(b).area)
    gone = [b for b in m['buildings'] if (lambda q: q.intersection(t1n).area > 0.8 * q.area)(Polygon(b).buffer(0))]; assert len(gone) == 2, len(gone)
    m['buildings'] = [b for b in m['buildings'] if b not in gone and b is not t6]
    pier = Polygon(max(gone, key=lambda b: Polygon(b).area)).buffer(0)
    for shape, cut in ((pier, box(-3000, -1100, -1650, 560)), (Polygon(t6).buffer(0), box(-900, 3060, 300, 3450))):
        q = shape.buffer(6).intersection(cut); q = max(q.geoms, key=lambda g: g.area) if q.geom_type != 'Polygon' else q
        fill(m, q)
    fill(m, box(-2430, 40, -1950, 560))      # the stands between Terminals 2 and 3
    # Terminal 7: its ten gates, and 10, 11 and 12 along the east face
    P = lambda i: N[gate[i]['node']]; t9, g11 = P('T7:9'), P('T6:607'); mid = [round((t9[k] + g11[k]) / 2, 1) for k in (0, 1)]; nxt = [round(g11[0] + (g11[0] - mid[0]) * -0.55, 1), round(g11[1] - 170, 1)]
    def add(name, at, push, to, face):
        a, b = len(N), len(N) + 1; N.extend([at, push]); E.append([a, b, '', 'stand', [at, push]]); E.append([b, to, '', 'lane', [push, N[to]]])
        g = {'id': 'T7:' + name, 'name': name, 'term': 'T7', 'node': a, 'push': b, 'pushTo': gate['T6:607']['pushTo'], 'pushK': 0.45, 'spur': True}; m['gates'].append(g); return a
    p10 = add('10', mid, [mid[0] + 165, mid[1] + 50], gate['T6:607A']['push'], 250)
    g = gate['T6:607']; g.update(id='T7:11', name='11', term='T7')
    p12 = add('12', nxt, [nxt[0] + 150, nxt[1] + 105], gate['T6:607']['push'], 250)
    m['gates'] = [x for x in m['gates'] if x['term'] != 'T6']
    m['terminals'] = [t for t in m['terminals'] if t['name'] != 'T6']; next(t for t in m['terminals'] if t['name'] == 'T7')['gates'] += [p10, g['node'], p12]
    m['startups'] = [x for x in m.get('startups', []) if x['term'] != 'T6']
    open(f'{OUT}/map.json', 'w').write('{\n' + ',\n'.join(f' {json.dumps(k)}:{j(v)}' for k, v in m.items()) + '\n}\n')
    # gates.json
    G = {k: v for k, v in load(f'{SRC}/gates.json').items() if not k.startswith('T6:')}
    W, S = {'wide': 0.8, 'narrow': 0.2}, {'narrow': 1.0}
    for k, w, mix in (('1', 125, S), ('2', 125, S), ('3', 125, S), ('4', 213, W), ('5', 213, W), ('6', 199, W), ('7', 125, S), ('7W', 213, W), ('8', 170, W), ('9', 213, W)): G['T7:' + k].update(maxWingspan=w, size=mix)
    G['T7:10'] = {'nose': 250.0, 'maxWingspan': 170, 'pushFaces': 115.5, 'size': W}; G['T7:11'] = {'nose': 235.0, 'maxWingspan': 125, 'pushFaces': 115.5, 'size': S}; G['T7:12'] = {'nose': 250.0, 'maxWingspan': 170, 'pushFaces': 115.5, 'size': W}
    open(f'{OUT}/gates.json', 'w').write('{\n' + ',\n'.join(f'  {json.dumps(k)}: {json.dumps(v)}' for k, v in G.items()) + '\n}\n')
    A = load(f'{SRC}/airport.json'); A['name'] += ', as in the iniBuilds scenery for MSFS'; A['terminals'].pop('T6'); A['terminals']['T7'].pop('closed'); A['overflowTerminals'] = ['T1', 'T4', 'T5', 'T7', 'T8']
    A['text']['gateHelp'] = A['text']['gateHelp'].replace('604 at Terminal 6', '9 at Terminal 7')
    open(f'{OUT}/airport.json', 'w').write(json.dumps(A, indent=1))
    t = open(f'{SRC}/traffic.json', encoding='utf-8').read(); open(f'{OUT}/traffic.json', 'w').write(t.replace('"T6"', '"T7"'))
    for f in ('departures', 'radar', 'vice'):
        open(f'{OUT}/{f}.json', 'w').write(open(f'{SRC}/{f}.json').read())
if __name__ == '__main__': make()
