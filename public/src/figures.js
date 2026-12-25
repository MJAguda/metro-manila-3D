// People and motorcycles: smooth bodies made of rounded tubes, moved by the graphics card. A model faces +x, its right is +z.
// Each corner knows its colour group (0 fixed, 1 paint or hair, 2 top, 3 trousers, 4 skin, 5 helmet or shoes) and what it
// hangs on: 0 body, 1 and 2 right and left leg, 3 and 4 right and left arm, 5 a wheel.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { cos, sin, PI, hypot, max, round } from './common.js';
const V = THREE.Vector3, PAINT = 1, TOP = 2, LEGS = 3, SKIN = 4, HAT = 5, rgb = s => { const c = new THREE.Color(s); return [c.r, c.g, c.b]; };
function finish(P, I, { c = '#fff', slot = 0, rig = 0, px = 0, py = 0, alt = null }) {
  const g = new THREE.BufferGeometry(), n = P.length / 3, C = [], k = rgb(slot ? '#fff' : c); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
  const D = new Float32Array(n * 3); if (alt) for (let i = 0; i < n * 3; i++) D[i] = alt[i] - P[i]; for (let i = 0; i < n; i++) C.push(...k);
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('alt', new THREE.BufferAttribute(D, 3)); g.setAttribute('rig', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [slot, rig, px, py]).flat(), 4)); return g;
}
// a rounded tube through the points [x, y, z, radius along the bend, radius across]; ends are closed
function ring(L, n, close = .5) {
  const P = [], m = L.length, dir = i => { const a = L[max(0, i - 1)], b = L[Math.min(m - 1, i + 1)]; return new V(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); };
  for (let i = 0; i < m; i++) { const t = dir(i), side = Math.abs(t.z) > .8 ? new V(0, 1, 0) : new V(0, 0, 1), b = side.addScaledVector(t, -side.dot(t)).normalize(), a = new V().crossVectors(t, b), [x, y, z, r, q = r] = L[i];
    for (let j = 0; j < n; j++) { const u = cos(j / n * 2 * PI) * r, v = sin(j / n * 2 * PI) * q; P.push(x + a.x * u + b.x * v, y + a.y * u + b.y * v, z + a.z * u + b.z * v); } }
  for (const i of [0, m - 1]) { const t = dir(i), s = (i ? 1 : -1) * close * Math.min(L[i][3], L[i][4] ?? L[i][3]); P.push(L[i][0] + t.x * s, L[i][1] + t.y * s, L[i][2] + t.z * s); } return P;
}
function tube(L, n, o = {}) { const m = L.length, I = []; for (let i = 0; i + 1 < m; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + (j + 1) % n; I.push(a, a + n, b, b, a + n, b + n); } for (let j = 0; j < n; j++) { const k = (j + 1) % n; I.push(m * n, j, k, m * n + 1, (m - 1) * n + k, (m - 1) * n + j); }
  // the winding depends on the frame, so check it once and turn it round if needed
  const P = ring(L, n, o.close); const g = finish(P, I, { ...o, alt: o.to && ring(o.to, n, o.close) }), N = g.attributes.normal, q = (m >> 1) * n, c = L[m >> 1]; if ((P[q * 3] - c[0]) * N.getX(q) + (P[q * 3 + 1] - c[1]) * N.getY(q) + (P[q * 3 + 2] - c[2]) * N.getZ(q) < 0) { for (let i = 0; i < I.length; i += 3) [I[i], I[i + 1]] = [I[i + 1], I[i]]; return finish(P, I, { ...o, alt: o.to && ring(o.to, n, o.close) }); } return g; }
const ball = (x, y, z, a, b, c, n, o) => tube([-.985, -.86, -.55, 0, .55, .86, .985].map(t => { const r = Math.sqrt(1 - t * t); return [x, y + t * b, z, a * r, c * r]; }), n, { close: .25, ...o });
const box = (w, h, d, x, y, z, o = {}, tilt = 0) => { const b = new THREE.BoxGeometry(w, h, d); if (tilt) b.rotateZ(tilt); b.translate(x, y, z); const g = finish(Array.from(b.attributes.position.array), Array.from(b.index.array), o); g.setAttribute('normal', b.attributes.normal); return g; };
const flip = L => L.map(([x, y, z, ...r]) => [x, y, -z, ...r]);

