# The numbered changes Greg approved on 28 Dec (pictures "JFK proposed map changes"): the pieces the general steps do not make.
# Runs after exits.py and before undent.py; the second pass ("end") runs after undent.py and lays the runway centrelines again.
import sys, json, math, collections, numpy as np
from shapely.geometry import LineString, Point
sys.path.insert(0, 'nav')
A = json.load(open(sys.argv[1])); N = A['graph']['nodes']; E = A['graph']['edges']; r1 = lambda q: [round(float(q[0]), 1), round(float(q[1]), 1)]
P = lambda n: np.array(N[n], float); live = lambda e: e[3] in ('twy', 'lane', 'stand')
def node(p): N.append(r1(p)); return len(N) - 1
def add(a, b, name, mid=(), kind='twy'): E.append([a, b, name, kind, [N[a], *map(r1, mid), N[b]]]); return len(E) - 1
def near(name, p, kinds=('twy', 'lane')): return min((LineString(e[4]).distance(Point(p)), i) for i, e in enumerate(E) if e[3] in kinds and e[2] == name)[1]
def nn(p, tol=60):
    u = {n for e in E if live(e) for n in e[:2]}; n = min(u, key=lambda n: math.dist(N[n], p)); assert math.dist(N[n], p) < tol, (p, N[n]); return n
def split(i, p, tol=12):
    e = E[i]; ls = LineString(e[4]); s = ls.project(Point(p))
    if s < tol: return e[0]
    if s > ls.length - tol: return e[1]
    q = ls.interpolate(s); a, b, acc = [e[4][0]], [], 0
    for k in range(1, len(e[4])):
        d = math.dist(e[4][k - 1], e[4][k]); (a if acc + d < s else b).append(e[4][k]); acc += d
    n = node((q.x, q.y)); E.append([n, e[1], e[2], e[3], [N[n]] + b] + e[5:]); e[1] = n; e[4] = a + [N[n]]; return n
def setpts(i, mid=()): E[i][4] = [N[E[i][0]], *map(r1, mid), N[E[i][1]]]
def curve(S, X, T_, k=10): return [tuple(((1 - t) ** 2 * np.array(S) + 1.4 * t * (1 - t) * np.array(X) + t * t * np.array(T_)) / ((1 - t) ** 2 + 1.4 * t * (1 - t) + t * t)) for t in np.linspace(0, 1, k + 1)][1:-1]
RW = {'rwy:' + '/'.join(r['ids']): (np.array(r['ends'][0], float), np.array(r['ends'][1], float)) for r in A['runways']}
def onrw(rk, p, name=None):        # a node on the centreline nearest p
    a, b = RW[rk]; q = LineString([a, b]).interpolate(LineString([a, b]).project(Point(p))); n = node((q.x, q.y)); A['_newrw'][rk].append(n); return n
def cross(n1, n2, rk, name1, name2=None):      # straight over the runway from node to node, one point on the centreline
    a, b = RW[rk]; x = LineString([N[n1], N[n2]]).intersection(LineString([a, b])); n = node((x.x, x.y)); A['_newrw'][rk].append(n); add(n1, n, name1); add(n, n2, name2 or name1); return n
def straight(ns):                  # these nodes onto the line from the first to the last, and the pieces between them straight
    a, b = P(ns[0]), P(ns[-1]); c = b - a
    for n in ns[1:-1]:
        q = a + c * float((P(n) - a) @ c) / float(c @ c); old = list(N[n]); N[n] = r1(q)
        for e in E:
            if live(e) and e[0] == n: e[4] = [N[n]] + (e[4][1:] if len(e[4]) > 2 else [e[4][-1]])
            if live(e) and e[1] == n: e[4] = (e[4][:-1] if len(e[4]) > 2 else [e[4][0]]) + [N[n]]
    for e in E:
        if e[3] == 'twy' and e[0] in ns and e[1] in ns: e[4] = [N[e[0]], N[e[1]]]
