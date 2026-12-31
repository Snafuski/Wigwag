# The ramp changes Greg approved on 28 Dec (pictures "JFK ramp proposal A to D"): Terminal 8, FedEx, Terminal 7 and the west cargo ramps.
# Stands stand on their charted lead line (the aircraft as far from the building as before) and come onto the ramp lane on a curve.
import sys, json, math, numpy as np
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
A = json.load(open(sys.argv[1])); N = A['graph']['nodes']; E = A['graph']['edges']; r1 = lambda q: [round(float(q[0]), 1), round(float(q[1]), 1)]
VW = dict(t=(3.91, -3600, 3518), n=(3.91, -1148, 3512), c=(3.89, -1803, 6791), j=(3.93, -5753, 4749))
W = lambda v, p: np.array([VW[v][1] + (p[0] / 2 - 600) * VW[v][0], VW[v][2] - (p[1] / 2 - 335) * VW[v][0]])
G = {g['id']: g for g in A['gates']}; ours = set()
def node(p): N.append(r1(p)); return len(N) - 1
def add(a, b, mid=(), kind='lane', name=''): E.append([a, b, name, kind, [N[a], *map(r1, mid), N[b]], []] if False else [a, b, name, kind, [N[a], *map(r1, mid), N[b]]]); return len(E) - 1
def lanes(kinds=('lane',)): return [(i, LineString(e[4])) for i, e in enumerate(E) if e[3] in kinds and i not in ours and len(e[4]) > 1]
def split(i, p, tol=9):
    e = E[i]; ls = LineString(e[4]); s = ls.project(Point(p))
    if s < tol: return e[0]
    if s > ls.length - tol: return e[1]
    q = ls.interpolate(s); a, b, acc = [e[4][0]], [], 0
    for k in range(1, len(e[4])):
        d = math.dist(e[4][k - 1], e[4][k]); (a if acc + d < s else b).append(e[4][k]); acc += d
    n = node((q.x, q.y)); E.append([n, e[1], e[2], e[3], [N[n]] + b] + e[5:]); e[1] = n; e[4] = a + [N[n]]
    for ix in A.get('apcLanes', {}).values():
        if i in ix: ix.append(len(E) - 1)
    return n
def onlane(p, kinds=('lane',), tol=45):
    d, i = min((l.distance(Point(p)), i) for i, l in lanes(kinds)); assert d < tol, ('no lane at', p, d); return split(i, p)
def bez(a, c, b, k=9): return [tuple((1 - t) ** 2 * np.array(a) + 2 * t * (1 - t) * np.array(c) + t * t * np.array(b)) for t in np.linspace(0, 1, k + 1)]
def cr(P, n=8):
    if len(P) < 3: return [tuple(p) for p in P]
    P = [np.array(p, float) for p in P]; Q = [2 * P[0] - P[1]] + P + [2 * P[-1] - P[-2]]; o = []
    for i in range(1, len(Q) - 2):
        a, b, c, d = Q[i - 1:i + 3]; la, lb, lc = [max(np.linalg.norm(x), 1) for x in (b - a, c - b, d - c)]
        m1 = lb * ((b - a) / la * lb + (c - b) / lb * la) / (la + lb); m2 = lb * ((c - b) / lb * lc + (d - c) / lc * lb) / (lb + lc)      # no overshoot where the points are unevenly spaced
        for t in np.arange(n) / n: o.append(tuple((2 * t ** 3 - 3 * t * t + 1) * b + (t ** 3 - 2 * t * t + t) * m1 + (-2 * t ** 3 + 3 * t * t) * c + (t ** 3 - t * t) * m2))
    return o + [tuple(P[-1])]
def clear(gid):                    # its old lead line and the piece that joined it to the lane
    g = G[gid]
    for i, e in enumerate(E):
        if e[3] == 'stand' and g['node'] in e[:2] or e[3] == 'lane' and g['push'] in e[:2]: e[3] = 'void'
