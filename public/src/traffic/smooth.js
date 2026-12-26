// Smooth car bodies: two curved shells (the body, and the cabin on top of it) with a texture we paint ourselves wrapped around them:
// windows, lamps, grille and door seams. No photos and no badges. A model faces +x; both sides are mirrored.
// models.js holds the shape and the art of each car. Used for the two nearest levels of detail; cars.js draws the far one.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PAINT, ball, box, finish, tube } from '../people/figures.js';
import { PI, cos, max, min, sin } from '../core/common.js';
import { SMOOTH, line, mix } from './models.js';
export { SMOOTH };
const P = { slot: PAINT }, BLACK = { c: '#101113' }, RUBBER = { c: '#17181a' }, ALLOY = { c: '#b4b8bb' }, SHADE = { c: '#3b3e41' };
const both = f => [1, -1].flatMap(f);
// Where a point of a shell lies. u: 0 at the middle of the nose, 1 at the middle of the tail; v: 0 at the bottom, 1 at the edge, then 2 at the middle of the top
function shell(s, cabin) {
  const h = s.W / 2, B = cabin ? s.cabin : s.body, nose = line(cabin ? B.nose : s.nose), tail = line(cabin ? B.tail : s.tail), belt = line(s.body.belt);
  const col = i => line(s.body.at.map(a => [a[0], a[i]])), front = cabin ? line(B.front) : (f => v => s.L / 2 - f(v))(col(1)), back = cabin ? line(B.back) : (f => v => f(v) - s.L / 2)(col(2)), wide = cabin ? line(B.width) : (f => v => f(v) * h)(col(3));
  const sill = cabin ? x => belt(x) + B.base : line(B.sill), edge = cabin ? line(B.edge) : belt, crown = cabin ? line(B.crown) : (f => x => f(x) - belt(x))(line(B.crown));
  // steps along u: a share for the nose, the side and the tail, so corners get enough points
  const N = cabin ? .24 : .2, last = L => L[L.length - 1][1], Nx = last(cabin ? B.nose : s.nose), Tx = last(cabin ? B.tail : s.tail), swell = !cabin && s.flare || 0, turn = (f, q) => { const a = q * PI / 2, z = min(1, sin(a) * 1.0); return [z, f(z)]; };
  return (u, v) => { const e = min(1, v), f = front(e), b = back(e), w = wide(e); let x, z;
    if (u < N) { const [a, d] = turn(nose, u / N); z = a * w; x = f - d; } else if (u > 1 - N) { const [a, d] = turn(tail, (1 - u) / N); z = a * w; x = b + d; } else { z = w; x = mix(f - Nx, b + Tx, (u - N) / (1 - 2 * N)); }
    const top = edge(x); if (v <= 1) { const y = mix(sill(x), top, e); if (swell) for (const a of s.axles) z += swell * max(0, 1 - max(0, Math.hypot(x - a, y - s.r) - s.arch) / .2) ** 2 * (z / w) ** 6; return [x, y, z]; } const k = 1 - (v - 1); return [x, top + crown(x) * (1 - k ** 2.4), z * k]; };
}
// the texture: body side, body top, cabin side, cabin top, one strip above the other
const STRIP = [[.004, .5], [.508, .7], [.708, .93], [.938, .996]], place = (cabin, v) => { const [a, b] = STRIP[(cabin ? 2 : 0) + (v > 1 ? 1 : 0)]; return mix(a, b, v > 1 ? v - 1 : v); };
function skin(s, cabin, q) {
  const at = shell(s, cabin), open = !cabin && s.bed, N = cabin ? .24 : .2, V = [], I = [], T = [], n = [0, 7, 12][q], m = [0, 8, 22][q], U = [];
  for (let i = 0; i <= n; i++) U.push(i / n * N); for (let i = 1; i < m; i++) U.push(mix(N, 1 - N, i / m)); for (let i = 0; i <= n; i++) U.push(1 - N + i / n * N);
  if (open) { const a = at(N, 1)[0], b = at(1 - N, 1)[0]; U.push(mix(N, 1 - N, (open - a) / (b - a))); U.sort((a, b) => a - b); }
  const R = q > 1 ? (cabin ? [0, .1, .2, .35, .5, .65, .78, .88, .95, 1] : [0, .025, .05, .09, .13, .2, .28, .36, .45, .52, .6, .66, .7, .73, .77, .82, .87, .91, .94, .97, 1]) : cabin ? [0, .3, .6, .85, 1] : [0, .05, .13, .28, .5, .71, .76, .87, .95, 1], K = q > 1 ? [.04, .1, .2, .35, .55, .78, 1] : [.08, .3, .65, 1];
  for (const side of [1, -1]) for (const [rows, strip] of [[R, 0], [[1, ...K.map(k => 1 + k)], 1]]) { const o = V.length / 3;
    for (const v of rows) for (const u of U) { V.push(...at(u, v).map((c, i) => i > 1 ? c * side : c)); T.push(u, strip ? place(cabin, max(1.0001, v)) : place(cabin, v)); }
    for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i + 1 < U.length; i++) { const a = o + j * U.length + i, b = a + 1; if (open && strip && V[a * 3] < open + .001) continue; const c = a + U.length, d = c + 1; side > 0 ? I.push(a, c, b, b, c, d) : I.push(a, b, c, b, d, c); } }
  const g = finish(V, I, P); // points on both sides of a seam share one direction, so no seam shows
  const N3 = g.attributes.normal, seen = {}; for (let i = 0; i < N3.count; i++) { const k = [0, 1, 2].map(c => Math.round(V[i * 3 + c] * 2e3)).join(); (seen[k] ||= []).push(i); }
  for (const L of Object.values(seen)) if (L.length > 1) { const t = [0, 0, 0]; for (const i of L) { t[0] += N3.getX(i); t[1] += N3.getY(i); t[2] += N3.getZ(i); } const l = Math.hypot(...t) || 1; for (const i of L) N3.setXYZ(i, t[0] / l, t[1] / l, t[2] / l); }
  g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); return g;
}
export const plain = g => { g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2).fill(-1), 2)); return g; };
// a shape turned around the axle: [radius, distance from the middle of the car]
function lathe(L, x, y, s, n, o, half) { const V = [], I = [], at = i => half ? mix(half[0], half[1], i / (n - 1)) : i / n * 2 * PI; for (const [r, z] of L) for (let i = 0; i < n; i++) V.push(x + cos(at(i)) * r, y + sin(at(i)) * r, z * s);
  for (let j = 0; j + 1 < L.length; j++) for (let i = 0; i < n - (half ? 1 : 0); i++) { const a = j * n + i, b = j * n + (i + 1) % n; s > 0 ? I.push(a, b, a + n, b, b + n, a + n) : I.push(a, a + n, b, b, a + n, b + n); } return finish(V, I, o); }
