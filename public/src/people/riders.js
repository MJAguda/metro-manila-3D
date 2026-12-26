// The realistic people on motorcycles and tricycles near the camera: who they are, their helmets, and how they sit (the pose is in real.js).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PI, cos, floor, sin } from '../core/common.js';
import { HATS, LIDS, O, crowd, drawn, fade, pickOf, put } from '../view/instances.js';
import { skyU } from '../view/stage.js';
import { REAL, dressed } from './crowd.js';
import { CARRIED, CRATE, RIDERS, ball, figureMaterial, finish, shadowMaterial, tube } from './figures.js';
import { BODIES, FIT, wanted } from './real.js';
const HAT = 5, V3 = THREE.Vector3, part = n => n - floor(n), SIZE = new V3(FIT, FIT, FIT);
// a helmet with a dark visor, and an open one that shows the face; both around the middle of the head at 0, 0
function closed() { return [ball(0, 0, 0, .138, .146, .122, 18, { slot: HAT }), tube([[.012, -.045, 0, .128, .112], [.012, .005, 0, .142, .112], [.012, .05, 0, .134, .112]], 18, { c: '#14181c', close: 0 }), tube([[-.012, .025, 0, .14, .124], [-.012, .09, 0, .118, .106], [-.012, .148, 0, .04, .038]], 18, { slot: HAT }), tube([[-.02, -.1, 0, .1, .098], [-.02, .03, 0, .1315, .1235]], 18, { slot: HAT, close: .1 })]; }
function open() {
  const E = 1.12, back = Array.from({ length: 19 }, (_, i) => E + i / 18 * (2 * PI - 2 * E)), front = Array.from({ length: 9 }, (_, i) => -E + i / 8 * 2 * E), shell = (k, inner) => {
    const P = [], I = [], sheet = (T, F) => { const o = P.length / 3, n = T.length; for (const f of F) for (const t of T) P.push(-.012 + cos(t) * cos(f) * .146 * k, sin(f) * .152 * k, sin(t) * cos(f) * .126 * k); for (let j = 0; j + 1 < F.length; j++) for (let i = 0; i + 1 < n; i++) { const a = o + j * n + i, b = a + n; I.push(...(inner ? [a, a + 1, b, a + 1, b + 1, b] : [a, b, a + 1, a + 1, b, b + 1])); } };
    const F = [.3, .55, .8, 1.05, 1.3, PI / 2]; sheet(back, [-.72, -.45, -.18, .08, ...F]); sheet(front, F); return finish(P, I, inner ? { c: '#1b1c1e' } : { slot: HAT }); };
  return [shell(1), shell(.965, true), tube([[.105, .052, 0, .012, .1], [.15, .046, 0, .007, .09], [.185, .036, 0, .004, .06]], 8, { slot: HAT })];
}
const helmM = figureMaterial(s => fade(s, false), { head: CARRIED }), seatM = figureMaterial(s => fade(s, false)), seatS = shadowMaterial(skyU.sunD, s => fade(s, false), false), HELMETS = [closed(), open()].map(L => crowd(mergeGeometries(L), helmM, null, 160)), BOX = crowd(CRATE, seatM, null, 60);
const SHADE = RIDERS.map(L => { const f = crowd(L[1].clone(), seatM, seatS, 80); f.q.visible = false; return f; }), MINE = [...HELMETS, BOX, ...SHADE];
// a simple passenger for farther away: hips above 0, 0, floor at 0
const SEATED = crowd(mergeGeometries([tube([[0, .4, 0, .13, .17], [-.01, .62, 0, .115, .17], [-.01, .86, 0, .1, .19], [0, .95, 0, .05, .07]], 8, { slot: 2 }), ...[1, -1].flatMap(q => [tube([[0, .46, q * .1, .08], [.42, .5, q * .13, .062], [.42, .08, q * .12, .045]], 6, { slot: 3 }), tube([[-.01, .87, q * .2, .045], [.04, .64, q * .24, .04], [.3, .6, q * .14, .032]], 5, { slot: 4 })]), ball(.02, 1.08, 0, .1, .125, .085, 9, { slot: 4 }), ball(0, 1.13, 0, .108, .1, .092, 9, { c: '#17110e' })]), seatM, null, 700); MINE.push(SEATED);
const id = k => BODIES.find(b => b.id === k), DRIVERS = ['m09', 'm01', 'office', 'm10', 'm09', 'm01', 'm10', 'f08'].map(id), GUESTS = ['f08', 'f13', 'm09', 'f03', 'f12', 'm01'].map(id);
// one person on a seat, the same for as long as the vehicle is there. box: the colour of a delivery box, worn as a shirt too
const someone = (L, u, box) => { const b = pickOf(L, part(u * 131)), k = dressed(b, part(u * 71)); return { b, top: box || k.top, legs: k.legs, far: [box || k.far[0], k.far[1], k.far[2]], open: part(u * 53) < .5 ? 1 : 0, lid: pickOf(part(u * 19) < .7 ? LIDS : HATS, part(u * 37)) }; };
export function startRiders() { for (const f of MINE) f.n = 0; }
export function endRiders() { MINE.forEach(drawn); for (const b of BODIES) if (b.f) drawn(b.f); }
export const crewOf = (c, who, box) => c.crew ||= [someone(DRIVERS, c.tint, box), ...(who === 1 ? [someone(GUESTS, part(c.tint * 7.7 + .3))] : [])];
// drivers and passengers of jeepneys and L300s, at O.matrix. Each keeps the same people; how full it is differs. drives: the first seat has the wheel
const HERE = new THREE.Matrix4(), SEAT = new THREE.Matrix4(), ASIDE = new THREE.Matrix4(); export function seatCrowd(c, seats, drives, far) {
  const L = c.aboard ||= seats.map((s, i) => { const u = part(c.tint * 97.3 + i * .377); return i && part(u * 613 + i * .61) > .35 + .6 * part(c.tint * 41) ? null : i || !drives ? someone(BODIES, u) : someone(DRIVERS, u); }); HERE.copy(O.matrix);
  L.forEach((k, i) => { if (!k) return; const [x, y, z, a] = seats[i], drive = drives && !i; if (far < REAL.r * 1.3) wanted(k.b); O.matrix.copy(HERE).multiply(SEAT.makeTranslation(x, y, z)).multiply(ASIDE.makeRotationY(a)).scale(SIZE);
    if (far < REAL.r * .95 && k.b.f && k.b.f.n < k.b.f.most - 6) put(k.b.f, [0, k.top, k.legs, 0], 0, 0, drive ? 4 : 5, 0); else if (SEATED.n < SEATED.most) put(SEATED, [0, k.far[0], k.far[1], k.far[2]], 0, 0, 0, 0); }); O.matrix.copy(HERE);
}
// draws them at O.matrix, the motorcycle's own place; false when the simple rider has to do it
export function seatRiders(c, who, box, far) {
  const L = crewOf(c, who, box); if (far < REAL.r * 1.5) L.forEach(k => wanted(k.b)); if (far > REAL.r * .95 || L.some(({ b, open }) => !b.f || b.f.n >= b.f.most - 1 || HELMETS[open].n >= HELMETS[open].most)) return false;
  const S = SHADE[who]; if (S.n < S.most) put(S, [0, 0, 0, 0], 0, 0, c.foot || 0, 0); if (box && BOX.n < BOX.most) put(BOX, [box, 0, 0, 0], 0, 0, 0, 0);
  L.forEach((k, i) => { put(HELMETS[k.open], k.b.skull[i], 0, 0, 0, k.lid); }); O.matrix.scale(SIZE); L.forEach((k, i) => { put(k.b.f, [0, k.top, k.legs, 0], 0, i ? 0 : c.foot || 0, i ? 3 : 2, 0); }); return true;
}