def stand(gid, v, lead, paths=None, nose=None, R=95, kinds=('lane',)):
    """lead: nose, outer end of its straight part. paths: ways on from there to the lane; without them straight on to the lane, with a curve each way"""
    a, b = W(v, lead[0]), W(v, lead[1]); u = (b - a) / np.linalg.norm(b - a); g = G[gid]
    c = a + u * (nose if nose is not None else float((np.array(N[g['node']]) - a) @ u)); old = np.array(N[g['node']], float) if 'node' in g else c
    out = max(float((b - c) @ u), 110); hit = None
    if not paths:
        ray = LineString([c + u * 40, c + u * 900]); hs = [(Point(c).distance(ray.intersection(l)), i, ray.intersection(l)) for i, l in lanes() if ray.intersects(l)]; assert hs, ('no lane ahead of', gid)
        hit = min(hs, key=lambda h: h[0]); x = hit[2]; x = x if x.geom_type == 'Point' else x.centroid; X = np.array([x.x, x.y]); dist = float((X - c) @ u); out = min(out, dist - 45)
    p = node(c + u * out); n = node(c); shift = c - old; g.update(spur=True, node=n, push=p, hdg=round(math.degrees(math.atan2(-u[0], -u[1])) % 360, 1)); E.append([n, p, '', 'stand', [N[n], N[p]]])
    if paths:
        for q in paths:
            pts = [W(v, z) for z in q]; pts = [z for z in pts[:-1] if float((z - np.array(N[p])) @ u) > 25 or np.linalg.norm(z - np.array(N[p])) > 130] + pts[-1:]; k = onlane(pts[-1], kinds); ours.add(add(p, k, cr([N[p]] + pts[:-1] + [N[k]])[1:-1]))
    else:
        l = LineString(E[hit[1]][4]); s = l.project(Point(X)); d = np.array(l.interpolate(min(s + 5, l.length)).coords[0]) - np.array(l.interpolate(max(s - 5, 0)).coords[0]); d /= np.linalg.norm(d)
        r = min(R, dist - out); S = X - u * r; made = 0
        for sg in (1, -1):
            t = X + d * sg * r; near = min((l2.distance(Point(t)), i) for i, l2 in lanes())
            if near[0] > 25: continue
            k = split(near[1], t); pts = bez(S, X, N[k]); ours.add(add(p, k, pts[(1 if r > dist - out - 1 else 0):-1])); made += 1
        assert made, gid
    if g.get('pushTo'):              # where its push ends moves along the lane with it
        q = np.array(g['pushTo']) + (np.array(N[g['node']]) - old); d, i = min((l.distance(Point(q)), i) for i, l in lanes())
        if d < 140 and np.linalg.norm(shift) < 170:
            l = LineString(E[i][4]); s = l.project(Point(q)); z = l.interpolate(s); w = np.array(l.interpolate(min(s + 8, l.length)).coords[0]) - np.array(l.interpolate(max(s - 8, 0)).coords[0]); h = math.degrees(math.atan2(w[0], w[1])) % 360
            if abs((h - g['pushHdg'] + 180) % 360 - 180) > 90: h = (h + 180) % 360
            g['pushTo'] = r1((z.x, z.y)); g['pushHdg'] = round(h, 1)
        else:
            for k in ('pushTo', 'pushHdg', 'pushK'): g.pop(k, None)
def new(gid, name, term, **kw): G[gid] = {'id': gid, 'name': name, 'term': term, 'blocks': [], 'remote': True, **kw}; A['gates'].append(G[gid])
def inbox(v, x0, y0, x1, y1): a, b = W(v, (x0, y0)), W(v, (x1, y1)); return Polygon([a, (b[0], a[1]), b, (a[0], b[1])])
def lane(v, pts, start=None, end=None, kinds=('lane',)):
    P = [W(v, p) for p in pts]; a = start if start is not None else onlane(P[0], kinds); b = end if end is not None else node(P[-1]); return add(a, b, cr([N[a]] + P[1:-1] + [N[b]])[1:-1]), a, b
# ---- A: Terminal 8
for g in [g for g in A['gates'] if g['term'] == 'T8']: clear(g['id'])
midl = LineString([W('t', p) for p in ((570, 1048), (671, 999), (766, 939), (1568, 466))])      # the lane between the concourses stays
for z in (inbox('t', 545, 540, 705, 1012), inbox('t', 1562, 470, 1900, 900), inbox('t', 1615, 340, 1915, 500)):
    for e in E:
        m = LineString(e[4]).interpolate(.5, normalized=True)
        if e[3] == 'lane' and z.contains(m) and midl.distance(m) > 22: e[3] = 'void'
