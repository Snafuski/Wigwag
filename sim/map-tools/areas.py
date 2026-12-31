# The New Terminal 1 building (closed) with the bridge from Terminal 1, Terminal 4's small gates and hardstands, and the north cargo ramp,
# from the chart views Greg opened in Chrome (their scale checked against the coordinates the chart gives for a point).
# Stands stand on their charted lead line (the aircraft as far from the building as before) and come onto the ramp lane on a curve.
import sys, json, math, numpy as np
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
A = json.load(open(sys.argv[1])); N = A['graph']['nodes']; E = A['graph']['edges']; r1 = lambda q: [round(float(q[0]), 1), round(float(q[1]), 1)]
VW = dict(t4=(4.1883, 85.2, 678.8), nc=(4.2096, -594.6, 5984.9), n1=(4.2308, -2558.0, 476.5), m1=(4.2096, -2007.2, 685.4), t=(3.91, -3600, 3518), n=(3.91, -1148, 3512), c=(3.89, -1803, 6791), j=(3.93, -5753, 4749))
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
BL = [(517,97),(523,92),(570,118),(577,107),(735,213),(730,222),(734,235),(710,262),(765,295),(724,370),(747,402),(777,400),(778,415),(751,419),(754,451),(783,449),(784,464),(756,468),(761,509),(789,506),(791,521),(763,525),(768,567),(796,564),(798,579),(770,583),(772,618),(782,622),(799,621),(800,632),(787,634),(773,626),(780,673),(794,682),(792,685),(776,676),(770,625),(738,607),(732,616),(721,610),(727,601),(708,587),(733,545),(730,521),(702,523),(700,508),(727,504),(723,463),(695,466),(693,451),(720,447),(716,411),(688,413),(687,398),(714,395),(696,365),(698,358),(652,332),(639,356),(626,348),(638,323),(580,291),(578,297),(585,302),(579,312),(553,297),(558,287),(567,291),(570,284),(528,260),(525,266),(532,271),(527,281),(499,265),(503,255),(513,258),(553,180)]
PUSHENDS = "# where the push of a stand without a charted or observed point ends: on the lane, curved onto it, nose toward the way out\nimport heapq\nadj = {}\nfor i, e in enumerate(E):\n    if e[3] in ('lane', 'twy'):\n        L = LineString(e[4]).length; adj.setdefault(e[0], []).append((e[1], L, i)); adj.setdefault(e[1], []).append((e[0], L, i))\ntw = {n for e in E if e[3] == 'twy' and e[2] not in ('TB', 'VA', 'A1') for n in e[:2]}; closed = {i for i, e in enumerate(E) if e[2] in ('TB', 'VA', 'A1')}\ndef way(p):\n    D = {p: (0, None, None)}; q = [(0, p)]\n    while q:\n        d, n = heapq.heappop(q)\n        if d > D[n][0]: continue\n        if n in tw and n != p:\n            out = []\n            while D[n][1] is not None: out.append((D[n][2], D[n][1], n)); n = D[n][1]\n            return out[::-1]\n        for m, L, i in adj.get(n, []):\n            if i in closed: L += 1500\n            if m not in D or d + L < D[m][0]: D[m] = (d + L, n, i); heapq.heappush(q, (d + L, m))\nblds = unary_union([Polygon((b[0] if isinstance(b[0][0], list) else b)).buffer(0) for b in A['buildings']]); apr = unary_union([Polygon(a[0], a[1:]).buffer(0) for a in A['aprons']] ); made = []\nfor g in A['gates']:\n    if g.get('pushTo') or not (g['id'] in ('T6:601', 'T6:601A', 'CGOUPS:1', 'CGOUPS:2') or g['term'] == 'CGO' and g['id'] in ['CGO:2', 'CGO:4', 'CGO:5'] + ['CGO:' + k for k in CG]): continue\n    w = way(g['push']); i, a, b = w[0]; pts = E[i][4] if E[i][0] == a else E[i][4][::-1]; J = np.array(pts[-1], float)\n    d = J - np.array(pts[-2], float); d /= np.linalg.norm(d); c = np.array(N[g['node']], float); u = np.array(N[g['push']], float) - c; u /= np.linalg.norm(u)\n    M = np.array([u, -d]).T; X = c + u * float(np.linalg.solve(M, J - c)[0]) if abs(np.linalg.det(M)) > .35 else J\n    best = None\n    for part, back in [(p_, b_) for p_ in (.93, .75, .6) for b_ in (190, 160, 130, 100, 70, 40, 10, -40, -90)]:\n        if best is not None and part < .93: break\n        q = X - d * back; near = min((LineString(e[4]).distance(Point(q)), k) for k, e in enumerate(E) if e[3] == 'lane'); k = .45 * np.linalg.norm(q - c); c1, c2 = c + u * k, q + d * k\n        cv = LineString([tuple((1 - t) ** 3 * c + 3 * (1 - t) ** 2 * t * c1 + 3 * (1 - t) * t * t * c2 + t ** 3 * q) for t in np.linspace(0, 1, 13)])\n        body = LineString([tuple(q - d * 75), tuple(q + d * 75)]).buffer(50)\n        if blds.distance(cv) < 45 or blds.intersects(body) or apr.intersection(body).area < part * body.area: continue\n        if best is None or near[0] < best[0] - 15: best = (near[0], q, back)\n    if best is None: print('   no push end for', g['id']); continue\n    q = best[1]\n    if best[0] < 40: l = LineString(E[min((LineString(e[4]).distance(Point(q)), k) for k, e in enumerate(E) if e[3] == 'lane')[1]][4]); s = l.project(Point(q)); z = l.interpolate(s); v = np.array(l.interpolate(min(s + 8, l.length)).coords[0]) - np.array(l.interpolate(max(s - 8, 0)).coords[0]); v /= np.linalg.norm(v); d = v if v @ d > 0 else -v; q = np.array([z.x, z.y])\n    g['pushTo'] = r1(q); g['pushHdg'] = round(math.degrees(math.atan2(d[0], d[1])) % 360, 1); g['pushK'] = .45; made.append((g['id'], round(best[0]), best[2]))\nprint('push ends set on the lane:', made)\n"
D = lambda P: [(2 * a, 2 * b) for a, b in P]
def st(gid, v, nose, out, paths=None, back=45, R=70):
    clear(gid); g = G[gid]
    for k in ('pushTo', 'pushHdg', 'pushK', 'pushVia', 'startup'): g.pop(k, None)
    stand(gid, v, D([nose, out]), [D(p) for p in paths] if paths else None, nose=back, R=R)
