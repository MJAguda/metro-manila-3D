// People on the streets and traffic enforcers, drawn. walkers.js and enforcers.js work out what they do.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as THREE from 'three';
import { atan2, ceil, floor, hypot, min, sin } from '../core/common.js';
import { CITYS, H } from '../map/cities.js';
import { ARM, CARRIED, ENFORCER, PEOPLE, figureMaterial, shadowMaterial } from './figures.js';
import { BODIES, bodyOf, hand, umbrella, wanted } from './real.js';
import { Walkers, strideOf } from './walkers.js';
import { Enforcers } from '../traffic/enforcers.js';
import { FLOW, gap2 } from '../traffic/flow.js';
import { FULL, HAIR, HATS, NEARBY, O, SKINS, SOULS, codes, crowd, drawn, fade, inView, many, pickOf, put, sent } from '../view/instances.js';
import { WEAK, camera, skyU } from '../view/stage.js';
const manM = figureMaterial((s, c) => fade(s, c, NEARBY), { walks: true }), manS = shadowMaterial(skyU.sunD, (s, c) => fade(s, c, NEARBY), true), MEN = PEOPLE.map(L => L.map((g, i) => crowd(g, manM, i < 2 && manS, [120, 400, SOULS][i])));
const crowds = () => [...MEN.flat(), ...CAST, UMB, ...BODIES.flatMap(b => b.f || [])]; let EVERY = [];
const FOLK = new Walkers({ traffic: FLOW, height: H, radius: NEARBY * 1.06, limit: SOULS, seen: (x, y, z) => hypot(x - camera.position.x, y - camera.position.y, z - camera.position.z) < NEARBY * .94 && inView(x, y, z) });
// traffic enforcers: worked out in enforcers.js, drawn here with arms that signal what they tell drivers
FLOW.enforcers = new Enforcers(FLOW, { height: H, radius: NEARBY * 1.5 });
const CHIEF = ENFORCER.map((g, i) => crowd(g, manM, manS, 40)), ARMS = ARM.map(g => crowd(g, manM, manS, 80)), STAND = many(mergeGeometries([new THREE.CylinderGeometry(.5, .54, .3, 20).translate(0, .15, 0), new THREE.CylinderGeometry(.545, .545, .08, 20).translate(0, .16, 0)].map((g, i) => { const c = new THREE.Color(i ? '#1d1d1f' : '#e2b01c'), n = g.attributes.position.count; g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3)); return g; })), new THREE.MeshLambertMaterial({ vertexColors: true }), 40, true), UNIFORM = codes(['#7fa3c7', '#1f2940', '#1f2940', '#12141a']), B4 = new THREE.Matrix4();
function chiefs(cx, cy, cz) {
  for (const f of [...CHIEF, ...ARMS]) f.n = 0; let k = 0; const t = FLOW.t;
  for (const p of FLOW.enforcers.list) { const d = hypot(p.x - cx, p.y - cy, p.z - cz); if (d > NEARBY * .95 || !inView(p.x, p.y + 1, p.z)) continue; const q = d < 26 ? 0 : 1, f = CHIEF[q], a = ARMS[q]; if (f.n >= f.most) break; const y = p.y + .3; O.rotation.set(0, 0, 0); O.scale.setScalar(1); O.position.set(p.x, p.y, p.z); O.updateMatrix(); STAND.setMatrixAt(k, O.matrix); STAND.setColorAt(k++, FULL);
    const told = p.at && t - p.told < 6 ? p.sign : 'watch', go = told === 'go', stop = told === 'stop', want = go ? [1.25 + sin(t * 5.2) * .55, .12, .1, 1.35] : stop ? [1.75, .06, .15, .1] : [.08 + sin(t * .8 + p.id) * .04, .07, .08, .07]; p.pose ||= want.slice(); for (let i = 0; i < 4; i++) p.pose[i] += (want[i] - p.pose[i]) * .14; const [ra, rs, la, ls] = p.pose;
    O.position.set(p.x, y, p.z); O.rotation.set(0, p.face, 0, 'YXZ'); O.updateMatrix(); const dye = [HAIR[0], UNIFORM[0], UNIFORM[1], SKINS[p.id % SKINS.length]], M = B4.copy(O.matrix); put(f, dye, sin(t * .5 + p.id) * .1, .02, 0, UNIFORM[2]);
    // right arm forward and up, left arm out to the side
    for (const [z, up, out] of [[.19, ra, -rs], [-.19, la, ls]]) { O.position.set(0, 1.385, z); O.rotation.set(out, 0, up, 'XZY'); O.updateMatrix(); O.matrix.premultiply(M); put(a, dye, 0, 0, 0, UNIFORM[3]); } }
  CHIEF.forEach(drawn); ARMS.forEach(drawn); sent(STAND, k);
}
// ---- what someone looks like, from two random numbers: a body, clothes, height, and an umbrella against the sun
const REAL = { r: WEAK ? 40 : 55, far: WEAK ? 40 : 55, most: WEAK ? 45 : 100, now: 0 }, GRIP = [0, 0, 0, 0], NONE = [0, 0, 0, 0], held = (s, c) => fade(s, c, NEARBY), UMB = crowd(mergeGeometries(umbrella()), figureMaterial(held, { head: CARRIED }), null, 60), CAST = PEOPLE.map(L => { const f = crowd(L[1].clone(), manM, manS, 60); f.q.visible = false; return f; }) /* the simple figures cast the shadows of the realistic people, which is much quicker */, SHIRTS = codes(['#e8e4da', '#c9c5b8', '#4a6a8c', '#2e3b52', '#a8413a', '#66785a', '#d68f98', '#3a3d43', '#c79a45', '#7d9aa6', '#6d4a72', '#2f6d68', '#b3694f', '#3f6fae']), SLACKS = codes(['#33507a', '#2b2d33', '#6f6350', '#3c4658', '#80858a', '#232730']);
const OWN = new Map(BODIES.map(b => [b, codes([b.top, b.legs, b.skin])])), part = n => n - floor(n);
function dressed(b, u) { const own = OWN.get(b), top = b.dyes && part(u * 31) > .3 ? pickOf(SHIRTS, part(u * 173)) : -1, legs = b.dyes && part(u * 13) > .45 ? pickOf(SLACKS, part(u * 97)) : -1; return { top, legs, far: [top < 0 ? own[0] : top, legs < 0 ? own[1] : legs, own[2]] }; }
function looks(w) {
  const u = w.tint2, b = bodyOf(w.tint), rain = !w.dark && b.kind < 2 && part(u * 59) < (b.kind ? .2 : .06);
  return { b, ...dressed(b, u), rain, tall: w.tall * .93, kind: rain ? 6 + b.kind : b.kind, hat: b.kind === 3 ? CAPS[b.id === 'builder' ? 0 : 1] : pickOf(rain ? HATS : SHOES, part(u * 41)) };
}
const CAPS = codes(['#e9e9e6', '#17181a']), SHOES = codes(['#1c1b1d', '#4a3a2e', '#d9d7d0', '#5d6064']);
function people(dt, cx, cz, g0) { chiefs(cx, camera.position.y, cz); if (g0 > NEARBY * 1.5 && !FOLK.people.length) { EVERY = crowds(); for (const f of EVERY) { f.n = 0; f.q.count = 0; if (f.s) f.s.count = 0; } return; } if (dt > 0) { const n = ceil(dt / .05); for (let i = 0; i < n; i++) FOLK.step(dt / n, cx, g0, cz); } EVERY = crowds(); for (const f of EVERY) f.n = 0; const cy = camera.position.y;
  // close by people are realistic, as many as the computer can carry; the circle shrinks when the street is crowded
  let near = 0; for (const w of FOLK.people) { if (w.dead) continue; const d = hypot(w.x - cx, w.y - cy, w.z - cz); if (d > NEARBY * .95 || !inView(w.x, w.y + 1, w.z)) continue; const k = w.look ||= looks(w), b = k.b; if (d < REAL.r * 1.6) wanted(b); w.real = d < REAL.r * (w.real ? 1.1 : 1);
    // drawn a little ahead or behind, so people who are worked out less often still move evenly
    const e = w.lag || 0, stride = strideOf(w.go_), phase = w.phase + (w.go_ > .05 ? e * w.go_ * 4 : 0); O.position.set(w.x + w.dx * w.go_ * e, w.y, w.z + w.dz * w.go_ * e); O.rotation.set(0, atan2(-w.dz, w.dx), 0, 'YXZ');
    if (w.real && b.f && b.f.n < b.f.most) { near++; const c = CAST[k.kind]; if (c.n < c.most) { O.scale.setScalar(k.tall * b.tall / 1.75); O.updateMatrix(); put(c, NONE, phase, stride, 0, 0); } O.scale.setScalar(k.tall); O.updateMatrix(); put(b.f, [0, k.top, k.legs, 0], phase, stride * 1.05, k.rain ? 1 : 0, 0); if (k.rain && UMB.n < UMB.most) { hand(b, phase, stride * 1.05, GRIP); put(UMB, GRIP, 0, 0, 0, k.hat); } continue; }
    let f = MEN[k.kind][d < 22 ? 0 : d < 75 ? 1 : 2]; if (f.n >= f.most) f = MEN[k.kind][2]; if (f.n >= f.most) continue; const s = k.tall * b.tall / 1.75; O.scale.set(s * (.95 + w.tint2 * .14), s, s * (.95 + w.tint2 * .14)); O.updateMatrix(); put(f, [HAIR[0], k.far[0], k.far[1], k.far[2]], phase, stride, 0, k.hat); }
  REAL.now = near; REAL.r = min(REAL.far, near > REAL.most ? REAL.r * .97 : REAL.r * 1.004); EVERY.forEach(drawn); }
const WALKS = CITYS.flatMap(c => (c.meta.walks || []).map(([i, j]) => ({ c, i, j, state: 0 }))), needWalks = (x, z, r) => { for (const b of WALKS) if (!b.state && gap2(b, x, z) < r) { b.state = 1; fetch(`${b.c.dir}/tiles/w_${b.i}_${b.j}.json`).then(q => q.json()).then(D => FOLK.add(D)).catch(e => console.error('walks', b.c.slug, b.i, b.j, e)); } };
export { BODIES, FOLK, MEN, REAL, dressed, needWalks, people };
