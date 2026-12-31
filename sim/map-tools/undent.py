# A taxiway runs straight through its junctions. The lines traced from the pavement dipped toward every side taxiway (its fillets
# pull the middle of the pavement over); here each such dip is taken out: the junction goes onto the straight line and the side
# taxiway is brought up to it.      python3 nav/undent.py <in.json> <out.json>
import sys, json, math, pickle, collections, numpy as np
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union, substring
A = json.load(open(sys.argv[1])); N = A['graph']['nodes']; E = A['graph']['edges']; L = pickle.load(open('fns/layout.pkl', 'rb')); polys = []
for r in A['runways']:
    a, b = np.array(r['ends'], float); d = (b - a) / np.linalg.norm(b - a); n = np.array([-d[1], d[0]]) * (r['width'] / 2 + 6); polys.append(Polygon([a - d * 300 + n, b + d * 300 + n, b + d * 300 - n, a - d * 300 - n]))
RWY = unary_union(polys); PAV = L['pav'].buffer(12).union(RWY); r1 = lambda q: [round(float(q[0]), 1), round(float(q[1]), 1)]
pin = {n for v in A['_newrw'].values() for n in v}
inc = collections.defaultdict(list)
for i, e in enumerate(E):
    if e[3] in ('twy', 'lane', 'stand'): inc[e[0]].append(i); inc[e[1]].append(i)
# where two taxiways cross at two points a few feet apart, one point
mg = 0
for i, e in enumerate(E):
    if e[3] != 'twy' or e[0] in pin or e[1] in pin or LineString(e[4]).length > 62 or e[0] == e[1]: continue
    a, b = e[:2]; f = lambda n: [k for k in inc[n] if k != i and E[k][3] == 'twy']
    if len(f(a)) != 2 or len(f(b)) != 2 or len(inc[a]) != 3 or len(inc[b]) != 3 or RWY.contains(Point(N[a])): continue
    m = r1((np.array(N[a]) + np.array(N[b])) / 2); e[3] = 'void'; N[a] = m
    for k in list(inc[b]):
        if k == i: continue
        if E[k][0] == b: E[k][0] = a
        if E[k][1] == b: E[k][1] = a
        inc[a].append(k)
    inc[a].remove(i); inc[b] = []; mg += 1
    for k in inc[a]:
        if E[k][0] == a: E[k][4][0] = m
        if E[k][1] == a: E[k][4][-1] = m
print('double crossings made one:', mg)
frm = lambda i, n: E[i][4] if E[i][0] == n else E[i][4][::-1]
def put(i, n, p): E[i][4] = [r1(q) for q in (p if E[i][0] == n else p[::-1])]
def at(i, n, d): ls = LineString(frm(i, n)); s = min(d, ls.length); q = ls.interpolate(s); s2 = min(s + 40, ls.length); q0 = ls.interpolate(max(0, s2 - 60)); q1 = ls.interpolate(s2); return s, np.array([q.x, q.y]), np.array([q1.x - q0.x, q1.y - q0.y])
ang = lambda u, v: math.degrees(math.acos(max(-1, min(1, float(u @ v) / (np.linalg.norm(u) * np.linalg.norm(v) + 1e-9)))))
tot = 0; worst = collections.Counter()
for win in (420, 330, 240, 160, 420, 330, 240):
    for n in list(inc):
        if n in pin or RWY.contains(Point(N[n])): continue
        tw = [i for i in inc[n] if E[i][3] == 'twy' and E[i][2]]
        for x in range(len(tw)):
            for y in range(x + 1, len(tw)):
                i, j = tw[x], tw[y]
                if E[i][2] != E[j][2] or i == j: continue
                s1, p1, d1 = at(i, n, win); s2, p2, d2 = at(j, n, win)
                if s1 < 90 or s2 < 90: continue
                c = p2 - p1; Lc = np.linalg.norm(c)
                if ang(-d1, c) > 9 or ang(d2, c) > 9 or Lc < 0.9 * (s1 + s2): continue
                o = float((np.array(N[n]) - p1) @ np.array([-c[1], c[0]])) / Lc
                if abs(o) < 3 or abs(o) > 75: continue
                q = p1 + c * float((np.array(N[n]) - p1) @ c) / Lc / Lc
                if LineString([p1, p2]).difference(PAV).length > 6: continue
                li, lj = LineString(frm(i, n)), LineString(frm(j, n)); N[n] = r1(q)
                put(i, n, [q] + (list(substring(li, s1, li.length).coords) if li.length - s1 > 1 else [li.coords[-1]])); put(j, n, [q] + (list(substring(lj, s2, lj.length).coords) if lj.length - s2 > 1 else [lj.coords[-1]]))
                for k in inc[n]:
                    if k in (i, j): continue
                    lk = LineString(frm(k, n)); s = min(max(60, 2.2 * abs(o)), lk.length); put(k, n, [q] + (list(substring(lk, s, lk.length).coords) if lk.length - s > 1 else [lk.coords[-1]]))
                tot += 1; worst[E[i][2]] = max(worst[E[i][2]], round(abs(o)))
print('dips taken out:', tot, dict(worst.most_common(20)))
json.dump(A, open(sys.argv[2], 'w'))
