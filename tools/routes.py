"""Public transport routes and road rules for traffic: python3 tools/routes.py   (after the cities, under a minute)

Routes cross city borders, so like the railways they are not part of any one city. Everything goes to public/cities/routes.json:
  ways    OpenStreetMap ids of the roads that are used below, which list them by their place in this list
  lines   [kind, number, name, road * 2 + direction, ...] for every bus and jeepney route mapped in OpenStreetMap, in driving order
  bans    roads closed to motorcycles under 400 cc, to tricycles, to private vehicles, to trucks all day; and roads for residents only
  stops   mapped bus stops: piece of road -> metres from its start
  whole   lane metres served by buses and by jeepneys, to share vehicles out over the routes
Which roads tricycles must stay off comes from MMDA Regulation 24-022, listed in NO_TRICYCLES below."""
import collections, json, math, pickle, re, sys, time
from pathlib import Path
import osmium
from shapely import LineString, Point, STRtree

ROOT = Path(__file__).resolve().parent.parent
PBF = str(ROOT / 'data/raw/philippines-latest.osm.pbf')
# national, circumferential and radial roads named in the regulation (as listed by Rappler, 28 February 2024)
NO_TRICYCLES = re.compile(r"recto avenue|pres.* quirino avenue|araneta avenue|epifanio de los santos|^edsa|katipunan avenue|garcia avenue|^c-?5|rodriguez,? jr\.? avenue|roxas boulevard|taft avenue|osme[nñ]a highway|shaw boulevard|ortigas avenue|magsaysay boulevard|aurora boulevard|quezon avenue|commonwealth avenue|bonifacio avenue|rizal avenue|marcos highway|mac ?arthur highway|elliptical road|mindanao avenue|boni avenue|espa[nñ]a boulevard|southeast metro manila", re.I)
YES = ('yes', 'designated', 'permissive', 'official')


def kind(t):
    """bus or jeepney? OpenStreetMap tags both as bus; route numbers with three or four digits belong to jeepneys"""
    n, r, w, name = t.get('network') or '', t.get('ref') or '', t.get('route'), t.get('name') or ''
    if re.search(r'\bUV\b|e-?trike|shuttle', n + ' ' + name, re.I): return None
    if re.search(r'jeepney|PUJ', n + ' ' + name, re.I) or w == 'share_taxi' or re.fullmatch(r'T?\d{3,4}[A-Z]?', r): return 'jeepney'
    if re.search(r'Pasig Transport|Region IV-A', n) and not re.fullmatch(r'\d{1,2}', r): return 'jeepney'
    return 'bus'


