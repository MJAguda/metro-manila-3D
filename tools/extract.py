"""Step 1: pull everything the map needs for Metro Manila out of the Philippines OpenStreetMap extract.

Writes data/work/ncr.pkl with coordinates in local metres (x east, y north of ORIGIN).
"""
import pickle, sys, time
from pathlib import Path
import osmium

ROOT = Path(__file__).resolve().parent.parent
PBF = ROOT / 'data/raw/philippines-latest.osm.pbf'
OUT = ROOT / 'data/work/ncr.pkl'
ORIGIN = (121.04, 14.57)            # lon, lat
SCALE = (107757.0, 110631.0)        # metres per degree here
BBOX = (120.90, 14.33, 121.15, 14.80)

KEYS = ('building', 'highway', 'waterway', 'railway', 'natural', 'landuse', 'leisure', 'amenity', 'barrier',
        'power', 'shop', 'place', 'man_made', 'golf', 'boundary', 'tourism', 'office')
KEEP = set(KEYS) | {'name', 'height', 'building:levels', 'min_height', 'building:min_level', 'building:material',
                    'roof:shape', 'layer', 'bridge', 'tunnel', 'lanes', 'oneway', 'width', 'surface', 'sidewalk',
                    'admin_level', 'religion', 'crossing', 'junction', 'area', 'intermittent', 'water', 'cuisine'}


def xy(lon, lat):
    return (round((lon - ORIGIN[0]) * SCALE[0], 2), round((lat - ORIGIN[1]) * SCALE[1], 2))


def near(lon, lat):
    return BBOX[0] < lon < BBOX[2] and BBOX[1] < lat < BBOX[3]


def main():
    t0 = time.time()
    data = dict(ways=[], areas=[], nodes=[], admin=[])
    fp = (osmium.FileProcessor(str(PBF))
          .with_areas(osmium.filter.KeyFilter('building', 'natural', 'landuse', 'leisure', 'waterway', 'boundary', 'amenity'))
          .with_filter(osmium.filter.KeyFilter(*KEYS)))
    for o in fp:
        if o.is_node():
            if near(o.lon, o.lat):
                data['nodes'].append((o.id, *xy(o.lon, o.lat), {t.k: t.v for t in o.tags if t.k in KEEP}))
        elif o.is_way():
            try:
                a, b = o.nodes[0], o.nodes[-1]
                if not (near(a.lon, a.lat) or near(b.lon, b.lat)):
                    continue
                pts = [xy(n.lon, n.lat) for n in o.nodes]
            except osmium.InvalidLocationError:
                continue
            tags = {t.k: t.v for t in o.tags if t.k in KEEP}
            refs = (o.nodes[0].ref, o.nodes[-1].ref) if 'building' not in tags else None
            data['ways'].append((o.id, pts, tags, refs))
        elif o.is_area() and not o.from_way():      # multipolygon relations only, closed ways are above
            tags = {t.k: t.v for t in o.tags if t.k in KEEP}
            admin = tags.get('boundary') == 'administrative'
            if admin and tags.get('admin_level') not in ('3', '6'):
                continue
            rings, hit = [], False
            for outer in o.outer_rings():
                hit = hit or any(near(n.lon, n.lat) for n in outer)
                rings.append(([xy(n.lon, n.lat) for n in outer], [[xy(n.lon, n.lat) for n in i] for i in o.inner_rings(outer)]))
            if hit:
                data['admin' if admin else 'areas'].append((o.orig_id(), rings, tags))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT, 'wb') as f:
        pickle.dump(data, f, protocol=5)
    print({k: len(v) for k, v in data.items()}, f'{time.time() - t0:.0f}s', OUT.stat().st_size // 10**6, 'MB')
    print(sorted((a[2].get('admin_level'), a[2].get('name')) for a in data['admin']))


if __name__ == '__main__':
    sys.exit(main())
