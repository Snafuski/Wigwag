# Straightens the taxi lines and ramp lanes. A painted centreline is straight between its curves; the traced lines were not: they
# wandered a few feet side to side along a straight taxiway and jogged where one piece met the next at a junction, and an
# aircraft following them weaved. Here each piece loses the vertices that only wander (within 6 ft of the straight line),
# and a junction that a taxiway runs straight through is moved onto that straight line (never more than 12 ft, never off the
# taxiway pavement, never a runway or stand point). Real bends and curves are left as they are.
#   python3 fns/straight.py <in.json> <out.json>          (after twys.py, before roads.py)
import sys, json, math, pickle, numpy as np
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
A = json.load(open(sys.argv[1])); N = A['graph']['nodes']; E = A['graph']['edges']; L = pickle.load(open('fns/layout.pkl', 'rb'))
PAVE = L['pav'].buffer(4); _rw = []
for r in A['runways']:
    e_ = np.array(r['ends']); d_ = (e_[1] - e_[0]) / np.linalg.norm(e_[1] - e_[0]); n_ = np.array([-d_[1], d_[0]]); w_ = r['width'] / 2 + 40
    _rw.append(Polygon([e_[0] - d_ * 300 + n_ * w_, e_[1] + d_ * 300 + n_ * w_, e_[1] + d_ * 300 - n_ * w_, e_[0] - d_ * 300 - n_ * w_]))
TWY = L['TX'].buffer(8).union(unary_union(_rw))
KINDS = ('twy', 'lane')
allowed = lambda e: TWY if (e[3] == 'twy' and e[2]) else PAVE
off = lambda e, pts: LineString(pts).difference(allowed(e)).length
def turning(P):
    P = np.asarray(P, float); d = np.diff(P, axis=0); k = np.hypot(d[:, 0], d[:, 1]) > 0.5; d = d[k]
    if len(d) < 2: return 0.0, 0.0
    h = np.unwrap(np.arctan2(d[:, 1], d[:, 0])); return math.degrees(np.abs(np.diff(h)).sum()), math.degrees(abs(h[-1] - h[0]))
def wiggle_all(kind):
    w = 0.0
    for e in E:
        if e[3] == kind and len(e[4]) > 2: t, net = turning(e[4]); w += t - net
    return w
pinned = {n for e in E if e[3].startswith('rwy') for n in e[:2]} | {g['node'] for g in A['gates']} | {g['push'] for g in A['gates']}
inc = {}
for i, e in enumerate(E):
    for n in e[:2]: inc.setdefault(n, []).append(i)
def out_pt(n, i, reach=200.0):
    """the point `reach` ft from node n out along edge i (its far end if the edge is shorter)"""
    e = E[i]; pts = e[4] if e[0] == n else e[4][::-1]; ls = LineString(pts)
    q = ls.interpolate(min(reach, ls.length)); return np.array([q.x, q.y])
def kink(n, i, j):
    a = out_pt(n, i, 120) - np.array(N[n]); b = out_pt(n, j, 120) - np.array(N[n]); ca = a @ b / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-9)
    return 180 - math.degrees(math.acos(max(-1, min(1, ca))))
def through(n, kind):
    """pairs of edges of one taxiway (or of the ramp lanes) that run on through node n nearly straight"""
    es = [i for i in inc.get(n, []) if E[i][3] == kind]; out = []
    if kind == 'lane' and len(es) != 2: return out
    for x in range(len(es)):
        for y in range(x + 1, len(es)):
            if E[es[x]][2] == E[es[y]][2] and (kind == 'lane' or E[es[x]][2]) and kink(n, es[x], es[y]) < 20: out.append((es[x], es[y]))
    return out
def kinks(kind): return sum(kink(n, i, j) for n in inc for i, j in through(n, kind))
before = {k: (wiggle_all(k), kinks(k)) for k in KINDS}
def simplify(tol):
    for e in E:
        if e[3] not in KINDS or len(e[4]) < 3: continue
        new = [[round(x, 1), round(y, 1)] for x, y in LineString(e[4]).simplify(tol, preserve_topology=False).coords]; new[0] = e[4][0]; new[-1] = e[4][-1]
        if off(e, new) <= off(e, e[4]) + 0.5: e[4] = new
simplify(6.0); moved = 0; far = 0.0
for _pass in range(5):
    for kind in KINDS:
        for n in list(inc):
            if n in pinned: continue
            th = through(n, kind)
            if not th: continue
            p = np.array(N[n], float); lines = []
            for i, j in th[:2]:
                a = out_pt(n, i); b = out_pt(n, j); d = b - a; d /= np.linalg.norm(d) + 1e-9; lines.append((a, d))
            if len(lines) == 2 and abs(lines[0][1] @ lines[1][1]) < 0.94:      # two taxiways cross here: where their straight lines meet
                (a1, d1), (a2, d2) = lines; M = np.array([[d1[0], -d2[0]], [d1[1], -d2[1]]]); t = np.linalg.solve(M, a2 - a1); q = a1 + d1 * t[0]
            else: a, d = lines[0]; q = a + d * ((p - a) @ d)
            mv = float(np.linalg.norm(q - p))
            if mv < 0.4 or mv > 12: continue
            old = list(N[n]); es = [i for i in inc[n] if not E[i][3].startswith('rwy')]; was = [off(E[i], E[i][4]) for i in es if E[i][3] in KINDS]
            N[n] = [round(float(q[0]), 1), round(float(q[1]), 1)]
            for i in inc[n]:
                e = E[i]
                if e[0] == n: e[4][0] = list(N[n])
                if e[1] == n: e[4][-1] = list(N[n])
            now = [off(E[i], E[i][4]) for i in es if E[i][3] in KINDS]
            if any(b_ > a_ + 1.0 for a_, b_ in zip(was, now)):                  # it would take a line off its pavement: back
                N[n] = old
                for i in inc[n]:
                    e = E[i]
                    if e[0] == n: e[4][0] = list(old)
                    if e[1] == n: e[4][-1] = list(old)
                continue
            moved += 1; far = max(far, mv)
    simplify(4.0)
