// Traffic: vehicles that follow connected roads and Philippine road rules, with solid bodies that never pass through
// each other. No drawing here (main.js draws), so it can also be tested on its own.
//
// Rules taken from Republic Act 4136, the Land Transportation and Traffic Code:
//   s35 speed limits (EDSA and the other big roads: 60 km/h, an MMDA rule)   s37 keep right, pass on the left
//   s39 passing on the right is allowed where one direction has two or more lanes   s41 no passing at intersections
//   s42 yield to the vehicle on your right, and to those already in the intersection   s43 yield to a through road
//   s42c yield to people on a crosswalk; here to anyone on the road   s44 signal before turning or changing lanes   s45 turn right from the right lane, left from the left lane
import { tooDeep } from '../weather/flood.js';
import { abs, atan2, clamp, exp, floor, hypot, max, min, mix, sqrt } from '../core/maths.js';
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
const counted = c => c.k === 'van' || c.k === 'truck' ? 'car' : c.k; // vans and trucks are part of the cars
const SERVICE = .004; // fire, garbage and tow trucks among the cars: estimated
const TRUCK = [.07, .05, .012, 0, 0]; // how many of them are trucks, by size of road: estimated
const DWELL = { bus: [9, 12], jeepney: [5, 9] }, CALLS = { bus: .7, jeepney: .4 }; // seconds at a stop, at least and on top; how many stops they serve: estimated
const KMH = [60, 40, 30, 20, 50], HEAVY = [50, 30, 30, 20, 50];
// how each kind drives: width, quickest pull-away (m/s2), share of the limit it likes, how much it keeps to the right
const KIND = { car: [1.82, 1.7, .96, .1], van: [1.95, 1.5, .93, .15], jeepney: [2.02, 1.1, .9, .6], bus: [2.52, .9, .95, .5], tricycle: [1.96, 1.1, .8, 1], truck: [2.3, .7, .88, .4], motorcycle: [.75, 2.4, 1, 0] };
const turnOf = (a, b) => atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz); // plus is right, minus is left
// do two upright boxes touch? (x, z, heading, half length, half width)
export function touch(ax, az, adx, adz, al, aw, bx, bz, bdx, bdz, bl, bw) { const x = bx - ax, z = bz - az, c = abs(adx * bdx + adz * bdz), s = abs(adx * bdz - adz * bdx); return abs(x * adx + z * adz) < al + bl * c + bw * s && abs(x * -adz + z * adx) < aw + bl * s + bw * c && abs(x * bdx + z * bdz) < bl + al * c + aw * s && abs(x * -bdz + z * bdx) < bw + al * s + aw * c; }

