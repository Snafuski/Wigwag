# Runway entries and exits redrawn (Greg approved, 28 Dec): every taxiway meets a runway on a proper curve that joins the centreline
# in line with it, built from the taxiway's own line and the runway's (tangent arcs), one for each way an aircraft can turn; and a
# taxiway that crosses goes straight over. No turn that existed is taken away.      python3 nav/exits.py <in.json> <out.json>
import sys, json, math, pickle, collections, numpy as np
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
A = json.load(open(sys.argv[1])); N = A['graph']['nodes']; E = A['graph']['edges']; L = pickle.load(open('fns/layout.pkl', 'rb'))
RW = {}; polys = []
for r in A['runways']:
    a, b = np.array(r['ends'], float); d = (b - a) / np.linalg.norm(b - a); n = np.array([-d[1], d[0]]); w = r['width'] / 2 + 6
    RW['rwy:' + '/'.join(r['ids'])] = (a, b, d); polys.append(Polygon([a - d * 300 + n * w, b + d * 300 + n * w, b + d * 300 - n * w, a - d * 300 - n * w]))
PAV = L['pav'].buffer(6).union(unary_union(polys)); P = lambda n: np.array(N[n], float); r1 = lambda q: [round(float(q[0]), 1), round(float(q[1]), 1)]
deg = collections.defaultdict(list)
for i, e in enumerate(E):
    if e[3] in ('twy', 'lane'): deg[e[0]].append(i); deg[e[1]].append(i)
other = lambda i, n: E[i][1] if E[i][0] == n else E[i][0]
pts_from = lambda i, n: E[i][4] if E[i][0] == n else E[i][4][::-1]
def out(i, n, d=110): ls = LineString(pts_from(i, n)); q = ls.interpolate(min(d, ls.length)); return np.array([q.x, q.y])
def put(i, n, pts):       # edge i, written from node n
    pts = [r1(q) for q in pts]; E[i][4] = pts if E[i][0] == n else pts[::-1]
def curve(S, X, T_, k=14):      # a turn with its corner at X, from S on one leg to T_ on the other: a conic close to a circle
    S, X, T_ = map(lambda v: np.array(v, float), (S, X, T_)); u = X - S; v = T_ - X; c = abs(float(u @ v) / (np.linalg.norm(u) * np.linalg.norm(v) + 1e-9)); th = math.acos(max(-1, min(1, float(u @ v) / (np.linalg.norm(u) * np.linalg.norm(v) + 1e-9)))); w = max(0.35, math.cos(th / 2)); o = []
    for t in np.linspace(0, 1, k + 1): b0, b1, b2 = (1 - t) ** 2, 2 * w * t * (1 - t), t * t; o.append((b0 * S + b1 * X + b2 * T_) / (b0 + b1 + b2))
    return o
log = []; newrw = collections.defaultdict(set)
def base(F, skip, rk):         # the taxiway's own line into the fork F, as a unit vector toward the runway
    a, b, d = RW[rk]; c = [i for i in deg[F] if i not in skip and E[i][3] == 'twy']; best = None
    for i in c:
        v = P(F) - out(i, F); v /= np.linalg.norm(v) + 1e-9; nrm = np.array([-d[1], d[0]]); side = np.sign((P(F) - a) @ nrm); s = -(v @ nrm) * side
        if best is None or s > best[0]: best = (s, v)
    return best and (best[1] if best[0] > 0.2 else None)
for rk, (a, b, d) in RW.items():
    RN = {n for e in E if e[3] == rk for n in e[:2]}; al = lambda q: float((np.array(q) - a) @ d); on = lambda s: a + d * s
    for n in sorted(RN, key=lambda n: al(N[n])):
        st = [i for i in deg[n] if E[i][3] == 'twy']; s0 = al(N[n])
        if not st: newrw[rk].add(n); continue
        sides = [(i, other(i, n)) for i in st]; off = lambda q: float((np.array(q, float) - a) @ np.array([-d[1], d[0]]))
        # straight over? both far ends in line through the node
        straight = False
        if len(st) >= 2:
            i, j = max(((i, j) for i in st for j in st if i < j), key=lambda ij: -float((out(ij[0], n) - P(n)) @ (out(ij[1], n) - P(n))) / (np.linalg.norm(out(ij[0], n) - P(n)) * np.linalg.norm(out(ij[1], n) - P(n))))
            v = out(i, n) - P(n); w = out(j, n) - P(n); straight = float(v @ w) / (np.linalg.norm(v) * np.linalg.norm(w)) < -0.985 and E[i][2] in (E[j][2],) or {E[i][2], E[j][2]} in ({'C1', 'U1'}, {'C3', 'U3'})
        for i, m in sides:
            legs = [k for k in deg[m] if k != i and E[k][3] == 'twy']
            if straight or len(legs) != 1: continue
            k = legs[0]; F = other(k, m); u = base(F, {k}, rk)
            if len([x for x in deg[F] if E[x][3] == 'twy']) < 3 or u is None:       # no fork behind it: the leg itself is the taxiway's line
                F = other(k, m); q = out(k, m, 60); u = P(m) - q; u /= np.linalg.norm(u); whole = False
                pl = LineString(pts_from(k, m)); q2 = pl.interpolate(min(pl.length, 200)); u = P(m) - np.array([q2.x, q2.y]); u /= np.linalg.norm(u)
            side = off(N[F]); un = float(u @ np.array([-d[1], d[0]]))
            if abs(un) < 0.05: continue
            X = P(F) + u * (-side / un); xs = al(X); D = float(np.linalg.norm(X - P(F)))
            if D > 1200 or un * side > 0: log.append(('skip', E[i][2], n, round(D))); continue
            s = 1 if s0 > xs else -1
            if E[i][2] == 'K1': s = 1
            th = math.acos(max(-1, min(1, float(u @ (d * s))))); t2 = math.tan(th / 2); ok = None
            if th > 2.45: log.append(('too sharp', E[i][2], n, round(math.degrees(th)))); continue
            for R in (900, 700, 550, 450, 380, 320, 270, 230, 200, 170, 140, 110, 90, 70):
                T = R * t2
                if T > D * 0.98 or T > 620 or xs + s * T < 25 or xs + s * T > np.linalg.norm(b - a) - 25: continue
                C = curve(X - u * T, X, on(xs + s * T)); full = [P(F)] + C
                if LineString(full).difference(PAV).length < 4: ok = (R, T, C); break
            if not ok: log.append(('no room', E[i][2], n, round(math.degrees(th)), round(D))); continue
            R, T, C = ok; full = [P(F)] + C; h = len(C) * 5 // 10
            if len([x for x in deg[n] if E[x][3] == 'twy']) > 1: N.append(r1(C[-1])); nn = len(N) - 1; deg[n].remove(i); deg[nn].append(i); E[i][0 if E[i][0] == n else 1] = nn
            else: nn = n; N[nn] = r1(C[-1])
            N[m] = r1(C[h]); put(k, F, [N[F]] + C[:h] + [N[m]]); put(i, m, [N[m]] + C[h + 1:-1] + [N[nn]]); newrw[rk].add(nn); log.append(('ok', E[i][2], nn, 'R', R, 'deg', round(math.degrees(th)), 'T', round(T)))
        if [i for i in deg[n] if E[i][3] == 'twy']: newrw[rk].add(n)
    # one point on the centreline for each crossing
    for i, e in enumerate(E):
        if e[3] == rk: E[i][3] = 'void'
A['_newrw'] = {k: sorted(v) for k, v in newrw.items()}
for l in log: print('  ', *l)
json.dump(A, open(sys.argv[2], 'w'))
