"""Builds the railways of the whole metro: python3 tools/rail.py   (after the cities, about a minute)

Lines cross city borders, so they are not part of any one city. Everything goes to public/metro/rail.json:
through tracks joined end to end with a smooth height, sidings, columns that stand clear of the lanes, and stations.
Which stations a line has, its trains and its colours are listed in LINES below."""
import collections, heapq, json, math, pickle, sys, time
from pathlib import Path
import numpy as np, shapely, shapely.ops
from shapely.geometry import LineString, Point, Polygon
from shapely.strtree import STRtree
sys.path.insert(0, str(Path(__file__).parent))
from tiles import ROOT, T, Ground, columns, dense

# ends: rough places where the two tracks stop. tail: metres of track beyond the last station that trains turn back on
LINES = {
    'LRT-1': dict(tag='LRT Line 1', ends=(((-1035, 9414), (-1032, 9416)), ((-5681, -9864), (-5684, -9862))), runs=True, stops='Fernando Poe Jr.|Balintawak|Yamaha Monumento|5th Avenue|R. Papa|Abad Santos|Blumentritt|Tayuman|Bambang|Doroteo Jose|Carriedo|Central Terminal|United Nations|Pedro Gil|Quirino|Vito Cruz|Gil Puyat|Libertad|EDSA|Baclaran|Redemptorist–Aseana|MIA Road|PITX|Ninoy Aquino Avenue|Dr. Santos'),
    'LRT-2': dict(tag='LRT Line 2', ends=(((-6520, 3790), (-6519, 3793)), ((9056, 6120), (9053, 6127))), runs=True, stops='Recto|Legarda|Pureza|V. Mapa|J. Ruiz|Gilmore|Betty Go-Belmonte|Araneta Center - Cubao|Anonas|Katipunan|Santolan|Marikina-Pasig|Antipolo'),
    'MRT-3': dict(tag='MRT Line 3', ends=(((-1035, 9414), (-1032, 9416)), ((-4210, -3598), (-4210, -3590))), runs=True, stops='North Avenue|Quezon Avenue|GMA Kamuning|Araneta Center - Cubao|Santolan-Annapolis|Ortigas|Shaw Boulevard|Boni|Guadalupe|Buendia|Ayala|Magallanes|Taft Avenue'),
    'MRT-7': dict(tag='MRT Line 7', ends=(((-1313, 8384), (-1318, 8385)), ((4462, 21924), (4461, 21921))), runs=False, stops='Quezon Memorial Circle|University Avenue|Tandang Sora|Don Antonio|Batasan|Manggahan|Doña Carmen|Regalado Avenue|Mindanao Avenue|Quirino|Sacred Heart'),
}
TAIL = 170      # metres of track beyond the last platform
LONG = {'LRT-1': 112, 'LRT-2': 110, 'MRT-3': 130, 'MRT-7': 90}      # platform length, metres
key = lambda p: (round(p[0], 1), round(p[1], 1))


def through(ways, tag, a, b, used):
    """The shortest way along the tracks from a to b without sharp turns; pieces that carry the line's name count as shorter."""
    near = collections.defaultdict(dict)
    for _, P, t, _ in ways:
        f = 1 if t.get('name') == tag else 1.6
        for p, q in zip(P, P[1:]):
            p, q = key(p), key(q)
            if p == q: continue
            d = math.dist(p, q) * f * (25 if (p, q) in used else 1)          # the other track, only where a line shares one
            near[p][q] = near[q][p] = d
    A, B = (min(near, key=lambda n: math.dist(n, e)) for e in (a, b))
    best, back, cost, heap = {}, {}, {}, [(0, A, None)]
    while heap:
        d, p, o = heapq.heappop(heap)
        if (p, o) in best: continue
        best[(p, o)] = d
        if p == B:
            P, s = [p], (p, o)
            while s[1] is not None: s = back[s]; P.append(s[0])
            return P[::-1]
        for q, c in near[p].items():
            if q == o or (q, p) in best: continue
            bend = 0
            if o:
                u, v = (p[0] - o[0], p[1] - o[1]), (q[0] - p[0], q[1] - p[1])
                if u[0] * v[0] + u[1] * v[1] < .8 * math.hypot(*u) * math.hypot(*v): continue
                if len(near[p]) > 2: bend = 400 * abs(math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]))   # straight on at a switch
            if d + c + bend < cost.get((q, p), 1e18): cost[(q, p)] = d + c + bend; back[(q, p)] = (p, o); heapq.heappush(heap, (d + c + bend, q, p))
    return None