if sys.argv[3] == 'first':
    R31, R22, R13 = 'rwy:13L/31R', 'rwy:4L/22R', 'rwy:13R/31L'
    def forks(name, rk, side):       # the fork a taxiway's curves leave from, on that side of the runway
        a, b = RW[rk]; d = (b - a) / np.linalg.norm(b - a); n = np.array([-d[1], d[0]]); c = collections.Counter()
        for e in E:
            if e[3] == 'twy' and e[2] in name:
                for m in e[:2]:
                    o = float((P(m) - a) @ n)
                    if side * o > 90: c[m] += 1
        u = [m for m in c if c[m] >= 2 and LineString([a, b]).distance(Point(N[m])) < 330]; return min(u, key=lambda m: LineString([a, b]).distance(Point(N[m])))
    # 1 W, 2 Y and C1/U1: straight over the runway (their curves are laid already)
    for nm, lab in ((('W',), 'W'), (('Y',), 'Y'), (('D',), 'D')):
        f1, f2 = forks(nm, R31, 1), forks(nm, R31, -1); print('  ', lab, 'over', R31, N[f1], N[f2], round(math.dist(N[f1], N[f2]))); cross(f1, f2, R31, lab)
    # 4 F straight over 22R, the way from A to F and from E to B, and Z to F
    w = next(n for i, e in enumerate(E) if e[2] == 'F' and e[3] == 'twy' for n in e[:2] if math.dist(N[n], (2415, 1565)) < 60)
    e_ = next(n for i, e in enumerate(E) if e[2] == 'F' and e[3] == 'twy' for n in e[:2] if math.dist(N[n], (2864, 1336)) < 60)
    x = cross(w, e_, R22, 'F'); z = nn((2743, 1266), 60); add(z, x, 'Z')
    # A to B northbound across F, and E to B
    a_ = split(near('A', (2080, 1539)), (2080, 1539)); b_ = split(near('B', (2443, 1712)), (2443, 1712)); f_ = split(near('F', (2262, 1590)), (2262, 1590)); add(a_, f_, 'F', [(2170, 1562)]); add(f_, b_, 'F', curve(N[f_], (2400, 1608), N[b_], 6))
    p, q = split(near('E', (2600, 2170)), (2600, 2170)), split(near('B', (2450, 1890)), (2450, 1890)); add(p, q, 'E')
    # 5 K straight to K2
    k = near('K', (-1992, -5770)); setpts(k)
    # 7 MC one line: the second goes, and its turn the other way leaves from the one that stays
    old = near('MC', (-5110, 1010)); 
    m = [i for i, e in enumerate(E) if e[2] == 'MC' and e[3] == 'twy']; print('   MC', [(i, E[i][:2], E[i][4][0], E[i][4][-1]) for i in m])
    # 8 R on across to A, A on to B, SA straight
    r_ = nn((-5180, 4106), 60); a2 = split(near('A', (-5015, 3772)), (-5015, 3772)); add(r_, a2, 'R')
    s_ = nn((-4802, 4004), 60); sb = nn((-5236, 3912), 60); add(s_, sb, 'A', [(-5000, 3925)])
    sa = near('SA', (-5120, 3870)); setpts(sa)
    # 9 Q straight from Q2 to PC
    ns = [nn(p, 90) for p in ((-10790, 4318), (-10020, 3838), (-9758, 3634), (-9466, 3518), (-9245, 3440), (-8983, 3230))]; print('   Q', ns, [N[n] for n in ns])
    N[ns[0]] = [-10800.0, 4330.0]
    for e in E:
        if live(e) and e[0] == ns[0]: e[4][0] = N[ns[0]]
        if live(e) and e[1] == ns[0]: e[4][-1] = N[ns[0]]
    straight(ns)
    # 7 MC: the second line becomes the bend into the one that stays; and that one turns toward 13R's end as well
    i0, i2 = 294, 1464; m = split(i0, (-5405, 400)); f = E[i2][0]; E[i2] = [f, m, 'MC', 'twy', [N[f], (-5480, 470), N[m]]]
    i0 = min((LineString(e[4]).distance(Point(-5440, 290)), i) for i, e in enumerate(E) if e[2] == 'MC' and e[3] == 'twy')[1]; m = split(i0, (-5440, 290)); a, b = RW[R13]; d = (b - a) / np.linalg.norm(b - a)
    u = P(m) - np.array([-5405.0, 400.0]); u /= np.linalg.norm(u); nrm = np.array([-d[1], d[0]]); X = P(m) + u * (-float((P(m) - a) @ nrm) / float(u @ nrm)); t = onrw(R13, X - d * 200); add(m, t, 'MC', curve(N[m], X, N[t]))
    # 13 Q5 round the outside of the hardstand; the ways through from Q run on to it
    ch = lambda s, cx, cy, p: (cx + (p[0] / 2 - 600) * s, cy - (p[1] / 2 - 335) * s)
    loop = [ch(3.89, -9024, 3478, p) for p in ((1512, 850), (1560, 760), (1600, 705), (1650, 681), (1700, 692), (2200, 972))] + [ch(3.91, -6024, 1563, p) for p in ((690, 20), (780, 85), (850, 150), (874, 205), (860, 255), (790, 372))]
    q5 = [i for i, e in enumerate(E) if e[2] == 'Q5' and e[3] == 'twy']; q5n = {n for i in q5 for n in E[i][:2]}; base = next(i for i in q5 if any(E[k][2] == 'Q' for k in range(len(E)) if live(E[k]) and set(E[k][:2]) & set(E[i][:2])))
    ln = LineString(loop); stops = []
    for i, e in enumerate(E):
        if e[3] != 'lane' or not (set(e[:2]) & q5n): continue
        n = next(m for m in e[:2] if m in q5n); o = e[1] if e[0] == n else e[0]
        if e[2] == 'Q4' or math.dist(N[o], (-8407, 3139)) < 60: e[3] = 'void'; continue            # the old way in from Q4
        v = P(n) - P(o); v /= np.linalg.norm(v); x = LineString([N[o], P(n) + v * 420]).intersection(ln)
        if x.is_empty: print('   no meeting', i, e[:3]); continue
        x = x if x.geom_type == 'Point' else x.geoms[0]; stops.append((ln.project(x), i, n, o, (x.x, x.y)))
    for i in q5:
        if i != base: E[i][3] = 'void'
    bn = E[base][0] if any(live(E[k]) and E[k][2] == 'Q' and E[base][0] in E[k][:2] for k in range(len(E))) else E[base][1]
    end = node(loop[-1]); E[base] = [bn, end, 'Q5', 'twy', [N[bn], N[end]]]
    q4 = min({n for e in E if e[2] == 'Q4' and live(e) for n in e[:2]}, key=lambda n: math.dist(N[n], loop[0])); prev, s0 = q4, 0; from shapely.ops import substring
    for s_, i, n, o, p in sorted(stops):
        k = node(p); mid = list(substring(ln, max(s0, 1), s_).coords)[1:-1]; E.append([prev, k, 'Q5', 'lane', [N[prev], *map(r1, mid), N[k]]]); E[i] = [o, k, E[i][2], 'lane', [N[o], N[k]]]; prev, s0 = k, s_
    mid = list(substring(ln, s0, ln.length).coords)[1:-1]; E.append([prev, end, 'Q5', 'lane', [N[prev], *map(r1, mid), N[end]]])
    # 10 the FedEx ramp: one loop from C2 round to C3, each stand joined to it
    c = lambda p: ch(3.89, -1803, 6791, p); fl = [c(p) for p in ((985, 555), (1070, 408), (1098, 370), (1140, 348), (1185, 350), (1222, 375), (1240, 415), (1228, 455), (1150, 588), (1060, 740))]
    c2 = nn(c((900, 692)), 90); c3 = nn(c((1042, 776)), 90); gone = set()
    from shapely.geometry import box
    zone = box(*c((800, 790)), *c((1420, 280)))
    tw = [i for i, e in enumerate(E) if e[3] == 'lane' and zone.contains(LineString(e[4]))]
    for i in tw: E[i][3] = 'void'
    ln = LineString([N[c2]] + fl + [N[c3]]); att = []
    for g in A['gates']:
        if zone.contains(Point(N[g['push']])): att.append((ln.project(Point(N[g['push']])), g['push']))
    prev, s0 = c2, 0; done = {}
    for s_, pn in sorted(set(att)):
        t = min(max(s_ + (70 if s_ < ln.length / 2 else -70) * -1, 40), ln.length - 40) if ln.distance(Point(N[pn])) > 25 else s_       # comes onto the loop at a slant, toward the way out
        done.setdefault(round(t), []).append(pn)
    for t in sorted(done):
        q = ln.interpolate(t); k = node((q.x, q.y)); E.append([prev, k, '', 'lane', [N[prev], *map(r1, list(substring(ln, s0, t).coords)[1:-1]), N[k]]]); prev, s0 = k, t
        for pn in done[t]: E.append([pn, k, '', 'lane', [N[pn], N[k]]])
    E.append([prev, c3, '', 'lane', [N[prev], *map(r1, list(substring(ln, s0, ln.length).coords)[1:-1]), N[c3]]])
    # 14 SB on north to the Korean Air and Singapore cargo ramps
    j = lambda p: ch(3.93, -5753, 4749, p); i = min((LineString(e[4]).distance(Point(j((880, 957)))), i) for i, e in enumerate(E) if e[3] == 'lane')[1]; n = split(i, j((880, 957))); t = node(j((810, 615))); E.append([n, t, 'SB', 'lane', [N[n], *map(r1, map(j, ((845, 945), (822, 920), (811, 880)))), N[t]]])
    # 12 S straight past the cargo ramps
    up = sorted({n for e in E if e[2] == 'S' and e[3] == 'twy' for n in e[:2] if N[n][1] > 5900}, key=lambda n: -N[n][1]); straight(up)