# ---- Terminal 4: gates 12 to 21 round the end of the A concourse were each one place along; the 29s and the 78 / 79 hardstands were off their lines
for gid, a, b in (('12', (703, 297), (735, 285)), ('14', (712, 321), (745, 333)), ('15', (695, 333), (710, 358)), ('16', (671, 349), (685, 373)), ('17', (647, 365), (662, 390)), ('19', (627, 377), (630, 403)), ('21', (604, 380), (594, 414))): st('T4:' + gid, 't4', a, b)
for gid, a, b in (('27', (380, 388), (425, 364)), ('27B', (380, 384), (424, 360)), ('29', (408, 431), (455, 405)), ('29B', (408, 434), (460, 409)), ('29A', (441, 429), (470, 416)), ('29C', (408, 427), (430, 392))): st('T4:' + gid, 't4', a, b, back=62)
for gid, a, b in (('62', (687, 430), (708, 468)), ('61', (737, 405), (757, 440)), ('61A', (730, 410), (750, 445)), ('78', (716, 598), (690, 559)), ('78A', (722, 575), (697, 556)), ('78B', (717, 606), (699, 618)), ('79', (753, 560), (757, 526)), ('79B', (752, 556), (738, 529)), ('79A', (773, 530), (779, 515))): st('T4:' + gid, 't4', a, b, back=75)
# ---- Terminal 1: A15 is there but aircraft do not use it (Greg): it stays on the map with its label, nothing is routed on it, and no ramp
# lane leads to it. Stands 10 and 11 come out along the ramp to MA (they had been drawn across the grass)
A['unused'] = ['A15']
VW['w'] = (2, 1200, -670); w_ = lambda x, y: (x, -y)           # plain map feet
def end_near(p, kinds): return min({n for e in E if e[3] in kinds for n in e[:2]}, key=lambda n: math.dist(N[n], p))
m15 = end_near((-4002, 212), ('twy',)); ma = end_near((-3735, 80), ('twy', 'lane'))
for i, e in enumerate(E):
    if e[3] == 'lane' and set(e[:2]) == {m15, ma}: e[3] = 'void'
