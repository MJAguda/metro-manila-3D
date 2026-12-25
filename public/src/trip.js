// The roads of the whole metro (cities/graph.json, made by tools/graph.py): the quickest way by car between two places and
// how long it takes now, and which main roads are slowest. Speeds come from TomTom's live data where there are any,
// otherwise from a usual speed for that size of road and hour. No drawing here, so it can be tested on its own.
import { floor, hypot, max, min, mix, PI } from './maths.js';
const CLEAR = [42, 33, 29, 16], EXPRESS = 68, BUSY = [.62, .6, .62, .8], TURN = 9, LIGHT = 10, SOME = 3; // km/h on a clear road, how much is left of it at rush hour, seconds lost at a turn and at lights: estimated
export class Roads {
  constructor(D) {
    this.names = D.names; const n = D.n.length / 3; this.x = new Float32Array(n); this.z = new Float32Array(n); this.sig = new Uint8Array(n); for (let i = 0; i < n; i++) { this.x[i] = D.n[i * 3] / 10; this.z[i] = -D.n[i * 3 + 1] / 10; this.sig[i] = D.n[i * 3 + 2]; }
    const deg = new Uint32Array(n + 1), W = []; this.ways = W; // every direction is a road of its own
    for (let i = 0, e = D.e; i < e.length;) { const [a, b, c, f, nm, T, k] = e.slice(i, i + 7), P = [[this.x[a], 0, this.z[a]]]; let x = this.x[a] * 10, y = -this.z[a] * 10; for (let j = 0; j < k; j++) { x += e[i + 7 + j * 2]; y += e[i + 8 + j * 2]; P.push([x / 10, 0, -y / 10]); } P.push([this.x[b], 0, this.z[b]]); i += 7 + k * 2; const t = T / 10; W.push({ a, b, c, f, nm, T: t, P }); deg[a]++; if (f & 1) { W.push({ a: b, b: a, c, f, nm, T: t, P: [...P].reverse() }); deg[b]++; } }
    this.at = new Uint32Array(n + 1); for (let i = 0; i < n; i++) this.at[i + 1] = this.at[i] + deg[i]; const fill = this.at.slice(); this.out = new Uint32Array(W.length); W.forEach((w, i) => { this.out[fill[w.a]++] = i; });
    this.street = new Uint8Array(n); for (const w of W) if (!(w.f & 6)) this.street[w.a] = this.street[w.b] = 1; this.level = .5; this.live = null;
  }
  // seconds now, and on a clear road. live: what TomTom says about it
  time(w) {
    const L = this.live, v = L ? L.version : -1; if (w.v === v && w.lvl === this.level) return w; w.v = v; w.lvl = this.level; const clear = (w.f & 2 ? EXPRESS : CLEAR[w.c]) / 3.6; let q = null;
    if (L && w.c < 3) { if (!w.C) { w.C = [0]; for (let i = 1; i < w.P.length; i++) w.C.push(w.C[i - 1] + hypot(w.P[i][0] - w.P[i - 1][0], w.P[i][2] - w.P[i - 1][2])); } q = L.of({ P: w.P, C: w.C, T: w.C[w.C.length - 1] || .1, c: w.c }); }
    w.closed = !!q?.closed; w.known = !!q; w.share = q ? q.share : null; if (q) { const s = max(1, q.speed ?? clear * q.share); w.now = w.T / s; w.free = min(w.now, w.T * max(.05, q.share) / s); } else { w.free = w.T / clear; w.now = w.free / mix(1, BUSY[w.c], this.level); } return w;
  }
  near(x, z) { const L = []; for (let i = 0; i < this.x.length; i++) if (this.street[i]) { const d = hypot(this.x[i] - x, this.z[i] - z); if (d < 1500) L.push([d, i]); } L.sort((a, b) => a[0] - b[0]); return L.slice(0, 6).filter(q => q[0] < L[0][0] + 150); }
  route([ax, az], [bx, bz]) {
    const S = this.near(ax, az), E = new Map(this.near(bx, bz).map(([d, i]) => [i, d / 4])); if (!S.length || !E.size) return null; const n = this.x.length, D = new Float64Array(n).fill(Infinity), by = new Int32Array(n).fill(-1), done = new Uint8Array(n), H = [], goal = d => d / 30; // no road is faster than 30 m/s
    const push = (k, i) => { let j = H.length; H.push(null); while (j) { const p = (j - 1) >> 1; if (H[p][0] <= k) break; H[j] = H[p]; j = p; } H[j] = [k, i]; }, pop = () => { const top = H[0], l = H.pop(); if (H.length) { let i = 0; for (;;) { let j = i * 2 + 1; if (j >= H.length) break; if (j + 1 < H.length && H[j + 1][0] < H[j][0]) j++; if (H[j][0] >= l[0]) break; H[i] = H[j]; i = j; } H[i] = l; } return top[1]; }, left = i => goal(hypot(this.x[i] - bx, this.z[i] - bz));
    for (const [d, i] of S) { D[i] = d / 4; push(D[i] + left(i), i); } let end = -1, best = Infinity;
    while (H.length) { if (H[0][0] >= best) break; const i = pop(); if (done[i]) continue; done[i] = 1; if (E.has(i) && D[i] + E.get(i) < best) { best = D[i] + E.get(i); end = i; }
      const from = by[i] < 0 ? null : this.ways[by[i]]; for (let k = this.at[i]; k < this.at[i + 1]; k++) { const w = this.ways[this.out[k]]; if (done[w.b] || w.f & 4 || from && w.b === from.a) continue; this.time(w); if (w.closed) continue; const d = D[i] + w.now * (w.f & 8 ? 3 : w.c === 3 ? 1.15 : 1) + this.wait(from, w); if (d < D[w.b]) { D[w.b] = d; by[w.b] = this.out[k]; push(d + left(w.b), w.b); } } }
    if (end < 0) return null; const L = []; for (let i = end; by[i] >= 0; i = this.ways[by[i]].a) L.push(this.ways[by[i]]); L.reverse(); let now = 0, clear = 0, dist = 0, known = 0; const via = new Map(), P = []; let last = null;
    for (const w of L) { const t = this.wait(last, w); now += w.now + t; clear += w.free + t; dist += w.T; if (w.known) known += w.T; if (w.nm >= 0) via.set(w.nm, (via.get(w.nm) || 0) + w.T); for (const p of P.length ? w.P.slice(1) : w.P) P.push([p[0], p[2]]); last = w; }
    return { now, clear, dist, known: dist ? known / dist : 0, toll: L.some(w => w.f & 2), via: [...via].filter(([, l]) => l > max(300, dist * .08)).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([i]) => this.names[i]), P, L };
  }
  // time lost where the way turns off and at lights; less at lights where live speeds already include most of it. Checked against TomTom's own routes
  wait(a, b) { if (!a) return 0; const p = a.P, q = b.P, m = p.length, x = p[m - 1][0] - p[m - 2][0], z = p[m - 1][2] - p[m - 2][2], X = q[1][0] - q[0][0], Z = q[1][2] - q[0][2], turn = (x * X + z * Z) < .7 * hypot(x, z) * hypot(X, Z); return (turn ? TURN : 0) + (this.sig[a.b] ? a.known ? SOME : LIGHT : 0); }
  // main roads by their speed now, slowest first: the whole length in both directions, 2 km or more
  slowest(n = 8) {
    const G = new Map(); for (const w of this.ways) { if (w.nm < 0 || w.c > 1) continue; this.time(w); const g = G.get(w.nm) || G.set(w.nm, { nm: w.nm, all: 0, km: 0, t: 0, free: 0, worst: null, bad: 0 }).get(w.nm); g.all += w.T; if (!w.known || w.closed) continue; g.km += w.T; g.t += w.now; g.free += w.free; const lost = (w.now - w.free) / max(60, w.T); if (w.share < .75 && lost > g.bad) { g.bad = lost; g.worst = w; } }
    return [...G.values()].filter(g => g.all > 4000 && g.km > g.all * .7).map(g => { const w = g.worst, m = w && w.P[w.P.length >> 1]; return { name: this.names[g.nm], kmh: g.km / g.t * 3.6, share: g.free / g.t, km: g.all / 2000, at: m && [m[0], m[2]] }; }).sort((a, b) => a.kmh - b.kmh).slice(0, n);
  }
}
