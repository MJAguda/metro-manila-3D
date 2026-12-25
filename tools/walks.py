"""Where people walk: used by tools/tiles.py.

Sidewalks run along both sides of every street that has a clear strip beside it, cross streets at junctions and meet at
corners. Nothing solid stands in the way: strips stop at buildings, walls, water and columns. Writes tiles/w_<I>_<J>.json,
one per 1 km block, lengths in dm:
  s: [people here x100, outward side (1 left, -1 right), x, y, free width, raised, then steps dx, dy, free width, raised ...]
  x: [way, x, y, x, y, painted]        a crossing, from curb to curb       l: [x, y, x, y]     a short link at a corner
  o: [x, y, radius cm]                 poles and trees to walk around
"""
import collections, json, math
import numpy as np
import shapely
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from shapely import STRtree
from shapely.geometry import LineString, Point
from shapely.ops import substring, unary_union

BODY = .2                                       # half a person
KERB = {0: .18, 1: .18, 2: .18, 3: -.1}         # the walking line's distance from the road's edge; in small streets people use the edge itself
ROOM = {0: 1.75, 1: 1.75, 2: 1.05, 3: .6}       # free width beyond that line, by road class
KEY = lambda p: (round(p[0] * 100), round(p[1] * 100))
rnd = lambda n: (math.sin(n * 127.1 + 3.7) * 43758.5453) % 1


def parts(g):
    if g.is_empty: return []
    if g.geom_type in ('LineString', 'LinearRing'): return [g]
    return [p for q in getattr(g, 'geoms', []) for p in parts(q)]


