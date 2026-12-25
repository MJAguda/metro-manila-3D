"""Step 3: cut the Metro Manila data into one file per city, along the real city borders. Run once per download.

Writes data/work/cities/<city>.pkl, and creates public/cities/<city>/ with its settings files if they are missing.
It never overwrites a city's own city.json, edits.py or look.js.
"""
import json, pickle, sys, time
from pathlib import Path
import shapely
from shapely import STRtree
from shapely.geometry import LineString, Polygon, box
from shapely.ops import polygonize, unary_union

ROOT = Path(__file__).resolve().parent.parent
CITIES = {'manila': 'Manila', 'quezon-city': 'Quezon City', 'caloocan': 'Caloocan', 'las-pinas': 'Las Piñas', 'makati': 'Makati', 'malabon': 'Malabon',
          'mandaluyong': 'Mandaluyong', 'marikina': 'Marikina', 'muntinlupa': 'Muntinlupa', 'navotas': 'Navotas', 'paranaque': 'Parañaque', 'pasay': 'Pasay',
          'pasig': 'Pasig', 'pateros': 'Pateros', 'san-juan': 'San Juan', 'taguig': 'Taguig', 'valenzuela': 'Valenzuela'}
MARGIN = 400            # metres of neighbouring data each city keeps, so roads and slopes match at the border
SHORE = 220             # metres of sea or lake kept beyond the land

EDITS = '''"""Changes to {name} only. After editing, run:  python3 tools/tiles.py {slug}

Double-click a building in the map to get its number and a line to paste here.
Types: INFORMAL HOUSE ROWHOUSE APARTMENT TOWER OFFICE SHOP MALL SHED SCHOOL CHURCH CIVIC CANOPY
"""

# change or remove mapped buildings:   123456: dict(type='SHOP', floors=3, height=10.5, name='Corner store'),
#                                      123456: dict(remove=True),
BUILDINGS = {{
}}

# add new ones:   dict(at=(121.0365, 14.5794), size=(20, 12), turn=15, type='APARTMENT', floors=5, name='New building'),
ADD_BUILDINGS = [
]

# change or remove roads (OpenStreetMap way number):   123456: dict(width=9, lanes=2),   123456: dict(remove=True),
ROADS = {{
}}
'''
LOOK = '''// How {name} looks. Only this city uses this file: edit it, then reload the page (no rebuild needed).
export default {{
  // wall colours by building type, for example  walls: {{ HOUSE: ['#fbf6ea', '#f1dfbe'], SHOP: ['#ffffff'] }},
  walls: {{}},
  // metal roof colours, for example  roofs: ['#b86a4e', '#6d9478'],
  roofs: null,
  // opening view, for example  start: {{ from: [121.040, 14.570, 400], look: [121.045, 14.580] }},  (longitude, latitude, metres up)
  start: null,
  // add your own 3D objects. place(lon, lat) gives the point on the ground, in metres
  extras({{ THREE, scene, place }}) {{}},
}};
'''


def poly(rings):
    return shapely.make_valid(unary_union([Polygon(o, h) for o, h in rings]))


def sea(ways):
    """The coastline is drawn with land on its left."""
    co = [P for P in ways if len(P) > 1]
    frame = box(-15000, -26000, 0, 27000)      # the coast enters and leaves through the west side
    ln = unary_union([LineString(p) for p in co]).intersection(frame)
    faces = list(polygonize(unary_union([ln, frame.boundary])))
    tree, vote = STRtree(faces), [0.0] * len(faces)
    for P in co:
        for a, b in zip(P, P[1:]):
            L = ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2) ** .5
            if L < 1: continue
            m, n = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), (-(b[1] - a[1]) / L * .4, (b[0] - a[0]) / L * .4)
            for s in (1, -1):
                for i in tree.query(shapely.Point(m[0] + n[0] * s, m[1] + n[1] * s), 'within'): vote[i] += s * L
    return unary_union([f for f, v in zip(faces, vote) if v < 0])


def main():
    t0 = time.time()
    with open(ROOT / 'data/work/ncr.pkl', 'rb') as f:
        d = pickle.load(f)
    border = {t['name']: (id_, poly(r)) for id_, r, t in d['admin'] if t.get('admin_level') == '6' and t.get('name') in CITIES.values()}
    bay = sea([P for _, P, t, _ in d['ways'] if t.get('natural') == 'coastline'])
    if not 50e6 < bay.area < 700e6: sys.exit('The coastline does not close; check sea()')
    bay = unary_union([bay, box(-60000, -26000, -15000, 27000)])            # open sea further west
    lakes = [poly(r) for _, r, t in d['areas'] if t.get('natural') == 'water']
    lake = unary_union([g for g in lakes if g.area > 5e6])
    print(f'sea {bay.area / 1e6:.0f} km2, lake {lake.area / 1e6:.0f} km2')
    wg = [LineString(w[1]) if len(w[1]) > 1 else shapely.Point(w[1][0]) for w in d['ways']]
    ag = [poly(a[1]) for a in d['areas']]
    ng = shapely.points([(n[1], n[2]) for n in d['nodes']])
    WT, AT, NT = STRtree(wg), STRtree(ag), STRtree(ng)
    out = ROOT / 'data/work/cities'
    out.mkdir(parents=True, exist_ok=True)
    for slug, name in CITIES.items():
        id_, g = border[name]
        land = g.difference(unary_union([bay, lake]))
        outline = g.intersection(land.buffer(SHORE)) if land.area < g.area - 1 else g
        outline = unary_union([p for p in getattr(outline, 'geoms', [outline]) if p.geom_type == 'Polygon' and p.area > 2000])
        wide = outline.buffer(MARGIN, quad_segs=2).simplify(20)
        pick = lambda tree, src: [src[i] for i in sorted(tree.query(wide, 'intersects'))]
        c = dict(slug=slug, name=name, outline=outline, bay=bay.intersection(wide), ways=pick(WT, d['ways']), areas=pick(AT, d['areas']), nodes=pick(NT, d['nodes']))
        with open(out / f'{slug}.pkl', 'wb') as f:
            pickle.dump(c, f, protocol=5)
        home = ROOT / 'public/cities' / slug
        home.mkdir(parents=True, exist_ok=True)
        for fn, text in (('city.json', json.dumps(dict(name=name, border=id_, trees=1.0), ensure_ascii=False, indent=2) + '\n'),
                         ('edits.py', EDITS.format(name=name, slug=slug)), ('look.js', LOOK.format(name=name))):
            if not (home / fn).exists(): (home / fn).write_text(text, encoding='utf-8')
        print(f'{slug}: land {land.area / 1e6:.1f} km2, shown {outline.area / 1e6:.1f} km2, {len(c["ways"])} ways', flush=True)
    (ROOT / 'public/cities/index.json').write_text(json.dumps([[s, n] for s, n in sorted(CITIES.items(), key=lambda q: q[1])], ensure_ascii=False) + '\n', encoding='utf-8')
    print(f'{time.time() - t0:.0f}s')


if __name__ == '__main__':
    sys.exit(main())
