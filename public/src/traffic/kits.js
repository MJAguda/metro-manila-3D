// Vehicles from free models (CC BY, see public/vehicles/LICENSE.txt), cut down and repainted for the map.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { KITS, decal } from './smooth.js';
const both = f => [1, -1].flatMap(f), flat = (row, x, y, w, h, z, m = 0) => both(t => decal(row, (u, v) => [x + t * (u - .5) * w, y + (v - .5) * h, t * z - m])), front = (row, x, y, w, h, tilt = 0) => decal(row, (u, v) => [x - tilt * v, y + (v - .5) * h, -(u - .5) * w]);
// Philippine words on the service trucks
const WORDED = { fire: () => [...flat(3, 2.3, 1.245, 1.25, .15, 1.264), ...flat(4, -1.6, 2.235, 2.6, .12, 1.264), front(11, 4.13, .62, 1.1, .16)], garbage: () => flat(12, -.25, 2.15, 2.7, .22, .965), tow: () => flat(6, .9, .9, .7, .15, 1.0) };
// where things are on each body. roll: wheel radius; lamp: front and back x, height, distance from the middle; plate: x, height; beacon: x, height, distance from the middle
// seats: x, height of the floor, z, and the way they face (0 ahead); the first one is the driver
const bench = (n, x, step, y, z) => both(t => Array.from({ length: n }, (_, i) => [x - i * step, y, t * z, t * Math.PI / 2]));
export const KIT = {
  jeepney: { roll: .456, lamp: [3.04, 1.18, .68, -3.07, 1.01, .8], seats: [[.62, .7, -.42, 0], [.62, .7, .42, 0], ...bench(6, -.12, .5, .7, .72)] },
  l300: { roll: .322, lamp: [2.2, .98, .66, -2.25, .8, .7], plate: [-2.255, .58], seats: bench(4, .12, .56, .56, .56) },
  bus: { roll: .5, lamp: [5.72, .95, .85, -5.7, 1.16, .95] }, box: { roll: .356, lamp: [2.83, .85, .84, -2.9, .61, .85], plate: [-2.9, .6] }, dump: { roll: .468, lamp: [3.96, .72, .86, -3.5, .75, .8], plate: [-3.5, .6] }, wing: { roll: .468, lamp: [4.91, .72, .86, -4.45, .75, .8], plate: [-4.46, .6] },
  garbage: { roll: .452, lamp: [3.28, .78, .74, -3.27, .7, .82], beacon: [2.3, 2.47, .68] }, fire: { roll: .503, lamp: [3.84, .85, .76, -4.14, .575, .74], beacon: [3.13, 2.36, .34] }, tow: { roll: .346, lamp: [3.1, .785, .62, -2.79, .525, .65], beacon: [2.09, 2.17, .29] },
};
function body(D, o, words) {
  const n = D.getUint32(o, true), m = D.getUint32(o + 4, true), g = new THREE.BufferGeometry(), P = new Float32Array(n * 3), N = new Float32Array(n * 3), T = new Float32Array(n * 2), R = new Float32Array(n * 4); let q = o + 8;
  for (let i = 0; i < n; i++, q += 24) { for (let k = 0; k < 3; k++) { P[i * 3 + k] = D.getInt16(q + k * 2, true) / 4000; N[i * 3 + k] = D.getInt8(q + 6 + k) / 127; } const turns = D.getInt16(q + 16, true); R[i * 4] = D.getUint8(q + 9); T[i * 2] = 4 + D.getUint16(q + 10, true) / 65535; T[i * 2 + 1] = D.getUint16(q + 12, true) / 65535; if (turns) { R[i * 4 + 1] = 5; R[i * 4 + 2] = D.getInt16(q + 14, true) / 4000; R[i * 4 + 3] = turns / 4000; } }
  const I = new Uint32Array(m); for (let i = 0; i < m; i++, q += 2) I[i] = D.getUint16(q, true); if (q % 4) q += 2;
  for (const [k, a, s] of [['position', P, 3], ['normal', N, 3], ['color', new Float32Array(n * 3).fill(1), 3], ['alt', new Float32Array(n * 3), 3], ['rig', R, 4], ['uv', T, 2]]) g.setAttribute(k, new THREE.BufferAttribute(a, s)); g.setIndex(new THREE.BufferAttribute(I, 1));
  return [words ? mergeGeometries([g, ...words().map(w => { w.setIndex(new THREE.BufferAttribute(new Uint32Array(w.index.array), 1)); return w; })]) : g, q];
}
const got = async u => { const r = await fetch(u); if (!r.ok) throw Error(`${u}: ${r.status}`); return r; };
const picture = async (u, colour) => { const t = await new THREE.TextureLoader().loadAsync(u); t.flipY = false; t.anisotropy = 8; if (colour) t.colorSpace = THREE.SRGBColorSpace; return t; };
async function load(name) { const u = `vehicles/${name}`, [b, map, mask] = await Promise.all([got(`${u}.bin`).then(r => r.arrayBuffer()), picture(`${u}.webp`, true), picture(`${u}_m.webp`)]), D = new DataView(b), L = []; for (let i = 0, o = 0; i < 3; i++) { const [g, q] = body(D, o, WORDED[name]); L.push(g); o = q; } KITS[name] = { map, mask }; return L; }
// loaded one after the other, when one of them first comes near; done(bodies: near, middle, far)
let queue = Promise.resolve(); export function wantKit(name, done) { const k = KIT[name]; if (!k || k.asked) return; k.asked = true; queue = queue.then(() => load(name)).then(done).catch(e => console.error('vehicles', name, e)); }