clear('T1:10'); clear('T1:11'); ours.clear()
k1 = onlane((-3585, 203), tol=20); k2 = onlane((-3706, 104), tol=20); s15 = node((-3750, 172))
w15 = node((-3935, 253)); add(w15, s15, [(-3850, 222)]); add(s15, k1, bez(N[s15], (-3672, 134), N[k1])[1:-1]); add(s15, k2, bez(N[s15], (-3672, 134), N[k2])[1:-1])
stand('T1:10', 'w', (w_(-3858.4, 401.7), w_(-3894, 285)), nose=0, R=60)
stand('T1:11', 'w', (w_(-3983.5, 414.5), w_(-4073, 350)), [[w_(-4073, 325), w_(-4010, 285), w_(-3935, 253)]], nose=0)
# ---- Terminal 6: every stand and A4 stay where they are; one lane in place of the two side by side, each stand's line onto it on a curve
T6 = [g for g in A['gates'] if g['term'] == 'T6' and g['name'] not in ('601', '601A')]; old6 = {g['name']: (tuple(N[g['node']]), tuple(N[g['push']])) for g in T6}
print('T6 stands', old6)
e4 = end_near((-185.2, 3732.6), ('lane',)); w6 = end_near((-597, 3820), ('lane',)); w6 = min({n for e in E if e[3] == 'lane' for n in e[:2]}, key=lambda n: math.dist(N[n], W('n', (1482, 487))))
z6 = Polygon([(-640, 3850), (-150, 3745), (0, 3600), (0, 3330), (-900, 3330), (-900, 3700)]); mouth = end_near((-89.3, 3896.8), ('lane',))
for i, e in enumerate(E):
    if e[3] == 'lane' and w6 not in e[:2] and (z6.contains(LineString(e[4]).interpolate(.5, normalized=True))) or e[3] == 'lane' and w6 in e[:2] and max(q[0] for q in e[4]) > N[w6][0] + 25: e[3] = 'void'
for g in T6: clear('T6:' + g['name'])
ours.clear(); east = node((-44, 3400)); m6 = node((-330, 3690))
add(w6, m6, cr([N[w6], (-486, 3764), (-400, 3718), N[m6]])[1:-1]); add(m6, east, cr([N[m6], (-262, 3668), (-185, 3630), (-94, 3527), N[east]])[1:-1])
for i, e in enumerate(E):
    if e[3] == 'lane' and {e4, mouth} == set(e[:2]): e[3] = 'void'
f6 = node((-128, 3830)); add(mouth, f6)
k = onlane((-350, 3697)); add(f6, k, bez(N[f6], (-218, 3676), N[k], 12)[1:-1]); k = onlane((-165, 3611)); add(f6, k, bez(N[f6], (-222, 3668), N[k], 12)[1:-1])
P6 = {'602': [(-130, 3597), (-150, 3601)], '603': [(-80, 3490), (-122, 3563)], '603A': [(-112, 3455), (-122, 3520), (-143, 3592)]}
for g in T6:
    n, p_ = old6[g['name']]; stand('T6:' + g['name'], 'w', (w_(*n), w_(*p_)), [[w_(*q) for q in P6[g['name']]]] if g['name'] in P6 else None, nose=0, R=80)
