// People on the streets and traffic enforcers, drawn. walkers.js and enforcers.js work out what they do.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as THREE from 'three';
import { atan2, ceil, hypot, sin } from '../core/common.js';
import { CITYS, H } from '../map/cities.js';
import { ARM, ENFORCER, PEOPLE, figureMaterial, shadowMaterial } from './figures.js';
import { Walkers, strideOf } from './walkers.js';
import { Enforcers } from '../traffic/enforcers.js';
import { FLOW, gap2 } from '../traffic/flow.js';
import { FULL, HAIR, HATS, NEARBY, O, PANTS, SKINS, SOULS, TOPS, codes, crowd, drawn, fade, inView, many, pickOf, put, sent } from '../view/instances.js';
import { camera, skyU } from '../view/stage.js';
const manM = figureMaterial((s, c) => fade(s, c, NEARBY), { walks: true }), manS = shadowMaterial(skyU.sunD, (s, c) => fade(s, c, NEARBY), true), MEN = PEOPLE.map(L => L.map((g, i) => crowd(g, manM, i < 2 && manS, [120, 400, SOULS][i])));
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
function people(dt, cx, cz, g0) { chiefs(cx, camera.position.y, cz); if (g0 > NEARBY * 1.5 && !FOLK.people.length) { MEN.forEach(L => L.forEach(f => { f.n = 0; f.q.count = 0; if (f.s) f.s.count = 0; })); return; } if (dt > 0) { const n = ceil(dt / .05); for (let i = 0; i < n; i++) FOLK.step(dt / n, cx, g0, cz); } MEN.forEach(L => L.forEach(f => { f.n = 0; })); const cy = camera.position.y;
  for (const w of FOLK.people) { if (w.dead) continue; const d = hypot(w.x - cx, w.y - cy, w.z - cz); if (d > NEARBY * .95 || !inView(w.x, w.y + 1, w.z)) continue; const t = w.tint, k = t < .27 ? 0 : t < .5 ? 1 : t < .63 ? 2 : t < .72 ? 3 : t < .86 ? 4 : 5, who = k === 3 && w.dark ? 1 : k; let f = MEN[who][d < 22 ? 0 : d < 75 ? 1 : 2]; if (f.n >= f.most) f = MEN[who][2]; if (f.n >= f.most) continue;
    // drawn a little ahead or behind, so people who are worked out less often still move evenly
    const e = w.lag || 0; O.position.set(w.x + w.dx * w.go_ * e, w.y, w.z + w.dz * w.go_ * e); O.rotation.set(0, atan2(-w.dz, w.dx), 0, 'YXZ'); const s = w.tall * (k % 2 || k === 3 ? .94 : 1); O.scale.set(s * (.95 + w.tint2 * .14), s, s * (.95 + w.tint2 * .14)); O.updateMatrix(); const u = w.tint2; put(f, [pickOf(HAIR, u * 7), pickOf(TOPS, u * 31), pickOf(PANTS, u * 13), pickOf(SKINS, u * 23)], w.phase + (w.go_ > .05 ? e * w.go_ * 4 : 0), strideOf(w.go_), 0, pickOf(HATS, u * 41)); }
  MEN.forEach(L => L.forEach(drawn)); }
const WALKS = CITYS.flatMap(c => (c.meta.walks || []).map(([i, j]) => ({ c, i, j, state: 0 }))), needWalks = (x, z, r) => { for (const b of WALKS) if (!b.state && gap2(b, x, z) < r) { b.state = 1; fetch(`${b.c.dir}/tiles/w_${b.i}_${b.j}.json`).then(q => q.json()).then(D => FOLK.add(D)).catch(e => console.error('walks', b.c.slug, b.i, b.j, e)); } };
export { FOLK, MEN, needWalks, people };
