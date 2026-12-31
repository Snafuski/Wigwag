# Centrelines from the taxiway polygons: skeleton of a window, as a graph of pixels; shortest path between two points on it.
import numpy as np, cv2, heapq
from skimage.morphology import skeletonize
class Skel:
    def __init__(self, geom, box, res=3.0):
        self.x0, self.y0, self.x1, self.y1 = box; self.res = res
        W = int((self.x1 - self.x0) / res) + 1; H = int((self.y1 - self.y0) / res) + 1; m = np.zeros((H, W), np.uint8)
        for q in (geom.geoms if hasattr(geom, 'geoms') else [geom]):
            if q.geom_type != 'Polygon' or q.is_empty: continue
            cv2.fillPoly(m, [self.px(np.array(q.exterior.coords))], 1)
            for h in q.interiors: cv2.fillPoly(m, [self.px(np.array(h.coords))], 0)
        m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))   # no pinholes: they put loops in a skeleton
        self.mask = m; self.sk = skeletonize(m.astype(bool)); ys, xs = np.nonzero(self.sk); self.pts = np.c_[xs, ys]
        self.idx = -np.ones((H, W), int); self.idx[ys, xs] = np.arange(len(xs))
    def px(self, P): return np.c_[(P[:, 0] - self.x0) / self.res, (self.y1 - P[:, 1]) / self.res].round().astype(np.int32)
    def world(self, p): return [self.x0 + p[0] * self.res, self.y1 - p[1] * self.res]
    def snap(self, w):
        p = np.array([(w[0] - self.x0) / self.res, (self.y1 - w[1]) / self.res]); return int(np.argmin(((self.pts - p) ** 2).sum(1)))
    def path(self, a, b):
        s, t = self.snap(a), self.snap(b); H, W = self.idx.shape; dist = {s: 0.0}; prev = {}; pq = [(0.0, s)]
        while pq:
            d, u = heapq.heappop(pq)
            if u == t: break
            if d > dist.get(u, 1e18): continue
            x, y = self.pts[u]
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    if not (dx or dy): continue
                    xx, yy = x + dx, y + dy
                    if 0 <= xx < W and 0 <= yy < H and self.idx[yy, xx] >= 0:
                        v = self.idx[yy, xx]; nd = d + (dx * dx + dy * dy) ** 0.5
                        if nd < dist.get(v, 1e18): dist[v] = nd; prev[v] = u; heapq.heappush(pq, (nd, v))
        if t not in dist: return None
        out = [t]
        while out[-1] != s: out.append(prev[out[-1]])
        return [self.world(self.pts[i]) for i in out[::-1]]
def smooth(pts, tol=2.5, win=9):
    """running mean (ends kept), then thinned"""
    from shapely.geometry import LineString
    P = np.array(pts, float)
    if len(P) > win:
        k = win // 2; Q = P.copy()
        for i in range(1, len(P) - 1):
            a, b = max(0, i - k), min(len(P), i + k + 1); w = min(i - a, b - 1 - i); Q[i] = P[i - w:i + w + 1].mean(0)
        P = Q
    return [[round(x, 1), round(y, 1)] for x, y in LineString(P).simplify(tol).coords]