# straight in from A4 for the two stands that face it
add(G['T6:606']['push'], f6, cr([N[G['T6:606']['push']], (-440, 3512), (-330, 3610), (-215, 3705), N[f6]])[1:-1]); add(G['T6:604']['push'], f6, cr([N[G['T6:604']['push']], (-283, 3470), (-245, 3600), (-185, 3730), N[f6]])[1:-1])
# pushed back onto the lane, nose east for A4, where aircraft were seen to end their push there
z = LineString([N[m6], *[q for e in E if e[3] == 'lane' and set(e[:2]) & {m6} for q in e[4]]]); l6 = [LineString(e[4]) for i, e in enumerate(E) if e[3] == 'lane' and i not in ours]; q6 = min(l6, key=lambda l: l.distance(Point(-420, 3728))); q6 = q6.interpolate(q6.project(Point(-420, 3728)))
for g in T6: g.update(pushTo=r1((q6.x, q6.y)), pushHdg=117.0, pushK=.45)
# ---- north cargo: the lane past the helipad and the link from C6 to W on their charted lines
C = lambda p: W('nc', (2 * p[0], 2 * p[1]))
tops = {}
for i, e in enumerate(E):
    if e[3] == 'twy' and e[2] in ('C6', 'W') and any(Point(N[n]).distance(Point(C((870, 345)))) < 330 for n in e[:2]): tops.setdefault(e[2], []).append(i)
nC = min({n for i in tops['C6'] for n in E[i][:2]}, key=lambda n: math.dist(N[n], C((838, 326)))); nW = min({n for i in tops['W'] for n in E[i][:2]}, key=lambda n: math.dist(N[n], C((896, 370))))
def move(n, p):
    N[n] = r1(p)
    for e in E:
        if e[0] == n: e[4][0] = N[n]
        if e[1] == n: e[4][-1] = N[n]
for g in ('CGO:2', 'CGO:5', 'CGO:4'): clear(g)
zone = inbox('nc', *[2 * z for z in (560, 200, 1100, 470)])
for e in E:
    if e[3] == 'lane' and zone.contains(LineString(e[4]).interpolate(.5, normalized=True)): e[3] = 'void'
    if e[3] == 'twy' and e[2] in ('C6', 'W') and zone.contains(LineString(e[4])) and LineString(e[4]).length < 330 and {nC, nW} & set(e[:2]): e[3] = 'void'
move(nC, C((838, 326))); move(nW, C((896, 368)))
add(nC, nW, [C((868, 344))], 'twy', 'W')
hp = node(C((616, 226))); add(nC, hp, cr([N[nC]] + [C(p) for p in ((806, 307), (750, 278), (712, 253), (690, 248), (662, 246), (634, 238))] + [N[hp]])[1:-1], 'lane')
ours.clear()
st('CGO:2', 'nc', (630, 168), (641, 215), [[(645, 232), (662, 245), (700, 251)]], back=80); st('CGO:5', 'nc', (572, 268), (597, 245), [[(608, 233), (622, 229), (655, 245)]], back=60)
ed = node(C((985, 384))); add(nW, ed, cr([N[nW], C((915, 375)), C((965, 375)), N[ed]])[1:-1], 'lane')
st('CGO:4', 'nc', (1006, 482), (1020, 452), [[(1024, 425), (1012, 398), (985, 384)]], back=80)
# the other charted cargo stands round C6 and W (Greg: they are used for cargo): outside buildings 263, 76, 79, 78A / 78B and 71 / 73
CG = {'10': ((620, 303), (626, 268), [(623, 252), (632, 243), (662, 246)]), '11': ((656, 326), (667, 275), [(662, 260), (672, 250), (705, 251)]), '12': ((705, 337), (752, 324), [(772, 316), (806, 307)]),
      '13': ((755, 178), (727, 228), None), '14': ((832, 215), (800, 270), None), '15': ((990, 250), (966, 278), [(945, 302), (918, 336), (896, 368)]), '16': ((1020, 312), (975, 312), [(945, 318), (920, 338), (896, 368)]),
      '17': ((960, 456), (970, 437), [(990, 412), (995, 395), (975, 377)]), '18': ((1056, 508), (1067, 482), [(1069, 450), (1055, 418), (1022, 392), (985, 384)]), '19': ((1097, 361), (1057, 374), [(1030, 383), (985, 384)])}
