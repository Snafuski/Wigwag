# Taxi lines for the taxiways the graph did not have (or had in the wrong place), taken from the FAA NOTAM diagram's taxiway
# polygons: centrelines are the polygons' skeleton, stubs run straight from their junction to the ramp edge.
#   north cargo: C from C1 to C3, C2, C3, C5 north, C6, W north      west cargo: R, S, SB, SC, SD      Q1 to Q5
# Run after fns/layout.py (needs fns/layout.pkl).   python3 fns/twys.py <in.json> <out.json>
import sys, json, math, pickle, numpy as np
from shapely.geometry import LineString, Point, box
from shapely.ops import substring
sys.path.insert(0, 'fns'); from skel import Skel, smooth
A = json.load(open(sys.argv[1])); N = A['graph']['nodes']; E = A['graph']['edges']
L = pickle.load(open('fns/layout.pkl', 'rb')); TX = L['TX']; RAMP = L['ramp']; TXb = TX.buffer(2); RAMPin = RAMP.buffer(-2)
r1 = lambda pts: [[round(x, 1), round(y, 1)] for x, y in pts]
def node(p): N.append([round(float(p[0]), 1), round(float(p[1]), 1)]); return len(N) - 1
def split(i, pt, tol=30):
    """node on edge i at the point nearest pt (an end node if that is within tol)"""
    e = E[i]; ls = LineString(e[4]); s = ls.project(Point(pt))
    if s < tol: return e[0]
    if s > ls.length - tol: return e[1]
    f = ls.interpolate(s); n = node((f.x, f.y))
    a = r1(substring(ls, 0, s).coords); b = r1(substring(ls, s, ls.length).coords); a[-1] = N[n]; b[0] = N[n]
    E[i] = [e[0], n, e[2], e[3], a] + e[5:]; E.append([n, e[1], e[2], e[3], b] + e[5:]); j = len(E) - 1
    O = A.get('ops') or {}
    for bay in O.get('bays', []):
        if bay[0] == i and bay[1] > s: bay[0] = j; bay[1] = round(bay[1] - s, 1)
    for pk in O.get('parks', []):
        if pk['ei'] == i and pk['s'] > s: pk['ei'] = j; pk['s'] = round(pk['s'] - s, 1)
    for v in (A.get('restrict') or {}).values():
        if isinstance(v, list) and i in v: v.append(j)
    return n
def near(name, pt):
    c = [(LineString(e[4]).distance(Point(pt)), i) for i, e in enumerate(E) if e[3] == 'twy' and e[2] == name]; d, i = min(c); assert d < 120, (name, pt, d); return i
def cl(a, b, pad=260):
    bx = (min(a[0], b[0]) - pad, min(a[1], b[1]) - pad, max(a[0], b[0]) + pad, max(a[1], b[1]) + pad)
    S = Skel(TX.intersection(box(*bx)), bx, 2.5); p = S.path(a, b); assert p, ('no way along the taxiway', a, b)
    pts = smooth(p); far = lambda q, c: (q[0] - c[0]) ** 2 + (q[1] - c[1]) ** 2 > 55 ** 2      # straight into each junction: a skeleton hooks there
    return [[round(a[0], 1), round(a[1], 1)]] + [q for q in pts[1:-1] if far(q, a) and far(q, b)] + [[round(b[0], 1), round(b[1], 1)]]
def skpt(p, pad=200):
    bx = (p[0] - pad, p[1] - pad, p[0] + pad, p[1] + pad); S = Skel(TX.intersection(box(*bx)), bx, 2.5); return S.world(S.pts[S.snap(p)])
def run_out(j, f, limit=700):
    """from j through f, straight on to where the taxiway ends (a ramp edge, or the end of the pavement)"""
    j = np.array(j, float); v = np.array(f, float) - j; d0 = np.linalg.norm(v); v /= d0; t = 20.0
    while t < limit and TXb.contains(Point(j + v * (t + 3))) and not RAMPin.contains(Point(j + v * (t + 3))): t += 3
    return j + v * t
def add(a, b, name, pts, kind='twy'): E.append([a, b, name, kind, r1(pts)]); made.append((name, len(E) - 1)); return len(E) - 1
def stub(n, fork, name, kind='twy'):
    m = node(run_out(N[n], fork)); add(n, m, name, [N[n], N[m]], kind); return m
def reanchor(n, m, reach=75):
    """ramp lanes that came out at junction n and pass the end of the new stub: they start from the stub's end now"""
    k = 0
    for e in E:
        if e[3] != 'lane' or n not in e[:2]: continue
        pts = e[4] if e[0] == n else e[4][::-1]; ls = LineString(pts); s = ls.project(Point(N[m]))
        if ls.interpolate(s).distance(Point(N[m])) > reach or s < 15: continue
        rest = [N[m]] + r1(substring(ls, min(ls.length, s + 20), ls.length).coords)
        if e[0] == n: e[0] = m; e[4] = rest
        else: e[1] = m; e[4] = rest[::-1]
        k += 1
    return k
made = []; labels = []
def label(name, p): labels.append([round(p[0]), round(p[1]), name])
def mid(i, f=0.5): ls = LineString(E[i][4]); q = ls.interpolate(f, normalized=True); return (q.x, q.y)
def ix(a, b): return next(i for i, e in enumerate(E) if set(e[:2]) == {a, b})

