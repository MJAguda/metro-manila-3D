// Shared by the page and the workers.
import { sin, floor, min, max, round, clamp } from './maths.js';
export * from './maths.js';
export const rnd = n => { const x = sin(n * 127.1 + 11.7) * 43758.5453; return x - floor(x); };
export const pts = (a, o = 0) => { const P = []; for (let i = o; i + 1 < a.length; i += 2) P.push([a[i] / 10, a[i + 1] / 10]); return P; };
export const xyz = (a, o = 0) => { const P = []; for (let i = o; i + 2 < a.length; i += 3) P.push([a[i] / 10, a[i + 1] / 10, a[i + 2] / 10]); return P; };
// building types written by tools/tiles.py
export const K = { INFORMAL: 0, HOUSE: 1, ROWHOUSE: 2, APARTMENT: 3, TOWER: 4, OFFICE: 5, SHOP: 6, MALL: 7, SHED: 8, SCHOOL: 9, CHURCH: 10, CIVIC: 11, CANOPY: 12 };
// texture layers painted in textures.js
export const L = { PLAIN: 0, TIN: 1, TILE: 2, INFORMAL: 3, HOUSE: 4, APARTMENT: 5, TOWER: 6, GLASS: 7, SHOP: 8, STREET: 9, PANEL: 10, SHEDWALL: 11, SCHOOL: 12, CHURCH: 13, SIGNS: 14, DOORS: 15 };
export const SIGN_COLS = 4, SIGN_ROWS = 16;

// ground height and river level, metres, from the 10 m grid
export function sampler(g, buf) {
  const a = new Int16Array(buf), n = g.nx * g.ny;
  const at = (x, y, o) => { const u = clamp((x - g.x0) / g.step, 0, g.nx - 1.001), v = clamp((y - g.y0) / g.step, 0, g.ny - 1.001), i = floor(u), j = floor(v), s = u - i, t = v - j, k = o + j * g.nx + i; return ((a[k] * (1 - s) + a[k + 1] * s) * (1 - t) + (a[k + g.nx] * (1 - s) + a[k + g.nx + 1] * s) * t) / 100; };
  return { h: (x, y) => at(x, y, 0), w: (x, y) => { const u = clamp(round((x - g.x0) / g.step), 0, g.nx - 1), v = clamp(round((y - g.y0) / g.step), 0, g.ny - 1); let best = a[n + v * g.nx + u]; return best < -5000 ? at(x, y, 0) - 2 : min(best / 100, at(x, y, 0) - 1); } };
}
