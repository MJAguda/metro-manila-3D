"""Step 2: estimate bare ground from the Copernicus surface model, which includes rooftops and trees.

Writes data/work/terrain.npz: ground height in metres on a 30 m grid (row 0 is the south edge).
"""
import sys
from pathlib import Path
import numpy as np
import rasterio

ROOT = Path(__file__).resolve().parent.parent
ORIGIN, SCALE = (121.04, 14.57), (107757.0, 110631.0)
BBOX = (120.90, 14.33, 121.15, 14.80)
STEP = 30.0


def shift(a, dy, dx):
    p = np.pad(a, ((abs(dy),) * 2, (abs(dx),) * 2), mode='edge')
    y, x = abs(dy) + dy, abs(dx) + dx
    return p[y:y + a.shape[0], x:x + a.shape[1]]


def slide(a, r, fn):
    """Square running minimum or maximum of radius r."""
    for axis in (0, 1):
        out = a
        for k in range(-r, r + 1):
            if k:
                out = fn(out, shift(a, k, 0) if axis == 0 else shift(a, 0, k))
        a = out
    return a


def blur(a, s):
    r = int(3 * s + 1)
    k = np.exp(-np.arange(-r, r + 1) ** 2 / (2 * s * s))
    k /= k.sum()
    for axis in (0, 1):
        p = np.pad(a, [(r, r) if i == axis else (0, 0) for i in (0, 1)], mode='edge')
        a = sum(w * (p[i:i + a.shape[0]] if axis == 0 else p[:, i:i + a.shape[1]]) for i, w in enumerate(k))
    return a


def load():
    x = np.arange((BBOX[0] - ORIGIN[0]) * SCALE[0], (BBOX[2] - ORIGIN[0]) * SCALE[0], STEP)
    y = np.arange((BBOX[1] - ORIGIN[1]) * SCALE[1], (BBOX[3] - ORIGIN[1]) * SCALE[1], STEP)
    lon, lat = ORIGIN[0] + x / SCALE[0], ORIGIN[1] + y / SCALE[1]
    parts = []
    for e in (120, 121):
        with rasterio.open(ROOT / f'data/raw/Copernicus_DSM_COG_10_N14_00_E{e}_00_DEM.tif') as f:
            parts.append(f.read(1).astype(float))
            t = f.transform
            if e == 120:
                t0 = t
    dem = np.hstack(parts)
    c, r = (lon - t0.c) / t0.a - .5, (lat - t0.f) / t0.e - .5
    c0, r0 = np.floor(c).astype(int), np.floor(r).astype(int)
    fc, fr = (c - c0)[None, :], (r - r0)[:, None]
    g = lambda i, j: dem[np.ix_(r0 + i, c0 + j)]
    z = (g(0, 0) * (1 - fc) + g(0, 1) * fc) * (1 - fr) + (g(1, 0) * (1 - fc) + g(1, 1) * fc) * fr
    return x, y, z


def ground(z):
    keep = np.ones(z.shape, bool)
    for r, tol in ((1, 1.5), (2, 2.2), (4, 3.5), (7, 6.0)):      # 90 m to 450 m windows
        low = slide(slide(z, r, np.minimum), r, np.maximum)
        # allow for real slopes: how much the lowest ground itself changes across the window
        base = blur(slide(z, r, np.minimum), r + 1)
        gy, gx = np.gradient(base)
        keep &= z - low <= tol + 1.1 * r * np.hypot(gx, gy)
    out, done = np.zeros_like(z), np.zeros(z.shape, bool)
    w = keep.astype(float)
    for s in (1.0, 2.0, 4.0, 9.0, 25.0):
        d = blur(w, s)
        ok = ~done & (d > .12)
        out[ok] = (blur(z * w, s) / np.maximum(d, 1e-9))[ok]
        done |= ok
    return blur(out, 1.1), keep


if __name__ == '__main__':
    x, y, z = load()
    g, keep = ground(z)
    p = ROOT / 'data/work'
    p.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(p / 'terrain.npz', x0=x[0], y0=y[0], step=STEP, ground=g.astype('f4'), surface=z.astype('f4'))
    print('grid', g.shape, 'kept as ground', f'{keep.mean():.0%}', 'surface', z.min().round(1), z.max().round(1), 'ground', g.min().round(1), g.max().round(1))
    for n, lon, lat in (('Marikina river, Sto Nino', 121.0935, 14.6335), ('Tumana', 121.0985, 14.657), ('UP Diliman', 121.0685, 14.655), ('Batasan Hills', 121.095, 14.69),
                        ('Payatas', 121.102, 14.715), ('Ayala, Makati', 121.0245, 14.556), ('BGC', 121.0505, 14.5505), ('Malabon centre', 120.957, 14.66), ('Manila City Hall', 120.9815, 14.5896), ('Mega Tower', 121.0569, 14.581)):
        i, j = int(round(((lat - ORIGIN[1]) * SCALE[1] - y[0]) / STEP)), int(round(((lon - ORIGIN[0]) * SCALE[0] - x[0]) / STEP))
        print(f'  {n:26} surface {z[i, j]:6.1f}  ground {g[i, j]:6.1f}')
    sys.exit()
