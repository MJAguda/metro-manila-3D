"""Step 4: turn one city's features into 250 m tiles the viewer can load on their own.

    python3 tools/tiles.py marikina            # one city, or several
    python3 tools/tiles.py all

Reads data/work/cities/<city>.pkl and that city's own city.json and edits.py. Writes only inside
public/cities/<city>/tiles/: area.json, ground.bin, <i>_<j>.json (near) and f_<I>_<J>.json (1 km, far away).
Lengths are decimetres unless noted.
"""
import collections, heapq, json, math, multiprocessing, os, pickle, re, runpy, shutil, sys, time
from pathlib import Path
import numpy as np
import shapely
import shapely.affinity
from shapely import STRtree
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
from net import KEY, network
from walks import walks
ORIGIN, SCALE = (121.04, 14.57), (107757.0, 110631.0)
T = 250                                         # tile size, metres
C = 4                                           # tiles per side of a far-away block
# building types used by the viewer
INFORMAL, HOUSE, ROWHOUSE, APARTMENT, TOWER, OFFICE, SHOP, MALL, SHED, SCHOOL, CHURCH, CIVIC, CANOPY = range(13)
TYPES = 'INFORMAL HOUSE ROWHOUSE APARTMENT TOWER OFFICE SHOP MALL SHED SCHOOL CHURCH CIVIC CANOPY'.split()
ROAD = dict(motorway=0, trunk=0, primary=1, trunk_link=1, motorway_link=1, secondary=1, primary_link=1, secondary_link=1,
            tertiary=2, tertiary_link=2, residential=3, unclassified=3, living_street=3, busway=4, service=5, track=5,
            footway=6, pedestrian=6, path=6, steps=6, cycleway=6)

num = lambda v: float(m[1]) if (m := re.match(r'\s*([\d.]+)', str(v or ''))) else 0.0
rnd = lambda n: (math.sin(n * 127.1 + 3.7) * 43758.5453) % 1
local = lambda lon, lat: ((lon - ORIGIN[0]) * SCALE[0], (lat - ORIGIN[1]) * SCALE[1])
dm = lambda pts: [round(v * 10) for p in pts for v in p]


def polys(g):
    if g.is_empty:
        return []
    if g.geom_type == 'Polygon':
        return [g]
    return [p for q in getattr(g, 'geoms', []) for p in polys(q)]


def lines(g):
    if g.is_empty:
        return []
    if g.geom_type in ('LineString', 'LinearRing'):
        return [g]
    return [p for q in getattr(g, 'geoms', []) for p in lines(q)]


def valid(pts, holes=()):
    if len(pts) < 4:
        return None
    p = Polygon(pts, [h for h in holes if len(h) > 3])
    return p if p.is_valid else shapely.make_valid(p)


