# Junctions with the runways redrawn (Greg, 30 Dec): straight taxiway centrelines and a proper curve for each turn, no square stubs,
# no curve toward a threshold just behind; MC, N and P made one junction.     python3 nav/joins.py <in.json> <out.json>
import sys, json, math, pickle, collections, numpy as np
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union, substring
A = json.load(open(sys.argv[1])); N = A['graph']['nodes']; E = A['graph']['edges']; L = pickle.load(open('fns/layout.pkl', 'rb'))
RW = {}; polys = []; r1 = lambda q: [round(float(q[0]), 1), round(float(q[1]), 1)]; V = lambda q: np.array(q, float); un = lambda v: v / (np.linalg.norm(v) + 1e-9)
for r in A['runways']:
    a, b = V(r['ends'][0]), V(r['ends'][1]); d = un(b - a); n = np.array([-d[1], d[0]]); w = r['width'] / 2
    RW['/'.join(r['ids'])] = (a, b, d); polys.append(Polygon([a + n * w, b + n * w, b - n * w, a - n * w]))
PAV = L['pav'].buffer(1).union(unary_union(polys)); PM = {m: PAV.buffer(-m) for m in (34, 26, 18, 10, 2)}
P = lambda n: V(N[n]); kill = lambda i: E[i].__setitem__(3, 'void')
def killx(nm, a, b):
    k = [i for i, e in enumerate(E) if {a, b} == set(e[:2]) and e[2] == nm and e[3] == 'twy']; assert k, (nm, a, b); [kill(i) for i in k]
def node(p): N.append(r1(p)); return len(N) - 1
def add(a, b, nm, pts=None): pts = [r1(q) for q in (pts or [N[a], N[b]])]; pts[0] = list(N[a]); pts[-1] = list(N[b]); E.append([a, b, nm, 'twy', pts]); return len(E) - 1
def conic(S, X, T, k=16):
    S, X, T = V(S), V(X), V(T); th = math.acos(max(-1, min(1, float(un(X - S) @ un(T - X))))); w = math.cos(th / 2); o = []
    for t in np.linspace(0, 1, k + 1): b0, b1, b2 = (1 - t) ** 2, 2 * w * t * (1 - t), t * t; o.append((b0 * S + b1 * X + b2 * T) / (b0 + b1 + b2))
    return o
def meet(p, u, q, v): t = np.linalg.solve(np.array([[u[0], -v[0]], [u[1], -v[1]]]), q - p); return p + u * t[0]
frm = lambda i, n: E[i][4] if E[i][0] == n else E[i][4][::-1]
def cut(pt, names):          # a node on the taxi line at pt: one that is there, or the line split
    pt = V(pt); best = min((LineString(e[4]).distance(Point(pt)), i) for i, e in enumerate(E) if e[3] == 'twy' and e[2] in names); i = best[1]; assert best[0] < 6, (names, pt, best); e = E[i]
    for n in e[:2]:
        if np.linalg.norm(P(n) - pt) < 14: return n
    ls = LineString(e[4]); s = ls.project(Point(pt)); q = ls.interpolate(s); m = node((q.x, q.y)); kill(i)
    a, b = list(substring(ls, 0, s).coords), list(substring(ls, s, ls.length).coords); add(e[0], m, e[2], a); add(m, e[1], e[2], b); return m
def onrw(rk, pt):            # a node on a runway centreline
    a, b, d = RW[rk]; pt = a + d * float((V(pt) - a) @ d); RN = {n for e in E if e[3] == 'rwy:' + rk for n in e[:2]}
    for n in RN:
        if np.linalg.norm(P(n) - pt) < 6: return n
    s = float((pt - a) @ d); i = next((i for i, e in enumerate(E) if e[3] == 'rwy:' + rk and min(float((P(n) - a) @ d) for n in e[:2]) <= s <= max(float((P(n) - a) @ d) for n in e[:2])), None); m = node(pt)
    if i is None: n0 = min(RN, key=lambda n: np.linalg.norm(P(n) - pt)); E.append([m, n0, '', 'rwy:' + rk, [N[m], N[n0]]]); return m
    x, y = E[i][:2]; kill(i); E.append([x, m, '', 'rwy:' + rk, [N[x], N[m]]]); E.append([m, y, '', 'rwy:' + rk, [N[m], N[y]]]); return m