# The corners left along a line are rounded: a curve from one straight into the next, never more than 6 ft inside the corner.
def rounded(P):
    P = [np.array(q, float) for q in P]; out = [P[0]]
    for k in range(1, len(P) - 1):
        a, v, b = P[k - 1], P[k], P[k + 1]; l1 = np.linalg.norm(v - a); l2 = np.linalg.norm(b - v)
        if l1 < 1 or l2 < 1: out.append(v); continue
        u1 = (v - a) / l1; u2 = (b - v) / l2; th = math.acos(max(-1, min(1, float(u1 @ u2))))
        if th < math.radians(3): out.append(v); continue
        t = min(0.45 * l1, 0.45 * l2, 12 / math.sin(th / 2)); s0 = v - u1 * t; s1 = v + u2 * t; n = max(3, int(math.ceil(math.degrees(th) / 5)))
        for f in np.linspace(0, 1, n + 1): out.append((1 - f) ** 2 * s0 + 2 * (1 - f) * f * v + f * f * s1)
    out.append(P[-1]); return [[round(float(q[0]), 1), round(float(q[1]), 1)] for q in out]
nr = 0
for e in E:
    if e[3] not in KINDS or len(e[4]) < 3: continue
    new = rounded(e[4]); new[0] = e[4][0]; new[-1] = e[4][-1]
    if off(e, new) <= off(e, e[4]) + 0.5: e[4] = new; nr += 1
after = {k: (wiggle_all(k), kinks(k)) for k in KINDS}
for k in KINDS: print('%-4s side to side turning along the lines: %5d degrees before, %5d after | jogs where a line runs straight through a junction: %5d degrees before, %5d after' % (k, before[k][0], after[k][0], before[k][1], after[k][1]))
print('junctions moved onto the straight line:', moved, '| furthest any moved: %.1f ft' % far, '| lines with corners rounded:', nr)
# Labels, laid out afresh. A label sits on a line of the taxiway it names, at the place along it furthest from every other
# taxiway's line; never on a runway; never within 1,500 ft of another label of the same name (so the legs of one taxiway
# share a label) and never crowding a label of another.
RW = unary_union([Polygon([np.array(r['ends'][0]) + s1 * (np.array(r['ends'][1]) - np.array(r['ends'][0])) / np.linalg.norm(np.array(r['ends'][1]) - np.array(r['ends'][0])) * 0 + s2 * np.array([-(np.array(r['ends'][1]) - np.array(r['ends'][0]))[1], (np.array(r['ends'][1]) - np.array(r['ends'][0]))[0]]) / np.linalg.norm(np.array(r['ends'][1]) - np.array(r['ends'][0])) * (r['width'] / 2 + 70) + (np.array(r['ends'][1]) - np.array(r['ends'][0])) * s1 for s1, s2 in ((0, 1), (1, 1), (1, -1), (0, -1))]) for r in A['runways']])
named = {}
for e in E:
    if e[3] in KINDS and e[2]: named.setdefault(e[2], []).append(LineString(e[4]))
others = {nm: unary_union([l for k, ls in named.items() if k != nm for l in ls]) for nm in named}
labels = []; nolabel = []
for nm in sorted(named, key=lambda k: -sum(x.length for x in named[k])):
    cand = []
    for x in named[nm]:
        for sd in np.arange(min(12, x.length / 2), x.length - min(12, x.length / 2) + 0.1, 20):
            q = x.interpolate(sd)
            if RW.contains(q): continue
            cand.append((min(others[nm].distance(q), 140) + min(3, x.length / 400), q.x, q.y))
    cand.sort(reverse=True); mine = []
    for sc, x_, y_ in cand:
        if any(math.hypot(x_ - a, y_ - b) < 1500 for a, b in mine) or any(math.hypot(x_ - a, y_ - b) < 110 for a, b, _ in labels): continue
        if mine and sc < 45: continue                       # a second label only where it stands clear of the other taxiways
        mine.append((x_, y_)); labels.append((x_, y_, nm))
    if not mine: nolabel.append(nm)
A['twyLabels'] = [[round(x_), round(y_), nm] for x_, y_, nm in labels]
print('labels laid out: %d for %d taxiways; none placed for: %s' % (len(labels), len(named), nolabel))
A['straightened'] = {k: [round(before[k][0]), round(after[k][0]), round(before[k][1]), round(after[k][1])] for k in KINDS}
json.dump(A, open(sys.argv[2], 'w'))