// ---------- people ----------
// q: detail, 2 close by, 1 across the street, 0 far away
function person(q, { woman = false, legs = 'long', hair = woman ? 'long' : 'short', bag = '', cap = false, umbrella = false, vest = false }) {
  const G = [], n = [5, 8, 14][q], m = [4, 6, 10][q], k = woman ? .9 : 1, add = g => G.push(g);
  // trunk
  const T = woman ? [[.89, .108, .17], [.96, .118, .178], [1.04, .1, .15], [1.12, .09, .134], [1.22, .108, .148], [1.3, .115, .16], [1.38, .095, .168], [1.43, .072, .12], [1.475, .046, .056]] : [[.89, .112, .168], [.96, .12, .17], [1.05, .112, .158], [1.15, .113, .163], [1.27, .124, .182], [1.36, .112, .188], [1.415, .088, .15], [1.45, .062, .092], [1.48, .05, .06]];
  add(tube((q ? T : [T[0], T[3], T[5], T[8]]).map(([y, a, b]) => [y > 1.1 && y < 1.35 ? .008 : 0, y, 0, a, b]), n, { slot: TOP, close: .1 }));
  // head and neck
  add(tube([[-.005, 1.44, 0, .052, .052], [.004, 1.55, 0, .05, .05]], m, { slot: SKIN }));
  const Hd = [[1.497, .034, .034, .034], [1.52, .028, .066, .05], [1.555, .014, .086, .066], [1.6, .008, .094, .073], [1.65, .002, .097, .076], [1.685, -.006, .082, .068], [1.71, -.01, .05, .045]];
  add(tube((q ? Hd : [Hd[0], Hd[3], Hd[6]]).map(([y, x, a, b]) => [x, y, 0, a, b]), n, { slot: SKIN }));
  if (q === 2) { add(tube([[.098, 1.632, 0, .008, .009], [.112, 1.596, 0, .013, .015], [.1, 1.582, 0, .008, .012]], 6, { slot: SKIN }));
    for (const s of [-1, 1]) { add(ball(.0935, 1.625, s * .031, .006, .0075, .0135, 6, { c: '#f1ece4' })); add(ball(.0985, 1.625, s * .031, .003, .006, .006, 5, { c: '#1c120c' })); add(box(.006, .006, .03, .097, 1.647, s * .032, { c: '#1a120e' })); add(ball(.004, 1.61, s * .079, .019, .028, .009, 6, { slot: SKIN })); }
    add(ball(.093, 1.556, 0, .008, .008, .023, 6, { c: woman ? '#9a3f3c' : '#8a5146' })); }
  // hair or cap
  const Hr = [[1.55, -.05, .048, .064], [1.6, -.034, .075, .079], [1.655, -.018, .092, .084], [1.7, -.004, .094, .08], [1.735, -.008, .066, .058], [1.75, -.01, .03, .028]]; add(tube((q ? Hr : [Hr[0], Hr[3], Hr[5]]).map(([y, x, a, b]) => [x, y, 0, a, b]), n, { slot: PAINT }));
  if (hair === 'long') add(tube([[-.05, 1.68, 0, .05, .078], [-.078, 1.58, 0, .034, .082], [-.105, 1.47, 0, .03, .086], [-.118, 1.36, 0, .022, .072]].slice(0, q ? 4 : 3), max(5, m), { slot: PAINT }));
  if (hair === 'tail' && q) add(tube([[-.095, 1.66, 0, .022], [-.15, 1.6, 0, .027], [-.155, 1.5, 0, .018], [-.14, 1.42, 0, .007]], 6, { slot: PAINT }));
  if (cap) { add(tube([[-.004, 1.665, 0, .102, .087], [-.006, 1.71, 0, .095, .081], [-.012, 1.752, 0, .055, .05]], n, { slot: HAT, close: .3 })); if (q) add(tube([[.06, 1.677, 0, .008, .074], [.13, 1.671, 0, .006, .066], [.168, 1.662, 0, .004, .04]], 8, { slot: HAT })); }
  // legs: hip at .92, knee at .5, ankle at .09; the shader bends them there
  for (const s of [1, -1]) { const R = s > 0 ? 1 : 2, z = s * .087, o = { slot: LEGS, rig: R }, skin = { slot: SKIN, rig: R }, w = woman ? .95 : 1, bare = legs === 'shorts' ? .52 : legs === 'skirt' ? .7 : 0, cut = bare || .1;
    if (legs !== 'skirt') add(tube([[0, .95, z * .9, .088 * w, .082 * w], [0, .8, z, .084 * w, .077 * w], [.004, .64, z, .071 * w, .066 * w], ...(bare ? [[.004, bare, z, .072, .069]] : [[.008, .55, z, .062, .058], [.008, .49, z, .06, .056], [0, .42, z, .061, .057], [-.004, .28, z, .056, .052], [-.004, .1, z, .05, .046]])].filter((_, i, a) => q || i === 0 || i === a.length - 1 || i === 4), m, { ...o, close: .1 }));
    if (bare) add(tube([[.004, bare + .06, z, .056 * w, .053 * w], [.008, .49, z, .049 * w, .046 * w], [-.006, .36, z, .054 * w, .048 * w], [-.006, .2, z, .038 * w, .035 * w], [-.004, .07, z, .034, .032]].filter((_, i) => q || i % 2 === 0), m, skin));
    if (q) { add(tube([[-.072, .045, z, .03, .032], [-.03, .058, z, .05, .04], [.05, .048, z * 1.03, .044, .043], [.12, .036, z * 1.06, .03, .044], [.17, .03, z * 1.06, .018, .03]].map(p => [p[0], p[1], p[2], p[3], p[4]]), m, { slot: legs === 'shorts' ? SKIN : HAT, rig: R })); add(box(.25, .022, .084, .048, .012, z * 1.04, { c: legs === 'shorts' ? '#2b2b2e' : '#d9d6cf', rig: R })); } else add(box(.25, .08, .085, .05, .04, z, { slot: HAT, rig: R }));
    // arms: shoulder at 1.4, elbow at 1.13
    const up = umbrella && s > 0, a = { slot: SKIN, rig: up ? 0 : s > 0 ? 3 : 4 }, S = (woman ? .148 : .17) * s, sl = { ...a, slot: TOP }; if (vest) continue; if (up) { add(tube([[0, 1.4, S, .05], [.03, 1.27, S * 1.2, .05], [.05, 1.2, S * 1.24, .046]], m, sl)); add(tube([[.045, 1.22, S * 1.24, .037], [.07, 1.13, S * 1.25, .036], [.17, 1.22, S * 1.05, .029], [.215, 1.3, S * .92, .024]], m, a)); if (q) add(ball(.225, 1.325, S * .9, .032, .036, .026, 6, a)); }
    else { add(tube([[0, 1.408, S * .78, .036 * k, .034 * k], [0, 1.378, S * 1.02, .054 * k, .048 * k], [-.004, 1.3, S * 1.17, .051 * k, .046 * k], [-.006, 1.2, S * 1.23, .052 * k, .048 * k]].slice(q ? 0 : 1), m, { ...sl, close: .1 })); add(tube([[-.006, 1.24, S * 1.21, .038 * k], [-.008, 1.13, S * 1.26, .036 * k], [0, 1.04, S * 1.28, .036 * k, .034 * k], [.008, .9, S * 1.31, .024 * k, .022 * k]].filter((_, i) => q || i !== 2), m, a)); if (q) add(tube([[.008, .91, S * 1.31, .024, .018], [.014, .86, S * 1.31, .036, .017], [.018, .81, S * 1.3, .032, .016], [.02, .77, S * 1.29, .018, .011]], 6, a)); if (q === 2) add(tube([[.03, .885, S * 1.29, .011], [.052, .845, S * 1.26, .01], [.056, .82, S * 1.25, .006]], 5, a)); } }
  if (legs === 'skirt') add(tube([[0, 1, 0, .1, .15], [0, .9, 0, .125, .178], [0, .75, 0, .15, .19], [0, .56, 0, .165, .2]], n, { slot: LEGS, rig: 6, close: 0 }));
  if (bag === 'back') { add(tube([[-.17, 1, 0, .07, .13], [-.19, 1.08, 0, .085, .145], [-.19, 1.27, 0, .08, .14], [-.165, 1.39, 0, .055, .11]], n, { slot: HAT })); if (q === 2) for (const s of [-1, 1]) add(tube([[-.1, 1.4, s * .1, .012, .022], [.03, 1.45, s * .105, .01, .022], [.118, 1.36, s * .11, .01, .022], [.13, 1.22, s * .12, .01, .022], [.02, 1.08, s * .165, .01, .02]], 5, { slot: HAT })); }
  if (bag === 'sling') { add(tube([[.01, .84, -.225, .1, .038], [.01, .95, -.23, .11, .045], [.01, 1.03, -.225, .1, .032]], max(6, m), { slot: HAT })); if (q === 2) add(tube([[.02, 1.02, -.215, .008, .012], [.115, 1.2, -.07, .008, .012], [.105, 1.36, .06, .008, .012], [.02, 1.46, .125, .008, .012], [-.09, 1.36, .07, .008, .012], [-.1, 1.2, -.07, .008, .012], [-.02, 1.02, -.215, .008, .012]], 5, { slot: HAT })); }
  if (umbrella) { const S = .168 * .9; add(tube([[.225, 1.27, S, .008], [.13, 1.98, S * .5, .006]], 5, { c: '#c9ccd0' })); const N = q === 2 ? 16 : 8, P = [.12, 2.02, S * .45], I = []; for (const [r, y] of [[.25, 1.97], [.44, 1.84], [.5, 1.74]]) for (let i = 0; i < N; i++) { const a = i / N * 2 * PI, w = i % 2 ? .97 : 1; P.push(.12 + cos(a) * r * w, y + (i % 2 ? .02 : 0), S * .45 + sin(a) * r * w); } for (let i = 0; i < N; i++) { const j = (i + 1) % N; I.push(0, 1 + j, 1 + i); for (const o of [1, 1 + N]) I.push(o + i, o + j, o + N + i, o + j, o + N + j, o + N + i); } add(finish(P, I, { slot: HAT })); }
  return mergeGeometries(G);
}
const WHO = [{}, { woman: true, bag: 'sling' }, { legs: 'shorts', cap: true }, { woman: true, legs: 'skirt', umbrella: true }, { bag: 'back' }, { woman: true, hair: 'tail', bag: 'back' }];
// a traffic enforcer: uniform, cap and reflective vest. The arms are separate so they can signal; they hang from the shoulder at 0, 0
export const ENFORCER = [2, 1].map(q => { const n = [5, 10, 18][q], b = (y, x, a, c) => [x, y, 0, a, c], y = '#c9e02a', w = '#e9edf0', d = '#1b2333'; return mergeGeometries([person(q, { cap: true, vest: true }), tube([b(.98, 0, .134, .19), b(1.05, .002, .128, .177), b(1.15, .004, .129, .18), b(1.27, .004, .14, .196), b(1.36, .002, .126, .186), b(1.425, 0, .094, .142)], n, { c: y, close: 0 }), ...[1.06, 1.2].map(h => tube([b(h, .003, .1345, .186), b(h + .045, .003, .136, .188)], n, { c: w, close: 0 })), tube([b(.93, 0, .13, .184), b(.975, 0, .129, .183)], n, { c: d, close: 0 })]); });
export const ARM = [2, 1].map(q => { const m = [4, 6, 10][q]; return mergeGeometries([tube([[0, .02, 0, .045], [0, -.02, 0, .054], [0, -.1, 0, .051], [0, -.2, 0, .047]], m, { slot: TOP, close: .2 }), tube([[0, -.17, 0, .038], [.004, -.27, 0, .036], [.012, -.36, 0, .034], [.02, -.47, 0, .026]], m, { slot: SKIN }), tube([[.02, -.45, 0, .032, .032], [.022, -.5, 0, .034, .022], [.024, -.56, 0, .044, .017], [.026, -.62, 0, .038, .015], [.028, -.665, 0, .016, .011]], m, { c: '#f3f4f2' })]); });
export const PEOPLE = WHO.map(w => [person(2, w), person(1, w), person(0, { ...w, bag: w.bag === 'back' ? 'back' : '' })]);