ours.clear()
for k, (a, b, p_) in CG.items():
    new('CGO:' + k, k, 'CGO', cargo=True, users={}, types={}); G['CGO:' + k]['remote'] = False
    stand('CGO:' + k, 'nc', D([a, b]), [D(p_)] if p_ else None, nose=90 if k in '10 11 12 13 14 15'.split() else 80, R=80, kinds=('lane', 'twy'))
for g in ('CGO:2', 'CGO:5', 'CGO:4'): G[g]['remote'] = False
# 78B's stand backs onto the ramp in front of building 79 and leaves past C6, or taxis out to W
qn = onlane(C((806, 307))); a15 = node(C((930, 296))); add(a15, qn, cr([N[a15], C((900, 288)), C((850, 290)), N[qn]])[1:-1]); add(G['CGO:15']['push'], a15, [C((950, 291))])
def pushto(gid, p, h): q = C(p); G[gid].update(pushTo=r1(q), pushHdg=h, pushK=.45)
pushto('CGO:15', (912, 291), 283.0)
l = min((LineString(e[4]) for i, e in enumerate(E) if e[3] == 'lane' and G['CGO:18']['push'] in e[:2]), key=lambda l: l.length); u_ = l.interpolate(l.length * .5); u2 = l.interpolate(l.length * .5 + 12); G['CGO:18'].update(pushTo=r1((u_.x, u_.y)), pushHdg=round(math.degrees(math.atan2(u2.x - u_.x, u2.y - u_.y)) % 360, 1), pushK=.45)
pushto('CGO:11', (672, 246.5), 94.0)
c1 = np.array(N[G['CGO:1']['push']]); G['CGO:1'].update(pushTo=r1(c1 + np.array([.5, .866]) * 75), pushHdg=210.0, pushK=.45)
for g in ('CGO:2', 'CGO:4', 'CGO:16'): [G[g].pop(k, None) for k in ('pushTo', 'pushHdg', 'pushK')]
pushto('CGO:2', (700, 251), 100.0); pushto('CGO:4', (966, 375.5), 272.0); pushto('CGO:16', (930, 328), 215.0)
# ---- the cargo ramp along the east side of S: nine charted stands, two of them the UPS ones (about 75 ft off before). Their lines run straight out
# to S. The chart's orange line beside the road is the edge of the movement area, not a lane: it crosses S at 6652 ft, so the two stands
# north of that push with ramp control and the others push onto S with the tower's approval
SE = {'20': (770, 190), '21': (767, 268), '22': (745, 404.5), '27': (487, 218), '28': (497, 298)}, {'UPS:2': (745, 89.5), 'UPS:1': (738, 160), '23': (742, 230), '24': (742, 293), '25': (762, 373), '26': (745, 506)}
sv = [lambda p: np.array([-5319 + (p[0] - 600) * 2.98, 6614 - (p[1] - 363) * 2.98]), lambda p: np.array([-5319 + (p[0] - 600) * 2.98, 5417 - (p[1] - 363) * 2.98])]
def on_s(y):
    for i, e in enumerate(E):
        if e[3] == 'twy' and e[2] == 'S' and min(q[1] for q in e[4]) - 1 <= y <= max(q[1] for q in e[4]) + 1 and e[4][0][0] < -5100 and e[4][-1][0] < -5100:
            x = LineString(e[4]).intersection(LineString([(-6000, y), (-4900, y)]))
            if not x.is_empty: return np.array(x.centroid.coords[0])
    raise SystemExit('no S at %s' % y)
