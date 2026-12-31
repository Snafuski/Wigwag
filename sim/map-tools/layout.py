# Pavement, taxiways and ramps from the FAA's own data, in place of ramps drawn by hand.
#   pavement = the FAA airport diagram's pavement (faa/extract.json), less the grass island between C6 and W
#   taxiways = the FAA NOTAM diagram's taxiway polygons (fns/fns.json)
#   ramps    = pavement that is not taxiway, where the NOTAM diagram has an apron (plus the ground under buildings there)
# North cargo also follows the scope picture Greg gave (fns/ref_nc.pkl): C6, W and the link across their top are taxiway,
# and the last part of the C2 and C3 stubs is ramp.
#   python3 fns/layout.py <in.json> <out.json>
import json, sys, pickle, numpy as np
from shapely.geometry import Polygon, Point, LineString
from shapely.ops import unary_union
src, dst = sys.argv[1], sys.argv[2]
A = json.load(open(src)); F = json.load(open('fns/fns.json')); X = json.load(open('faa/extract.json')); REF = pickle.load(open('fns/ref_nc.pkl', 'rb'))
P = lambda a: Polygon(a[0], a[1:]).buffer(0)
ring = lambda a: (a[0] if isinstance(a[0][0], list) else a)
parts = lambda g: [q for q in (g.geoms if hasattr(g, 'geoms') else [g]) if q.geom_type == 'Polygon' and not q.is_empty]
T = unary_union([P(a) for a in F['twy']]); APF = unary_union([P(a) for a in F['apron']])
gray = unary_union([Polygon(ring(g)).buffer(0) for g in X['gray'] if len(ring(g)) >= 3])
black = unary_union([Polygon(b).buffer(0) for b in X['black'] if len(b) >= 3 and Polygon(b).buffer(0).area > 1500])
bld = unary_union([Polygon(ring(b)).buffer(0) for b in A['buildings']])
# the FAA diagram's pavement that the NOTAM diagram has as neither taxiway nor apron
only = gray.difference(T.buffer(1)).difference(APF.buffer(1)).buffer(-20).buffer(20)
isl = [q for q in parts(only) if q.contains(Point(271, 5499))]; assert len(isl) == 1, 'the C6 and W island was not found'
island = unary_union([q for q in parts(isl[0].buffer(22, join_style=2).difference(T).difference(APF)) if q.contains(Point(271, 5499))])
pads = unary_union([Polygon(a).buffer(0) for a in A.get('pads', [])]).buffer(8, join_style=2)      # pads past the runway ends are not on the scope's map
print('pads past the runway ends taken off the pavement; taxiway under them:', round(pads.intersection(T).area), 'sq ft')
pav = unary_union([q for q in parts(gray.difference(island).difference(pads).buffer(-4).buffer(4)) if q.area > 3000]).union(T).buffer(3, join_style=2).buffer(-3, join_style=2)   # hairline gaps between the diagram's pieces closed
T = T.buffer(3, join_style=2).buffer(-3, join_style=2)
rampish = unary_union([q.buffer(22) for q in parts(only) if q.area > 1500 and not q.intersects(island)
                       and q.boundary.intersection(APF.buffer(25)).length > 0.3 * q.boundary.length and q.boundary.intersection(T.buffer(25)).length < 0.3 * q.boundary.length])
zone = APF.buffer(25).union(rampish)
ramp = pav.difference(T).intersection(zone)
# north cargo, from the scope picture
exT = REF['dark'].buffer(-8).intersection(ramp).buffer(-10).buffer(10); exT = max(parts(exT), key=lambda q: q.area).buffer(12).intersection(ramp).buffer(0)
exR = unary_union([q.buffer(10) for q in parts(REF['ramp'].buffer(-8).intersection(T).buffer(-10).buffer(10)) if q.area > 4000]).intersection(T)
ramp = ramp.difference(exT).union(exR)
ramp = ramp.union(unary_union([q for q in parts(REF['ramp'].buffer(-6).intersection(pav).difference(T).difference(exT).difference(ramp).buffer(-8).buffer(14)) if q.area > 1500]).intersection(pav).difference(T).difference(exT))   # and whatever else the scope picture has as ramp
# Strips the FAA diagram draws as their own narrow pieces inside an apron are taxiways, not ramp: S north of where R joins
# it, the pavement between the islands along Q, and Q5 where it leaves Q. (C6 and W, above, are the same case.)
strips = []
for g in X['gray']:
    r = ring(g)
    if len(r) < 3: continue
    q = Polygon(r).buffer(0)
    if q.area > 5000 and q.buffer(-85).is_empty and q.intersection(ramp).area > 0.5 * q.area: strips.append(q)