// ---------- motorcycles ----------
const wheelAt = (x, r, w, q, z = 0, rim = '#8f9498', wire = false) => { const o = { rig: 5, px: x, py: r }, n = [8, 14, 24][q], G = [], P = [], I = [], s = [4, 5, 8][q]; for (let i = 0; i < n; i++) for (let j = 0; j < s; j++) { const a = i / n * 2 * PI, b = j / s * 2 * PI, R = r - w + cos(b) * w; P.push(x + cos(a) * R, r + sin(a) * R, z + sin(b) * w); const c = ((i + 1) % n) * s, d = (j + 1) % s; I.push(i * s + j, i * s + d, c + j, c + j, i * s + d, c + d); } G.push(finish(P, I, { c: '#131314', ...o }));
  G.push(tube([[x, r, z - .055, .05], [x, r, z + .055, .05]], max(6, s), { c: '#5b5f63', ...o })); if (wire) G.push(tube([[x, r, z - .012, r - w * 1.75], [x, r, z + .012, r - w * 1.75]], n, { c: '#a9adb0', close: 0, ...o }), tube([[x, r, z - .016, r - w * 2.5], [x, r, z + .016, r - w * 2.5]], n, { c: '#2b2d30', close: 0, ...o })); if (q) for (let i = 0, m = wire ? 9 : 5; i < m; i++) { const a = i / m * 2 * PI; G.push(tube([[x + cos(a) * .04, r + sin(a) * .04, z, wire ? .007 : .02, wire ? .02 : .014], [x + cos(a) * (r - w * 1.8), r + sin(a) * (r - w * 1.8), z, wire ? .005 : .015, wire ? .02 : .011]], 4, { c: rim, ...o })); } if (q === 2) G.push(tube([[x, r, z - .05, .095], [x, r, z - .044, .095]], 16, { c: '#a9adb0', close: 0, ...o })); return G; };
