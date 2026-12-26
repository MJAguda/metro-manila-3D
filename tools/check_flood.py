"""Do UP NOAH's flood maps flood the streets that really flooded? Run after flood.py.

Street corners reported by MMDA and the cities in August 2026, as listed by GMA News (8, 9, 10 and 29 August) and Manila
Bulletin (17 August), with the deepest water reported there, in inches. Compared with random street corners of the same cities.
"""
import json, pickle, random, re, sys
from collections import defaultdict
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
REPORTS = [  # city, street, crossing street, inches
    ('pasay', 'andrews', 'aurora', 8), ('pasay', 'roxas', 'epifanio|edsa', 8), ('manila', 'roxas', 'pedro gil', 8), ('manila', 'roxas', 'kalaw', 8),
    ('manila', 'taft', 'quirino', 8), ('manila', 'taft', 'escoda', 8), ('manila', 'taft', 'united nations', 4), ('manila', 'espana', 'antipolo', 17),
    ('manila', 'espana', 'fuente', 24), ('manila', 'rizal ave', 'pampanga', 19), ('manila', 'abad santos', 'yuseco', 19), ('manila', 'dos castillas', 'dapitan', 19),
    ('quezon-city', 'araneta', 'maria clara', 37), ('quezon-city', 'araneta', 'biak', 26), ('quezon-city', 'araneta', 'calamba', 26), ('quezon-city', 'araneta', 'florentino', 26),
    ('quezon-city', 'araneta', 'amoranto', 19), ('quezon-city', 'araneta', 'e. rodriguez|eulogio rodriguez', 19), ('quezon-city', 'banawe', 'amoranto', 37),
    ('quezon-city', 'don jose', 'amoranto', 37), ('quezon-city', 'santo domingo', 'calamba', 37), ('quezon-city', 'santo domingo', 'samat', 37),
    ('quezon-city', 'biak', 'don manuel', 19), ('quezon-city', 'biak', 'macopa', 19), ('quezon-city', 'biak', 'samat', 19), ('quezon-city', 'biak', 'calamba', 19),
    ('quezon-city', 'don pepe', 'calamba', 8), ('quezon-city', 'don pepe', 'tirad', 19), ('quezon-city', 'don jose', 'samat', 8), ('quezon-city', 'don jose', 'don manuel', 8),
    ('quezon-city', 'rivera', 'bonifacio', 8), ('quezon-city', 'epifanio|edsa', 'east ave', 19), ('mandaluyong', 'ortigas', 'boni', 8),
    ('paranaque', 'ninoy aquino', 'kabihasnan', 9), ('valenzuela', 'macarthur', 'fernando', 6), ('valenzuela', 'macarthur', 'lazaro', 13),
    ('valenzuela', 'macarthur', 'pilar', 5), ('valenzuela', 'macarthur', 'hermosa', 13), ('valenzuela', 'gregorio', 'trinidad', 38),
    ('caloocan', 'camarin', 'rainbow', None), ('caloocan', 'samson', 'llano', None), ('malabon', 'letre', 'c-4|circumferential road 4|dagat', None),
]
R = 15   # metres: a corner is wide, so the deepest water within this distance of it counts


def plain(s):
    s = s.lower().replace('ñ', 'n').replace('sto.', 'santo')
    return re.sub(r'[^a-z0-9. -]', '', s)


