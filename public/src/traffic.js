// Traffic: vehicles that follow connected roads, keep their distance, stop at red lights, give way and turn.
// No drawing here (main.js draws), so it can also be tested on its own.
import { abs, atan2, clamp, cos, exp, floor, hypot, max, min, mix, PI, sin, sqrt } from './maths.js';
const LANE = 3.35, YELLOW = 3, CLEAR = 2;
// metres between vehicles in a lane, by road class: [empty streets, rush hour]
const GAP = [[120, 17], [95, 14], [150, 24], [420, 95], [420, 190]], SPEED = [15, 11.5, 9, 5.5, 13];
const turnOf = (a, b) => { const d = atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz); return d; }; // plus is right, minus is left

export class Traffic {
  constructor({ lengths, radius = 1000, limit = 2600, all = true, random = Math.random, seen = () => false }) {
    Object.assign(this, { lengths, radius, limit, all, random, seen, edges: new Map(), nodes: new Map(), signals: new Map(), active: [], cars: [], level: .5, live: null, t: 0, tick: 0, gone: 0, born: 0 });
  }
  // ---- roads ----
  add(D) {
    const N = D.n.map(([x, y, r]) => { const k = x + '_' + y; if (!this.nodes.has(k)) this.nodes.set(k, { k, x: x / 100, z: -y / 100, r: r / 10, out: [], in: [], on: [] }); return this.nodes.get(k); });
    const S = D.s.map(([x, y, n]) => { const k = x + '_' + y; if (!this.signals.has(k)) this.signals.set(k, { k, n: 1, main: 34 + abs(x * 7 + y) % 22, side: n > 1 ? 22 + abs(x + y * 3) % 12 : 12, off: abs(x * 13 + y * 7) % 90 }); const s = this.signals.get(k); s.n = max(s.n, n); return s; });
    for (const q of D.e) {
      if (this.edges.has(q[0])) continue;
      const [id, a, b, c, L, o, w, s, f, stop, in0, in1] = q, P = []; for (let i = 12; i + 2 < q.length; i += 3) P.push([q[i] / 10, q[i + 2] / 10, -q[i + 1] / 10]);
      const C = [0]; for (let i = 1; i < P.length; i++) C.push(C[i - 1] + hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2]));
      const T = C[C.length - 1]; if (T < .2) continue;
      const e = { id, a: N[a], b: N[b], c, L, o: o / 10, w: w / 10, sig: s < 0 ? null : S[s], f, P, C, T, in0: in0 / 10, in1: in1 / 10, conn: new Map(), tracks: Array.from({ length: L + 1 }, () => []), on: false, back: null };
      e.a0 = min(e.a.r, T * .45); e.a1 = min(e.b.r, T * .45); e.stop = T - max(e.a1, min(stop / 10, T * .5));
      const g = (i, j) => { const l = hypot(P[j][0] - P[i][0], P[j][2] - P[i][2]) || 1; return { dx: (P[j][0] - P[i][0]) / l, dz: (P[j][2] - P[i][2]) / l }; }; e.h0 = g(0, 1); e.h1 = g(P.length - 2, P.length - 1);
      let X0 = 1e9, X1 = -1e9, Z0 = 1e9, Z1 = -1e9; for (const p of P) { X0 = min(X0, p[0]); X1 = max(X1, p[0]); Z0 = min(Z0, p[2]); Z1 = max(Z1, p[2]); } e.bb = [X0, X1, Z0, Z1];
      this.edges.set(id, e); e.a.out.push(e); e.b.in.push(e);
      const r = this.edges.get(id.slice(0, -1) + (id.endsWith('0') ? 1 : 0)); if (r) { e.back = r; r.back = e; }
    }
  }
  lane(e, t) { return t < e.L ? e.o - (t - (e.L - 1) / 2) * LANE : e.L > 1 ? e.o + ((e.L - 1) / 2 - (e.L - 2) - .5) * -LANE : e.o + min(1.3, e.w / (e.o ? 4 : 2) - .35); }
  at(e, s, w, o) { const { C, P } = e; s = clamp(s, 0, e.T - .001); let lo = 0, hi = C.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; C[m] <= s ? lo = m : hi = m; } const a = P[lo], b = P[hi], l = C[hi] - C[lo] || 1, f = (s - C[lo]) / l; o.dx = (b[0] - a[0]) / l; o.dz = (b[2] - a[2]) / l; o.g = (b[1] - a[1]) / l; o.x = mix(a[0], b[0], f) - o.dz * w; o.y = mix(a[1], b[1], f); o.z = mix(a[2], b[2], f) + o.dx * w; return o; }
  // the curve through a junction, from one lane to another
  curve(e, t, n, u) {
    const k = n.id + '|' + t + '|' + u; let q = e.conn.get(k); if (q) return q;
    const a = this.at(e, e.T - e.a1, this.lane(e, t), {}), b = this.at(n, n.a0, this.lane(n, u), {}), d = hypot(b.x - a.x, b.z - a.z), turn = turnOf(e.h1, n.h0), uturn = n === e.back, h = uturn ? max(4, d * .8) : d * (.34 + .06 * min(1, abs(turn)));
    const X = [a.x, a.x + a.dx * h, b.x - b.dx * h, b.x], Z = [a.z, a.z + a.dz * h, b.z - b.dz * h, b.z], bez = (P, v) => { const w = 1 - v; return w * w * w * P[0] + 3 * w * w * v * P[1] + 3 * w * v * v * P[2] + v * v * v * P[3]; };
    q = { id: e.id + '|' + k, a, b, X, Z, bez, turn, uturn, e, n, u, pts: [], C: [0], len: 0, hits: new Map(), v: uturn ? 2.6 : abs(turn) < .35 ? 99 : abs(turn) < .9 ? 8 : max(3.6, min(6, d * .45)) };
    if (e.a1 + n.a0 > .05 || uturn) { for (let i = 0; i <= 10; i++) q.pts.push([bez(X, i / 10), bez(Z, i / 10)]); for (let i = 1; i <= 10; i++) { q.len += hypot(q.pts[i][0] - q.pts[i - 1][0], q.pts[i][1] - q.pts[i - 1][1]); q.C.push(q.len); } } else q.pts.push([a.x, a.z]);
    e.conn.set(k, q); return q;
  }
  onCurve(q, d, w, o) { let i = 1; while (i < q.C.length - 1 && q.C[i] < d) i++; const a = q.pts[i - 1], b = q.pts[i] || a, f = clamp((d - q.C[i - 1]) / (q.C[i] - q.C[i - 1] || 1)), v = (i - 1 + f) / 10, x = q.bez(q.X, min(1, v + .04)) - q.bez(q.X, max(0, v - .04)), z = q.bez(q.Z, min(1, v + .04)) - q.bez(q.Z, max(0, v - .04)), l = hypot(x, z) || 1; o.dx = x / l; o.dz = z / l; o.x = mix(a[0], b[0], f) - o.dz * w; o.z = mix(a[1], b[1], f) + o.dx * w; o.y = mix(q.a.y, q.b.y, d / (q.len || 1)); o.g = (q.b.y - q.a.y) / (q.len || 1); return o; }
  place(c, o) { const e = c.e, end = e.T - e.a1; return c.s > end && c.r.length && c.r[0].q.len ? this.onCurve(c.r[0].q, c.s - end, c.dw, o) : this.at(e, c.s, this.lane(e, c.t) + c.dw, o); }
  visible(c) { return this.all || (c.s >= c.e.in0 && c.s <= c.e.in1); }
  // ---- lights: 0 green, 1 yellow, 2 red ----
  light(s, f) { const whole = s.main + s.side + 2 * (YELLOW + CLEAR); let t = (this.t + s.off) % whole; const m = s.main; if (t < m) return f ? 2 : 0; if (t < m + YELLOW) return f ? 2 : 1; if (t < m + YELLOW + CLEAR) return 2; t -= m + YELLOW + CLEAR; if (s.n < 2) return 2; return t < s.side ? (f ? 0 : 2) : t < s.side + YELLOW ? (f ? 1 : 2) : 2; }
  // ---- choosing the way ----
  allowed(k, e) { return k === 'bus' ? e.c <= 1 || e.c === 4 : e.c !== 4 && (k === 'jeepney' ? e.c <= 2 : k === 'tricycle' ? e.c >= 2 : true); }
  next(c, e, t) {
    const L = []; let sum = 0; const bike = t === e.L;
    for (let pass = 0; pass < 2 && !L.length; pass++) for (const n of e.b.out) { if (n === e.back || (!pass && !this.allowed(c.k, n))) continue; const d = turnOf(e.h1, n.h0); if (abs(d) > 2.75 && e.b.out.length > 2) continue; let w = [7, 6, 3, 1, c.k === 'bus' ? 30 : .01][n.c] * (abs(d) < .45 ? 3 : 1); if (n.c > e.c + 1) w *= .25; if (n.c === 3 && e.c < 3) w *= .4; if (!bike && e.L > 1) { if (d > .45 && t > 0) w *= .04; if (d < -.45 && t < e.L - 1) w *= .04; } sum += w; L.push([sum, n, d]); }
    if (!L.length) return e.back ? this.link(e, t, e.back, bike) : null;
    const r = this.random() * sum, [, n, d] = L.find(q => q[0] >= r) || L[L.length - 1]; return this.link(e, t, n, bike, d);
  }
  link(e, t, n, bike, d = 0) { const u = bike ? n.L : n.L === 1 ? 0 : n.r === 0 && n.L === e.L ? t : d > .45 ? 0 : d < -.45 ? n.L - 1 : min(n.L - 1, t); return { e: n, t: u, q: this.curve(e, t, n, u) }; }
  plan(c, far) { let e = c.e, t = c.t, d = c.r.length ? 0 : e.T - c.s; for (const l of c.r) { d += l.e.T; e = l.e; t = l.t; } if (c.r.length) d += c.e.T - c.s; while (d < far && c.r.length < 7) { if (!e.b.out.length) break; const l = this.next(c, e, t); if (!l) break; c.r.push(l); e = l.e; t = l.t; d += e.T; } }
  // ---- giving way ----
  clash(p, q) { if (p === q || p.e === q.e) return false; if (p.n === q.n) return p.u === q.u; if (p.hits.has(q.id)) return p.hits.get(q.id); let hit = false; for (const a of p.pts) { for (const b of q.pts) if (hypot(a[0] - b[0], a[1] - b[1]) < 1.9) { hit = true; break; } if (hit) break; } p.hits.set(q.id, hit); q.hits.set(p.id, hit); return hit; }
  rank(e, q) { return e.c * 3 + (q.uturn ? 4 : q.turn < -.45 ? 1 : 0); }
  may(c, gap) {
    const e = c.e, l = c.r[0], q = l.q, n = e.b;
    if (e.sig) { const g = this.light(e.sig, e.f); if (g === 2 || (g === 1 && gap > c.v * c.v / 7)) return false; }
    const T = l.e.tracks[l.t], z = T[T.length - 1]; if (z && z.v < 1.5 && z.s - z.l / 2 - l.e.a0 < c.l + 1.2 && l.e.T > 12) return false; // keep the junction clear
    if (!n.r || c.wait > 60) return true;
    for (const o of n.on) if (o !== c && o.go && this.clash(o.go, q)) return false;
    if (c.wait > 7) return true; // after a while, drivers push in
    const mine = this.rank(e, q);
    for (const i of n.in) { if (i === e || !i.on || (i.sig && this.light(i.sig, i.f))) continue; for (const T of i.tracks) { const o = T.find(o => !o.go); if (!o || !o.r.length || o.v < 1) continue; const oq = o.r[0].q, R = this.rank(i, oq); if ((R < mine) && i.stop - o.s < o.v * 2.4 + 2 && this.clash(oq, q)) return false; } }
    return true;
  }
  // ---- one step ----
  put(c, e, t) { const T = e.tracks[t]; let i = T.length; while (i > 0 && T[i - 1].s < c.s) i--; T.splice(i, 0, c); c.e = e; c.t = t; }
  take(c) { const T = c.e.tracks[c.t], i = T.indexOf(c); if (i >= 0) T.splice(i, 1); }
  drop(c) { this.take(c); if (c.go) { const O = c.e.b.on, i = O.indexOf(c); if (i >= 0) O.splice(i, 1); } c.dead = true; }
  drive(c, i, dt) {
    let e = c.e; const T = e.tracks[c.t], ahead = i > 0 ? T[i - 1] : null, lv = this.live ? this.live(e) : null, jam = 1 - .35 * this.level, vmax = (lv ? clamp(lv.speed, 1.5, 28) : SPEED[e.c] * (e.sig || e.c > 1 ? jam : mix(1, .75, this.level))) * c.f;
    this.plan(c, 30 + c.v * 5);
    let free = vmax, gap = 1e9, lead = 0, held = false; const slow = (d, v) => { free = min(free, sqrt(v * v + 2 * 1.7 * max(0, d))); };
    if (ahead) { gap = ahead.s - c.s - (ahead.l + c.l) / 2; lead = ahead.v; }
    if (!c.go && c.r.length && (!ahead || ahead.go)) { const d = e.stop - c.s - c.l / 2; if (d < c.v * c.v / 4 + 9) { if (this.may(c, d)) { if (d < 1.5 + c.v * .5) { c.go = c.r[0].q; e.b.on.push(c); } } else if (d > -c.l * .6) { held = true; if (d < gap) { gap = d + 1.2; lead = 0; } } } }
    if (c.r.length) slow(e.T - e.a1 - c.s, c.r[0].q.v); if (!c.r.length && e.T - c.s < gap) { gap = e.T - c.s; lead = 0; }
    if (!ahead && !held) { let d = e.T - e.a1 - c.s; for (const l of c.r) { d += l.q.len; const L = l.e.tracks[l.t], z = L[L.length - 1]; if (z && z !== c) { const g = d + z.s - l.e.a0 - (z.l + c.l) / 2; if (g < gap) { gap = g; lead = z.v; } break; } const st = d + l.e.stop - l.e.a0 - c.l / 2; if (l.e.sig && this.light(l.e.sig, l.e.f) && st + 1.2 < gap) { gap = st + 1.2; lead = 0; break; } d += l.e.T - l.e.a0 - l.e.a1; if (d > 30 + c.v * 5) break; } }
    if (c.halt > 0) { c.halt -= dt; free = 0; } // a jeepney or bus picking up passengers
    else if (c.t === 0 && (c.k === 'jeepney' || c.k === 'bus') && e.c < 4 && e.T > 45 && c.s > 15 && c.s < e.T - 30 && this.random() < dt * .012) c.halt = 3 + this.random() * 7;
    const s0 = c.k === 'motorcycle' ? 1 : 1.7, want = s0 + max(0, c.v * (c.k === 'motorcycle' ? .8 : 1.15) + c.v * (c.v - lead) / (2 * sqrt(1.7 * 2.4)));
    let a = free < .05 ? -2.5 : 1.7 * (1 - (c.v / free) ** 4); if (gap < 1e8) a = min(a, 1.7 * (1 - (want / max(.3, gap)) ** 2)); a = clamp(a, -7, 1.7);
    c.v = max(0, c.v + a * dt); if (gap < .4) c.v = 0; c.brake = a < -.6 || c.v < .3; let ds = c.v * dt; if (gap < 1e8) ds = min(ds, max(0, gap - .3)); c.s += ds; c.dw *= exp(-ds / 5); c.wait = c.v < .4 ? c.wait + dt : 0;
    // change lane when stuck behind something slower
    if (ahead && e.L > 1 && c.t < e.L && !c.go && gap < 16 && ahead.v < free * .6 && c.s < e.stop - 22 && c.s > e.a0 + 6 && this.random() < dt * .7) { const u = c.t + (this.random() < .5 ? 1 : -1); if (u >= 0 && u < e.L && !e.tracks[u].some(o => abs(o.s - c.s) < (o.l + c.l) / 2 + (o.s < c.s ? 4 + o.v * .8 : 3))) { const w = this.lane(e, c.t); this.take(c); c.dw += w - this.lane(e, u); c.r = []; this.put(c, e, u); return; } }
    // on to the next road
    if (c.r.length) { const l = c.r[0], past = c.s - (e.T - e.a1) - l.q.len; if (past >= 0) { const w = l.q.len ? 0 : this.lane(e, c.t) - this.lane(l.e, l.t); this.take(c); if (c.go) { const O = e.b.on, k = O.indexOf(c); if (k >= 0) O.splice(k, 1); c.go = null; } if (!l.e.on) { c.dead = true; return; } c.r.shift(); c.s = l.e.a0 + past; c.dw += w; this.put(c, l.e, l.t); } }
    else if (c.s > e.T - 1) { this.drop(c); if (e.b.out.length) this.gone++; }
    if (c.wait > 25 && !c.go && c.r.length > 0 && e.b.out.length > 2 && !e.sig && this.random() < dt * .1) c.r = [];
  }
  spacing(e) { const [a, b] = GAP[e.c], q = this.live && this.live(e), l = q ? q.level : this.level; return a * (b / a) ** l * this.thin; }
  kind(e) { const r = this.random(); return e.c === 4 ? 'bus' : e.c === 3 ? (r > .62 ? 'motorcycle' : r > .3 ? 'tricycle' : r > .08 ? 'car' : 'van') : r > .96 && e.c < 2 ? 'bus' : r > .84 ? 'jeepney' : r > .72 ? 'van' : r > .42 ? 'motorcycle' : r > .37 && e.c === 2 ? 'tricycle' : 'car'; }
  spawn(e, s, k = this.kind(e)) { const l = this.lengths[k], t = k === 'motorcycle' ? e.L : k === 'jeepney' || k === 'tricycle' ? 0 : floor(this.random() * e.L), T = e.tracks[t]; if (s < e.a0 + .5 || s > e.stop - l / 2 - 1 || T.some(o => abs(o.s - s) < (o.l + l) / 2 + 2.5)) return null; const c = { k, l, s, v: SPEED[e.c] * .3, f: (k === 'tricycle' ? .75 : k === 'jeepney' || k === 'bus' ? .85 : k === 'motorcycle' ? 1.12 : 1) * (.86 + this.random() * .28), dw: k === 'motorcycle' ? 0 : 0, r: [], go: null, wait: 0, halt: 0, tint: this.random(), brake: false }; this.put(c, e, t); this.cars.push(c); this.born++; return c; }
  fill(e) { const g = this.spacing(e); for (let l = 0; l < e.L; l++) for (let s = e.a0 + this.random() * g; s < e.stop; s += g * (.45 + this.random() * 1.1)) this.spawn(e, s); }
  look(x, h, z) { // which roads are near enough to be alive
    const R = this.radius, act = []; for (const e of this.edges.values()) { const b = e.bb, d = hypot(max(b[0] - x, 0, x - b[1]), h, max(b[2] - z, 0, z - b[3])), on = d < R * (e.on ? 1.12 : 1); e.d = d; if (on) act.push(e); if (on !== e.on) { e.on = on; if (!on) for (const T of e.tracks) while (T.length) this.drop(T[0]); else e.fresh = true; } }
    this.active = act; this.thin = 1; let n = 0; for (const e of act) n += e.T * e.L / this.spacing(e); this.thin = max(1, n / this.limit); this.goal = n / this.thin;
    for (const e of act) if (e.fresh) { e.fresh = false; this.fill(e); }
  }
  step(dt, x, h, z) {
    this.t += dt; if (this.tick++ % 20 === 0) this.look(x, h, z);
    for (const e of this.active) for (const T of e.tracks) for (let i = 0; i < T.length; i++) { const c = T[i]; if (c.seen !== this.tick) { c.seen = this.tick; this.drive(c, i, dt); if (T[i] !== c) i--; } }
    if (this.tick % 10 === 0) { this.cars = this.cars.filter(c => !c.dead); const n = this.cars.length, A = this.active, o = {}; if (A.length && n < this.goal * .97) for (let i = 0; i < 24; i++) { const e = A[floor(this.random() * A.length)]; if (this.random() > e.T * e.L / this.spacing(e) * 2) continue; const s = e.a0 + this.random() * (e.stop - e.a0); this.at(e, s, 0, o); if (this.seen(o.x, o.y, o.z)) continue; this.spawn(e, s); }
      if (n > this.goal * 1.08 || n) for (let i = 0; i < 12 && n; i++) { const c = this.cars[floor(this.random() * n)]; if (c.dead || !(n > this.goal * 1.08 || c.wait > 100)) continue; this.place(c, o); if (!this.seen(o.x, o.y, o.z)) this.drop(c); } }
  }
}