# ---------------- D and DB, as the taxi network of the X-Plane apt.dat Greg supplied has them (the base graph had only the curved
# fillets here). D runs straight across 13L/31R: its south half, from the centreline to the junction with B, was missing, so a
# crossing went round by a fillet. DB runs straight across C and on to the corner where FB begins: it had stopped in a curl onto
# C westbound, FB had curled onto C eastbound, and C itself had no line through the junction.
E.append([361, 145, 'D', 'twy', [N[361], N[145]]])
_fb = E[221][4]; _k = max(range(len(_fb)), key=lambda k: _fb[k][1]); nK = node(_fb[_k])                 # the corner: the most northerly point of the old FB line
_c0 = np.array(N[310], float); _dc = np.array([2973.3, 3317.9]) - _c0; _dc /= np.linalg.norm(_dc)
def _onC(p, d): M = np.array([[d[0], -_dc[0]], [d[1], -_dc[1]]]); t = np.linalg.solve(M, _c0 - np.array(p, float)); return np.array(p, float) + np.array(d) * t[0]
_ds = np.array(N[127], float) - np.array(N[363], float); _ds /= np.linalg.norm(_ds); _dn = np.array(_fb[10], float) - np.array(_fb[9], float); _dn /= np.linalg.norm(_dn)
nJC = node((_onC(N[127], _ds) + _onC(_fb[10], _dn)) / 2)                                              # where DB crosses C
_tail = [q for q in _fb[_k + 1:] if (np.array(q) - np.array(N[nJC])) @ _dc > 60 and abs((np.array(q) - _c0) @ np.array([-_dc[1], _dc[0]])) < 15]                       # the old line's run along C, east of the junction
E[221] = [65, nK, 'FB', 'twy', _fb[:_k] + [N[nK]]]
E[226] = [nK, nJC, 'DB', 'twy', [N[nK]] + _fb[_k + 1:11] + [N[nJC]]]
E[ix(1176, 127)] = [nJC, 127, 'DB', 'twy', [N[nJC], N[127]]]
E.append([310, nJC, 'C', 'twy', [N[310], N[nJC]]]); E.append([nJC, 169, 'C', 'twy', [N[nJC]] + _tail[:-1] + [N[169]]])
# ---------------- north cargo, west end: C1, C, C2, C3
E[ix(302, 24)][2] = 'C'                                     # the straight after C1's curve is C (it had been called C2)
i = add(24, 1175, 'C', cl(N[24], N[1175])); label('C', mid(i))
m2 = stub(24, (-2385, 6765), 'C2'); label('C2', mid(len(E) - 1)); k2 = reanchor(24, m2)
k2 += reanchor(1175, m2)                                    # lanes that ran from the end of C back along it and up C2
m3 = stub(1175, (-2105, 6600), 'C3'); label('C3', mid(len(E) - 1)); k3 = reanchor(1175, m3)
for a, b in ((61, 1175), (61, 255), (255, 353)): E[ix(a, b)][2] = 'C3'   # C3 runs on down to the runway; U3 is the far side
label('C3', mid(ix(61, 1175)))
print('C2 and C3 end at the FedEx ramp;', k2 + k3, 'FedEx lanes now start from them')
# ---------------- C5 north
n = split(near('C', (-1425, 5997)), (-1425, 5997)); stub(n, (-1375, 6105), 'C5'); label('C5', mid(len(E) - 1))
# ---------------- C6 and W north of C
i74 = ix(39, 60); i327 = ix(39, 294)
c60, c294 = np.array(N[60]), np.array(N[294]); u = (c294 - c60) / np.linalg.norm(c294 - c60)
arm = np.array(cl((20, 5360), (300, 5880)), float); av = arm[-1] - arm[0]; av /= np.linalg.norm(av)     # the C6 arm's own line
t = np.linalg.solve(np.c_[u, -av], arm[0] - c60); J6 = c60 + u * t[0]                              # where it meets C
old = LineString(E[i74][4] if E[i74][0] == 60 else E[i74][4][::-1]); s = old.project(Point(J6)); N[39] = [round(J6[0], 1), round(J6[1], 1)]
pts = r1(substring(old, 0, s - 30).coords) + [N[39]]; E[i74][4] = pts if E[i74][0] == 60 else pts[::-1]
E[i327][2] = 'C'; E[i327][4] = [N[39], N[294]] if E[i327][0] == 39 else [N[294], N[39]]
K1 = node(skpt((410, 6040))); K2 = node(skpt((640, 5940))); K3 = node(skpt((650, 5830)))
i = add(39, K1, 'C6', cl(N[39], N[K1])); label('C6', mid(i, 0.45))
add(K1, K2, 'C6', cl(N[K1], N[K2]))
i = add(294, K3, 'W', cl(N[294], N[K3])); label('W', mid(i, 0.45))
add(K3, K2, 'W', cl(N[K3], N[K2]))
for K, toward, nm in ((K1, (300, 6058), 'west'), (K3, (800, 5785), 'east'), (K2, (745, 5965), 'north east')):
    end = run_out(N[K], toward); v = (end - np.array(N[K])) / np.linalg.norm(end - np.array(N[K])); m = node(end + v * 30); add(K, m, '', [N[K], N[m]], 'lane')
    k = 0
    for e in E:                                             # the cargo lanes that came out at C and W
        if e[3] == 'lane' and (294 in e[:2] or 72 in e[:2]) and e[:2] != [K, m]:
            at = 294 if 294 in e[:2] else 72; pts = e[4] if e[0] == at else e[4][::-1]; ls = LineString(pts); s = ls.project(Point(N[m]))
            if ls.interpolate(s).distance(Point(N[m])) < 260:
                rest = [N[m]] + r1(substring(ls, min(ls.length, s + 40), ls.length).coords)
                if e[0] == at: e[0] = m; e[4] = rest
                else: e[1] = m; e[4] = rest[::-1]
                k += 1
    print('  ramp lane off the', nm, 'side of the C6 and W link;', k, 'stand lanes moved onto it')

# ---------------- west cargo: R, S, SB, SC, SD
E[ix(312, 313)][2] = 'R'                                    # this stretch of R had been called SD
yc = skpt((-5410, 5362))[1]; yd = skpt((-5400, 6076))[1]                # the two rungs' own lines
jscR = split(near('R', (-5555, yc)), (-5555, yc)); jsdR = split(near('R', (-5545, yd)), (-5545, yd))
i204 = ix(151, 49); jsb = split(i204, (-5160, 4525))
for e in E:
    if e[3] == 'twy' and e[2] == 'S' and 151 in e[:2] and jsb in e[:2]: e[2] = 'SB'
M = skpt((-5268, 6455)); N[89] = [round(M[0], 1), round(M[1], 1)]
rail = LineString(cl(N[jsb], N[89], 400))                              # S, from SB up to where R joins it
def on_rail(y): q = rail.intersection(LineString([(-5600, y), (-5000, y)])); q = q if q.geom_type == 'Point' else list(q.geoms)[0]; return (q.x, q.y)
jscS = node(on_rail(yc)); jsdS = node(on_rail(yd))
def piece(a, b): sa, sb = rail.project(Point(N[a])), rail.project(Point(N[b])); pts = r1(substring(rail, sa, sb).coords); pts[0] = N[a]; pts[-1] = N[b]; return pts
i232 = ix(89, 312); pts = cl(N[89], N[312]); E[i232][2] = 'R'; E[i232][4] = pts if E[i232][0] == 89 else pts[::-1]
add(jsb, jscS, 'S', piece(jsb, jscS)); add(jscS, jsdS, 'S', piece(jscS, jsdS)); add(jsdS, 89, 'S', piece(jsdS, 89))
top = stub(89, (-5243, 6590), 'S')
add(jscR, jscS, 'SC', [N[jscR], N[jscS]]); label('SC', mid(len(E) - 1)); stub(jscR, (-5690, 5366), 'SC')
add(jsdR, jsdS, 'SD', [N[jsdR], N[jsdS]]); label('SD', mid(len(E) - 1)); stub(jsdR, (-5670, 6076), 'SD')
w = stub(151, (-5540, 4345), 'SB'); reanchor(151, w, 120)
lane = next(e for e in E if e[3] == 'lane' and 49 in e[:2] and any(g.get('term') == 'CGOUPS' and g['push'] in e[:2] for g in A['gates']))
push = lane[0] if lane[1] == 49 else lane[1]; lane[0], lane[1], lane[4] = push, jsdS, [N[push], N[jsdS]]     # the UPS stands come out onto S
A['twyLabels'] = [l for l in A['twyLabels'] if not (l[2] in ('S', 'SD', 'R', 'C2') and ((-5800 < l[0] < -4900 and 4300 < l[1] < 6800) or l[2] == 'C2'))]
for nm, p in (('R', (-5555, 5700)), ('R', (-5440, 6262)), ('R', (-5500, 4760)), ('S', (-5268, 5700)), ('S', (-5268, 4950)), ('S', (-5250, 6540)), ('S', (-5040, 4385)), ('SB', (-5262, 4470))): label(nm, p)
# ---------------- Q1 to Q5
end = run_out(N[137], (-11335, 4825)); N[142] = [round(end[0], 1), round(end[1], 1)]; i = ix(137, 142); E[i][4] = [N[137], N[142]] if E[i][0] == 137 else [N[142], N[137]]
n = split(near('Q', (-10800, 4385)), (-10800, 4385)); far = skpt((-10170, 5170)); pts = cl(N[n], far); e2 = run_out(pts[-4], pts[-1]); m = node(e2)
i = add(n, m, 'Q2', pts[:-1] + [N[m]]); label('Q2', mid(i))
for nm, at, fork in (('Q3', (-9245, 3435), (-9232, 3500)), ('Q4', (-8465, 2965), (-8435, 3040)), ('Q5', (-6890, 1995), (-6855, 2085))):
    n = split(near('Q', at), at); stub(n, fork, nm); label(nm, mid(len(E) - 1, 0.6))
