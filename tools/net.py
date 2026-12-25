"""The road network that traffic drives on: used by tools/tiles.py.

Every road is cut where it meets another one, so vehicles can go from road to road. Traffic lights stand where
OpenStreetMap has them; lights within 30 m of each other work as one intersection. Writes tiles/n_<I>_<J>.json,
one per 1 km block:
  n: [x cm, y cm, radius dm]                    places where roads meet (their position is also their identity)
  e: [id, from, to, class, lanes, offset dm, width dm, light, phase, stop dm, inside from dm, inside to dm, x, y, z ...]
An edge is one direction of travel. light is an index into s, or -1.  s: [x cm, y cm, phases]
"""
import collections, json, math
import numpy as np
import shapely
from shapely import STRtree
from shapely.geometry import Point

KEY = lambda p: (round(p[0] * 100), round(p[1] * 100))
LONG = 280                                      # metres: longer pieces are cut, so blocks can load on their own


def network(W, nodes, outline, out, S):
    use = [w for w in W.values() if w['c'] <= 4]
    lamps = {KEY((n[1], n[2])) for n in nodes if n[3].get('highway') == 'traffic_signals'}
    meet = collections.Counter(k for w in use for k in {KEY(p) for p in w['P']})
    E, wide, nb, height = [], collections.defaultdict(float), collections.defaultdict(set), {}
    for w in use:
        Q = [(x, y, z + k) for (x, y), z, k in zip(w['P'], w['z'], w['Y'])]
        K, cut, run = [KEY(p) for p in w['P']], [0], 0
        for i in range(1, len(Q)):
            run += math.dist(Q[i - 1][:2], Q[i][:2])
            if i == len(Q) - 1 or meet[K[i]] > 1 or K[i] in lamps or run > LONG: cut.append(i); run = 0
        for q, (i, j) in enumerate(zip(cut, cut[1:])):
            if K[i] == K[j] or (j - i == 1 and Q[i][:2] == Q[j][:2]): continue
            for a in (i, j):
                wide[K[a]] = max(wide[K[a]], w['w']); height[K[a]] = Q[a][2]
            nb[K[i]].add((K[j], w['id'], q)); nb[K[j]].add((K[i], w['id'], q))
            for r in (0,) if w['one'] else (0, 1):
                P = Q[i:j + 1][::-1] if r else Q[i:j + 1]
                E.append(dict(id=f"{w['id']}.{q}.{r}", a=K[j] if r else K[i], b=K[i] if r else K[j], c=w['c'], L=w['L'] if w['one'] else max(1, w['L'] // 2),
                              o=0 if w['one'] else round(w['w'] * 2.5), w=round(w['w'] * 10), P=P, way=(w['id'], q)))
    # one-way roads that lead nowhere (into car parks, say) would only collect stuck cars
    reach = outline.buffer(300)
    shapely.prepare(reach)
    open_ = {k: not shapely.contains_xy(reach, k[0] / 100, k[1] / 100) for k in wide}
    while True:
        go = collections.Counter(e['a'] for e in E)
        keep = [e for e in E if go[e['b']] or open_[e['b']]]
        if len(keep) == len(E): break
        E = keep
    # ---- lights: group them by intersection, then find the directions that go together ----
    group = {}
    sig = sorted(k for k in lamps if k in wide)
    if sig:
        root = list(range(len(sig)))
        def find(i):
            while root[i] != i: i = root[i]
            return i
        tree = STRtree([Point(k) for k in sig])
        level = lambda a, b: abs(height[a] - height[b]) < 2.5
        for i, k in enumerate(sig):
            for j in tree.query(Point(k).buffer(3000), 'intersects'):
                if level(k, sig[j]): root[max(find(i), find(j))] = min(find(i), find(j))
        group = {k: sig[find(i)] for i, k in enumerate(sig)}
        for k in wide:                          # crossings right beside a light belong to it
            if k in group or len(nb[k]) < 3: continue
            near = [(math.dist(k, sig[j]), sig[j]) for j in tree.query(Point(k).buffer(2600), 'intersects') if level(k, sig[j])]
            if near: group[k] = group[min(near)[1]]
    length = lambda P: sum(math.dist(a[:2], b[:2]) for a, b in zip(P, P[1:]))
    enter = collections.defaultdict(list)
    for e in E:
        e['T'] = length(e['P'])
        g = group.get(e['b'])
        if g and not (group.get(e['a']) == g and e['T'] < 60):
            q = next((p for p in reversed(e['P'][:-1]) if math.dist(p[:2], e['P'][-1][:2]) > 12), e['P'][0])
            e['dir'] = math.atan2(e['P'][-1][1] - q[1], e['P'][-1][0] - q[0])
            enter[g].append(e)
    phases = {}
    for g, L in enter.items():
        main = min(L, key=lambda e: (e['c'], -e['L'], e['id']))['dir']
        for e in L:
            d = abs((e['dir'] - main + math.pi / 2) % math.pi - math.pi / 2)
            e['g'], e['f'] = g, int(d > math.pi / 4)
        phases[g] = 1 + max(e['f'] for e in L)
    radius = lambda k: 0 if len(nb[k]) < 3 else min(14, wide[k] / 2 + 1.5)
    # ---- one file per block ----
    for f in out.glob('n_*.json'): f.unlink()
    blocks, count = collections.defaultdict(lambda: dict(n=[], e=[], s=[], _n={}, _s={})), 0
    for e in E:
        P = np.array(e['P'])
        inside = shapely.contains_xy(outline, P[:, 0], P[:, 1])
        if not inside.any(): continue
        D = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(P[:, :2], axis=0).T))])
        hit = np.flatnonzero(inside)
        m = P[len(P) // 2]
        B = blocks[(math.floor(m[0] / S), math.floor(m[1] / S))]
        def put(name, k, rec):
            if k not in B['_' + name]: B['_' + name][k] = len(B[name]); B[name].append(rec)
            return B['_' + name][k]
        a, b = (put('n', k, [*k, round(radius(k) * 10)]) for k in (e['a'], e['b']))
        g = e.get('g')
        s = put('s', g, [*g, phases[g]]) if g else -1
        keep = [0] + [i for i in range(1, len(P) - 1) if abs(np.cross(P[i, :2] - P[i - 1, :2], P[i + 1, :2] - P[i, :2])) > .8 or abs(P[i + 1, 2] - 2 * P[i, 2] + P[i - 1, 2]) > .06 or i % 5 == 0] + [len(P) - 1]
        B['e'].append([e['id'], a, b, e['c'], e['L'], e['o'], e['w'], s, e.get('f', 0), round((radius(e['b']) + 2.5) * 10) if radius(e['b']) else 10,
                       round(D[hit[0]] * 10), round(D[hit[-1]] * 10)] + [round(v * 10) for p in P[keep] for v in p.tolist()])
        count += 1
    size = 0
    for (I, J), B in blocks.items():
        text = json.dumps({k: B[k] for k in 'nes'}, separators=(',', ':'))
        (out / f'n_{I}_{J}.json').write_text(text); size += len(text)
    here = sum(bool(shapely.contains_xy(outline, k[0] / 100, k[1] / 100)) for k in phases)
    return dict(pieces=count, lights=here, mb=round(size / 1e6, 1), blocks=[list(k) for k in sorted(blocks)])