export class Traffic {
  constructor({ fleet = null, lengths, radius = 1000, limit = 2600, metres = [1, 1, 1, 1, 1], count = estimate(.8), lines = null, all = true, random = Math.random, seen = () => false }) {
    Object.assign(this, { fleet, lengths, radius, limit, all, metres, count, random, seen, edges: new Map(), nodes: new Map(), signals: new Map(), grid: Array.from({ length: 65536 }, () => []), near: [], active: [], cars: [], level: .5, live: null, goals: {}, wet: null, thin: 1, t: 0, tick: 0, gone: 0, born: 0, changes: 0, bumps: 0, nid: 0, trips: [], routes: null, rules: {}, still: [], loads: [] });
    if (lines) this.learn(lines);
  }
  // ---- routes of buses and jeepneys, and roads closed to some vehicles (metro/routes.json, made by tools/routes.py) ----
  learn({ ways, lines, bans, whole, stops }) {
    this.wayNo = new Map(ways.map((w, i) => [w, i])); this.closed = {}; for (const k in bans) this.closed[k] = new Set(bans[k]); this.served = whole; this.stopsOf = stops || {}; this.along = new Map(); // road and direction -> [route, place in it]
    this.routes = lines.map(([kind, ref, name, ...K], i) => { const R = { i, kind, ref, name, at: new Map(), K }; K.forEach((k, j) => { if (R.at.has(k)) { R.at.get(k).push(j); return; } R.at.set(k, [j]); if (!this.along.has(k)) this.along.set(k, []); this.along.get(k).push(R); }); return R; });
  }
  // may this vehicle use this road? c: a vehicle, or { k } for any of its kind. Motorcycles from 400 cc (big) may use the expressways
  // closed right now, or under too much water for this kind. wet(e): metres of water on a road, set by main.js
  barred(c, e) { return !!(this.live && this.live(e)?.closed || this.wet && tooDeep(c.k, this.wet(e))); }
  // water came or went: those on flooded roads leave, everyone else thinks again about the way
  flooded() { this.trips = []; for (const c of this.cars) if (!c.dead) { if (c.go && c.r.length && this.barred(c, c.r[0].e)) { this.drop(c); continue; } c.trip = null; c.r.length = min(c.r.length, c.go ? 1 : 0); } this.obey(); this.recount(this.count); }
  can(c, e) {
    if (this.barred(c, e)) return false; const k = c.k === 'van' || c.free ? 'car' : c.k; if (k === 'truck') return e.c < 3 && !(e.shut & 28) && !(this.rules.truck && e.c < 2 && !(e.shut & 1)); if (this.routes && (k === 'bus' || k === 'jeepney')) return !!e.lines?.[k]; if (e.c === 4) return k === 'bus'; if (k === 'bus') return e.c <= 1; if (k === 'jeepney') return e.c <= 2;
    return !e.shut || !(k === 'motorcycle' ? (e.shut & 1 && !c.big) || e.shut & 4 : k === 'tricycle' ? e.shut & 6 : e.shut & 4);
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
      const e = { id, a: N[a], b: N[b], c, L, o: o / 10, w: w / 10, sig: s < 0 ? null : S[s], f, P, C, T, in0: in0 > 3 ? in0 / 10 : -1e9, in1: in1 / 10 < T - .4 ? in1 / 10 : 1e9, conn: new Map(), nb: max(1, L - 1), fits: new Map(), tracks: Array.from({ length: L + max(1, L - 1) }, () => []), on: false, back: null };
      const [way, , way_] = id.split('.'), no = this.wayNo?.get(+way); e.key = -1; if (no !== undefined) { e.key = no * 2 + +way_; const Z = this.closed; e.shut = (Z.motorcycle.has(no) ? 1 : 0) | (Z.tricycle.has(no) ? 2 : 0) | (Z.car.has(no) ? 4 : 0) | (Z.private.has(no) ? 8 : 0) | (Z.truck?.has(no) ? 16 : 0); for (const R of this.along.get(e.key) || []) ((e.lines ||= {})[R.kind] ||= []).push(R); }
      e.a0 = min(e.a.r, T * .45); e.a1 = min(e.b.r, T * .45); e.stop = T - max(e.a1, min(stop / 10, T * .5));
      // where buses and jeepneys pick up: mapped stops, and for jeepneys also just past a corner
      e.halts = (this.stopsOf?.[id] || []).map(s => ({ s, bus: true })); if (e.lines?.jeepney && e.c < 3 && T > 70 && e.a.r > 2 && !e.halts.some(h => h.s < 50)) e.halts.push({ s: e.a0 + 22, bus: false }); e.halts = e.halts.filter(h => h.s > e.a0 + 9 && h.s < e.stop - 9).sort((a, b) => a.s - b.s);
      const g = (i, j) => { const l = hypot(P[j][0] - P[i][0], P[j][2] - P[i][2]) || 1; return { dx: (P[j][0] - P[i][0]) / l, dz: (P[j][2] - P[i][2]) / l }; }; e.h0 = g(0, 1); e.h1 = g(P.length - 2, P.length - 1);
      let X0 = 1e9, X1 = -1e9, Z0 = 1e9, Z1 = -1e9; for (const p of P) { X0 = min(X0, p[0]); X1 = max(X1, p[0]); Z0 = min(Z0, p[2]); Z1 = max(Z1, p[2]); } e.bb = [X0, X1, Z0, Z1];
      this.edges.set(id, e); e.a.out.push(e); e.b.in.push(e); e.a.ver = (e.a.ver || 0) + 1; e.b.ver = (e.b.ver || 0) + 1;
      const r = this.edges.get(id.slice(0, -1) + (id.endsWith('0') ? 1 : 0)); if (r) { e.back = r; r.back = e; }
    }
  }
  // lane 0 is the kerb lane; the tracks after the lanes are for motorcycles, which ride between lanes or along the edge
  lane(e, t) { if (t < e.L) return e.o - (t - (e.L - 1) / 2) * LANE - (e.L === 1 && e.o ? .28 : 0); return e.L > 1 ? e.o - (t - e.L + 1 - e.L / 2) * LANE : e.w / 2 - .42; }
  // which lanes of e lead into n, and which lane of n each of them becomes. Traffic that joins from the left stays on the
  // left, traffic from the right stays on the right, and a fork is taken from the lanes on its own side.
  fit(e, n) {
    const v = e.b.ver, k = e.fits.get(n.id); if (k && k.v === v) return k; const d = turnOf(e.h1, n.h0), out = e.b.out.filter(o => o !== e.back), into = e.b.in.filter(o => o !== n.back), f = { v, lo: 0, hi: e.L - 1, by: 0 }; e.fits.set(n.id, f); const extra = e.L - n.L;
    if (n === e.back) { f.lo = e.L - 1; f.by = extra; return f; } let on = n, from = e; for (const o of out) if (abs(turnOf(e.h1, o.h0)) < abs(turnOf(e.h1, on.h0))) on = o; for (const i of into) if (abs(turnOf(i.h1, n.h0)) < abs(turnOf(from.h1, n.h0))) from = i;
    if (abs(d) > .45 && (out.length > 1 || into.length > 1)) { const m = min(e.L > 2 ? 2 : 1, n.L); if (d > 0) f.hi = m - 1; else { f.lo = e.L - m; f.by = extra; } }
    else if (on !== n) { if (d > turnOf(e.h1, on.h0)) f.hi = min(e.L, n.L) - 1; else { f.lo = max(0, extra); f.by = extra; } }
    else if (from !== e) f.by = d > turnOf(from.h1, n.h0) ? 0 : extra;
    else { const right = extra > 0 ? out.some(o => o !== n && abs(turnOf(e.h1, o.h0)) < 1 && turnOf(e.h1, o.h0) > d) : into.some(i => i !== e && abs(turnOf(i.h1, n.h0)) < 1 && turnOf(i.h1, n.h0) > d), left = extra > 0 ? out.some(o => o !== n && abs(turnOf(e.h1, o.h0)) < 1 && turnOf(e.h1, o.h0) < d) : into.some(i => i !== e && abs(turnOf(i.h1, n.h0)) < 1 && turnOf(i.h1, n.h0) < d); f.by = right === left ? floor(extra / 2) : right ? extra : 0; if (extra > 0) { f.lo = f.by; f.hi = f.by + n.L - 1; } }
    return f;
  }
  // how far this lane is from one that leads into n: 0 when it does, plus when the driver has to move left
  off(e, t, n) { const f = this.fit(e, n), bike = t >= e.L, k = bike ? t - e.L : t, hi = bike ? max(f.lo, f.hi - 1) : f.hi, lo = min(bike ? e.nb - 1 : e.L - 1, f.lo); return k < lo ? lo - k : k > hi ? hi - k : 0; }
  // sideways directions, blended at bends so a lane stays one smooth line, also from one piece of road to the next
  sides(e) { const v = e.a.ver * 1000 + e.b.ver; if (e.nv === v) return e.N; e.nv = v; const P = e.P, h = (a, b) => { const l = hypot(b[0] - a[0], b[2] - a[2]) || 1; return [(b[0] - a[0]) / l, (b[2] - a[2]) / l]; }, H = []; for (let i = 1; i < P.length; i++) H.push(h(P[i - 1], P[i])); const one = L => { const q = L.filter(o => o !== e.back); return q.length === 1 ? q[0] : null; }, p = !e.a.r && one(e.a.in), n = !e.b.r && one(e.b.out); e.N = P.map((_, i) => { const a = i ? H[i - 1] : p ? [p.h1.dx, p.h1.dz] : H[0], b = i < H.length ? H[i] : n ? [n.h0.dx, n.h0.dz] : a, x = a[0] + b[0], z = a[1] + b[1], l = hypot(x, z); return l < .3 ? [-b[1], b[0]] : [-z / l, x / l]; }); return e.N; }
  at(e, s, w, o) { const { C, P } = e, N = this.sides(e); s = clamp(s, 0, e.T - .001); let lo = 0, hi = C.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; C[m] <= s ? lo = m : hi = m; } const a = P[lo], b = P[hi], l = C[hi] - C[lo] || 1, f = (s - C[lo]) / l; o.dx = (b[0] - a[0]) / l; o.dz = (b[2] - a[2]) / l; o.g = (b[1] - a[1]) / l; o.x = mix(a[0], b[0], f) + mix(N[lo][0], N[hi][0], f) * w; o.y = mix(a[1], b[1], f); o.z = mix(a[2], b[2], f) + mix(N[lo][1], N[hi][1], f) * w; return o; }
  // the curve through a junction, from one lane to another
  curve(e, t, n, u) {
    const k = n.id + '|' + t + '|' + u; let q = e.conn.get(k); if (q) return q;
    const a = this.at(e, e.T - e.a1, this.lane(e, t), {}), b = this.at(n, n.a0, this.lane(n, u), {}), d = hypot(b.x - a.x, b.z - a.z), turn = turnOf(e.h1, n.h0), uturn = n === e.back, h = uturn ? max(4, d * .8) : d * (.34 + .06 * min(1, abs(turn)));
    const X = [a.x, a.x + a.dx * h, b.x - b.dx * h, b.x], Z = [a.z, a.z + a.dz * h, b.z - b.dz * h, b.z], bez = (P, v) => { const w = 1 - v; return w * w * w * P[0] + 3 * w * w * v * P[1] + 3 * w * v * v * P[2] + v * v * v * P[3]; };
    q = { bike: t >= e.L, id: e.id + '|' + k, a, b, X, Z, bez, turn, uturn, e, n, u, pts: [], C: [0], len: 0, hits: new Map(), v: uturn ? 2.6 : abs(turn) < .35 ? 99 : abs(turn) < .9 ? 8 : max(3.6, min(6, d * .45)) };
    if (e.a1 + n.a0 > .05 || uturn) { for (let i = 0; i <= 10; i++) q.pts.push([bez(X, i / 10), bez(Z, i / 10)]); for (let i = 1; i <= 10; i++) { q.len += hypot(q.pts[i][0] - q.pts[i - 1][0], q.pts[i][1] - q.pts[i - 1][1]); q.C.push(q.len); } let k = 0; for (let i = 1; i < 10; i++) { const [p, m, n] = [q.pts[i - 1], q.pts[i], q.pts[i + 1]], x = m[0] - p[0], z = m[1] - p[1], X = n[0] - m[0], Z = n[1] - m[1]; k = max(k, abs(atan2(x * Z - z * X, x * X + z * Z)) / ((hypot(x, z) + hypot(X, Z)) / 2 || 1)); } q.v = min(q.v, max(2.4, sqrt(3 / max(k, 1e-3)))); /* slower the tighter the bend */ } else q.pts.push([a.x, a.z]);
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
  hits(c, x, y, z, dx, dz, pad = 0) { for (const o of this.around(x, z)) { if (o === c || abs(o.y - y) > 2.6) continue; const ox = (o.x + o.rx) / 2, oz = (o.z + o.rz) / 2, R = (c.l + o.l) / 2 + 2; if ((ox - x) ** 2 + (oz - z) ** 2 < R * R && touch(x, z, dx, dz, c.l / 2 + pad, c.w / 2 + pad * .4, ox, oz, o.dx, o.dz, o.l / 2 + (o.k === 'person' ? .08 : 0), o.w / 2 + (o.k === 'person' ? .08 : 0))) return o; } return null; }
  backed(c) { return this.hits(c, (c.x + c.rx) / 2 - c.dx * .6, c.y, (c.z + c.rz) / 2 - c.dz * .6, c.dx, c.dz); }
  // try to roll d metres with sideways offset dw; the rear wheels are pulled along. Nothing moves if it would touch.
  roll(c, d, dw) { const f = this.way(c, d, this.tmp ||= {}, dw), wb = c.l * .6; let x = f.x - c.rx, z = f.z - c.rz; const l = hypot(x, z) || 1; x /= l; z /= l; const o = this.hits(c, f.x - x * wb / 2, f.y, f.z - z * wb / 2, x, z); if (o) return o; const up = abs(d) * .5; c.x = f.x; c.y += clamp(f.y - c.y, -up, up); c.z = f.z; c.g += (f.g - c.g) * min(1, abs(d) / 2); c.dx = x; c.dz = z; c.rx = f.x - x * wb; c.rz = f.z - z * wb; c.dw = dw; this.file(c); return null; }
  // look along the way ahead for anything in it
  watch(c) {
    const o = this.tmp2 ||= {}, nose = c.l * .2, tight = c.wait > 3, rad = c.w / 2 + (tight ? .06 : .2), reach = min(26, 3.5 + c.v * .8 + c.v * c.v / 4), K = c.path, mine = 2 + c.v * .7 + c.v * c.v / 5; let kn = 0; c.eye = null; c.to = null; c.see = 1e9; c.seeV = 0;
    for (let d = .4; d < reach; d += d < 6 ? 1.2 : 2.2) { this.way(c, nose + d, o, c.aim + (c.dw - c.aim) * exp(-d / 9)); if (d < mine && kn < 21) { K[kn++] = o.x; K[kn++] = o.z; K[kn++] = d; } c.pn = kn; for (const q of this.around(o.x, o.z)) { if (q === c || abs(q.y - o.y) > 2.6) continue;
      // two ways that run together: whoever is nearer to that spot goes first, the other waits before it
      if (q.pn && !(q.e === c.e && !q.go && !c.go) && q.to !== c && c.wait < 12 && !(c.first > this.t)) { const near = (c.w + q.w) / 2 + (c.w < 1 || q.w < 1 ? 0 : .2), P = q.path; for (let i = 0; i < q.pn; i += 3) if ((P[i] - o.x) ** 2 + (P[i + 1] - o.z) ** 2 < near * near) { const lead = d - P[i + 2]; if (lead > .8 || (lead > -.8 && c.id > q.id)) { c.to = q; c.eye = q; c.see = max(0, d - 1.6); c.seeV = max(0, q.v * (q.dx * o.dx + q.dz * o.dz)); c.pn = kn = max(0, kn - 3); return; } break; } }
      const x = o.x - (q.x + q.rx) / 2, z = o.z - (q.z + q.rz) / 2, u = max(0, abs(x * q.dx + z * q.dz) - q.l / 2), v = max(0, abs(-x * q.dz + z * q.dx) - q.w / 2); if (u * u + v * v > rad * rad) continue; if (q.eye === c && (c.go && !q.go || !!c.go === !!q.go && c.id < q.id)) continue; if (q.k === 'person' && !q.cross && c.k === 'motorcycle' && c.aim === 0) { c.aim = -.8; c.swerve = 1.6; } /* ride around someone walking at the edge */ c.eye = q; c.see = max(0, d - (tight ? .35 : 1)); c.seeV = max(0, q.v * (q.dx * o.dx + q.dz * o.dz)); return; } }
  }
  // ---- lights: 0 green, 1 yellow, 2 red ----
  light(s, f, later = 0) { const whole = s.main + s.side + 2 * (YELLOW + CLEAR); let t = (this.t + later + s.off) % whole; const m = s.main; if (t < m) return f ? 2 : 0; if (t < m + YELLOW) return f ? 2 : 1; if (t < m + YELLOW + CLEAR) return 2; t -= m + YELLOW + CLEAR; if (s.n < 2) return 2; return t < s.side ? (f ? 0 : 2) : t < s.side + YELLOW ? (f ? 1 : 2) : 2; }
  // ---- choosing the way ----
  // Buses and jeepneys follow their route. Everyone else is on the way to somewhere: a trip is a place, with the driving time to it
  // from every junction around, and at each junction drivers take a road that brings them closer. So nobody drives in circles.
  journey(g) { // worked out backwards from the end of the trip
    const A = this.active; if (!A.length) return null; let to = null; for (let i = 0; i < 12; i++) { const e = A[floor(this.random() * A.length)]; if (this.can({ k: g }, e) && !(e.shut & 8) && e.b.in.length && this.random() < [1, 1, .8, .3, 0][e.c] && (!to || e.d > to.d)) { to = e; if (i > 3) break; } } if (!to) return null;
    const slowed = e => { if (!e.on) return 0; let n = 0; for (const T of e.tracks) for (const c of T) if (c.v < 1.5) n += c.wait > 8 ? 2 : 1; return n * 3 / e.L; }; // drivers know where the queues are, and avoid them
    const D = new Map([[to.b, 0]]), H = [[0, to.b]], R2 = (this.radius * 1.6) ** 2, [cx, cz] = this.eyeAt || [to.b.x, to.b.z], pop = () => { const top = H[0], l = H.pop(); if (H.length) { let i = 0; for (;;) { let j = i * 2 + 1; if (j >= H.length) break; if (j + 1 < H.length && H[j + 1][0] < H[j][0]) j++; if (H[j][0] >= l[0]) break; H[i] = H[j]; i = j; } H[i] = l; } return top; };
    while (H.length) { const [d, n] = pop(); if (d > D.get(n)) continue; for (const e of n.in) { if (!this.can({ k: g }, e)) continue; const m = e.a; if ((m.x - cx) ** 2 + (m.z - cz) ** 2 > R2) continue; const v = d + e.T / (KMH[e.c] / 3.6 * .8) * (e.c === 3 ? 1.5 : 1) * (e.shut & 8 ? 4 : 1) + (m.r ? 4 : 0) + slowed(e); if (v < (D.get(m) ?? 1e9)) { D.set(m, v); let i = H.length; H.push(null); while (i) { const p = (i - 1) >> 1; if (H[p][0] <= v) break; H[i] = H[p]; i = p; } H[i] = [v, m]; } } }
    return { g, to: to.b, D, x: cx, z: cz, t: this.t };
  }
  trip(c, e) { // a trip that goes on from the end of this road, not back
    const g = c.k === 'van' ? 'car' : c.k; let best = null; const L = this.trips.filter(q => q.g === g); if (L.length < 5) { const q = this.journey(g); if (q) { this.trips.push(q); L.push(q); } }
    for (let i = 0; i < 7 && L.length; i++) { const q = L[floor(this.random() * L.length)], d = q.D.get(e.b); if (!d || d < 8) continue; best ||= q; if (e.b.out.some(n => n !== e.back && this.can(c, n) && q.D.get(n.b) < d)) return q; } return best;
  }
  // the way back to the nearest road that a route of this kind serves, best of all the route's own number
  rejoin(c, out) {
    let best = null, cost = 1e9; const seen = new Set(), H = out.filter(n => n.c <= 2 || n.c === 4 && c.k === 'bus').map(n => [n.T, n, n]);
    for (let i = 0; i < 40 && H.length; i++) { let m = 0; for (let j = 1; j < H.length; j++) if (H[j][0] < H[m][0]) m = j; const [d, n, first] = H.splice(m, 1)[0]; if (seen.has(n) || d > 900) continue; seen.add(n); const R = n.lines?.[c.k]; if (R) { const v = d + (c.line?.ref && R.some(r => r.ref === c.line.ref) ? 0 : 600); if (v < cost) { cost = v; best = first; } if (v < 600) break; continue; } for (const o of n.b.out) if (o !== n.back && (o.c <= 2 || o.c === 4 && c.k === 'bus')) H.push([d + o.T, o, first]); }
    return best;
  }
  next(c, e, t, strict) {
    const bus = c.k === 'bus' || c.k === 'jeepney', ways = e.b.out.filter(n => n !== e.back && !(abs(turnOf(e.h1, n.h0)) > 2.75 && e.b.out.length > 2)), open = this.live || this.wet ? ways.filter(n => !this.barred(c, n)) : ways, out = open.length ? open : ways; if (!open.length && ways.length && e.back && !this.barred(c, e.back)) return this.link(e, t, e.back); if (!open.length && this.wet && ways.length) return null; let good = null; // not into a road that is closed right now, unless there is no other way
    if (bus && this.routes) { // the next road of the route; at its end another route from here, first of all the same one back
      const from = c.line?.at.get(e.key), after = from ? min(...from.filter(j => j >= (c.leg || 0) - 1), 1e9) : -1, leg = n => { const L = c.line?.at.get(n.key); if (!L) return 1e9; const j = L.find(j => j >= (after < 1e9 ? after : 0)); return j === undefined ? 1e9 : j; };
      let j = 1e9; for (const n of out) j = min(j, leg(n)); if (j < 1e9) { good = out.filter(n => leg(n) === j); if (after >= 0 && after < 1e9) c.leg = after; }
      else { const L = [...out, ...(e.back ? [e.back] : [])].flatMap(n => (n.lines?.[c.k] || []).map(R => [n, R])).filter(([n, R]) => R !== c.line && R.at.get(n.key)[0] < R.K.length - 1); if (L.length) { const S = L.filter(([n]) => n !== e.back), same = L.filter(([, R]) => c.line && R.ref && R.ref === c.line.ref), P = same.length ? same : S.length ? S : L, [n, R] = P[floor(this.random() * P.length)]; c.line = R; c.leg = R.at.get(n.key)[0]; if (n === e.back) return this.link(e, t, n); good = [n]; } else { const n = this.rejoin(c, out); if (n) good = [n]; } }
    } else if (!bus) { let d = c.trip?.D.get(e.b); if (!d || d < 1) { c.trip = this.trip(c, e); d = c.trip?.D.get(e.b); } if (d && !out.some(n => this.can(c, n) && c.trip.D.get(n.b) < d)) { c.trip = this.trip(c, e); d = c.trip?.D.get(e.b); }
      if (d) { const L = out.filter(n => this.can(c, n) && c.trip.D.get(n.b) < d); if (L.length) good = L; } }
    const L = []; let sum = 0; const been = n => c.log?.includes(n.id) || c.r.some(l => l.e === n), cost = n => (c.trip?.D.get(n.b) ?? 1e4) + n.T / (KMH[n.c] / 4.5); let quick = 1e9; if (good && !bus) for (const n of good) quick = min(quick, cost(n));
    for (let pass = 0; pass < 2 && !L.length; pass++) for (const n of out) {
      const mine = good?.includes(n); if (!mine && !this.can(c, n) && (!pass || (c.k === 'tricycle' ? n.shut & 6 : c.k === 'motorcycle' ? n.shut & 4 || n.shut & 1 && !c.big : c.k === 'truck' ? n.shut & 20 : !bus && n.shut & 4))) continue; let w = mine ? bus ? 1 : exp(-(cost(n) - quick) / 15) : good ? c.wait > 25 ? .05 : .002 : [7, 6, 3, 1, .01][n.c] * (abs(turnOf(e.h1, n.h0)) < .45 ? 3 : 1) * (n.shut & 8 ? .02 : 1);
      if (!(mine && bus) && been(n)) w *= .002; if (e.L > 1) { const m = abs(this.off(e, t, n)); if (m) w *= strict ? .001 : bus ? 1 : m > 2 ? .2 : .5; } sum += w; L.push([sum, n]); }
    if (!L.length) return e.back ? this.link(e, t, e.back) : out.length ? this.link(e, t, out[0]) : null;
    const r = this.random() * sum, [, n] = L.find(q => q[0] >= r) || L[L.length - 1]; return this.link(e, t, n);
  }
  link(e, t, n) { const by = this.fit(e, n).by, u = t >= e.L ? n.L + clamp(t - e.L - by, 0, n.nb - 1) : clamp(t - by, 0, n.L - 1); return { e: n, t: u, q: this.curve(e, t, n, u) }; }
  plan(c, far) { let e = c.e, t = c.t, d = c.r.length ? 0 : e.T - c.s; for (const l of c.r) { d += l.e.T; e = l.e; t = l.t; } if (c.r.length) d += c.e.T - c.s; while (d < far && c.r.length < 7) { if (!e.b.out.length) break; const l = this.next(c, e, t, d < 40); if (!l) break; c.r.push(l); e = l.e; t = l.t; d += e.T; } }
  turn(c) { let d = c.e.T - c.e.a1 - c.s; for (const l of c.r) { if (abs(l.q.turn) > .45 && l.q.len) return [d, l.q.turn > 0 ? 1 : -1]; d += l.q.len + l.e.T - l.e.a0 - l.e.a1; } return [1e9, 0]; }
  // the first place on the route that cannot be reached from the lane this vehicle is in: how far, and how many lanes to the left
  must(c) { let e = c.e, t = c.t, d = e.T - e.a1 - c.s; for (const l of c.r) { const m = this.off(e, t, l.e); if (m) return [d, m]; d += l.q.len + l.e.T - l.e.a0 - l.e.a1; e = l.e; t = l.t; if (d > 180) break; } return [1e9, 0]; }
  // ---- giving way ----
  clash(p, q) { if (p === q || p.e === q.e) return false; if (p.n === q.n && p.u === q.u) return true; if (p.hits.has(q.id)) return p.hits.get(q.id); const D = p.bike || q.bike ? 1.4 : 2.4; let hit = false; for (const a of p.pts) { for (const b of q.pts) if (hypot(a[0] - b[0], a[1] - b[1]) < D) { hit = true; break; } if (hit) break; } p.hits.set(q.id, hit); q.hits.set(p.id, hit); return hit; }
  // does anyone else's way really cross this one? Where roads only join or part, nobody needs the space kept free
  crossed(q) {
    const n = q.e.b; if (q.xv === n.ver) return q.x; q.xv = n.ver; q.x = false;
    for (const i of n.in) { if (i === q.e) continue; for (const o of n.out) { if (o === q.n || o === i.back || !this.fit(i, o)) continue; for (let t = 0; t < i.L; t++) if (!this.off(i, t, o) && this.clash(this.link(i, t, o).q, q)) return q.x = true; } } return false;
  }
  // is a vehicle inside the junction really in the way of q? Not when it goes the same way, is already past, or stands still before the crossing point
  inWay(o, q) {
    const p = o.q, c = o.c; if (p.n === q.n) return false; let best = 1e9, k = 0; for (let i = 0; i < p.pts.length; i++) for (const b of q.pts) { const d = hypot(p.pts[i][0] - b[0], p.pts[i][1] - b[1]); if (d < best) { best = d; k = i; } }
    const at = c.go === p ? c.s - (p.e.T - p.e.a1) : p.len + (c.e === p.n ? c.s - p.n.a0 : 9), to = p.C[k] - at; return to < 0 ? to > -(c.l * .8 + 1.2) : !(c.v < .3 && c.wait > 2 && to > c.l * .2 + 2);
  }
  rank(e, q) { return e.c * 3 + (q.uturn ? 4 : q.turn < -.45 ? 1 : 0); }
  may(c, gap) {
    const e = c.e, l = c.r[0], q = l.q, n = e.b;
    if (e.sig) { const g = this.light(e.sig, e.f); if (g === 2 || (g === 1 && gap > c.v * c.v / 7)) return false; }
    const waved = e.wave > this.t; // an enforcer's hand counts for more than the rules below
    if (n.r && this.crossed(q)) { let d = 0; for (const m of c.r) { const T = m.e.tracks[m.t], z = T[T.length - 1]; if (z && z !== c) { if (z.v < 1.5 && d + z.s - z.l * .8 - m.e.a0 < c.l + 1.2) return false; break; } d += m.e.T; if (d > c.l + 3) break; } } // keep the junction clear, also when the road beyond is very short
    if (!n.r) return true;
    for (const o of n.on) if (o.c !== c && this.clash(o.q, q) && this.inWay(o, q) && !(c.wait > 25 && o.c.v < .2)) return false; // they were in it first
    if (c.wait > (this.t - c.honked < 4 ? 3.5 : 7) || c.first > this.t || waved) return true; // after a while, drivers push in; sooner when someone behind blows the horn
    const mine = this.rank(e, q);
    for (const i of n.in) { if (i === e || !i.on || (i.sig && this.light(i.sig, i.f))) continue; const a = turnOf(e.h1, i.h1), right = !e.sig && a < -.5 && a > -2.6; for (const T of i.tracks) { const o = T.find(o => !o.go); if (!o || !o.r.length || o.v < 1) continue; const oq = o.r[0].q, R = this.rank(i, oq); if ((R < mine || (R === mine && right)) && i.stop - o.s < o.v * 2.6 + 2 && this.clash(oq, q)) return false; } }
    return true;
  }
  // ---- changing lanes: signal, wait for a safe gap, then steer across ----
  room(c, u) { const T = c.e.tracks[u], push = c.wait > 6 ? .3 : 1; /* after a while a driver noses in */ for (const o of T) { const a = (o.s - o.l * .8) - (c.s + c.l * .2), b = (c.s - c.l * .8) - (o.s + o.l * .2); if (a < 0 && b < 0) return false; if (a >= 0 && a < 1.5 + max(0, c.v - o.v) * 1.6 + c.v * .25) return false; if (b >= 0 && b < 1.5 * push + max(0, o.v - c.v) * 2 * push + o.v * .5 * push) return false; } return true; }
  lanes(c, dt, ahead, gap, limit) {
    const e = c.e, bike = c.t >= e.L, lo = bike ? e.L : 0, hi = bike ? e.L + e.nb : e.L, [D, need] = this.must(c), here = c.s > e.a0 + 3 && (!e.b.r || c.s < e.stop - (need ? 3 : 14)) && !c.go; c.rest -= dt;
    if (c.want >= 0) { c.hold += dt; if (c.want >= hi || c.want < lo || c.want === c.t || !here || c.hold > 9) { c.want = -1; c.rest = 2; } else if (c.hold > 1.4 && c.v > .4 && this.room(c, c.want)) { const w = this.lane(e, c.t), u = c.want; this.take(c); c.dw += w - this.lane(e, u); this.put(c, e, u); c.want = -1; c.rest = 5; c.r = []; this.changes++; return true; } return false; }
    if (c.rest > 0 || !here || abs(c.dw) > .5) return false; c.rest = .7 + this.random() * .6; let u = -1;
    if (need && D < 60 + 45 * abs(need)) { u = c.t + (need > 0 ? 1 : -1); c.rest = .3; }
    else if (ahead?.still && gap < 80) { u = c.t + 1 < hi ? c.t + 1 : c.t - 1; c.rest = .3; } // cones, or a broken-down car
    else if (c.due && c.t > lo && c.due.s - c.s < 160) { u = c.t - 1; c.rest = .4; } // to the kerb for the next stop
    else { const best = t => { let g = 1e9, v = limit; for (const o of e.tracks[t]) { const a = o.s - c.s; if (a > -2 && a < g) { g = a; v = o.v; } } return g > 45 ? limit : v; };
      if (ahead && gap < 28 && ahead.v < limit * .72) { if (c.t + 1 < hi && best(c.t + 1) > ahead.v + 1.2) u = c.t + 1; else if (c.t > lo && best(c.t - 1) > ahead.v + 1.6) u = c.t - 1; }
      else if (c.t > lo && this.random() < .05 + KIND[c.k][3] * .4 && best(c.t - 1) >= limit * .9) u = c.t - 1; }
    if (u >= lo && u < hi) { c.want = u; c.hold = 0; } return false;
  }
  // ---- getting out of a jam ----
  // who keeps this vehicle from moving, if anyone does
  stuckOn(c) { if (c.block && c.bump && !c.bump.dead) return c.bump; if (c.block && c.eye && !c.eye.dead) return c.eye; const T = c.e.tracks[c.t], i = T.indexOf(c), a = i > 0 ? T[i - 1] : null; if (a && a.s - a.l * .8 - c.s - c.l * .2 < 3) return a; if (c.eye && !c.eye.dead && c.see < 4) return c.eye; if (c.r.length && !c.held) { let d = c.e.T - c.s; for (const l of c.r) { const L = l.e.tracks[l.t], z = L[L.length - 1]; if (z && z !== c) return d + z.s - l.e.a0 - z.l * .8 - c.l * .2 < 3 ? z : null; d += l.e.T; if (d > 8) break; } } return null; }
  // back up a little for someone; when the one behind is in the way, that driver backs up first
  yield(b, leader, deep = 0) { if (!b || b === leader || b.still || b.k === 'person' || b.back > 0 || deep > 5) return false; if (b.s < (b.go ? .8 : b.e.a0 + .8)) return false; const o = this.backed(b); if (!o) { b.back = deep ? 1.2 : 1.6 + this.random() * 1.6; b.first = 0; return true; } return o !== leader && this.yield(o, leader, deep + 1); }
  // steer around whatever stands in the way, when there is room beside it
  around2(c) { const e = c.e, q = c.block && c.bump || c.eye, o = this.tmp3 ||= {}, L = this.lane(e, c.t); if (!q || q.dead) return false; const far = min(c.see, 5) + (q.k === 'person' ? 1 : q.l) * .8 + 1.5;
    for (const j of (c.id & 1 ? [.7, -.7, 1.3, -1.3, 2] : [-.7, .7, -1.3, 1.3, -2])) { const w = c.dw + j; if (abs(w) > 2.2 || (!c.go && abs(L + w - e.o) > e.w / 2 - c.w / 2 - .15)) continue; let ok = true; for (let d = 1.6; d < far && ok; d += 1.4) { this.way(c, d, o, mix(c.dw, w, min(1, d / 3))); if (this.hits(c, o.x - o.dx * c.l * .3, o.y, o.z - o.dz * c.l * .3, o.dx, o.dz)) ok = false; } if (ok) { c.aim = w; c.swerve = 6; return true; } } return false; }
  unjam() {
    this.honks = (this.honks || []).filter(h => this.t - h.t < 1.2);
    for (const c of this.cars) { if (c.dead || c.wait < 3 || c.held === 1) continue; const b = this.stuckOn(c); if (!b) continue; if (b.k === 'person') { if (c.wait > 4 && c.aim === 0 && this.random() < .4) this.around2(c); continue; }
      if (c.block && c.wait > 6 && !(c.back > 0) && this.random() < .15) { c.back = .5 + this.random(); continue; } // wedged against someone's side: back off a little and try again
      // the horn: at someone who stands still without a red light in front. It wakes that driver up.
      if (!b.still && b.held !== 1 && c.v < .3 && b.wait > 2 && this.t > (c.quiet || 0) && this.random() < .22) { c.quiet = this.t + 5 + this.random() * 12; b.honked = this.t; if (b.halt > 1 && !b.load) b.halt = 1; this.honks.push({ c, t: this.t }); }
      if (c.wait > 5 && c.aim === 0 && this.random() < .4 && this.around2(c)) continue;
      if (c.wait > 6) this.untie(c); }
  }
  // a closed circle of waiting vehicles: one is let through, the one in its way makes room
  untie(c) {
      const line = [c]; let n = this.stuckOn(c), ring = -1; while (n && line.length < 14) { ring = line.indexOf(n); if (ring >= 0) break; if (n.k === 'person' || n.wait < 2 || n.held === 1 || n.back > 0 || n.first > this.t) { ring = -1; break; } line.push(n); n = this.stuckOn(n); }
      if (ring < 0) return false; const R = line.slice(ring), from = floor(this.random() * R.length);
      for (let i = 0; i < R.length; i++) { const k = R[(from + i) % R.length], w = this.stuckOn(k); if (this.yield(w, k)) { k.first = this.t + 6; for (const m of R) m.wait = min(m.wait, 6); return true; } } return false;
  }
  // ---- one step ----
  put(c, e, t) { const T = e.tracks[t]; let i = T.length; while (i > 0 && T[i - 1].s < c.s) i--; T.splice(i, 0, c); c.e = e; c.t = t; }
  take(c) { const T = c.e.tracks[c.t], i = T.indexOf(c); if (i >= 0) T.splice(i, 1); }
  leave(c) { if (c.in) { const O = c.in.on, i = O.findIndex(o => o.c === c); if (i >= 0) O.splice(i, 1); c.in = null; } }
  drop(c) { this.take(c); this.leave(c); this.unfile(c); c.dead = true; }
  // buses and jeepneys: which stop on this road comes next, pull over to it, let people on and off. The lane behind waits
  serve(c, e, slow, dt) {
    if (c.asked !== e) { c.asked = e; c.due = null; for (const h of e.halts) if (h.s > c.s + 6 + c.v * c.v / 2.4 && (h.bus || c.k === 'jeepney') && this.random() < CALLS[c.k]) { c.due = h; break; } }
    if (!c.due && c.k === 'jeepney' && c.t === 0 && e.c > 0 && e.c < 3 && !c.go && c.s > e.a0 + 8 && c.s < e.stop - 40 && this.random() < dt * .004) c.due = { s: c.s + 10 + c.v * c.v / 2 }; // someone waves from the kerb
    const h = c.due; if (!h) return; const d = h.s - c.s; if (d < -4 || c.go) { c.due = null; return; } if (c.t !== 0) return; const w = clamp(e.w / 2 - c.w / 2 - .25 - this.lane(e, 0), 0, .7); if (d < 22) { c.aim = w; c.swerve = 1; }
    slow(d - .4, 0); if (d < 1 && c.v < 1.2) { const [a, b] = DWELL[c.k]; c.due = null; c.halt = a + this.random() * b; c.load = { w, t: this.t, on: 0 }; if (this.loads.length > 80) this.loads.shift(); this.loads.push(c); }
  }
  // something that stands still in the road: cones around road works, a broken-down car. s: its front; t: the lane it blocks, or -1
  // first: it was there before the vehicles were, so those in its place are taken away
  block(e, s, t, w, l, wide, o = {}, first = false) { const p = this.at(e, s, w, {}), c = { k: 'thing', m: '', l, w: wide, s: s - l * .2, v: 0, a: 0, x: p.x, y: p.y, z: p.z, g: p.g, dx: p.dx, dz: p.dz, rx: p.x, rz: p.z, r: [], go: null, in: null, dw: 0, wait: 0, halt: 0, back: 0, first: 0, held: 0, ind: 0, tint: this.random(), odo: 0, cell: -1, id: this.nid++, still: true, brake: false, e, t, ...o };
    // the box is measured from the front wheels, like any vehicle
    c.x = p.x - p.dx * l * .2; c.z = p.z - p.dz * l * .2; c.rx = c.x - p.dx * l * .6; c.rz = c.z - p.dz * l * .6; for (let i = 0, q; (q = this.hits(c, (c.x + c.rx) / 2, c.y, (c.z + c.rz) / 2, c.dx, c.dz, .3)); i++) { if (!first || q.still || q.k === 'person' || i > 9) return null; this.drop(q); } if (t >= 0) this.put(c, e, t); this.file(c); this.still.push(c); return c; }
  clear(c) { if (!c.dead) { if (c.t >= 0) this.take(c); this.unfile(c); c.dead = true; } const i = this.still.indexOf(c); if (i >= 0) this.still.splice(i, 1); }
  drive(c, i, dt) {
    const e = c.e, T = e.tracks[c.t], ahead = i > 0 ? T[i - 1] : null, lv = this.live ? this.live(e) : null, nose = c.l * .2, K = KIND[c.k];
    const legal = (c.k === 'bus' || c.k === 'jeepney' || c.k === 'truck' ? HEAVY : KMH)[e.c] / 3.6, vmax = min(legal, lv ? max(1.5, lv.speed ?? legal * lv.share) : legal * mix(1, .8, this.level)) * c.f * (this.wet ? max(.3, 1 - 2.2 * this.wet(e)) : 1); // slow through water
    this.plan(c, 40 + c.v * 6); [c.turnD, c.turnTo] = this.turn(c);
    c.held = 0; let free = vmax, gap = 1e9, lead = 0, held = false; const slow = (d, v) => { free = min(free, sqrt(v * v + 2 * 1.5 * max(0, d))); };
    if (ahead && !(ahead.go && c.r.length && ahead.go.n !== c.r[0].e && ahead.s - ahead.l * .8 > e.stop - 1)) { gap = ahead.s - ahead.l * .8 - c.s - nose; lead = ahead.v; } // one that turns off elsewhere no longer leads
    if (c.go || this.lanes(c, dt, ahead, gap, vmax)) { if (!c.go) return; c.want = -1; }
    // too late for the lane this turn needs: take another way
    if (c.fixed !== e && c.s > e.stop - 16 && c.r.length && e.b.out.length > 1 && !c.go && this.off(e, c.t, c.r[0].e)) { c.fixed = e; c.r = []; this.plan(c, 40 + c.v * 6); }
    if (!c.go && c.r.length && (!ahead || ahead.go)) { const d = e.stop - c.s - nose, minor = !e.sig && e.b.r && e.c > 1 && e.b.in.some(o => o.c < e.c && o.c < 2); if (minor) slow(d, 2.2); // walking pace before a through road (s42d)
      if (d < c.v * c.v / 3.6 + 9) { if (this.may(c, d)) { if (d < 1.5 + c.v * .5) { this.leave(c); c.go = c.r[0].q; c.in = e.b; c.clear = 1e9; e.b.on.push({ c, q: c.go }); } } else { held = true; c.held = e.sig && this.light(e.sig, e.f) ? 1 : 2; if (d < gap) { gap = max(.31, d + 1.2); lead = 0; } } } }
    if (c.r.length) slow(e.T - e.a1 - c.s, c.r[0].q.v); if (!c.r.length && e.T - c.s < gap) { gap = e.T - c.s; lead = 0; }
    if (!ahead && !held) { let d = e.T - e.a1 - c.s; for (const l of c.r) { d += l.q.len; const L = l.e.tracks[l.t], z = L[L.length - 1]; if (z && z !== c) { const g = d + z.s - l.e.a0 - z.l * .8 - nose; if (g < gap) { gap = g; lead = z.v; } break; } const st = d + l.e.stop - l.e.a0 - nose; if (l.e.sig && this.light(l.e.sig, l.e.f) && st + 1.2 < gap) { c.held = 1; gap = st + 1.2; lead = 0; break; } d += l.e.T - l.e.a0 - l.e.a1; if (d > 30 + c.v * 5) break; } }
    if (c.n % (dt > .06 ? 2 : 4) === 0) this.watch(c); if (c.see < gap) { gap = c.see + 1; lead = c.seeV; }
    if (c.halt > 0) { c.halt -= dt; free = 0; if (c.load) { c.aim = c.load.w; c.swerve = 1; if (c.halt <= 0) c.load = null; } } // standing at a stop
    else if (e.halts && (c.k === 'jeepney' || c.k === 'bus')) this.serve(c, e, slow, dt);
    const bike = c.k === 'motorcycle', s0 = c.wait > 3 && c.eye ? .5 : bike ? 1 : 1.6, want = s0 + max(0, c.v * (bike ? .85 : 1.2) + c.v * (c.v - lead) / (2 * sqrt(K[1] * 2.2)));
    let a = free < .05 ? -2.2 : c.v > free ? max(-2.6, (free - c.v) * 1.5) : K[1] * (1 - (c.v / free) ** 4); if (gap < 1e8) a = min(a, K[1] * (1 - (want / max(.25, gap)) ** 2)); a = clamp(a, -7.5, min(K[1], c.a + 3 * dt)); // pull away gently
    c.v = max(0, c.v + a * dt); c.a = max(-1, a); if (gap < .3) c.v = 0; c.brake = a < -.6 || c.v < .3; let ds = min(c.v * dt, max(0, gap - .25));
    // steering back to the middle of the lane, no faster than a driver would
    if (c.swerve > 0 && (c.swerve -= dt) <= 0) c.aim = 0; const vw = clamp((c.aim - c.dw) * .8, -min(1.35, c.v * .2), min(1.35, c.v * .2)); c.vw += clamp(vw - c.vw, -1.3 * dt, 1.3 * dt); if (c.v < .05) c.vw = 0; let dw = c.dw + c.vw * dt; if ((c.dw - c.aim) * (dw - c.aim) < 0) { dw = c.aim; c.vw = 0; }
    // two drivers nose to nose: one of them backs up a little to let the other through
    if (c.wait > 5 && !(c.back > 0) && c.eye && !c.eye.dead && c.eye.wait > 3 && this.random() < dt * (c.eye.eye === c && c.id > c.eye.id ? .8 : .12)) c.back = 1.5 + this.random() * 2.5;
    if (c.back > 0) { const d = .9 * dt; c.back -= d; c.v = 0; c.vw = 0; if (c.s - d < (c.go ? 0 : e.a0) || c.n % 2 && this.backed(c) || this.roll(c, -d, c.dw)) c.back = 0; else { c.s -= d; if (c.back <= 0) c.wait = 0; } if (c.back <= 0) { c.back = 0; c.halt = 1 + this.random() * 2; } c.brake = true; return; }
    if (c.block && c.n % 5) ds = 0; // blocked: try again a few times a second
    if (ds > 0) { let hit = this.roll(c, ds, dw); if (hit && dw !== c.dw) hit = this.roll(c, ds, c.dw) ; if (hit && c.wait > 2) for (const j of c.l < 3 ? [.06, -.06, .12, -.12] : [.12, -.12, .3, -.3]) if (abs(c.dw + j) < 1.7 && !(hit = this.roll(c, min(ds, .06), c.dw + j))) { ds = min(ds, .06); break; } if (hit) { ds = 0; c.v = 0; c.vw = 0; c.eye = c.bump = hit; this.bumps++; } c.block = !!hit; }
    c.s += ds; c.see -= ds; c.wait = c.v < .3 || ds < .004 ? c.wait + dt : max(0, c.wait - dt * 3); if (c.in && c.clear < 1e8 && (c.clear -= ds) < 0) this.leave(c);
    // signal lights: 30 m before a turn, and for the whole of a lane change
    c.ind = c.load || c.due && c.t === 0 && c.due.s - c.s < 30 ? 1 : c.want >= 0 ? (c.want > c.t ? -1 : 1) : abs(c.dw) > .7 && c.rest > 0 ? (c.dw > 0 ? -1 : 1) : c.go && abs(c.go.turn) > .45 ? (c.go.turn > 0 ? 1 : -1) : c.turnD < SIGNAL ? c.turnTo : 0;
    // on to the next road
    if (c.r.length) { const l = c.r[0], past = c.s - (e.T - e.a1) - l.q.len; if (past >= 0) { const w = l.q.len ? 0 : this.lane(e, c.t) - this.lane(l.e, l.t); if (!l.e.on) return this.drop(c); this.take(c); (c.log ||= []).push(e.id); if (c.log.length > 40) c.log.shift(); if (c.go) { c.go = null; c.clear = c.l * .8; } c.r.shift(); c.s = l.e.a0 + past; c.dw += w; if (c.want >= 0) c.want += l.t - c.t; this.put(c, l.e, l.t); } }
    else if (c.s > e.T - 1) { this.drop(c); if (e.b.out.length) this.gone++; }
    if (c.wait > 25 && !c.go && c.r.length > 0 && e.b.out.length > 2 && !e.sig && this.random() < dt * .1) c.r = [];
  }
  // ---- how many, and where ----
  // vehicles of a kind that belong on this road, from the count for all of Metro Manila
  share(e, k) { const q = this.live && this.live(e); if (this.barred({ k }, e)) return 0; const n = this.usual(e, k); if (!q) return n; const m = n * clamp(q.level / max(.1, this.level), .3, 3);
    // a real queue is packed: one vehicle per 12 m of lane where traffic hardly moves, fewer the better it moves
    const jam = q.share < .65 ? e.T * e.L * .085 * min(1, (.65 - q.share) / .35) : 0; if (!jam) return m; let all = 0; for (const o of COUNTED) all += this.usual(e, o); return all ? max(m, jam * n / all) : m; }
  // the number to draw: queues keep their real length, and the quiet roads make room for them when the computer's limit is reached
  want(e, k) { return this.queued(e) ? this.share(e, k) * this.full : this.share(e, k) / this.thin; }
  queued(e) { const q = this.live && this.live(e); return !!q && q.share < .65; }
  usual(e, k) { const w = WHERE[k], R = this.routes && this.served[k]; if (!R && !this.can({ k }, e)) return 0; return this.count[k] * e.T * e.L * (R ? sqrt(e.lines?.[k]?.length || 0) * (e.c === 4 ? 12 : 1) / R : w[e.c] * (e.shut & 8 ? .4 : 1) / this.whole[k]); }
  plans() { // totals for the roads that are alive, and a table per kind for picking a road at random
    this.whole = {}; for (const k of COUNTED) this.whole[k] = WHERE[k].reduce((a, w, c) => a + w * this.metres[c], 0); let all = 0, Q = 0; this.table = {}; for (const e of this.active) { const q = this.queued(e); for (const k of COUNTED) { const n = this.share(e, k); if (q) Q += n; else all += n; } }
    this.full = min(1, this.limit * .6 / (Q || 1)); this.thin = max(1, all / (this.limit - Q * this.full)); this.goal = 0;
    for (const k of COUNTED) { let n = 0; this.table[k] = this.active.map(e => n += this.want(e, k)); this.goals[k] = n; this.goal += n; } }
  pick(k) { const A = this.table[k], r = this.random() * A[A.length - 1]; let lo = 0, hi = A.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; A[m] > r ? hi = m : lo = m + 1; } return this.active[lo]; }
  // does this vehicle break a rule that started while it was out? It leaves as soon as nobody looks
  banned(c) { return this.rules.digits?.includes(c.plate) || c.k === 'truck' && !this.can(c, c.e) || !!this.wet && tooDeep(c.k, this.wet(c.e)); }
  obey() { for (const c of this.cars) if (!c.dead && this.banned(c)) this.drop(c); this.cars = this.cars.filter(c => !c.dead); }
  tally() { const n = {}; for (const k of COUNTED) n[k] = 0; for (const c of this.cars) if (!c.dead) n[counted(c)]++; return n; }
  // after the count is changed by hand: add or take away at once, also in view
  recount(count) { this.count = count; if (!this.active.length) return; this.plans(); const n = this.tally(), L = this.cars.filter(c => !c.dead); for (let i = L.length; i > 1;) { const j = floor(this.random() * i--); [L[i], L[j]] = [L[j], L[i]]; } for (const c of L) { const k = counted(c); if (n[k] > this.goals[k]) { this.drop(c); n[k]--; } }
    for (const k of COUNTED) for (let t = (this.goals[k] - n[k]) * 4; t > 0 && n[k] < this.goals[k]; t--) { const e = this.pick(k); if (this.spawn(e, e.a0 + this.random() * (e.stop - e.a0), k)) n[k]++; } this.cars = this.cars.filter(c => !c.dead); }
  spawn(e, s, k) { let own = null;
    if (k === 'car') { if (this.random() < TRUCK[e.c] && this.can({ k: 'truck' }, e)) k = 'truck'; else if (e.c < 3 && this.random() < SERVICE) own = this.fleet?.('service', this.random()); else if (this.random() < .22) k = 'van'; if (own) k = 'truck'; }
    // the model decides the true length and width; who may use expressways rides a big bike
    const big = k === 'motorcycle' && this.random() < .02, M = big ? { m: 'big' } : own || this.fleet?.(k, this.random()), l = M?.l || this.lengths[k], t = k === 'motorcycle' ? e.L + floor(this.random() * e.nb) : k === 'jeepney' || k === 'tricycle' ? 0 : floor(this.random() * e.L), T = e.tracks[t]; if (s < e.a0 + l * .8 || s > e.stop - l * .2 - 1 || T.some(o => abs(o.s - s) < (o.l + l) / 2 + 2.5)) return null;
    const p = this.at(e, s, this.lane(e, t), {}), wb = l * .6, c = { id: this.nid++, k, l, m: M?.m || k, w: M?.w || KIND[k][0], s, v: min(KMH[e.c] / 12, (this.live && this.live(e)?.speed) || 99), a: 0, f: KIND[k][2] * (.86 + this.random() * .14), path: new Float32Array(24), pn: 0, to: null, held: 0, honked: -99, first: 0, dw: 0, vw: 0, aim: 0, swerve: 0, x: p.x, y: p.y, z: p.z, g: p.g, dx: p.dx, dz: p.dz, rx: p.x - p.dx * wb, rz: p.z - p.dz * wb, r: [], go: null, in: null, clear: 0, want: -1, hold: 0, rest: 1 + this.random() * 4, wait: 0, halt: 0, see: 1e9, seeV: 0, eye: null, ind: 0, tint: this.random(), brake: false, block: false, cell: -1, lag: 0, n: this.nid };
    if (this.hits(c, (c.x + c.rx) / 2, c.y, (c.z + c.rz) / 2, c.dx, c.dz, .4)) return null;
    if (M?.svc) c.free = true; else if (k === 'car' || k === 'van') do c.plate = floor(this.random() * 10); while (this.rules.digits?.includes(c.plate)); // number coding goes by the last digit
    if (big) c.big = true; if (e.lines?.[k]) { c.line = e.lines[k][floor(this.random() * e.lines[k].length)]; c.leg = c.line.at.get(e.key)[0]; }
    this.put(c, e, t); this.file(c); this.cars.push(c); this.born++; return c;
  }
  fill(e) { for (const k of COUNTED) for (let n = floor(this.want(e, k) + this.random()); n > 0; n--) for (let i = 0; i < 6 && !this.spawn(e, e.a0 + this.random() * (e.stop - e.a0), k); i++); }
  // the live state of a road arrived after its vehicles did: bring a queue up to its real length
  thicken(e) { for (const k of COUNTED) { let n = 0; for (const T of e.tracks) for (const c of T) if (counted(c) === k) n++; for (let i = 0, w = floor(this.want(e, k) + this.random()) - n; i < w * 3 && w > 0; i++) if (this.spawn(e, e.a0 + this.random() * (e.stop - e.a0), k)) w--; } }
  look(x, h, z) { // which roads are near enough to be alive
    const R = this.radius, act = []; for (const e of this.edges.values()) { const b = e.bb, d = hypot(max(b[0] - x, 0, x - b[1]), h, max(b[2] - z, 0, z - b[3])), on = d < R * (e.on ? 1.12 : 1); e.d = d; if (on) act.push(e); if (on !== e.on) { e.on = on; if (!on) for (const T of e.tracks) while (T.length) this.drop(T[0]); else { e.fresh = true; e.thick = !!(this.live && this.live(e)); } } }
    this.active = act; this.eyeAt = [x, z]; this.plans();
    // new places to go to, a few at a time, as the view moves on or time passes
    this.trips = this.trips.filter(q => (q.x - x) ** 2 + (q.z - z) ** 2 < (R * .8) ** 2); for (const g of ['car', 'motorcycle', 'tricycle', 'truck']) { const L = this.trips.filter(q => q.g === g); if (L.length > 9) { const old = L[0]; if (this.t - old.t > 20) this.trips.splice(this.trips.indexOf(old), 1); } else if (act.length > 5) { const q = this.journey(g); if (q) this.trips.push(q); } }
    for (const e of act) if (e.fresh) { e.fresh = false; this.fill(e); }
  }
  step(dt, x, h, z) {
    this.t += dt; if (this.tick++ % 20 === 0) this.look(x, h, z);
    for (const e of this.active) for (const T of e.tracks) for (let i = 0; i < T.length; i++) { const c = T[i]; if (c.still) continue; if (c.seen !== this.tick) { c.seen = this.tick; c.lag += dt; const far = (c.x - x) ** 2 + (c.z - z) ** 2 + h * h, every = far < 160000 ? 1 : far < 810000 ? 2 : 3; if ((this.tick + c.id) % every) continue; /* far ones move in bigger, rarer steps */ const d = c.lag; c.lag = 0; c.n++; this.drive(c, i, d); if (T[i] !== c) i--; } }
    if (this.tick % 12 === 5) this.unjam(); if (this.enforcers) this.enforcers.step(dt, x, h, z); if (this.tick % 10 || !this.active.length) return; this.cars = this.cars.filter(c => !c.dead); const n = this.tally(), G = this.goals, o = {}, N = this.cars.length;
    // arrivals and departures happen only out of sight
    for (const k of COUNTED) for (let i = 0; i < 10 && n[k] < G[k] * .98; i++) { const e = this.pick(k); if (e.tracks.some(T => T.length && T[T.length - 1].wait > 4)) continue; const s = e.a0 + this.random() * (e.stop - e.a0); this.at(e, s, 0, o); if (!(this.shown(e, s) && this.seen(o.x, o.y, o.z)) && this.spawn(e, s, k)) n[k]++; }
    for (let i = 0; i < 16 && N; i++) { const c1 = this.cars[floor(this.random() * N)], c2 = this.cars[floor(this.random() * N)], c = c2.wait > c1.wait && !c2.dead ? c2 : c1, k = counted(c); if (c.dead || !(n[k] > G[k] * 1.05 + 1 || c.wait > 40 || this.banned(c))) continue; this.place(c, o); if (!this.seen(o.x, o.y, o.z)) { this.drop(c); n[k]--; } }
  }
}