log = []
def turn(nm, X, u, names, end, Rs, cap1, cap2):     # curve with its corner at X: comes in along u; end = (unit direction, function giving the end node)
    v, fin = end; th = math.acos(max(-1, min(1, float(u @ v)))); t2 = math.tan(th / 2)
    for m in (34, 26, 18, 10, 2):
        for R in Rs:
            T = R * t2
            if T > min(cap1, cap2) or R < (150 if m > 10 else 0): continue
            c = conic(X - u * T, X, X + v * T)
            if LineString(c).difference(PM[m]).length > 1: continue
            if min(LineString(e[4]).distance(Point(c[0])) for e in E if e[3] == 'twy' and e[2] in names) > 5: continue
            a = cut(c[0], names); b = fin(c[-1]); h = len(c) // 2; g = node(c[h]); add(a, g, nm, c[:h + 1]); add(g, b, nm, c[h:]); log.append('%s R %d, %d deg, room %d' % (nm, R, round(math.degrees(th)), m)); return
    log.append('%s NO ROOM %d deg at %s' % (nm, round(math.degrees(th)), r1(X)))
RS = (900, 750, 620, 520, 440, 380, 330, 290, 260, 230, 205, 185, 165, 150, 135, 120, 105, 95)
def rwturn(nm, X, u, rk, names, dirs, cap=330, room=None):
    a, b, d = RW[rk]
    for s in dirs: turn(nm, V(X), V(u), names, (d * s, lambda q, rk=rk: onrw(rk, q)), RS, cap, room or 700)
def cross(nm, rk, far):      # corner of the line far->u with the centreline
    a, b, d = RW[rk]; p, q = V(far[0]), V(far[1]); return meet(p, un(q - p), a, d), un(q - p)
R4, R4R, R31L, R31R = '4L/22R', '4R/22L', '13R/31L', '13L/31R'
# --- square stubs beside the high speed exits: turns of 150 degrees nobody makes
for nm, a, b in (('GG', 122, 206), ('GG', 206, 331), ('J', 156, 189), ('J', 189, 341), ('H', 161, 182), ('H', 182, 343), ('F', 70, 187), ('F', 187, 346), ('FB', 132, 186), ('FB', 186, 348), ('L', 278, 279), ('L', 279, 384), ('M', 85, 173), ('M', 173, 382), ('MD', 0, 210), ('MD', 210, 377)): killx(nm, a, b)
# --- 4L/22R: J, H, G straight across, with their curves
for nm, a, b in (('B', 118, 121), ('J', 118, 190), ('J', 118, 208), ('J', 233, 118), ('J', 208, 325), ('J', 233, 326), ('J', 190, 327), ('J', 125, 245), ('J', 245, 326), ('J', 125, 1172)): killx(nm, a, b)
X, _ = cross('J', R4, (N[1172], N[144])); x = onrw(R4, X); f = node(P(121) + (P(x) - P(121)) * .5); add(121, f, 'B'); add(f, x, 'J'); add(x, 1172, 'J')
rwturn('J', X, un(X - P(121)), R4, 'JB', (1, -1), 390); rwturn('J', X, un(X - P(1172)), R4, 'J', (1, -1))
for nm, a, b in (('H', 31, 45), ('H', 45, 222), ('H', 45, 193), ('H', 235, 45), ('H', 17, 246), ('H', 193, 328), ('H', 235, 329), ('H', 246, 329), ('H', 222, 1547), ('H', 17, 1159)): killx(nm, a, b)
X, _ = cross('H', R4, (N[1159], N[53])); x = onrw(R4, X); add(31, x, 'H'); add(x, 1159, 'H'); rwturn('H', X, un(X - P(31)), R4, 'H', (1, -1), 300); rwturn('H', X, un(X - P(1159)), R4, 'H', (1, -1))
for nm, a, b in (('G', 97, 1169), ('G', 237, 1284), ('G', 97, 247), ('G', 237, 332), ('G', 247, 332), ('G', 1284, 15), ('G', 1284, 1285)): killx(nm, a, b)
X = P(332); add(15, 332, 'G'); add(332, 1169, 'G'); rwturn('G', X, un(X - P(15)), R4, 'G', (1, -1), 300); rwturn('G', X, un(X - P(1169)), R4, 'G', (1, -1))
# --- F and Z at 4L/22R: F straight across, Z up the middle of its pavement and on to 22R in a gentle curve
for nm in 'FZ':
    for i, e in enumerate(E):
        if e[2] == nm and e[3] == 'twy' and set(e[:2]) & {249, 248, 181, 239, 250, 1549, 334, 1548, 1562, 333}: kill(i)
