// The realistic people who walk close to the camera: loading them, their walk, and how the graphics card bends them.
// Farther away the simple figures of figures.js take over. A body faces +x, its right is +z. Sizes and joints are in bodies.js.
import * as THREE from 'three';
import { PI, abs, cos, floor, min, sin } from '../core/common.js';
import { ANISO, WEAK } from '../view/stage.js';
import { NEARBY, crowd, fade } from '../view/instances.js';
import { BODIES, NAMES, PARENT } from './bodies.js';
import { finish, tube } from './figures.js';
const M4 = THREE.Matrix4, V3 = THREE.Vector3, FRAMES = 32, ROWS = FRAMES + 2, ALL = ROWS * 2 + 5, NB = NAMES.length, AT = Object.fromEntries(NAMES.map((k, i) => [k, i])), D = PI / 180;
// ---- the walk: joint angles through one stride, worked out here rather than taken from a file. p goes from 0 to 1, heel down at 0
const bump = (p, c, w) => { let d = abs(p - c); d = min(d, 1 - d); return Math.exp(-((d / w) ** 2)); };
const hip = p => (6 + 23 * cos(2 * PI * p)) * D, knee = p => (4 + 13 * bump(p, .14, .09) + 56 * bump(p, .72, .115)) * D, foot = p => (-14 * bump(p, .98, .07) + 26 * bump(p, .6, .08)) * D;
const swing = a => new M4().makeRotationZ(a), yaw = a => new M4().makeRotationY(a), side = a => new M4().makeRotationX(a); // swing > 0 brings a hanging limb forward
function pose(P, p, still, hold) {
  const R = NAMES.map(() => new M4()), k = still ? 0 : 1;
  for (const [s, q, e] of [['L', p, 1], ['R', (p + .5) % 1, -1]]) {
    const h = still ? 0 : hip(q), kn = still ? .03 : knee(q); R[AT[`${s} Thigh`]] = swing(h); R[AT[`${s} Calf`]] = swing(-kn); R[AT[`${s} Foot`]] = swing(-(still ? -.03 : h - kn + foot(q)));
    const a = P[AT[`${s} UpperArm`]], b = P[AT[`${s} Forearm`]], c = P[AT[`${s} Hand`]], down = Math.atan2(abs(b.z - a.z), a.y - b.y), low = Math.atan2(abs(c.z - b.z), b.y - c.y);
    if (hold && e < 0) { const U = swing(.32).multiply(side(down - .16)); R[AT['R UpperArm']] = U; R[AT['R Forearm']] = U.clone().invert().multiply(side(-.12)).multiply(swing(2.25)).multiply(side(low)); continue; } // the hand that carries an umbrella
    R[AT[`${s} UpperArm`]] = swing(-k * 24 * D * cos(2 * PI * q)).multiply(side(-e * (down - .1))); R[AT[`${s} Forearm`]] = side(-e * (low - .75) * .5).premultiply(swing(-(.3 - k * .13 * (1 - cos(2 * PI * q)))));
  }
  const t = k * (hold ? 2 : 5) * D * cos(2 * PI * p); R[0] = yaw(-t); R[1] = swing(-k * .03); R[2] = yaw(2 * t); R[AT.Neck] = yaw(-t);
  const M = []; P.forEach((c, i) => { const L = new M4().makeTranslation(c.x, c.y, c.z).multiply(R[i]).multiply(new M4().makeTranslation(-c.x, -c.y, -c.z)); M.push(PARENT[i] < 0 ? L : M[PARENT[i]].clone().multiply(L)); }); return M;
}
// ---- sitting on a motorcycle. Places are the ones the simple rider of figures.js uses, in metres on the motorcycle; FIT is the riders' size
export const FIT = .92;
const frame = (d, n) => { const x = d.clone().normalize(), z = n.clone().addScaledVector(x, -n.dot(x)).normalize(); return new M4().makeBasis(x, new V3().crossVectors(z, x), z); };
const turned = (at, F, B, from) => new M4().makeTranslation(at.x, at.y, at.z).multiply(F).multiply(B.invert()).multiply(new M4().makeTranslation(-from.x, -from.y, -from.z));
// two bones reach for a place, the joint between them points to a hint; front: the way that joint bends the lower bone
const reacher = (P, M) => (u, l, e, goal, hint, front) => {
  const a = P[u].clone().applyMatrix4(M[PARENT[u]]), b1 = P[l].clone().sub(P[u]), b2 = P[e].clone().sub(P[l]), A = b1.length(), B = b2.length(), d = goal.clone().sub(a), D = min(d.length(), (A + B) * .985); d.normalize(); const x = (A * A - B * B + D * D) / (2 * D), h = Math.sqrt(Math.abs(A * A - x * x)), s = hint.clone().sub(a); s.addScaledVector(d, -s.dot(d)).normalize();
  const k = a.clone().addScaledVector(d, x).addScaledVector(s, h), t = a.clone().addScaledVector(d, D), v = k.clone().sub(a), w = t.clone().sub(k), n = new V3().crossVectors(v, w); M[u] = turned(a, frame(v, n), frame(b1, new V3().crossVectors(b1, front)), P[u]); M[l] = turned(k, frame(w, n), frame(b2, new V3().crossVectors(b2, front)), P[l]); return t;
};
function sit(P, back, down) {
  const X = back ? -.36 : 0, up = back ? .06 : 0, at = (x, y, z) => new V3(x + X, y + up, z).divideScalar(FIT), M = [], one = new M4();
  const trunk = [swing(back ? -.02 : -.1), swing(back ? -.08 : -.13), swing(back ? -.06 : -.12), swing(back ? .06 : .2), swing(back ? .1 : .15)], hip = at(-.13, .8, 0); M[0] = turned(hip, trunk[0], one.clone(), P[0]); for (let i = 1; i < 5; i++) M[i] = M[PARENT[i]].clone().multiply(turned(P[i], trunk[i], one.clone(), P[i]));
  const reach = reacher(P, M);
  for (const [s, q] of [['L', -1], ['R', 1]]) {
    const foot = down && q < 0 ? at(.05, .1, q * .33) : back ? at(.06, .34, q * .215) : at(.2, .39, q * .15), knee = down && q < 0 ? at(.5, .6, q * .5) : back ? at(.3, .8, q * .3) : at(.6, .95, q * .24), F = AT[`${s} Foot`]; M[F] = turned(reach(AT[`${s} Thigh`], AT[`${s} Calf`], F, foot, knee, new V3(-1, 0, 0)), yaw(-q * .12), one.clone(), P[F]);
    const H = AT[`${s} Hand`], L = AT[`${s} Forearm`], dir = back ? new V3(.95, -.1, -q * .25).normalize() : new V3(.93, -.3, -q * .12).normalize(), grip = back ? at(.28, .98, q * .17) : at(.37, 1.055, q * .3), t = reach(AT[`${s} UpperArm`], L, H, grip.addScaledVector(dir, -.085), back ? at(-.1, .9, q * .5) : at(-.05, .75, q * .55), new V3(1, 0, 0));
    M[H] = turned(t, frame(dir, back ? new V3(0, -.3, -q) : new V3(-.3, -1, 0)), frame(P[H].clone().sub(P[L]), new V3(0, -1, -q)), P[H]);
  } return M;
}
// sitting in a vehicle, floor at 0 and hips above 0, 0: at the wheel, or on a bench with the hands on the knees
function settle(P, drives) {
  const at = (x, y, z) => new V3(x, y, z).divideScalar(FIT), M = [], one = new M4(), trunk = drives ? [.06, .05, .03, -.03, -.03] : [.04, -.03, -.04, .02, .04]; M[0] = turned(at(0, .46, 0), swing(trunk[0]), one.clone(), P[0]); for (let i = 1; i < 5; i++) M[i] = M[PARENT[i]].clone().multiply(turned(P[i], swing(trunk[i]), one.clone(), P[i])); const reach = reacher(P, M);
  for (const [s, q] of [['L', -1], ['R', 1]]) {
    const F = AT[`${s} Foot`]; M[F] = turned(reach(AT[`${s} Thigh`], AT[`${s} Calf`], F, at(drives ? .56 : .4, .1, q * .11), at(.5, .75, q * .16), new V3(-1, 0, 0)), yaw(-q * .12), one.clone(), P[F]);
    const H = AT[`${s} Hand`], L = AT[`${s} Forearm`], dir = drives ? new V3(.8, .35, -q * .25).normalize() : new V3(.85, -.45, -q * .1).normalize(), t = reach(AT[`${s} UpperArm`], L, H, (drives ? at(.4, .8, q * .17) : at(.36, .61, q * .13)).addScaledVector(dir, -.085), at(-.15, .55, q * .5), new V3(1, 0, 0));
    M[H] = turned(t, frame(dir, new V3(-.3, -1, 0)), frame(P[H].clone().sub(P[L]), new V3(0, -1, -q)), P[H]);
  } return M;
}
// every frame of the walk as a picture: rows 0 to 32 one stride, row 33 standing, then the same again with an umbrella; then driving, driving with a foot on the road, passenger, at the wheel of a jeepney, on a bench
function bake(J) {
  const P = J.map(p => new V3(...p)), T = new Uint16Array(NB * 3 * ALL * 4), skull = [], half = THREE.DataUtils.toHalfFloat, grip = [], v = new V3();
  for (let r = 0; r < ALL; r++) {
    const f = r % ROWS, seat = r - ROWS * 2, M = seat < 0 ? pose(P, f / FRAMES % 1, f > FRAMES, r >= ROWS) : seat > 2 ? settle(P, seat === 3) : sit(P, seat === 2, seat === 1); let lo = 9; if (seat >= 0) { lo = 0; if (seat === 0 || seat === 2) { const c = P[AT.Head].clone().add(v.set(.022, .098, 0)).applyMatrix4(M[AT.Head]).multiplyScalar(FIT); skull.push([c.x, c.y, c.z, 0]); } } else for (const s of ['L Foot', 'R Foot']) for (const x of [-.075, .19]) { const c = P[AT[s]]; lo = min(lo, v.set(c.x + x, 0, c.z).applyMatrix4(M[AT[s]]).y); }
    if (r >= ROWS && seat < 0) { const h = P[AT['R Hand']], b = P[AT['R Forearm']]; v.copy(h).addScaledVector(h.clone().sub(b).normalize(), .075).applyMatrix4(M[AT['R Hand']]); grip.push([v.x, v.y - lo, v.z]); }
    M.forEach((m, b) => { const e = m.elements; for (let i = 0; i < 3; i++) [e[i], e[4 + i], e[8 + i], e[12 + i] - (i === 1 ? lo : 0)].forEach((q, j) => { T[((r * NB + b) * 3 + i) * 4 + j] = half(q); }); });
  }
  const t = new THREE.DataTexture(T, NB * 3, ALL, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return { bones: t, grip, skull };
}
// gait: where in the stride (radians), how far the legs swing, 1 with an umbrella, 2 driving (then the second number is the foot on the road), 3 passenger, 4 at a wheel, 5 on a bench. dye: y top, z trousers, below 0 leaves the cloth as it is
const HEAD = `uniform sampler2D bones; attribute vec4 dye, gait, bone, wt; varying vec3 dyeA, dyeB; vec3 unpack(float c){ if(c<0.) return vec3(-1.); vec3 v=vec3(floor(c/65536.),mod(floor(c/256.),256.),mod(c,256.))/255.; return v*v*(v*.3+.7); }
  vec4 cell(float b,float y){ return textureLod(bones,vec2((b+.5)/${NB * 3}.,(y+.5)/${ALL}.),0.); }
  void limb(float b,float w,float y,inout vec4 X,inout vec4 Y,inout vec4 Z){ if(w<.002) return; b*=3.; X+=cell(b,y)*w; Y+=cell(b+1.,y)*w; Z+=cell(b+2.,y)*w; }
  void body(float y,float k,inout vec4 X,inout vec4 Y,inout vec4 Z){ limb(bone.x,wt.x*k,y,X,Y,Z); limb(bone.y,wt.y*k,y,X,Y,Z); limb(bone.z,wt.z*k,y,X,Y,Z); }
  void pose(inout vec3 p,inout vec3 n){ vec4 X=vec4(0.),Y=vec4(0.),Z=vec4(0.); float o=gait.z>.5?${ROWS}.:0., A=min(gait.y,1.1), a=o+${FRAMES + 1}., b=o+fract(gait.x/6.2831853)*${FRAMES}.; if(gait.z>1.5){ a=gait.z>4.5?${ROWS * 2 + 4}.:gait.z>3.5?${ROWS * 2 + 3}.:gait.z>2.5?${ROWS * 2 + 2}.:${ROWS * 2}.; b=${ROWS * 2 + 1}.; } if(A<.985) body(a,1.-A,X,Y,Z); else A=1.; if(A>.01) body(b,A,X,Y,Z);
    vec4 q=vec4(p,1.); p=vec3(dot(X,q),dot(Y,q),dot(Z,q)); n=vec3(dot(X.xyz,n),dot(Y.xyz,n),dot(Z.xyz,n)); }`;
function cloth(map, mask, bones, mean) {
  const m = new THREE.MeshLambertMaterial({ map, alphaTest: .4, side: THREE.DoubleSide }), own = { bones: { value: bones }, dyes: { value: mask }, mean: { value: new THREE.Vector2(...mean) } }; m.customProgramCacheKey = () => 'real';
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, own); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + HEAD).replace('#include <beginnormal_vertex>', 'vec3 objectNormal=normal, posed=position; pose(posed,objectNormal); dyeA=unpack(dye.y); dyeB=unpack(dye.z);').replace('#include <begin_vertex>', 'vec3 transformed=posed;');
    // a new colour keeps the folds: the cloth's own light and dark, measured against its average
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 dyeA, dyeB; uniform sampler2D dyes; uniform vec2 mean;').replace('#include <map_fragment>', `#include <map_fragment>
  { vec3 k=texture2D(dyes,vMapUv).rgb; float l=dot(pow(diffuseColor.rgb,vec3(.4545)),vec3(.3,.59,.11)); vec2 f=clamp(vec2(.45)+.55*l/max(mean,.05),.3,1.45); f*=f; if(dyeA.x>=0.) diffuseColor.rgb=mix(diffuseColor.rgb,dyeA*f.x,smoothstep(.35,.65,k.r)); if(dyeB.x>=0.) diffuseColor.rgb=mix(diffuseColor.rgb,dyeB*f.y,smoothstep(.35,.65,k.g)); }`); fade(s, false, NEARBY);
  }; return m;
}
async function picture(name, width) { const b = await (await got(name)).blob(), i = await createImageBitmap(b, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...(width ? { resizeWidth: width, resizeQuality: 'high' } : {}) }), t = new THREE.Texture(i); t.flipY = false; t.needsUpdate = true; return t; }
const got = async name => { const q = await fetch(`people/${name}`); if (!q.ok) throw Error(`${name}: ${q.status}`); return q; };
const MOST = WEAK ? 40 : 64; // of one body at once
async function load(b) {
  const [data, map, mask] = await Promise.all([got(`${b.id}.bin`).then(q => q.arrayBuffer()), picture(`${b.id}.webp`, WEAK ? 768 : 0), picture(`${b.id}_m.webp`)]), g = new THREE.BufferGeometry(), n = b.n; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = min(4, ANISO);
  let o = 0; const part = (name, A, k, unit) => { g.setAttribute(name, new THREE.BufferAttribute(new A(data, o, n * k), k, unit)); o += n * k * A.BYTES_PER_ELEMENT; };
  part('position', Float32Array, 3); part('uv', Uint16Array, 2, true); part('normal', Int8Array, 4, true); part('bone', Uint8Array, 4); part('wt', Uint8Array, 4, true); g.setIndex(new THREE.BufferAttribute(new Uint16Array(data, o, b.i), 1));
  const { bones, grip, skull } = bake(b.joints); Object.assign(b, { grip, skull }); b.f = crowd(g, cloth(map, mask, bones, b.mean), null, MOST);
}
let queue = Promise.resolve(); // one after the other, so that the picture does not stutter
export const wanted = b => { if (b.asked) return; b.asked = true; queue = queue.then(() => load(b)).catch(e => console.error('people', b.id, e)); };
// where the hand with the umbrella is
export function hand(b, phase, stride, o) { const G = b.grip, f = ((phase / (2 * PI)) % 1 + 1) % 1 * FRAMES, i = floor(f), u = f - i, k = min(1, stride), S = G[FRAMES + 1]; for (let j = 0; j < 3; j++) o[j] = S[j] * (1 - k) + (G[i][j] * (1 - u) + G[i + 1][j] * u) * k; return o; }
// an umbrella held at 0, 0
export function umbrella() {
  const N = 16, top = [-.08, .72, 0], P = [...top], I = [], pole = tube([[.012, -.07, 0, .011], [-.004, .05, 0, .008], [-.078, .7, 0, .005]], 6, { c: '#c9ccd0' });
  for (const [r, y] of [[.25, .67], [.44, .54], [.5, .44]]) for (let i = 0; i < N; i++) { const a = i / N * 2 * PI, w = i % 2 ? .97 : 1; P.push(top[0] + cos(a) * r * w, y + (i % 2 ? .02 : 0), sin(a) * r * w); }
  for (let i = 0; i < N; i++) { const j = (i + 1) % N; I.push(0, 1 + j, 1 + i); for (const o of [1, 1 + N]) I.push(o + i, o + j, o + N + i, o + j, o + N + j, o + N + i); } return [pole, finish(P, I, { slot: 5 })];
}
// ---- who is who ----
const SHARE = { nurse: .025, builder: .035, office: .11 }, rest = (1 - .17) / (BODIES.length - 3); let sum = 0; for (const b of BODIES) b.upto = sum += SHARE[b.id] || rest;
export const bodyOf = t => BODIES.find(b => t < b.upto) || BODIES[0];
export { BODIES };
