# Picture of the map data the way the scope draws it (for checking against the charts).  python3 fns/render.py data.json x0 x1 y0 y1 out.png [lines]
import json, sys, numpy as np, cv2
A = json.load(open(sys.argv[1])); x0, x1, y0, y1 = [float(v) for v in sys.argv[2:6]]; out = sys.argv[6]; lines = len(sys.argv) > 7
W = int(sys.argv[8]) if len(sys.argv) > 8 else 1500; res = (x1 - x0) / W; H = int((y1 - y0) / res); SS = 2 if W <= 2500 else 1
im = np.zeros((H * SS, W * SS, 3), np.uint8); im[:] = (113, 91, 38)
px = lambda P: np.c_[(np.array(P)[:, 0] - x0) / res * SS, (y1 - np.array(P)[:, 1]) / res * SS].round().astype(np.int32)
def fill(polys, col, bg):
    for a in polys:
        rings = a if isinstance(a[0][0], list) else [a]
        m = np.zeros(im.shape[:2], np.uint8); cv2.fillPoly(m, [px(rings[0])], 1)
        for h in rings[1:]: cv2.fillPoly(m, [px(h)], 0)
        im[m > 0] = col
fill(A['pavement'], (47, 47, 47), None); fill(A.get('pads', []), (113, 91, 38), None); fill(A['aprons'], (73, 73, 73), None); fill(A['buildings'], (100, 100, 100), None)
for r in A['runways']:
    e = np.array(r['ends']); d = (e[1] - e[0]) / np.linalg.norm(e[1] - e[0]); n = np.array([-d[1], d[0]]) * r['width'] / 2
    cv2.fillPoly(im, [px([e[0] + n, e[1] + n, e[1] - n, e[0] - n])], (0, 0, 0))
if lines:
    for e in A['graph']['edges']:
        if e[3] == 'twy': cv2.polylines(im, [px(e[4])], False, (90, 90, 255), 3 if W > 2500 else 2, cv2.LINE_AA)
        elif e[3] in ('lane', 'stand'): cv2.polylines(im, [px(e[4])], False, (70, 200, 70), 1, cv2.LINE_AA)
        elif e[3] == 'road': cv2.polylines(im, [px(e[4])], False, (60, 190, 255), 2 if W > 2500 else 1, cv2.LINE_AA)
im = cv2.resize(im, (W, H), interpolation=cv2.INTER_AREA)
for l in A['twyLabels']:
    if x0 < l[0] < x1 and y0 < l[1] < y1:
        (tw, th), _ = cv2.getTextSize(l[2], cv2.FONT_HERSHEY_SIMPLEX, 0.5, 1)
        cv2.putText(im, l[2], (int((l[0] - x0) / res - tw / 2), int((y1 - l[1]) / res + th / 2)), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 3, cv2.LINE_AA); cv2.putText(im, l[2], (int((l[0] - x0) / res - tw / 2), int((y1 - l[1]) / res + th / 2)), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (190, 240, 240), 1, cv2.LINE_AA)
if lines and W > 2500:
    y = 40
    for col, txt in (((90, 90, 255), 'Taxi lines on named taxiways'), ((70, 200, 70), 'Ramp lanes and stand lines'), ((60, 190, 255), 'Vehicle service roads (never drawn on the scope)')):
        cv2.line(im, (40, y), (140, y), col, 4, cv2.LINE_AA); cv2.putText(im, txt, (160, y + 8), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (235, 235, 235), 2, cv2.LINE_AA); y += 44
cv2.imwrite(out, im)