function rider(q, { x = 0, back = false, z0 = 0 }) { // seated, hands on the bars; at a stop the left foot goes down to the road
  const G = [], n = [5, 8, 14][q], m = [4, 6, 10][q], add = g => G.push(g), t = L => L.map(p => [p[0] + x, p[1], p[2] + z0, ...p.slice(3)]), up = back ? .06 : 0, lean = back ? -.03 : 0;
  add(tube(t([[-.17, .76 + up, 0, .13, .165], [-.15, .86 + up, 0, .125, .16], [-.11, 1.0 + up, 0, .115, .155], [-.06 + lean, 1.14 + up, 0, .122, .178], [-.02 + lean, 1.24 + up, 0, .108, .19], [0 + lean, 1.3 + up, 0, .08, .15], [.012 + lean, 1.345 + up, 0, .05, .06]].filter((_, i) => q || i % 2 === 0)), n, { slot: TOP, close: .15 }));
  add(tube(t([[.01 + lean, 1.31 + up, 0, .048], [.03 + lean, 1.42 + up, 0, .05]]), m, { slot: SKIN }));
  // helmet with a visor
  const hx = .05 + lean, hy = 1.49 + up; add(ball(hx + x, hy, z0, .138, .142, .122, n, { slot: HAT })); if (q) { const V_ = []; for (const [y, r] of [[-.045, .128], [.005, .142], [.05, .134]]) V_.push([hx + .012, hy + y, 0, r, .112]); add(tube(t(V_), n, { c: '#14181c', close: 0 })); add(tube(t([[hx - .012, hy + .025, 0, .14, .124], [hx - .012, hy + .09, 0, .118, .106], [hx - .012, hy + .145, 0, .04, .038]]), n, { slot: HAT })); add(tube(t([[hx - .02, hy - .1, 0, .1, .098], [hx - .02, hy + .03, 0, .1315, .1235]]), n, { slot: HAT, close: .1 })); }
  for (const s of [1, -1]) {
    const Sh = [lean, 1.265 + up, s * .185], El = back ? [.13, 1.06 + up, s * .235] : [.16, 1.03, s * .275], Ha = back ? [.3, .98 + up, s * .15] : [.4, 1.03, s * .305]; add(tube(t([[Sh[0] - .01, Sh[1] + .02, s * .16, .05], [Sh[0] + .02, Sh[1] - .03, s * .205, .055], [(Sh[0] + El[0]) / 2, (Sh[1] + El[1]) / 2, (Sh[2] + El[2]) / 2 + s * .01, .05], [El[0], El[1], El[2], .043]]), m, { slot: TOP, close: .2 })); add(tube(t([[El[0] - .02, El[1] + .02, El[2], .036], [El[0] + .02, El[1] - .012, El[2], .038], [(El[0] + Ha[0]) / 2, (El[1] + Ha[1]) / 2, (El[2] + Ha[2]) / 2, .032], [Ha[0] - .03, Ha[1], Ha[2], .025]]), m, { slot: SKIN })); if (q) add(ball(Ha[0] + x, Ha[1], Ha[2] + z0, .042, .03, .044, 6, { slot: SKIN }));
    const Hi = [-.13, .8 + up, s * .095], Kn = back ? [.2, .74 + up, s * .235] : [.26, .75, s * .165], An = back ? [.06, .4, s * .215] : [.2, .39, s * .15], K2 = [.17, .56, s * .27], A2 = [.05, .13, s * .33], leg = (K, A) => t([[...Hi, .09], [(Hi[0] + K[0]) / 2, (Hi[1] + K[1]) / 2 + .01, (Hi[2] + K[2]) / 2, .08], [K[0] - .03, K[1] + .005, K[2], .064], [K[0] + .01, K[1] - .05, K[2], .06], [(K[0] + A[0]) / 2, (K[1] + A[1]) / 2, (K[2] + A[2]) / 2, .056], [A[0], A[1], A[2], .044]]), foot = A => t([[A[0] - .07, A[1] - .05, A[2], .032], [A[0] - .02, A[1] - .04, A[2], .05, .04], [A[0] + .08, A[1] - .06, A[2], .036, .044], [A[0] + .17, A[1] - .075, A[2], .02, .032]]), down = !back && s < 0;
    add(tube(leg(Kn, An), m, { slot: LEGS, to: down && leg(K2, A2) })); add(tube(foot(An), m, { c: '#1d1c1c', to: down && foot([A2[0], .1, A2[2]]) })); }
  return G;
}
// The commonest motorcycles here, by shape and wheelbase and without badges. f, b: wheel positions, r wheel radius, tw half the tyre's width,
// w: how wide the front is, tail: how far the tail rises, tunnel: a high spine instead of a flat floor, screen: height of the windscreen
export const BIKES = {
  click: { f: .645, b: -.635, r: .285, tw: .046, w: 1, tail: .04, lamp: 'vee', rim: '#2b2d30' },
  beat: { f: .63, b: -.626, r: .27, tw: .044, w: .93, tail: 0, lamp: 'low', rim: '#8f9498' },
  mio: { f: .632, b: -.628, r: .275, tw: .043, w: .9, tail: .02, lamp: 'apron', rim: '#2b2d30' },
  nmax: { f: .675, b: -.665, r: .275, tw: .062, w: 1.22, tail: .03, lamp: 'wide', tunnel: true, screen: .2, rim: '#8f9498' },
  aerox: { f: .68, b: -.67, r: .285, tw: .066, w: 1.12, tail: .09, lamp: 'twin', tunnel: true, screen: .09, rim: '#b98a2f' },
  raider: { bone: 'under', f: .65, b: -.63, r: .295, tw: .042, tail: .07, rim: '#2b2d30' },
  tmx: { bone: 'tank', f: .62, b: -.6, r: .3, tw: .042, lamp: 'square', wire: true, rim: '#a9adb0' },
  barako: { bone: 'tank', f: .63, b: -.61, r: .305, tw: .046, lamp: 'round', wire: true, rim: '#a9adb0', big: 1.12 },
  big: { bone: 'tank', f: .7, b: -.7, r: .315, tw: .075, lamp: 'round', rim: '#2b2d30', big: 1.35, naked: true },
};
// brightest point of the lamps, front x and height, back x and height
export const GLOWS = { click: [.565, .87, -.9, .8], beat: [.565, .76, -.89, .755], mio: [.56, .74, -.89, .775], nmax: [.6, .83, -.94, .79], aerox: [.59, .82, -.92, .85], raider: [.565, .87, -.86, .83], tmx: [.61, .88, -.86, .71], barako: [.63, .89, -.87, .71], big: [.67, .9, -.88, .78] };
const LIGHT = { c: '#eef2f4' }, REDL = { c: '#a31712' }, AMBR = { c: '#d98a1f' }, MET = { c: '#8d9195' }, CHR = { c: '#c4c8ca' }, BLK = { c: '#1b1c1e' };
function moto(q, k, z = 0) {
  const S = BIKES[k], m = [4, 6, 12][q], G = [], add = (L, o, n = m) => G.push(tube(L.map(p => [p[0], p[1], p[2] + z, ...p.slice(3)]), n, o)), spot = (x, y, u, a, b, c, o, n = 8) => G.push(ball(x, y, u + z, a, b, c, n, o)), P = { slot: PAINT }, D = BLK, two = f => { for (const s of [-1, 1]) f(s); };
  G.push(...wheelAt(S.f, S.r, S.tw, q, z, S.rim, S.wire), ...wheelAt(S.b, S.r, S.tw * 1.12, q, z, S.rim, S.wire));
  // handlebar, mirrors and fork are where the rider's hands expect them
  const bar = (x, y) => { if (!q) return add([[.38, 1.03, -.34, .02], [.38, 1.03, .34, .02]], D, 4); two(s => { add([[x, y, s * .02, .016], [.39, 1.05, s * .16, .015], [.365, 1.035, s * .24, .02], [.35, 1.03, s * .36, .021]], D, 6); add([[.38, 1.05, s * .22, .007], [.36, 1.18, s * .27, .006], [.36, 1.2, s * .3, .006]], D, 4); if (S.wire) spot(.355, 1.215, s * .32, .012, .05, .05, D); else add([[.35, 1.205, s * .32, .04, .06], [.366, 1.21, s * .32, .035, .055]], D, 8); if (q > 1) add([[.4, 1.045, s * .2, .006], [.42, 1.025, s * .33, .006]], MET, 4); }); };
  const plate = (x, y) => q && G.push(box(.012, .13, .2, x, y, z, { c: '#e9e7de' }, .35));
  if (!S.bone) { // scooters
    const w = S.w, t = S.tail, n = S.f - .63; bar(.39, 1.02);
    add([[.42 + n, .6, 0, .07, .1 * w], [.47 + n, .74, 0, .085, .155 * w], [.45 + n, .87, 0, .08, .15 * w], [.39, .985, 0, .055, .11 * w]], P);
    add([[.44, .76, 0, .045, .19 * w], [.36, .56, 0, .04, .19 * w], [.28, .38, 0, .035, .155 * w], [.2, .28, 0, .03, .115 * w]], P);
    if (S.tunnel) { add([[.36, .56, 0, .1, .11], [.16, .5, 0, .13, .115], [-.04, .54, 0, .15, .13]], P); two(s => add([[.36, .32, s * .13, .03, .06], [.12, .285, s * .16, .028, .07], [-.12, .32, s * .16, .035, .06]], D)); } else add([[.34, .3, 0, .035, .125], [.1, .28, 0, .045, .145], [-.12, .32, 0, .06, .135]], D);
    add([[-.02, .42, 0, .07, .09 * w], [-.16, .54, 0, .12, .145 * w], [-.4, .62 + t * .3, 0, .11, .15 * w], [-.68, .7 + t * .8, 0, .065, .11 * w], [-.87 - n, .765 + t, 0, .026, .055]], P);
    add([[.06, .69, 0, .025, .07], [-.08, .715, 0, .05, .115 * w], [-.34, .735, 0, .055, .135 * w], [-.52, .79 + t * .4, 0, .05, .12 * w], [-.74, .82 + t * .8, 0, .026, .08]], { c: '#17171a' });
    add([[.45 + n, .56, 0, .06, .07 + S.tw * .2], [S.f - .03, S.r * 2 + .022, 0, .022, .03 + S.tw], [S.f + .1, S.r * 1.97, 0, .016, .025 + S.tw], [S.f + .21, S.r * 1.7, 0, .008, .012 + S.tw]], P);
    add([[-.55, .575, 0, .03, .07], [-.76, .565, 0, .02, .075], [S.b - .29, .46, 0, .01, .07]], D);
    add([[-.02, .3, 0, .1, .1], [-.3, .33, .05, .11, .1], [S.b + .02, S.r + .01, .085, .06, .035]], { c: '#3c3f43' });
    if (!q) { spot(.52 + n, .82, 0, .05, .05, .1, LIGHT, 5); return G; }
    two(s => { add([[.47 + n, .72, s * .085, .02], [S.f, S.r, s * (.065 + S.tw * .4), .022]], MET, 6); add([[-.44, .64, s * .125, .02], [S.b + .1, .32, s * .125, .024]], { c: S.tunnel ? '#c9a13a' : '#c23a2a' }, 6); add([[-.1, .5, s * .13 * w, .02, .012], [-.4, .57 + t * .3, s * .152 * w, .03, .012], [-.7, .68 + t * .7, s * .108 * w, .015, .01]], D, 6);
      if (S.lamp === 'vee') { add([[.545 + n, .855, s * .02, .03, .03], [.5 + n, .885, s * .1, .026, .04], [.44 + n, .91, s * .145, .01, .02]], LIGHT, 8); spot(.5 + n, .7, s * .12, .03, .045, .02, AMBR, 6); }
      if (S.lamp === 'low') spot(.485, .8, s * .118, .03, .028, .03, AMBR, 6);
      if (S.lamp === 'apron') { add([[.545, .735, s * .015, .035, .03], [.5, .79, s * .095, .022, .03]], LIGHT, 8); spot(.47, .87, s * .115, .03, .024, .035, AMBR, 6); }
      if (S.lamp === 'wide') { add([[.575, .8, s * .035, .035, .035], [.55, .83, s * .12, .035, .04], [.47, .87, s * .185, .012, .02]], LIGHT, 8); spot(.52, .74, s * .15, .03, .02, .035, AMBR, 6); }
      if (S.lamp === 'twin') { add([[.575, .8, s * .035, .022, .03], [.54, .845, s * .13, .026, .035], [.48, .88, s * .165, .01, .015]], LIGHT, 8); add([[.52, .64, s * .12, .03, .015], [.42, .5, s * .19, .04, .015], [.3, .4, s * .17, .015, .012]], D, 6); }
      spot(-.84 - n, .735 + t, s * .085, .03, .018, .025, AMBR, 6); });
    if (S.lamp === 'low') spot(.525, .755, 0, .045, .055, .1, LIGHT, 10);
    if (S.screen) add([[.46 + n, .93, 0, .012, .14 * w], [.4 + n, .97 + S.screen * .6, 0, .01, .12 * w], [.36 + n, .97 + S.screen, 0, .008, .07 * w]], { c: '#38444c' }, 8); add([[.4, 1, 0, .035, .09], [.36, 1.045, 0, .012, .07]], D, 8);
    spot(-.87 - n, .755 + t, 0, .032, .032, .07 * w, REDL); add([[-.05, .24, .13, .02], [-.28, .22, .15, .022], [-.42, .28, .165, .045], [-.8, .4, .17, .052], [-.83, .405, .17, .03]], { c: '#4a4d50' }, 8); add([[-.5, .325, .17, .055], [-.72, .385, .172, .057]], MET, 8); plate(S.b - .31, .55);
    if (q === 2 && !(S.lamp === 'twin')) add([[-.52, .8 + t, .13, .012], [-.78, .85 + t, .12, .012], [-.84, .85 + t, 0, .012], [-.78, .85 + t, -.12, .012], [-.52, .8 + t, -.13, .012]], MET, 6); return G;
  }
  const f = S.f, B = S.big || 1, under = S.bone === 'under'; bar(.4, 1.03);
  // fork, front mudguard, engine with fins, frame and swing arm
  two(s => q && add([[.41, .98, s * .075, .02], [f, S.r, s * (.06 + S.tw * .4), .021]], under ? { c: '#2b2d30' } : CHR, 6));
  { const A = []; for (let i = 0; i < 6; i++) { const a = .5 + i * .42; A.push([f + cos(a) * (S.r + .03), S.r + sin(a) * (S.r + .03), 0, .008, .035 + S.tw]); } add(A, under || S.naked ? P : CHR); }
  add([[.2, .3, 0, .09, .1 * B], [.02, .32, 0, .13, .12 * B], [-.16, .33, 0, .1, .1 * B]], { c: '#4a4d50' }); add([[.13, .4, 0, .075 * B, .075], [.17, .6, 0, .065 * B, .07]], MET); if (q) { for (let i = 0; i < (q > 1 ? 5 : 2); i++) add([[.135 + i * .008, .43 + i * .035, 0, .088 * B, .09], [.137 + i * .008, .44 + i * .035, 0, .088 * B, .09]], { c: '#6b7075' }, 8); two(s => { add([[-.12, .33, s * .08, .025], [S.b, S.r, s * .09, .022]], D, 6); add([[-.42, .64, s * .125, .02], [S.b + .02, S.r + .05, s * .125, .024]], under ? { c: '#c23a2a' } : CHR, 6); }); add([[.36, .86, 0, .03], [.3, .55, 0, .022], [.22, .3, 0, .02]], D, 6); }
  if (under) { // a slim sport underbone with an upswept tail
    add([[.44, .74, 0, .05, .08], [.47, .85, 0, .075, .125], [.4, .97, 0, .05, .1]], P); add([[.42, .76, 0, .1, .1], [.2, .62, 0, .1, .1], [-.04, .6, 0, .1, .11], [-.35, .66, 0, .085, .12], [-.65, .76, 0, .05, .085], [-.84, .83, 0, .018, .035]], P);
    add([[.1, .69, 0, .025, .06], [-.08, .72, 0, .045, .1], [-.34, .745, 0, .045, .115], [-.52, .81, 0, .035, .1], [-.74, .855, 0, .018, .06]], { c: '#17171a' }); add([[-.5, .63, 0, .02, .055], [-.8, .7, 0, .012, .05], [-.96, .56, 0, .008, .05]], D);
  } else { // tank, long flat seat, side covers, rear mudguard and rack
    add([[.34, .84, 0, .07, .075 * B], [.24, .84, 0, .115, .125 * B], [.06, .815, 0, .1, .12 * B], [-.04, .77, 0, .045, .08]], P); add([[.0, .765, 0, .04, .1], [-.2, .765, 0, .045, .125], [-.5, .785, 0, .05, .125], [-.74, .8 + (S.naked ? .04 : 0), 0, .03, .095]], { c: '#17171a' }); add([[-.1, .56, 0, .085, .105], [-.3, .58, 0, .09, .115], [-.42, .62, 0, .04, .1]], P);
    add([[-.36, .68, 0, .03, .09], [-.66, .7, 0, .02, .085], [-.84, .62, 0, .01, .08], [-.92, .5, 0, .008, .075]], S.naked ? D : P); }
  if (!q) { spot(.52, .88, 0, .06, .06, .08, LIGHT, 5); return G; }
  if (under) { two(s => add([[.545, .84, s * .015, .035, .02], [.49, .89, s * .09, .015, .025]], LIGHT, 8)); spot(-.83, .82, 0, .03, .022, .05, REDL); }
  else { const x = GLOWS[k][0]; if (S.lamp === 'square') { G.push(box(.1, .14, .18, x - .06, .88, z, D), box(.02, .11, .15, x - .005, .88, z, LIGHT)); } else { add([[x - .15, .89, 0, .05], [x - .08, .89, 0, .088 * B], [x - .01, .89, 0, .092 * B]], S.naked ? D : CHR, 12); spot(x + .012, .89, 0, .022, .085 * B, .085 * B, LIGHT, 12); } two(s => spot(x - .1, 1.0, s * .05, .03, .035, .035, D, 8)); G.push(box(.04, .06, .12, GLOWS[k][2] + .025, .71 + (S.naked ? .07 : 0), z, REDL)); if (!S.naked) { two(s => add([[-.56, .82, s * .1, .01], [-.92, .84, s * .1, .01]], CHR, 5)); if (q > 1) for (const u of [-.62, -.72, -.82, -.92]) add([[u, .845, -.1, .008], [u, .845, .1, .008]], CHR, 4); } two(s => add([[.14, .84, s * .125 * B, .05, .008], [.26, .85, s * .12 * B, .04, .008]], CHR, 6)); }
  two(s => { spot(.46, .84, s * .15, .03, .025, .03, AMBR, 6); spot(-.78, .73, s * .13, .03, .022, .026, AMBR, 6); });
  add([[.24, .5, .05, .02], [.26, .3, .09, .022], [.05, .2, .12, .022], [-.35, .25, .14, .034], [-.85, under ? .42 : .32, .15, .042], [-.88, under ? .425 : .325, .15, .025]], CHR, 8); if (S.naked) add([[.3, .62, 0, .03, .15], [.27, .42, 0, .03, .14]], D, 6); plate(-.93, .52); return G;
}
export const MOTOS = Object.fromEntries(Object.keys(BIKES).map(k => [k, [2, 1, 0].map(q => mergeGeometries(moto(q, k)))]));
// who sits on them: alone, with a passenger, or with a delivery box
const crate = q => [box(.44, .42, .44, -.72, 1.08, 0, { slot: PAINT }), box(.46, .05, .46, -.72, 1.31, 0, { slot: PAINT }), ...(q ? [box(.445, .05, .445, -.72, 1.11, 0, { c: '#f2f0ea' })] : [])];
export const RIDERS = [q => rider(q, {}), q => [...rider(q, {}), ...rider(q, { x: -.36, back: true })], q => [...rider(q, {}), ...crate(q)]].map(f => [2, 1, 0].map(q => mergeGeometries(f(q))));
// tricycles: a working motorcycle on the left with a covered sidecar on the right
export const TRIKES = Object.fromEntries(['tmx', 'barako'].map(k => [k, [2, 1, 0].map(q => { const n = [5, 8, 12][q], z = .4, W = .78, P = { slot: PAINT }, S = { c: '#c4c8ca' }, D = { c: '#1f2023' }, G = [...moto(q, k, -.52), ...rider(q, { z0: -.52 }), ...wheelAt(-.28, .24, .05, q, .83)];
  G.push(tube([[.86, .52, z, .1, W * .3], [.74, .5, z, .19, W * .44], [.3, .5, z, .23, W * .5], [-.5, .5, z, .23, W * .5], [-.72, .52, z, .2, W * .48]], max(6, n), P), box(.5, .1, W * .86, -.35, .66, z, D), box(.09, .5, W * .86, -.64, .92, z, D), box(1.62, .05, 1.62, -.06, 1.72, .06, P), box(1.5, .05, 1.48, -.06, 1.765, .06, P), box(.03, .62, W * .86, .66, 1.3, z, { c: '#6f8796' }, .16), box(1.66, .09, .03, -.06, 1.68, .87, S));
  if (q) { for (const [x, u] of [[.7, z + W * .46], [-.7, z + W * .46], [-.7, z - W * .44], [.62, z - W * .44]]) G.push(tube([[x, .6, u, .018], [x * .98, 1.7, u, .018]], 5, S)); G.push(tube([[.1, .42, -.5, .02], [.1, .4, .3, .02]], 5, S), tube([[-.5, .42, -.45, .02], [-.5, .4, .3, .02]], 5, S), ball(.9, .62, z, .04, .06, .06, 8, { c: '#eef2f4' })); } return mergeGeometries(G); })]));

