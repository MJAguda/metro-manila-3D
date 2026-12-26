// Pasay's landmarks. Only this city uses this file: edit it, then reload the page. The parts are explained in src/map/landmarks.js.
export default ({ landmark }) => {
  // the globe in front of SM Mall of Asia: steel lattice with blue screens and the land masses
  landmark({ name: 'Mall of Asia Globe', at: [-6002.8, -3847], turn: 0, glow: .5, clear: 8 }, k => {
    const R = 6, y0 = 9.6; k.cyl(11, 11, .5, 0, 0, 0, '#b9b4a8', 40).cyl(8, 7.6, .8, 0, .5, 0, '#8fa3ad', 36).cyl(2.6, 1.6, 2.6, 0, 1.3, 0, '#d7dadc', 20); k.ball(R, 0, y0, 0, '#1c5fa8', 48);
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 12; for (let j = 0; j < 24; j++) { const p = t => { const u = t * Math.PI / 12; return [Math.cos(u) * Math.cos(a) * (R + .06), y0 + Math.sin(u) * (R + .06), Math.cos(u) * Math.sin(a) * (R + .06)]; }; k.rod(p(j), p(j + 1), .06, '#dfe6ea', 4); } }
    for (const l of [-60, -30, 0, 30, 60]) { const u = l * Math.PI / 180, r = Math.cos(u) * (R + .06), y = y0 + Math.sin(u) * (R + .06); for (let j = 0; j < 36; j++) { const p = t => [Math.cos(t * Math.PI / 18) * r, y, Math.sin(t * Math.PI / 18) * r]; k.rod(p(j), p(j + 1), .05, '#dfe6ea', 4); } }
    for (const [lo, la, w, h] of [[120, 14, 7, 9], [103, 30, 26, 16], [80, 22, 12, 12], [60, 55, 42, 13], [134, -25, 19, 11], [20, 5, 18, 26], [10, 50, 16, 8], [-100, 45, 26, 16], [-60, -15, 16, 24], [-40, 72, 12, 7], [110, 0, 13, 5]]) { const a = lo * Math.PI / 180, b = la * Math.PI / 180, s = [w * R * Math.PI / 180, h * R * Math.PI / 180]; k.move(0, y0, 0, -lo, () => k.tilt(0, 0, 0, la, () => k.ball(1, R - .28, 0, 0, '#4f9a58', 14, s[1], .5, s[0]))); }
  });
  // Mall of Asia Arena: an oval bowl whose glass front leans out, like an eye
  landmark({ name: 'Mall of Asia Arena', at: [-6058.2, -4176.4], turn: 92 }, k => {
    const oval = (a, b, n = 72) => Array.from({ length: n }, (_, i) => [Math.cos(i / n * 2 * Math.PI) * a, Math.sin(i / n * 2 * Math.PI) * b]);
    k.slab(oval(74, 47), 1, 0, '#a9aaa8').slab(oval(66, 42), 11, 1, k.GLASS, 1); for (let i = 0; i < 9; i++) { const t = i / 8, s = Math.sin(t * Math.PI * .62 + .5); k.slab(oval(68 + s * 6.5, 43.5 + s * 4.5), 2.35, 11.5 + i * 2.4, i % 3 === 2 ? '#9fb0bb' : '#dfe3e5'); }
    for (let i = 0; i < 7; i++) k.slab(oval(70 * Math.cos(i / 7 * 1.35), 44 * Math.cos(i / 7 * 1.35)), 1.1, 33.1 + i * .95, i % 2 ? '#c8ced2' : '#d6dbde');
    for (let i = 0; i < 40; i++) { const a = i / 40 * 2 * Math.PI; k.rod([Math.cos(a) * 66.5, 1, Math.sin(a) * 42.5], [Math.cos(a) * 71, 12.5, Math.sin(a) * 45.5], .35, '#eef0f1'); } k.box(1.6, 4, 15, 74, 20.5, 0, '#1f3f7a').steps(1, 1, 1, .1, 0, '#a9aaa8');
  });
};