# ---------------- S north of where R joins it: the FAA diagram draws it on up to the north cargo road
far = skpt((-5232, 8030)); pts = cl(N[top], far, 300); i = add(top, node(far), 'S', pts[:-1] + [far]); label('S', mid(i, 0.3)); label('S', mid(i, 0.75))
# ---------------- ZA cut the corner across the grass to B. It runs down to YA; YA runs from B through that junction to E.
i288 = ix(270, 269); J = node(skpt((2680, 2597)))
E[i288] = [270, J, 'ZA', 'twy', cl(N[270], N[J])] if E[i288][0] == 270 else [J, 270, 'ZA', 'twy', cl(N[J], N[270])]
add(269, J, 'YA', cl(N[269], N[J])); add(J, 139, 'YA', cl(N[J], N[139])); label('YA', mid(len(E) - 2))
# ---------------- NB into the Terminal 8 ramp had no name and ran on into the ramp as a taxiway: NB to the ramp edge, a ramp lane after it
i = ix(59, 114); e = E[i]; pts = e[4] if e[0] == 59 else e[4][::-1]; ls = LineString(pts); t = 20.0
while t < ls.length and not RAMPin.contains(ls.interpolate(t + 3)): t += 3
if t < ls.length - 20:
    q = ls.interpolate(t); m = node((q.x, q.y)); E[i] = [59, m, 'NB', 'twy', r1(substring(ls, 0, t).coords)]; E[i][4][-1] = N[m]
    rest = r1(substring(ls, t, ls.length).coords); rest[0] = N[m]; E.append([m, 114, '', 'lane', rest]); label('NB', mid(i))
# ---------------- names by N (Greg's marked chart; the X-Plane taxi network agrees): N is only the line from P across Q, B and A to
# the ramp. The short piece of A south of N and the piece of Q between B and A had been called N, and Q had no line of its own
# from N down to B.
E[ix(7, 69)][2] = 'A'; E[ix(69, 71)][2] = 'Q'
for l in A['twyLabels']:
    if l[2] == 'N' and abs(l[0] + 4625) < 40 and abs(l[1] - 411) < 40: l[2] = 'Q'
n = split(ix(155, 170), (-4935, 652)); _q = [N[n], N[71]]; add(n, 71, 'Q', _q if LineString(_q).difference(TX.buffer(4)).length < 5 else cl(N[n], N[71]))   # straight: the skeleton line ran up B for 40 ft before it turned off
label('A', mid(ix(69, 128))); label('B', mid(ix(71, 10)))
# ---------------- A4 (Greg): it does not stop at A. From the ramp it carries straight on across A, over the square piece of pavement, to B.
iA4 = next(i for i, x in enumerate(E) if x[2] == 'A4'); jA4 = next(n for n in E[iA4][:2] if any(x[2] == 'A' and x[3] == 'twy' and n in x[:2] for x in E))
iln = next(i for i, x in enumerate(E) if x[3] == 'lane' and not x[2] and (set(x[:2]) & set(E[iA4][:2])))          # the lane it comes up out of the ramp on
lp = E[iln][4] if E[iln][1] in E[iA4][:2] else E[iln][4][::-1]; v = np.array(lp[-1], float) - np.array(lp[-2], float); v /= np.linalg.norm(v)
ray = LineString([N[jA4], list(np.array(N[jA4]) + v * 900)]); hit = None
for i, x in enumerate(E):
    if x[3] == 'twy' and x[2] == 'B':
        q = ray.intersection(LineString(x[4]))
        if not q.is_empty and q.geom_type == 'Point' and (hit is None or Point(N[jA4]).distance(q) < hit[0]): hit = (Point(N[jA4]).distance(q), i, (q.x, q.y))
assert hit and hit[0] < 500, hit
nB = split(hit[1], hit[2]); i = add(jA4, nB, 'A4', [N[jA4], N[nB]]); label('A4', mid(i))
assert LineString(E[i][4]).difference(TX.buffer(4)).length < 5, 'A4 leaves the taxiway pavement'
# ---------------- TB (Greg): it carries on from A into the Terminal 8 ramp. To the ramp edge as TB, a ramp lane from there.
iTB = next(i for i, x in enumerate(E) if x[2] == 'TB' and x[3] == 'twy'); jTB = next(n for n in E[iTB][:2] if any(x[2] == 'A' and x[3] == 'twy' and n in x[:2] for x in E))
m = stub(jTB, skpt((-2271, 4188)), 'TB'); label('TB', mid(len(E) - 1, 0.6))
cand = sorted((Point(N[m]).distance(Point(N[n])), n) for n in {n for x in E if x[3] == 'lane' for n in x[:2]} if n != m)
for d, n in cand[:12]:
    if d < 900 and LineString([N[m], N[n]]).difference(RAMP.buffer(6)).length < 30: E.append([m, n, '', 'lane', [N[m], N[n]]]); print('  TB: ramp lane from its end to the lane junction %d ft away' % d); break
else: print('  TB: no ramp lane within reach of its end')
# ---------------- by V and WW (Greg's marked chart): B is the line that wraps round from the U junction to the VA junction (it had been
# called WW); WW is only the two legs off runway 13L/31R, a left turn to B and a right turn to B; U carries on across B to A;
# C5 comes across the runway to V and on to B.
iB = ix(264, 266); E[iB][2] = 'B'
for l in A['twyLabels']:
    if l[2] == 'WW' and LineString(E[iB][4]).distance(Point(l[:2])) < 60: l[2] = 'B'
