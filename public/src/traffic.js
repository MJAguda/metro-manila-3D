// Traffic: vehicles that follow connected roads and Philippine road rules, with solid bodies that never pass through
// each other. No drawing here (main.js draws), so it can also be tested on its own.
//
// Rules taken from Republic Act 4136, the Land Transportation and Traffic Code:
//   s35 speed limits (EDSA and the other big roads: 60 km/h, an MMDA rule)   s37 keep right, pass on the left
//   s39 passing on the right is allowed where one direction has two or more lanes   s41 no passing at intersections
//   s42 yield to the vehicle on your right, and to those already in the intersection   s43 yield to a through road
//   s44 signal before turning or changing lanes   s45 turn right from the right lane, left from the left lane
import { abs, atan2, clamp, cos, exp, floor, hypot, max, min, mix, PI, sin, sqrt } from './maths.js';
const LANE = 3.35, YELLOW = 3, CLEAR = 2, CELL = 12, SIGNAL = 30;
// where each kind drives: how many per metre of lane, compared between main roads, avenues, collectors, small streets, busway
export const COUNTED = ['motorcycle', 'car', 'bus', 'jeepney', 'tricycle'];
const WHERE = { motorcycle: [1, .8, .5, .09, 0], car: [1, .8, .45, .07, 0], bus: [1, .25, .02, 0, 12], jeepney: [.5, 1, .4, .02, 0], tricycle: [0, .03, .5, .25, 0] };
// Vehicles on Metro Manila's roads at one moment, estimated. busy: 0 to 1, how busy the hour is. No agency publishes this number.
//   motorcycles, cars: MMDA daily count 2023 (1,674,646 motorcycles of 3,634,233), 7% of a day's traffic in the busiest hour,
//     each on the road for about an hour. Cars include taxis, vans and trucks.
//   jeepneys: 22,284 registered in Metro Manila (LTFRB, January 2024); tricycles: about 90,000 (2009 study); 70% out at the peak
//   buses: a rough guess, no published total was found
export const estimate = busy => { const n = { motorcycle: 1674646 * .0707, car: (3634233 - 1674646) * .0707, bus: 3000, jeepney: 22284 * .7, tricycle: 90000 * .7 }; for (const k in n) n[k] = Math.round(n[k] * busy / 100) * 100; return n; };
const counted = c => c.k === 'van' ? 'car' : c.k; // vans are part of the cars
const KMH = [60, 40, 30, 20, 50], HEAVY = [50, 30, 30, 20, 50];
// how each kind drives: width, quickest pull-away (m/s2), share of the limit it likes, how much it keeps to the right
const KIND = { car: [1.82, 1.7, .96, .1], van: [1.95, 1.5, .93, .15], jeepney: [2.02, 1.1, .9, .6], bus: [2.52, .9, .95, .5], tricycle: [1.96, 1.1, .8, 1], motorcycle: [.75, 2.4, 1, 0] };
const turnOf = (a, b) => atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz); // plus is right, minus is left
// do two upright boxes touch? (x, z, heading, half length, half width)
export function touch(ax, az, adx, adz, al, aw, bx, bz, bdx, bdz, bl, bw) { const x = bx - ax, z = bz - az, c = abs(adx * bdx + adz * bdz), s = abs(adx * bdz - adz * bdx); return abs(x * adx + z * adz) < al + bl * c + bw * s && abs(x * -adz + z * adx) < aw + bl * s + bw * c && abs(x * bdx + z * bdz) < bl + al * c + aw * s && abs(x * -bdz + z * bdx) < bw + al * s + aw * c; }