ta = min((n for e in E if e[3] == 'lane' for n in e[:2]), key=lambda n: math.dist(N[n], W('t', (1568, 466)))); print('T8: overnight lane starts', N[ta], round(math.dist(N[ta], W('t', (1568, 466)))))
_, _, end = lane('t', [(1568, 466), (1578, 500), (1597, 545), (1635, 570), (1665, 622), (1710, 735), (1755, 852)], ta)
j = onlane(W('t', (1635, 570))); lane('t', [(1568, 466), (1590, 462), (1612, 465), (1633, 480), (1645, 510), (1640, 545), (1635, 570)], ta, j)
tb = min((n for e in E if e[2] == 'TB' and e[3] == 'twy' for n in e[:2]), key=lambda n: N[n][1]); lane('t', [(1904, 360), (1906, 430), (1908, 520), (1907, 635)], tb)
S = {'46': ((1190, 392), (1155, 333)), '44': ((1115, 425), (1085, 375)), '42': ((1040, 470), (1010, 425)), '40': ((962, 517), (932, 468)), '38': ((885, 565), (855, 512)), '36': ((802, 598), (775, 550)),
     '33': ((785, 765), (820, 822)), '35': ((862, 722), (895, 780)), '37': ((940, 678), (975, 735)), '39': ((1018, 636), (1053, 692)), '41': ((1098, 588), (1130, 650)), '43': ((1253, 505), (1270, 570)), '45': ((1330, 460), (1355, 515)), '31': ((655, 785), (745, 867)), '47': ((1378, 388), (1470, 462)), '47X': ((1388, 388), (1483, 452)),
     '2': ((755, 1120), (725, 1040)), '4': ((880, 1070), (830, 980)), '6': ((975, 1000), (933, 920)), '8': ((1060, 930), (1028, 870)), '8X': ((1088, 945), (1043, 865)), '10': ((1145, 895), (1103, 825)), '12': ((1205, 890), (1155, 800)), '12X': ((1212, 878), (1195, 780)), '14': ((1385, 795), (1368, 680)), '16': ((1463, 735), (1508, 605)),
     'A': ((1790, 455), (1650, 474)), 'B': ((1830, 550), (1720, 598)), 'C': ((1880, 660), (1770, 709)), '18': ((1515, 760), (1605, 718)), '3': ((997, 1155), (1033, 1235))}
for k, q in S.items(): stand('T8:' + k, 't', q)
stand('T8:46X', 't', ((1205, 370), (1165, 315)), [[(1152, 305), (1125, 305), (1085, 318)]]); stand('T8:D', 't', ((1930, 770), (1840, 810)), [[(1800, 826), (1775, 838), (1752, 845)]]); stand('T8:20', 't', ((1565, 858), (1650, 838)), [[(1680, 855), (1710, 858), (1735, 850), (1750, 838)]])
stand('T8:34', 't', ((715, 640), (672, 583)), [[(660, 565), (645, 548), (632, 535)]]); stand('T8:32', 't', ((607, 715), (605, 600)), [[(606, 570), (615, 548), (628, 536)]])
stand('T8:7', 't', ((1213, 1090), (1203, 1180)), [[(1198, 1212), (1180, 1245), (1130, 1275), (1090, 1296)]], nose=75); ours.clear(); stand('T8:5', 't', ((1103, 1095), (1125, 1185)), [[(1131, 1220), (1120, 1262), (1072, 1310)]])
stand('T8:1', 't', ((798, 1165), (799, 1200)), [[(806, 1228), (830, 1245), (838, 1265), (840, 1288)]])
new('T8:E', 'E', 'T8'); stand('T8:E', 't', ((610, 855), (650, 925)), [[(650, 945), (644, 980), (632, 1008)], [(652, 950), (668, 975), (700, 976)]], nose=70)
# ---- B: FedEx, the five charted stands at the building
for g in [g for g in A['gates'] if g['term'] == 'CGOFDX']: clear(g['id'])
gone = [G.pop('CGOFDX:%d' % k) for k in (6, 7, 8)]; A['gates'] = [g for g in A['gates'] if g['id'] in G]; ours.clear()
for g in gone:
    for src in ('users', 'types'):
        for k, n in g[src].items(): G['CGOFDX:2'][src][k] = G['CGOFDX:2'][src].get(k, 0) + n
