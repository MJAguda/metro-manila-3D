// Cars, vans, jeepneys and buses: bodies drawn through a row of rounded cross-sections, with separate glass, roof, wheels
// and lamps. A model faces +x and its right (the kerb side) is +z. Three levels of detail each: close by, across the street, far.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ball, box, finish, PAINT, TOP, LEGS, tube } from './figures.js';
import { cos, sin, PI, max } from './common.js';
const GLASS = { c: '#1a242c' }, DARK = { c: '#141517' }, TRIM = { c: '#26282b' }, CHROME = { c: '#b9bdc0' }, LENS = { c: '#e6ebee' }, RED = { c: '#8f1512' }, P = { slot: PAINT }, S1 = { slot: TOP }, S2 = { slot: LEGS };
// a body through sections [x, bottom, top, half width at the bottom, half width at the top, corner size]
function loft(L, q, o, corner = .12) {
  const k = q + 1, n = 4 * (k + 1), V = [], I = [], C = [[1, -1, 0], [1, 1, 1], [-1, 1, 2], [-1, -1, 3]];
  for (const [x, y0, y1, w0, w1, c = corner] of L) { const r = Math.min(c, (y1 - y0) * .49); for (const [s, t, i] of C) { const w = t < 0 ? w0 : w1, y = t < 0 ? y0 : y1; for (let j = 0; j <= k; j++) { const a = (i - 1 + j / k) * PI / 2; V.push(x, y - t * r + sin(a) * r, s * (w - r) + cos(a) * r); } } }
  for (let i = 0; i + 1 < L.length; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + (j + 1) % n; I.push(a, b, a + n, b, b + n, a + n); }
  // closed ends get corners of their own, so the nose and tail stay flat
  for (const i of [0, L.length - 1]) { const b = V.length / 3, [x, y0, y1] = L[i]; for (let j = 0; j < n; j++) V.push(V[(i * n + j) * 3], V[(i * n + j) * 3 + 1], V[(i * n + j) * 3 + 2]); V.push(x, (y0 + y1) / 2, 0); for (let j = 0; j < n; j++) i ? I.push(b + n, b + j, b + (j + 1) % n) : I.push(b + n, b + (j + 1) % n, b + j); }
  // sections run from front to back; turn the faces if they came out inside
  const g = finish(V, I, o), N = g.attributes.normal, m = (L.length >> 1) * n + k + 1; if (N.getY(m) < 0) { for (let i = 0; i < I.length; i += 3) [I[i], I[i + 1]] = [I[i + 1], I[i]]; return finish(V, I, o); } return g;
}
// a disc facing sideways, and a wheel with tyre, rim, spokes and a dark arch around it
function disc(x, y, z, r, n, o) { const V = [x, y, z], I = [], s = z > 0; for (let i = 0; i < n; i++) V.push(x + cos(i / n * 2 * PI) * r, y + sin(i / n * 2 * PI) * r, z); for (let i = 0; i < n; i++) s ? I.push(0, 1 + i, 1 + (i + 1) % n) : I.push(0, 1 + (i + 1) % n, 1 + i); return finish(V, I, o); }
function wheel(x, z, r, q, { wide = .2, rim = '#a9adb0', spokes = 5, arch = 1.17 } = {}) {
  const s = Math.sign(z), a = abs(z), n = [10, 16, 26][q], o = { rig: 5, px: x, py: r }, G = [tube([[x, r, s * (a - wide), r * .93], [x, r, s * (a - wide + .025), r], [x, r, s * (a - .025), r], [x, r, s * a, r * .93]], n, { ...DARK, ...o, close: 0 })];
  if (arch) G.push(disc(x, r * 1.03, s * (a - .012), r * arch, n, DARK)); if (!q) { G.push(disc(x, r, s * (a + .004), r * .6, 8, { c: rim, ...o })); return G; }
  G.push(disc(x, r, s * (a + .003), r * .68, n, { c: '#3a3c3f', ...o }), tube([[x, r, s * (a - .01), r * .7], [x, r, s * (a + .008), r * .69], [x, r, s * (a + .008), r * .61], [x, r, s * (a - .01), r * .6]], n, { c: rim, ...o, close: 0 }), disc(x, r, s * (a + .012), r * .17, 8, { c: rim, ...o }));
  for (let i = 0; i < spokes; i++) { const u = i / spokes * 2 * PI + .3; G.push(tube([[x + cos(u) * r * .1, r + sin(u) * r * .1, s * (a + .008), r * .075, .008], [x + cos(u) * r * .64, r + sin(u) * r * .64, s * (a + .008), r * .06, .008]], 4, { c: rim, ...o, close: 0 })); } return G;
}
const abs = Math.abs, both = f => [1, -1].flatMap(f), axles = (xs, w, r, q, o) => xs.flatMap(x => both(s => wheel(x, s * w, r, q, o)));
const mirrors = (x, y, w, q) => q ? both(s => [tube([[x, y - .05, s * (w - .04), .02], [x + .02, y, s * (w + .07), .022]], 5, DARK), ball(x + .01, y + .03, s * (w + .13), .05, .075, .1, q > 1 ? 9 : 6, P)]) : [];
const plate = (x, y) => box(.015, .13, .38, x, y, 0, { c: '#eceae2' });