// ---------- drawing them ----------
// per copy: dye = paint, top, trousers and skin as one number each; gait = step or wheel angle, stride, standing still or foot down, hat
export const pack = s => { const c = typeof s === 'string' ? parseInt(s.slice(1), 16) : s; return c; };
const HEAD = `attribute vec4 rig, dye, gait; attribute vec3 alt; vec3 unpack(float c){ vec3 v=vec3(floor(c/65536.),mod(floor(c/256.),256.),mod(c,256.))/255.; return v*v*(v*.3+.7); }
  void turn(inout vec3 p,inout vec3 n,vec2 o,float a){ float c=cos(a),s=sin(a); vec2 d=p.xy-o; p.xy=o+vec2(d.x*c-d.y*s,d.x*s+d.y*c); n.xy=vec2(n.x*c-n.y*s,n.x*s+n.y*c); }
  void pose(inout vec3 p,inout vec3 n){ float k=rig.y, y=p.y; p+=alt*gait.z;
    if(k>4.5&&k<5.5) turn(p,n,rig.zw,-gait.x);
    #ifdef WALKS
    float A=gait.y, h=A*.42; if(k>5.5) p.x*=1.+A*.85*(1.-smoothstep(.55,.98,y));
    if(k>.5&&k<2.5){ float f=gait.x+(k>1.5?3.14159:0.), hip=h*cos(f)+.05*A, knee=-(A*.98*pow(max(0.,-sin(f)),1.4)+A*.12*max(0.,cos(f+.5))); turn(p,n,vec2(-.01,.09),(1.-smoothstep(.07,.13,y))*(-(hip+knee)*.75-A*.25*pow(max(0.,sin(f-.9)),2.))); turn(p,n,vec2(.005,.5),knee*(1.-smoothstep(.43,.57,y))); turn(p,n,vec2(0.,.92),hip*(1.-smoothstep(.8,.99,y))); }
    else if(k>2.5&&k<4.5){ float f=gait.x+(k>3.5?3.14159:0.); turn(p,n,vec2(0.,1.13),(.16+A*.3+A*.18*max(0.,-cos(f)))*(1.-smoothstep(1.07,1.19,y))); turn(p,n,vec2(0.,1.39),(-A*.4*cos(f)+.02)*(1.-smoothstep(1.32,1.43,y))); }
    float tw=.09*A*cos(gait.x)*smoothstep(.95,1.35,y)*(1.-smoothstep(1.46,1.52,y))*(k>.5&&k<2.5?0.:1.); p.xz=vec2(p.x+p.z*tw,p.z-p.x*tw); p.y-=.87*(1.-cos(h*cos(gait.x))); p.z+=.018*A*sin(gait.x)*(k>.5&&k<2.5?smoothstep(.3,1.,y):1.);
    #endif
  }`;