add(264, 54, 'U', [N[264], N[54]]); label('U', mid(len(E) - 1))
jw = 267; d0 = np.array([-0.998, -0.058]); q = LineString([N[jw], list(np.array(N[jw]) + d0 * 800)]).intersection(LineString(E[iB][4])); assert q.geom_type == 'Point'
nw = split(iB, (q.x, q.y)); i = add(jw, nw, 'WW', [N[jw], N[nw]]); label('WW', mid(i))
j5 = next(n for n in E[near('C5', (-1310, 5480))][:2] if any(x[3].startswith('rwy') and n in x[:2] for x in E)); o5 = next(n for n in E[near('C5', (-1310, 5480))][:2] if n != j5)
v5 = np.array(N[j5]) - np.array(N[o5]); v5 /= np.linalg.norm(v5); ray = LineString([N[j5], list(np.array(N[j5]) + v5 * 900)]); hits = []
for i, x in enumerate(E):
    if x[3] == 'twy' and x[2] in ('V', 'B'):
        q = ray.intersection(LineString(x[4]))
        if q.geom_type == 'Point': hits.append((Point(N[j5]).distance(q), i, (q.x, q.y), x[2]))
hV = min(h for h in hits if h[3] == 'V'); nV = split(hV[1], hV[2])
hB = min(h for h in hits if h[3] == 'B' and h[0] > hV[0] + 50); nB5 = split(next(i for i, x in enumerate(E) if x[3] == 'twy' and x[2] == 'B' and LineString(x[4]).distance(Point(hB[2])) < 1), hB[2])
add(j5, nV, 'C5', [N[j5], N[nV]]); i = add(nV, nB5, 'C5', [N[nV], N[nB5]]); label('C5', mid(i))
for i in (len(E) - 1, len(E) - 2, len(E) - 3, len(E) - 4): assert LineString(E[i][4]).difference(L['pav'].buffer(4).union(TX.buffer(4))).length < 215, (E[i][2], 'leaves the pavement')
# ---------------- turn links (Greg's marked chart): where A12, A13 and LL meet A and B, an aircraft turns either way, on a curve of
# its own each way. A12 runs straight from its ramp across A to B (the ramp lane had met A 28 ft from where A12 left it).
PAVOK = L['pav'].buffer(3)
def inc(j, toward):
    """the taxi line or ramp lane that leaves junction j most nearly toward a point"""
    best = None; t0 = np.array(toward, float) - np.array(N[j], float); t0 /= np.linalg.norm(t0)
    for k, x in enumerate(E):
        if x[3] not in ('twy', 'lane') or j not in x[:2]: continue
        pts = x[4] if x[0] == j else x[4][::-1]; v = np.array(pts[min(1, len(pts) - 1)], float) - np.array(N[j], float); n_ = np.linalg.norm(v)
        if n_ > 0 and (best is None or v @ t0 / n_ > best[0]): best = (v @ t0 / n_, k)
    return best[1]
def chain_pt(j, i, r):
    """the point r ft from junction j out along line i, on through plain bends"""
    n = j; d = r
    for _ in range(6):
        e = E[i]; pts = e[4] if e[0] == n else e[4][::-1]; ls = LineString(pts)
        if d <= ls.length - 1: q = ls.interpolate(d); return (q.x, q.y)
        m = e[1] if e[0] == n else e[0]; nxt = [k for k, x in enumerate(E) if k != i and m in x[:2] and x[3] in ('twy', 'lane')]
        if len(nxt) != 1: return tuple(N[m])
        d -= ls.length; n = m; i = nxt[0]
    return tuple(N[n])
def bez(a, c, b, k=9): return [[(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1]] for t in np.linspace(0, 1, k)]
def edge_at(pt): return min((LineString(x[4]).distance(Point(pt)), k) for k, x in enumerate(E) if x[3] in ('twy', 'lane'))[1]
def turn_link(j, leg, par, name):
    for r in (110, 90, 70, 55):
        s_ = chain_pt(j, inc(j, leg), r); t_ = chain_pt(j, inc(j, par), r); c = bez(s_, N[j], t_)
        if LineString(c).difference(PAVOK).length < 3: break
    else: print('  no room for a turn link at', N[j], name); return
    ns = split(edge_at(s_), s_, 12); nt = split(edge_at(t_), t_, 12)
    if ns == nt or j in (ns, nt): print('  turn link at', N[j], name, 'not made: too close to the junction'); return
    c[0] = N[ns]; c[-1] = N[nt]; kind = 'twy' if LineString(c).intersection(RAMPin).length < 10 and LineString(c).difference(TX.buffer(8)).length < 12 else 'lane'; add(ns, nt, name, c, kind)   # a lane where it runs up a ramp entrance
iL = next(i for i, x in enumerate(E) if x[2] == 'A12' and x[3] == 'lane'); jr = next(n for n in E[iL][:2] if not any(x[2] == 'A' and n in x[:2] for x in E)); jx = next(n for n in E[near('A12', (-1200, -1800))][:2] if any(x[2] == 'A' and n in x[:2] for x in E))
E[iL] = [jr, jx, 'A12', 'lane', [N[jr], N[jx]]]
pA12 = (N[jr], N[84]); eA = (N[44], N[104])
for leg in pA12:
    for par in eA: turn_link(jx, leg, par, 'A12')
def _isjn(pt):
    for n, q in enumerate(N):
        if abs(q[0] - pt[0]) < 1 and abs(q[1] - pt[1]) < 1 and sum(1 for x in E if x[3] in ('twy', 'lane') and n in x[:2]) >= 3: return True
    return False
def tee(j, leg, pars, name, quiet=False):
    """A junction where the only ways on are left and right: the line stops short of it and a curve goes each way. No straight
    stub is left to the junction (Greg: there is no point in straight ahead when the only choices are left and right)."""
    for r in (110, 90, 70, 55):
        i0 = inc(j, leg); s_ = chain_pt(j, i0, r); cs = [bez(s_, N[j], chain_pt(j, inc(j, q), r)) for q in pars]
        if all(LineString(c).difference(PAVOK).length < 3 for c in cs) and not any(_isjn(c[0]) or _isjn(c[-1]) for c in cs): break
    else:
        if not quiet: print('  no room for the curves at', N[j], name)
        return None
    stem = []; n = j; i = i0; d = r                      # the pieces of the line from the junction out to the one the curves start on
    while True:
        e = E[i]; ln = LineString(e[4]).length; stem.append(i)
        if d <= ln - 1: break
        m = e[1] if e[0] == n else e[0]; d -= ln; n = m; i = next(k for k, x in enumerate(E) if k != i and m in x[:2] and x[3] in ('twy', 'lane'))
    k = stem[-1]; e = E[k]; pts = e[4] if e[0] == n else e[4][::-1]; ls = LineString(pts); far = e[1] if e[0] == n else e[0]
    ns = node(s_); rest = r1(substring(ls, d, ls.length).coords); rest[0] = N[ns]; E[k] = [ns, far, e[2], e[3], rest] + e[5:]
    spare = stem[:-1]; assert len(spare) <= len(cs), 'more pieces in the stub than curves to put in their place'
    for c in cs:
        nt = split(edge_at(c[-1]), tuple(c[-1]), 12); c[0] = N[ns]; c[-1] = N[nt]
        kind = 'twy' if LineString(c).intersection(RAMPin).length < 10 and LineString(c).difference(TX.buffer(8)).length < 12 else 'lane'
        if spare: q = spare.pop(0); E[q] = [ns, nt, name, kind, r1(c)]; made.append((name, q))
        else: add(ns, nt, name, c, kind)
    return ns
