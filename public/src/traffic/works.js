// What TomTom reports, standing on the road: cones and a barrier around road works, barriers across closed roads, stopped cars
// at accidents and breakdowns. Everything is solid: Works puts it into the traffic, WorksView draws it.
import { atan2, ceil, clamp, floor, hypot, max, min } from '../core/maths.js';
import { FLEET } from './fleet.js';
const LANE = 3.35, PARTS = { 9: 'works', 7: 'lane', 1: 'crash', 14: 'broken' };
export class Works {
  constructor(flow) { this.flow = flow; this.sites = []; this.gates = new Map(); this.version = 0; this.from = null; }
  // the road an incident is on, near its middle and running the same way
  find(i) {
    const F = this.flow; let best = null, m = 18; for (let n = 0; n < i.P.length; n++) { const [x, z] = i.P[n], a = i.P[max(0, n - 1)], b = i.P[min(i.P.length - 1, n + 1)], hx = b[0] - a[0], hz = b[1] - a[1], hl = hypot(hx, hz);
      for (const e of F.active) { if (e.c > 3 || x < e.bb[0] - 18 || x > e.bb[1] + 18 || z < e.bb[2] - 18 || z > e.bb[3] + 18) continue; const need = e.L > 1 ? 80 : 30, off = hypot(x - i.at[0], z - i.at[1]) * .02 + (e.T < need || e.stop - e.a0 < need - 15 ? 12 : 0) + (e.L > 1 ? 0 : 3);
        for (let j = 1; j < e.P.length; j++) { const p = e.P[j - 1], q = e.P[j], l = e.C[j] - e.C[j - 1] || 1, dx = (q[0] - p[0]) / l, dz = (q[2] - p[2]) / l, t = clamp((x - p[0]) * dx + (z - p[2]) * dz, 0, l), d = hypot(p[0] + dx * t - x, p[2] + dz * t - z) + off; if (d < m && (!hl || (dx * hx + dz * hz) / hl > .7)) { m = d; best = [e, e.C[j - 1] + t]; } } } }
    return best;
  }
  build(S) {
    const F = this.flow, found = this.find(S.i), first = !S.tries || S.tries > 20; if (!found) return; S.tries = (S.tries || 0) + 1; const [e, near] = found, kind = PARTS[S.i.kind], wide = e.L > 1 && e.stop - e.a0 > 60, D = [], B = []; let ok = true;
    if (kind === 'works' || kind === 'lane') { const s0 = clamp(near, e.a0 + 42, max(e.a0 + 42, e.stop - 8)), n = wide ? 4 : 0, o = F.lane(e, 0), in_ = o - LANE / 2 + .25, out = min(e.w / 2 - .3, o + 1.3); // the kerb lane is taken for 24 m
      for (let k = 0; k < n && ok; k++) { const b = F.block(e, s0 - k * 6, 0, o, 5.3, 2.5, {}, first); b ? B.push(b) : ok = false; }
      if (!wide) { const a = max(e.a0 + 2, min(near, e.stop) - 14); for (let k = 0; k < 6 && a + k * 3 < e.stop; k++) D.push(['cone', e, a + k * 3, e.w / 2 + .15]); if (kind === 'works') D.push(['sign', e, a - .5, e.w / 2 + .9, 'works']); }
      else { for (let k = 0; k < 5; k++) D.push(['cone', e, s0 - 23.2 + k * 2, out + (in_ - out) * k / 4]); for (let k = 1; k < 6; k++) D.push(['cone', e, s0 - 15.2 + k * 2.9, in_]); if (kind === 'works') D.push(['barrier', e, s0 - 12, o + .25], ['barrier', e, s0 - .6, o + .25], ['sign', e, s0 - 21, out + .1, 'works'], ['heap', e, s0 - 6, o + .3]); } }
    else { const big = S.i.kind === 14, n = big ? 1 : 2, t = wide ? 0 : -1, w = wide ? F.lane(e, 0) : e.w / 2 + .5; let s = clamp(near, e.a0 + (wide ? 34 : 14), max(e.a0 + 14, e.stop - 6)); // the front car first
      for (let k = 0; k < n && ok; k++) { const L = FLEET.car, q = L[floor(F.random() * L.length)], b = F.block(e, s, t, w, q.l, q.w, { k: 'car', m: q.m, hazard: true, brake: k === 0, plate: floor(F.random() * 10) }, first); b ? B.push(b) : ok = false; s -= q.l + .35; }
      if (wide && ok) { const b = F.block(e, s - .7, 0, w, 6, 2, {}, first); b ? B.push(b) : ok = false; } // the space behind them, marked with cones
      for (let k = 0; k < 3; k++) D.push(['cone', e, s - 1.5 - k * 2.2, w - .9 + k * .8]); D.push(['triangle', e, s - 6.4, w]); }
    if (!ok) { B.forEach(b => F.clear(b)); return; } S.e = e; S.bodies = B; S.marks = D; this.version++;
  }
  undo(S) { S.bodies?.forEach(b => this.flow.clear(b)); S.e = S.bodies = S.marks = null; S.tries = 0; this.version++; }
  // every second or so. list: incidents, or null when live traffic is off
  step(list) {
    const F = this.flow; if (list !== this.from) { this.from = list; const old = this.sites; this.sites = (list || []).filter(i => PARTS[i.kind]).map(i => old.find(S => S.i.kind === i.kind && S.i.at[0] === i.at[0] && S.i.at[1] === i.at[1]) || { i }); for (const S of old) if (S.e && !this.sites.includes(S)) this.undo(S); }
    const [x, z] = F.eyeAt || [1e9, 0]; for (const S of this.sites) { if (S.e && !S.e.on) this.undo(S); if (!S.e && F.active.length && hypot(S.i.at[0] - x, S.i.at[1] - z) < F.radius + 400) this.build(S); }
    // a row of barriers where a closed road begins
    const shut = e => !!(F.live && list && F.live(e)?.closed), want = new Set(); if (list) for (const e of F.active) if (e.c < 4 && e.T > 6 && shut(e) && !(e.a.in.length && e.a.in.every(o => o === e.back || shut(o)))) want.add(e);
    for (const [e, G] of this.gates) if (!want.has(e) || !e.on) { G.B.forEach(b => F.clear(b)); this.gates.delete(e); this.version++; }
    for (const e of want) if (!this.gates.has(e)) { const G = { B: [], D: [] }, s = e.a0 + min(3, e.T * .3), w = e.L * LANE, n = max(1, ceil(w / 2.6)); for (let k = 0; k < n; k++) { const o = e.o + (k - (n - 1) / 2) * w / n, b = F.block(e, s, -1, o, .5, w / n - .1, {}, true); if (b) G.B.push(b); G.D.push(['barrier', e, s, o]); } G.D.push(['sign', e, s - .7, e.o, 'closed']); this.gates.set(e, G); this.version++; }
  }
  marks() { return [...this.sites.flatMap(S => S.marks || []), ...[...this.gates.values()].flatMap(G => G.D)]; }
}
export class WorksView {
  constructor(THREE, merge, scene, works) {
    this.works = works; this.seen = -1; this.O = new THREE.Object3D(); const col = (g, c) => { const k = new THREE.Color(c), n = g.attributes.position.count; g = g.index ? g.toNonIndexed() : g; const m = g.attributes.position.count; g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: m }, () => [k.r, k.g, k.b]).flat(), 3)); g.deleteAttribute('uv'); return g; }, box = (w, h, d, x, y, z, c) => col(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c), ring = (r0, r1, h, y, c) => col(new THREE.CylinderGeometry(r1, r0, h, 14).translate(0, y, 0), c);
    const cone = merge([box(.38, .04, .38, 0, .02, 0, '#d8481a'), ring(.145, .11, .2, .14, '#e8561f'), ring(.11, .086, .13, .305, '#f4f3ee'), ring(.086, .06, .14, .44, '#e8561f'), ring(.06, .044, .09, .555, '#f4f3ee'), ring(.044, .025, .12, .66, '#e8561f')]);
    const bar = merge([...[.42, .72, 1.02].flatMap(y => Array.from({ length: 6 }, (_, i) => box(.05, .2, .37, 0, y, -.925 + i * .37, i % 2 ? '#f4f3ee' : '#cf3a22'))), ...[-.95, .95].flatMap(z => [box(.06, 1.15, .06, 0, .575, z, '#8d9296'), box(.7, .05, .06, 0, .03, z, '#8d9296')])]);
    const tri = merge([col(new THREE.TorusGeometry(.24, .035, 4, 3).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).translate(0, .16, 0), '#e0301c'), box(.3, .02, .3, 0, .01, 0, '#333333')]);
    const heap = col(new THREE.ConeGeometry(1, .75, 9, 2).translate(0, .37, 0), '#8a7558');
    const M = new THREE.MeshLambertMaterial({ vertexColors: true }), many = (g, m, n) => { const q = new THREE.InstancedMesh(g, m, n); q.frustumCulled = false; q.castShadow = q.receiveShadow = true; q.count = 0; scene.add(q); return q; };
    const board = text => { const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d'); x.fillStyle = text[0]; x.fillRect(0, 0, 256, 128); x.strokeStyle = x.fillStyle = text[1]; x.lineWidth = 8; x.strokeRect(8, 8, 240, 112); x.font = '800 44px system-ui,sans-serif'; x.textAlign = 'center'; x.fillText(text[2], 128, 58, 220); x.fillText(text[3], 128, 104, 220); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return many(new THREE.PlaneGeometry(1.5, .75).rotateY(-Math.PI / 2).translate(-.05, 1.65, 0), new THREE.MeshLambertMaterial({ map: t, side: THREE.DoubleSide }), 60); };
    this.kinds = { cone: many(cone, M, 900), barrier: many(bar, M, 400), triangle: many(tri, M, 60), heap: many(heap, M, 60), works: board(['#f0a21c', '#191a1c', 'ROAD', 'WORK']), closed: board(['#c22f1e', '#ffffff', 'ROAD', 'CLOSED']), post: many(box(.06, 1.7, .06, 0, .85, 0, '#8d9296'), M, 120) };
  }
  // where roads join, their surfaces overlap: stand on the highest one
  top({ x, y, z }) { let h = y; for (const e of this.works.flow.active) { if (x < e.bb[0] - 14 || x > e.bb[1] + 14 || z < e.bb[2] - 14 || z > e.bb[3] + 14) continue; for (let i = 1; i < e.P.length; i++) { const a = e.P[i - 1], b = e.P[i], l = e.C[i] - e.C[i - 1] || 1, dx = (b[0] - a[0]) / l, dz = (b[2] - a[2]) / l, t = clamp((x - a[0]) * dx + (z - a[2]) * dz, 0, l), g = a[1] + (b[1] - a[1]) * t / l; if (g > h && g - y < 1.6 && hypot(a[0] + dx * t - x, a[2] + dz * t - z) < e.w / 2) h = g; } } return h; }
  step() { // drawn anew only when something was added or taken away
    if (this.seen === this.works.version) return; this.seen = this.works.version; const n = {}, o = {}, O = this.O, put = k => { const q = this.kinds[k], i = n[k] || 0; if (i < q.instanceMatrix.count) { q.setMatrixAt(i, O.matrix); n[k] = i + 1; } };
    for (const [k, e, s, w, text] of this.works.marks()) { this.works.flow.at(e, s, w, o); O.position.set(o.x, this.top(o) + .02, o.z); O.rotation.set(0, atan2(-o.dz, o.dx), 0); O.updateMatrix(); if (k === 'sign') { put(text); put('post'); } else put(k); }
    for (const k in this.kinds) { this.kinds[k].count = n[k] || 0; this.kinds[k].instanceMatrix.needsUpdate = true; }
  }
}
