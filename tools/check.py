"""Checks on the built cities.

    python3 tools/check.py borders      every building is in exactly one city, and the ground matches where cities meet
    python3 tools/check.py isolation    an edit to one city changes that city only (edits Mandaluyong, then puts it back)
"""
import hashlib, itertools, json, pickle, subprocess, sys
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
HOME = ROOT / 'public/cities'
CITIES = sorted(p.name for p in HOME.iterdir() if p.is_dir())
meta = lambda c: json.loads((HOME / c / 'tiles/area.json').read_text(encoding='utf-8'))


def digest(c):
    h = hashlib.sha256()
    for f in sorted((HOME / c).rglob('*')):
        if f.is_file() and '__pycache__' not in f.parts: h.update(f.name.encode() + f.read_bytes())
    return h.hexdigest()


def near(c):
    return [json.loads(f.read_text()) for f in (HOME / c / 'tiles').glob('*.json') if f.name != 'area.json' and f.name[:2] not in ('f_', 'n_')]


def borders():
    seen, twice, total = set(), 0, 0
    for c in CITIES:
        ids = [i for t in near(c) for i in t.get('id', [])]
        assert len(ids) == meta(c)['counts']['buildings'], f'{c}: tiles hold {len(ids)}, area.json says {meta(c)["counts"]["buildings"]}'
        n = {i for i in ids if isinstance(i, int) and i > 0}
        twice += len(n & seen); seen |= n; total += len(ids)
    print(f'{len(CITIES)} cities, {total} buildings, {twice} in more than one city')
    from shapely import contains_xy
    grids = {}
    for c in CITIES:
        g = meta(c)['ground']
        a = np.fromfile(HOME / c / 'tiles/ground.bin', '<i2').reshape(2, g['ny'], g['nx'])[0] / 100
        with open(ROOT / f'data/work/cities/{c}.pkl', 'rb') as f: o = pickle.load(f)['outline']
        grids[c] = (g, a, o)
    worst = []
    for p, q in itertools.combinations(CITIES, 2):
        (g, a, o), (h, b, r) = grids[p], grids[q]
        line = o.boundary.intersection(r.buffer(.5))
        if line.length < 20: continue
        P = np.array([line.interpolate(s).coords[0] for s in np.arange(0, line.length, 20)])
        at = lambda g, a: a[np.round((P[:, 1] - g['y0']) / 10).astype(int), np.round((P[:, 0] - g['x0']) / 10).astype(int)]
        d = np.abs(at(g, a) - at(h, b))
        worst.append((round(float(d.max()), 2), round(float(np.percentile(d, 95)), 2), p, q))
    print('largest ground steps at shared borders (max m, 95% m):', sorted(worst, reverse=True)[:6], f'of {len(worst)} borders')
    return twice == 0


def isolation(c='mandaluyong'):
    f = HOME / c / 'edits.py'
    old, before = f.read_text(encoding='utf-8'), {k: digest(k) for k in CITIES}
    run = lambda: subprocess.run([sys.executable, 'tools/tiles.py', c], cwd=ROOT, capture_output=True, text=True)
    ids = [(t, k) for t in near(c) for k in range(len(t.get('id', []))) if t['b'][k][0] == 1]
    (t1, k1), (t2, k2) = ids[0], ids[1]
    a, b = t1['id'][k1], t2['id'][k2]
    ok = True
    try:
        f.write_text(old + f"\nBUILDINGS[{a}] = dict(type='TOWER', floors=30)\nBUILDINGS[{b}] = dict(remove=True)\nADD_BUILDINGS.append(dict(at=(121.0365, 14.5794), size=(20, 12), turn=15, type='APARTMENT', floors=5))\n", encoding='utf-8')
        r = run(); print(r.stdout[:110] or r.stderr[-400:])
        now = {i: rec for t in near(c) for i, rec in zip(t.get('id', []), t.get('b', []))}
        checks = {'changed to a 30-floor tower': now[a][0] == 4 and now[a][2] == 30, 'removed': b not in now, 'added': 'new0' in now and now['new0'][2] == 5,
                  'other 16 cities untouched': all(digest(k) == before[k] for k in CITIES if k != c), 'this city changed': digest(c) != before[c]}
        f.write_text(old + "\nBUILDINGS[1] = dict(colour='red')\n", encoding='utf-8')
        mid = {p.name: p.stat().st_mtime_ns for p in (HOME / c / 'tiles').iterdir()}
        r = run(); checks['a typing mistake is refused, tiles kept'] = r.returncode != 0 and 'colour' in r.stderr and mid == {p.name: p.stat().st_mtime_ns for p in (HOME / c / 'tiles').iterdir()}
    finally:
        f.write_text(old, encoding='utf-8'); run()
    checks['put back exactly as before'] = digest(c) == before[c]
    for k, v in checks.items(): print('PASS' if v else 'FAIL', k); ok &= v
    return ok


if __name__ == '__main__':
    sys.exit(0 if {'borders': borders, 'isolation': isolation}[sys.argv[1]]() else 1)
