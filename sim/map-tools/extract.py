# FAA NOTAM diagram (FNS) of Kennedy: taxiways and aprons are separate vector fills. Registered on the four runways and
# written in map feet as fns/fns.json. A reference for the map only.
#   python3 fns/extract.py <the NOTAM diagram pdf>
import fitz, json, sys, itertools, math, numpy as np, warnings
from shapely.geometry import Polygon, mapping
from shapely.ops import unary_union
warnings.filterwarnings('ignore')
p = fitz.open(sys.argv[1])[0]
def rings_of(x):
    rings, cur, last = [], [], None
    def flush():
        nonlocal cur
        if len(cur) >= 3: rings.append(cur)
        cur = []
    for it in x['items']:
        k = it[0]
        if k == 're': flush(); r = it[1]; rings.append([(r.x0, r.y0), (r.x1, r.y0), (r.x1, r.y1), (r.x0, r.y1)]); last = None; continue
        if k == 'qu': flush(); q = it[1]; rings.append([(q.ul.x, q.ul.y), (q.ur.x, q.ur.y), (q.lr.x, q.lr.y), (q.ll.x, q.ll.y)]); last = None; continue
        a = it[1]
        if last is None or abs(a.x - last.x) > 1e-3 or abs(a.y - last.y) > 1e-3: flush(); cur = [(a.x, a.y)]
        if k == 'l': b = it[2]; cur.append((b.x, b.y)); last = b
        elif k == 'c':
            p0, p1, p2, p3 = it[1:5]
            for s in range(1, 13):
                t = s / 12; mt = 1 - t
                cur.append((mt**3 * p0.x + 3 * mt * mt * t * p1.x + 3 * mt * t * t * p2.x + t**3 * p3.x, mt**3 * p0.y + 3 * mt * mt * t * p1.y + 3 * mt * t * t * p2.y + t**3 * p3.y))
            last = p3
    flush(); return rings
def shape(x):                       # one drawing: its rings combined the way a pdf fills them (holes stay holes)
    g = None
    for r in sorted(rings_of(x), key=lambda r: -Polygon(r).area):
        q = Polygon(r).buffer(0)
        g = q if g is None else g.symmetric_difference(q)
    return g
twy, apr, blk = [], [], []
for x in p.get_drawings():
    if not x.get('fill'): continue
    f = tuple(round(v, 2) for v in x['fill'])
    if f == (0.82, 0.83, 0.84): twy.append(shape(x))
    elif f == (0.91, 0.91, 0.91): apr.append(shape(x))
    elif f == (0, 0, 0): blk += rings_of(x)
blk.sort(key=lambda r: -Polygon(r).area)
A = json.load(open('data/jfk_airport.before_osm.json')); R = A['runways']
def ends(q):
    P = np.array(q[:-1] if np.allclose(q[0], q[-1]) else q); n = len(P); s = sorted((np.linalg.norm(P[i] - P[(i + 1) % n]), i) for i in range(n))
    return [(P[i] + P[(i + 1) % n]) / 2 for _, i in s[:2]]
rw = [ends(b) for b in blk[:4]]; best = None
for perm in itertools.permutations(range(4)):
    for fl in itertools.product([0, 1], repeat=4):
        S, D = [], []
        for qi, ri in enumerate(perm):
            e = R[ri]['ends'][::-1] if fl[qi] else R[ri]['ends']; S += rw[qi]; D += e
        S = np.array(S); D = np.array(D); X = np.hstack([S, np.ones((8, 1))]); M = np.linalg.lstsq(X, D, rcond=None)[0]; err = np.abs(X @ M - D).max()
        if best is None or err < best[0]: best = (err, M)
err, M = best; print('registered on the 8 runway ends, worst residual', round(err, 1), 'ft')
from shapely.affinity import affine_transform
T = [M[0][0], M[1][0], M[0][1], M[1][1], M[2][0], M[2][1]]
def out(gs):
    r = []
    for g in gs:
        g = affine_transform(g, T).buffer(0)
        for q in (g.geoms if hasattr(g, 'geoms') else [g]):
            if q.area > 50: r.append([[[round(v, 1) for v in c] for c in ring.coords] for ring in [q.exterior] + list(q.interiors)])
    return r
J = {'twy': out(twy), 'apron': out(apr)}
json.dump(J, open('fns/fns.json', 'w')); print(len(J['twy']), 'taxiway polygons,', len(J['apron']), 'apron polygons')