function wheel(x, s, S, q) {
  const r = S.r, h = S.W / 2, n = q > 1 ? 30 : 14, o = { rig: 5, px: x, py: r }, z = h - .012, G = [
    lathe(q > 1 ? [[r * .66, z - .19], [r * .96, z - .19], [r, z - .165], [r, z - .035], [r * .975, z - .008], [r * .9, z], [r * .74, z - .002], [r * .69, z - .012]] : [[r, z - .18], [r, z - .03], [r * .93, z], [r * .69, z - .01]], x, r, s, n, { ...RUBBER, ...o }),
    lathe([[r * .7, z - .012], [r * .665, z - .006], [r * .645, z - .02], [r * .62, z - .07]], x, r, s, n, { ...ALLOY, ...o }), lathe([[r * .64, z - .07], [.01, z - .07]], x, r, s, n, { ...BLACK, ...o }),
    ...(q > 1 ? [lathe([[r * .5, z - .066], [r * .2, z - .064]], x, r, s, n, { ...SHADE, ...o })] : []), lathe([[r * .16, z - .05], [r * .15, z - .022], [r * .1, z - .016], [.004, z - .016]], x, r, s, n, { ...ALLOY, ...o })];
  // five pairs of spokes, or six broad ones on the tall cars
  const six = S.six; for (let i = 0; i < (six ? 6 : 5); i++) for (const d of six ? [0] : [-.17, .17]) { const a = i / (six ? 6 : 5) * 2 * PI + .3, e = a + d; G.push(tube([[x + cos(a) * r * .1, r + sin(a) * r * .1, s * (z - .03), r * (six ? .1 : .05), .012], [x + cos(a + d * .75) * r * .4, r + sin(a + d * .75) * r * .4, s * (z - .022), r * (six ? .085 : .045), .012], [x + cos(e) * r * .655, r + sin(e) * r * .655, s * (z - .014), r * (six ? .12 : .05), .012]], q > 1 ? 6 : 4, { ...ALLOY, ...o })); }
  // the hollow it sits in
  const A = S.arch, low = line(S.body.sill), dip = d => max(-.42, Math.asin(max(-1, min(1, (low(x + d * A) + .015 - r) / A)))), H = [dip(1), PI - dip(-1)], a = lathe([[A + .004, h - .045], [A, h - .3]], x, r, s, n, BLACK, H);
  G.push(a, lathe([[A, h - .3], [.01, h - .3]], x, r, s, n, BLACK, H)); return G;
}
export function smooth(name, q) {
  const s = SMOOTH[name], h = s.W / 2, G = [], [fx, rx] = s.axles, x0 = s.L / 2, lift = (s.g || .17) - .17, belt = line(s.body.belt), crown = line(s.body.crown), sill = line(s.body.sill), wide = line(s.body.at.map(a => [a[0], a[3]])), [mx, my, big] = s.mirror, roof = shell(s, 1), top = x => { let u = .5; for (let k = 0, d = .25; k < 12; k++, d /= 2) u += roof(u, 2)[0] > x ? d : -d; return roof(u, 2)[1]; };
  for (const x of s.axles) for (const t of [1, -1]) G.push(...wheel(x, t, s, q));
  G.push(box(fx - rx - .74, .1, s.W * .86, (fx + rx) / 2, .24 + lift, 0, BLACK), box(.4, .1, s.W * .7, x0 - .36, .24 + lift, 0, BLACK), box(.45, .1, s.W * .7, -x0 + .4, .32 + lift, 0, BLACK), box(s.L * .72, .1, s.W * .62, 0, .28 + lift, 0, BLACK), box(.014, .135, .39, x0 + .004, s.front, 0, { c: '#eceae2' }));
  // mirrors, handles, fin, wipers
  G.push(...both(t => [tube([[mx - .02, my - .065, t * (h - .07), .035, .02], [mx - .005, my - .035, t * (h + .035), .03, .018]], 6, BLACK), ball(mx, my, t * (h + .095), .055 * big, .072 * big, .112 * big, q > 1 ? 14 : 8, P), ball(mx - .02 * big, my, t * (h + .095), .045 * big, .058 * big, .097 * big, q > 1 ? 12 : 6, { c: '#23282d' })]));
  if (q > 1) { const c = crown(s.cowl), [ax, ay] = [s.fin, top(s.fin)];
    G.push(...both(t => s.handles.map(x => { const y = belt(x) - .1, z = h * wide((y - sill(x)) / (belt(x) - sill(x))) + .012; return tube([[x + .095, y, t * (z - .002), .008], [x + .07, y, t * (z + .018), .013], [x - .07, y, t * (z + .018), .013], [x - .095, y, t * (z - .002), .008]], 7, P); })),
      tube([[ax, ay - .012, 0, .05, .016], [ax - .035, ay + .012, 0, .028, .011], [ax - .055, ay + .027, 0, .01, .005]], 8, P), ...[[.62, -.05], [-.12, -.62]].map(([a, b]) => tube([[s.cowl, c - .016, a, .008], [s.cowl - .045, c + .015, (a + b) / 2, .009], [s.cowl - .03, c + .002, b, .006]], 5, BLACK))); }
  // roof rails, a lip over the rear window, steps, and the load bed of a pickup
  if (s.rails && q > 1) { const [a, b] = s.rails, z = h * .62; G.push(...both(t => tube([[a, top(a) - .05, t * z, .014], [a - .1, top(a - .1) + .01, t * z, .015], [(a + b) / 2, top((a + b) / 2) + .012, t * z, .015], [b + .1, top(b + .1) + .01, t * z, .015], [b, top(b) - .05, t * z, .014]], 6, ALLOY))); }
  if (s.lip) { const [x, y] = roof(1, 1), p = (d, e, r) => [x + d, y + e, 0, r, h * .5], c = line(s.cabin.crown)(x); G.push(tube([p(.2, c - .015, .012), p(.06, c * .8, .022), p(-.05, c * .45, .022), p(-.1, c * .3, .008)], q > 1 ? 14 : 8, P)); }
  if (s.step) G.push(...both(t => box(fx - rx - s.arch * 2.1, .045, .15, (fx + rx) / 2, sill(0) + .0, t * (h - .015), { c: '#2a2c2e' })));
  if (s.bed) { const e = s.bed, b = -x0 + .07, n = e - b, m = (e + b) / 2, y = belt(m), f = .74, L = { c: '#1b1c1e' };
    G.push(box(n, .04, s.W - .2, m, f, 0, L), box(.05, y - f + .03, s.W - .16, e, (y + f) / 2, 0, L), box(.05, y - f, s.W - .26, b + .05, (y + f) / 2, 0, L), box(.09, .035, s.W - .24, b + .02, y + .004, 0, L), ...both(t => [box(n - .1, y - f, .05, m, (y + f) / 2, t * (h - .15), L), box(n - .1, .035, .125, m - .01, y + .008, t * (h - .1), L), box(.55, .3, .22, s.axles[1], f + .13, t * (h - .25), L)]), box(.2, .16, s.W * .84, -x0 - .02, .56, 0, { c: '#24272a' }), box(.12, .03, s.W * .5, -x0 - .06, .645, 0, ALLOY)); }
  return mergeGeometries([skin(s, 0, q), skin(s, 1, q), ...G.map(plain), ...(s.extra ? s.extra(q).flat(9).map(plain) : []), ...(s.words ? words(s) : [])]);
}
// words on a car: a patch lying on the bodywork. at(u, v) gives its points, u to the reader's right and v up; row: which line of WORDS
export const WORDS = [['PULISYA', '#c4161c'], ['AMBULANCE', '#c4161c'], ['AMBULANCE', '#c4161c', 1], ['FIRE TRUCK', '#ffffff'], ['EMERGENCY 911', '#ffffff'], ['BARANGAY PATROL', '#0f6b36'], ['TOWING', '#1c1d1f'], ['KOLEKSYON NG BASURA', '#17458f'], ['EMERGENCY 911', '#17458f'], ['AMBULANCE', '#0f6b36'], ['AMBULANCE', '#0f6b36', 1], ['BUMBERO', '#ffffff'], ['KOLEKSYON NG BASURA', '#ffffff']];
export function decal(row, at, n = 1) { const V = [], T = [], I = []; for (let j = 0; j <= 2; j++) for (let i = 0; i <= n; i++) { V.push(...at(i / n, j / 2)); T.push(2.002 + i / n * .996, (row + .97 - j / 2 * .94) / 16); } for (let j = 0; j < 2; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, c = a + n + 1; I.push(a, a + 1, c, a + 1, c + 1, c); } const g = finish(V, I, { c: '#ffffff' }); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); return g; }
// [row, x, y, width, height, distance from the middle] on both sides, or on the bonnet: [row, x, 0, width, height, 0, 'hood']
function words(s) { const f = shell(s, 0), find = (x, v) => { let a = 0, b = 1; for (let k = 0; k < 16; k++) { const m = (a + b) / 2; f(m, v)[0] > x ? a = m : b = m; } return f((a + b) / 2, v); }, belt = line(s.body.belt), sill = line(s.body.sill);
  return s.words.flatMap(([row, x, y, w, h, z, on]) => on === 'hood' ? [decal(row, (u, v) => { const X = x - (v - .5) * h, Z = -(u - .5) * w, p = find(X, 2 - max(.001, Math.abs(Z) / (s.W * .474))); return [X, p[1] + .007, Z]; }, 10)] : both(t => decal(row, (u, v) => { const X = x + t * (u - .5) * w, Y = y + (v - .5) * h; return [X, Y, t * (z || find(X, (Y - sill(X)) / (belt(X) - sill(X)))[2] + .007)]; }, 8))); }