stand('CGOFDX:1', 'c', ((1103, 75), (1055, 155)), [[(1046, 190), (1050, 300), (1046, 435)]], nose=95); stand('CGOFDX:2', 'c', ((1195, 120), (1137, 232)), [[(1090, 325), (1055, 400), (1028, 470)]], nose=95)
stand('CGOFDX:3', 'c', ((1293, 183), (1215, 322)), nose=95); stand('CGOFDX:4', 'c', ((1390, 245), (1312, 380)), [[(1285, 420), (1252, 455), (1212, 500)]], nose=95); stand('CGOFDX:5', 'c', ((1500, 300), (1467, 368)), [[(1445, 380), (1352, 402), (1275, 430), (1222, 482)]], nose=70)
# ---- C: Terminal 7. The taxiway gate 9 used to run out to is gone: it comes onto the ramp lane, a curve each way (to VA's entrance and to A4).
for g in [g for g in A['gates'] if g['term'] == 'T7']: clear(g['id'])
ours.clear()
def at(p): return min((n for e in E if e[3] in ('lane', 'twy') for n in e[:2]), key=lambda n: math.dist(N[n], p))
def move(n, p):
    N[n] = r1(p)
    for e in E:
        if e[0] == n: e[4][0] = N[n]
        if e[1] == n: e[4][-1] = N[n]
n601, n600, n599, n598 = (at(p) for p in ((-837.8, 4059), (-837.8, 4022.5), (-728, 3928.3), (-618.1, 3834.1)))
for e in E:
    if e[3] == 'lane' and n600 in e[:2]: e[3] = 'void'
move(n601, W('n', (1348, 375))); move(n599, W('n', (1425, 432))); move(n598, W('n', (1482, 487)))
for e in E:
    if e[3] == 'lane' and {n598, n599} == set(e[:2]): e[4] = [N[e[0]], N[e[1]]]
top = onlane(W('n', (1372, 345))); add(top, n599, bez(N[top], W('n', (1352, 372)), N[n599])[1:-1])      # VA's entrance to the lane, to the left
[G['T7:7'].pop(k, None) for k in ('pushTo', 'pushHdg', 'pushK')]      # its old push end lies on gate 6's own way out
k8 = [(1303, 455), (1325, 415)]
stand('T7:8', 'n', ((1290, 510), (1298, 470)), [k8 + [(1348, 375)], k8 + [(1342, 398), (1375, 402), (1425, 432)]])
stand('T7:7W', 'n', ((1247, 500), (1260, 445)), [[(1275, 428), (1308, 406), (1330, 396), (1348, 375)], [(1275, 428), (1310, 405), (1360, 405), (1425, 432)]])
stand('T7:7', 'n', ((1197, 520), (1200, 470)), [[(1212, 448), (1280, 405), (1335, 372), (1362, 355)], [(1212, 448), (1280, 407), (1345, 392), (1425, 432)]])
stand('T7:9', 'n', ((1360, 500), (1430, 468)), R=80)
stand('T7:6', 'n', ((1160, 370), (1205, 305)), [[(1222, 268), (1230, 225), (1217, 182), (1190, 150)], [(1222, 268), (1236, 230), (1258, 203), (1295, 202)]], kinds=('twy',)); 
stand('T7:5', 'n', ((1100, 350), (1055, 255)), [[(1040, 232), (1020, 213), (1008, 190)]]); stand('T7:4', 'n', ((1085, 447), (1035, 420)), [[(1000, 412), (965, 385), (957, 335)]])
stand('T7:3', 'n', ((1010, 560), (968, 538)), [[(945, 518), (930, 490), (930, 445)]]); stand('T7:2', 'n', ((1050, 655), (1000, 640)), [[(950, 622), (922, 595), (922, 560)]]); stand('T7:1', 'n', ((1010, 703), (960, 718)), [[(935, 725), (920, 712), (917, 680)]])
# ---- D: west cargo
for g in [g for g in A['gates'] if g['term'] == 'B23']: clear(g['id'])
ours.clear()
J = {'1': ((755, 1105), (778, 1050), [(780, 1000), (800, 962), (850, 956)]), '2': ((872, 1110), (940, 1030), [(957, 1000), (964, 975), (995, 957)]), '3': ((1030, 1110), (1055, 1090), [(1075, 1050), (1082, 1000), (1110, 957)]), '4': ((1205, 1115), (1165, 1060), [(1152, 1020), (1160, 980), (1195, 957)])}
for k, (a, b, p) in J.items(): stand('B23:' + k, 'j', (a, b), [p])
for k, q in (('KAL1', ((640, 653), (735, 653), [(772, 668), (800, 700), (809, 745)])), ('KAL2', ((625, 798), (750, 798), [(782, 815), (803, 845), (812, 885)])), ('KAL3', ((640, 918), (770, 918), [(805, 925), (840, 943), (890, 957)])), ('SQ', ((965, 798), (900, 797), [(855, 797), (820, 815), (811, 865)]))):
    gid = 'CGO:' + str({'KAL1': 6, 'KAL2': 7, 'KAL3': 8, 'SQ': 9}[k]); new(gid, k, 'CGO', cargo=True, users={'KAL' if k != 'SQ' else 'SIA': 1}, types={'B748': 1}); stand(gid, 'j', q[:2], [q[2]], nose=125)
