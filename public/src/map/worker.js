import { sampler } from '../core/common.js';
import { paint } from './paint.js';
import { base, far, makeLook, near, roofPaint, setJoin, useLook } from './geo.js';
// Every job names its city's folder and brings the piece of ground it needs, so one worker can serve all cities.
const T = 250, S = 1000, cache = new Map(), looks = new Map();
const tile = (dir, k) => { const u = `${dir}/tiles/${k}.json`; if (!cache.has(u)) { if (cache.size > 60) cache.delete(cache.keys().next().value); cache.set(u, fetch(u).then(r => r.ok ? r.json() : {})); } return cache.get(u); };
const look = dir => { if (!looks.has(dir)) looks.set(dir, import(`${dir}/look.js`).then(l => makeLook(l.default)).catch(e => { console.error('look.js:', e); return makeLook(); })); return looks.get(dir); };
const buffers = o => { const s = new Set(); const walk = v => { if (!v) return; if (ArrayBuffer.isView(v)) s.add(v.buffer); else if (v instanceof ImageBitmap) s.add(v); else if (typeof v === 'object') Object.values(v).forEach(walk); }; walk(o); return [...s]; };
const mod = (a, n) => ((a % n) + n) % n, block = (dir, i, j) => fetch(`${dir}/tiles/f_${i}_${j}.json`).then(r => r.json());
// a 4 km piece for the far distance: roofs are painted on the ground, only tall buildings and bridges are solid
function sky(Ds, list, i0, j0, H, px, join) {
  const n = 4, c = new OffscreenCanvas(px * n, px * n), g = c.getContext('2d'), M = { b: [], cut: [], d: [] };
  list.forEach(([i, j], q) => { const D = Ds[q], a = i - i0, b = j - j0, dx = a * S * 10, dy = b * S * 10, move = (P, o) => P.map((v, k) => k < o ? v : v + ((k - o) % 2 ? dy : dx)); const im = paint(D, px, S, mod(i * 7 + j * 13, 97), { far: true, roof: roofPaint, join }); g.drawImage(im, a * px, (n - 1 - b) * px); im.close(); for (const d of D.b || []) if (d[1] > 220) M.b.push(move(d, 8)); for (const l of D.cut || []) M.cut.push(move(l, 1)); for (const d of D.d || []) if (d[0] < 3) M.d.push(d.map((v, k) => k < 2 || k % 3 === 1 ? v : v + (k % 3 === 2 ? dx : dy))); });
  const out = far(M, H, n * S, i0 * S, j0 * S, 200); out.image = c.transferToImageBitmap(); return out;
}
onmessage = async ({ data: m }) => {
  try {
    const { id, job, i, j, dir, join } = m, H = m.grid && sampler(m.grid, m.grid.buf); let out;
    const L = await look(dir); setJoin(join);
    if (job === 'sky') { const Ds = await Promise.all(m.list.map(q => block(dir, ...q))); useLook(L); out = sky(Ds, m.list, i, j, H, m.px, join); }
    else if (job === 'far') { const D = await block(dir, i, j); useLook(L); out = far(D, H, S, i * S, j * S); out.image = paint(D, 512, S, mod(i * 7 + j * 13, 97), { far: true, join }); }
    else { const D = await tile(dir, `${i}_${j}`), ox = i * T, oy = j * T; useLook(L);
      if (job === 'base') { out = base(D, H, T, ox, oy); out.trees = Float32Array.from((D.t || []).flatMap(t => [t[0] / 10, H.h(ox + t[0] / 10, oy + t[1] / 10), -t[1] / 10, t[2] / 10, t[3]])); }
      else if (job === 'near') { out = near(D, H, T, ox, oy); const known = new Set(D.hk || []); out.foot = (D.b || []).map(b => b.slice(8)); out.about = (D.b || []).map((b, q) => [D.id[q], b[0], b[1] / 10, b[2], b[5] / 10, known.has(q)]); }
      else out = { image: paint(D, m.size, T, mod(i * 31 + j * 17, 997), { join, ox, oy }) }; }
    postMessage({ id, out }, buffers(out));
  } catch (e) { postMessage({ id: m.id, error: String(e.stack || e) }); }
};