export class Traffic {
  constructor({ lengths, radius = 1000, limit = 2600, metres = [1, 1, 1, 1, 1], count = estimate(.8), all = true, random = Math.random, seen = () => false }) {
    Object.assign(this, { lengths, radius, limit, all, metres, count, random, seen, edges: new Map(), nodes: new Map(), signals: new Map(), grid: Array.from({ length: 65536 }, () => []), near: [], active: [], cars: [], level: .5, live: null, goals: {}, thin: 1, t: 0, tick: 0, gone: 0, born: 0, changes: 0, bumps: 0, nid: 0 });
  }
  // ---- roads ----
  add(D) {
    const N = D.n.map(([x, y, r]) => { const k = x + '_' + y; if (!this.nodes.has(k)) this.nodes.set(k, { k, x: x / 100, z: -y / 100, r: r / 10, out: [], in: [], on: [] }); return this.nodes.get(k); });
    const S = D.s.map(([x, y, n]) => { const k = x + '_' + y; if (!this.signals.has(k)) this.signals.set(k, { k, n: 1, main: 34 + abs(x * 7 + y) % 22, side: n > 1 ? 22 + abs(x + y * 3) % 12 : 12, off: abs(x * 13 + y * 7) % 90 }); const s = this.signals.get(k); s.n = max(s.n, n); return s; });
    for (const q of D.e) {
      // a road across a border is in both cities' files, each knowing its own part
      const old = this.edges.get(q[0]); if (old) { old.in0 = min(old.in0, q[10] > 3 ? q[10] / 10 : -1e9); old.in1 = max(old.in1, q[11] / 10 < old.T - .4 ? q[11] / 10 : 1e9); continue; }
      const [id, a, b, c, L, o, w, s, f, stop, in0, in1] = q, P = []; for (let i = 12; i + 2 < q.length; i += 3) P.push([q[i] / 10, q[i + 2] / 10, -q[i + 1] / 10]);
      const C = [0]; for (let i = 1; i < P.length; i++) C.push(C[i - 1] + hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2]));
      const T = C[C.length - 1]; if (T < .2) continue;
      const e = { id, a: N[a], b: N[b], c, L, o: o / 10, w: w / 10, sig: s < 0 ? null : S[s], f, P, C, T, in0: in0 > 3 ? in0 / 10 : -1e9, in1: in1 / 10 < T - .4 ? in1 / 10 : 1e9, conn: new Map(), tracks: Array.from({ length: L + 1 }, () => []), on: false, back: null };
      e.a0 = min(e.a.r, T * .45); e.a1 = min(e.b.r, T * .45); e.stop = T - max(e.a1, min(stop / 10, T * .5));
      const g = (i, j) => { const l = hypot(P[j][0] - P[i][0], P[j][2] - P[i][2]) || 1; return { dx: (P[j][0] - P[i][0]) / l, dz: (P[j][2] - P[i][2]) / l }; }; e.h0 = g(0, 1); e.h1 = g(P.length - 2, P.length - 1);
      let X0 = 1e9, X1 = -1e9, Z0 = 1e9, Z1 = -1e9; for (const p of P) { X0 = min(X0, p[0]); X1 = max(X1, p[0]); Z0 = min(Z0, p[2]); Z1 = max(Z1, p[2]); } e.bb = [X0, X1, Z0, Z1];
      this.edges.set(id, e); e.a.out.push(e); e.b.in.push(e); e.a.ver = (e.a.ver || 0) + 1; e.b.ver = (e.b.ver || 0) + 1;
      const r = this.edges.get(id.slice(0, -1) + (id.endsWith('0') ? 1 : 0)); if (r) { e.back = r; r.back = e; }
    }
  }
  // lane 0 is the kerb lane; the last track is for motorcycles, which ride between lanes or along the edge
  lane(e, t) { if (t < e.L) return e.o - (t - (e.L - 1) / 2) * LANE - (e.L === 1 && e.o ? .28 : 0); return e.L > 1 ? e.o + (e.L / 2 - 1) * LANE : e.w / 2 - .42; }
  // sideways directions, blended at bends so a lane stays one smooth line, also from one piece of road to the next
  sides(e) { const v = e.a.ver * 1000 + e.b.ver; if (e.nv === v) return e.N; e.nv = v; const P = e.P, h = (a, b) => { const l = hypot(b[0] - a[0], b[2] - a[2]) || 1; return [(b[0] - a[0]) / l, (b[2] - a[2]) / l]; }, H = []; for (let i = 1; i < P.length; i++) H.push(h(P[i - 1], P[i])); const one = L => { const q = L.filter(o => o !== e.back); return q.length === 1 ? q[0] : null; }, p = !e.a.r && one(e.a.in), n = !e.b.r && one(e.b.out); e.N = P.map((_, i) => { const a = i ? H[i - 1] : p ? [p.h1.dx, p.h1.dz] : H[0], b = i < H.length ? H[i] : n ? [n.h0.dx, n.h0.dz] : a, x = a[0] + b[0], z = a[1] + b[1], l = hypot(x, z); return l < .3 ? [-b[1], b[0]] : [-z / l, x / l]; }); return e.N; }
  at(e, s, w, o) { const { C, P } = e, N = this.sides(e); s = clamp(s, 0, e.T - .001); let lo = 0, hi = C.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; C[m] <= s ? lo = m : hi = m; } const a = P[lo], b = P[hi], l = C[hi] - C[lo] || 1, f = (s - C[lo]) / l; o.dx = (b[0] - a[0]) / l; o.dz = (b[2] - a[2]) / l; o.g = (b[1] - a[1]) / l; o.x = mix(a[0], b[0], f) + mix(N[lo][0], N[hi][0], f) * w; o.y = mix(a[1], b[1], f); o.z = mix(a[2], b[2], f) + mix(N[lo][1], N[hi][1], f) * w; return o; }
  // the curve through a junction, from one lane to another
  curve(e, t, n, u) {
    const k = n.id + '|' + t + '|' + u; let q = e.conn.get(k); if (q) return q;
    const a = this.at(e, e.T - e.a1, this.lane(e, t), {}), b = this.at(n, n.a0, this.lane(n, u), {}), d = hypot(b.x - a.x, b.z - a.z), turn = turnOf(e.h1, n.h0), uturn = n === e.back, h = uturn ? max(4, d * .8) : d * (.34 + .06 * min(1, abs(turn)));
    const X = [a.x, a.x + a.dx * h, b.x - b.dx * h, b.x], Z = [a.z, a.z + a.dz * h, b.z - b.dz * h, b.z], bez = (P, v) => { const w = 1 - v; return w * w * w * P[0] + 3 * w * w * v * P[1] + 3 * w * v * v * P[2] + v * v * v * P[3]; };
    q = { bike: t === e.L, id: e.id + '|' + k, a, b, X, Z, bez, turn, uturn, e, n, u, pts: [], C: [0], len: 0, hits: new Map(), v: uturn ? 2.6 : abs(turn) < .35 ? 99 : abs(turn) < .9 ? 8 : max(3.6, min(6, d * .45)) };
    if (e.a1 + n.a0 > .05 || uturn) { for (let i = 0; i <= 10; i++) q.pts.push([bez(X, i / 10), bez(Z, i / 10)]); for (let i = 1; i <= 10; i++) { q.len += hypot(q.pts[i][0] - q.pts[i - 1][0], q.pts[i][1] - q.pts[i - 1][1]); q.C.push(q.len); } } else q.pts.push([a.x, a.z]);
    e.conn.set(k, q); return q;
  }
  onCurve(q, d, w, o) { let i = 1; while (i < q.C.length - 1 && q.C[i] < d) i++; const a = q.pts[i - 1], b = q.pts[i] || a, f = clamp((d - q.C[i - 1]) / (q.C[i] - q.C[i - 1] || 1)), v = (i - 1 + f) / 10, x = q.bez(q.X, min(1, v + .04)) - q.bez(q.X, max(0, v - .04)), z = q.bez(q.Z, min(1, v + .04)) - q.bez(q.Z, max(0, v - .04)), l = hypot(x, z) || 1; o.dx = x / l; o.dz = z / l; o.x = mix(a[0], b[0], f) - o.dz * w; o.z = mix(a[1], b[1], f) + o.dx * w; o.y = mix(q.a.y, q.b.y, d / (q.len || 1)); o.g = (q.b.y - q.a.y) / (q.len || 1); return o; }
  // s is where the front wheels are. The point d metres further along this vehicle's own way:
  way(c, d, o, dw = c.dw) { let e = c.e, t = c.t, s = c.s + d; for (let i = 0; ; i++) { const l = c.r[i], end = e.T - e.a1; if (s <= end || !l) return this.at(e, s, this.lane(e, t) + dw, o); if (s <= end + l.q.len) return this.onCurve(l.q, s - end, dw, o); s += l.e.a0 - end - l.q.len; if (!l.q.len) dw += this.lane(e, t) - this.lane(l.e, l.t); e = l.e; t = l.t; } }
  place(c, o) { o.x = (c.x + c.rx) / 2; o.z = (c.z + c.rz) / 2; o.dx = c.dx; o.dz = c.dz; o.y = c.y - c.g * c.l * .3; o.g = c.g; return o; }
  // roads end at the edge of the map: from where to where a vehicle shows, measured from its middle
  // with all cities shown that is only where a road has no continuation; hairline gaps between two city outlines don't count
  from(e) { return this.all && e.a.in.some(o => o !== e.back) ? -1e9 : e.in0; }
  to(e) { return this.all && e.b.out.some(o => o !== e.back) ? 1e9 : e.in1; }
  cut(c, o) { const m = c.s - c.l * .3; o.lo = this.from(c.e) - m; o.hi = this.to(c.e) - m; return o.lo < c.l / 2 && o.hi > -c.l / 2; }
  shown(e, s) { return s >= this.from(e) && s <= this.to(e); }
  // ---- solid bodies, found through a 12 m grid ----
  cellAt(x, z) { return ((floor((x + 60000) / CELL) & 255) << 8) | (floor((z + 60000) / CELL) & 255); } // repeats every 3 km, which does no harm
  file(c) { const k = this.cellAt((c.x + c.rx) / 2, (c.z + c.rz) / 2); if (k === c.cell) return; this.unfile(c); this.grid[k].push(c); c.cell = k; this.nearOf = -1; }
  unfile(c) { if (c.cell < 0) return; const G = this.grid[c.cell], i = G.indexOf(c); G[i] = G[G.length - 1]; G.pop(); c.cell = -1; this.nearOf = -1; }
  around(x, z) { const k = this.cellAt(x, z), N = this.near; if (k === this.nearOf) return N; this.nearOf = k; const i = k >> 8, j = k & 255; let n = 0; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const G = this.grid[((i + a) & 255) << 8 | ((j + b) & 255)]; for (let q = 0; q < G.length; q++) N[n++] = G[q]; } N.length = n; return N; }
  hits(c, x, y, z, dx, dz, pad = 0) { for (const o of this.around(x, z)) { if (o === c || abs(o.y - y) > 2.6) continue; const ox = (o.x + o.rx) / 2, oz = (o.z + o.rz) / 2, R = (c.l + o.l) / 2 + 2; if ((ox - x) ** 2 + (oz - z) ** 2 < R * R && touch(x, z, dx, dz, c.l / 2 + pad, c.w / 2 + pad * .4, ox, oz, o.dx, o.dz, o.l / 2, o.w / 2)) return o; } return null; }
  backed(c) { return this.hits(c, (c.x + c.rx) / 2 - c.dx * .6, c.y, (c.z + c.rz) / 2 - c.dz * .6, c.dx, c.dz); }
  // try to roll d metres with sideways offset dw; the rear wheels are pulled along. Nothing moves if it would touch.
  roll(c, d, dw) { const f = this.way(c, d, this.tmp ||= {}, dw), wb = c.l * .6; let x = f.x - c.rx, z = f.z - c.rz; const l = hypot(x, z) || 1; x /= l; z /= l; const o = this.hits(c, f.x - x * wb / 2, f.y, f.z - z * wb / 2, x, z); if (o) return o; const up = abs(d) * .5; c.x = f.x; c.y += clamp(f.y - c.y, -up, up); c.z = f.z; c.g += (f.g - c.g) * min(1, abs(d) / 2); c.dx = x; c.dz = z; c.rx = f.x - x * wb; c.rz = f.z - z * wb; c.dw = dw; this.file(c); return null; }
  // look along the way ahead for anything in it
  watch(c) {
    const o = this.tmp2 ||= {}, nose = c.l * .2, tight = c.wait > 3, rad = c.w / 2 + (tight ? .06 : .2), reach = min(26, 3.5 + c.v * .8 + c.v * c.v / 4); c.eye = null; c.see = 1e9; c.seeV = 0;
    for (let d = .4; d < reach; d += d < 6 ? 1.2 : 2.2) { this.way(c, nose + d, o, c.dw * exp(-d / 9)); for (const q of this.around(o.x, o.z)) { if (q === c || abs(q.y - o.y) > 2.6) continue; const x = o.x - (q.x + q.rx) / 2, z = o.z - (q.z + q.rz) / 2, u = max(0, abs(x * q.dx + z * q.dz) - q.l / 2), v = max(0, abs(-x * q.dz + z * q.dx) - q.w / 2); if (u * u + v * v > rad * rad) continue; if (q.eye === c && (c.go && !q.go || !!c.go === !!q.go && c.id < q.id)) continue; c.eye = q; c.see = max(0, d - (tight ? .35 : 1)); c.seeV = max(0, q.v * (q.dx * o.dx + q.dz * o.dz)); return; } }
  }
  // ---- lights: 0 green, 1 yellow, 2 red ----
  light(s, f) { const whole = s.main + s.side + 2 * (YELLOW + CLEAR); let t = (this.t + s.off) % whole; const m = s.main; if (t < m) return f ? 2 : 0; if (t < m + YELLOW) return f ? 2 : 1; if (t < m + YELLOW + CLEAR) return 2; t -= m + YELLOW + CLEAR; if (s.n < 2) return 2; return t < s.side ? (f ? 0 : 2) : t < s.side + YELLOW ? (f ? 1 : 2) : 2; }
  // ---- choosing the way ----
  allowed(k, e) { return k === 'bus' ? e.c <= 1 || e.c === 4 : e.c !== 4 && (k === 'jeepney' ? e.c <= 2 : k === 'tricycle' ? e.c >= 2 : true); }
  next(c, e, t, strict) {
    const L = []; let sum = 0; const bike = t === e.L;
    for (let pass = 0; pass < 2 && !L.length; pass++) for (const n of e.b.out) { if (n === e.back || (!pass && !this.allowed(c.k, n))) continue; const d = turnOf(e.h1, n.h0); if (abs(d) > 2.75 && e.b.out.length > 2) continue; let w = [7, 6, 3, 1, c.k === 'bus' ? 30 : .01][n.c] * (abs(d) < .45 ? 3 : 1); if (n.c > e.c + 1) w *= .25; if (n.c === 3 && e.c < 3) w *= .4; if (!bike && e.L > 1) { if ((d > .45 && t > 0) || (d < -.45 && t < e.L - 1)) w *= strict ? .001 : .5; } sum += w; L.push([sum, n, d]); }
    if (!L.length) return e.back ? this.link(e, t, e.back, bike) : null;
    const r = this.random() * sum, [, n, d] = L.find(q => q[0] >= r) || L[L.length - 1]; return this.link(e, t, n, bike, d);
  }
  link(e, t, n, bike, d = 0) { const u = bike ? n.L : n.L === 1 ? 0 : n.r === 0 && n.L === e.L ? t : d > .45 ? 0 : d < -.45 ? n.L - 1 : min(n.L - 1, t); return { e: n, t: u, q: this.curve(e, t, n, u) }; }
  plan(c, far) { let e = c.e, t = c.t, d = c.r.length ? 0 : e.T - c.s; for (const l of c.r) { d += l.e.T; e = l.e; t = l.t; } if (c.r.length) d += c.e.T - c.s; while (d < far && c.r.length < 7) { if (!e.b.out.length) break; const l = this.next(c, e, t, d < 40); if (!l) break; c.r.push(l); e = l.e; t = l.t; d += e.T; } }
  turn(c) { let d = c.e.T - c.e.a1 - c.s; for (const l of c.r) { if (abs(l.q.turn) > .45 && l.q.len) return [d, l.q.turn > 0 ? 1 : -1]; d += l.q.len + l.e.T - l.e.a0 - l.e.a1; } return [1e9, 0]; }
  // ---- giving way ----
  clash(p, q) { if (p === q || p.e === q.e) return false; if (p.n === q.n && p.u === q.u) return true; if (p.hits.has(q.id)) return p.hits.get(q.id); const D = p.bike || q.bike ? 1.4 : 2.4; let hit = false; for (const a of p.pts) { for (const b of q.pts) if (hypot(a[0] - b[0], a[1] - b[1]) < D) { hit = true; break; } if (hit) break; } p.hits.set(q.id, hit); q.hits.set(p.id, hit); return hit; }
  rank(e, q) { return e.c * 3 + (q.uturn ? 4 : q.turn < -.45 ? 1 : 0); }
  may(c, gap) {
    const e = c.e, l = c.r[0], q = l.q, n = e.b;
    if (e.sig) { const g = this.light(e.sig, e.f); if (g === 2 || (g === 1 && gap > c.v * c.v / 7)) return false; }
    const T = l.e.tracks[l.t], z = T[T.length - 1]; if (z && z.v < 1.5 && z.s - z.l * .8 - l.e.a0 < c.l + 1.2 && l.e.T > 12) return false; // keep the junction clear
    if (!n.r) return true;
    for (const o of n.on) if (o.c !== c && this.clash(o.q, q) && !(c.wait > 40 && o.c.v < .2)) return false; // they were in it first
    if (c.wait > 7) return true; // after a while, drivers push in
    const mine = this.rank(e, q);
    for (const i of n.in) { if (i === e || !i.on || (i.sig && this.light(i.sig, i.f))) continue; const a = turnOf(e.h1, i.h1), right = !e.sig && a < -.5 && a > -2.6; for (const T of i.tracks) { const o = T.find(o => !o.go); if (!o || !o.r.length || o.v < 1) continue; const oq = o.r[0].q, R = this.rank(i, oq); if ((R < mine || (R === mine && right)) && i.stop - o.s < o.v * 2.6 + 2 && this.clash(oq, q)) return false; } }
    return true;
  }
  // ---- changing lanes: signal, wait for a safe gap, then steer across ----
  room(c, u) { const T = c.e.tracks[u]; for (const o of T) { const a = (o.s - o.l * .8) - (c.s + c.l * .2), b = (c.s - c.l * .8) - (o.s + o.l * .2); if (a < 0 && b < 0) return false; if (a >= 0 && a < 1.5 + max(0, c.v - o.v) * 1.6 + c.v * .25) return false; if (b >= 0 && b < 1.5 + max(0, o.v - c.v) * 2 + o.v * .5) return false; } return true; }
  lanes(c, dt, ahead, gap, limit) {
    const e = c.e, D = c.turnD, dir = c.turnTo, must = D < 160 && dir ? (dir > 0 ? 0 : e.L - 1) : -1, here = c.s > e.a0 + 3 && (!e.b.r || c.s < e.stop - 14) && !c.go; c.rest -= dt;
    if (c.want >= 0) { c.hold += dt; if (c.want >= e.L || c.want === c.t || !here || c.hold > 9) { c.want = -1; c.rest = 2; } else if (c.hold > 1.4 && c.v > .4 && this.room(c, c.want)) { const w = this.lane(e, c.t), u = c.want; this.take(c); c.dw += w - this.lane(e, u); this.put(c, e, u); c.want = -1; c.rest = 5; c.r = []; this.changes++; return true; } return false; }
    if (c.rest > 0 || !here || abs(c.dw) > .5) return false; c.rest = .7 + this.random() * .6; let u = -1;
    if (must >= 0 && must !== c.t) u = c.t + (must > c.t ? 1 : -1);
    else if (must < 0 || D > 90) { const best = t => { let g = 1e9, v = limit; for (const o of e.tracks[t]) { const a = o.s - c.s; if (a > -2 && a < g) { g = a; v = o.v; } } return g > 45 ? limit : v; };
      if (ahead && gap < 28 && ahead.v < limit * .72) { if (c.t + 1 < e.L && best(c.t + 1) > ahead.v + 1.2) u = c.t + 1; else if (c.t > 0 && best(c.t - 1) > ahead.v + 1.6) u = c.t - 1; }
      else if (c.t > 0 && this.random() < .05 + KIND[c.k][3] * .4 && best(c.t - 1) >= limit * .9) u = c.t - 1; }
    if (u >= 0) { c.want = u; c.hold = 0; } return false;
  }
  // ---- one step ----
  put(c, e, t) { const T = e.tracks[t]; let i = T.length; while (i > 0 && T[i - 1].s < c.s) i--; T.splice(i, 0, c); c.e = e; c.t = t; }
  take(c) { const T = c.e.tracks[c.t], i = T.indexOf(c); if (i >= 0) T.splice(i, 1); }
  leave(c) { if (c.in) { const O = c.in.on, i = O.findIndex(o => o.c === c); if (i >= 0) O.splice(i, 1); c.in = null; } }
  drop(c) { this.take(c); this.leave(c); this.unfile(c); c.dead = true; }
  drive(c, i, dt) {
    const e = c.e, T = e.tracks[c.t], ahead = i > 0 ? T[i - 1] : null, lv = this.live ? this.live(e) : null, nose = c.l * .2, K = KIND[c.k];
    const legal = (c.k === 'bus' || c.k === 'jeepney' ? HEAVY : KMH)[e.c] / 3.6, vmax = min(legal, lv ? max(1.5, lv.speed) : legal * mix(1, .8, this.level)) * c.f;
    this.plan(c, 40 + c.v * 6); [c.turnD, c.turnTo] = this.turn(c);
    let free = vmax, gap = 1e9, lead = 0, held = false; const slow = (d, v) => { free = min(free, sqrt(v * v + 2 * 1.5 * max(0, d))); };
    if (ahead) { gap = ahead.s - ahead.l * .8 - c.s - nose; lead = ahead.v; }
    if (this.lanes(c, dt, ahead, gap, vmax)) return;
    // too late for the lane this turn needs: take another way
    if (c.turnTo && c.fixed !== e && e.b.r && c.s > e.stop - 24 && c.t < e.L && e.L > 1 && c.r.length && c.r[0].q.turn * c.turnTo > .45 && c.t !== (c.turnTo > 0 ? 0 : e.L - 1)) { c.fixed = e; c.r = []; this.plan(c, 40 + c.v * 6); }
    if (!c.go && c.r.length && (!ahead || ahead.go)) { const d = e.stop - c.s - nose, minor = !e.sig && e.b.r && e.c > 1 && e.b.in.some(o => o.c < e.c && o.c < 2); if (minor) slow(d, 2.2); // walking pace before a through road (s42d)
      if (d < c.v * c.v / 3.6 + 9) { if (this.may(c, d)) { if (d < 1.5 + c.v * .5) { this.leave(c); c.go = c.r[0].q; c.in = e.b; c.clear = 1e9; e.b.on.push({ c, q: c.go }); } } else { held = true; if (d < gap) { gap = max(.31, d + 1.2); lead = 0; } } } }
    if (c.r.length) slow(e.T - e.a1 - c.s, c.r[0].q.v); if (!c.r.length && e.T - c.s < gap) { gap = e.T - c.s; lead = 0; }
    if (!ahead && !held) { let d = e.T - e.a1 - c.s; for (const l of c.r) { d += l.q.len; const L = l.e.tracks[l.t], z = L[L.length - 1]; if (z && z !== c) { const g = d + z.s - l.e.a0 - z.l * .8 - nose; if (g < gap) { gap = g; lead = z.v; } break; } const st = d + l.e.stop - l.e.a0 - nose; if (l.e.sig && this.light(l.e.sig, l.e.f) && st + 1.2 < gap) { gap = st + 1.2; lead = 0; break; } d += l.e.T - l.e.a0 - l.e.a1; if (d > 30 + c.v * 5) break; } }
    if (c.n % (dt > .06 ? 2 : 4) === 0) this.watch(c); if (c.see < gap) { gap = c.see + 1; lead = c.seeV; }
    if (c.halt > 0) { c.halt -= dt; free = 0; } // a jeepney or bus picking up passengers at the kerb
    else if (c.t === 0 && (c.k === 'jeepney' || c.k === 'bus') && e.c < 4 && e.T > 45 && c.s > 15 && c.s < e.T - 30 && this.random() < dt * .012) c.halt = 3 + this.random() * 7;
    const bike = c.k === 'motorcycle', s0 = c.wait > 3 && c.eye ? .5 : bike ? 1 : 1.6, want = s0 + max(0, c.v * (bike ? .85 : 1.2) + c.v * (c.v - lead) / (2 * sqrt(K[1] * 2.2)));
    let a = free < .05 ? -2.2 : c.v > free ? max(-2.6, (free - c.v) * 1.5) : K[1] * (1 - (c.v / free) ** 4); if (gap < 1e8) a = min(a, K[1] * (1 - (want / max(.25, gap)) ** 2)); a = clamp(a, -7.5, min(K[1], c.a + 3 * dt)); // pull away gently
    c.v = max(0, c.v + a * dt); c.a = max(-1, a); if (gap < .3) c.v = 0; c.brake = a < -.6 || c.v < .3; let ds = min(c.v * dt, max(0, gap - .25));
    // steering back to the middle of the lane, no faster than a driver would
    const vw = clamp(-c.dw * .8, -min(1.35, c.v * .2), min(1.35, c.v * .2)); c.vw += clamp(vw - c.vw, -1.3 * dt, 1.3 * dt); if (c.v < .05) c.vw = 0; let dw = c.dw + c.vw * dt; if (c.dw * dw < 0) { dw = 0; c.vw = 0; }
    // two drivers nose to nose: one of them backs up a little to let the other through
    if (c.wait > 5 && !(c.back > 0) && c.eye && !c.eye.dead && c.eye.wait > 3 && this.random() < dt * (c.eye.eye === c && c.id > c.eye.id ? .8 : .12)) c.back = 1.5 + this.random() * 2.5;
    if (c.back > 0) { const d = .9 * dt; c.back -= d; c.v = 0; c.vw = 0; if (c.s - d < (c.go ? 0 : e.a0) || c.n % 2 && this.backed(c) || this.roll(c, -d, c.dw)) c.back = 0; else { c.s -= d; if (c.back <= 0) c.wait = 0; } if (c.back <= 0) { c.back = 0; c.halt = 1 + this.random() * 2; } c.brake = true; return; }
    if (c.block && c.n % 5) ds = 0; // blocked: try again a few times a second
    if (ds > 0) { let hit = this.roll(c, ds, dw); if (hit && dw !== c.dw) hit = this.roll(c, ds, c.dw) ; if (hit && c.wait > 2) for (const j of [.12, -.12, .3, -.3]) if (abs(c.dw + j) < 1.7 && !(hit = this.roll(c, min(ds, .06), c.dw + j))) { ds = min(ds, .06); break; } if (hit) { ds = 0; c.v = 0; c.vw = 0; c.eye = hit; this.bumps++; } c.block = !!hit; }
    c.s += ds; c.see -= ds; c.wait = c.v < .3 || ds < .004 ? c.wait + dt : max(0, c.wait - dt * 3); if (c.in && c.clear < 1e8 && (c.clear -= ds) < 0) this.leave(c);
    // signal lights: 30 m before a turn, and for the whole of a lane change
    c.ind = c.want >= 0 ? (c.want > c.t ? -1 : 1) : abs(c.dw) > .7 && c.rest > 0 ? (c.dw > 0 ? -1 : 1) : c.go && abs(c.go.turn) > .45 ? (c.go.turn > 0 ? 1 : -1) : c.turnD < SIGNAL ? c.turnTo : 0;
    // on to the next road
    if (c.r.length) { const l = c.r[0], past = c.s - (e.T - e.a1) - l.q.len; if (past >= 0) { const w = l.q.len ? 0 : this.lane(e, c.t) - this.lane(l.e, l.t); if (!l.e.on) return this.drop(c); this.take(c); if (c.go) { c.go = null; c.clear = c.l * .8; } c.r.shift(); c.s = l.e.a0 + past; c.dw += w; if (c.want >= 0) c.want += l.t - c.t; this.put(c, l.e, l.t); } }
    else if (c.s > e.T - 1) { this.drop(c); if (e.b.out.length) this.gone++; }
    if (c.wait > 25 && !c.go && c.r.length > 0 && e.b.out.length > 2 && !e.sig && this.random() < dt * .1) c.r = [];
  }
  // ---- how many, and where ----
  // vehicles of a kind that belong on this road, from the count for all of Metro Manila
  share(e, k) { const w = WHERE[k], q = this.live && this.live(e); return this.count[k] * e.T * e.L * w[e.c] / this.whole[k] * (q ? clamp(q.level / max(.1, this.level), .3, 3) : 1); }
  plans() { // totals for the roads that are alive, and a table per kind for picking a road at random
    this.whole = {}; for (const k of COUNTED) this.whole[k] = WHERE[k].reduce((a, w, c) => a + w * this.metres[c], 0); let all = 0; this.table = {};
    for (const k of COUNTED) { let n = 0; this.table[k] = this.active.map(e => n += this.share(e, k)); this.goals[k] = n; all += n; }
    this.thin = max(1, all / this.limit); this.goal = all / this.thin; for (const k of COUNTED) this.goals[k] /= this.thin; }
  pick(k) { const A = this.table[k], r = this.random() * A[A.length - 1]; let lo = 0, hi = A.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; A[m] > r ? hi = m : lo = m + 1; } return this.active[lo]; }
  tally() { const n = {}; for (const k of COUNTED) n[k] = 0; for (const c of this.cars) if (!c.dead) n[counted(c)]++; return n; }
  // after the count is changed by hand: add or take away at once, also in view
  recount(count) { this.count = count; if (!this.active.length) return; this.plans(); const n = this.tally(), L = this.cars.filter(c => !c.dead); for (let i = L.length; i > 1;) { const j = floor(this.random() * i--); [L[i], L[j]] = [L[j], L[i]]; } for (const c of L) { const k = counted(c); if (n[k] > this.goals[k]) { this.drop(c); n[k]--; } }
    for (const k of COUNTED) for (let t = (this.goals[k] - n[k]) * 4; t > 0 && n[k] < this.goals[k]; t--) { const e = this.pick(k); if (this.spawn(e, e.a0 + this.random() * (e.stop - e.a0), k)) n[k]++; } this.cars = this.cars.filter(c => !c.dead); }
  spawn(e, s, k) {
    if (k === 'car' && this.random() < .22) k = 'van';
    const l = this.lengths[k], t = k === 'motorcycle' ? e.L : k === 'jeepney' || k === 'tricycle' ? 0 : floor(this.random() * e.L), T = e.tracks[t]; if (s < e.a0 + l * .8 || s > e.stop - l * .2 - 1 || T.some(o => abs(o.s - s) < (o.l + l) / 2 + 2.5)) return null;
    const p = this.at(e, s, this.lane(e, t), {}), wb = l * .6, c = { id: this.nid++, k, l, w: KIND[k][0], s, v: KMH[e.c] / 12, a: 0, f: KIND[k][2] * (.86 + this.random() * .14), dw: 0, vw: 0, x: p.x, y: p.y, z: p.z, g: p.g, dx: p.dx, dz: p.dz, rx: p.x - p.dx * wb, rz: p.z - p.dz * wb, r: [], go: null, in: null, clear: 0, want: -1, hold: 0, rest: 1 + this.random() * 4, wait: 0, halt: 0, see: 1e9, seeV: 0, eye: null, ind: 0, tint: this.random(), brake: false, block: false, cell: -1, lag: 0, n: this.nid };
    if (this.hits(c, (c.x + c.rx) / 2, c.y, (c.z + c.rz) / 2, c.dx, c.dz, .4)) return null;
    this.put(c, e, t); this.file(c); this.cars.push(c); this.born++; return c;
  }
  fill(e) { for (const k of COUNTED) for (let n = floor(this.share(e, k) / this.thin + this.random()); n > 0; n--) for (let i = 0; i < 3 && !this.spawn(e, e.a0 + this.random() * (e.stop - e.a0), k); i++); }
  look(x, h, z) { // which roads are near enough to be alive
    const R = this.radius, act = []; for (const e of this.edges.values()) { const b = e.bb, d = hypot(max(b[0] - x, 0, x - b[1]), h, max(b[2] - z, 0, z - b[3])), on = d < R * (e.on ? 1.12 : 1); e.d = d; if (on) act.push(e); if (on !== e.on) { e.on = on; if (!on) for (const T of e.tracks) while (T.length) this.drop(T[0]); else e.fresh = true; } }
    this.active = act; this.plans();
    for (const e of act) if (e.fresh) { e.fresh = false; this.fill(e); }
  }
  step(dt, x, h, z) {
    this.t += dt; if (this.tick++ % 20 === 0) this.look(x, h, z);
    for (const e of this.active) for (const T of e.tracks) for (let i = 0; i < T.length; i++) { const c = T[i]; if (c.seen !== this.tick) { c.seen = this.tick; c.lag += dt; const far = (c.x - x) ** 2 + (c.z - z) ** 2 + h * h, every = far < 160000 ? 1 : far < 810000 ? 2 : 3; if ((this.tick + c.id) % every) continue; /* far ones move in bigger, rarer steps */ const d = c.lag; c.lag = 0; c.n++; this.drive(c, i, d); if (T[i] !== c) i--; } }
    if (this.tick % 10 || !this.active.length) return; this.cars = this.cars.filter(c => !c.dead); const n = this.tally(), G = this.goals, o = {}, N = this.cars.length;
    // arrivals and departures happen only out of sight
    for (const k of COUNTED) for (let i = 0; i < 10 && n[k] < G[k] * .98; i++) { const e = this.pick(k), s = e.a0 + this.random() * (e.stop - e.a0); this.at(e, s, 0, o); if (!(this.shown(e, s) && this.seen(o.x, o.y, o.z)) && this.spawn(e, s, k)) n[k]++; }
    for (let i = 0; i < 16 && N; i++) { const c = this.cars[floor(this.random() * N)], k = counted(c); if (c.dead || !(n[k] > G[k] * 1.05 + 1 || c.wait > 100)) continue; this.place(c, o); if (!this.seen(o.x, o.y, o.z)) { this.drop(c); n[k]--; } }
  }
}