A['cargo']['ramps'] = {k: sum(g['term'] == k for g in A['gates']) for k in A['cargo']['ramps']}; A['cargo']['stands'] = sum(A['cargo']['ramps'].values())
for T in A['terminals']: T['gates'] = [g['node'] for g in A['gates'] if g['term'] == T['name']] or T['gates']
# where the push of a stand without a charted or observed point ends: on the lane, curved onto it, nose toward the way out
import heapq
adj = {}
for i, e in enumerate(E):
    if e[3] in ('lane', 'twy'):
        L = LineString(e[4]).length; adj.setdefault(e[0], []).append((e[1], L, i)); adj.setdefault(e[1], []).append((e[0], L, i))
tw = {n for e in E if e[3] == 'twy' and e[2] not in ('TB', 'VA', 'A1') for n in e[:2]}; closed = {i for i, e in enumerate(E) if e[2] in ('TB', 'VA', 'A1')}
def way(p):
    D = {p: (0, None, None)}; q = [(0, p)]
    while q:
        d, n = heapq.heappop(q)
        if d > D[n][0]: continue
        if n in tw and n != p:
            out = []
            while D[n][1] is not None: out.append((D[n][2], D[n][1], n)); n = D[n][1]
            return out[::-1]
        for m, L, i in adj.get(n, []):
            if i in closed: L += 1500
            if m not in D or d + L < D[m][0]: D[m] = (d + L, n, i); heapq.heappush(q, (d + L, m))