class Ground:
    """10 m height grid for one area, smoothed from the 30 m estimate, with rivers cut in."""

    def __init__(self, bounds):
        z = np.load(ROOT / 'data/work/terrain.npz')
        self.x0, self.y0 = bounds[0] - 300, bounds[1] - 300
        self.nx, self.ny = int((bounds[2] + 300 - self.x0) // 10) + 1, int((bounds[3] + 300 - self.y0) // 10) + 1
        fx = (self.x0 + 10 * np.arange(self.nx) - float(z['x0'])) / float(z['step'])
        fy = (self.y0 + 10 * np.arange(self.ny) - float(z['y0'])) / float(z['step'])

        def weights(f):                         # cubic B-spline: smooth slopes without ripples
            i = np.floor(f).astype(int)
            t = f - i
            return i, [(1 - t) ** 3 / 6, (3 * t**3 - 6 * t**2 + 4) / 6, (-3 * t**3 + 3 * t**2 + 3 * t + 1) / 6, t**3 / 6]
        ix, wx = weights(fx)
        iy, wy = weights(fy)
        g = z['ground'].astype(float)
        self.h = sum(wy[a][:, None] * wx[b][None, :] * g[np.ix_(iy + a - 1, ix + b - 1)] for a in range(4) for b in range(4))
        self.w = np.full_like(self.h, -99.0)

    def rivers(self, water):
        yy, xx = np.mgrid[0:self.ny, 0:self.nx]
        X, Y = self.x0 + xx * 10, self.y0 + yy * 10
        u = unary_union(water) if water else Polygon()
        shapely.prepare(u)
        wet = shapely.contains_xy(u, X, Y)
        if not wet.any():
            return
        sys.path.insert(0, str(ROOT / 'tools'))
        from terrain import blur, slide
        near = slide(wet.astype(float), 6, np.maximum) > 0
        low = np.where(wet, slide(self.h, 5, np.minimum), 0)
        d = blur(wet.astype(float), 12)
        level = blur(low, 12) / np.maximum(d, 1e-6) - .6
        self.w = np.where(near & (d > 1e-4), level, -99.0)
        self.h = np.where(near & ~wet, np.maximum(self.h, level + 1.6), self.h)
        self.h = np.where(wet, np.maximum(level + 1.6, np.minimum(self.h, level + 3)), self.h)

    def at(self, x, y, f=None):
        f = self.h if f is None else f
        a, b = min(max((x - self.x0) / 10, 0), self.nx - 1.001), min(max((y - self.y0) / 10, 0), self.ny - 1.001)
        i, j = int(a), int(b)
        s, t = a - i, b - j
        return (f[j, i] * (1 - s) + f[j, i + 1] * s) * (1 - t) + (f[j + 1, i] * (1 - s) + f[j + 1, i + 1] * s) * t


def dense(P, step=9):
    out = [P[0]]
    for a, b in zip(P, P[1:]):
        n = max(1, int(math.dist(a, b) // step))
        out += [(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n) for k in range(1, n + 1)]
    return out


def raise_roads(W, G, rails):
    """Heights: w['z'] is the ground (a bridge runs straight between its ends), w['Y'] what a road stands above it.
    A bridge has to be high only where something passes below. From there the height falls off along the connected roads,
    so roads that meet always meet at one height."""
    use = [w for w in W.values() if w['c'] < 6]
    span, layer = lambda w: w['t'].get('bridge', 'no') != 'no' and w['t'].get('tunnel') != 'yes', lambda w: max(1, num(w['t'].get('layer')) or 1)
    low = [w for w in use if w['c'] < 4 and not span(w) and w['t'].get('tunnel') != 'yes']
    below = [(LineString(w['P']), w['w'], 0, w) for w in low] + [(l, 5, k, None) for l, k in rails]
    held = {}                                   # where a road joins a bridge halfway, it meets the deck
    for w in sorted(W.values(), key=lambda w: w['c'] > 5 or not (span(w) or w['t'].get('tunnel') == 'yes')):
        w['P'] = dense(w['P'])
        w['z'] = [held[KEY(p)] if w['c'] < 6 and KEY(p) in held else G.at(*p) for p in w['P']]
        if w['c'] < 6 and (span(w) or w['t'].get('tunnel') == 'yes'):
            w['S'], D = 1, np.concatenate([[0], np.cumsum([math.dist(a, b) for a, b in zip(w['P'], w['P'][1:])])])
            a, b = w['z'][0], w['z'][-1]
            w['z'] = [a + (b - a) * d / (D[-1] or 1) for d in D]
            for p, z in zip(w['P'], w['z']): held.setdefault(KEY(p), z)
    # ---- what must be high: points of a bridge above a road, a railway or a lower bridge ----
    up, down = {}, {}
    for level in sorted({layer(w) for w in use if span(w)}):
        tree, now = STRtree([q[0] for q in below]), []
        for w in use:
            if not span(w) or layer(w) != level: continue
            here, top = LineString(w['P']), 0
            near = [below[i] for i in tree.query(here.buffer(w['w'] / 2 + 14), 'intersects') if below[i][3] is None or not set(below[i][3]['N']) & set(w['N'])]
            near = [q for q in near if q[2] < level or q[3] is None and q[2] <= level - 1]
            # where they really cross: a street that only touches the end of the bridge does not count
            own_ = {KEY(p) for p in w['P']}
            ends = shapely.multipoints([w['P'][0], w['P'][-1]])
            near = [(*q[:3], [x for x in shapely.get_coordinates(here.intersection(q[0])).tolist() if KEY(x) not in own_ and (ends.distance(Point(x)) > 6 or q[0].distance(ends) > .5)]) for q in near]
            under = [here.length > 60 and here.intersection(q[0].buffer((w['w'] + q[1]) / 2 - 1.5, cap_style='flat')).length > 40 for q in near]
            for i, p in enumerate(w['P']):
                a, b, h = w['P'][max(0, i - 1)], w['P'][min(i + 1, len(w['P']) - 1)], .5
                for (line, wide, rank, meet), beside in zip(near, under):
                    d = line.distance(Point(p))
                    if d > (w['w'] + wide) / 2 + 3: continue
                    s = line.project(Point(p)); u, v = line.interpolate(max(0, s - 2)), line.interpolate(s + 2)
                    along = abs(math.sin(math.atan2(b[1] - a[1], b[0] - a[0]) - math.atan2(v.y - u.y, v.x - u.x))) < .42
                    if d < (w['w'] + wide) / 2 - 1.5 and beside if along else any(math.dist(p, x) < (w['w'] + wide) / 2 + 9 for x in meet): h = max(h, math.ceil(2 * (G.at(*p) + 6.2 * (rank + 1) - w['z'][i])) / 2); top = max(top, rank + 1)
                k = KEY(p); up[k] = max(up.get(k, 0), h)
            now.append((here, w['w'], max(1, top), w))
        below += now
    for w in use:
        if w['t'].get('tunnel') == 'yes' and w['c'] < 5:
            w['H'] = -5.6
            for p in w['P']: down[KEY(p)] = 5.6
    # ---- the roads as a graph: length of every step, and shorter on bridges, which keep their height longer ----
    G_, arms, fixed = collections.defaultdict(list), collections.defaultdict(set), set()
    main = {KEY(p) for w in use if w['c'] < 5 for p in w['P']}                # driveways stay on the ground beside a ramp
    for w in use:
        K, s = [KEY(p) for p in w['P']], .3 if span(w) else 1
        if w['S']: fixed.update(K)
        for a, b in zip(K, K[1:]):
            d = math.dist(a, b) / 100
            if w['c'] < 5 or w['S'] or a not in main: G_[a].append((b, d, d * s))
            if w['c'] < 5 or w['S'] or b not in main: G_[b].append((a, d, d * s))
            if w['c'] < 5: arms[a].add(b); arms[b].add(a)
    cross = [k for k, n in arms.items() if len(n) > 2 and k not in fixed]       # a junction on the ground stays there if it can

    def spread_(start, step, end):
        """The lowest value at every point: start values, growing by step(length, length on bridges) per step, up to end."""
        best, heap = {}, [(v, k) for k, v in start.items()]
        heapq.heapify(heap)
        while heap:
            v, k = heapq.heappop(heap)
            if k in best: continue
            best[k] = v
            for q, d, e in G_[k]:
                if q not in best and v + step(d, e) < end: heapq.heappush(heap, (v + step(d, e), q))
        return best

    def field(must):
        if not must: return {}
        Y, most = collections.defaultdict(float), max(must.values())
        for h in set(must.values()):                                            # a climb of about 6 %
            for k, d in spread_({k: 0 for k, v in must.items() if v == h}, lambda d, e: e, 16 * h).items():
                q = 1 - d / (16 * h); Y[k] = max(Y[k], h * q * q * (3 - 2 * q))
        least = spread_({k: -v for k, v in must.items()}, lambda d, e: .12 * d, 0)       # 12 % where a junction is close
        cap = spread_({k: max(0, -least.get(k, 0)) for k in cross if k in Y}, lambda d, e: .12 * d, most)
        return {k: min(y, cap.get(k, 1e9)) for k, y in Y.items()}
    up, down = field(up), field(down)
    for w in W.values(): w['Y'] = [up.get(KEY(p), 0) - down.get(KEY(p), 0) if w['c'] < 6 else 0 for p in w['P']]
    for w in use:
        if w['c'] == 5 and not w['S']:
            for i, j in ((0, 1), (-1, -2)):
                if KEY(w['P'][i]) in main: w['Y'][i] = w['Y'][j]


def roads(data, area, G, edits):
    W, at = {}, collections.defaultdict(list)
    for id_, P, t, refs in data['ways']:
        c = ROAD.get(t.get('highway'))
        if c is None or t.get('area') == 'yes' or len(P) < 2 or refs is None or not LineString(P).intersects(area):
            continue
        ch = edits.get(id_, {})
        if ch.get('remove'): continue
        L = int(ch.get('lanes') or num(t.get('lanes')))
        one = t.get('oneway') == 'yes' or c == 4 or t.get('junction') == 'roundabout'
        w = {0: 3.4 * (L or 3) + 1.2, 1: 3.4 * (L or 2) + .8, 2: 7.2, 3: 5.8, 4: 3.6, 5: 3.8, 6: 1.6}[c]
        W[id_] = dict(id=id_, c=c, t=t, P=P, N=refs, w=ch.get('width') or min(w, 24), one=one, L=L or (3 if c == 0 else 2 if c < 3 else 1),
                      ln=LineString(P).length, H=0, S=0, name=t.get('name', ''))
        if c < 6:
            at[refs[0]].append(W[id_])
            at[refs[1]].append(W[id_])
    raise_roads(W, G, [(LineString(P), num(t.get('layer')) or 1) for _, P, t, refs in data['ways'] if t.get('railway') in ('rail', 'light_rail', 'subway', 'construction') and len(P) > 1 and t.get('bridge', 'no') != 'no'])
    return W


def runs(w):
    """Split a road where it changes between street level, raised and sunken."""
    kind = lambda i: 0 if abs(w['Y'][i]) < .3 and not w['S'] else 1 if w['Y'][i] > 0 else -1
    i, n = 0, len(w['P'])
    while i < n - 1:
        k, j = kind(i) or kind(i + 1), i + 1
        while j < n - 1 and (kind(j) or kind(j + 1)) == k:
            j += 1
        yield k, w['P'][i:j + 1], [z + y for z, y in zip(w['z'][i:j + 1], w['Y'][i:j + 1])]
        i = j


def columns(P, Z, half, blocked, square=False):
    """Where a raised road or railway stands on the ground: about every 30 m, never in a lane. If a road runs right below,
    two columns straddle it with a beam across. Gives (x, y, height, angle, column width, beam from, beam to, [offsets])."""
    L, out = LineString(P), []
    D = np.concatenate([[0], np.cumsum([math.dist(a, b) for a, b in zip(P, P[1:])])])
    if L.length < 16: return out
    box_ = lambda x, y, r, w, o: Polygon([(x + math.cos(r) * a - math.sin(r) * (o + b), y + math.sin(r) * a + math.cos(r) * (o + b)) for a, b in ((-1, -w / 2 - .2), (1, -w / 2 - .2), (1, w / 2 + .2), (-1, w / 2 + .2))])
    s, wide = 12.0, 1.8 if square else min(3, half * .9)
    while s < L.length - 2:
        found = None
        for straddle in (False, True):
            for ds in range(0, 16, 1 if not straddle else 3):
                if s + ds > L.length - 1: break
                a, b = L.interpolate(s + ds - .5), L.interpolate(s + ds + .5)
                x, y, z, r = (a.x + b.x) / 2, (a.y + b.y) / 2, float(np.interp(s + ds, D, Z)), math.atan2(b.y - a.y, b.x - a.x)
                if not straddle:
                    if blocked(box_(x, y, r, wide, 0), z): continue
                    found = (x, y, z, r, wide, -half * .86, half * .86, [0])
                else:
                    pair = [next((o * k for o in np.arange(max(1.5, half * .5), 17, .5) if not blocked(box_(x, y, r, 1.4, o * k), z)), None) for k in (-1, 1)]
                    if None in pair: continue
                    found = (x, y, z, r, 1.4, min(pair[0] - .7, -half * .86), max(pair[1] + .7, half * .86), pair)
                break
            if found: break
        if found: out.append(found); s += ds + 30
        else: s += 12
    return out


def classify(t, a, lv, h, density, inside, shoplike, comm, seed):
    v, am = t['building'], t.get('amenity', '')
    nm = t.get('name', '')
    if v == 'roof' or am == 'fuel': return CANOPY
    if v in ('church', 'chapel', 'cathedral', 'mosque') or am == 'place_of_worship' or (inside == 'place_of_worship' and a > 120): return CHURCH
    if v in ('school', 'university', 'college', 'kindergarten') or am in ('school', 'university', 'college') or (inside in ('school', 'university', 'college') and a > 90): return SCHOOL
    if v in ('hospital', 'government', 'public', 'civic') or am in ('hospital', 'townhall', 'police', 'fire_station', 'courthouse') or inside == 'hospital': return CIVIC
    if (h or lv * 3.2) > 30: return OFFICE if v in ('commercial', 'office') or re.search(r'Plaza|Corporate|Center|Office|Tower \d* ?Bldg', nm) else TOWER
    if v in ('industrial', 'warehouse', 'hangar', 'factory') or (inside == 'industrial' and a > 250): return SHED
    if v == 'mall' or t.get('shop') == 'mall' or (a > 4500 and (v in ('retail', 'commercial') or inside in ('retail', 'commercial'))): return MALL
    if v in ('office', 'commercial', 'retail', 'supermarket', 'hotel') or shoplike or (inside in ('commercial', 'retail') and a > 80): return SHOP
    if v in ('apartments', 'dormitory') or lv >= 5: return APARTMENT
    if a > 2200: return SHED
    if comm and a > 45 and rnd(seed * 3.1) < .62: return SHOP
    if a < 75 and density > .46: return INFORMAL
    if a < 130 and density > .5 or v in ('terrace', 'semidetached_house'): return ROWHOUSE
    if a > 420: return APARTMENT if density > .3 and rnd(seed * 5.3) < .55 else SHED if rnd(seed) < .4 else CIVIC
    return HOUSE


FLOORS = {INFORMAL: (1, 2, 2, 3), HOUSE: (1, 2, 2, 2), ROWHOUSE: (2, 2, 3), APARTMENT: (3, 4, 4, 5), TOWER: (12,), OFFICE: (10,), SHOP: (1, 2, 2, 3, 4),
          MALL: (4,), SHED: (2,), SCHOOL: (2, 3, 4), CHURCH: (3,), CIVIC: (2, 3), CANOPY: (1,)}
STOREY = {INFORMAL: 2.6, HOUSE: 3.0, ROWHOUSE: 2.9, SHOP: 3.4, MALL: 5.0, SHED: 4.2, CHURCH: 4.2, CIVIC: 3.6, SCHOOL: 3.4, CANOPY: 5.5, OFFICE: 3.8}


_job = None


def _call(i):
    return _job(i)


def spread(job, n):
    """Run job(0..n-1) on several cores; the workers share this process's data."""
    global _job
    _job = job
    with multiprocessing.get_context('fork').Pool(min(16, os.cpu_count() or 4)) as pool:
        out = pool.map(_call, range(n), chunksize=1)
    _job = None
    return out


def read_edits(home):
    e = runpy.run_path(str(home / 'edits.py'))
    ok = dict(BUILDINGS={'type', 'floors', 'height', 'name', 'remove', 'landmark'}, ROADS={'width', 'lanes', 'remove'}, ADD_BUILDINGS={'at', 'size', 'turn', 'type', 'floors', 'height', 'name'})
    for part, keys in ok.items():
        for q in (e[part].values() if isinstance(e[part], dict) else e[part]):
            if set(q) - keys: sys.exit(f'{home.name}/edits.py: {part} does not know {sorted(set(q) - keys)}. Use {sorted(keys)}')
            if q.get('type', 'HOUSE') not in TYPES: sys.exit(f"{home.name}/edits.py: unknown type {q['type']}. Use {TYPES}")
    return e


def build(name, only_roads=False):
    t0 = time.time()
    with open(ROOT / 'data/work/cities' / f'{name}.pkl', 'rb') as f:
        data = pickle.load(f)
    home = ROOT / 'public/cities' / name
    conf, ed = json.loads((home / 'city.json').read_text(encoding='utf-8')), read_edits(home)
    outline = data['outline']
    b = outline.bounds
    i0, j0, i1, j1 = math.floor(b[0] / T), math.floor(b[1] / T), math.ceil(b[2] / T), math.ceil(b[3] / T)
    B = (i0 * T, j0 * T, i1 * T, j1 * T)
    area = outline.buffer(390, quad_segs=2)
    shapely.prepare(area)
    shapely.prepare(outline)
    own = lambda x, y: bool(shapely.contains_xy(outline, x, y))     # is this point in the city?
    cells = [(i, j) for i in range(i0, i1) for j in range(j0, j1) if outline.intersects(box(i * T, j * T, i * T + T, j * T + T))]
    cells = [(i, j) for i, j in cells if outline.intersection(box(i * T, j * T, i * T + T, j * T + T)).area > 1]
    out = home / 'tiles'
    out.mkdir(parents=True, exist_ok=True)

    # ---- areas: water, greens, land use ----
    water, greens, zones, creeks, pools, barriers = [], [], [], [], [], []
    shapes = [([(P, [])], t) for _, P, t, _ in data['ways'] if len(P) > 3 and P[0] == P[-1] and 'building' not in t and 'highway' not in t] + [(r, t) for _, r, t in data['areas'] if 'building' not in t]
    for rings, t in shapes:
        kind = None
        if t.get('natural') == 'water' or t.get('waterway') == 'riverbank' or t.get('landuse') in ('reservoir', 'basin'): kind = water
        elif t.get('leisure') == 'swimming_pool': kind = pools
        elif t.get('leisure') in ('park', 'garden', 'golf_course', 'pitch', 'playground', 'nature_reserve') or t.get('landuse') in ('grass', 'cemetery', 'recreation_ground', 'forest', 'farmland', 'meadow', 'village_green') or t.get('natural') in ('wood', 'scrub', 'grassland', 'wetland', 'sand'): kind = greens
        elif t.get('landuse') or t.get('amenity') in ('school', 'university', 'college', 'hospital', 'place_of_worship', 'parking', 'marketplace') or t.get('leisure') == 'sports_centre': kind = zones
        if kind is None: continue
        for o, h in rings:
            p = valid(o, h)
            if p is None or not p.intersects(area): continue
            for q in polys(p):
                kind.append(q if kind is water or kind is pools else (q, t))
    for _, P, t, refs in data['ways']:
        if len(P) < 2: continue
        l = LineString(P)
        if t.get('waterway') in ('river', 'stream', 'canal', 'drain', 'ditch') and t.get('tunnel', 'no') in ('no',) and l.intersects(area):
            creeks.append((l, {'river': 9, 'canal': 6, 'stream': 5, 'drain': 2.6, 'ditch': 1.6}[t['waterway']] if not num(t.get('width')) else min(20, num(t['width']))))
        elif t.get('barrier') in ('wall', 'fence', 'retaining_wall', 'hedge') and l.intersects(area): barriers.append((l, t['barrier'] == 'fence'))
    water = [q for p in water for q in polys(p.intersection(area))] + polys(data['bay'])
    G = Ground(B)
    G.rivers(water)
    wu = unary_union(water) if water else Polygon()
    shapely.prepare(wu)
    WT0 = STRtree(water)
    creeks = [(q, w) for l, w in creeks for q in lines(l.difference(unary_union([water[k] for k in WT0.query(l, 'intersects')]).buffer(1)))]

    # ---- roads ----
    W = roads(data, area, G, ed['ROADS'])
    if only_roads:                              # just the traffic network, a few seconds
        net = network(W, data['nodes'], outline, out, S := C * T)
        meta = json.loads((out / 'area.json').read_text(encoding='utf-8'))
        meta.pop('traffic', None)
        meta['roads'] = net.pop('blocks')
        meta['counts']['lights'] = net['lights']
        (out / 'area.json').write_text(json.dumps(meta, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')
        return print(f'{name}: {time.time() - t0:.0f}s', net, flush=True)
    level, decks, ramps = [], [], []
    for w in W.values():
        if w['H'] < -1: continue
        for k, P, Z in runs(w):
            (level if k == 0 else decks if k > 0 else ramps).append(dict(w, P=P, Z=Z))
    hard = [LineString(r['P']).buffer(r['w'] / 2, cap_style='round', quad_segs=3) for r in level if r['c'] < 4]
    HT = STRtree(hard)
    big = [r for r in level if r['c'] < 3]
    bigT, allT = STRtree([LineString(r['P']) for r in big]), STRtree([LineString(r['P']) for r in level if r['c'] < 6])
    lev = [r for r in level if r['c'] < 6]
    # what vehicles drive on, with a little room to spare; nothing solid may stand here
    lanes = [LineString(r['P']).buffer(r['w'] / 2 + .4, quad_segs=3) for r in level + decks + ramps if r['c'] < 5]
    lanesT = STRtree(lanes)

    def clear(p):
        """The parts of a footprint that are not on a road, with room to turn at corners."""
        k = lanesT.query(p.buffer(3), 'intersects')
        if not len(k): return [p]
        road = unary_union([lanes[q] for q in k]).buffer(2.5, quad_segs=3).buffer(-2.5, quad_segs=3)
        if not road.intersects(p): return [p]
        cut = [q for q in polys(p.difference(road)) if q.area > 7 and not q.buffer(-.7).is_empty]
        return [q for c in cut for q in polys(valid(list(c.simplify(.2).exterior.coords))) if q.area >= 7]

    # ---- buildings ----
    raw = []
    near = lambda p: B[0] - 200 <= p[0] < B[2] + 200 and B[1] - 200 <= p[1] < B[3] + 200
    for id_, P, t, _ in data['ways']:
        if 'building' in t and len(P) > 3 and near(P[0]): raw.append((id_, P, t))
    for id_, rings, t in data['areas']:
        if 'building' in t:
            raw += [(-id_, o, t) for o, _ in rings if near(o[0])]      # relations get a minus sign
    left = set(ed['BUILDINGS'])
    railways = ROOT / 'public/metro/rail.json'             # stations are drawn with their railway line, see tools/rail.py
    lines_ = json.loads(railways.read_text(encoding='utf-8')) if railways.exists() else dict(replaces=[], piers=[])
    stations, piers = set(lines_['replaces']), [c for c in lines_['piers'] if own(c[0] / 10, c[1] / 10)]
    raw = [r for r in raw if r[0] not in stations]
    for n, a in enumerate(ed['ADD_BUILDINGS']):
        (x, y), (w, d), q = local(*a['at']), a['size'], math.radians(a.get('turn', 0))
        P = [(x + u * w / 2 * math.cos(q) - v * d / 2 * math.sin(q), y + u * w / 2 * math.sin(q) + v * d / 2 * math.cos(q)) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1), (-1, -1))]
        raw.append((f'new{n}', P, {'building': 'yes', '_edit': a, **({'name': a['name']} if a.get('name') else {})}))
    F = []
    for id_, P, t in raw:
        if id_ in ed['BUILDINGS']:
            left.discard(id_)
            t = {**t, '_edit': ed['BUILDINGS'][id_], **({'name': ed['BUILDINGS'][id_]['name']} if ed['BUILDINGS'][id_].get('name') else {})}
            if t['_edit'].get('remove'): continue
        if t['building'] in ('no', 'construction', 'ruins') or num(t.get('min_height')) > 3 or num(t.get('building:min_level')) > 1: continue
        p = valid(P)
        if p is None or p.geom_type != 'Polygon' or p.area < 7: continue
        p = shapely.geometry.polygon.orient(p.simplify(.25), 1)
        if p.area >= 7: F.append((id_, Polygon(p.exterior), t))
    if left: print(f'   {name}/edits.py: no such building in this city: {sorted(left)}')
    inside, step = [own(f[1].centroid.x, f[1].centroid.y) for f in F], 500      # a building belongs to one city, whatever is cut off
    parts = [q for part in spread(lambda q: [clear(f[1]) for f in F[q * step:(q + 1) * step]], math.ceil(len(F) / step)) for q in part]
    trimmed = sum(len(q) != 1 or q[0] is not f[1] and abs(q[0].area - f[1].area) > .01 for f, q in zip(F, parts))
    pairs = [((f[0], shapely.geometry.polygon.orient(Polygon(q.exterior), 1), f[2]), o) for f, L, o in zip(F, parts, inside) for q in L]
    F, mine = [f for f, _ in pairs], [f for f, o in pairs if o and not f[2].get('_edit', {}).get('landmark')]  # landmarks.js draws those itself
    barriers = [(l, f) for g, f in barriers for l in lines(g.difference(unary_union([lanes[q] for q in lanesT.query(g, 'intersects')]))) if l.length > .5]
    FT = STRtree([f[1] for f in F])
    cover = np.zeros((G.ny // 4 + 2, G.nx // 4 + 2))          # share of each 40 m cell that is built on
    for _, p, _ in F:
        cover[int((p.centroid.y - G.y0) // 40), int((p.centroid.x - G.x0) // 40)] += p.area / 1600
    cs = sum(np.pad(cover, 1)[1 + a:cover.shape[0] + 1 + a, 1 + b:cover.shape[1] + 1 + b] for a in (-1, 0, 1) for b in (-1, 0, 1)) / 9
    ZT = STRtree([z[0] for z in zones])
    shops = [Point(x, y) for _, x, y, t in data['nodes'] if t.get('shop') or t.get('amenity') in ('restaurant', 'fast_food', 'cafe', 'bank', 'pharmacy')]
    ST = STRtree(shops)
    tiles, far = collections.defaultdict(lambda: collections.defaultdict(list)), collections.defaultdict(list)
    key = lambda x, y: (int(x // T), int(y // T))
    stats, known, places = collections.Counter(), 0, []

    def house(id_, p, t):
        c, ch = p.centroid, t.get('_edit', {})
        a, seed = p.area, abs(id_ if isinstance(id_, int) else 7001 + int(id_[3:]) * 37) % 9973
        lv, h = ch.get('floors') or num(t.get('building:levels')), ch.get('height') or (0 if ch.get('floors') else num(t.get('height')))
        real = bool(lv or h)
        ins = ''
        for i in ZT.query(c, 'intersects'):
            z = zones[i][1]
            ins = z.get('amenity') or z.get('landuse') if ins in ('', 'residential') else ins
        i, d = (lambda q: (q[0][0], q[1][0]) if len(q[0]) else (None, 99))(bigT.query_nearest(p, return_distance=True)) if big else (None, 99)
        comm = i is not None and d - big[i]['w'] / 2 < 7
        k = classify(t, a, lv, h, cs[int((c.y - G.y0) // 40), int((c.x - G.x0) // 40)], ins, len(ST.query(p, 'contains')) > 0, comm, seed)
        if ch.get('type'): k = TYPES.index(ch['type'])
        if not lv:
            f = FLOORS[k]
            lv = max(1, round(h / STOREY.get(k, 3.1))) if h else f[int(rnd(seed * 1.7) * len(f))]
        lv = int(max(1, lv))
        if not h: h = lv * STOREY.get(k, 3.1) + (.5 if k != INFORMAL else rnd(seed) * .7)
        P = list(p.exterior.coords)[:-1]
        # which wall faces the street
        front, fd = 0, 99
        q = allT.query_nearest(p, return_distance=True)
        if len(q[0]) and q[1][0] < 25:
            r = LineString(lev[q[0][0]]['P'])
            best = 1e9
            for e in range(len(P)):
                m, L = ((P[e][0] + P[(e + 1) % len(P)][0]) / 2, (P[e][1] + P[(e + 1) % len(P)][1]) / 2), math.dist(P[e], P[(e + 1) % len(P)])
                s = r.distance(Point(m)) - min(L, 12) * .5
                if L > 1.8 and s < best: best, front = s, e
            fd = max(0, q[1][0] - lev[q[0][0]]['w'] / 2)
        zs = [G.at(*v) for v in P]
        z0, z1 = min(zs), sum(zs) / len(zs)
        tk = key(c.x, c.y)
        ox, oy = tk[0] * T, tk[1] * T
        return tk, [k, round(h * 10), lv, seed, round(z0 * 10) - 4, round(z1 * 10), front, round(min(fd, 25) * 10)] + dm([(x - ox, y - oy) for x, y in P]), id_, real, a, [t['name'], round(c.x), round(c.y), round(z1 + h), 0] if t.get('name') else None
    size_ = 400
    for part in spread(lambda q: [house(*f) for f in mine[q * size_:(q + 1) * size_]], math.ceil(len(mine) / size_)):
        for tk, rec, id_, real, a, label in part:
            D = tiles[tk]
            if real: D['hk'].append(len(D['b']))        # which ones have a known height
            D['b'].append(rec); D['id'].append(id_)
            far[(tk[0] // C, tk[1] // C)].append((a, tk, rec))
            stats[rec[0]] += 1; known += real
            if label: places.append(label)

    # ---- per tile: ground surfaces, curbs, trees, poles ----
    FU = [f[1] for f in F]
    for r in level: r['g'] = LineString(r['P'])
    LT = STRtree([r['g'] for r in level])
    GT, WT = STRtree([g[0] for g in greens]), STRtree(water)
    CL = [c[0] for c in creeks]
    CT, PT, BT = STRtree(CL), STRtree(pools), STRtree([b[0] for b in barriers])
    trees = [(x, y) for _, x, y, t in data['nodes'] if t.get('natural') == 'tree' and own(x, y)]
    trees = [t for t in trees if not len(lanesT.query(Point(t), 'within'))]
    known_trees = len(trees)
    tree_at = collections.defaultdict(list)
    for p in trees: tree_at[key(*p)].append(p)

    def cut_lines(sq, wat, ox, oy):
        """The city border inside this square, with the outside on its right: [over water?, x, y, ...]"""
        res = []
        for l0 in lines(outline.boundary.intersection(sq)):
            for wet, part in ((0, l0.difference(wat)), (1, l0.intersection(wat))):
                for l in lines(part):
                    P = dense(list(l.coords), 10)
                    if l.length < .3: continue
                    a, b = max(zip(P, P[1:]), key=lambda q: math.dist(*q))
                    d = math.dist(a, b) or 1
                    if own((a[0] + b[0]) / 2 + (b[1] - a[1]) / d * .3, (a[1] + b[1]) / 2 - (b[0] - a[0]) / d * .3): P = P[::-1]
                    res.append([wet] + dm([(x - ox, y - oy) for x, y in P]))
        return res

    def tile(q):
        (i, j), D = cells[q], collections.defaultdict(list)
        sq, ox, oy = box(i * T, j * T, (i + 1) * T, (j + 1) * T), i * T, j * T
        wide = sq.buffer(25, join_style='mitre')
        edge = not outline.contains(wide)
        sq_ = sq
        if edge: sq = sq.intersection(outline)
        rel = lambda pts: dm([(p[0] - ox, p[1] - oy) for p in pts])
        for q in sorted(LT.query(wide, 'intersects')):         # same order in every tile, so markings meet at the seams
            r = level[q]
            for l in lines(r['g'].intersection(wide)):
                s = r['g'].project(Point(l.coords[0]))
                D['r'].append([r['c'], round(r['w'] * 10), int(r['one']), r['L'], round(s * 10)] + rel(l.coords))
        built = unary_union([FU[q] for q in FT.query(wide, 'intersects')])
        pv = unary_union(polys(unary_union([hard[q] for q in HT.query(wide, 'intersects')]).intersection(wide)))
        wat = unary_union([water[q] for q in WT.query(wide, 'intersects')]).intersection(wide) if water else Polygon()
        # sidewalks: a strip beside the paving, minus buildings and water. Its street edge is the curb
        sw = []
        for c, wd in ((1, 2.4), (2, 1.7), (3, .9)):
            rs = [level[q] for q in LT.query(wide, 'intersects') if (level[q]['c'] in (0, 1) if c == 1 else level[q]['c'] == c)]
            sw += [r['g'].buffer(r['w'] / 2 + wd, cap_style='flat') for r in rs]
        walk = unary_union(sw).difference(pv).difference(built.buffer(.05)).difference(wat).intersection(sq)
        for p in polys(walk):
            if p.area > 1.5: D['s'].append([rel(p.simplify(.08).exterior.coords)] + [rel(h.coords) for h in p.interiors])
        for l in lines(pv.boundary.intersection(walk.buffer(.12))) if pv.area else []:
            if l.length > 1: D['k'].append(rel(l.simplify(.08).coords))
        for p in polys(pv): D['v'].append([rel(p.simplify(.05).exterior.coords)] + [rel(h.coords) for h in p.interiors])
        for q in GT.query(wide, 'intersects'):
            g, t = greens[q]
            v = 1 if t.get('leisure') == 'pitch' else 2 if t.get('natural') in ('wood', 'scrub') or t.get('landuse') == 'forest' else 3 if t.get('landuse') in ('farmland', 'meadow') or t.get('natural') == 'grassland' else 4 if t.get('landuse') == 'cemetery' else 5 if t.get('natural') == 'sand' else 0
            D['g'] += [[v, rel(p.exterior.coords)] for p in polys(g.intersection(wide))]
        for p in polys(wat):
            D['w'].append([rel(p.exterior.coords)] + [rel(h.coords) for h in p.interiors])
        inner = wat.intersection(sq)
        if not inner.is_empty:              # small pieces so the surface can follow the river's fall
            for a in range(5):
                for b in range(5):
                    for p in polys(inner.intersection(box(ox + a * 50, oy + b * 50, ox + a * 50 + 50, oy + b * 50 + 50))):
                        D['wm'].append([rel(p.exterior.coords)] + [rel(h.coords) for h in p.interiors])
            for l in lines(unary_union([water[q] for q in WT.query(wide, 'intersects')]).boundary.intersection(sq)): D['wb'].append(rel(dense(list(l.coords), 12)))
        for q in CT.query(wide, 'intersects'):
            for l in lines(CL[q].intersection(sq)): D['c'].append([round(creeks[q][1] * 10)] + rel(dense(list(l.coords))))
        D['p'] += [rel(p.exterior.coords) for q in PT.query(sq, 'intersects') for p in polys(pools[q].intersection(sq))]
        D['f'] += [[int(barriers[q][1])] + rel(dense(list(l.coords), 14)) for q in BT.query(sq, 'intersects') for l in lines(barriers[q][0].intersection(sq))]
        # trees where nothing else stands
        block = unary_union([built.buffer(1.1), pv.buffer(.6), wat.buffer(1.5)] + [LineString(r['P']).buffer(r['w'] / 2 + .8) for r in (level[q] for q in LT.query(wide, 'intersects')) if r['c'] > 3]
                            + [CL[q].buffer(creeks[q][1] / 2 + .6) for q in CT.query(wide, 'intersects')] + [LineString(r['P']).buffer(r['w'] / 2 + 1.5) for r in decks + ramps if LineString(r['P']).intersects(wide)])
        shapely.prepare(block)
        rg = np.random.default_rng(abs(i * 1000003 + j))
        pts = rg.random((900, 2)) * T + (ox, oy)
        free = ~shapely.contains_xy(block, pts[:, 0], pts[:, 1])
        if edge: free &= shapely.contains_xy(outline, pts[:, 0], pts[:, 1])
        gu = unary_union([greens[q][0] for q in GT.query(sq, 'intersects') if greens[q][1].get('leisure') != 'pitch'])
        wood = unary_union([greens[q][0] for q in GT.query(sq, 'intersects') if greens[q][1].get('natural') in ('wood', 'scrub') or greens[q][1].get('landuse') == 'forest'])
        ing, inw = shapely.contains_xy(gu, pts[:, 0], pts[:, 1]), shapely.contains_xy(wood, pts[:, 0], pts[:, 1])
        chance = np.where(inw, .95, np.where(ing, .34, .25 + .2 * (np.sin(pts[:, 0] * .021 + 1) * np.cos(pts[:, 1] * .027) > .1)))
        pick = pts[free & (rg.random(900) < chance * conf.get('trees', 1))]
        for x, y in list(pick) + tree_at[(i, j)]:
            q = rg.random()
            D['t'].append([round((x - ox) * 10), round((y - oy) * 10), round((3.2 + q * q * 8.5) * 10), int(rg.random() * 4)])
        if edge:
            D['x'] = [[rel(p.exterior.coords)] + [rel(h.coords) for h in p.interiors] for p in polys(wide.difference(outline))]
            D['cut'] = cut_lines(sq_, wat, ox, oy)
        return D
    ntree = 0
    for q, D in zip(cells, spread(tile, len(cells))):
        tiles[q].update(D); ntree += len(D['t'])


    # ---- electric poles and wires, street lamps ----
    BU = STRtree(FU)
    npole = 0
    for w in W.values():
        if w['c'] > 3 or w['S'] or 'link' in w['t'].get('highway', '') or w['ln'] < 25: continue
        L, side = LineString(w['P']), 1 if rnd(w['id'] % 9973) > .5 else -1
        o = w['w'] / 2 + (1.0 if w['c'] < 3 else .55)
        chain = []
        for s in np.arange(6, L.length, 33 if w['c'] == 3 else 38):
            a, b = L.interpolate(s), L.interpolate(min(s + 1, L.length)) if s + 1 < L.length else L.interpolate(s - 1)
            sg = 1 if s + 1 < L.length else -1
            dx, dy = (b.x - a.x) * sg, (b.y - a.y) * sg
            m = math.hypot(dx, dy) or 1
            x, y = a.x - dy / m * o * side, a.y + dx / m * o * side
            pt = Point(x, y)
            if not own(x, y) or wu.contains(pt) or len(BU.query(pt, 'intersects')) or len(lanesT.query(pt, 'within')): 
                chain.append(None); continue
            chain.append((x, y, round(G.at(x, y) * 10), math.atan2(dy, dx) + (0 if side > 0 else math.pi)))
        for a, b in zip(chain, chain[1:] + [None]):
            if a is None: continue
            tk = key(a[0], a[1])
            q = [round((a[0] - tk[0] * T) * 10), round((a[1] - tk[1] * T) * 10), a[2], round(a[3] * 100), w['c']]
            if b is not None: q += [round((b[0] - tk[0] * T) * 10), round((b[1] - tk[1] * T) * 10), b[2]]
            tiles[tk]['e'].append(q)
            npole += 1

    # ---- raised and sunken roads, traffic paths ----
    joins = collections.defaultdict(list)       # where just two bridges meet, the narrow one widens over its last 18 m
    for w in W.values():
        if w['c'] < 5:
            for p in (w['P'][0], w['P'][-1]): joins[KEY(p)].append(w)
            for p in w['P'][1:-1]: joins[KEY(p)] += [w, w]
    goal = {k: max(q['w'] for q in v) for k, v in joins.items() if len(v) == 2 and v[0] is not v[1] and abs(v[0]['w'] - v[1]['w']) > .4}
    for lst, nm in ((decks, 'd'), (ramps, 'u')):
        for r in lst:
            P = [(x, y, z) for (x, y), z in zip(r['P'], r['Z'])]
            wide = [r['w']] * len(P)
            for end, step in ((0, 1), (-1, -1)):
                g = goal.get(KEY(P[end]), 0) if nm == 'd' and r['c'] < 5 else 0
                if g > r['w']:
                    wide[end] = g
                    if len(P) > 3: wide[end + step] = (g + r['w']) / 2
            cur = []

            def put():
                if not cur: return
                (i, j), a, b = cur[0]
                tiles[(i, j)][nm].append([r['c'], round(a * 10) if a == b else [round(a * 10), round(b * 10)]] + dm([(x - i * T, y - j * T, z) for x, y, z in cur[1]]))
            for k, (a, b) in enumerate(zip(P, P[1:])):          # each tile keeps the pieces that start in it
                if not own((a[0] + b[0]) / 2, (a[1] + b[1]) / 2):
                    put(); cur = []
                    continue
                is_ = (key((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), wide[k], wide[k + 1])
                if cur and cur[0] == is_ and is_[1] == is_[2]: cur[1].append(b)
                else: put(); cur = [is_, [a, b]]
            put()
    # columns: clear of the lanes on the ground and of lower raised roads
    levelT, raised = STRtree([LineString(r['P']).buffer(r['w'] / 2 + .4) for r in lev]), decks + ramps
    raisedT = STRtree([LineString(r['P']).buffer(r['w'] / 2 + .4) for r in raised])

    course = [(LineString(r['P']), np.concatenate([[0], np.cumsum([math.dist(a, b) for a, b in zip(r['P'], r['P'][1:])])]), r['Z']) for r in raised]
    over = lambda q, pt: float(np.interp(course[q][0].project(pt), course[q][1], course[q][2]))

    def blocked(shape, z):
        if len(levelT.query(shape, 'intersects')): return True
        return any(over(q, shape.centroid) < z - .9 for q in raisedT.query(shape, 'intersects'))
    record = lambda c, ox, oy: [round((c[0] - ox) * 10), round((c[1] - oy) * 10), round(c[2] * 10), round(c[3] * 100), round(c[4] * 10), round(c[5] * 10), round(c[6] * 10)] + [round(o * 10) for o in c[7]]
    stands = [c for part in spread(lambda q: columns(decks[q]['P'], decks[q]['Z'], decks[q]['w'] / 2, blocked), len(decks)) for c in part] if decks else []
    for c in stands:
        if not own(c[0], c[1]) or c[2] - G.at(c[0], c[1]) < 2.4 or (len(c[7]) > 1 and c[2] - G.at(c[0], c[1]) < 4.5): continue
        tk = key(c[0], c[1]); tiles[tk]['q'].append(record(c, tk[0] * T, tk[1] * T))
    # ---- names ----
    seen, streets = set(), []
    for w in sorted(W.values(), key=lambda w: (w['c'], -w['ln'])):
        m = w['P'][len(w['P']) // 2]
        k = (w['name'], int(m[0] // 350), int(m[1] // 350))
        if w['name'] and w['c'] < 4 and k not in seen and own(*m):
            seen.add(k); streets.append([w['name'], round(m[0]), round(m[1]), round(w['z'][len(w['P']) // 2]) + 5, 4, w['c']])
    for _, x, y, t in data['nodes']:
        if t.get('name') and own(x, y):
            if t.get('place') in ('quarter', 'neighbourhood', 'suburb', 'village', 'city'): places.append([t['name'], round(x), round(y), round(G.at(x, y)) + 12, 2])
            elif t.get('amenity') or t.get('shop'): places.append([t['name'], round(x), round(y), round(G.at(x, y)) + 5, 1])
    # ---- 1 km blocks for the distance: simple outlines, main surfaces, no small parts ----
    blocks = sorted({(i // C, j // C) for i, j in cells})
    S = C * T

    def block(q):
        I, J = blocks[q]
        ox, oy, D = I * S, J * S, collections.defaultdict(list)
        sq = box(ox, oy, ox + S, oy + S)
        rel = lambda pts: dm([(p[0] - ox, p[1] - oy) for p in pts])
        ringset = lambda p: [rel(p.exterior.coords)] + [rel(h.coords) for h in p.interiors]
        for a, tk, rec in sorted(far[(I, J)], key=lambda f: -f[0]):
            if a < 16: continue
            dx, dy = tk[0] * T - ox, tk[1] * T - oy
            p = Polygon([(rec[k] / 10 + dx, rec[k + 1] / 10 + dy) for k in range(8, len(rec), 2)])
            m = p.simplify(1.2 if a < 400 else 2.5)
            p = m if m.geom_type == 'Polygon' and m.is_valid and m.area > a * .7 else p
            D['b'].append(rec[:6] + [0, 250] + dm(list(shapely.geometry.polygon.orient(p, 1).exterior.coords)[:-1]))
        for k in LT.query(sq, 'intersects'):
            r = level[k]
            if r['c'] > 3: continue
            for l in lines(r['g'].intersection(sq)): D['r'].append([r['c'], round(r['w'] * 10), 0, 1, 0] + rel(l.simplify(1).coords))
        for k in GT.query(sq, 'intersects'):
            g, t = greens[k]
            v = 1 if t.get('leisure') == 'pitch' else 2 if t.get('natural') in ('wood', 'scrub') or t.get('landuse') == 'forest' else 3 if t.get('landuse') in ('farmland', 'meadow') or t.get('natural') == 'grassland' else 4 if t.get('landuse') == 'cemetery' else 5 if t.get('natural') == 'sand' else 0
            D['g'] += [[v, rel(p.simplify(2).exterior.coords)] for p in polys(g.intersection(sq)) if p.area > 60]
        wat = unary_union([water[k] for k in WT.query(sq, 'intersects')]).intersection(sq)
        D['w'] = [ringset(p.simplify(1.5)) for p in polys(wat) if p.area > 60]
        for k in CT.query(sq, 'intersects'):
            D['c'] += [[round(creeks[k][1] * 10)] + rel(l.simplify(1.5).coords) for l in lines(CL[k].intersection(sq))]
        if not outline.contains(sq):
            D['x'] = [ringset(p) for p in polys(sq.difference(outline))]
            D['cut'] = cut_lines(sq, wat, ox, oy)
        for a in range(C):
            for b in range(C):
                t = tiles.get((I * C + a, J * C + b))
                if not t: continue
                for x in t['t']: D['t'] += [round(x[0] / 10 + a * T), round(x[1] / 10 + b * T), round(x[2] / 10)]
                for d in t['d']:
                    if d[0] < 5: D['d'].append(d[:2] + [v + (a * T * 10 if k % 3 == 0 else b * T * 10 if k % 3 == 1 else 0) for k, v in enumerate(d[2:])])
        text = json.dumps(D, separators=(',', ':'))
        (out / f'f_{I}_{J}.json').write_text(text)
        return len(text)

    def save(q):
        i, j = cells[q]
        text = json.dumps(tiles[(i, j)], separators=(',', ':'))
        (out / f'{i}_{j}.json').write_text(text)
        return len(text)
    done, out = out, home / 'tiles.new'          # swapped in at the end, so an open map never finds half a city
    shutil.rmtree(out, ignore_errors=True); out.mkdir()
    # ---- where people walk ----
    low = [LineString(r['P']).buffer(r['w'] / 2 + .3, quad_segs=3) for r in ramps if r['c'] < 5]
    low += [LineString([a, b]).buffer(r['w'] / 2 + .3, cap_style='flat') for r in decks for a, b, y, z in zip(r['P'], r['P'][1:], r['Z'], r['Z'][1:]) if a != b and min(y - G.at(*a), z - G.at(*b)) < 2.8]
    foot = [box(-1, -c[4] / 2, 1, c[4] / 2) for c in stands]
    legs = [shapely.affinity.translate(shapely.affinity.rotate(p, c[3], (0, 0), use_radians=True), c[0] - math.sin(c[3]) * o, c[1] + math.cos(c[3]) * o) for p, c in zip(foot, stands) for o in c[7]]
    legs += [Point(c[0] / 10 - math.sin(c[3] / 100) * o / 10, c[1] / 10 + math.cos(c[3] / 100) * o / 10).buffer(1.3) for c in piers for o in c[7:]]
    posts = [(k[0] * T + e[0] / 10, k[1] * T + e[1] / 10, .17) for k, D in tiles.items() for e in D['e']] + [(k[0] * T + t[0] / 10, k[1] * T + t[1] / 10, .1 + t[2] / 700) for k, D in tiles.items() for t in D['t']]
    shops = np.array([(k[0] * T + b[8] / 10, k[1] * T + b[9] / 10) for k, D in tiles.items() for b in D['b'] if b[0] in (SHOP, MALL, OFFICE, SCHOOL, CHURCH, CIVIC)])
    ways, zebra = walks(W, data['nodes'], runs, low, [f[1] for f in F] + water + [l.buffer(.12) for l, _ in barriers] + legs, hard, posts, shops, outline, out, C * T, spread)
    for x, y, a, w in zebra:                    # painted crossings, in every tile they touch
        for tk in {key(x + i, y + j) for i in (-w, 0, w) for j in (-w, 0, w)}:
            if tk in tiles: tiles[tk]['z'].append([round((x - tk[0] * T) * 10), round((y - tk[1] * T) * 10), round(a * 100), round(w * 10)])
    lost = sum(len(D['b']) for k, D in tiles.items() if k not in set(cells))
    size, fsize = sum(spread(save, len(cells))), sum(spread(block, len(blocks)))
    np.concatenate([(G.h * 100).ravel(), (G.w * 100).ravel()]).round().astype('<i2').tofile(out / 'ground.bin')
    net = network(W, data['nodes'], outline, out, S)
    main = max(polys(outline), key=lambda p: p.area)
    meta = dict(title=conf['name'], tile=T, block=C, tiles=cells, blocks=blocks, box=B, view=[round(v) for v in main.bounds], ground=dict(x0=G.x0, y0=G.y0, nx=G.nx, ny=G.ny, step=10),
                places=places, streets=streets, counts=dict(buildings=len(mine), knownHeights=known, trees=ntree, mappedTrees=known_trees, poles=npole, lights=net['lights'], sidewalkKm=ways['km'], crossings=ways['crossings']), roads=net['blocks'], walks=ways['blocks'])
    (out / 'area.json').write_text(json.dumps(meta, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')
    old = home / 'tiles.old'; shutil.rmtree(old, ignore_errors=True); done.rename(old); out.rename(done); shutil.rmtree(old)
    print(f'{name}: {time.time() - t0:.0f}s, {len(cells)} tiles, near {size / 1e6:.0f} MB, far {fsize / 1e6:.1f} MB', meta['counts'], {TYPES[k]: v for k, v in stats.most_common()}, f'{trimmed} buildings cut back from roads', f'LOST {lost}' if lost else '', flush=True)


if __name__ == '__main__':
    every = sorted(p.stem for p in (ROOT / 'data/work/cities').glob('*.pkl'))
    args = [a for a in sys.argv[1:] if a != '--roads']
    want = every if args == ['all'] else args
    if not want or set(want) - set(every): sys.exit(f'Choose from: {", ".join(every)}, or all')
    for w in want: build(w, '--roads' in sys.argv)
