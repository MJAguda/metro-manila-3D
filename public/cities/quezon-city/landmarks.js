// Quezon City's landmarks. Only this city uses this file: edit it, then reload the page. The parts are explained in src/map/landmarks.js.
export default ({ landmark }) => {
  // Quezon Memorial Shrine: three pylons, 66 metres, each with an angel at the top, over a round mausoleum
  landmark({ name: 'Quezon Memorial Shrine', at: [883.8, 8932.1], turn: 55 }, k => {
    const S = '#d9d2c1', W = '#ece7da'; k.cyl(24, 23, 1, 0, 0, 0, '#bdb5a3', 48).cyl(20, 19.6, .8, 0, 1, 0, S, 48).cyl(13.5, 13.5, 6.4, 0, 1.8, 0, S, 36).cyl(14.6, 14.6, .9, 0, 8.2, 0, W, 36).cyl(4.6, 4.6, .6, 0, 9.1, 0, '#8f8877', 30);
    for (let i = 0; i < 18; i++) k.move(0, 0, 0, i * 20 + 10, () => k.box(.3, 4.2, 1.6, 13.4, 2.6, 0, i % 6 === 0 ? '#33291f' : k.GLASS, 1));
    for (let i = 0; i < 3; i++) k.move(0, 0, 0, i * 120, () => { k.box(3.4, 57, 7.4, 8.4, 1.8, 0, W).box(2.6, 57, 1.1, 10.4, 1.8, -2.4, S).box(2.6, 57, 1.1, 10.4, 1.8, 2.4, S).box(4.4, .8, 8.4, 8.4, 58.8, 0, S); k.figure(6, 8.6, 59.6, 0, '#cfc6b2'); for (const s of [-1, 1]) { k.rod([8, 63.6, s * .7], [7.2, 66, s * 2.6], .5, '#cfc6b2', 6, .2); k.rod([8, 63, s * .7], [7.4, 61.4, s * 2.9], .5, '#cfc6b2', 6, .15); } k.ball(.9, 10, 61.8, 0, '#b9ac90', 10, .3, 1, 1); });
    k.cyl(10, 10, .7, 0, 54, 0, W, 6).cyl(8.6, 8.6, .7, 0, 55, 0, S, 6);
  });
  // Smart Araneta Coliseum: the great round dome, 108 metres across
  landmark({ name: 'Smart Araneta Coliseum', at: [1439.2, 5610.2], turn: 0 }, k => {
    k.cyl(53, 53, 13.5, 0, 0, 0, '#d9d4c8', 72).cyl(54.4, 54.4, 1.2, 0, 5.4, 0, '#c13a30', 72).cyl(54.8, 54.8, 1.8, 0, 13.5, 0, '#ece9e0', 72); for (let i = 0; i < 48; i++) k.move(0, 0, 0, i * 7.5, () => k.box(.3, 4.2, 4.6, 53, .6, 0, k.GLASS, 1).box(.3, 4.2, 4.6, 53, 8, 0, k.GLASS, 1).box(1.6, 15.2, .8, 53.6, 0, 3.4, '#ece9e0'));
    const P = []; for (let i = 0; i <= 14; i++) { const a = i / 14 * Math.PI / 2; P.push([53.6 * Math.cos(a), 21.6 * Math.sin(a)]); } k.lathe(P, 0, 15.3, 0, '#c9cdd0', 72); for (let i = 0; i < 36; i++) k.move(0, 15.3, 0, i * 10, () => { for (let j = 0; j < 9; j++) { const q = t => { const a = t / 9 * Math.PI / 2; return [53.7 * Math.cos(a), 21.8 * Math.sin(a), 0]; }; k.rod(q(j), q(j + 1), .14, '#aab0b4', 4); } }); k.cyl(4.6, 4.2, 1.8, 0, 36.4, 0, '#e4e6e7', 24);
  });
  // Iglesia ni Cristo Central Temple: pale walls with rows of slim pointed spires
  landmark({ name: 'Iglesia ni Cristo Central Temple', at: [2727.9, 10336.7], turn: 157, glow: .3 }, k => {
    const W = '#eceae4', C = '#dcd9d0', R = '#bcc6c4'; const spire = (x, z, y, r, h) => k.box(r * 2, h * .34, r * 2, x, y, z, W).box(r * 2.4, .4, r * 2.4, x, y + h * .34, z, C).cyl(r * 1.05, r * .8, h * .16, x, y + h * .34 + .4, z, W, 8).cone(r * .95, h * .5, x, y + h * .5 + .4, z, R, 8);
    k.steps(70, 50, 4, .3, 0, '#c9c5ba').box(66, 17, 34, -2, 1.2, 0, W).box(40, 13, 62, -6, 1.2, 0, W).box(66, 6, 18, -2, 18.2, 0, W).gable(66, 5, 18, -2, 24.2, 0, R).box(66.8, .6, 34.8, -2, 18, 0, C);
    k.windows({ l: 66, w: 34, x: -2, y: 3, h: 14, step: 3.4, ww: 1.3, wh: 11.6, arch: true, frame: C }).windows({ l: 40, w: 62, x: -6, y: 3, h: 10, step: 3.4, ww: 1.3, wh: 8, arch: true, frame: C }); k.front([[-9, 1.2], [9, 1.2], [9, 25], [0, 34], [-9, 25]], 1.6, 32, W).windows({ l: 67.7, w: 14, y: 2, h: 21, cols: 3, ww: 2.6, wh: 19, arch: true, sides: 'f', x: 0, frame: C });
    for (const s of [-1, 1]) { spire(31, s * 10.8, 1.2, 2, 48); spire(31, s * 16.4, 1.2, 1.4, 34); for (let i = 0; i < 5; i++) spire(22 - i * 12, s * 17.4, 1.2, 1, 28); for (const x of [13, -25]) spire(x, s * 31, 1.2, 1.2, 26); } k.box(9, 8, 9, -6, 24, 0, W); spire(-6, 0, 30, 2.6, 34);
  });
  // EDSA Shrine: a low fan-shaped church with Our Lady of EDSA on its roof
  landmark({ name: 'EDSA Shrine', at: [2019, 2485.5], turn: 225, glow: .3 }, k => {
    const S = '#cdbfa6', fan = r => [[-r * .5, -r], [r * .35, -r * .95], [r * .85, -r * .5], [r, 0], [r * .85, r * .5], [r * .35, r * .95], [-r * .5, r]]; k.slab(fan(21), .8, 0, '#a89d88').slab(fan(18), 5.4, .8, S).slab(fan(20), 1.1, 6.2, '#e3d9c5').slab(fan(12), 1.6, 7.3, S).cyl(4.6, 3.4, 4.2, 0, 8.9, 0, '#ddd2bd', 16);
    k.figure(10.5, 0, 13.1, 0, '#a98a45', { arms: .02 }); k.lathe([[2.4, 0], [2.2, 3], [1.5, 7], [.9, 9], [0, 10]], -.35, 13.1, 0, '#9a7c3c', 14); for (let i = 0; i < 12; i++) k.move(-.1, 22.6, 0, 0, () => k.rod([0, 0, 0], [0, Math.cos(i * Math.PI / 6) * 1.5, Math.sin(i * Math.PI / 6) * 1.5], .06, '#dcb955', 4));
  });
};