blds = unary_union([Polygon((b[0] if isinstance(b[0][0], list) else b)).buffer(0) for b in A['buildings']]); apr = unary_union([Polygon(a[0], a[1:]).buffer(0) for a in A['aprons']] ); made = []
q = W('n', (1290, 402)); G['T7:7'].update(pushTo=r1(q), pushHdg=62.0, pushK=.45)      # on its own curve out, past the front of 7W
# FedEx 5 backs onto its own long lead line; gate 6 of Terminal 7 has no lane behind it: its push ends on A, so it needs the controller's clearance
q = W('c', (1395, 392)); G['CGOFDX:5'].update(pushTo=r1(q), pushHdg=252.0, pushK=.45)
la = min((LineString(e[4]) for e in E if e[2] == 'A' and e[3] == 'twy'), key=lambda l: l.distance(Point(-1125, 4510))); q = la.interpolate(la.project(Point(-1125, 4510))); G['T7:6'].update(pushTo=r1((q.x, q.y)), pushHdg=117.0, pushK=.45)
for g in A['gates']:
    if g.get('pushTo') or g['term'] not in ('T7', 'T8', 'CGOFDX', 'B23') and g['id'] not in ('CGO:6', 'CGO:7', 'CGO:8', 'CGO:9'): continue
    w = way(g['push']); i, a, b = w[0]; pts = E[i][4] if E[i][0] == a else E[i][4][::-1]; J = np.array(pts[-1], float)
    d = J - np.array(pts[-2], float); d /= np.linalg.norm(d); c = np.array(N[g['node']], float); u = np.array(N[g['push']], float) - c; u /= np.linalg.norm(u)
    M = np.array([u, -d]).T; X = c + u * float(np.linalg.solve(M, J - c)[0]) if abs(np.linalg.det(M)) > .35 else J
    best = None
    for part, back in [(p_, b_) for p_ in (.93, .75, .6) for b_ in (190, 160, 130, 100, 70, 40, 10, -40, -90)]:
        if best is not None and part < .93: break
        q = X - d * back; near = min((LineString(e[4]).distance(Point(q)), k) for k, e in enumerate(E) if e[3] == 'lane'); k = .45 * np.linalg.norm(q - c); c1, c2 = c + u * k, q + d * k
        cv = LineString([tuple((1 - t) ** 3 * c + 3 * (1 - t) ** 2 * t * c1 + 3 * (1 - t) * t * t * c2 + t ** 3 * q) for t in np.linspace(0, 1, 13)])
        body = LineString([tuple(q - d * 75), tuple(q + d * 75)]).buffer(50)
        if blds.distance(cv) < 45 or blds.intersects(body) or apr.intersection(body).area < part * body.area: continue
        if best is None or near[0] < best[0] - 15: best = (near[0], q, back)
    if best is None: print('   no push end for', g['id']); continue
    q = best[1]
    if best[0] < 40: l = LineString(E[min((LineString(e[4]).distance(Point(q)), k) for k, e in enumerate(E) if e[3] == 'lane')[1]][4]); s = l.project(Point(q)); z = l.interpolate(s); v = np.array(l.interpolate(min(s + 8, l.length)).coords[0]) - np.array(l.interpolate(max(s - 8, 0)).coords[0]); v /= np.linalg.norm(v); d = v if v @ d > 0 else -v; q = np.array([z.x, z.y])
    g['pushTo'] = r1(q); g['pushHdg'] = round(math.degrees(math.atan2(d[0], d[1])) % 360, 1); g['pushK'] = .45; made.append((g['id'], round(best[0]), best[2]))
print('push ends set on the lane:', made)
# ends of old lanes that lead nowhere now
keep = {g['push'] for g in A['gates']} | {end}; box = [inbox('t', 545, 280, 1920, 1330), inbox('n', 1300, 330, 1500, 520), inbox('c', 800, 60, 1500, 800)]
while True:
    deg = {}
    for e in E:
        if e[3] in ('lane', 'twy', 'stand') or e[3].startswith('rwy'):
            for n in e[:2]: deg[n] = deg.get(n, 0) + 1
    d = [e for e in E if e[3] == 'lane' and e[2] == '' and any(deg[n] == 1 and n not in keep and any(b.contains(Point(N[n])) for b in box) and math.dist(N[n], W('t', (1907, 635))) > 30 for n in e[:2])]
    if not d: break
    for e in d: print('   dead end out:', e[4][0], e[4][-1]); e[3] = 'void'
# the ramp reaches out as far as FedEx stand 1 needs (the chart has it right up to building 260)
ex = LineString([W('c', (1090, 95)), W('c', (1046, 190)), W('c', (1046, 330))]).buffer(105); ap = [Polygon(a[0], a[1:]).buffer(0) for a in A['aprons']]; bl = unary_union([Polygon((b[0] if isinstance(b[0][0], list) else b)).buffer(0) for b in A['buildings']])
i = max(range(len(ap)), key=lambda i: ap[i].intersection(ex).area); q = unary_union([ap[i], ex]).difference(bl); q = max(getattr(q, 'geoms', [q]), key=lambda x: x.area); A['aprons'][i] = [[r1(p) for p in r.coords[:-1]] for r in [q.exterior] + list(q.interiors)]
print('ramps: stands now', len(A['gates']))
json.dump(A, open(sys.argv[2], 'w'))
