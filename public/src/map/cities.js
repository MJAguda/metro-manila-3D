// Which cities are shown, their data, and the height of the ground anywhere.
import * as THREE from 'three';
import { ceil, clamp, floor, max, min, mix, sampler } from '../core/common.js';
import { $, say } from '../view/page.js';
import { scene } from '../view/stage.js';
const Q = new URLSearchParams(location.search), CITIES = await fetch('cities/index.json').then(r => r.json()), CITY = CITIES.some(c => c[0] === Q.get('city')) ? Q.get('city') : 'all', ALL = CITY === 'all';
[['all', 'All 17 cities'], ...CITIES].forEach(([s, n]) => $('area').append(new Option(n, s, false, s === CITY))); $('area').onchange = e => { location.search = '?city=' + e.target.value; };

// ---------- area data and workers ----------
say(ALL ? 'Reading 17 cities…' : 'Reading the city…');
// each city is read from its own folder; the full map is the same folders side by side
const CITYS = (await Promise.all((ALL ? CITIES.map(c => c[0]) : [CITY]).map(async slug => { const dir = new URL(`cities/${slug}`, location.href).href, a = await fetch(`${dir}/tiles/area.json`); if (!a.ok) return null;
  const [m, buf, look] = await Promise.all([a.json(), fetch(`${dir}/tiles/ground.bin`).then(r => r.arrayBuffer()), import(`${dir}/look.js`).then(l => l.default).catch(e => { console.error(`${slug}/look.js:`, e); return {}; })]); return { slug, dir, meta: m, look, g: m.ground, raw: new Int16Array(buf), G: sampler(m.ground, buf) }; }))).filter(Boolean);
if (!CITYS.length) { say('This city is not built yet. Choose another one at the top left.'); throw Error('no tiles'); }
const bounds = k => CITYS.reduce((a, c) => [min(a[0], c.meta[k][0]), min(a[1], c.meta[k][1]), max(a[2], c.meta[k][2]), max(a[3], c.meta[k][3])], [1e9, 1e9, -1e9, -1e9]), join = k => CITYS.flatMap(c => c.meta[k]);
const meta = { title: ALL ? 'Metro Manila' : CITYS[0].meta.title, tile: CITYS[0].meta.tile, block: CITYS[0].meta.block, box: bounds('box'), view: bounds('view'), traffic: join('traffic'), places: join('places'), streets: join('streets'), counts: CITYS.reduce((a, c) => { for (const k in c.meta.counts) a[k] = (a[k] || 0) + c.meta.counts[k]; return a; }, {}) };
const T = meta.tile, S = T * meta.block, OWNER = new Map(); CITYS.forEach(c => c.meta.tiles.forEach(([i, j]) => OWNER.set(i * 4096 + j, c)));
let last_ = CITYS[0]; const cityAt = (x, y) => OWNER.get(floor(x / T) * 4096 + floor(y / T)) || (last_ = [last_, ...CITYS].find(({ meta: m }) => x >= m.box[0] && x <= m.box[2] && y >= m.box[1] && y <= m.box[3]) || last_), G = { h: (x, y) => cityAt(x, y).G.h(x, y) }, H = (x, z) => G.h(x, -z);
// the piece of a city's ground a worker needs
const piece = (c, x0, y0, x1, y1, m = 80) => { const g = c.g, a = clamp(floor((x0 - m - g.x0) / 10), 0, g.nx - 2), b = clamp(floor((y0 - m - g.y0) / 10), 0, g.ny - 2), nx = clamp(ceil((x1 + m - g.x0) / 10), a + 2, g.nx) - a, ny = clamp(ceil((y1 + m - g.y0) / 10), b + 2, g.ny) - b, buf = new Int16Array(nx * ny * 2), n = g.nx * g.ny; for (let j = 0; j < ny; j++) { const o = (b + j) * g.nx + a; buf.set(c.raw.subarray(o, o + nx), j * nx); buf.set(c.raw.subarray(n + o, n + o + nx), (ny + j) * nx); } return { x0: g.x0 + a * 10, y0: g.y0 + b * 10, nx, ny, step: 10, buf: buf.buffer }; };
const CX = (meta.view[0] + meta.view[2]) / 2, CZ = -(meta.view[1] + meta.view[3]) / 2, SPAN = max(meta.view[2] - meta.view[0], (meta.view[3] - meta.view[1]) * 1.2), world = new THREE.Group(); scene.add(world);
// ground height anywhere: from the nearest city's own terrain, levelling out to low land further away
const around = (x, y) => { let c = null, d = 1e9; for (const k of CITYS) { const b = k.meta.box, e = Math.hypot(max(b[0] - x, 0, x - b[2]), max(b[1] - y, 0, y - b[3])); if (e < d) { d = e; c = k; } } return mix(c.G.h(x, y), 5, clamp(d / 4000, 0, 1)); };
export { ALL, CITIES, CITY, CITYS, CX, CZ, H, OWNER, S, SPAN, T, around, cityAt, meta, piece, world };