// sedan, or a taller sport utility with a tailgate
function car(q, tall) {
  const h = tall ? .16 : 0, top = tall ? 1.7 : 1.43, belt = .93 + h, tail = tall ? -2.12 : -1.62, back = tall ? -1.75 : -.95, r = tall ? .345 : .315, G = [];
  G.push(loft([[2.17, .34, .6 + h, .66, .6, .1], [2.1, .25, .7 + h, .81, .74], [1.75, .2 + h * .3, .79 + h, .885, .82], [1.0, .19 + h * .3, .9 + h, .895, .85], [0, .18 + h * .3, belt, .9, .865], [-1.3, .19 + h * .3, belt + .01, .895, .86], [-1.9, .22 + h * .3, belt - (tall ? 0 : .02), .875, .81], [-2.12, .3 + h * .2, belt - (tall ? .03 : .07), .8, .74], [-2.18, .4 + h * .2, belt - (tall ? .1 : .16), .7, .64, .1]], q, P));
  G.push(loft([[1.06, belt - .08, belt - .02, .76, .72, .04], [.7, belt - .06, belt + (top - belt) * .5, .79, .68, .06], [.32, belt - .05, top - .02, .8, .6, .1], [-.5, belt - .05, top, .8, .61, .1], [back, belt - .05, top - .03, .79, .6, .1], [(back + tail) / 2, belt - .05, belt + (top - belt) * (tall ? .8 : .5), .77, .64, .06], [tail, belt - .08, belt + (tall ? .1 : 0), .72, .68, .04]], q, GLASS));
  G.push(loft([[.36, top - .05, top, .56, .53, .03], [.1, top - .055, top + .035, .635, .56, .05], [-.5, top - .055, top + .045, .64, .57, .05], [back + .05, top - .07, top + .02, .63, .55, .05], [back - .1, top - .09, top - .02, .58, .52, .03]], q, P));
  G.push(...axles([1.36, -1.33], .905, r, q)); if (!q) { G.push(box(.03, .1, 1.3, 2.17, .62 + h, 0, LENS), box(.03, .12, 1.3, -2.17, .78 + h, 0, RED)); return G; }
  // pillars, window frames, door seams and handles
  G.push(...both(s => [tube([[1.05, belt - .04, s * .755, .032], [.7, belt + (top - belt) * .5, s * .7, .03], [.33, top - .03, s * .615, .032]], 6, P), tube([[-.42, belt - .02, s * .81, .035, .012], [-.46, top - .02, s * .625, .035, .012]], 5, DARK), tube([[back + .02, top - .03, s * .615, .045, .03], [(back + tail) / 2, belt + (top - belt) * (tall ? .78 : .5), s * .67, .055, .03], [tail + .03, belt, s * .725, .06, .03]], 6, P), tube([[1.0, belt + .005, s * .815, .012], [0, belt + .02, s * .835, .012], [tail + .15, belt + .02, s * .82, .012]], 4, tall ? DARK : CHROME)]));
  G.push(...[.86, -.44, -1.22].map(x => box(.01, .56, 1.812, x, .58 + h * .7, 0, { c: '#101113' })), ...[-.28, -1.06].map(x => box(.17, .028, 1.835, x, belt - .13, 0, P)), ...mirrors(.72, belt + .07, .82, q));
  // nose and tail
  G.push(box(.05, .13, .95, 2.155, .62 + h, 0, DARK), box(.03, .012, .97, 2.178, .66 + h, 0, CHROME), box(.03, .012, .97, 2.178, .6 + h, 0, CHROME), box(.05, .13, 1.1, 2.15, .38 + h * .4, 0, DARK), ...both(s => [ball(2.06, .66 + h, s * .63, .11, .068, .16, q > 1 ? 12 : 7, LENS), ball(2.09, .4 + h * .4, s * .66, .06, .045, .06, 7, LENS), ball(-2.09, .79 + h, s * .62, .085, tall ? .13 : .08, .15, q > 1 ? 12 : 7, RED)]), plate(2.19, .47 + h * .5), plate(-2.19, .62 + h * .7), box(.05, .12, 1.3, -2.14, .37 + h * .3, 0, TRIM));
  if (q > 1) { G.push(...both(s => [tube([[1.12, belt + .012, s * .28 + .2, .009], [.86, belt + .2, s * .28 - .12, .008]], 4, DARK)]), tube([[-2.14, .27, .5, .035], [-2.24, .27, .5, .035]], 8, CHROME), ball(2.19, .63 + h, 0, .012, .045, .045, 8, CHROME)); if (tall) G.push(...both(s => tube([[.2, top + .03, s * .56, .016], [.1, top + .075, s * .56, .016], [-1.4, top + .07, s * .55, .016], [-1.5, top + .02, s * .54, .016]], 5, CHROME)), tube([[-1.72, top + .02, 0, .02, .5], [-1.95, top - .01, 0, .012, .5]], 8, P)); }
  return G;
}
// a high van, the kind used as a UV Express
function van(q) {
  const G = [loft([[2.4, .36, .78, .74, .7, .1], [2.32, .27, .98, .9, .84], [2.02, .23, 1.06, .945, .9], [.8, .22, 1.1, .955, .925], [-2.2, .22, 1.1, .955, .925], [-2.4, .3, 1.08, .92, .9, .08], [-2.44, .4, 1.06, .88, .87, .06]], q, P),
    loft([[2.16, 1.0, 1.06, .85, .82, .04], [1.8, 1.0, 1.5, .88, .8, .08], [1.42, 1.0, 1.84, .9, .77, .12], [0, 1.0, 1.88, .905, .78, .12], [-2.2, 1.0, 1.87, .905, .78, .12], [-2.41, 1.0, 1.8, .86, .75, .08]], q, GLASS),
    loft([[1.5, 1.79, 1.85, .7, .66, .03], [1.2, 1.78, 1.94, .8, .66, .07], [0, 1.78, 1.98, .815, .67, .08], [-2.1, 1.78, 1.97, .815, .66, .08], [-2.42, 1.76, 1.88, .77, .64, .05]], q, P), ...axles([1.52, -1.4], .965, .33, q, { spokes: 6 })];
  if (!q) { G.push(box(.03, .13, 1.5, 2.36, .8, 0, LENS), box(.03, .3, 1.7, -2.44, .95, 0, RED), box(.1, .86, 1.8, -.5, 1.4, 0, P)); return G; }
  G.push(...both(s => [tube([[2.12, 1.05, s * .85, .035], [1.8, 1.48, s * .82, .035], [1.44, 1.82, s * .775, .04]], 6, P), ...[1.02, -.18, -1.32].map(x => tube([[x, 1.06, s * .915, .05, .015], [x, 1.84, s * .79, .05, .015]], 5, P)), tube([[-2.3, 1.05, s * .9, .1, .02], [-2.28, 1.84, s * .775, .1, .02]], 6, P), tube([[1.3, .66, s * .963, .03, .012], [-2.2, .66, s * .963, .03, .012]], 5, TRIM), ball(2.24, .86, s * .68, .13, .1, .15, q > 1 ? 12 : 7, LENS), ball(-2.42, .98, s * .82, .04, .2, .06, 8, RED)]));
  G.push(...[1.02, -.18, -1.32].map(x => box(.01, .74, 1.925, x, .68, 0, { c: '#101113' })), ...[.86, -.02].map(x => box(.16, .03, 1.95, x, .92, 0, TRIM)), ...mirrors(1.78, 1.18, .9, q), box(.05, .15, 1.1, 2.37, .76, 0, DARK), box(.03, .014, 1.12, 2.4, .79, 0, CHROME), box(.08, .16, 1.62, 2.34, .42, 0, TRIM), box(.08, .15, 1.68, -2.42, .42, 0, TRIM), plate(2.41, .5), plate(-2.47, .62), box(.02, .08, 1.45, -2.445, 1.06, 0, P));
  if (q > 1) G.push(...both(s => tube([[2.15, 1.07, s * .3 + .2, .009], [1.92, 1.33, s * .3 - .15, .008]], 4, DARK)), box(.02, .7, .012, -2.43, 1.4, 0, DARK)); return G;
}
// someone sitting inside, seen through a window
const sitter = (x, y, z, i) => [ball(x, y + .22, z, .13, .26, .19, 6, { c: ['#8a8f96', '#7b3b36', '#3d5670', '#c9c4b6', '#5b6b4a', '#b98a45'][i % 6] }), ball(x, y + .6, z, .09, .12, .085, 6, { c: '#a9795a' }), ball(x - .01, y + .66, z, .1, .09, .092, 6, { c: '#17110e' })];
// jeepney: chrome nose, long hood, open sides with benches, a painted roof with a rack, and a step at the back
function jeepney(q) {
  const G = [loft([[1.66, .5, 1.12, .88, .86, .06], [0, .48, 1.14, .97, .95, .06], [-3.12, .48, 1.14, .97, .95, .06], [-3.2, .52, 1.12, .95, .93, .05]], q, P), loft([[3.1, .62, 1.13, .6, .52, .08], [2.95, .58, 1.2, .65, .58, .1], [1.62, .56, 1.3, .8, .76, .1]], q, P),
    loft([[1.98, 1.93, 2.0, .86, .82, .03], [1.7, 1.93, 2.14, .97, .88, .08], [0, 1.94, 2.2, .985, .88, .09], [-3.1, 1.94, 2.17, .985, .88, .08], [-3.28, 1.94, 2.08, .95, .86, .05]], q, P), box(4.9, .04, 1.8, -.75, .72, 0, DARK)];
  G.push(...axles([2.3, -2.02], .97, .39, q, { rim: '#c3c7c9', spokes: 8, arch: 0 }), box(5.6, .16, .7, .3, .46, 0, DARK));
  // painted bands along the side, front guards
  G.push(box(4.74, .13, 1.955, -.78, .98, 0, S1), box(4.74, .08, 1.955, -.78, .79, 0, S2), box(4.7, .07, 1.985, -.75, 2.03, 0, S1), ...both(s => [tube([[2.95, .62, s * .8, .03, .17], [2.72, .84, s * .82, .03, .17], [2.3, .92, s * .82, .03, .17], [1.88, .82, s * .82, .03, .17], [1.62, .55, s * .82, .03, .17]], q ? 8 : 4, P)]));
  G.push(tube([[1.74, 1.34, 0, .02, .82], [1.62, 1.94, 0, .02, .8]], 4, GLASS)); if (!q) { G.push(box(4.6, .8, 1.66, -.85, 1.54, 0, { c: '#1d2022' }), box(.05, .5, .95, 3.12, .9, 0, CHROME)); return G; }
  // windscreen frame, side posts, rails and passengers on two long benches
  G.push(...both(s => [tube([[1.76, 1.3, s * .84, .04], [1.63, 1.95, s * .82, .04]], 6, CHROME), ...[1.05, .2, -.65, -1.5, -2.35, -3.1].map(x => tube([[x, 1.12, s * .92, .03, .02], [x, 1.96, s * .93, .03, .02]], 5, P)), tube([[1.6, 1.36, s * .935, .014], [-3.08, 1.36, s * .935, .014]], 4, CHROME), box(4.3, .1, .4, -.95, 1.0, s * .68, { c: '#5a2f2a' }), box(4.3, .34, .07, -.95, 1.2, s * .88, { c: '#5a2f2a' })]), tube([[1.76, 1.32, 0, .025], [1.63, 1.95, 0, .025]], 5, CHROME), ...sitter(.95, 1.0, -.42, 3));
  for (let i = 0; i < 5; i++) G.push(...sitter(.1 - i * .72, 1.0, .6, i), ...(i % 2 ? [] : sitter(-.2 - i * .7, 1.0, -.6, i + 2)));
  // nose: grille, round lamps, bumper, bonnet ornament
  G.push(box(.05, .46, .9, 3.11, .9, 0, CHROME), ...Array.from({ length: q > 1 ? 7 : 3 }, (_, i) => box(.02, .4, .035, 3.14, .9, (i - (q > 1 ? 3 : 1)) * (q > 1 ? .115 : .25), DARK)), box(.14, .15, 1.86, 3.3, .56, 0, CHROME), box(.3, .08, .1, 3.18, .54, .45, DARK), box(.3, .08, .1, 3.18, .54, -.45, DARK), ...both(s => [ball(3.08, .99, s * .66, .12, .13, .13, 10, CHROME), ball(3.17, .99, s * .66, .05, .1, .1, 10, LENS), ball(3.12, .78, s * .72, .05, .05, .05, 6, { c: '#d98a1f' }), ball(-3.22, 1.02, s * .82, .03, .07, .09, 7, RED)]), plate(3.38, .56), plate(-3.215, .85), ...mirrors(1.72, 1.55, .9, q));
  // sign above the windscreen, roof rack, back step
  G.push(box(.07, .2, 1.3, 1.95, 2.2, 0, { c: '#f1e9cf' }), box(.02, .1, 1.0, 1.99, 2.2, 0, S1), box(.4, .05, .8, -3.3, .44, 0, CHROME), ...both(s => [tube([[1.2, 2.3, s * .72, .017], [-2.9, 2.3, s * .72, .017]], 4, CHROME), ...(q > 1 ? [1.2, .2, -.8, -1.8, -2.9].map(x => tube([[x, 2.12, s * .72, .014], [x, 2.3, s * .72, .014]], 4, CHROME)) : []), tube([[-3.2, .6, s * .5, .018], [-3.27, 1.94, s * .5, .018]], 5, CHROME)]), tube([[-2.9, 2.3, -.72, .017], [-2.9, 2.3, .72, .017]], 4, CHROME), tube([[1.2, 2.3, -.72, .017], [1.2, 2.3, .72, .017]], 4, CHROME));
  if (q > 1) G.push(tube([[2.95, 1.2, 0, .02], [2.9, 1.32, 0, .03, .02], [3.02, 1.4, 0, .02], [3.1, 1.38, 0, .012]], 7, CHROME), ...both(s => [tube([[2.75, 1.21, s * .4, .012], [2.75, 1.36, s * .4, .02]], 6, CHROME), ...[-.2, -1.6].map(x => ball(x, .885, s * .975, .16, .06, .012, 8, { c: '#f3efe2' })), tube([[1.5, .5, s * .9, .05], [.2, .5, s * .93, .05]], 6, CHROME)]));
  return G;
}
// city bus, 11.5 m, with the door on the kerb side
function bus(q) {
  const G = [loft([[5.66, .42, 1.3, 1.1, 1.08, .16], [5.55, .34, 1.32, 1.2, 1.18, .16], [5.2, .3, 1.33, 1.24, 1.225, .1], [-5.5, .3, 1.33, 1.24, 1.225, .1], [-5.68, .38, 1.33, 1.17, 1.16, .12]], q, P), loft([[5.65, 1.2, 1.34, 1.08, 1.07, .06], [5.6, 1.2, 2.5, 1.14, 1.08, .16], [5.2, 1.2, 2.62, 1.215, 1.17, .12], [-5.5, 1.2, 2.62, 1.215, 1.17, .12], [-5.66, 1.2, 2.55, 1.15, 1.1, .12]], q, GLASS),
    loft([[5.6, 2.46, 2.72, 1.05, .98, .1], [5.35, 2.46, 2.98, 1.18, 1.05, .16], [4.8, 2.46, 3.05, 1.225, 1.09, .18], [-5.3, 2.46, 3.05, 1.225, 1.09, .18], [-5.66, 2.44, 2.92, 1.14, 1.0, .14]], q, P), ...axles([3.55, -2.75], 1.255, .48, q, { wide: .28, spokes: 8 }), box(10.4, .22, 2.492, -.1, .98, 0, S1), box(10.4, .07, 2.494, -.1, .78, 0, S2)];
  G.push(...[-4.6, -3.2, -1.8, -.4, 1, 2.4, 3.8].map(x => box(.1, 1.3, 2.455, x, 1.92, 0, q ? DARK : P))); if (!q) { G.push(box(.04, .16, 2, 5.66, .75, 0, LENS), box(.04, .2, 2, -5.68, 1.1, 0, RED), box(2.4, .2, 1.6, -1, 3.12, 0, { c: '#c9ccce' })); return G; }
  // door, mirrors, lamps, route sign, air conditioner
  G.push(box(.95, 2.05, .02, 4.6, 1.42, 1.243, GLASS), box(.03, 2.05, .03, 4.6, 1.42, 1.245, CHROME), ...[4.12, 5.08].map(x => box(.04, 2.05, .03, x, 1.42, 1.243, TRIM)), ...both(s => [tube([[5.5, 2.55, s * 1.1, .03], [5.85, 2.6, s * 1.22, .03], [5.88, 2.35, s * 1.26, .03]], 6, DARK), ball(5.88, 2.12, s * 1.26, .07, .24, .11, 8, DARK), ball(5.6, .82, s * .86, .1, .1, .19, q > 1 ? 12 : 7, LENS), ball(5.61, .62, s * .9, .07, .05, .1, 7, { c: '#d98a1f' }), ball(-5.65, 1.05, s * .98, .05, .2, .08, 8, RED)]),
    box(.05, .24, 1.7, 5.5, 2.66, 0, DARK), box(.06, .13, 1.45, 5.51, 2.66, 0, { c: '#e09a2a' }), box(.05, .2, 2.1, 5.64, .48, 0, TRIM), box(.05, .2, 2.1, -5.66, .48, 0, TRIM), box(.03, .4, 1.5, -5.69, .82, 0, DARK), plate(5.7, .5), plate(-5.72, 1.2), loft([[.4, 3, 3.2, .75, .68, .07], [-2.6, 3, 3.2, .75, .68, .07]], q, { c: '#d3d6d8' }), loft([[-3.6, 3, 3.14, .6, .55, .05], [-4.6, 3, 3.14, .6, .55, .05]], q, { c: '#d3d6d8' }));
  G.push(box(.02, .012, 2.1, 5.67, 1.27, 0, CHROME), ...[-.35, .35].map(z => tube([[5.68, 1.33, z, .013], [5.66, 2.0, z + .3, .012]], 4, DARK))); if (q > 1) { G.push(box(10.2, .018, 2.49, -.1, .62, 0, TRIM), ...[-4.4, -1.1, .4, 1.9].map(x => box(.012, .3, 2.492, x, .48, 0, TRIM))); } return G;
}
export const CARS = Object.fromEntries(Object.entries({ sedan: q => car(q, false), suv: q => car(q, true), van, jeepney, bus }).map(([k, f]) => [k, [2, 1, 0].map(q => mergeGeometries(f(q).flat(9)))]));
export const ROLL = { sedan: .315, suv: .345, van: .33, jeepney: .39, bus: .48 };
// where the lamps are: front and back x, height, distance from the middle
export const LAMP = { sedan: [2.17, .66, .63, -2.17, .79], suv: [2.17, .82, .63, -2.17, .95], van: [2.37, .86, .68, -2.46, .98], jeepney: [3.21, .99, .66, -3.24, 1.02], bus: [5.69, .82, .86, -5.7, 1.05] };
export const tris = () => Object.fromEntries(Object.entries(CARS).map(([k, L]) => [k, L.map(g => g.index.count / 3)]));
