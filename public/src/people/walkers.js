// Pedestrians: they follow the sidewalks from tools/walks.py, wait at crossings and walk around poles and each other.
// Everyone is a solid body in the same grid as the vehicles, so drivers brake for people and nobody passes through anything.
// No drawing here (main.js draws), so it can be tested on its own.
import { abs, clamp, cos, floor, hypot, max, min, mix, PI, sin, sqrt } from '../core/maths.js';
import { touch } from '../traffic/traffic.js';
const SIZE = .46, CURB = .16, RATE = .035; // body width; height of a sidewalk; people per metre of quiet sidewalk at the busiest hour (estimated)
export const strideOf = v => min(1.12, sqrt(max(0, v) / 1.25)); // how far the legs swing at this speed
export const cadence = v => { const a = strideOf(v); return v < .02 ? 0 : v * 2 * PI / (4 * .87 * sin(a * .42)); }; // steps that match the ground covered

export class Walkers {
  constructor({ traffic, height, radius = 420, limit = 1200, random = Math.random, seen = () => false }) { Object.assign(this, { traffic, height, radius, limit, random, seen, wet: null, spots: new Map(), pieces: [], active: [], people: [], posts: new Map(), lamps: new Map(), level: .5, dark: false, goal: 0, tick: 0, nid: 0, ways: new Map(), known: -1, turned: 0, loading: [], boarded: 0, landed: 0 }); }
  // ---- the network ----
  spot(x, y) { for (let i = -3; i < 4; i++) for (let j = -3; j < 4; j++) { const s = this.spots.get((x + i) * 1048576 + y + j); if (s) return s; } const s = { x: x / 10, z: -y / 10, out: [] }; this.spots.set(x * 1048576 + y, s); return s; }
  piece(o, a, b) { const C = [0]; for (let i = 1; i < o.P.length; i++) C.push(C[i - 1] + hypot(o.P[i][0] - o.P[i - 1][0], o.P[i][1] - o.P[i - 1][1])); let X0 = 1e9, X1 = -1e9, Z0 = 1e9, Z1 = -1e9; for (const [x, z] of o.P) { X0 = min(X0, x); X1 = max(X1, x); Z0 = min(Z0, z); Z1 = max(Z1, z); } Object.assign(o, { C, T: C[C.length - 1], a, b, bb: [X0, X1, Z0, Z1], on: false }); if (o.T < .05 && a === b) return; a.out.push(o); if (a !== b) b.out.push(o); this.pieces.push(o); }
  add(D) {
    for (const r of D.s) { let x = 0, y = 0; const P = [], room = [], up = [], K = []; for (let i = 2; i < r.length; i += 4) { x += r[i]; y += r[i + 1]; P.push([x / 10, -y / 10]); K.push([x, y]); room.push(r[i + 2] / 10); up.push(r[i + 3]); }
      // in small streets the walking line is the road's edge itself: beyond it is always sidewalk, on it is road
      const small = max(...room) <= .6; if (small) up.fill(1); this.piece({ kind: 0, step: small ? 0 : -.12, busy: r[0] / 100, sg: r[1], P, room, up }, this.spot(...K[0]), this.spot(...K[K.length - 1])); }
    for (const [way, a, b, c, d, painted] of D.x) this.piece({ kind: 1, way, painted, sg: 1, P: [[a / 10, -b / 10], [c / 10, -d / 10]] }, this.spot(a, b), this.spot(c, d));
    for (const [a, b, c, d] of D.l) this.piece({ kind: 2, sg: 1, P: [[a / 10, -b / 10], [c / 10, -d / 10]] }, this.spot(a, b), this.spot(c, d));
    for (const [x, y, r] of D.o) this.post(this.posts, x / 10, -y / 10, r / 100);
  }
  post(M, x, z, r) { const k = floor(x / 3) * 65536 + floor(z / 3); (M.get(k) || M.set(k, []).get(k)).push([x, z, r]); }
  lights(L) { this.lamps.clear(); for (const [x, z] of L) this.post(this.lamps, x, z, .16); } // posts of traffic lights
  solid(x, z, f) { const i = floor(x / 3), j = floor(z / 3); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const M of [this.posts, this.lamps]) { const L = M.get((i + a) * 65536 + j + b); if (L) for (const q of L) f(q); } }
  // a point s metres along a piece, u metres out from the walking line (towards the buildings)
  at(p, s, u, o) { const { C, P } = p, n = C.length - 1; let i = 1; while (i < n && C[i] < s) i++; const a = P[i - 1], b = P[i], l = C[i] - C[i - 1] || 1, f = clamp((s - C[i - 1]) / l), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l; o.room = p.kind ? p.painted ? 1.1 : .35 : max(0, min(p.room[i - 1], p.room[i]) - .1); o.low = p.kind ? -o.room : -.42; o.up = p.kind === 1 ? 0 : p.kind ? 1 : f < .5 ? p.up[i - 1] : p.up[i]; o.nx = dz * p.sg; o.nz = -dx * p.sg; u = clamp(u, o.low, o.room); o.x = a[0] + (b[0] - a[0]) * f + o.nx * u; o.z = a[1] + (b[1] - a[1]) * f + o.nz * u; return o; }
  // ---- crossing the road ----
  lanes(p) { // the lanes a crossing goes over, and where on them
    const T = this.traffic; if (this.known !== T.edges.size) { this.known = T.edges.size; this.ways.clear(); for (const e of T.edges.values()) { const w = e.id.slice(0, e.id.indexOf('.')); (this.ways.get(w) || this.ways.set(w, []).get(w)).push(e); } }
    if (p.E && p.known === this.known) return p.E; p.known = this.known; p.E = []; const x = (p.P[0][0] + p.P[1][0]) / 2, z = (p.P[0][1] + p.P[1][1]) / 2;
    for (const e of this.ways.get(String(p.way)) || []) for (let i = 1; i < e.P.length; i++) { const a = e.P[i - 1], b = e.P[i], X = b[0] - a[0], Z = b[2] - a[2], f = clamp(((x - a[0]) * X + (z - a[2]) * Z) / (X * X + Z * Z || 1)); if (hypot(a[0] + X * f - x, a[2] + Z * f - z) < 1.5) { p.E.push([e, mix(e.C[i - 1], e.C[i], f)]); break; } }
    return p.E;
  }
  may(w, p) { // green for people is red for this road; elsewhere they wait for a gap, or step out when drivers have room to stop
    const T = this.traffic, need = p.T / w.pace + .6; let guarded = false;
    for (const [e, s] of this.lanes(p)) if (e.sig && e.T - s < 30) { if (w.wait < 75 && !(T.light(e.sig, e.f) === 2 && T.light(e.sig, e.f, need * .6) === 2 && T.light(e.sig, e.f, need) === 2)) return false; guarded = true; }
    for (const [e, s] of this.lanes(p)) for (const L of e.tracks) for (const c of L) { const d = s - c.s; if (d < -c.l || d > 60) continue; if (d < c.l * .3 + 1.2 && d > -c.l * .9) return false; if (d < 0 || c.v < .4) continue; const stops = d > c.v * c.v / 3.5 + 5; if (guarded ? !stops : !(d > c.v * need + 3 || (stops && w.wait > (p.painted ? 2 : 7)))) return false; }
    return true;
  }
  next(w) { // choose where to go at the end of a piece
    const n = w.dir > 0 ? w.p.b : w.p.a, L = []; let sum = 0; for (const q of n.out) { if (q === w.p || !q.on || (q.kind === 1 && w.crossed > 0)) continue; sum += q.kind === 1 ? q.painted ? 1.6 : .9 : 1; L.push([sum, q]); }
    if (!L.length) return null; const r = this.random() * sum, q = L.find(o => o[0] >= r)[1]; return { p: q, dir: q.a === n ? 1 : -1 };
  }
  // ---- getting on and off buses and jeepneys ----
  // buses have the door at the front on the kerb side; jeepneys are entered from the back
  door(c, o) { const [a, b] = c.k === 'bus' ? [4.6, c.w / 2 + .42] : [-c.l / 2 - .45, .45]; o.x = (c.x + c.rx) / 2 + c.dx * a - c.dz * b; o.z = (c.z + c.rz) / 2 + c.dz * a + c.dx * b; return o; }
  nearest(x, z, r) { let best = null, m = r; for (const p of this.active) { const b = p.bb; if (p.kind || x < b[0] - r || x > b[1] + r || z < b[2] - r || z > b[3] + r) continue; for (let i = 1; i < p.P.length; i++) { const [ax, az] = p.P[i - 1], X = p.P[i][0] - ax, Z = p.P[i][1] - az, f = clamp(((x - ax) * X + (z - az) * Z) / (X * X + Z * Z || 1)), d = hypot(ax + X * f - x, az + Z * f - z); if (d < m) { m = d; best = { p, s: p.C[i - 1] + (p.C[i] - p.C[i - 1]) * f }; } } } return best; }
  stops(dt, x, z) {
    const T = this.traffic, o = this.tmp3 ||= {}, R2 = this.radius ** 2; for (const c of T.loads.splice(0)) { if (c.dead || !c.load || (c.x - x) ** 2 + (c.z - z) ** 2 > R2) continue; this.loading.push(c); this.stopped = (this.stopped || 0) + 1; c.load.off = 1 + floor(this.random() * (c.k === 'bus' ? 4 : 3)); c.load.next = .8; this.door(c, o); let n = 1 + floor(this.random() * 3); const near = this.people.filter(w => !w.dead && !w.board && !w.cross && !w.p.kind && !w.at_ && (w.x - o.x) ** 2 + (w.z - o.z) ** 2 < (w.waits ? 500 : 196)).sort((a, b) => !!b.waits - !!a.waits); for (const w of near) if (n-- > 0) { w.board = c; w.then = null; w.pause = 0; } }
    this.loading = this.loading.filter(c => !c.dead && c.load); for (const c of this.loading) { const L = c.load; if ((L.next -= dt) < 0 && L.off > 0) { L.off--; L.next = .9 + this.random() * .7; this.land(c); } if (T.t - L.t < 30 && this.people.some(w => w.board === c && !w.dead)) c.halt = max(c.halt, 1.2); }
    // a few people wait at every mapped stop
    if (this.tick % 40 === 7) for (const e of T.active) { if (!e.halts?.length) continue; for (const h of e.halts) { if (!h.bus) continue; const q = T.at(e, h.s, e.w / 2 + 1, o); if ((o.x - x) ** 2 + (o.z - z) ** 2 > R2) continue; if (!h.spot || !h.spot.p.on) h.spot = this.nearest(o.x, o.z, 9); if (!h.spot) continue; const n = this.people.filter(w => w.waits === h && !w.dead).length, want = floor((2 + floor(h.s) % 5) * (.4 + this.level)); if (n < want && (!h.met || !this.seen(q.x, q.y + 1, q.z))) for (let i = h.met ? want - 1 : n; i < want; i++) { const w = this.spawn(h.spot.p, clamp(h.spot.s + (this.random() - .5) * 6, 0, h.spot.p.T)); if (w) { w.waits = h; w.pause = 60 + this.random() * 150; w.v = w.go_ = 0; } } h.met = true; } }
  }
  land(c) { const o = this.door(c, this.tmp4 ||= {}), q = this.nearest(o.x, o.z, 14); let w = null; if (!q) { this.far = (this.far || 0) + 1; return; } for (let i = 0; i < 6 && !w; i++) w = this.spawn(q.p, clamp(q.s + (i ? (this.random() - .5) * 8 : 0), 0, q.p.T)); if (!w) { this.full = (this.full || 0) + 1; return; } const old = [w.x, w.z]; w.x = w.rx = o.x; w.z = w.rz = o.z; if (this.traffic.around(o.x, o.z).some(p => p !== w && p.k === 'person' && hypot(p.x - o.x, p.z - o.z) < SIZE)) { [w.x, w.z] = old; this.drop(w); return; } this.traffic.file(w); w.pause = 0; w.lift = 0; w.cross = true; w.y = this.height(w.x, w.z); w.v = w.go_ = .3; this.landed++; }
  // ---- one person ----
  around(w) { w.dir = -w.dir; w.then = null; w.wait = 0; this.turned++; if (w.p.kind === 1) return; w.u = clamp(w.u + (this.random() - .5) * .3, 0, 1.6); }
  free(w, x, z) { // would this step touch someone or something? Moving apart is always fine
    const T = this.traffic; let hit = null; for (const o of T.around(x, z)) { if (o === w || abs(o.y - w.y) > 2.4) continue; if (o.k === 'person') { const d = hypot(o.x - x, o.z - z); if (d < SIZE && d < hypot(o.x - w.x, o.z - w.z)) { hit = o; break; } } else { const X = (o.x + o.rx) / 2, Z = (o.z + o.rz) / 2; if ((X - x) ** 2 + (Z - z) ** 2 < (o.l / 2 + 2) ** 2 && touch(x, z, 1, 0, .3, .3, X, Z, o.dx, o.dz, o.l / 2, o.w / 2) && !(touch(w.x, w.z, 1, 0, .3, .3, X, Z, o.dx, o.dz, o.l / 2, o.w / 2) && hypot(X - x, Z - z) > hypot(X - w.x, Z - w.z))) { hit = o; break; } } }
    if (!hit && this.wet) { const d = this.wet(x, z); if (d > .6 && d > this.wet(w.x, w.z)) return { k: 'water' }; } // nobody wades in above the knee
    if (!hit) this.solid(x, z, q => { const d = hypot(q[0] - x, q[1] - z); if (d < q[2] + .2 && d < hypot(q[0] - w.x, q[1] - w.z)) hit = q; }); return hit;
  }
  walk(w, dt) {
    const o = this.tmp ||= {}, q = this.tmp2 ||= {}; w.age += dt; w.crossed -= dt; let want = w.pace * (w.p.kind === 1 ? 1.12 : 1);
    if (w.pause > 0) { w.pause -= dt; want = 0; } else if (w.p.kind === 0 && !w.then && this.random() < dt * .006) w.pause = 4 + this.random() * 16; // someone stops to look or wait
    // the goal runs ahead along the way; the person follows it, which rounds off every corner
    const c = w.board; if (c && (c.dead || !c.load)) { w.board = null; w.waits = null; } this.at(w.p, w.s, w.u, o); if (w.board) { this.door(c, o); w.cross = true; want = w.pace * 1.25; if (hypot(o.x - w.x, o.z - w.z) < .5) { this.boarded++; this.drop(w); return; } } else for (let i = 0; i < 6 && hypot(o.x - w.x, o.z - w.z) < .45; i++) {
      const end = w.dir > 0 ? w.p.T - w.s : w.s; if (end > .02) { w.s += w.dir * min(.15, end); this.at(w.p, w.s, w.u, o); continue; }
      w.then ||= this.next(w); if (!w.then) { if (hypot(o.x - w.x, o.z - w.z) < .4) this.around(w); break; }
      if (w.then.p.kind === 1) { const near = hypot(o.x - w.x, o.z - w.z) < .3 + (w.held ? 1.3 : 0); if (!near) break; if (!this.may(w, w.then.p)) { want = 0; w.held = false; w.at_ = true; if (w.wait > 95) this.around(w); break; } }
      const last = w.p; w.p = w.then.p; w.dir = w.then.dir; w.s = w.dir > 0 ? 0 : w.p.T; w.then = null; w.at_ = false; if (w.p.kind === 1) { w.cross = true; w.u = (this.random() - .5) * 1.4; } else if (last.kind === 1) { w.crossed = 12; w.u = w.like; } this.at(w.p, w.s, w.u, o);
    }
    if (w.cross && !w.board && w.p.kind !== 1 && hypot(o.x - w.x, o.z - w.z) < 1) w.cross = false;
    let gx = o.x - w.x, gz = o.z - w.z; const gl = hypot(gx, gz) || 1; gx /= gl; gz /= gl; if (gl < .06) want = 0;
    // step aside for whatever stands or comes in the way, keeping right when in doubt
    if (want > 0 && (this.tick + w.id) % 3 === 0) { let push = 0, slow = 1; const see = (x, z, r, away) => { const X = x - w.x, Z = z - w.z, f = X * gx + Z * gz, side = X * -gz + Z * gx; if (f < .05 || f > (away ? 1.6 : 2.6) || abs(side) > r + .3) return; push += (abs(side) < .05 ? -1 : -Math.sign(side)) * (1.2 - f * .3) * (abs(side) < .05 ? -1 : 1); if (away && f < .9) slow = .6; };
      for (const c of this.traffic.around(w.x, w.z)) if (c.k === 'person' && c !== w) see(c.x, c.z, .46, c.v > .3 && c.dx * gx + c.dz * gz > .5); this.solid(w.x, w.z, c => see(c[0], c[1], c[2] + .22, false)); w.push = clamp(push, -1, 1); w.slow = slow; }
    if (want > 0) { const right = w.board ? 0 : -gz * o.nx + gx * o.nz, a = w.push * (right >= 0 ? 1 : -1); w.u = clamp(a ? w.u + a * dt * 1.1 : w.u + clamp((w.p.kind === 1 ? w.u : w.like) - w.u, -dt * .25, dt * .25), o.low, o.room); want *= w.slow; }
    w.v += clamp(want - w.v, -4 * dt, 1.8 * dt); let moved = 0;
    if (w.v > .01 && want > 0) { const d = min(w.v * dt, gl); let x = w.x + gx * d, z = w.z + gz * d, hit = this.free(w, x, z); if (hit) { for (const k of [.9, -.9, 1.7, -1.7]) { const c = cos(k), s = sin(k), X = w.x + (gx * c - gz * s) * d * .7, Z = w.z + (gx * s + gz * c) * d * .7; if (abs(k) > 1 && w.wait < .6) break; if (hypot(X - o.x, Z - o.z) < .8 && !this.free(w, X, Z)) { x = X; z = Z; hit = null; break; } } }
      if (hit) { w.v = 0; w.held = hit.k === 'person'; } else { moved = hypot(x - w.x, z - w.z); w.x = w.rx = x; w.z = w.rz = z; this.traffic.file(w); } }
    // turn the body towards where it is going; someone waiting to cross faces the road
    let hx = gx, hz = gz; if (w.at_ && w.then) { const e = w.dir > 0 ? w.p.b : w.p.a, f = w.then.p.a === e ? w.then.p.b : w.then.p.a, l = hypot(f.x - e.x, f.z - e.z) || 1; hx = (f.x - e.x) / l; hz = (f.z - e.z) / l; } else if (moved < 1e-4) { hx = w.dx; hz = w.dz; }
    const t = min(1, dt * 7), X = mix(w.dx, hx, t) + (w.dx * hx + w.dz * hz < -.9 ? -w.dz * .2 : 0), Z = mix(w.dz, hz, t) + (w.dx * hx + w.dz * hz < -.9 ? w.dx * .2 : 0), l = hypot(X, Z) || 1; w.dx = X / l; w.dz = Z / l;
    const real = moved / dt; w.go_ += (real - w.go_) * min(1, dt * 6); w.phase += cadence(w.go_) * dt; w.wait = moved < .1 * dt && w.pause <= 0 ? w.wait + dt : max(0, w.wait - dt * 4);
    this.at(w.p, w.s, w.u, q); const lift = w.cross ? 0 : q.up && w.u > (w.p.step ?? -.12) ? CURB : 0; w.lift += clamp(lift - w.lift, -dt * .6, dt * .6); w.y = this.height(w.x, w.z) + w.lift;
    if (!w.at_ && w.wait > 3 + (w.id & 3)) this.around(w); // no way through here: turn back
  }
  // ---- how many, and where ----
  share(p) { return p.kind ? 0 : p.T * p.busy * RATE * this.level; }
  spawn(p, s) { const w = { k: 'person', id: -(++this.nid), l: SIZE, w: SIZE, p, s, dir: this.random() < .5 ? 1 : -1, like: 0, u: 0, x: 0, y: 0, z: 0, rx: 0, rz: 0, dx: 1, dz: 0, v: 0, g: 0, go_: 0, pace: 1 + this.random() * .5, phase: this.random() * 6.3, wait: 0, pause: this.random() < .1 ? 5 + this.random() * 25 : 0, push: 0, slow: 1, lift: 0, age: 0, crossed: this.random() * 20, cross: false, then: null, held: false, at_: false, eye: null, go: null, dead: false, cell: -1, tint: this.random(), tint2: this.random(), tall: .93 + this.random() * .12, dark: this.dark };
    const o = this.at(p, s, 0, {}); w.like = w.u = o.room * (.1 + this.random() * .85); this.at(p, s, w.u, o); w.x = w.rx = o.x; w.z = w.rz = o.z; w.lift = o.up && w.u > (p.step ?? -.12) ? CURB : 0; w.y = this.height(w.x, w.z) + w.lift; w.dx = -o.nz * w.dir * p.sg; w.dz = o.nx * w.dir * p.sg; w.v = w.go_ = w.pause ? 0 : w.pace;
    let ok = true; for (const c of this.traffic.around(w.x, w.z)) if (abs(c.y - w.y) < 2.4 && (c.k === 'person' ? hypot(c.x - w.x, c.z - w.z) < .6 : touch(w.x, w.z, 1, 0, .4, .4, (c.x + c.rx) / 2, (c.z + c.rz) / 2, c.dx, c.dz, c.l / 2, c.w / 2))) { ok = false; break; } if (ok) this.solid(w.x, w.z, q => { if (hypot(q[0] - w.x, q[1] - w.z) < q[2] + .25) ok = false; });
    if (!ok || this.wet && this.wet(w.x, w.z) > .6) return null; this.traffic.file(w); this.people.push(w); return w; }
  drop(w) { this.traffic.unfile(w); w.dead = true; }
  plans() { let n = 0; this.table = this.active.map(p => n += this.share(p)); this.thin = max(1, n / this.limit); this.goal = n / this.thin; }
  look(x, h, z) { const R = this.radius, act = [], fresh = []; for (const p of this.pieces) { const b = p.bb, on = hypot(max(b[0] - x, 0, x - b[1]), h, max(b[2] - z, 0, z - b[3])) < R * (p.on ? 1.12 : 1); if (on) { act.push(p); if (!p.on) fresh.push(p); } p.on = on; } this.active = act; this.plans(); for (const w of this.people) if (!w.p.on) this.drop(w); for (const p of fresh) for (let n = floor(this.share(p) / this.thin + this.random()); n > 0; n--) this.spawn(p, this.random() * p.T); }
  step(dt, x, h, z) {
    if (this.tick++ % 20 === 0) this.look(x, h, z);
    for (const w of this.people) { if (w.dead) continue; const far = (w.x - x) ** 2 + (w.z - z) ** 2 + h * h, every = far < 10000 ? 1 : far < 40000 ? 2 : 3; w.lag = (w.lag || 0) + dt; if ((this.tick - w.id) % every) continue; const d = min(.12, w.lag); w.lag = 0; this.walk(w, d); }
    this.stops(dt, x, z); if (this.tick % 10 || !this.active.length) return; this.people = this.people.filter(w => !w.dead); const N = this.people.length, A = this.table, all = A[A.length - 1];
    // people come and go only out of sight
    for (let i = 0; i < 8 && N + i < this.goal * .98; i++) { const r = this.random() * all; let lo = 0, hi = A.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; A[m] > r ? hi = m : lo = m + 1; } const p = this.active[lo], s = this.random() * p.T, o = this.at(p, s, 0, {}); if (!this.seen(o.x, this.height(o.x, o.z) + 1, o.z)) this.spawn(p, s); }
    for (let i = 0; i < 10 && N > this.goal * 1.05 + 1; i++) { const w = this.people[floor(this.random() * N)]; if (!w.dead && !this.seen(w.x, w.y + 1, w.z)) this.drop(w); }
  }
}
