# Layout check. Run after every change to the airport map; build.py runs it too and stops if it fails.
#   fails:  ramp drawn over a taxiway (over the FAA taxiway polygons, or over a named taxi line)
#           a stand or its push point that is not on a ramp or taxiway
#   warns:  named taxi lines off the taxiway polygons; FAA taxiway pavement with no taxi line on it
#   python3 fns/check_layout.py data/jfk_airport.json
import sys, json, pickle, collections, numpy as np
from shapely.geometry import Polygon, LineString, Point
from shapely.ops import unary_union
A = json.load(open(sys.argv[1])); L = pickle.load(open('fns/layout.pkl', 'rb')); TX = L['TX']
if A.get('exTaxi'): TX = TX.difference(Polygon(A['exTaxi']).buffer(10))      # the strip by Q5 that is ramp now
N = A['graph']['nodes']; E = A['graph']['edges']
ramp = unary_union([Polygon(a[0], a[1:]).buffer(0) for a in A['aprons']]); bad = 0
parts = lambda g: [q for q in (g.geoms if hasattr(g, 'geoms') else [g]) if q.geom_type == 'Polygon' and not q.is_empty]
over = [q for q in parts(ramp.intersection(TX).buffer(-3).buffer(3)) if q.area > 400]
print('ramp over the taxiway polygons:', round(sum(q.area for q in over)), 'sq ft', '' if not over else 'FAIL')
for q in over: print('   ', round(q.area), 'sq ft near', [round(v) for v in q.representative_point().coords[0]]); bad += 1
on = collections.defaultdict(float); where = {}
for e in E:
    if e[3] != 'twy' or not e[2]: continue
    o = LineString(e[4]).intersection(ramp.buffer(-6))
    if o.length > 12: on[e[2]] += o.length; where[e[2]] = [round(v) for v in o.representative_point().coords[0]]
print('named taxi lines running through a ramp:', round(sum(on.values())), 'ft', '' if not on else 'FAIL')
for k, v in sorted(on.items(), key=lambda kv: -kv[1]): print('   ', k, round(v), 'ft near', where[k]); bad += 1
rt = ramp.buffer(15).union(TX.buffer(15)); off = [g['id'] for g in A['gates'] if not g.get('bay') and not ramp.buffer(15).contains(Point(N[g['node']])) or not rt.contains(Point(N[g['push']]))]
print('stands not on a ramp:', len(off), off[:20], '' if not off else 'FAIL'); bad += len(off)
rw = []
for r in A['runways']:
    e = np.array(r['ends']); d = (e[1] - e[0]) / np.linalg.norm(e[1] - e[0]); n = np.array([-d[1], d[0]]); w = r['width'] / 2 + 40
    rw.append(Polygon([e[0] - d * 300 + n * w, e[1] + d * 300 + n * w, e[1] + d * 300 - n * w, e[0] - d * 300 - n * w]))
ok = TX.buffer(8).union(unary_union(rw)); w1 = []
for i, e in enumerate(E):
    if e[3] != 'twy': continue
    o = LineString(e[4]).difference(ok)
    if o.length > 25: w1.append((round(o.length), e[2] or '(no name)', [round(v) for v in o.representative_point().coords[0]]))
print('warning: named taxi lines off the taxiway polygons by more than 25 ft:', len(w1)); [print('   ', *w) for w in sorted(w1, reverse=True)]
cov = unary_union([LineString(e[4]).buffer(70) for e in E if e[3] in ('twy', 'lane') or e[3].startswith('rwy')])
miss = sorted([q for q in parts(TX.difference(cov).buffer(-12).buffer(12)) if q.area > 6000], key=lambda q: -q.area)
# Every piece of taxiway pavement has a taxi line. These are the pieces that are not routes: pads, the fillets beside a runway exit,
# and slivers left between two lines. Any other piece fails the check.
NOT_ROUTES = [(1664, -235), (-2244, -5954), (-1969, -5878), (1599, -4954), (2576, 1336), (485, 6104), (-4644, -235), (2178, 3170), (-2979, 6836), (-514, 4790), (-7625, 2515), (-7869, 2657), (-2944, 6145), (541, -885), (-5613, 378), (-7061, 1239), (1259, 3677)]      # the last: the fillet of the A10 throat beside the charted lane in
new = [q for q in miss if not any(q.distance(Point(c)) < 150 for c in NOT_ROUTES)]
print('taxiway pavement with no taxi line on it (pads, fillets and slivers aside):', len(new), '' if not new else 'FAIL'); [print('   ', round(q.area), 'sq ft near', [round(v) for v in q.representative_point().coords[0]]) for q in new]; bad += len(new)
# every taxiway name on the charts Greg has marked is in the graph
WANT = 'A A1 A4 A8 A11 A12 A13 A14 A15 B C C1 C2 C3 C5 C6 C7 D DB E F FB G GG H J K KD KE L LA LL M MA MB MC MD N NB P PA PB PC Q Q1 Q2 Q3 Q4 Q5 R S SA SB SC SD TA TB TT U U3 V VA W WW Y YA Z ZA'.split()
have = {e[2] for e in E if e[3] in ('twy', 'lane') and e[2]}; lab = {l[2] for l in A['twyLabels']}
gone = [n for n in WANT if n not in have]; nolab = [n for n in WANT if n in have and n not in lab]
print('taxiways on the charts that are not in the graph:', gone, '' if not gone else 'FAIL', '| in the graph with no label on the map:', nolab, '' if not nolab else 'FAIL'); bad += len(gone) + len(nolab)
# labels: on a line of their own taxiway, never on a runway, never two of one name close together, never two on top of each other
import math
own = collections.defaultdict(list)
for e in E:
    if e[3] in ('twy', 'lane') and e[2]: own[e[2]].append(LineString(e[4]))
