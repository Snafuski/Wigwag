# The American hangar west of R (between SC and SD) and the JetBlue hangar off TT, from the chart views: ramp lanes, parking outside and the
# bays behind the hangar doors. For aircraft towed to and from maintenance later on: a group of their own ('hangar'), no flight is given one.
import sys, json, math, numpy as np
from shapely.geometry import LineString, Point
A = json.load(open(sys.argv[1])); N = A['graph']['nodes']; E = A['graph']['edges']; r1 = lambda q: [round(float(q[0]), 1), round(float(q[1]), 1)]
aa = lambda x, y: np.array([-6356 + (x - 747) * 2.97, 5936 - (y - 411) * 2.97])            # checked on the hangar's corners and SC / SD
b6 = lambda x, y: np.array([-2907 + (x - 453.5) * 2.98, 4922.5 - (y - 446.2) * 2.98])       # checked on the hangar's corners and TT
def node(p): N.append(r1(p)); return len(N) - 1
def add(a, b, mid=(), kind='lane'): E.append([a, b, '', kind, [N[a], *map(r1, mid), N[b]]])
near = lambda p: min({n for e in E if e[3] == 'twy' for n in e[:2]}, key=lambda n: math.dist(N[n], p))
def split(ids, p):
    d, i = min((LineString(E[i][4]).distance(Point(p)), i) for i in ids); e = E[i]; l = LineString(e[4]); s = l.project(Point(p))
    if s < 8: return e[0]
    if s > l.length - 8: return e[1]
    a, b, acc = [e[4][0]], [], 0
    for k in range(1, len(e[4])): acc += math.dist(e[4][k - 1], e[4][k]); (a if acc < s else b).append(e[4][k])
    z = l.interpolate(s); n = node((z.x, z.y)); E.append([n, e[1], e[2], e[3], [N[n]] + b]); ids.append(len(E) - 1); e[1] = n; e[4] = a + [N[n]]; return n
def bez(a, c, b, k=10): return [tuple((1 - t) ** 2 * np.array(a) + 2 * t * (1 - t) * np.array(c) + t * t * np.array(b)) for t in np.linspace(0, 1, k + 1)]
G = {}
def lane(start, pts): P = [np.array(N[start])] + list(pts); n = node(P[-1]); add(start, n, P[1:-1]); return [len(E) - 1]
def place(term, name, nose, tail, ids, back, bay=False, R=85, blocks=(), ways=(1, -1)):
    """nose: where the lead line ends; tail: a point on it toward the lane; back: centre of the aircraft behind the nose"""
    u = (tail - nose) / np.linalg.norm(tail - nose); c = nose + u * back; full = LineString([q for i in sorted(ids, key=lambda i: LineString(E[i][4]).project(Point(0, 0)) * 0 + i) for q in E[i][4]] ) if len(ids) == 1 else None
    hits = [(Point(c).distance(x), i, x) for i in ids for x in [LineString(E[i][4]).intersection(LineString([c, c + u * 700]))] if not x.is_empty]; assert hits, (term, name)
    d, i, x = min(hits, key=lambda h: h[0]); x = x if x.geom_type == 'Point' else x.centroid; X = np.array([x.x, x.y]); l = LineString(E[i][4]); s = l.project(Point(X)); v = np.array(l.interpolate(min(s + 5, l.length)).coords[0]) - np.array(l.interpolate(max(s - 5, 0)).coords[0]); v /= np.linalg.norm(v)
    # v runs along the lane away from the taxiway (that is how the lanes are laid out)
    R = min(R, d - 40); n, p = node(c), node(X - u * R); E.append([n, p, '', 'stand', [N[n], N[p]]]); made = 0
    for sg in ways:
        t = X + v * sg * R
        if min(LineString(E[k][4]).distance(Point(t)) for k in ids) > 25: continue
        k = split(ids, t); add(p, k, bez(N[p], X, N[k])[1:-1]); made += 1
    assert made, (term, name)
    g = dict(id=f'{term}:{name}', name=name, term=term, node=n, push=p, hdg=round(math.degrees(math.atan2(-u[0], -u[1])) % 360, 1), blocks=[f'{term}:{b}' for b in blocks], remote=True, spur=True, hangar=True, bay=bay)
    for along in (130, 90, 60, 30, 0):
        q = X + v * along; e = min((LineString(E[k][4]).distance(Point(q)), k) for k in ids)
        if e[0] < 12: g.update(pushTo=r1(q), pushHdg=round(math.degrees(math.atan2(-v[0], -v[1])) % 360, 1), pushK=.45); break
    G[g['id']] = g; A['gates'].append(g)