tee(84, N[jx], (N[99], N[291]), 'A12')
nA13 = tee(44, N[425], (N[jx], N[301]), 'A13'); label('A13', N[nA13])
tee(291, N[73], (N[84], N[150]), 'LL')
# ---------------- A15 carries on from A into the Terminal 1 ramp (Greg); MA is the next entrance east of it
from shapely.geometry import Polygon as _PgB
from shapely.ops import unary_union as _uuB
BLD = _uuB([_PgB(b).buffer(0) for b in A['buildings']])
def lane_on(m, reach=700):
    """a ramp lane from node m to the nearest lane junction it can reach in a straight line over the ramp, clear of buildings"""
    deg = {}
    for x in E:
        if x[3] == 'lane':
            for n in x[:2]: deg[n] = deg.get(n, 0) + 1
    pushes = {g['push'] for g in A['gates']} | {g['node'] for g in A['gates']}
    for d, n in sorted((Point(N[m]).distance(Point(N[n])), n) for n in deg if n != m and n not in pushes and deg[n] >= 2):
        ls = LineString([N[m], N[n]])
        if d > reach: break
        if d > 40 and ls.difference(L['pav'].buffer(3)).length < 3 and ls.distance(BLD) > 60: E.append([m, n, '', 'lane', [N[m], N[n]]]); return d
    return None
def into_ramp(j, toward, name):
    """from junction j straight toward a point, as a taxiway to the ramp edge and a ramp lane beyond"""
    j0 = np.array(N[j], float); v = np.array(toward, float) - j0; v /= np.linalg.norm(v); t = 20.0
    while t < 600 and PAVOK.contains(Point(j0 + v * (t + 3))) and not RAMPin.contains(Point(j0 + v * (t + 3))): t += 3
    m = node(j0 + v * t); i = add(j, m, name, [N[j], N[m]], 'twy' if name else 'lane'); d = lane_on(m)
    if name: label(name, mid(i, 0.6))
    print('  %s: %d ft to the ramp edge; ramp lane beyond: %s' % (name, t, ('%d ft' % d) if d else 'none within reach')); return m
jA15 = next(n for n in E[near('A15', (-4165, -20))][:2] if any(x[2] == 'A' and x[3] == 'twy' and n in x[:2] for x in E))
into_ramp(jA15, (-4002, 212), 'A15')
# ---------------- every other piece of taxiway pavement on the NOTAM diagram that still had no taxi line. Each gets the centreline of
# its own pavement, joined to the lines it meets. One that ends at a ramp is drawn to the ramp edge with a ramp lane beyond; one
# that ends at a runway is drawn on to the runway centreline (the second leg of an exit). Names are the chart's.
_parts = lambda g: [q for q in (g.geoms if hasattr(g, 'geoms') else [g]) if q.geom_type == 'Polygon' and not q.is_empty]
def uncovered():
    cov = _uuB([LineString(x[4]).buffer(70) for x in E if x[3] in ('twy', 'lane') or x[3].startswith('rwy')])
    return sorted([q for q in _parts(TX.difference(cov).buffer(-12).buffer(12)) if q.area > 6000], key=lambda q: -q.area)
# Q5 round the de-icing pad: from the end of the piece the diagram draws, along the band laid out in layout.py, to its west end;
# a ramp lane from there to the end of Q4; and the five ways through between the islands along Q, from Q straight across to it.
_u = np.array([0.857, -0.515]); _n = np.array([0.515, 0.857]); _top = np.array([-6703.0, 2428.0]); _q4 = np.array([-8465.0, 2965.0]); _st = _q4 + _u * 250 + _n * ((_top - _q4) @ _n)
e5 = near('Q5', (-6855, 2085)); n5 = next(n for n in E[e5][:2] if not any(x[2] == 'Q' and n in x[:2] for x in E)); nt5 = node(_top); nw5 = node(_st)
add(n5, nt5, 'Q5', [N[n5], [-6770.0, 2290.0], N[nt5]]); i = add(nt5, nw5, 'Q5', [N[nt5], N[nw5]]); label('Q5', mid(i, 0.3)); label('Q5', mid(i, 0.75))
e4 = near('Q4', (-8435, 3040)); n4 = next(n for n in E[e4][:2] if not any(x[2] == 'Q' and n in x[:2] for x in E)); E.append([nw5, n4, '', 'lane', [N[nw5], N[n4]]])
band = LineString(E[i][4]); qline = [k for k, x in enumerate(E) if x[3] == 'twy' and x[2] == 'Q']; CLEAR = L['pav'].buffer(-28); runs = []; cur = []
for sdist in np.arange(40, band.length - 40, 15):
    pb = band.interpolate(sdist); d, k = min((LineString(E[k][4]).distance(pb), k) for k in qline); ql = LineString(E[k][4]); pq = ql.interpolate(ql.project(pb))
    ok = 250 < d < 700 and LineString([(pq.x, pq.y), (pb.x, pb.y)]).difference(CLEAR).length < 2
    if ok: cur.append((pb, pq))
    elif cur: runs.append(cur); cur = []