def main():
    f = np.load(ROOT / 'data/work/flood.npz'); x0, y0, st = float(f['x0']), float(f['y0']), float(f['step'])
    G = {y: f[f'y{y}'] for y in (5, 25, 100)}
    G['m'] = f['d5']
    d = pickle.load(open(ROOT / 'data/work/ncr.pkl', 'rb'))
    ROAD = {'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link', 'service'}
    at = defaultdict(set)
    for _, P, t, *_ in d['ways']:
        if t.get('highway') in ROAD and t.get('name'):
            for p in P: at[p].add(plain(t['name']))
    corners = [(p, n) for p, n in at.items() if len(n) > 1]
    boxes = {c: json.load(open(ROOT / f'public/cities/{c}/tiles/area.json')) for c in {r[0] for r in REPORTS}}
    tiles = {c: {tuple(t) for t in m['tiles']} for c, m in boxes.items()}; T = next(iter(boxes.values()))['tile']
    inside = lambda c, p: (int(p[0] // T), int(p[1] // T)) in tiles[c]
    def level(g, p):
        i, j, r = int((p[1] - y0) / st), int((p[0] - x0) / st), int(R / st)
        return int(g[i - r:i + r + 1, j - r:j + r + 1].max())
    rows, missing = [], []
    for c, a, b, inch in REPORTS:
        hit = [p for p, n in corners if inside(c, p) and any(re.search(a, s) for s in n) and any(re.search(b, s) and not re.search(a, s) for s in n)]
        if not hit: missing.append(f'{c} {a} / {b}'); continue
        rows.append((c, a, b, inch, [max(level(G[y], p) for p in hit[:12]) for y in G], len(hit), hit[0]))
    for r in rows if '-v' in sys.argv else []: print(f'  {r[0]:12} {r[1][:14]:14} / {r[2][:14]:14} {str(r[3]):>4} in   5y {r[4][0]}  25y {r[4][1]}  100y {r[4][2]}   ({r[5]} points)')
    random.seed(4); base = []
    for c in tiles:
        n = sum(r[0] == c for r in rows); L = [p for p, _ in corners if inside(c, p)]; base += [([level(G[y], p) for y in G], n) for p in random.sample(L, min(1500, len(L)))]
    w = np.array([b[1] / 1500 for b in base]); B = np.array([b[0] for b in base]); H = np.array([r[4] for r in rows]); deep = np.array([(r[3] or 0) >= 19 for r in rows])
    print(f'{len(rows)} flooded corners found on the map, {deep.sum()} of them 19 inches or deeper')
    for k, y in enumerate((5, 25, 100)):
        print(f'  {y:3}-year map: water at {(H[:, k] > 0).mean():.0%} of the flooded corners and {np.average(B[:, k] > 0, weights=w):.0%} of ordinary ones;'
              f' over 0.5 m at {(H[deep, k] > 1).mean():.0%} of the deep ones, {(H[~deep, k] > 1).mean():.0%} of the shallow ones, {np.average(B[:, k] > 1, weights=w):.0%} of ordinary ones')
    # how deep August was: shallower than the 5-year map, most of all where that is deep, so a number times the square root of its
    # depth. The number is fitted on some cities or districts and tried on the others
    inch, m = np.array([r[3] or np.nan for r in rows], float), np.sqrt(H[:, 3] * .05)
    ok = np.isfinite(inch) & (m > 0)
    place = np.array([r[0] if r[0] != 'quezon-city' else 'araneta' if r[1] not in ('rivera', 'epifanio|edsa') else 'qc' for r in rows])
    fit = lambda k: np.median(inch[k] * .0254 / m[k])
    f_all = fit(ok); err = []
    for c in set(place[ok]):
        k = ok & (place == c); err += list(np.abs(m[k] * fit(ok & ~k) / .0254 - inch[k]))
    raw = np.abs(m[ok] ** 2 / .0254 - inch[ok])
    print(f'  water in August was about {f_all:.2f} x the square root of the 5-year depth. With that, corners the number was not fitted on are off by {np.median(err):.0f} inches (middle), {np.mean(np.array(err) <= 8):.0%} within 8 inches; the map as it is, by {np.median(raw):.0f} inches')
    for c in sorted(set(place[ok])): print(f'    {c:12} {fit(ok & (place == c)):.2f} from {(ok & (place == c)).sum()} corners')
    if '--write' in sys.argv:                                   # the labels of the viewer: x, z, name, inches, day
        DAY = {('taft', 'quirino'): 9, ('taft', 'escoda'): 9, ('taft', 'united nations'): 9, ('roxas', 'pedro gil'): 8, ('roxas', 'kalaw'): 10, ('roxas', 'epifanio|edsa'): 10, ('andrews', 'aurora'): 8, ('ortigas', 'boni'): 8,
               ('araneta', 'maria clara'): 10, ('araneta', 'calamba'): 8, ('araneta', 'florentino'): 17, ('araneta', 'amoranto'): 17, ('araneta', 'e. rodriguez|eulogio rodriguez'): 17, ('epifanio|edsa', 'east ave'): 17}
        out = [[round(r[6][0]), round(-r[6][1]), f'{r[1]} / {r[2]}', r[3], DAY.get((r[1], r[2]), 17 if r[0] == 'manila' else 29 if r[0] == 'valenzuela' else 9)] for r in rows if r[3]]
        (ROOT / 'public/metro/flood/reports.json').write_text(json.dumps(out, separators=(',', ':')) + '\n'); print(f'  {len(out)} labels written')
    if missing: print('  not found on the map:', '; '.join(missing))


if __name__ == '__main__':
    main()
