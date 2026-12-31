# Smooths the taxi lines (and the vehicle roads): small side to side wiggles left by fitting lines to tracks and by tracing
# go; junctions stay where they are, real curves stay curves, and no line is moved off its pavement.
#   python3 fns/smooth.py <in.json> <out.json>
import sys, json, math, pickle, numpy as np
from shapely.geometry import LineString, Point
A = json.load(open(sys.argv[1])); E = A['graph']['edges']; L = pickle.load(open('fns/layout.pkl', 'rb'))
PAVE = L['pav'].buffer(4)
from shapely.geometry import Polygon
from shapely.ops import unary_union
_rw = []
for r in A['runways']:
    e_ = np.array(r['ends']); d_ = (e_[1] - e_[0]) / np.linalg.norm(e_[1] - e_[0]); n_ = np.array([-d_[1], d_[0]]); w_ = r['width'] / 2 + 40
    _rw.append(Polygon([e_[0] - d_ * 300 + n_ * w_, e_[1] + d_ * 300 + n_ * w_, e_[1] + d_ * 300 - n_ * w_, e_[0] - d_ * 300 - n_ * w_]))
TWY = L['TX'].buffer(8).union(unary_union(_rw))          # a named taxi line stays on its taxiway (or the runway it crosses)
def resample(P, step):
    ls = LineString(P); n = max(2, int(math.ceil(ls.length / step)) + 1)
    return np.array([ls.interpolate(i / (n - 1), normalized=True).coords[0] for i in range(n)]), ls.length
def wiggle(P):
    """degrees of turning that cancel out: all the turning along the line, less its net change of heading"""
    P = np.asarray(P, float); d = np.diff(P, axis=0); k = np.hypot(d[:, 0], d[:, 1]) > 0.5; d = d[k]
    if len(d) < 2: return 0.0
    h = np.unwrap(np.arctan2(d[:, 1], d[:, 0])); return math.degrees(np.abs(np.diff(h)).sum() - abs(h[-1] - h[0]))
def smooth(P, sigma, taper, maxmove):
    Q, length = resample(P, 10.0); n = len(Q)
    if n < 6: return None
    k = min(int(sigma / 10 * 3), n - 2); x = np.arange(-k, k + 1); w = np.exp(-0.5 * (x * 10 / sigma) ** 2); w /= w.sum()
    ext = np.vstack([2 * Q[0] - Q[k:0:-1], Q, 2 * Q[-1] - Q[-2:-k - 2:-1]])           # reflected about each end, so the ends keep their direction
    S = np.c_[np.convolve(ext[:, 0], w, 'valid'), np.convolve(ext[:, 1], w, 'valid')]
    s = np.linspace(0, length, n); t = np.clip(np.minimum(s, length - s) / taper, 0, 1)[:, None]   # nothing moves at a junction
    mv = (S - Q) * t; m = np.hypot(mv[:, 0], mv[:, 1])[:, None]; mv *= np.minimum(1, maxmove / np.maximum(m, 1e-9))
    R = Q + mv; R[0] = P[0]; R[-1] = P[-1]
    return [[round(x, 1), round(y, 1)] for x, y in LineString(R).simplify(1.2).coords]
tot = {'twy': [0, 0, 0, 0.0], 'lane': [0, 0, 0, 0.0], 'road': [0, 0, 0, 0.0]}; worst = []
for i, e in enumerate(E):
    kind = e[3] if e[3] in tot and (len(sys.argv) < 4 or e[3] in sys.argv[3:]) else None
    if not kind or len(e[4]) < 3: continue
    w0 = wiggle(resample(e[4], 10.0)[0]); tot[kind][0] += w0
    new = smooth(e[4], 45.0 if kind != 'road' else 30.0, 60.0, 14.0 if kind != 'road' else 8.0)
    if new is None: tot[kind][1] += w0; continue
    old = LineString(e[4]); nl = LineString(new)
    on = TWY if kind == 'twy' else PAVE
    if kind != "road" and nl.difference(on).length > old.difference(on).length + 0.5: tot[kind][1] += w0; continue    # it would leave the pavement: left alone
    new[0] = e[4][0]; new[-1] = e[4][-1]; w1 = wiggle(resample(new, 10.0)[0]); tot[kind][1] += w1; tot[kind][2] += 1; tot[kind][3] = max(tot[kind][3], nl.hausdorff_distance(old))
    worst.append((round(w0 - w1), e[2] or kind, [round(v) for v in old.interpolate(0.5, normalized=True).coords[0]])); e[4] = new
for k, (a, b, n, mv) in tot.items(): print('%-5s %4d lines smoothed: turning that cancels out, %6d degrees before, %6d after; most any point moved %.0f ft' % (k, n, a, b, mv))
print('most wiggle removed:', sorted(worst, reverse=True)[:8])
A['smoothed'] = {k: [round(v[0]), round(v[1])] for k, v in tot.items()}
json.dump(A, open(sys.argv[2], 'w'))