let sign; const spelled = () => { if (sign) return sign; const c = document.createElement('canvas'); c.width = 1024; c.height = 1024; const x = c.getContext('2d'); x.textBaseline = 'middle'; x.textAlign = 'center'; x.font = '900 58px Arial, sans-serif'; WORDS.forEach(([w, col, flip], i) => { x.save(); x.translate(512, i * 64 + 34); x.scale((flip ? -1 : 1) * 1000 / x.measureText(w).width, 1.22); x.fillStyle = col; x.fillText(w, 0, 0); x.restore(); }); sign = new THREE.CanvasTexture(c); sign.flipY = false; sign.anisotropy = 8; sign.colorSpace = THREE.SRGBColorSpace; return sign; };
// ---------- the painted texture ----------
// drawn in units of 4096 x 2048 and kept smaller: about 14 MB of graphics memory per model, a third of that on phones
const W = 4096, H = 2048, KEEP = window.matchMedia('(pointer:coarse)').matches ? .22 : .4, made = {};
function sheet(name) {
  if (made[name]) return made[name]; const s = SMOOTH[name], pic = () => { const c = document.createElement('canvas'); c.width = W * KEEP; c.height = H * KEEP; const x = c.getContext('2d'); x.scale(KEEP, KEEP); return x; }, C = pic(), M = pic(), F = [shell(s, 0), shell(s, 1)];
  C.fillStyle = '#fff'; C.fillRect(0, 0, W, H); M.fillStyle = '#f00'; M.fillRect(0, 0, W, H);
  // from a point seen from the side [x, y], the front or back [z, y] or above [x, z] to its place on the sheet
  const axis = { side: [0, 1], front: [2, 1], back: [2, 1], top: [0, 2] };
  const grid = {}, find = (cabin, view, a, b) => { const f = F[cabin], [i, j] = axis[view], N = cabin ? .24 : .2, lo = view === 'top' ? 1 : 0, U = view === 'front' ? [0, N] : view === 'back' ? [1 - N, 1] : [N * .45, 1 - N * .45], d = (u, v) => { const p = f(u, v); return (p[i] - a) ** 2 + (p[j] - b) ** 2; };
    let u = 0, v = 0, best = 1e9; const near = grid[view + cabin] ||= (() => { const L = []; for (let x = 0; x <= 40; x++) for (let y = 0; y <= 14; y++) { const U1 = mix(U[0], U[1], x / 40), V1 = lo + y / 14, p = f(U1, V1); L.push([p[i], p[j], U1, V1]); } return L; })();
    for (const g of near) { const e = (g[0] - a) ** 2 + (g[1] - b) ** 2; if (e < best) { best = e; u = g[2]; v = g[3]; } }
    for (let k = 0, su = (U[1] - U[0]) / 40, sv = 1 / 14; k < 26; k++) { let hit = false; for (const [x, y] of [[su, 0], [-su, 0], [0, sv], [0, -sv]]) { const U1 = min(U[1], max(U[0], u + x)), V1 = min(lo + 1, max(lo, v + y)), e = d(U1, V1); if (e < best) { best = e; u = U1; v = V1; hit = true; } } if (!hit) { su /= 2; sv /= 2; } }
    return [view !== 'side' && !(view === 'top' ? b : a) ? (view === 'top' ? u * W : u > .5 ? W + 30 : -30) : u * W, (view === 'top' ? place(cabin, max(1.0001, v)) : place(cabin, v)) * H]; };
  // points: [view, a, b]; a curve runs smoothly through them, 'c' after a point makes a corner there
  const path = (cabin, L, closed) => { const n = L.length, D = []; for (let i = 0; i < (closed ? n : n - 1); i++) { const p = L[i], r = L[(i + 1) % n], o = p[3] || (!closed && !i) ? p : L[(i - 1 + n) % n], e = r[3] || (!closed && i === n - 2) ? r : L[(i + 2) % n], same = p[0] === r[0], k = same ? 10 : 1;
      for (let t = 0; t < k; t++) { const x = t / k, c = i => { const a = o[0] === p[0] ? o[i] : p[i], d = e[0] === r[0] ? e[i] : r[i]; return .5 * (2 * p[i] + (r[i] - a) * x + (2 * a - 5 * p[i] + 4 * r[i] - d) * x * x + (3 * p[i] - a - 3 * r[i] + d) * x ** 3); }; D.push(find(cabin, p[0], same ? c(1) : p[1], same ? c(2) : p[2])); } }
    if (!closed) D.push(find(cabin, ...L[n - 1])); return D; };
  const trace = (x, D, closed) => { x.beginPath(); D.forEach((p, i) => i ? x.lineTo(...p) : x.moveTo(...p)); if (closed) x.closePath(); };
  const fill = (cabin, L, c, m, more) => { const D = path(cabin, L, 1); trace(C, D, 1); C.fillStyle = c; C.fill(); trace(M, D, 1); M.fillStyle = m; M.fill(); if (more) { C.save(); M.save(); trace(C, D, 1); C.clip(); trace(M, D, 1); M.clip(); more(); C.restore(); M.restore(); } return D; };
  const draw = (cabin, L, w, c, m, closed) => { const D = path(cabin, L, closed); for (const [x, k] of [[C, c], [M, m]]) if (k) { trace(x, D, closed); x.lineWidth = w; x.lineJoin = x.lineCap = 'round'; x.strokeStyle = k; x.save(); x.scale(.5, 1); x.stroke(); x.restore(); } };
  const seam = (cabin, L, closed) => { draw(cabin, L.map(p => p[0] === 'top' ? [p[0], p[1] - .006, ...p.slice(2)] : [p[0], p[1], p[2] - .006, p[3]]), 5, '#ffffff', 0, closed); draw(cabin, L, 8, 'rgba(0,0,0,.2)', 0, closed); draw(cabin, L, 4, '#26272a', '#900', closed); };
  s.paint({ C, M, find, fill, draw, seam, s });
  const tex = (x, colour) => { const t = new THREE.CanvasTexture(x.canvas); t.flipY = false; t.anisotropy = 8; if (colour) t.colorSpace = THREE.SRGBColorSpace; return t; };
  return made[name] = { map: tex(C, true), mask: tex(M) };
}
// ---------- how it shines ----------
// clear coat over the paint, tinted glass, chrome: they mirror the sky, a rough skyline and the road; the sun leaves a glint
// bodies from free models bring a paint sheet of their own (kits.js); their place on it starts at x = 4
export const KITS = {};
export function glossy(base, name, sky, sun) {
  const m = base(), first = m.onBeforeCompile; m.customProgramCacheKey = () => 'smooth'; m.onBeforeCompile = (s, r) => { first(s, r); const S = (!KITS[name] && SMOOTH[name]) || { axles: [99, 99], r: 0, arch: 0 }, { map, mask } = KITS[name] || (SMOOTH[name] ? sheet(name) : { map: spelled(), mask: spelled() });
    Object.assign(s.uniforms, { words: { value: spelled() }, skin: { value: map }, mask: { value: mask }, skyC: sky, sunD: sun.sunD, sunC: sun.sunC, wheels: { value: new THREE.Vector4(...S.axles, S.r, S.arch) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSkin; varying vec3 vAt; varying float vKind;').replace('vec3 transformed=posed;//gl', 'vec3 transformed=posed; vSkin=uv; vAt=position; vKind=rig.x>.5&&rig.x<3.5?1.:0.;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vSkin; varying vec3 vAt; varying float vKind; uniform sampler2D skin, mask, words; uniform vec3 skyC, sunD, sunC; uniform vec4 wheels;')
      .replace('#include <color_fragment>', `vec3 wax=vec3(vKind,0.,0.), dyeC=vColor.rgb; float rim=0.;
  if(vSkin.x>3.5){ vec2 at=vSkin-vec2(4.,0.); wax=texture2D(mask,at).rgb; dyeC=texture2D(skin,at).rgb*mix(vec3(1.),vColor.rgb,smoothstep(0.,.5,wax.r)); }
  else if(vSkin.x>1.5){ vec4 t=texture2D(words,vec2(vSkin.x-2.,vSkin.y)); if(t.a<.5) discard; dyeC=t.rgb; wax=vec3(.5,0.,0.); }
  else if(vSkin.x>-.5){ vec4 t=texture2D(skin,vSkin); wax=texture2D(mask,vSkin).rgb; wax.r=smoothstep(0.,.5,wax.r); dyeC=t.rgb*mix(vec3(1.),vColor.rgb,wax.r);
    if(vSkin.y<.505){ float d=min(distance(vAt.xy,vec2(wheels.x,wheels.z)),distance(vAt.xy,vec2(wheels.y,wheels.z))); if(d<wheels.w&&abs(vAt.z)>.5) discard; rim=abs(vAt.z)>.5?1.-smoothstep(wheels.w,wheels.w+.03,d):0.; dyeC*=1.-.45*(1.-smoothstep(wheels.w,wheels.w+.01,d))*step(.5,abs(vAt.z)); dyeC*=mix(.55,1.,smoothstep(.16,.4,vAt.y)); } }
  else if(vKind<.5&&min(dyeC.r,min(dyeC.g,dyeC.b))>.35) wax=vec3(0.,0.,.8);
  diffuseColor.rgb*=dyeC;`)
      .replace('#include <opaque_fragment>', `{ vec3 V=normalize(vViewPosition), N=normalize(normal), R=(vec4(reflect(-V,N),0.)*viewMatrix).xyz; float nv=clamp(dot(V,N),0.,1.), a=atan(R.z,R.x)*5., c=floor(a), h=.05+.2*fract(sin(c*12.98)*43758.5), y=R.y;
  float soft=.03+fwidth(y); vec3 env=mix(skyC*.34,skyC*mix(1.12,.8,smoothstep(.2,1.,y)),smoothstep(h-soft,h+soft,y)); env=mix(skyC*.2,env,smoothstep(-.06,.02,y));
  float k=wax.r*.05+wax.g*.075, f=(k+(step(.01,k)-k)*pow(1.-nv,5.))*step(.01,k); f=max(f*(1.-rim*.5),wax.b*.62); outgoingLight=mix(outgoingLight,env,clamp(f,0.,1.));
  float lit=clamp(dot(reflectedLight.directDiffuse,vec3(.4))/max(.02,dot(diffuseColor.rgb,vec3(.4))),0.,1.); float g=max(dot(R,sunD),0.); outgoingLight+=sunC*lit*step(.01,k+wax.b)*(pow(g,900.)*3.+pow(g,60.)*.1); }
#include <opaque_fragment>`); }; return m; }