if cur: runs.append(cur)
for run in runs:                                     # one straight lane through the middle of each gap between the islands
    pb, pq = run[len(run) // 2]; qe = min((LineString(E[k][4]).distance(pq), k) for k, x in enumerate(E) if x[3] == 'twy' and x[2] == 'Q')[1]
    a_ = split(qe, (pq.x, pq.y)); b_ = split(edge_at((pb.x, pb.y)), (pb.x, pb.y)); E.append([a_, b_, '', 'lane', [N[a_], N[b_]]])
print('  Q5 round the de-icing pad: %d ft; ways through between the islands along Q: %d' % (band.length, len(runs)))
NOT_ROUTES = [(-2241, -5935), (-1969, -5878), (1605, -4960), (2576, 1336), (485, 6104), (-4644, -236), (2177, 3170), (-2996, 6824), (-511, 4795)]   # pads and fillets: no route to draw
PIECE_NAMES = {(-11989, 5110): 'Q', (-6531, 1215): 'MD', (-5552, 418): 'MC', (-3761, 38): 'MA', (1680, -233): 'G', (-2631, -652): 'A14', (-3122, 4709): 'TT', (2561, -550): 'Y', (2023, 4029): 'C7'}
RWYS = [(r, LineString(r['ends'])) for r in A['runways']]
tried = []
for _pass in range(3):
    todo = [q for q in uncovered() if not any(q.distance(Point(c)) < 150 for c in NOT_ROUTES) and not any(q.representative_point().distance(Point(c)) < 40 for c in tried)]
    if not todo: break
    for q in todo:
        rp = q.representative_point(); tried.append((rp.x, rp.y)); where = [round(v) for v in tried[-1]]
        name = next((v for k, v in PIECE_NAMES.items() if q.distance(Point(k)) < 150), '')
        rc = list(q.minimum_rotated_rectangle.exterior.coords)[:4]; k0 = min((Point(rc[k]).distance(Point(rc[(k + 1) % 4])), k) for k in range(4))[1]
        ends = [np.array([(rc[k0][0] + rc[(k0 + 1) % 4][0]) / 2, (rc[k0][1] + rc[(k0 + 1) % 4][1]) / 2]), np.array([(rc[(k0 + 2) % 4][0] + rc[(k0 + 3) % 4][0]) / 2, (rc[(k0 + 2) % 4][1] + rc[(k0 + 3) % 4][1]) / 2])]
        dline = [min((LineString(x[4]).distance(Point(en)), k) for k, x in enumerate(E) if x[3] == 'twy' and x[2]) for en in ends]
        dramp = [RAMP.distance(Point(en)) for en in ends]; drw = [min(cl_.distance(Point(en)) for r, cl_ in RWYS) for en in ends]
        a = 0 if dline[0][0] <= dline[1][0] else 1; b = 1 - a            # a: the end at a taxi line; b: the other end
        ls = LineString(E[dline[a][1]][4]); axis = ends[b] - ends[a]; axis /= np.linalg.norm(axis)
        hit = LineString([list(ends[a] - axis * 260), list(ends[a] + axis * 40)]).intersection(ls)
        pr = hit if hit.geom_type == 'Point' else ls.interpolate(ls.project(Point(ends[a]))); ja = split(dline[a][1], (pr.x, pr.y))
        touch = q.buffer(30).intersection(RAMP)
        if not touch.is_empty and touch.area > 300:                       # into a ramp: from the taxi line straight to the ramp edge, a lane beyond
            cR = touch.centroid; dl, kl = min((LineString(x[4]).distance(cR), k) for k, x in enumerate(E) if x[3] == 'twy' and x[2]); ls = LineString(E[kl][4]); pr = ls.interpolate(ls.project(cR)); jr_ = split(kl, (pr.x, pr.y))
            if LineString([N[jr_], (cR.x, cR.y)]).difference(PAVOK).length < 3: into_ramp(jr_, (cR.x, cR.y), name)
            else:
                far = skpt((cR.x, cR.y), 200); pts = cl(N[jr_], far, 300); m = node(far); i = add(jr_, m, name, pts[:-1] + [N[m]], 'twy' if name else 'lane'); d = lane_on(m)
                print('  %s: %d ft along its pavement to the ramp; ramp lane beyond: %s' % (name or '-', LineString(pts).length, ('%d ft' % d) if d else 'none within reach'))
            print('      (piece near %s)' % where); continue
        if drw[b] < 175 and dline[b][0] > 60:                             # on to a runway: its centreline
            r, cl_ = min(RWYS, key=lambda rc_: rc_[1].distance(Point(ends[b]))); x = LineString([N[ja], list(np.array(N[ja]) + axis * 1200)]).intersection(cl_)
            if x.geom_type == 'Point':
                ke = min((LineString(x_[4]).distance(x), k) for k, x_ in enumerate(E) if x_[3] == 'rwy:' + '/'.join(r['ids']))[1]; nr = split(ke, (x.x, x.y), 40)
                i = add(ja, nr, name, [N[ja], N[nr]]); label(name, mid(i)); print('  %-3s piece near %s: %d ft, on to the centreline of runway %s' % (name or '-', where, LineString(E[i][4]).length, '/'.join(r['ids']))); continue
        if dline[b][0] < 135:
            ls2 = LineString(E[dline[b][1]][4]); pr2 = ls2.interpolate(ls2.project(Point(ends[b]))); jb = split(dline[b][1], (pr2.x, pr2.y))
        else: jb = node(ends[b])
        if ja == jb: print('  piece near', where, 'not drawn: both ends at one junction'); continue
        st = [N[ja], N[jb]]
        try: pts = cl(N[ja], N[jb], 300)
        except Exception: pts = st
        if LineString(st).difference(TX.buffer(6)).length < 4 or LineString(pts).length > 2.2 * LineString(st).length + 150: pts = st
        i = add(ja, jb, name, pts, 'twy' if name else 'lane')
        if name and LineString(pts).length > 150: label(name, mid(i))
        print('  %-3s piece near %s: %d ft drawn' % (name or '-', where, LineString(pts).length))
# ---------------- taxi lines that sat off the taxiway pavement: put back on the centreline where that is a better line
import numpy as _np
from shapely.geometry import Polygon as _Pg
from shapely.ops import unary_union as _uu
_rw = []
for r in A['runways']:
    e_ = _np.array(r['ends']); d_ = (e_[1] - e_[0]) / _np.linalg.norm(e_[1] - e_[0]); n_ = _np.array([-d_[1], d_[0]]); w_ = r['width'] / 2 + 40
    _rw.append(_Pg([e_[0] - d_ * 300 + n_ * w_, e_[1] + d_ * 300 + n_ * w_, e_[1] + d_ * 300 - n_ * w_, e_[0] - d_ * 300 - n_ * w_]))
_ok = TX.buffer(8).union(_uu(_rw))
for i, e in enumerate(E):
    if e[3] != 'twy': continue
    ls = LineString(e[4]); o = ls.difference(_ok).length
    if o <= 25: continue
    try: pts = cl(N[e[0]], N[e[1]], 300)
    except Exception: pts = None
    if pts:
        nl = LineString(pts); no = nl.difference(_ok).length
        if no < o - 10 and nl.length < 1.25 * ls.length + 40: e[4] = pts; print('  %s near %s: %d ft off the pavement, now %d' % (e[2] or '(no name)', [round(v) for v in ls.interpolate(0.5, normalized=True).coords[0]], o, no)); continue
    print('  %s near %s: %d ft off the pavement, left as it is (no better line along the taxiway polygons)' % (e[2] or '(no name)', [round(v) for v in ls.interpolate(0.5, normalized=True).coords[0]], o))
# ---------------- Z and H (the X-Plane apt.dat has them cross at one junction, each straight through). The base graph had only the two
# curved corners there (Z from the north onto H westbound, Z from the south onto H eastbound): nothing could stay on Z, or on H, across
# the crossing, so "G, Z" to 31L left Z at H and went round by Y. The straight lines are added; the corners stay as the turns.
def _hd(a, b): return math.degrees(math.atan2(b[0] - a[0], b[1] - a[1])) % 360
def _tangent(pts):
    """pts run from the corner's end out along the taxiway: the first point from which the line runs straight (its far heading)"""
    far = _hd(pts[-2], pts[-1])
    for k in range(len(pts) - 1):
        if abs((_hd(pts[k], pts[k + 1]) - far + 540) % 360 - 180) < 2.5: return k
    return len(pts) - 2
_iH1 = next(i for i, e in enumerate(E) if e[2] == 'H' and 304 in e[:2]); _iH2 = next(i for i, e in enumerate(E) if e[2] == 'H' and 307 in e[:2])
_p1 = E[_iH1][4] if E[_iH1][1] == 304 else E[_iH1][4][::-1]; _p1 = _p1[::-1]      # from node 304 out west along H
_p2 = E[_iH2][4] if E[_iH2][0] == 307 else E[_iH2][4][::-1]                         # from node 307 out east along H
_k1 = _tangent(_p1); _t1 = np.array(_p1[_k1], float); _w = np.array(_p1[-1], float) - _t1; _w = _w / np.hypot(*_w)      # H's line: its straight western run
# east of the crossing H carries on along the same line (the apt.dat draws it straight through): the corner from Z joins it where it comes onto that line
_k2 = next(k for k in range(1, len(_p2)) if abs((_p2[k][0] - _t1[0]) * _w[1] - (_p2[k][1] - _t1[1]) * _w[0]) < 4); _t2 = np.array(_p2[_k2], float)
# the junction: where H's straight line (through the two tangent points) crosses Z's (node 304 to node 307)
_d = _t2 - _t1; _z0 = np.array(N[304], float); _dz = np.array(N[307], float) - _z0; _M = np.array([[_d[0], -_dz[0]], [_d[1], -_dz[1]]]); _u = np.linalg.solve(_M, _z0 - _t1); _J = _t1 + _d * _u[0]
assert math.dist(_J, (2577, -2381)) < 40, _J       # the apt.dat's junction of H and Z
_nA = split(_iH1, tuple(_t1), 5); _nB = split(_iH2, tuple(_t2), 5); _nJ = node(_J)
add(_nA, _nJ, 'H', [N[_nA], N[_nJ]]); add(_nJ, _nB, 'H', [N[_nJ], N[_nB]]); add(304, _nJ, 'Z', [N[304], N[_nJ]]); add(_nJ, 307, 'Z', [N[_nJ], N[307]])
print('Z and H: one junction at', [round(v) for v in _J], '(apt.dat: 2577, -2381), H straight from', N[_nA], 'to', N[_nB], ', Z straight from', N[304], 'to', N[307])
# ---------------- Z from J to runway 31L, and J, JA and JB beside it (Greg: "Z should be continuous all the way down to where it ends
# at 31L, with turns allowing to join Y, H, J"). The apt.dat and his chart agree: Z runs straight through J to its own point on the
# runway, with a curve toward J east; J is straight from Y to Z; JB, JA and Z each meet the runway at a point of their own. The base
# graph had Z in two halves 53 ft apart along J, bows in J, and JA and Z sharing one runway point.
def _set(i, a_, b_, pts, nm):
    E[i] = [a_, b_, nm, 'twy', r1([N[a_]] + [list(p) for p in pts] + [N[b_]])] + E[i][5:]
def _void(i): E[i][3] = 'void'
for i_, nm_, ends_ in ((97, 'J', {146, 56}), (98, 'J', {56, 1165}), (217, 'Z', {56, 307}), (1323, 'Z', {146, 1167}), (128, 'Z', {82, 1167}), (201, 'Z', {82, 111}), (164, 'Z', {111, 214}), (129, 'Z', {82, 219}), (187, 'JA', {143, 225}), (89, 'JB', {51, 179})):
    assert E[i_][2] == nm_ and set(E[i_][:2]) == ends_, (i_, E[i_][:4])
_JZ = np.array((2249.0, -3732.0)); _RJB, _RJA, _RZ = (1338, -4004), (1616, -4172), (1893, -4340)      # the apt.dat's junctions
def _put(n, p): N[n] = [round(float(p[0]), 1), round(float(p[1]), 1)]
def _on(a_, b_, f): return np.array(a_, float) + (np.array(b_, float) - np.array(a_, float)) * f
_oldW, _oldE = LineString(E[98][4] if E[98][0] == 56 else E[98][4][::-1]), LineString(E[217][4] if E[217][0] == 56 else E[217][4][::-1])
_put(146, _JZ); _put(92, (1694, -3396)); _put(102, (1971, -3564))
for n_, p_ in ((391, _RJB), (392, _RJA), (393, _RZ)): _put(n_, p_)
_put(1163, _on(N[92], N[391], .3)); _put(51, _on(N[92], N[391], .6)); _put(196, _on(N[92], N[391], .85))
_put(1170, _on(N[102], N[392], .3)); _put(143, _on(N[102], N[392], .6)); _put(220, _on(N[102], N[392], .85))
_put(1167, _on(_JZ, _RZ, .4)); _put(82, _on(_JZ, _RZ, .7)); _put(219, _on(_JZ, _RZ, .85)); _put(214, _on(_RZ, N[111], .5))
for i_ in (142, 141, 157, 1319, 87, 88, 495, 156, 1326, 188, 497, 1323, 128, 129, 500, 499, 164): _set(i_, E[i_][0], E[i_][1], [], E[i_][2])
E[500][2] = E[499][2] = 'Z'
for i_ in (89, 496, 187, 498, 201): _void(i_)
for i_ in (520, 521, 522, 523, 524):
    if i_ < len(E) and E[i_][3].startswith('rwy:13R'): E[i_][4] = [N[E[i_][0]], N[E[i_][1]]]
# J east of Z: straight on to where the old line comes onto it; Z north of J: the same; and the curve between them
_sE = _oldW.project(Point((2466, -3864))); _sN = min((k for k in range(150, 600, 10)), key=lambda k: abs(_oldE.interpolate(k).distance(Point(_JZ)) - 330))
_qE, _qN = _oldW.interpolate(_sE), _oldE.interpolate(_sN); _nE, _nN = node((_qE.x, _qE.y)), node((_qN.x, _qN.y))
E[98] = [_nE, 1165, 'J', 'twy', r1(substring(_oldW, _sE, _oldW.length).coords)] + E[98][5:]; E[98][4][0] = N[_nE]
E[217] = [_nN, 307, 'Z', 'twy', r1(substring(_oldE, _sN, _oldE.length).coords)] + E[217][5:]; E[217][4][0] = N[_nN]
E[97] = [146, _nE, 'J', 'twy', [N[146], N[_nE]]] + E[97][5:]; add(146, _nN, 'Z', [N[146], N[_nN]])
add(_nN, _nE, 'J', [[(1 - t_) ** 2 * N[_nN][0] + 2 * t_ * (1 - t_) * _JZ[0] + t_ ** 2 * N[_nE][0], (1 - t_) ** 2 * N[_nN][1] + 2 * t_ * (1 - t_) * _JZ[1] + t_ ** 2 * N[_nE][1]] for t_ in np.linspace(0, 1, 11)])
print('Z straight through J at', N[146], 'to 31L at', N[393], '; JB at', N[391], ', JA at', N[392], '; Z north of J from', N[_nN], ', J east from', N[_nE])
# ---------------- crossings drawn as two halves that met the runway centreline at two different points (V, DB, K at 13R/31L): the
# halves could not be joined across the runway. One crossing point, on the straight line between the far ends of the two halves.
_rn = {}
for e in E:
    if e[3].startswith('rwy'): _rn.setdefault(e[0], e[3]); _rn.setdefault(e[1], e[3])
_att = {}
for i, e in enumerate(E):
    if e[3] == 'twy':
        for n in e[:2]:
            if n in _rn: _att.setdefault(n, []).append(i)
_done = set()
for a_ in sorted(_att):
    for b_ in sorted(_att):
        if b_ <= a_ or a_ in _done or b_ in _done or len(_att[a_]) != 1 or len(_att[b_]) != 1 or _rn[a_] != _rn[b_]: continue
        ia, ib = _att[a_][0], _att[b_][0]
        if E[ia][2] != E[ib][2] or Point(N[a_]).distance(Point(N[b_])) > 60: continue
        fa = E[ia][0] if E[ia][1] == a_ else E[ia][1]; fb = E[ib][0] if E[ib][1] == b_ else E[ib][1]
        r = next(r for r in A['runways'] if '/'.join(r['ids']) == _rn[a_][4:]); cen = LineString(r['ends']); x = LineString([N[fa], N[fb]]).intersection(cen)
        if x.is_empty or x.geom_type != 'Point' or x.distance(Point(N[a_])) > 80: continue
        if LineString([N[fa], N[fb]]).difference(L['pav'].buffer(3).union(_uu(_rw))).length > 5: continue
        old = list(N[a_]); N[a_] = [round(x.x, 1), round(x.y, 1)]
        for e in E:                                  # everything that ended at the moved node ends at its new place
            if e[0] == a_ and e[4][0] == old: e[4][0] = list(N[a_])
            if e[1] == a_ and e[4][-1] == old: e[4][-1] = list(N[a_])
        E[ia][4] = [N[fa], N[a_]] if E[ia][0] == fa else [N[a_], N[fa]]
        E[ib] = ([fb, a_] if E[ib][0] == fb else [a_, fb]) + [E[ib][2], E[ib][3], [N[fb], N[a_]] if E[ib][0] == fb else [N[a_], N[fb]]] + E[ib][5:]
        _done |= {a_, b_}; print('  %s across %s: its two halves now meet at one point %s (they ended %d ft apart)' % (E[ia][2], _rn[a_][4:], N[a_], Point(old).distance(Point(N[b_]))))
# ---------------- ZA and DB at runway 13L/31R as the apt.dat has them (Greg: "ZA DB behavior should follow the x-plane file"): ZA comes onto
# the runway at the point where DB crosses the centreline, and DB runs straight on across B to A, not round by the B fillets.
_za = next(i for i, e in enumerate(E) if e[2] == 'ZA' and 365 in e[:2] and e[3] == 'twy')
_rdb = next(n for i, e in enumerate(E) if e[2] == 'DB' and e[3] == 'twy' for n in e[:2] if any(x[3].startswith('rwy') and n in x[:2] for x in E))
_o = E[_za][0] if E[_za][1] == 365 else E[_za][1]; E[_za] = [_o, _rdb, 'ZA', 'twy', r1([N[_o], (2516, 3043), N[_rdb]])] + E[_za][5:]
_nD = split(ix(295, 296), (2042, 2943), 5); _i3 = next(i for i, e in enumerate(E) if e[2] == 'DB' and e[3] == 'twy' and 295 in e[:2]); _nS = split(_i3, (1880, 2824), 5)
add(162, _nD, 'DB', [N[162], N[_nD]]); add(_nD, _nS, 'DB', [N[_nD], N[_nS]])
print('ZA meets the runway where DB crosses it', N[_rdb], '; DB straight across B at', N[_nD], 'to', N[_nS])
# ---------------- every T junction of two taxiways gets the same: the taxiway that ends there stops short and curves each way onto the
# one it meets. Only where the X-Plane apt.dat Greg supplied has those two taxiways meeting at that place; the rest are left as
# they were and listed.
import math as _m
XP = json.load(open('xp/jfk_xp.json')); _xn = {}
for a_, b_, _knd, nm_ in XP['edges']:
    for n_ in (a_, b_): _xn.setdefault(str(n_), set()).add(nm_)
XJ = [(XP['nodes'][n_], nm_) for n_, nm_ in _xn.items() if len(nm_) >= 2]; XPN = {x[3] for x in XP['edges'] if x[3]}
def _out(n, k, d=100.0):
    x = E[k]; pts = x[4] if x[0] == n else x[4][::-1]; ls = LineString(pts); q = ls.interpolate(min(d, ls.length)); return np.array([q.x, q.y])
def _kink(n, a_, b_):
    va = _out(n, a_) - np.array(N[n]); vb = _out(n, b_) - np.array(N[n]); c_ = va @ vb / (np.linalg.norm(va) * np.linalg.norm(vb) + 1e-9); return 180 - _m.degrees(_m.acos(max(-1, min(1, c_))))
_rwn = {n for x in E if x[3].startswith('rwy') for n in x[:2]}; done_t = 0; left_t = []; done_l = []
for j in range(len(N)):
    at = [k for k, x in enumerate(E) if j in x[:2] and x[3] != 'road']
    if j in _rwn or len(at) != 3 or any(E[k][3] != 'twy' for k in at): continue
    if math.dist(N[j], N[_nJ]) < 300: continue          # the corners of the Z and H crossing, made whole above: not T junctions
    pr = min(((a_, b_) for a_ in at for b_ in at if a_ < b_), key=lambda ab: _kink(j, *ab))
    if _kink(j, *pr) > 25: continue
    leg = next(k for k in at if k not in pr); ln = E[leg][2]; tn = E[pr[0]][2] or E[pr[1]][2]; where = [round(v) for v in N[j]]
    if min(_kink(j, leg, pr[0]), _kink(j, leg, pr[1])) < 30: continue            # a curve running into the line (a merge), not a T
    if not ln or not tn or ln == tn: continue
    if ln not in XPN or tn not in XPN: left_t.append((ln, tn, where, 'name not in the apt.dat')); continue
    if not any(ln in nm_ and tn in nm_ and _m.dist(q, N[j]) < 350 for q, nm_ in XJ): left_t.append((ln, tn, where, 'the apt.dat has no junction of the two here')); continue
    if tee(j, tuple(_out(j, leg, 60)), (tuple(_out(j, pr[0], 60)), tuple(_out(j, pr[1], 60))), ln, quiet=True) is None: left_t.append((ln, tn, where, 'no room for the curves on the pavement')); continue
    done_t += 1; done_l.append('%s at %s' % (ln, tn))
print('T junctions given turn curves:', done_t, sorted(done_l), '| left as they were:', len(left_t))
for x in left_t: print('   left: %s at %s, %s: %s' % x)
A['tees'] = {'done': done_t, 'left': left_t}
A['twyLabels'] += labels
# ---------------- cargo stands that are not on a ramp any more
off = [g['id'] for g in A['gates'] if g.get('cargo') and not RAMP.buffer(40).contains(Point(N[g['node']]))]
gone = {g['node'] for g in A['gates'] if g['id'] in off}; A['gates'] = [g for g in A['gates'] if g['id'] not in off]
for t in A['terminals']: t['gates'] = [x for x in t['gates'] if x not in gone]
print('cargo stands not on a ramp, taken out:', off)
for nm, i in made:
    ls = LineString(E[i][4]); o = ls.difference(TX.buffer(8)).length
    if E[i][3] == 'twy': print('  %-3s %5d ft%s' % (nm, ls.length, ('   ** %d ft off the taxiway polygons' % o) if o > 12 else ''))
json.dump(A, open(sys.argv[2], 'w'))