else:
    # runway centrelines: one chain through every point where a taxiway meets it
    for rk, (a, b) in RW.items():
        d = (b - a) / np.linalg.norm(b - a); use = {n for e in E if live(e) for n in e[:2]}
        ns = sorted({n for n in A['_newrw'][rk] if n in use}, key=lambda n: float((P(n) - a) @ d))
        for n in ns:
            q = a + d * float((P(n) - a) @ d); 
            if math.dist(q, N[n]) > 0.05:
                for e in E:
                    if e[0] == n and live(e): e[4][0] = r1(q)
                    if e[1] == n and live(e): e[4][-1] = r1(q)
                N[n] = r1(q)
        for u, v in zip(ns, ns[1:]): E.append([u, v, '', rk, [N[u], N[v]]])
    for e in E:
        if live(e): e[4][0] = N[e[0]]; e[4][-1] = N[e[1]]
    # labels follow their own taxiway
    from shapely.geometry import Polygon
    rwp = [Polygon([a + n, b + n, b - n, a - n]) for a, b in RW.values() for d in [(b - a) / np.linalg.norm(b - a)] for n in [np.array([-d[1], d[0]]) * 125]]
    for l in A['twyLabels']:
        own = [LineString(e[4]) for e in E if e[3] in ('twy', 'lane') and e[2] == l[2]]
        if not own: print('   label with no line', l); continue
        c = []
        for ls in own:
            for s in np.arange(0, ls.length + 1, 25):
                q = ls.interpolate(s)
                if not any(r.contains(q) for r in rwp): c.append((q.distance(Point(l[0], l[1])), q.x, q.y))
        if c: _, l[0], l[1] = min(c); l[0] = round(l[0]); l[1] = round(l[1])
    # the strip along the hardstand that had been drawn as Q5's taxiway is ramp (Q5 runs outside it)
    from shapely.ops import unary_union
    u = np.array([0.857, -0.515]); nv = np.array([0.515, 0.857]); top = np.array([-6703.0, 2428.0]); q4 = np.array([-8465.0, 2965.0]); st = q4 + u * 250 + nv * float((top - q4) @ nv)
    band = LineString([tuple(st), tuple(top + u * -35)]).buffer(54, cap_style=2); A['exTaxi'] = [r1(p) for p in band.exterior.coords[:-1]]
    ap = [Polygon(a[0], a[1:]).buffer(0) for a in A['aprons']]; hit = [q for q in ap if q.intersects(band)]; rest = [a for a, q in zip(A['aprons'], ap) if not q.intersects(band)]
    g = unary_union(hit + [band]).buffer(8, join_style=2).buffer(-8, join_style=2)
    A['aprons'] = rest + [[[r1(p) for p in r.coords[:-1]] for r in [q.exterior] + list(q.interiors)] for q in getattr(g, 'geoms', [g])]
    A.pop('_newrw', None); A.pop('_q', None)
json.dump(A, open(sys.argv[2], 'w'))