# across S from 20 and 21, the two at building NCA, nose west; their lead lines take the place of the two stubs that were there
for e in E:
    if e[3] == 'lane' and not e[2] and any(-5420 < q[0] < -5380 and 6780 < q[1] < 7060 for q in e[4]): print('   stub out', e[4]); e[3] = 'void'
for v_, grp in enumerate(SE):
    for k, p_ in grp.items():
        c_ = sv[v_](p_); gid = 'CGO' + k if k[0] == 'U' else 'CGO:' + k
        if k[0] == 'U': clear(gid); [G[gid].pop(x, None) for x in ('pushTo', 'pushHdg', 'pushK')]
        else: new(gid, k, 'CGO', cargo=True, users={}, types={}); G[gid]['remote'] = False
        g = G[gid]; u_ = np.array([1. if k in ('27', '28') else -1., 0.]) if k != '26' else (sv[1]((704, 566)) - c_) / np.linalg.norm(sv[1]((704, 566)) - c_)
        c0 = c_ + u_ * 80; p0 = c0 + u_ * 110; n_ = node(c0); q_ = node(p0)
        g.update(spur=True, node=n_, push=q_, hdg=round(math.degrees(math.atan2(-u_[0], -u_[1])) % 360, 1), pushK=.45); E.append([n_, q_, '', 'stand', [N[n_], N[q_]]])
        for y_ in ((c0[1] + 95, c0[1] - 95) if k != '26' else (4880, 4640)):
            k_ = onlane(on_s(y_), ('twy',), 5); X = on_s(c0[1]) if k != '26' else on_s(4745) + np.array([25, 0]); add(q_, k_, bez(N[q_], X, N[k_], 12)[1:-1])
        yy, w_y = (c0[1] + 130, -1) if k != '26' else (4760, 1); a_, b_ = on_s(yy - 10), on_s(yy + 10); d_ = (b_ - a_) * w_y
        g.update(pushTo=r1(on_s(yy)), pushHdg=round(math.degrees(math.atan2(d_[0], d_[1])) % 360, 1))
        if c0[1] > 6700: g['rampPush'] = True
        if k == '26': g.update(pushOther=dict(to=g['pushTo'], hdg=g['pushHdg']), pushTo=r1(on_s(5010)), pushHdg=179.0)      # tail north like the rest, nose toward the way out; tail south on request
exec(PUSHENDS)
if G['T6:601A'].get('pushTo') and not G['T6:601'].get('pushTo'): G['T6:601'].update({k: G['T6:601A'][k] for k in ('pushTo', 'pushHdg', 'pushK')})      # the two share one spot
# every push end sits on a lane (or its own line out) and faces along it, as the charted start-up points of Terminals 1, 4 and 5 do
_sp = {g['push'] for g in A['gates'] if g.get('spur')}
for g in A['gates']:
    if not g.get('pushTo') or g['term'] not in ('T6', 'T7', 'CGO', 'CGOFDX', 'CGOUPS'): continue
    q = Point(g['pushTo']); best = None
    for e in E:
        if e[3] not in ('lane', 'twy') or (set(e[:2]) & _sp and g['push'] not in e[:2]): continue
        l = LineString(e[4]); d = l.distance(q)
        if d > 160: continue
        k = l.project(q); u, v = l.interpolate(max(0, k - 10)), l.interpolate(min(l.length, k + 10)); h = math.degrees(math.atan2(v.x - u.x, v.y - u.y)) % 360; x = abs((h - g['pushHdg'] + 540) % 360 - 180)
        if x > 90: h = (h + 180) % 360; x = 180 - x
        if x <= 45 and (best is None or d + x < best[0]): z = l.interpolate(k); best = (d + x, (z.x, z.y), h)
    if best: g['pushTo'] = r1(best[1]); g['pushHdg'] = round(best[2], 1)
    else: print('   push end not on a lane:', g['id'])
