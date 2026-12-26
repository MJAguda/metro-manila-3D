"""Step: flood depth levels from UP NOAH's flood hazard maps (noah.up.edu.ph, ODC-ODbL).

Reads data/raw/noah/{5,25,100}/*.shp. Writes data/work/flood.npz (levels: 0 dry, 1 up to 0.5 m, 2 up to 1.5 m, 3 deeper; row 0
is the south edge) and public/metro/flood/*.png (depth for the viewer). What we make from NOAH's maps is under ODC-ODbL too.
"""
import json, struct
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt as edt, gaussian_filter

ROOT = Path(__file__).resolve().parent.parent
ORIGIN, SCALE = (121.04, 14.57), (107757.0, 110631.0)
BBOX = (120.904, 14.345, 121.137, 14.787)
STEP, YEARS = 10.0, (5, 25, 100)
X0, Y0 = (BBOX[0] - ORIGIN[0]) * SCALE[0], (BBOX[1] - ORIGIN[1]) * SCALE[1]
DIR = ROOT / 'public/metro/flood'
DIR.mkdir(exist_ok=True)
W, H = int((BBOX[2] - BBOX[0]) * SCALE[0] / STEP), int((BBOX[3] - BBOX[1]) * SCALE[1] / STEP)


def level(job):
    """One hazard level of one storm as a mask: a cell counts when its middle lies inside the outlines (holes run the other way)."""
    year, k = job
    b = next((ROOT / f'data/raw/noah/{year}').glob('*.shp')).read_bytes()
    o = 100
    for _ in range(k):
        o += 8 + struct.unpack('>i', b[o + 4:o + 8])[0] * 2
    parts, points = struct.unpack('<2i', b[o + 44:o + 52])
    at = np.append(np.frombuffer(b, '<i4', parts, o + 52), points)
    p = np.frombuffer(b, '<f8', points * 2, o + 52 + parts * 4).reshape(-1, 2)
    x, y = ((p[:, 0] - ORIGIN[0]) * SCALE[0] - X0) / STEP - .5, ((p[:, 1] - ORIGIN[1]) * SCALE[1] - Y0) / STEP - .5
    keep = np.ones(points - 1, bool)
    keep[at[1:-1] - 1] = False                                  # no line from one ring to the next
    xa, xb, ya, yb = (v[keep] for v in (x[:-1], x[1:], y[:-1], y[1:]))
    a, z = np.ceil(np.minimum(ya, yb)).astype(int), np.ceil(np.maximum(ya, yb)).astype(int)
    n = z - a                                                   # rows whose middle this line crosses
    e = np.repeat(np.arange(len(n)), n)
    row = a[e] + np.arange(len(e)) - np.repeat(np.cumsum(n) - n, n)
    col = np.ceil(xa[e] + (row - ya[e]) / (yb[e] - ya[e]) * (xb[e] - xa[e])).astype(int)
    turn = np.zeros((H, W + 1), 'i2')
    np.add.at(turn, (row, np.clip(col, 0, W)), np.where(yb[e] > ya[e], 1, -1))
    return np.cumsum(turn, 1)[:, :W] != 0


def depth(g):
    """Metres of water that fit the levels: 0.1 where it starts, 0.5 and 1.5 on the lines between levels, smooth in between."""
    out = np.zeros(g.shape, 'f4')
    for k, lo, hi in ((1, .1, .5), (2, .5, 1.5), (3, 1.5, 3.)):
        m = g == k
        shallow = edt(g >= k) - .5
        if k < 3:
            deep = np.minimum(edt(g <= k) - .5, 6)              # with nothing deeper near, stay in the lower half
            out[m] = (lo + (hi - lo) * shallow / (shallow + deep + .5))[m]
        else:
            out[m] = (lo + (hi - lo) * np.minimum(shallow / 15, 1))[m]
    s = gaussian_filter(out, .8)
    return np.where(g > 0, np.clip(s, np.array([0, .1, .5, 1.5])[g], np.array([0, .5, 1.5, 3.])[g]), 0)


if __name__ == '__main__':
    jobs = [(y, k) for y in YEARS for k in range(3)]
    with ProcessPoolExecutor(3) as pool:
        masks = dict(zip(jobs, pool.map(level, jobs)))
    out, was = {}, 0
    for y in YEARS:
        g = np.zeros((H, W), 'u1')
        for k in range(3):
            g[masks[y, k]] = k + 1
        print(f'{y:4} years', *(f'level {k}: {int((g == k).sum()) * STEP ** 2 / 1e6:6.1f} km2' for k in (1, 2, 3)), f'drier than the smaller storm: {(g < was).mean():.1%}')
        was = out[f'y{y}'] = np.maximum(g, was)                 # the three maps are years apart; a bigger storm never leaves less water
    with ProcessPoolExecutor(3) as pool:
        for y, d in zip(YEARS, pool.map(depth, out.values())):
            out[f'd{y}'] = np.round(d * 20).astype('u1')        # steps of 5 cm
    np.savez_compressed(ROOT / 'data/work/flood.npz', x0=X0, y0=Y0, step=STEP, **{k: v for k, v in out.items()})
    for y in YEARS:                                             # north on top; brightness is depth in steps of 5 cm
        Image.fromarray(out[f'd{y}'][::-1]).save(DIR / f'{y}.png', optimize=True)
        print(f'{y}.png', (DIR / f'{y}.png').stat().st_size // 1024, 'KB')
    (DIR / 'flood.json').write_text(json.dumps(dict(x0=round(X0, 2), y0=round(Y0, 2), w=W, h=H, step=STEP, years=YEARS, unit=.05)) + '\n')
