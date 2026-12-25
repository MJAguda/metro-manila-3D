// Paints one tile of ground seen from above. Runs in a worker.
import { rnd, floor, max, hypot, mix, pts } from './common.js';
let speck;
function noise() { if (speck) return speck; speck = new OffscreenCanvas(512, 512); const g = speck.getContext('2d'); for (let i = 0; i < 26000; i++) { const v = rnd(i * 3) > .5 ? 255 : 0; g.fillStyle = `rgba(${v},${v},${v},${.13 * rnd(i * 7)})`; const s = 1 + rnd(i * 5) * 2.5; g.fillRect(rnd(i) * 512, rnd(i * 2) * 512, s, s); } return speck; }
const off = (P, d) => P.map((p, i) => { const a = P[max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = hypot(b[0] - a[0], b[1] - a[1]) || 1; return [p[0] - (b[1] - a[1]) / l * d, p[1] + (b[0] - a[0]) / l * d]; });
const ASPHALT = ['#48494b', '#4d4e50', '#58585a', '#8d8a83', '#5a5654'], GREEN = ['#66793f', '#6f8f4a', '#4a6532', '#86894f', '#75894f', '#b9a982'];

export function paint(D, S, T, seed, { far = false, roof = null, join = false, ox = 0, oy = 0 } = {}) {
  const c = new OffscreenCanvas(S, S); let g = c.getContext('2d'); const k = S / T, fine = !far && S >= 1024, mid = !far && S >= 512;
  const line = P => { g.beginPath(); for (let i = 0; i < P.length; i++) g[i ? 'lineTo' : 'moveTo'](P[i][0] * k, (T - P[i][1]) * k); };
  const sub = P => { for (let i = 0; i < P.length; i++) g[i ? 'lineTo' : 'moveTo'](P[i][0] * k, (T - P[i][1]) * k); g.closePath(); };
  const shape = R => { g.beginPath(); R.forEach(r => sub(pts(r))); }, st = (P, w, s) => { line(P); g.lineWidth = max(.7, w * k); g.strokeStyle = s; g.stroke(); };
  const dash = (P, w, s, d, o = 0) => { g.setLineDash(d.map(v => v * k)); g.lineDashOffset = o * k; g.lineCap = 'butt'; st(P, w, s); g.setLineDash([]); g.lineCap = 'round'; };
  // outside the city border nothing is drawn
  const finish = () => { if (D.x && join) { // cities side by side: leave a hair of overlap so no gap shows
      const m = new OffscreenCanvas(S, S), a = m.getContext('2d'); a.beginPath(); D.x.forEach(R => R.forEach(q => { const P = pts(q); P.forEach((p, i) => a[i ? 'lineTo' : 'moveTo'](p[0] * k, (T - p[1]) * k)); a.closePath(); })); a.fill('evenodd'); a.globalCompositeOperation = 'destination-out'; a.lineWidth = max(6, 14 * k); a.beginPath(); // only along the real border, not where the polygon follows the tile's own edge
      const side = (u, v) => Math.abs(u - v) < .06 && (u < .06 || u > T - .06); D.x.forEach(R => R.forEach(q => { const P = pts(q); P.forEach((p, i) => { const o = P[(i + 1) % P.length]; if (side(p[0], o[0]) || side(p[1], o[1])) return; a.moveTo(p[0] * k, (T - p[1]) * k); a.lineTo(o[0] * k, (T - o[1]) * k); }); })); a.stroke(); g.globalCompositeOperation = 'destination-out'; g.drawImage(m, 0, 0); g.globalCompositeOperation = 'source-over'; }
    else if (D.x) { g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; D.x.forEach(R => { shape(R); g.fill('evenodd'); }); g.globalCompositeOperation = 'source-over'; } return c.transferToImageBitmap(); };
  // bare lots, dust and grass
  g.fillStyle = '#8f8d78'; g.fillRect(0, 0, S, S); g.lineCap = g.lineJoin = 'round';
  for (let i = 0; i < (roof ? 24 : far ? 300 : mid ? 110 : 60); i++) { const x = rnd(i + seed) * S, y = rnd(i * 2 + 1 + seed) * S, r = (5 + rnd(i * 3 + seed) * 30) * k, t = rnd(i * 5 + seed), q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, t > .36 ? 'rgba(86,108,52,.62)' : t > .2 ? 'rgba(156,150,138,.45)' : 'rgba(120,98,72,.42)'); q.addColorStop(1, 'rgba(120,120,100,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); }
  (D.g || []).forEach(([v, P]) => { g.beginPath(); sub(pts(P)); g.fillStyle = GREEN[v]; g.fill(); if (v === 1 && mid) { g.lineWidth = .15 * k; g.strokeStyle = 'rgba(255,255,255,.7)'; g.stroke(); } });
  if (mid) { g.fillStyle = g.createPattern(noise(), 'repeat'); g.fillRect(0, 0, S, S); }
  if (fine) for (let i = 0; i < 900; i++) { const t = rnd(i * 7 + seed); g.fillStyle = t > .5 ? 'rgba(74,96,44,.5)' : t > .25 ? 'rgba(66,56,42,.35)' : 'rgba(206,198,182,.35)'; const r = (.1 + rnd(i * 5 + seed) * .5) * k; g.beginPath(); g.arc(rnd(i * 3 + seed) * S, rnd(i * 11 + seed) * S, r, 0, 7); g.fill(); }
  if (far) { // trees as dots, water as colour
    for (let i = 0; i + 2 < (D.t || []).length; i += 3) { const r = max(.8, D.t[i + 2] * .42 * k); if (roof) { if (i % 2) continue; g.fillStyle = '#54693480'; g.fillRect(D.t[i] * k - r, (T - D.t[i + 1]) * k - r, r * 2, r * 2); continue; } g.fillStyle = i % 2 ? '#4d6330' : '#5b7238'; g.beginPath(); g.arc(D.t[i] * k, (T - D.t[i + 1]) * k, r, 0, 7); g.fill(); }
    g.fillStyle = '#74745a'; (D.w || []).forEach(R => { shape(R); g.fill('evenodd'); }); (D.c || []).forEach(w => st(pts(w, 1), w[0] / 10, '#64654e'));
  } else {
  g.globalCompositeOperation = 'destination-out'; g.fillStyle = g.strokeStyle = '#000'; (D.w || []).forEach(R => { shape(R); g.fill('evenodd'); }); g.lineCap = 'butt'; (D.c || []).forEach(w => st(pts(w, 1), w[0] / 10, '#000')); (D.u || []).forEach(w => { const P = []; for (let i = 2; i < w.length; i += 3) P.push([w[i] / 10, w[i + 1] / 10]); st(P, w[1] / 10, '#000'); }); g.lineCap = 'round'; g.globalCompositeOperation = 'source-over'; }
  // contact shade round buildings, then concrete aprons
  const F = roof ? [] : (D.b || []).map(b => pts(b, 8));
  if (mid) for (const [w, a] of [[3, .1], [1.7, .14], [.7, .22]]) { g.strokeStyle = `rgba(22,20,15,${a})`; g.lineWidth = w * k; F.forEach(P => { g.beginPath(); sub(P); g.stroke(); }); }
  if (!roof) { g.fillStyle = '#6f6a60'; F.forEach(P => { g.beginPath(); sub(P); g.fill(); }); }
  const R = (D.r || []).map(r => ({ c: r[0], w: r[1] / 10, one: r[2], L: r[3], s: r[4] / 10, P: pts(r, 5) }));
  R.forEach(r => { if (r.c === 5) { st(r.P, r.w, '#8a867d'); if (fine) st(r.P, r.w * .55, 'rgba(120,116,108,.6)'); } else if (r.c === 6) st(r.P, r.w, '#aaa498'); });
  (D.s || []).forEach(q => { shape(q); g.fillStyle = '#b9b4a9'; g.fill('evenodd'); if (fine) { g.save(); g.clip('evenodd'); g.strokeStyle = 'rgba(90,86,78,.35)'; g.lineWidth = max(1, .05 * k); g.beginPath(); for (let i = 0; i <= T; i += 1.5) { g.moveTo(i * k, 0); g.lineTo(i * k, S); g.moveTo(0, i * k); g.lineTo(S, i * k); } g.stroke(); g.restore(); } });
  // paving: residential streets are concrete with joints, bigger roads are asphalt
  (D.v || []).forEach(q => { shape(q); g.fillStyle = ASPHALT[2]; g.fill('evenodd'); });
  const N = R.filter(r => r.c < 5).sort((a, b) => b.c - a.c); N.forEach(r => st(r.P, r.w - (r.c === 3 ? 0 : .02), ASPHALT[r.c]));
  if (!mid) { if (roof) for (const b of D.b || []) { g.fillStyle = roof(b); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let i = 8; i < b.length; i += 2) { x0 = Math.min(x0, b[i]); x1 = max(x1, b[i]); y0 = Math.min(y0, b[i + 1]); y1 = max(y1, b[i + 1]); } const K = k / 10; if ((x1 - x0) * (y1 - y0) < 40000) { const w = (x1 - x0) * K * .86, h = (y1 - y0) * K * .86; g.fillRect((x0 + x1) / 2 * K - w / 2, S - (y0 + y1) / 2 * K - h / 2, w, h); } else { g.beginPath(); sub(pts(b, 8)); g.fill(); } } return finish(); }
  g.save(); g.beginPath(); (D.v || []).forEach(q => q.forEach(r => sub(pts(r)))); g.clip('evenodd');
  N.forEach((r, ri) => { let s = r.s; for (let i = 1; i < r.P.length; i++) { const a = r.P[i - 1], b = r.P[i], l = hypot(b[0] - a[0], b[1] - a[1]) || .01, dx = (b[0] - a[0]) / l, dy = (b[1] - a[1]) / l, at = (d, o) => [a[0] + dx * d - dy * o, a[1] + dy * d + dx * o];
    if (r.c === 3 && fine) for (let q = Math.ceil(s / 4.5) * 4.5 - s; q < l; q += 4.5) st([at(q, -r.w / 2), at(q, r.w / 2)], .05, 'rgba(60,56,50,.55)');
    for (let q = Math.ceil(s / 5) * 5 - s; q < l; q += 5) { const z = rnd(s + q + ri * 7 + seed); if (z < .34) { const o = (rnd(z * 91) - .5) * r.w * .8, w = .5 + rnd(z * 37) * 1.6, h = .6 + rnd(z * 53) * 3, p = at(q, o); g.save(); g.translate(p[0] * k, (T - p[1]) * k); g.rotate(-Math.atan2(dy, dx)); g.fillStyle = z < .2 ? 'rgba(34,34,36,.42)' : 'rgba(176,172,164,.28)'; g.fillRect(0, 0, h * k, w * k); g.restore(); } else if (z > .93 && fine) { const p = at(q, (rnd(z * 17) - .5) * r.w * .4); g.beginPath(); g.arc(p[0] * k, (T - p[1]) * k, .36 * k, 0, 7); g.fillStyle = '#55524c'; g.fill(); g.lineWidth = .06 * k; g.strokeStyle = '#2c2a27'; g.stroke(); } }
    if (fine) { for (let q = Math.ceil(s / 14) * 14 - s; q < l; q += 14) for (const o of [-1, 1]) st([at(q, o * (r.w / 2 - .3)), at(q + .9, o * (r.w / 2 - .3))], .38, '#24221f'); }
    s += l; }
    if (fine) { dash(off(r.P, r.w * .24), .7, 'rgba(24,24,26,.09)', []); dash(off(r.P, -r.w * .24), .7, 'rgba(24,24,26,.09)', []); st(off(r.P, r.w / 2 - .25), .5, 'rgba(40,34,26,.22)'); st(off(r.P, -r.w / 2 + .25), .5, 'rgba(40,34,26,.22)'); } });
  // Markings go on a sheet of their own. Bigger roads come last and first wipe what lies under them, so lines never cross
  const WHITE = 'rgba(232,230,222,.82)', YELLOW = 'rgba(222,178,58,.88)', ground = g, sheet = new OffscreenCanvas(S, S); g = sheet.getContext('2d'); g.lineJoin = 'round';
  const wipe = (P, w) => { g.globalCompositeOperation = 'destination-out'; dash(P, w, '#000', []); g.globalCompositeOperation = 'source-over'; }, M = N.filter(r => r.c < 5).sort((a, b) => b.c - a.c || a.w - b.w);
  M.forEach(r => { wipe(r.P, r.w); const w = r.w - .8; if (r.c < 2) { const n = max(1, r.L || 2); for (let i = 1; i < n; i++) !r.one && i * 2 === n ? null : dash(off(r.P, -w / 2 + w * i / n), .15, WHITE, [3, 6], r.s); if (r.one) { dash(off(r.P, w / 2), .15, YELLOW, []); dash(off(r.P, -w / 2), .15, WHITE, []); } else for (const d of [.13, -.13]) dash(off(r.P, d), .12, YELLOW, []); } else if (r.c === 2) dash(r.P, .14, WHITE, [3, 5], r.s); });
  // plain asphalt where two bigger roads cross
  const met = new Map(), cross = []; N.forEach((r, i) => { if (r.c < 3) r.P.forEach((p, j) => { const a = r.P[j ? j - 1 : 0], b = r.P[j ? j : 1], l = hypot(b[0] - a[0], b[1] - a[1]) || 1, q = Math.round(p[0] * 2) + '_' + Math.round(p[1] * 2); (met.get(q) || met.set(q, []).get(q)).push([p, (b[0] - a[0]) / l, (b[1] - a[1]) / l, r.w / 2, i, j]); }); });
  g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000';
  for (const A of met.values()) for (let i = 1; i < A.length; i++) for (let j = 0; j < i; j++) { const [p, ax, ay, aw, ai, an] = A[i], [, bx, by, bw, bi, bn] = A[j], s = Math.abs(ax * by - ay * bx); if (ai === bi || s < .5) continue; const u = (bw + 1) / s, v = (aw + .3) / s; g.beginPath(); [[1, 1], [1, -1], [-1, -1], [-1, 1]].forEach(([m, n], q) => g[q ? 'lineTo' : 'moveTo']((p[0] + ax * u * m + bx * v * n) * k, (T - p[1] - ay * u * m - by * v * n) * k)); g.closePath(); g.fill();
    if (s > .8) { const c = Math.abs(ax * bx + ay * by); const line = Math.min(14, max(...A.map(q => q[3])) + 1.5) - .9; for (const [n, m, d] of [[ai, an, (bw + c * aw) / s], [bi, bn, (aw + c * bw) / s]]) if (line > d - .1) cross.push([p, n, m, line]); } }
  g.globalCompositeOperation = 'source-over';
  // zebra crossings just before such a junction, only where the whole crossing lies on its own road
  const walk = (P, j, e, d) => { for (let i = j; P[i + e]; i += e) { const a = P[i], b = P[i + e], l = hypot(b[0] - a[0], b[1] - a[1]) || .01; if (d <= l) return [a[0] + (b[0] - a[0]) / l * d, a[1] + (b[1] - a[1]) / l * d, (b[0] - a[0]) / l, (b[1] - a[1]) / l]; d -= l; } return null; };
  const on = (r, x, y) => { for (let i = 1; i < r.P.length; i++) { const a = r.P[i - 1], b = r.P[i], X = b[0] - a[0], Y = b[1] - a[1], f = max(0, Math.min(1, ((x - a[0]) * X + (y - a[1]) * Y) / (X * X + Y * Y || 1))); if (hypot(a[0] + X * f - x, a[1] + Y * f - y) < r.w / 2 - .1) return true; } return false; }, made = [];
  for (const [p, i, j, d] of cross) for (const e of [1, -1]) { const r = N[i]; if (r.w < 6 || rnd(Math.round(p[0] + ox) * .37 + Math.round(p[1] + oy) + e * 3 + r.w) > .6) continue; const a = walk(r.P, j, e, d), b = walk(r.P, j, e, d + 3), z = walk(r.P, j, e, d + 9); if (!a || !b || !z || a[2] * b[2] + a[3] * b[3] < .99) continue;
    const h = r.w / 2 - .4, spots = [a, b].flatMap(q => [-h, 0, h].map(o => [q[0] - a[3] * o, q[1] + a[2] * o])); if (made.some(q => hypot(q[0] - a[0], q[1] - a[1]) < r.w * .7) || N.some((o, n) => n !== i && o.c < 5 && spots.some(q => on(o, q[0], q[1])))) continue; made.push(a);
    const at = f => [a[0] + a[2] * f, a[1] + a[3] * f]; wipe([at(-.5), at(3.9)], r.w); for (let q = -r.w / 2 + .7; q < r.w / 2 - .4; q += 1.1) dash(off([at(0), at(3)], q), .55, WHITE, []); }
  g = ground; g.drawImage(sheet, 0, 0);
  g.restore(); (D.p || []).forEach(P => { g.beginPath(); sub(pts(P)); g.fillStyle = '#3fb0cc'; g.fill(); g.lineWidth = .6 * k; g.strokeStyle = '#e9e4d8'; g.stroke(); });
  return finish();
}