# ---- the New Terminal 1, closed: building only. The bridge from Terminal 1 to the AirTrain station and on into the new building as on the chart
pl = lambda b: Polygon(b).buffer(0); ring = lambda q: [r1(p) for p in q.exterior.coords[:-1]]
nt = Polygon([W('n1', (2 * a, 2 * b)) for a, b in BL]).buffer(0)
z = lambda P: [W('m1', (2 * (320 + a / 2), 2 * (130 + b / 2))) for a, b in P]
bridge = LineString(z([(18, 161), (118, 101), (158, 78)])).buffer(24, cap_style=2); station = Polygon(z([(97, 58), (105, 53), (122, 82), (134, 88), (187, 173), (178, 180), (192, 200), (184, 204), (172, 183), (163, 186), (118, 109)])).buffer(0)
i = min(range(len(A['buildings'])), key=lambda i: Polygon(A['buildings'][i]).distance(Point(W('m1', (600, 420)))) if len(A['buildings'][i]) > 3 else 1e9); t1 = pl(A['buildings'][i])
arm = Polygon([W('m1', (2 * a, 2 * b)) for a, b in ((340, 208), (400, 172), (396, 158), (384, 160), (334, 190), (337, 200))]).buffer(0)     # the old stub of the bridge with its round end
t1 = t1.difference(arm).union(Polygon(z([(20, 120), (44, 142), (56, 162), (30, 175)])).buffer(0)); t1 = max(getattr(t1, 'geoms', [t1]), key=lambda q: q.area); A['buildings'][i] = ring(t1)
link = unary_union([bridge, station]).difference(t1.buffer(-6)).difference(nt.buffer(-6)); link = max(getattr(link, 'geoms', [link]), key=lambda q: q.area)
print('bridge touches Terminal 1:', link.distance(t1) < .1, '| the new building:', link.distance(nt) < .1)
A['buildings'] += [ring(nt), ring(link)]
# the ramp runs up to the new building (that part is closed)
gap = Polygon([W('n1', (2 * a, 2 * b)) for a, b in ((478, 268), (478, 420), (560, 440), (690, 470), (700, 640), (800, 640), (800, 420), (790, 300), (768, 292), (724, 368), (712, 330), (560, 230), (512, 245), (490, 250))]).buffer(0)
ap = [Polygon(a[0], a[1:]).buffer(0) for a in A['aprons']]; k = max(range(len(ap)), key=lambda k: ap[k].intersection(gap).area); allb = unary_union([pl(b) for b in A['buildings'] if len(b) > 3])
q = unary_union([ap[k], gap]).buffer(3).buffer(-3).difference(allb); q = max(getattr(q, 'geoms', [q]), key=lambda x: x.area); A['aprons'][k] = [[r1(p) for p in r.coords[:-1]] for r in [q.exterior] + list(q.interiors) if Polygon(r).area > 400]
# the hardstands west of A12 stand clear of the new pier with a wide body on them
for name in ('85', '86', '87', '88', '89', '90'):
    g = G['T4:' + name]; h = math.radians(g['hdg']); f = np.array([math.sin(h), math.cos(h)]); s_ = np.array([-f[1], f[0]]); c = np.array(N[g['node']]); moved = 0
    hull = lambda c: unary_union([LineString([tuple(c - f * 105), tuple(c + f * 105)]), LineString([tuple(c - s_ * 100), tuple(c + s_ * 100)])])
    while hull(c - f * moved).distance(nt) < 25 and moved < 120: moved += 5
    if moved: move(g['node'], c - f * moved); print('   hardstand', name, 'back from the new pier by', moved, 'ft, clear by', round(hull(c - f * moved).distance(nt)))
for T in A['terminals']: T['gates'] = [g['node'] for g in A['gates'] if g['term'] == T['name']] or T['gates']
A['cargo']['ramps'] = {k: sum(g['term'] == k for g in A['gates']) for k in A['cargo']['ramps']}; A['cargo']['stands'] = sum(A['cargo']['ramps'].values())
json.dump(A, open(sys.argv[2], 'w'))