export function figureMaterial(fade, { walks = false, cut = false, sky = null } = {}) { const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: walks ? THREE.DoubleSide : THREE.FrontSide }); if (walks) m.defines = { WALKS: 1 }; m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + HEAD).replace('#include <beginnormal_vertex>', 'vec3 objectNormal=normal, posed=position; pose(posed,objectNormal);').replace('#include <begin_vertex>', 'vec3 transformed=posed;//gl\n')
  .replace('#include <color_vertex>', 'vColor=color; { float k=floor(rig.x+.5); if(k>.5) vColor=unpack(k<1.5?dye.x:k<2.5?dye.y:k<3.5?dye.z:k<4.5?dye.w:gait.w); }'); fade(s, cut);
  // paint and glass mirror a little of the sky: more at a flat angle, and most in the windows
  if (sky) { s.uniforms.skyC = sky; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vGloss;').replace('vec3 transformed=posed;//gl', 'vec3 transformed=posed;\n vGloss=rig.x>.5&&rig.x<3.5?.5:(color.b>color.r*1.6&&color.b<.05?1.2:0.);'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGloss; uniform vec3 skyC;').replace('#include <opaque_fragment>', 'if(vGloss>0.){ vec3 V=normalize(vViewPosition), up=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz); float f=pow(1.-clamp(dot(V,normal),0.,1.),3.), u=smoothstep(-.15,.7,dot(reflect(-V,normal),up)); outgoingLight=mix(outgoingLight,skyC*1.15,min(.75,vGloss*u*(.1+f*.75))); }\n#include <opaque_fragment>'); } }; return m; }
// the shadow someone throws on the ground, pressed flat along the sunlight; only where the sun itself reaches
export function shadowMaterial(sunD, fade, walks) { const m = new THREE.ShadowMaterial({ color: '#000', transparent: true, opacity: .5, depthWrite: false, side: THREE.DoubleSide, stencilWrite: true, stencilFunc: THREE.EqualStencilFunc, stencilRef: 0, stencilZPass: THREE.IncrementStencilOp, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }); if (walks) m.defines = { WALKS: 1 };
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <logdepthbuf_fragment>', '#include <clipping_planes_fragment>').replace('( 1.0 - getShadowMask() )', 'getShadowMask()'); fade(s, false); s.uniforms.sunD = sunD; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 sunD;\n' + HEAD).replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,1.,0.);').replace('#include <begin_vertex>', 'vec3 nn=vec3(0.,1.,0.), transformed=position; pose(transformed,nn);')
    .replace('#include <project_vertex>', 'vec4 flat_=modelMatrix*instanceMatrix*vec4(transformed,1.); { float g=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).y+.012, h=max(0.,flat_.y-g); flat_.xz-=sunD.xz/max(.25,sunD.y)*h; flat_.y=g; } vec4 mvPosition=viewMatrix*flat_; gl_Position=projectionMatrix*mvPosition;').replace('#include <worldpos_vertex>', 'vec4 worldPosition=flat_;'); }; return m; }
export const tris = () => Object.fromEntries(Object.entries({ ...MOTOS, ...TRIKES }).map(([k, L]) => [k, L.map(g => round(g.index.count / 3))]));
export { ball, box, finish, tube, PAINT, TOP, LEGS };