Q4BLOCK = Polygon([(-8650, 3050), (-8350, 3560), (-8000, 3350), (-8300, 2900)])      # three strips off Q4 that the chart has as apron
keep = [q for q in strips if not Q4BLOCK.contains(q.representative_point()) and not (-1000 < q.representative_point().x < 0 and q.representative_point().y < 0)]
# Q5 carries on round the far side of the de-icing pad (Greg's chart). The diagram draws its first 300 ft; the rest is laid
# parallel to Q from that piece's far end to abeam the pad's north west corner, at the same width. Placed from the chart.
q5 = [q for q in keep if q.contains(Point(-6725, 2312))]; band = Polygon()
if q5:
    u = np.array([0.857, -0.515]); nrm = np.array([0.515, 0.857]); top = np.array([-6703.0, 2428.0]); q4 = np.array([-8465.0, 2965.0])
    off = (top - q4) @ nrm; start = q4 + u * 250 + nrm * off
    band = LineString([tuple(start), tuple(top), (-6770, 2290)]).buffer(52, cap_style=2, join_style=1).intersection(ramp)
stripsU = unary_union(keep + [band]).buffer(25, join_style=2).buffer(-25, join_style=2).buffer(1.5).intersection(pav).difference(T)
print('narrow pieces of the FAA diagram inside an apron, drawn as taxiway:', len(keep), 'of', len(strips), '(', round(stripsU.area), 'sq ft with the band round the de-icing pad', round(band.area), ')')
ramp = ramp.difference(stripsU); exT = exT.union(stripsU)
# and no ramp on a piece the diagram draws as part of a taxiway (the fillets where a stub meets its ramp)
TX0 = T.difference(exR).union(exT); fil = []
for g in X['gray']:
    r = ring(g)
    if len(r) < 3: continue
    q = Polygon(r).buffer(0)
    if q.area > 300 and q.intersection(TX0).area > 0.5 * q.area and q.intersection(ramp).area > 50: fil.append(q)
filU = unary_union(fil).buffer(0.5) if fil else Polygon(); print('taxiway pieces of the diagram with ramp on them, cleared:', len(fil), round(filU.intersection(ramp).area), 'sq ft')
ramp = ramp.difference(filU); exT = exT.union(filU.intersection(pav).difference(T))
TX = T.difference(exR).union(exT)                       # everything drawn as taxiway
# under the buildings: no hole in the ramp where the diagram draws a building or the sim has one
old = unary_union([P(a) for a in A['aprons']])
ramp = ramp.union(APF.difference(gray).intersection(bld.buffer(3).union(old))).difference(TX).difference(island)   # and ramp drawn before that the NOTAM diagram confirms (Terminal 6)
ramp = ramp.buffer(-10, join_style=2).buffer(10, join_style=2).buffer(5, join_style=2).buffer(-5, join_style=2).intersection(pav.union(APF)).difference(TX).buffer(0)   # no slivers, no hairline seams
ramp = unary_union([q for q in parts(ramp) if q.area > 2500])
# small bits of pavement left inside a ramp (between a building's fingers, in a ramp's corner): ramp, as long as they do not touch a taxiway
left = pav.intersection(zone).difference(ramp).difference(TX.buffer(4))
ramp = ramp.union(unary_union([q for q in parts(left) if q.area < 30000 and q.distance(TX) > 4 and q.buffer(3).intersects(ramp)])).buffer(0)
out = lambda g, tol: [[[[round(x, 1), round(y, 1)] for x, y in r.coords[:-1]] for r in [q.exterior] + [h for h in q.interiors if Polygon(h).area > 200]] for q in parts(g.simplify(tol)) if q.area > 200]
A['pavement'] = out(pav, 0.4); A['aprons'] = out(ramp, 0.4)
A['layout'] = {'source': 'FAA airport diagram pavement; FAA NOTAM diagram taxiway and apron polygons', 'island': round(island.area)}
print('pavement', round(pav.area), 'sq ft in', len(A['pavement']), 'polygons; taxiways', round(TX.area), '; ramps', round(ramp.area), 'in', len(A['aprons']), '(were', round(old.area), ')')
print('grass island between C6 and W:', round(island.area), 'sq ft; C6, W and their link drawn as taxiway:', round(exT.area), '; ends of C2 and C3 drawn as ramp:', round(exR.area))
pickle.dump({'pav': pav, 'T': T, 'TX': TX, 'APF': APF, 'ramp': ramp, 'island': island, 'exT': exT}, open('fns/layout.pkl', 'wb'))
json.dump(A, open(dst, 'w'))
