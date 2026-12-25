// Live traffic from TomTom: reads its vector tiles and finds the speed for each road of the map. No drawing here, so it can
// be tested on its own. The tiles come through serve.py, which holds the key. A tile covers a whole area in one request.
import { atan2, floor, hypot, max, min, PI } from './maths.js';
const { log, sinh, tan, cos } = Math, KX = 107757, KY = 110631, LON = 121.04, LAT = 14.57;
export const toX = lon => (lon - LON) * KX, toZ = lat => -(lat - LAT) * KY;
const lonOf = x => LON + x / KX, latOf = z => LAT - z / KY, col = (lon, n) => (lon + 180) / 360 * n, row = (lat, n) => { const a = lat * PI / 180; return (1 - log(tan(a) + 1 / cos(a)) / PI) / 2 * n; };
// the tiles around a place, nearest first
export function tilesAt(x, z, r, zoom) { const n = 2 ** zoom, x0 = floor(col(lonOf(x - r), n)), x1 = floor(col(lonOf(x + r), n)), y0 = floor(row(latOf(z - r), n)), y1 = floor(row(latOf(z + r), n)), a = col(lonOf(x), n) - .5, b = row(latOf(z), n) - .5, L = []; for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) L.push([zoom, i, j]); return L.sort((p, q) => hypot(p[1] - a, p[2] - b) - hypot(q[1] - a, q[2] - b)); }
// a Mapbox vector tile, read far enough for this layer: [{ value, closed, type, P: [[x, z], …] }] in metres of the map
export function readTile(buffer, [zoom, tx, ty]) {
  const B = new Uint8Array(buffer), V = new DataView(buffer), T = new TextDecoder(), out = [], n = 2 ** zoom; let p = 0;
  const num = () => { let r = 0, m = 1, b; do { b = B[p++]; r += (b & 127) * m; m *= 128; } while (b > 127); return r; }, zig = v => v % 2 ? -(v + 1) / 2 : v / 2;
  const each = (end, f) => { while (p < end) { const k = num(), t = k & 7; let a = 0, e = 0; if (t === 2) { e = num(); a = p; e += a; } if (!f(k >> 3, e)) { if (t === 2) p = e; else if (t === 0) num(); else p += t === 1 ? 8 : 4; } else if (t === 2) p = e; } };
  const text = e => { const s = T.decode(B.subarray(p, e)); p = e; return s; }, list = e => { const L = []; while (p < e) L.push(num()); return L; };
  each(B.length, (f, end) => { if (f !== 3) return false; const K = [], W = [], F = []; let size = 4096;
    each(end, (f, e) => {
      if (f === 3) { K.push(text(e)); return true; } if (f === 5) { size = num(); return true; }
      if (f === 4) { let v; each(e, (f, e) => { if (f === 1) v = text(e); else if (f === 2) { v = V.getFloat32(p, true); p += 4; } else if (f === 3) { v = V.getFloat64(p, true); p += 8; } else if (f === 6) v = zig(num()); else if (f < 8) v = num(); else return false; return true; }); W.push(v); return true; }
      if (f === 2) { const q = { tags: [], g: [] }; each(e, (f, e) => { if (f === 2) q.tags = list(e); else if (f === 4) q.g = list(e); else return false; return true; }); F.push(q); return true; } return false; });
    for (const { tags, g } of F) { const t = {}; for (let i = 0; i < tags.length; i += 2) t[K[tags[i]]] = W[tags[i + 1]]; let x = 0, y = 0, P = null; const done = () => { if (P?.length > 1) out.push({ value: t.traffic_level ?? 0, closed: !!t.road_closure, type: t.road_type, one: t.traffic_road_coverage === 'one_side', P }); };
      for (let i = 0; i < g.length;) { const c = g[i] & 7, k = g[i++] >> 3; if (c === 7) continue; for (let j = 0; j < k; j++) { x += zig(g[i++]); y += zig(g[i++]); if (c === 1) { done(); P = []; } P.push([toX((tx + x / size) / n * 360 - 180), toZ(Math.atan(sinh(PI * (1 - 2 * (ty + y / size) / n))) * 180 / PI)]); } } done(); } return true; });
  return out;
}
// what TomTom's incident numbers mean
export const WHAT = { 0: 'Incident', 1: 'Accident', 2: 'Fog', 3: 'Dangerous conditions', 4: 'Heavy rain', 5: 'Ice', 6: 'Traffic jam', 7: 'Lane closed', 8: 'Road closed', 9: 'Road works', 10: 'Strong wind', 11: 'Flooding', 14: 'Broken-down vehicle' };
export const readIncidents = d => (d?.incidents || []).flatMap(({ geometry: g, properties: q }) => { const P = (g.type === 'Point' ? [g.coordinates] : g.coordinates).map(([a, b]) => [toX(a), toZ(b)]); if (!P.length) return []; return [{ kind: q.iconCategory, what: WHAT[q.iconCategory] || WHAT[0], note: q.events?.[0]?.description || '', from: q.from || '', to: q.to || '', since: q.startTime, delay: q.delay || 0, length: q.length || 0, P, at: P[P.length >> 1] }]; });
const CELL = 40, REACH = 14, cellOf = (x, z) => (floor(x / CELL) + 5000) * 20000 + floor(z / CELL) + 5000;
// Finds the live state of a road piece: TomTom's line must lie within 14 m and run the same way. put() adds lines of a kind
// ('absolute': km/h, 'relative': share of the clear-road speed, 'closed'), replacing the earlier ones with the same name.
export class Live {
  constructor() { this.grid = new Map(); this.sets = new Map(); this.version = 0; }
  put(name, kind, lines, time = 0) {
    this.drop(name); const S = { kind, time, lines, pieces: [] }; this.sets.set(name, S); this.version++;
    for (const s of lines) for (let i = 1; i < s.P.length; i++) { const [ax, az] = s.P[i - 1], [bx, bz] = s.P[i], l = hypot(bx - ax, bz - az); if (l < .3) continue; const q = { ax, az, dx: (bx - ax) / l, dz: (bz - az) / l, l, kind, s, cells: [] }; S.pieces.push(q);
      const seen = new Set(), n = Math.ceil(l / 20); for (let j = 0; j <= n; j++) for (const [u, v] of [[-REACH, -REACH], [REACH, -REACH], [-REACH, REACH], [REACH, REACH]]) seen.add(cellOf(ax + q.dx * l * j / n + u, az + q.dz * l * j / n + v)); for (const k of seen) { if (!this.grid.has(k)) this.grid.set(k, new Set()); this.grid.get(k).add(q); q.cells.push(k); } }
  }
  drop(name) { const S = this.sets.get(name); if (!S) return; for (const q of S.pieces) for (const k of q.cells) { const G = this.grid.get(k); G.delete(q); if (!G.size) this.grid.delete(k); } this.sets.delete(name); this.version++; }
  nearest(x, z, dx, dz, kind) { let best = null, m = REACH; for (const q of this.grid.get(cellOf(x, z)) || []) { if (q.kind !== kind || q.dx * dx + q.dz * dz < .8) continue; const t = max(0, min(q.l, (x - q.ax) * q.dx + (z - q.az) * q.dz)), d = hypot(q.ax + q.dx * t - x, q.az + q.dz * t - z); if (d < m) { m = d; best = q; } } return best && best.s; }
  // e: a road from traffic.js. Returns { speed in m/s, share, level, closed } or null when TomTom says nothing about it
  of(e) {
    if (e.liveAt === this.version) return e.lv; e.liveAt = this.version; if (e.c === 4) return e.lv = null; /* buses in the busway pass the jam */ const { P, C, T } = e, n = max(1, min(8, Math.round(T / 40))), o = { absolute: [0, 0], relative: [0, 0], far: [0, 0], farkmh: [0, 0], closed: [0, 0] }; let i = 1, shut = 0;
    for (let j = 0; j < n; j++) { const s = T * (j + .5) / n; while (i < C.length - 1 && C[i] < s) i++; const a = P[i - 1], b = P[i], l = C[i] - C[i - 1] || 1, f = (s - C[i - 1]) / l, x = a[0] + (b[0] - a[0]) * f, z = a[2] + (b[2] - a[2]) * f, dx = (b[0] - a[0]) / l, dz = (b[2] - a[2]) / l;
      for (const k in o) { const q = this.nearest(x, z, dx, dz, k); if (!q) continue; o[k][0]++; o[k][1] += q.value; if ((k === 'relative' || k === 'far' && !o.relative[0]) && q.closed) shut++; } }
    if (!o.relative[0]) o.relative = o.far; if (!o.absolute[0]) o.absolute = o.farkmh; // the coarser tiles of the whole metro, known before you arrive
    const share = o.relative[0] * 2 >= n ? o.relative[1] / o.relative[0] : null, closed = o.closed[0] > n * .7 || shut > n / 2;
    if (share === null && !closed) return e.lv = null; const speed = o.absolute[0] * 2 >= n ? o.absolute[1] / o.absolute[0] / 3.6 : null;
    return e.lv = { share: share ?? 1, speed, level: max(0, min(1, 1.25 - (share ?? 1))), closed };
  }
}