killx('Z', 26, 1177)
f27 = next(e[0] if e[1] == 1161 else e[1] for e in E if e[2] == 'F' and e[3] == 'twy' and 1161 in e[:2] and 105 not in e[:2])
i = next(i for i, e in enumerate(E) if e[2] == 'F' and e[3] == 'twy' and set(e[:2]) == {1161, f27}); kill(i)
a, b, d = RW[R4]; X = a + d * float((P(1161) - a) @ d); x = onrw(R4, X); add(238, x, 'F'); add(x, 1161, 'F')
rwturn('F', X, un(X - P(238)), R4, 'F', (1, -1), 360); rwturn('F', X, un(X - P(1161)), R4, 'F', (1, -1))
old = LineString(next(e[4] for e in E if e[2] == 'Z' and set(e[:2]) == {26, 1177})); mid = [q for q in old.coords if q[1] < 150]; mid = mid if mid[0][1] < mid[-1][1] else mid[::-1]
Zt = V((2735, 1010)); u = un(Zt - V((2731, 800))); XZ = meet(Zt, u, a, d); z = node(XZ - u * 12)
add(26, z, 'Z', [N[26]] + [q for q in mid if q[1] > N[26][1] + 1] + [(2668, 170), (2677, 250), (2694, 400), (2711, 550), (2725, 700), (2731.5, 850), Zt, N[z]])
S = XZ; T = 230; c = conic(XZ - u * min(T, np.linalg.norm(XZ - Zt)), XZ, XZ + d * min(T, np.linalg.norm(XZ - Zt))); s0 = cut(c[0], 'Z'); g = node(c[8]); add(s0, g, 'Z', c[:9]); add(g, onrw(R4, c[-1]), 'Z', c[8:])
# Z to F westbound across the runway: its own curve, F's line met past the centreline
fw = un(P(238) - X); XF = meet(Zt, u, X, fw); turn('Z', XF, u, 'Z', (fw, lambda q: cut(q, 'F')), RS, 330, 330)
for i in range(len(E)):
    if E[i][3] == 'twy' and z in E[i][:2]: kill(i)
# --- 4L: K only toward the runway ahead, not back at the threshold
killx('K', 108, 207); killx('K', 207, 319)
# --- 4R/22L at Z: one smooth line, and a curve up the runway, not at the threshold
for nm, a_, b_ in (('Z', 254, 1178), ('Z', 1178, 63), ('Z', 63, 111), ('Z', 254, 340)): killx(nm, a_, b_)
a, b, d = RW[R4R]; C1, C2 = V((1706, -4715)), V((1842, -5172)); X = meet(V((2114, -5188)), un(V((2114, -5188)) - C2), a, d); A0 = P(111); w = lambda p, q, t: p + un(q - p) * t
c1 = conic(w(C1, A0, 165), C1, w(C1, C2, 165)); c2 = conic(w(C2, C1, 205), C2, w(C2, X, 205)); N[63] = r1(c1[8]); s1 = node(w(C2, X, 215))
add(111, 63, 'Z', [A0] + c1[:9]); add(63, s1, 'Z', c1[8:] + c2 + [N[s1]]); x = node(w(X, C2, 30)); xe = add(s1, x, 'Z'); rwturn('Z', X, un(X - C2), R4R, 'Z', (1,), 330)
for i in range(len(E)):
    if E[i][3] == 'twy' and x in E[i][:2]: kill(i)          # nothing left hanging past the curve
# --- 31L: JA and Z turn right on to it
for a_, b_ in ((143, 220), (220, 392)): killx('JA', a_, b_)
u = un(P(143) - P(1170)); a, b, d = RW[R31L]; X = meet(P(143), u, a, d); x = node(X - u * 20); add(143, x, 'JA'); s31 = -1 if d[0] > 0 else 1; rwturn('JA', X, u, R31L, ('JA',), (s31,), 330)
for i in range(len(E)):
    if E[i][3] == 'twy' and x in E[i][:2]: kill(i)
X = P(393); rwturn('Z', X, un(X - P(82)), R31L, 'Z', (s31,), 330)
# --- MC, N and P: one junction, MC square to the runway
MCE = {274, 275, 1569, 1570, 1398, 1571}; [kill(i) for i, e in enumerate(E) if e[2] == 'MC' and e[3] == 'twy' and set(e[:2]) & MCE]
for a_, b_ in ((30, 1279), (274, 30), (1279, 1399), (1312, 274)): killx('P', a_, b_)
killx('N', 30, 1376)
X = a + d * float((V((-5655, 222)) - a) @ d); n_ = np.array([-d[1], d[0]]); n_ = n_ if n_[1] > 0 else -n_; J = meet(X, n_, P(1399), un(P(1312) - P(1399))); 
j = node(J); x = onrw(R31L, X); m = node((X + J) / 2); iw = next(i for i, e in enumerate(E) if e[2] == 'P' and e[3] == 'twy' and set(e[:2]) == {1399, 120}); lw = LineString(frm(iw, 1399)); wp = lw.interpolate(350); w9 = node((wp.x, wp.y)); kill(iw); add(w9, 120, 'P', substring(lw, 350, lw.length).coords); add(w9, j, 'P'); add(j, 1312, 'P'); add(j, m, 'MC'); add(m, x, 'MC'); add(j, 1376, 'N')
for far, nm in ((w9, 'P'), (1312, 'P'), (1376, 'N')): v = un(P(far) - J); turn('MC', J, n_, ('MC',), (v, lambda q, nm=nm: cut(q, (nm,))), RS[4:], 205, 240)
v = un(P(w9) - J); turn('N', J, un(J - P(1376)), ('N',), (v, lambda q: cut(q, ('P',))), RS, 200, 80)
rwturn('MC', X, -n_, R31L, ('MC',), (1, -1), 230)
for i in range(len(E)):
    if E[i][3] == 'twy' and x in E[i][:2]: kill(i)