rwl = [Polygon([np.array(r['ends'][0]) + n_ * s2, np.array(r['ends'][1]) + n_ * s2, np.array(r['ends'][1]) - n_ * s2, np.array(r['ends'][0]) - n_ * s2]) for r in A['runways'] for d_ in [(np.array(r['ends'][1]) - np.array(r['ends'][0])) / np.linalg.norm(np.array(r['ends'][1]) - np.array(r['ends'][0]))] for n_ in [np.array([-d_[1], d_[0]])] for s2 in [r['width'] / 2 + 20]]
LB = A['twyLabels']; offl = [l for l in LB if not own[l[2]] or min(x.distance(Point(l[0], l[1])) for x in own[l[2]]) > 12]; onr = [l for l in LB if any(q.contains(Point(l[0], l[1])) for q in rwl)]
dup = [(a, b) for i, a in enumerate(LB) for b in LB[i + 1:] if a[2] == b[2] and math.hypot(a[0] - b[0], a[1] - b[1]) < 1000]; ontop = [(a, b) for i, a in enumerate(LB) for b in LB[i + 1:] if math.hypot(a[0] - b[0], a[1] - b[1]) < 90]
print('labels: %d | off their own taxiway: %s | on a runway: %s | two of one name within 1,000 ft: %s | two within 90 ft: %s' % (len(LB), offl, onr, dup, ontop), '' if not (offl or onr or dup or ontop) else 'FAIL'); bad += len(offl) + len(onr) + len(dup) + len(ontop)
# no vehicle road on the de-icing pad by Q5 (traced pad markings had been hooked onto Q5 as a road, twice)
_u = np.array([0.857, -0.515]); _n = np.array([0.515, 0.857]); _top = np.array([-6703.0, 2428.0]); _q4 = np.array([-8465.0, 2965.0]); _st = _q4 + _u * 250 + _n * ((_top - _q4) @ _n)
_PAD = Polygon([_st + _n * 60, _top + _u * 200 + _n * 60, _top + _u * 200 + _n * 500, _st + _n * 500])
onpad = [i for i, e in enumerate(E) if e[3] == 'road' and LineString(e[4]).intersection(_PAD).length > 60]
print('vehicle roads on the de-icing pad by Q5:', len(onpad), '' if not onpad else 'FAIL'); bad += len(onpad)
# charted start-up points: each on a ramp and off every building, and each stand's push to one clear of the buildings
if A.get('startups'):
    _B = unary_union([Polygon(b).buffer(0) for b in A['buildings']]); _N = A['graph']['nodes']; sb = [s['term'] + ' ' + s['id'] for s in A['startups'] if not ramp.contains(Point(s['pos'])) or _B.distance(Point(s['pos'])) < 60]
    pb = []
    for g in A['gates']:
        if not g.get('startup'): continue
        p0 = np.array(_N[g['node']], float); q = np.array(g['pushTo'], float); h = np.radians(g['hdg']); H = np.radians(g['pushHdg']); k = 0.45 * float(np.hypot(*(q - p0)))
        c1 = p0 - np.array([np.sin(h), np.cos(h)]) * k; c2 = q + np.array([np.sin(H), np.cos(H)]) * k
        ln = LineString([tuple((1 - u) ** 3 * p0 + 3 * (1 - u) ** 2 * u * c1 + 3 * (1 - u) * u * u * c2 + u ** 3 * q) for u in np.linspace(0, 1, 25)])
        if g.get('pushVia'):      # pushed back onto the lane, then pulled forward to the point
            M = np.array(g['pushVia'], float); fm = np.array([np.sin(np.radians(g['pushViaHdg'])), np.cos(np.radians(g['pushViaHdg']))]); fe = np.array([np.sin(H), np.cos(H)]); k1 = 0.45 * float(np.hypot(*(M - p0))); k2 = 0.4 * float(np.hypot(*(q - M)))
            bz = lambda a, c1, c2, b: [tuple((1 - u) ** 3 * a + 3 * (1 - u) ** 2 * u * c1 + 3 * (1 - u) * u * u * c2 + u ** 3 * b) for u in np.linspace(0, 1, 25)]
            ln = LineString(bz(p0, p0 - np.array([np.sin(h), np.cos(h)]) * k1, M + fm * k1, M) + bz(M, M + fm * k2, q - fe * k2, q)[1:])
        if ln.intersects(_B.buffer(-8)): pb.append(g['term'] + ' ' + g['name'])
    print('start-up points: %d | off the ramp or against a building: %s | stands pushing to one: %d | pushes through a building: %s' % (len(A['startups']), sb, sum(1 for g in A['gates'] if g.get('startup')), pb), 'FAIL' if sb or pb else ''); bad += len(sb) + len(pb)
# every stand's push node is on a line that can be taxied (a retired 'void' line does not count), and each charted start-up point is on a charted lane
_live = collections.Counter(n for e in E if e[3] in ('lane', 'twy') for n in e[:2]); cut = [g['term'] + ' ' + g['name'] for g in A['gates'] if not _live[g['push']]]
print('stands whose push node is on no taxi line:', cut, 'FAIL' if cut else ''); bad += len(cut)
if A.get('apcLanes'):
    for t, ix in A['apcLanes'].items():
        LL = unary_union([LineString(E[i][4]) for i in ix]); offl = [s['id'] for s in A['startups'] if s['term'] == t and LL.distance(Point(s['pos'])) > 3]
        print('%s start-up points off their charted lane: %s' % (t, offl), 'FAIL' if offl else ''); bad += len(offl)
print('LAYOUT CHECK', 'FAILED' if bad else 'passed'); sys.exit(1 if bad else 0)