# ---- American
sd = lane(near((-5701, 6079)), [aa(*p) for p in ((820, 362), (640, 361), (560, 358.5), (490, 356))])
sc = lane(near((-5717, 5366)), [aa(*p) for p in ((900, 598.5), (744, 596), (738, 600), (730, 604), (721, 606), (499, 602))])
T = 'HGRAAL'
for k, (x, y, y2) in {'1': (949, 238, 336), '2': (875, 238, 336), '3': (921, 479, 385), '4': (840, 479, 385)}.items(): place(T, k, aa(x, y), aa(x, y2), sd, 100)
place(T, '4X', aa(873, 480), aa(816, 413), sd, 80, blocks=('3', '4')); [G[f'{T}:{k}']['blocks'].append(f'{T}:4X') for k in ('3', '4')]
for k, (x, y) in {'5': (935.5, 504), '6': (881, 503), '7': (826, 496)}.items(): place(T, k, aa(x, y), aa(x - 1, 575), sc, 95)
place(T, '8', aa(671, 673), aa(712, 641), sc, 72, ways=(-1,)); place(T, '9', aa(587, 673), aa(625, 642), sc, 72, ways=(-1,)); place(T, '10', aa(500, 663.5), aa(524, 646), sc, 60, ways=(-1,))
for k, x in {'N1': 702, 'N2': 648, 'N3': 564, 'N4': 511}.items(): place(T, k, aa(x, 411 + 55), aa(x, 380), sd, 75, bay=True, R=75)
for k, x in {'S1': 676, 'S2': 616, 'S3': 556}.items(): place(T, k, aa(x + 3, 563 - 55), aa(x, 585), sc, 75, bay=True, R=70)
# ---- JetBlue
# TT onto the ramp in one line from the west, and round in a curve from the east, as on the chart (it had a bend at the ramp's edge)
q = near((-3055, 4744)); m = near((-3071.6, 4696)); w = near((-3224.3, 4629.9)); e_ = near((-3002.7, 4556.6))
for e in E:
    if e[2] == 'TT' and m in e[:2]: e[3] = 'void'
def twy(a, b, mid): E.append([a, b, 'TT', 'twy', [N[a], *map(r1, mid), N[b]]])
Q = np.array(N[q], float); J = np.array([-3254, 4639.]); w = near((-3340.4, 4665.7)); u_ = (Q - J) / np.linalg.norm(Q - J)
twy(q, w, bez(J + u_ * 85, J, N[w])[:-1]); twy(q, e_, bez(Q - u_ * 35, (-3135, 4600), N[e_], 14)[:-1])
for l in A['twyLabels']:
    if l[2] == 'TT': l[0], l[1] = [round(float(v), 1) for v in Q - u_ * 75]
tt = lane(near((-3055, 4744)), [b6(470, 469), b6(544.5, 426.5)]); T = 'HGRJBU'
g1 = b6(508, 360); u = (b6(535, 407) - g1) / np.linalg.norm(b6(535, 407) - g1); c = g1 + u * 65; n, p = node(c), node(b6(535, 407)); E.append([n, p, '', 'stand', [N[n], N[p]]])
k = split(tt, b6(530, 435)); add(p, k, [b6(538.5, 413), b6(541.5, 419), b6(541.5, 425), b6(538, 430.5)])
G[T + ':1'] = dict(id=T + ':1', name='1', term=T, node=n, push=p, hdg=round(math.degrees(math.atan2(-u[0], -u[1])) % 360, 1), blocks=[], remote=True, spur=True, hangar=True, bay=False); A['gates'].append(G[T + ':1'])
place(T, '2', b6(560, 499), b6(535, 461), tt, 75, R=60); place(T, '3', b6(520, 520), b6(491, 478), tt, 75)
for k, (x, y) in {'N1': (476, 434), 'N2': (455, 446), 'N3': (434, 458)}.items(): place(T, k, b6(x - 3 * 7.2, y - 7 * 7.2 / 1.18), b6(x + 3, y + 5.6), tt, 72, bay=True, R=48)
for t in ('HGRAAL', 'HGRJBU'):
    q = [g for g in A['gates'] if g['term'] == t]; A['terminals'].append(dict(name=t, center=r1(np.mean([N[g['node']] for g in q], axis=0)), gates=[g['node'] for g in q])); print(t, len(q), 'stands, of them in the hangar', sum(g['bay'] for g in q))
json.dump(A, open(sys.argv[2], 'w'))