# --- ZA comes on in line with 13L/31R
a, b, d = RW[R31R]; X = P(363); u = un(X - V((2516, 3043))); turn('ZA', X, u, ('ZA',), (d if d @ u > 0 else -d, lambda q: onrw(R31R, q)), RS, 200, 300)
for i, e in enumerate(E):
    if e[2] == 'D' and e[3] == 'twy' and set(e[:2]) & {18, 145, 361, 1561, 198, 211, 227, 188, 258}: kill(i)
X = meet(P(107), un(P(36) - P(107)), a, d); xD = onrw(R31R, X); add(107, xD, 'D'); add(xD, 36, 'D')
killx('WW', 267, 357); u = un(P(267) - P(1392)); X = meet(P(267), u, a, d); x = node(X - u * 8); add(267, x, 'WW'); turn('WW', X, u, ('WW',), (d if d @ u > 0 else -d, lambda q: onrw(R31R, q)), RS, float(np.linalg.norm(X - P(267))) + 4, 300)
for i in range(len(E)):
    if E[i][3] == 'twy' and x in E[i][:2]: kill(i)
# --- crossings that had no curve at all: each turn gets one where the pavement has room for it
def crossing(nm, rk, x, names=None, cap=330):
    a, b, d = RW[rk]
    for i in [i for i, e in enumerate(E) if e[3] == 'twy' and x in e[:2]]:
        p = LineString(frm(i, x)); q = p.interpolate(min(60, p.length)); u = un(P(x) - V((q.x, q.y)))
        if abs(float(u @ d)) > .8: continue
        rwturn(E[i][2], P(x), u, rk, names or (E[i][2],), (1, -1), cap)
crossing('FB', R4, 337); crossing('YA', R4, 335); crossing('V', R31R, 355); crossing('DB', R31R, 363, ('DB',))
[killx('KE', *q) for q in ((87, 171), (171, 386), (87, 180), (180, 385))]
add(87, 386, 'KE')
crossing('E', R31R, 366); crossing('D', R31R, xD); crossing('KE', R31L, 386); crossing('K', R31L, 388)
# --- runway centrelines in order again, every point on them
for rk, (a, b, d) in RW.items():
    RN = {n for e in E if e[3] == 'rwy:' + rk for n in e[:2]}; ends = sorted(RN, key=lambda n: float((P(n) - a) @ d)); used = {n for e in E if e[3] == 'twy' for n in e[:2]}
    keep = [n for i, n in enumerate(ends) if n in used or i in (0, len(ends) - 1)]
    for e in E:
        if e[3] == 'rwy:' + rk: e[3] = 'void'
    for n, m in zip(keep, keep[1:]): E.append([n, m, '', 'rwy:' + rk, [N[n], N[m]]])
# --- 4L by the chart: K runs on past K2 to K1; the way off it onto the runway at the threshold is K2, not K
for a_, b_, was, nm in ((230, 108, 'K', 'K2'), (108, 172, 'K', 'K2'), (172, 320, 'K', 'K2'), (316, 230, 'K2', 'K')):
    k = [e for e in E if {a_, b_} == set(e[:2]) and e[2] == was and e[3] == 'twy']; assert len(k) == 1, (was, a_, b_); k[0][2] = nm
for l in A['twyLabels']:
    if l[2] == 'K2': A['twyLabels'].append([l[0], l[1], 'K']); l[0], l[1] = (round((N[230][q] + N[108][q]) / 2) for q in (0, 1)); break
for l in A['twyLabels']:            # each label back on its own line
    own = [LineString(e[4]) for e in E if e[3] in ('twy', 'lane') and e[2] == l[2]]
    if own:
        o = min(own, key=lambda x: x.distance(Point(l[0], l[1])))
        if o.distance(Point(l[0], l[1])) > 5: q = o.interpolate(o.project(Point(l[0], l[1]))); l[0], l[1] = round(q.x), round(q.y)
print(*log, sep='\n'); json.dump(A, open(sys.argv[2], 'w'))