def walks(W, nodes, runs, low, solid, hard, posts, shops, outline, out, S, spread):
    """low: other road surfaces near the ground (ramps); solid: shapes nobody walks through; hard: paved road surfaces."""
    kind = lambda w: w['t'].get('highway', '')
    street = [(w, P) for w in W.values() if w['c'] <= 3 and kind(w) != 'motorway' and 'link' not in kind(w) for k, P, _ in runs(w) if k == 0]
    road = [LineString(P).buffer(w['w'] / 2 + KERB[min(3, w['c'])] - .06, quad_segs=3) for w in W.values() if w['c'] <= 4 for k, P, _ in runs(w) if k == 0] + low
    big = [LineString(w['P']) for w in W.values() if w['c'] <= 1]
    RT, ST, HT, BT = STRtree(road), STRtree(solid), STRtree(hard), STRtree(big)
    shapely.prepare(outline)

    def near(tree, L, g, grow=0):
        q = tree.query(g, 'intersects')
        return unary_union([L[k] for k in q]).buffer(grow, quad_segs=3) if len(q) else None

    def paving(g):                              # corners are rounded, so vehicles can turn there
        r = near(RT, road, g)
        return r and r.buffer(2.5, quad_segs=3).buffer(-2.5, quad_segs=3)

    def sides(q):
        w, P = street[q]
        L, res = LineString(P), []
        if L.length < 3: return res
        for sg in (1, -1):
            if w['one'] and w['c'] <= 1 and sg > 0:     # the left of a divided road is the median, not a sidewalk
                a, b = L.interpolate(.45, True), L.interpolate(.55, True)
                m = math.dist(a.coords[0], b.coords[0]) or 1
                nx, ny = -(b.y - a.y) / m, (b.x - a.x) / m
                ray = LineString([(a.x + nx * (w['w'] / 2 + .5), a.y + ny * (w['w'] / 2 + .5)), (a.x + nx * (w['w'] / 2 + 22), a.y + ny * (w['w'] / 2 + 22))])
                if len(BT.query(ray, 'intersects')): continue
            line = L.offset_curve(sg * (w['w'] / 2 + KERB[w['c']]), join_style='mitre', mitre_limit=2)
            if line.is_empty or not line.intersects(outline): continue
            area = line.buffer(4)
            pave, wall = paving(area), near(ST, solid, area, BODY)
            line = line.intersection(outline)
            for g in (pave, wall):
                if g is not None: line = line.difference(g)
            lift = near(HT, hard, area)
            for l in parts(shapely.line_merge(line) if line.geom_type == 'MultiLineString' else line):
                if l.length < 1.2: continue
                n = max(2, int(l.length / 1.5) + 1)
                s = np.linspace(0, l.length, n)
                C = shapely.get_coordinates(shapely.line_interpolate_point(l, s))
                A, B = (shapely.get_coordinates(shapely.line_interpolate_point(l, np.clip(s + d, 0, l.length))) for d in (-.4, .4))
                T = (B - A) / np.maximum(1e-6, np.hypot(*(B - A).T))[:, None]
                N = np.stack([-T[:, 1], T[:, 0]], 1) * sg
                cap = ROOM[w['c']]
                free = np.full(n, cap)
                rays = shapely.linestrings(np.stack([C, C + N * cap], 1))
                for g in (pave, wall):
                    if g is None: continue
                    d = shapely.distance(shapely.points(C), shapely.intersection(rays, g))
                    free = np.minimum(free, np.where(np.isnan(d), cap, d))
                free = np.minimum(free, np.minimum(np.r_[free[1:], free[-1]], np.r_[free[0], free[:-1]]))
                up = np.ones(n, int) if lift is None else (~shapely.contains_xy(lift, *(C + N * .1).T)).astype(int)
                V = [(round(x * 10), round(y * 10), int(f * 10), int(u)) for (x, y), f, u in zip(C, free, up)]
                keep, last = [0], 0             # leave out points that say nothing new
                for i in range(1, n - 1):
                    a, b, c = C[last], C[i], C[i + 1]
                    if abs(np.cross(b - a, c - b)) / (math.dist(b, a) + .01) > .06 or V[i][2:] != V[last][2:] and (abs(V[i][2] - V[last][2]) > 1 or V[i][3] != V[last][3]) or s[i] - s[last] > 14:
                        if V[i][2:] != V[i - 1][2:] and last != i - 1: keep.append(i - 1)      # a sudden step in width stays sudden
                        keep.append(i); last = i
                res.append((sg, [V[i] for i in keep + [n - 1]]))
        return res
    step = 40
    found = [p for L in spread(lambda q: [r for k in range(q * step, min(len(street), (q + 1) * step)) for r in sides(k)], math.ceil(len(street) / step)) for p in L]
    line_of = lambda V: LineString([(v[0] / 10, v[1] / 10) for v in V])
    found = [(sg, V, line_of(V)) for sg, V in found if len({v[:2] for v in V}) > 1]
    if not found: return dict(blocks=[], km=0, crossings=0), []
    FT = STRtree([f[2] for f in found])

    # ---- crossings, one on each arm of a junction ----
    use = [w for w in W.values() if w['c'] <= 4]
    at, link = collections.defaultdict(list), collections.defaultdict(set)
    for w in use:
        K = [KEY(p) for p in w['P']]
        for i, k in enumerate(K): at[k].append((w, i))
        for a, b in zip(K, K[1:]): link[a].add(b); link[b].add(a)
    lamps = np.array([(n[1], n[2]) for n in nodes if n[3].get('highway') == 'traffic_signals']) if any(n[3].get('highway') == 'traffic_signals' for n in nodes) else np.empty((0, 2))
    LT = cKDTree(lamps) if len(lamps) else None
    ground = lambda w, i: abs(w['Y'][i]) < .3 and not w['S']
    cross, cuts = [], collections.defaultdict(list)

    def arm(w, i, e, d):
        """The point d metres along the road from its point i, and the direction there, if no other junction comes first."""
        P = w['P']
        while 0 <= i + e < len(P):
            a, b = P[i], P[i + e]
            l = math.dist(a, b)
            if d <= l and l > .01: return a[0] + (b[0] - a[0]) / l * d, a[1] + (b[1] - a[1]) / l * d, (b[0] - a[0]) / l, (b[1] - a[1]) / l
            i, d = i + e, d - l
            if len(link[KEY(P[i])]) > 2 or not ground(w, i): return None
        return None
    for k, A in at.items():
        if len(link[k]) < 3 or not outline.contains(Point(k[0] / 100, k[1] / 100)): continue
        wide, lit = max(w['w'] for w, _ in A) / 2, LT is not None and LT.query((k[0] / 100, k[1] / 100))[0] < 30
        for w, i in A:
            if w['c'] > 3 or kind(w) == 'motorway' or not ground(w, i): continue
            for e in (1, -1):
                small = w['c'] == 3
                c = arm(w, i, e, max([o['w'] / 2 for o, _ in A if o is not w] or [w['w'] / 2]) + 1.1 if small else min(14, wide + 1.5) + .65)
                if not c: continue
                x, y, dx, dy = c
                h = w['w'] / 2 + KERB[w['c']]
                painted = not small and w['w'] >= 6 and (lit or rnd(k[0] * .37 + k[1] + e) < .55)
                if w['c'] <= 1 and not painted: continue
                ends = [(x - dy * h * o, y + dx * h * o) for o in (1, -1)]
                over = LineString(ends).buffer(1.5 if painted else .4, cap_style='flat')
                others = sum(1 for q in RT.query(over, 'intersects') if road[q].intersection(over).area > .4 and not road[q].contains(Point(x, y)))
                if others or len(ST.query(over, 'intersects')): continue
                cross.append(dict(way=w['id'], c=(x, y), a=math.atan2(dy, dx), w=w['w'], ends=ends, painted=painted, to=[None, None]))
    for c in cross:                             # which sidewalk does each end meet?
        for q in (0, 1):
            p = Point(c['ends'][q])
            n = FT.query_nearest(p, max_distance=.8, all_matches=False)
            if len(n):
                f, l = int(n[0]), found[int(n[0])][2]
                s = l.project(p)
                g = l.interpolate(s)
                c['to'][q] = (round(g.x * 10), round(g.y * 10)); cuts[f].append((s, c['to'][q]))
    # the two halves of a divided road are crossed one after the other, with a stop on the median
    links, loose = [], [(c, q) for c in cross for q in (0, 1) if not c['to'][q]]
    if loose:
        X = np.array([c['ends'][q] for c, q in loose])
        near_by = cKDTree(X)
        for d, i, j in sorted((math.dist(X[i], X[j]), i, j) for i, j in near_by.query_pairs(24)):
            (c, q), (o, r) = loose[i], loose[j]
            if c is o or c['to'][q] or o['to'][r] or abs(math.sin(c['a'] - o['a'])) > .4 or not (c['to'][1 - q] or o['to'][1 - r]): continue
            seg = LineString([X[i], X[j]]) if d > .05 else Point(X[i])
            if any(road[k].intersection(seg).length > .5 for k in RT.query(seg, 'intersects')) or len(ST.query(seg.buffer(BODY), 'intersects')): continue
            for v, (u, z) in zip((i, j), (loose[i], loose[j])): u['to'][z] = (round(X[v][0] * 10), round(X[v][1] * 10))
            links.append((c['to'][q], o['to'][r]))
    good = [c for c in cross if c['to'][0] and c['to'][1] and c['to'][0] != c['to'][1]]

    # ---- cut the sidewalks where a crossing starts ----
    S_ = []
    for f, (sg, V, l) in enumerate(found):
        if f not in cuts: S_.append((sg, V)); continue
        D = [l.project(Point(v[0] / 10, v[1] / 10)) if 0 < i < len(V) - 1 else (0 if i == 0 else l.length) for i, v in enumerate(V)]
        cur = [V[0]]; marks = sorted(set(cuts[f])); m = 0
        for i in range(1, len(V)):
            while m < len(marks) and marks[m][0] <= D[i]:
                p = (*marks[m][1], min(V[i - 1][2], V[i][2]), V[i][3])
                if cur[-1][:2] != p[:2]: cur.append(p)
                if len(cur) > 1: S_.append((sg, cur))
                cur = [p]; m += 1
            if cur[-1][:2] != V[i][:2]: cur.append(V[i])
        if len(cur) > 1: S_.append((sg, cur))
    # ---- corners: join ends that lie close together with nothing in between ----
    E = sorted({p for _, V in S_ for p in (V[0][:2], V[-1][:2])})
    X = np.array(E) / 10
    done, pair = collections.Counter(), {(V[0][:2], V[-1][:2]) for _, V in S_}
    for d, i, j in sorted((math.dist(X[i], X[j]), i, j) for i, j in cKDTree(X).query_pairs(5.5)):
        if done[i] > 1 or done[j] > 1 or (E[i], E[j]) in pair or (E[j], E[i]) in pair: continue
        if d > .3:
            seg = LineString([X[i], X[j]])
            pave = paving(seg.buffer(4))
            if pave is not None and pave.intersection(seg).length > .5 or len(ST.query(seg.buffer(BODY), 'intersects')): continue
        done[i] += 1; done[j] += 1; links.append((E[i], E[j]))
    # ---- leave out scraps nobody could get to or from ----
    pieces = [(0, V[0][:2], V[-1][:2], sum(math.dist(a[:2], b[:2]) for a, b in zip(V, V[1:])) / 10, (sg, V)) for sg, V in S_]
    pieces += [(1, *c['to'], c['w'], c) for c in good] + [(2, a, b, math.dist(a, b) / 10, None) for a, b in links]
    num = {}
    for p in pieces:
        for e in p[1:3]: num.setdefault(e, len(num))
    a, b = np.array([[num[p[1]], num[p[2]]] for p in pieces]).T
    lab = connected_components(coo_matrix((np.ones(len(a)), (a, b)), shape=(len(num),) * 2), directed=False)[1]
    total = np.bincount(lab[a], weights=[p[3] for p in pieces])
    pieces = [p for p, g in zip(pieces, lab[a]) if total[g] > 30]
    # ---- one file per block ----
    shop = cKDTree(shops) if len(shops) else None
    B = collections.defaultdict(lambda: dict(s=[], x=[], l=[], o=[]))
    km, zebra = 0, []
    for t, p, q, ln, o in pieces:
        k = (math.floor((p[0] + q[0]) / 20 / S), math.floor((p[1] + q[1]) / 20 / S))
        if t == 0:
            sg, V = o
            m = V[len(V) // 2]
            busy = 1 + min(5, len(shop.query_ball_point((m[0] / 10, m[1] / 10), 40)) * .5) if shop else 1
            rec, last = [round(busy * 100), sg], (0, 0)
            for v in V: rec += [v[0] - last[0], v[1] - last[1], v[2], v[3]]; last = v
            B[k]['s'].append(rec); km += ln / 1000
        elif t == 1:
            B[k]['x'].append([o['way'], *p, *q, int(o['painted'])])
            if o['painted']: zebra.append((*o['c'], o['a'], o['w']))
        else: B[k]['l'].append([*p, *q])
    if posts:
        lines_ = STRtree([line_of(p[4][1]) for p in pieces if p[0] == 0])
        P = shapely.points([(p[0], p[1]) for p in posts])
        for i in sorted(set(lines_.query(P, 'dwithin', distance=2.6)[0].tolist())):
            x, y, r = posts[i]
            B[(math.floor(x / S), math.floor(y / S))]['o'].append([round(x * 10), round(y * 10), round(r * 100)])
    for (I, J), D in B.items(): (out / f'w_{I}_{J}.json').write_text(json.dumps(D, separators=(',', ':')))
    return dict(blocks=[list(k) for k in sorted(B)], km=round(km), crossings=sum(p[0] == 1 for p in pieces)), zebra