def main():
    t0 = time.time()
    data = pickle.load(open(ROOT / 'data/work/ncr.pkl', 'rb'))
    ways = [w for w in data['ways'] if w[2].get('railway') in ('light_rail', 'subway', 'rail') and w[2].get('service') is None or w[2].get('railway') in ('light_rail', 'subway')]
    G = Ground((-13000, -14500, 10500, 23500))
    num = lambda v: int(float(v)) if v and v.lstrip('-').replace('.', '').isdigit() else 0

    # ---- roads that are already built: lanes on the ground to keep clear of, raised roads to pass over or under ----
    rl = shapely.union_all([LineString(w[1]).buffer(60, quad_segs=1) for w in ways if len(w[1]) > 1]); shapely.prepare(rl)
    lanes, decks = [], []
    for home in sorted((ROOT / 'public/cities').glob('*/tiles')):
        for i, j in json.loads((home / 'area.json').read_text(encoding='utf-8'))['tiles']:
            if not rl.intersects(shapely.box(i * T, j * T, i * T + T, j * T + T)): continue
            D = json.loads((home / f'{i}_{j}.json').read_text(encoding='utf-8'))
            for r in D.get('r', []):
                P = [(i * T + r[k] / 10, j * T + r[k + 1] / 10) for k in range(5, len(r) - 1, 2)]
                if len(P) > 1: lanes.append(LineString(P).buffer(r[1] / 20 + .4, cap_style='flat'))
            for nm in 'du':
                for r in D.get(nm, []):
                    P = [(i * T + r[k] / 10, j * T + r[k + 1] / 10, r[k + 2] / 10) for k in range(2, len(r) - 2, 3)]
                    w_ = max(r[1]) if isinstance(r[1], list) else r[1]                        # [start, end] where a bridge widens
                    if len(P) > 1: decks.append((P, w_ / 20, LineString([p[:2] for p in P]).buffer(w_ / 20 + .4, cap_style='flat')))
    laneT, deckT = STRtree(lanes), STRtree([d[2] for d in decks])
    over = lambda q, x, y: min(decks[q][0], key=lambda p: (p[0] - x) ** 2 + (p[1] - y) ** 2)[2]
    roadLayer = [(LineString(w[1]), num(w[2].get('layer'))) for w in data['ways'] if w[2].get('highway') and num(w[2].get('layer')) and len(w[1]) > 1]
    layerT = STRtree([r[0] for r in roadLayer])

    def blocked(shape, z):
        if len(laneT.query(shape, 'intersects')): return True
        c = shape.centroid
        return any(over(q, c.x, c.y) < z - .9 for q in deckT.query(shape, 'intersects'))

    # ---- heights: a level for every piece, room above and below crossing roads and lines, then gentle slopes ----
    at_ = collections.defaultdict(list)
    for w in ways:
        l = -1 if w[2].get('tunnel') == 'yes' else num(w[2].get('layer')) if num(w[2].get('layer')) else 1 if w[2].get('bridge') else 0
        for p, q in zip(w[1], w[1][1:]): at_[(key(p), key(q))] = at_[(key(q), key(p))] = l

    def heights(P, L, others):
        """P: points about 6 m apart, L: level of each. others: finished tracks of other lines (shape, level at, height at)."""
        g = np.array([G.at(*p) for p in P])
        n, z = len(P), g + np.where(np.array(L) >= 1, 9.0, np.where(np.array(L) < 0, -7.5, .3))
        s = np.concatenate([[0], np.cumsum([math.dist(a, b) for a, b in zip(P, P[1:])])])
        lo, hi = np.full(n, -1e9), np.full(n, 1e9)
        for i, p in enumerate(P):
            pt = Point(p).buffer(3.2, quad_segs=2)
            for q in deckT.query(pt, 'intersects'):
                h = over(q, *p)
                if h - g[i] < 3: continue
                rd = [roadLayer[k][1] for k in layerT.query(Point(p).buffer(12), 'intersects')]
                if L[i] > max(rd, default=1) or (L[i] >= 1 and h - g[i] < 8.5): lo[i] = max(lo[i], h + 7)
                else: hi[i] = min(hi[i], h - 6.2)
            for shape, lev, zz in others:
                if shape.distance(Point(p)) < 6:
                    l2, h = lev(p), zz(p)
                    if L[i] > l2: lo[i] = max(lo[i], h + 7.6)
                    elif L[i] < l2: hi[i] = min(hi[i], h - 7.6)
        hi = np.maximum(hi, g + np.where(np.array(L) >= 1, 4.5, -8))
        z = np.minimum(np.maximum(z, lo), np.maximum(hi, lo))
        for _ in range(3):                                          # slopes of at most 4.5 %: whatever must be high stays high
            for a, b in ((range(1, n), -1), (range(n - 2, -1, -1), 1)):
                for i in a: z[i] = max(z[i], z[i + b] - .045 * abs(s[i] - s[i + b]))
            k = np.ones(9) / 9
            z = np.convolve(np.pad(z, 4, 'edge'), k, 'valid')
        ground = np.array(L) == 0
        z = np.where(ground & (z - g < .8), np.maximum(z, g + .25), z)
        return z

    def even(P, step=6):
        l = LineString(P); n = max(1, round(l.length / step))
        Q = np.array([l.interpolate(k / n, normalized=True).coords[0] for k in range(n + 1)])
        if len(Q) > 7:                                              # rounds the corners of the mapped line
            for _ in range(2): Q[1:-1] = (Q[:-2] + 2 * Q[1:-1] + Q[2:]) / 4
        L, shape = [], None
        seg, ls = [], []
        for a, b in zip(P, P[1:]): seg.append(LineString([a, b])); ls.append(at_.get((key(a), key(b)), 0))
        t = STRtree(seg)
        return [tuple(p) for p in Q], [ls[t.nearest(Point(p))] for p in Q]

    def thin(P, tol=.05, longest=36):                               # leaves out points on straight pieces
        keep, A = [0], np.array(P)
        while keep[-1] < len(P) - 1:
            i, j = keep[-1], keep[-1] + 1
            while j + 1 < len(P) and math.dist(P[i][:2], P[j + 1][:2]) <= longest:
                a, b, q = A[i], A[j + 1], A[i + 1:j + 1]
                f = np.linspace(0, 1, j - i + 2)[1:-1][:, None]
                if np.abs(a + (b - a) * f - q).max() > tol: break
                j += 1
            keep.append(j)
        return [P[k] for k in keep]

    used, done, out, spots = set(), [], [], []
    places = collections.defaultdict(list)
    for id_, P, t, _ in data['ways']:
        if t.get('name') and (t.get('railway') in ('platform', 'station') or t.get('railway') == 'construction' and P[0] == P[-1]):
            c = LineString(P).envelope.centroid if len(P) > 1 else Point(P[0]); places[t['name']].append((c.x, c.y, 2 if t['railway'] == 'platform' else 1, id_))
    for id_, x, y, t in data['nodes']:
        if t.get('name') and t.get('railway') in ('stop', 'station'): places[t['name'].split(' - LRT-1 ')[-1].replace(' Terminal Station', ' Terminal')].append((x, y, 3 if t['railway'] == 'stop' else 1, 0))
    for id_, rings, t in data['areas']:
        if t.get('name') and t.get('railway') in ('platform', 'station'): c = Polygon(rings[0][0]).centroid; places[t['name']].append((c.x, c.y, 2, -id_))
    gone, stations = set(), []
    for name, D in LINES.items():
        pair = []
        for a, b in zip(*D['ends']):
            P = through(ways, D['tag'], a, b, used)
            if not P: print('  ', name, 'no way through', a, b); continue
            full, names = LineString(P), D['stops'].split('|')          # trains turn back shortly after the last station
            cut = []
            for n in (names[0], names[-1]):
                C = [full.project(Point(c[:2])) for c in places[n] if full.distance(Point(c[:2])) < 90]
                cut.append(sum(C) / len(C) if C else None)
            lo, hi = (0 if cut[0] is None else cut[0] - LONG[name] / 2 - TAIL), (1e9 if cut[1] is None else cut[1] + LONG[name] / 2 + TAIL)
            S = [0]
            for p, q in zip(P, P[1:]): S.append(S[-1] + math.dist(p, q))
            P = [p for p, s in zip(P, S) if lo <= s <= hi]
            twice = sum(math.dist(p, q) for p, q in zip(P, P[1:]) if (p, q) in used)
            if twice > 1: print('  ', name, f'shares {twice:.0f} m of track, near', [(round(p[0]), round(p[1])) for p, q in zip(P, P[1:]) if (p, q) in used][::12][:12])
            used |= {(p, q) for p, q in zip(P, P[1:])} | {(q, p) for p, q in zip(P, P[1:])}
            pair.append(P)
        L0 = LineString(pair[0])
        # trains keep to the right: seen along its own direction, the other track is on the left
        m = L0.interpolate(.5, normalized=True); s = L0.project(m); a, b = L0.interpolate(s - 5), L0.interpolate(s + 5); o = LineString(pair[1]).interpolate(LineString(pair[1]).project(m))
        if (b.x - a.x) * (o.y - m.y) - (b.y - a.y) * (o.x - m.x) < 0: pair.reverse()
        pair[1] = pair[1][::-1]
        E = [even(P) for P in pair]
        Z = [heights(P, L, done) for P, L in E]
        # both tracks of a line lie level with each other where they run side by side
        for i in (0, 1):
            A, B = E[i][0], np.array(E[1 - i][0]); d2 = [np.argmin(((B - p) ** 2).sum(1)) for p in A]
            zz = Z[1 - i]; Z[i] = np.array([max(z, zz[k]) if math.dist(p, B[k]) < 9 and E[i][1][q] >= 1 else (z + zz[k]) / 2 if math.dist(p, B[k]) < 9 else z for q, (p, z, k) in enumerate(zip(A, Z[i], d2))])
        for i in (0, 1): Z[i] = np.convolve(np.pad(Z[i], 3, 'edge'), np.ones(7) / 7, 'valid')
        T_ = []
        for i in (0, 1):
            other, R = LineString(E[1 - i][0]), []
            for (x, y), z, l in zip(E[i][0], Z[i], E[i][1]): R.append((x, y, float(z), min(12.0, other.distance(Point(x, y)))))
            T_.append(R)
        lines = [LineString(E[i][0]) for i in (0, 1)]
        for i in (0, 1):
            S = np.concatenate([[0], np.cumsum([math.dist(a, b) for a, b in zip(E[i][0], E[i][0][1:])])])
            lv, zz, sh = E[i][1], Z[i], lines[i]
            done.append((sh, lambda p, sh=sh, S=S, lv=lv: lv[int(np.argmin(np.abs(S - sh.project(Point(p)))))], lambda p, sh=sh, S=S, zz=zz: float(np.interp(sh.project(Point(p)), S, zz))))
        stops = []
        for n in D['stops'].split('|'):
            C = [c for c in places[n] if lines[0].distance(Point(c[:2])) < 70]
            if not C: print('  ', name, 'station not found:', n); continue
            w = max(c[2] for c in C); best = [c for c in C if c[2] == w]
            gone |= {c[3] for c in places[n] if c[3] and lines[0].distance(Point(c[:2])) < 90}
            p = Point(sum(c[0] for c in best) / len(best), sum(c[1] for c in best) / len(best))
            s = [l.project(p) for l in lines]
            half = LONG[name] / 2
            s = [min(max(q, half + 4), l.length - half - 4) for q, l in zip(s, lines)]
            c = lines[0].interpolate(s[0]); s[1] = lines[1].project(c); other = lines[1].interpolate(s[1])
            a, b = lines[0].interpolate(s[0] - 1), lines[0].interpolate(s[0] + 1); r = math.atan2(b.y - a.y, b.x - a.x)
            gap = c.distance(other); z = float(np.interp(s[0], np.concatenate([[0], np.cumsum([math.dist(a, b) for a, b in zip(E[0][0], E[0][0][1:])])]), Z[0])); g = G.at(c.x, c.y)
            kind = 'under' if z < g - 3 else 'level' if z < g + 4 else 'raised'
            stops.append(dict(name=n, line=name, at=[round(v, 1) for v in s], x=round(c.x, 1), y=round(c.y, 1), z=round(z, 1), kind=kind, island=gap > 7, gap=round(gap, 1), long=LONG[name]))
        # stairs to the street: on both sides, the nearest place that is free of lanes
        for S in stops:                                              # platforms are as wide as the lanes beside them allow
            S['wide'] = []
            for i, (l, s) in enumerate(zip(lines, S['at'])):
                w = 4.0
                if S['kind'] != 'under' and not S['island']:
                    side_ = shapely.ops.substring(l, s - S['long'] / 2, s + S['long'] / 2)
                    for w in (4, 3.5, 3, 2.5, 2.2, 1.9, 1.6, 1.3, 1):
                        Q = side_.buffer(-(1.62 + w), single_sided=True); bad = False
                        for q in laneT.query(Q, 'intersects'):
                            I = lanes[q].intersection(Q)
                            if I.area < .3 or lanes[q].intersects(side_): continue      # a street that crosses goes over or under
                            c = I.representative_point(); h = [over(k, c.x, c.y) for k in deckT.query(c, 'intersects')] or [G.at(c.x, c.y)]
                            if any(S['z'] - 2 < v + 4.6 and v < S['z'] + 4.5 for v in h): bad = True; break
                        if not bad: break
                    else: print('  ', name, S['name'], 'track', i, 'has almost no room for a platform')
                S['wide'].append(round(w, 1))
        print('  ', name, 'narrower platforms:', {S['name']: S['wide'] for S in stops if min(S['wide']) < 4})
        for S in stops:
            S['open'] = []                                          # where a flyover crosses, the roof stops short of it
            for u in np.arange(-S['long'] / 2, S['long'] / 2 + 1, 2):
                a, b = (l.interpolate(s + (u if l is lines[0] else -u)) for l, s in zip(lines, S['at'])); Q = LineString([a, b]).buffer(7)
                if any(S['z'] + 2.5 < over(q, a.x, a.y) < S['z'] + 13 for q in deckT.query(Q, 'intersects')):
                    if S['open'] and u - S['open'][-1][1] < 6: S['open'][-1][1] = float(u)
                    else: S['open'].append([float(u), float(u)])
        for S in stops:
            S['exits'] = []
            for i in (0, 1):
                l = lines[i]; best = None
                hang = 1.6 + (4.2 if not S['island'] else .6)
                for along in (0, 28, -28, 44, -44, 12, -12):
                    s = S['at'][i] + along
                    if not 12 < s < l.length - 12: continue
                    a, b = l.interpolate(s - 4), l.interpolate(s + 4); r = math.atan2(b.y - a.y, b.x - a.x); c = l.interpolate(s)
                    for off in np.arange(hang + 1.8, 34, .8):
                        for d in (1, -1):
                            Q = Polygon([(c.x + math.cos(r) * u * d + math.sin(r) * v, c.y + math.sin(r) * u * d - math.cos(r) * v) for u, v in ((-1.5, off - 1.5), (19, off - 1.5), (19, off + 1.5), (-1.5, off + 1.5))])
                            if len(laneT.query(Q, 'intersects')) or any(over(q, c.x, c.y) - G.at(c.x, c.y) > .5 for q in deckT.query(Q, 'intersects')) or any(o.distance(Q) < 2.6 and o not in () for o in lines): continue
                            cost = off + abs(along) * .12
                            if best is None or cost < best[0]: best = (cost, [i, round(along), round(float(off), 1), d])
                            break
                        else: continue
                        break
                if best: S['exits'].append(best[1])
        stations += stops
        out.append(dict(line=name, runs=D['runs'], tracks=[[round(v * 100) for p in thin(R) for v in p] for R in T_]))
        print(f'  {name}: {lines[0].length / 1000:.1f} km, {len(stops)} stations', collections.Counter(s['kind'] for s in stops), 'island', sum(s['island'] for s in stops), 'no stairs', [s['name'] for s in stops if not s['exits']], f'{time.time() - t0:.0f}s')
        for i in (0, 1):                                            # columns: one row under both tracks where they run side by side
            zone = [(s['at'][i], s['long'] / 2) for s in stops]; run = []
            for k, (R, l) in enumerate(zip(T_[i], E[i][1])):
                raised = R[2] - G.at(R[0], R[1]) > 3; twin = R[3] < 7
                a = T_[i][max(0, k - 1)]; b = T_[i][min(len(T_[i]) - 1, k + 1)]; q = math.hypot(b[0] - a[0], b[1] - a[1]) or 1
                state = None if not raised or twin and i else 'pair' if twin else 'one'
                p = (R[0] - (b[1] - a[1]) / q * R[3] / 2, R[1] + (b[0] - a[0]) / q * R[3] / 2, R[2]) if twin else R[:3]
                if run and run[-1][0] == state: run[-1][1].append((p, R[3]))
                else: run.append((state, [(p, R[3])]))
            for state, Q in run:
                if state is None or len(Q) < 4: continue
                spots.append(([q[0][:2] for q in Q], [q[0][2] for q in Q], (max(q[1] for q in Q) / 2 if state == 'pair' else 0) + 2.4))
    # ---- everything else: depots, crossovers, the old PNR line ----
    side = []
    for w in ways:
        P = [key(p) for p in w[1]]; cur = [P[0]]
        for a, b in list(zip(P, P[1:])) + [(None, None)]:
            if a and (a, b) not in used and a != b: cur.append(b); continue
            if len(cur) > 1 and LineString(cur).length > 8:
                Q, L = even(cur); z = heights(Q, L, [])
                for e in (0, -1):                                   # joins the running line at its height
                    for sh, _, zz in done:
                        if sh.distance(Point(Q[e])) < 1:
                            dz, n = zz(Q[e]) - z[e], len(Q)
                            z = z + dz * np.clip(1 - np.abs(np.arange(n) - (0 if e == 0 else n - 1)) / max(4, n - 1 if n < 40 else 40), 0, 1); break
                old = w[2].get('railway') == 'rail'
                side.append([1 if old else 0] + [round(v * 100) for p in thin([(*q, float(h), 12.0) for q, h in zip(Q, z)]) for v in p])
                if (z - [G.at(*q) for q in Q]).min() > 3 and len(Q) > 3: spots.append((Q, list(z), 2.35))
            cur = [b] if b else []
    piers = []
    for P, Z, half in spots:
        for c in columns(P, Z, half, blocked, True):
            if c[2] - G.at(c[0], c[1]) > 2.6: piers.append([round(c[0] * 10), round(c[1] * 10), round(c[2] * 10), round(c[3] * 100), round(c[4] * 10), round(c[5] * 10), round(c[6] * 10)] + [round(o * 10) for o in c[7]])
    # ---- which city each piece belongs to, measured along the points that are written out ----
    slugs, land = [], []
    for f in sorted((ROOT / 'data/work/cities').glob('*.pkl')):
        d = pickle.load(open(f, 'rb')); slugs.append(d['slug']); land.append(d['outline'])
    tree = STRtree(land)
    def city(x, y):
        k = tree.query(Point(x, y), 'intersects'); return int(k[0]) if len(k) else -1
    for L in out:
        L['own'] = []; lines = []
        for t in L['tracks']:
            P = [(t[i] / 100, t[i + 1] / 100) for i in range(0, len(t), 4)]; l = LineString(P); lines.append(l); O = []
            for s in np.arange(0, l.length, 5):
                p = l.interpolate(s + 2.5); c = city(p.x, p.y); e = round(min(s + 5, l.length), 1)
                if O and (O[-1][0] == c or c < 0 and any(city(q.x, q.y) >= 0 for q in (l.interpolate(min(l.length, s + d)) for d in (40, 80, 120)))): O[-1][2] = e   # small gaps between the outlines
                else: O.append([c, round(float(s), 1), e])
            L['own'].append([o for o in O if o[0] >= 0])
        for S in stations:
            if S['line'] == L['line']: S['at'] = [round(l.project(Point(S['x'], S['y'])), 1) for l in lines]
    for S in stations: S['own'] = city(S['x'], S['y'])
    ids = sorted(gone)
    res = dict(lines=out, stations=stations, sidings=side, piers=piers, replaces=ids, cities=slugs,
               sidingOf=[city(s[1 + len(s) // 8 * 4] / 100, s[2 + len(s) // 8 * 4] / 100) for s in side], pierOf=[city(p[0] / 10, p[1] / 10) for p in piers])
    (ROOT / 'public/metro/rail.json').write_text(json.dumps(res, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'{len(stations)} stations, {len(piers)} columns, {len(side)} sidings, {len(ids)} mapped outlines replaced, {(ROOT / "public/metro/rail.json").stat().st_size // 1000} kB, {time.time() - t0:.0f}s')


if __name__ == '__main__':
    sys.exit(main())