def main():
    t0 = time.time()
    data = pickle.load(open(ROOT / 'data/work/ncr.pkl', 'rb'))
    ends = {w[0]: (w[3], w[2]) for w in data['ways'] if w[2].get('highway') and w[3]}
    edges, shape = {}, {}                                                      # everything traffic can drive on, from all cities
    for f in (ROOT / 'public/cities').glob('*/tiles/n_*.json'):
        for q in json.loads(f.read_text(encoding='utf-8'))['e']:
            if q[0] in edges: continue
            P = [(q[i] / 10, q[i + 1] / 10) for i in range(12, len(q) - 2, 3)]
            shape[q[0]] = P
            edges[q[0]] = (q[3], q[4], sum(math.dist(a, b) for a, b in zip(P, P[1:])), P[0])
    net = collections.defaultdict(set); way = lambda k: int(k.split('.')[0])
    for k in edges: net[way(k)].add(int(k[-1]))
    print(len(edges), 'pieces of road on', len(net), 'ways', f'{time.time() - t0:.0f}s')

    # ---- routes ----
    lines, gaps = [], 0
    pts = {w[0]: w[1] for w in data['ways'] if w[0] in net}; wrong = 0      # direction 0 must run the way the road was drawn
    for k, v in list(edges.items())[::50]:
        p, q = pts[way(k)][0], pts[way(k)][-1]
        if k.endswith('.0.0') and v[2] > 20 and math.dist(v[3], p) > math.dist(v[3], q) + 5 and p != q: wrong += 1
    print('drawn the other way:', wrong)
    for o in osmium.FileProcessor(PBF, osmium.osm.RELATION).with_filter(osmium.filter.TagFilter(('route', 'bus'), ('route', 'share_taxi'), ('route', 'minibus'))):
        t = {x.k: x.v for x in o.tags}; k = kind(t)
        W = [m.ref for m in o.members if m.type == 'w' and not re.search('platform|stop', m.role)]
        if not k or t.get('state') in ('proposed', 'suspended') or sum(w in net for w in W) < 5: continue
        K, last = [], None                                          # last: the node where the previous road was left
        for i, w in enumerate(W):
            if w not in ends: last = None; continue
            (a, b), d = ends[w][0], None
            if net.get(w) == {0} or a == b: d = 0
            elif last in (a, b): d = 0 if last == a else 1
            else:
                nx = ends.get(W[i + 1]) if i + 1 < len(W) else None
                if nx: d = 0 if b in nx[0] else 1 if a in nx[0] else None
            last = None if d is None or a == b else (b if d == 0 else a)
            if w in net and d is not None and d in net[w]:
                if not K or K[-1] != (w, d): K.append((w, d))
            elif w in net: gaps += 1
        if len(K) > 4: lines.append([k, t.get('ref') or '', t.get('name') or '', K])
    print(len(lines), 'routes', collections.Counter(l[0] for l in lines), 'roads left out', gaps)

    # ---- who may not drive where ----
    small, trike, private, own, truck, names = set(), set(), set(), set(), set(), collections.Counter()
    size = collections.Counter()
    for k, (c, L, T, _) in edges.items(): size[way(k)] += T
    cls = {way(k): v[0] for k, v in edges.items()}
    for o in osmium.FileProcessor(PBF, osmium.osm.WAY).with_filter(osmium.filter.IdFilter(list(net))):
        if o.id not in net: continue
        t = {x.k: x.v for x in o.tags}; w = o.id; hw = t.get('highway', '')
        if hw.startswith('motorway') or t.get('motorcycle') == 'no' or re.search(r'no @.*(400|engine)', t.get('motorcycle:conditional', '')): small.add(w)
        if hw.startswith(('motorway', 'trunk')) or cls[w] <= 2 and (NO_TRICYCLES.search(t.get('name', '')) or t.get('name') == 'Quirino Avenue' and pts[w][0][1] > -1700): trike.add(w); names[t.get('name')] += size[w]
        # EDSA between North Avenue and Magallanes is closed to trucks all day
        if cls[w] < 4 and re.search(r'epifanio de los santos|^edsa', t.get('name', ''), re.I) and -3350 < pts[w][0][1] < 9150: truck.add(w)
        use = t.get('motorcar') or t.get('motor_vehicle') or t.get('vehicle') or t.get('access')
        if use == 'no' and cls[w] != 4: own.add(w)
        elif use in ('private', 'destination', 'customers', 'permit'): private.add(w)
    km = lambda s: round(sum(size[w] for w in s) / 1000)
    print('closed to motorcycles under 400 cc:', km(small), 'km; to tricycles:', km(trike), 'km; to private vehicles:', km(own), 'km; residents only:', km(private), 'km; to trucks:', km(truck), 'km')

    # ---- bus stops: on the road beside them that runs with the stop on its right ----
    E = [k for k, v in edges.items() if v[0] <= 2 or v[0] == 4]; geo = [LineString(P) if len(P := shape[k]) > 1 else Point(P[0]) for k in E]; tree = STRtree(geo); stops = collections.defaultdict(list)
    for n in data['nodes']:
        if n[3].get('highway') != 'bus_stop': continue
        q, best = Point(n[1], n[2]), None
        for i in tree.query(q.buffer(16)):
            g, d = geo[i], geo[i].distance(q)
            if d > 16 or g.geom_type == 'Point' or g.length < 12: continue
            s = g.project(q); a, b = g.interpolate(max(0, s - 1)), g.interpolate(min(g.length, s + 1))
            if (b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x) > 0: d += 12    # on the left: the other direction fits better
            if best is None or d < best[0]: best = (d, E[i], s)
        if best: stops[best[1]].append(round(best[2]))
    print(sum(map(len, stops.values())), 'bus stops on', len(stops), 'pieces of road')
    print('no tricycles on:', [f'{n} {l / 1000:.0f}' for n, l in names.most_common(45)])

    # ---- numbers in place of long ids, and how much road the routes cover ----
    ids = sorted({w for l in lines for w, _ in l[3]} | small | trike | own | private | truck); at = {w: i for i, w in enumerate(ids)}
    seen = {'bus': collections.Counter(), 'jeepney': collections.Counter()}
    for l in lines: seen[l[0]].update(set(l[3]))
    whole = {}
    for k in seen:
        whole[k] = round(sum(T * L * math.sqrt(seen[k][(way(e), int(e[-1]))]) * (12 if c == 4 else 1) for e, (c, L, T, _) in edges.items()))
        print(k, 'routes cover', round(sum(T for e, (c, L, T, _) in edges.items() if seen[k][(way(e), int(e[-1]))]) / 1000), 'km of road;', [(edges_, sum(1 for e, v in edges.items() if v[0] == edges_ and seen[k][(way(e), int(e[-1]))])) for edges_ in range(6)])
    out = dict(ways=ids, lines=[[k, r, n] + [at[w] * 2 + d for w, d in K] for k, r, n, K in lines], whole=whole,
               bans=dict(motorcycle=sorted(at[w] for w in small), tricycle=sorted(at[w] for w in trike), car=sorted(at[w] for w in own), private=sorted(at[w] for w in private), truck=sorted(at[w] for w in truck)),
               stops={k: sorted(set(v)) for k, v in stops.items()})
    f = ROOT / 'public/cities/routes.json'; f.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'{f.stat().st_size // 1000} kB, {time.time() - t0:.0f}s')


if __name__ == '__main__':
    sys.exit(main())
