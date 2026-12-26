// Traffic enforcers: one at every big junction. Each looks at its own junction once a second, works out what is going wrong
// and gives instructions. It is a set of rules inside the simulation, not an online service. No drawing here (see main.js).
//
// What an enforcer sees: how many vehicles queue at each approach, how long the first has waited, whether the road beyond has
// room, how full the junction itself is, and people on the crossings. What it can do:
//   at lights    end a green that nobody uses, or keep a green a little longer for a long queue. Yellow and the pause stay.
//   without      wave the most urgent approach through, then the next in turn
//   everywhere   untie vehicles that block each other, and wave on drivers who stand still although their way is free
import { abs, atan2, clamp, hypot, max, min } from '../core/maths.js';
const REACH = 70, MERGE = 48, MOST = 40;
export class Enforcers {
  constructor(traffic, { height = () => 0, radius = 600 } = {}) { Object.assign(this, { T: traffic, height, radius, posts: new Map(), list: [], seen: 0, next: 0, done: { cut: 0, longer: 0, waved: 0, called: 0, untied: 0 } }); }
  // ---- which junctions belong together, and where the enforcer stands ----
  // everything joined by short pieces of road is one junction, so a rotonda has one enforcer who sees all of it
  site(n0) {
    const T = this.T, N = new Set([n0]), todo = [n0], S = new Set(); while (todo.length && N.size < 40) { const n = todo.pop(), go = m => { if (!N.has(m) && hypot(m.x - n0.x, m.z - n0.z) < 90) { N.add(m); todo.push(m); } }; for (const e of n.out) if (e.T < MERGE) go(e.b); for (const e of n.in) { if (e.T < MERGE) go(e.a); if (e.sig) S.add(e.sig); } }
    const into = [], inside = []; for (const n of N) for (const e of n.in) (N.has(e.a) ? inside : into).push(e); return { N: [...N], into, inside, lights: [...S] };
  }
  look(x, h, z) {
    const T = this.T, R = this.radius; for (const [k, p] of this.posts) if (hypot(p.x - x, h, p.z - z) > R * 1.25) { T.unfile(p.body); this.posts.delete(k); for (const e of p.into) e.wave = 0; }
    if (h > R) { this.list = [...this.posts.values()]; return; } const free = []; for (const e of T.active) { const n = e.b; if (!n.r || n.in.length < 2 || n.out.length < 1 || hypot(n.x - x, h, n.z - z) > R || n.site === n.ver) continue; free.push(n); } free.sort((a, b) => hypot(a.x - x, a.z - z) - hypot(b.x - x, b.z - z));
    for (const n of free.slice(0, 12)) { if (n.site === n.ver) continue; const s = this.site(n); for (const m of s.N) m.site = m.ver; if ([...this.posts.values()].some(p => p.N.some(m => s.N.includes(m)))) continue; const big = s.into.filter(e => e.c <= 2); if (big.length < 3 || big.reduce((a, e) => a + e.L, 0) < 5 || this.posts.size >= MOST) continue; const at = this.stand(s, big); if (!at) continue;
      const y = this.height(at[0], at[1]); const p = { ...s, k: n.k, x: at[0], z: at[1], y, face: 0, sign: 'watch', at: null, busy: 0, until: 0, turn: new Map(), id: 1e6 + this.seen++ }; p.ring = s.inside.length > 3 && !s.lights.length;
      p.body = { k: 'person', id: -1e7 - p.id, x: p.x, z: p.z, rx: p.x, rz: p.z, y: y + .3, dx: 1, dz: 0, l: .9, w: .9, v: 0, g: 0, pn: 0, wait: 0, go: null, eye: null, cross: false, cell: -1, post: true }; T.file(p.body); this.posts.set(n.k, p); }
    this.list = [...this.posts.values()];
  }
  // a spot off the lanes with a view of the junction, near the busiest approach
  stand(s, big) {
    const T = this.T, o = {}, B = big.reduce((a, e) => e.L > a.L ? e : a), X = s.N.reduce((a, n) => a + n.x, 0) / s.N.length, Z = s.N.reduce((a, n) => a + n.z, 0) / s.N.length; T.at(B, B.stop, 0, o); const bx = o.x, bz = o.z, E = new Set([...s.into, ...s.inside, ...s.N.flatMap(n => n.out)]), L = [];
    for (const n of s.N) for (const e of [...n.in, ...n.out]) if (abs(e.P[0][1] - this.height(e.P[0][0], e.P[0][2])) > 3) return null; // not on a raised road
    for (const e of E) { for (let d = 0; d <= e.T; d += 3) { if (d > 60 && e.T - d > 60) continue; T.at(e, d, e.o, o); L.push([o.x, o.z, e.w / 2 + 1]); } } for (const n of s.N) for (const e of n.in) for (const q of e.conn.values()) for (const p of q.pts) L.push([p[0], p[1], 2.4]);
    let best = null, cost = 1e9; for (let a = -45; a <= 45; a += 1.5) for (let b = -45; b <= 45; b += 1.5) { const x = X + a, z = Z + b, c = hypot(a, b) * .3 + hypot(x - bx, z - bz); if (c >= cost) continue; if (L.some(l => (l[0] - x) ** 2 + (l[1] - z) ** 2 < l[2] * l[2])) continue; cost = c; best = [x, z]; } return best;
  }
  // ---- what is going on ----
  // can this vehicle leave the junction again once it is in?
  room(c) { let d = 0; for (const l of c.r) { const L = l.e.tracks[l.t], z = L[L.length - 1]; if (z && z !== c) return z.v > 1.5 || d + z.s - z.l * .8 - l.e.a0 > c.l + 1; d += l.e.T; if (d > c.l + 6) break; } return true; }
  free(c) { const T = this.T, o = this.o ||= {}; if (!this.room(c)) return false; for (let d = 1; d < 5.5; d += 1.1) { T.way(c, c.l * .2 + d, o); for (const b of T.around(o.x, o.z)) { if (b === c || abs(b.y - o.y) > 2.6) continue; const x = o.x - (b.x + b.rx) / 2, z = o.z - (b.z + b.rz) / 2, u = max(0, abs(x * b.dx + z * b.dz) - b.l / 2), v = max(0, abs(-x * b.dz + z * b.dx) - b.w / 2); if (u * u + v * v < (c.w / 2 + .1) ** 2) return false; } } return true; }
  queue(e) { let n = 0, wait = 0, come = 0, lanes = 0, open = 0, first = null; for (const L of e.tracks) { let front = null; for (const c of L) { if (c.go || c.s < e.stop - REACH) continue; come++; front ||= c; if (c.v < 1.2) n++; if (c.wait > wait && !(c.halt > 0)) wait = c.wait; } if (front) { lanes++; if (this.room(front)) { open++; if (!first || front.wait > first.wait) first = front; } } } return { e, n, come, wait, first, open: lanes ? open / lanes : 0 }; }
  people(p) { return this.T.cars.length && p.N.some(n => { for (const o of this.T.around(n.x, n.z)) if (o.k === 'person' && o.cross) return true; return false; }); }
  point(p, sign, c) { p.sign = sign; p.at = c; p.told = this.T.t; }
  // ---- what to do about it ----
  think(p) {
    const T = this.T, t = T.t, Q = p.into.filter(e => e.on).map(e => this.queue(e)); let stuck = 0, tied = null; const A = new Set(); for (const e of p.inside) for (const L of e.tracks) for (const c of L) A.add(c); for (const n of p.N) for (const o of n.on) if (!o.c.dead) A.add(o.c);
    for (const c of A) if (c.wait > 3 && !(c.halt > 0) && c.held !== 1) { stuck++; if (!tied || c.wait > tied.wait) tied = c; } p.busy = Q.reduce((a, q) => a + q.n, 0) + stuck; p.stuck = stuck;
    // vehicles that block each other inside: sort out the one that has waited longest
    if (tied && tied.wait > 4) { if (T.untie(tied)) { this.done.untied++; this.point(p, 'go', tied); } else if (!T.stuckOn(tied)) { tied.first = t + 5; this.point(p, 'go', tied); } }
    // a driver who stands still although the way is free is waved on; nobody is ever kept waiting for an empty road
    let calls = 0; for (const c of [...A, ...Q.map(q => q.first), ...Q.flatMap(q => q.wait > 4 ? q.e.tracks.map(L => L.find(c => !c.go)) : [])]) { if (!c || c.dead || calls > 3 || c.wait < 3 || c.held === 1 || c.halt > 0 || c.first > t || c.back > 0 || c.s < c.e.stop - 25 && !c.go || !this.free(c)) continue; c.first = t + 5; c.aim = 0; if (c.to) c.to = null; calls++; this.done.called++; this.point(p, 'go', c); }
    for (const s of p.lights) this.lights(p, s, Q); if (p.lights.length) { if (t - (p.told ?? -9) > 5) { const g = Q.filter(q => q.e.sig && !T.light(q.e.sig, q.e.f)).sort((a, b) => b.come - a.come)[0], r = Q.filter(q => q.e.sig && T.light(q.e.sig, q.e.f) === 2).sort((a, b) => b.n - a.n)[0]; if (g?.first && g.n) this.point(p, 'go', g.first); else if (r?.first && r.n > 1) this.point(p, 'stop', r.first); else p.sign = 'watch'; } return; }
    if (t < p.until) return;
    const L = Q.filter(q => q.n > 1 && q.first && q.wait > 6 && q.open > 0); if (!L.length) { p.sign = 'watch'; return; } // the lights and rules manage by themselves
    const worth = q => (q.n + q.wait * .6 + min(40, t - (p.turn.get(q.e) ?? t - 20)) * .25) * (.15 + q.open), b = L.sort((a, c) => worth(c) - worth(a))[0], time = clamp(4 + b.n * 1.1, 6, 13); p.turn.set(b.e, t); p.until = t + time + 1; b.e.wave = t + time; b.first.first = t + 5; this.done.waved++; this.point(p, 'go', b.first);
  }
  lights(p, s, Q) {
    const T = this.T, whole = s.main + s.side + 10, t = ((T.t + s.off) % whole + whole) % whole, side = t >= s.main + 5; if (s.n < 2) { if (t >= s.main) return; } const f = side ? 1 : 0, u = side ? t - s.main - 5 : t, end = side ? s.side : s.main; if (u >= end) return; // yellow, or the pause after it
    let mine = 0, other = 0, come = 0, wait = 0; for (const q of Q) { if (q.e.sig !== s) continue; if (q.e.f === f) { mine += q.n * q.open; come += q.come * max(.2, q.open); } else { other += q.n * max(.2, q.open); wait = max(wait, q.wait); } } if (s.n < 2) other += this.wants(p) ? 3 : 0;
    if (u > 7 && end - u > 3 && other > 1.5 && (come < 1 || come < 2.5 && other > 6) && !this.people(p)) { s.off += end - u; this.done.cut++; const q = Q.filter(q => q.e.sig === s && q.e.f !== f && q.first).sort((a, b) => b.n - a.n)[0]; if (q) this.point(p, 'go', q.first); }
    else if (end - u < 1.6 && (s.more || 0) < 24 && come > 3 && come > other * 1.4 && wait < 60) { s.off -= 1.05; s.more = (s.more || 0) + 1; if (s.more === 1) this.done.longer++; const q = Q.filter(q => q.e.sig === s && q.e.f !== f && q.first)[0]; if (q) this.point(p, 'stop', q.first); }
    else if (u < 3) s.more = 0;
  }
  wants(p) { for (const n of p.N) for (const o of this.T.around(n.x, n.z)) if (o.k === 'person' && !o.post && o.v < .1) return true; return false; }
  step(dt, x, h, z) {
    const T = this.T; if (T.t > this.next) { this.next = T.t + 1; this.look(x, h, z); }
    for (const p of this.list) { p.clock = (p.clock ?? (p.id * .37) % 1) + dt; if (p.clock >= 1) { p.clock = 0; this.think(p); } if (p.at?.dead) p.at = null; if (p.at) { const a = atan2(-(p.at.z - p.z), p.at.x - p.x), d = atan2(Math.sin(a - p.face), Math.cos(a - p.face)); p.face += clamp(d, -2.6 * dt, 2.6 * dt); } }
  }
}
