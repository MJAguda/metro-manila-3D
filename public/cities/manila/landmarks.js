// Manila's landmarks. Only this city uses this file: edit it, then reload the page. The parts are explained in src/map/landmarks.js.
const STONE = '#cfc4ad', PALE = '#ddd3bd', TRIM = '#efe8d8', DARK = '#8f8674', BRONZE = '#5d4f3a', SLATE = '#5f6e6c';
export default ({ landmark }) => {
  // Manila Cathedral: Romanesque front, green-grey dome over the crossing, square bell tower on its own beside the front
  landmark({ name: 'Manila Cathedral', at: [-7155.6, 2384.2], turn: 134 }, k => {
    k.box(80, .8, 48, 0, 0, 0, DARK).box(74, 17, 17, 0, .8, 0, STONE).box(66, 10, 36, -4, .8, 0, STONE).box(18, 17, 50, -16, .8, 0, STONE);
    k.gable(74, 5, 17, 0, 17.8, 0, SLATE).move(-16, 0, 0, 90, () => k.gable(50, 5, 18, 0, 17.8, 0, SLATE)); k.box(66, .5, 36.6, -4, 10.8, 0, TRIM);
    k.front([[-9.5, .8], [9.5, .8], [9.5, 18], [0, 25], [-9.5, 18]], 1.6, 37, PALE).front([[-18, .8], [18, .8], [18, 11.5], [9.5, 14], [-9.5, 14], [-18, 11.5]], 1.2, 36.4, PALE);
    k.cyl(3, 3, .4, 0, 0, 0, DARK, 8); k.move(37.9, 16.2, 0, 0, () => k.tilt(0, 0, 0, -90, () => k.cyl(3.1, 3.1, .3, 0, -.1, 0, TRIM, 28).cyl(2.5, 2.5, .4, 0, -.1, 0, k.GLASS, 28, 1)));
    k.windows({ l: 75.8, w: 26, y: 1, h: 8, cols: 3, ww: 3.4, wh: 7, arch: true, sides: 'f', c: '#3a2a1c', frame: TRIM }).windows({ l: 66, w: 36, x: -4, y: 3, h: 7, step: 6, ww: 1.8, wh: 4.6, arch: true, sides: 'lr', frame: TRIM }).windows({ l: 74, w: 17, y: 12, h: 5, step: 6, ww: 1.6, wh: 3.4, arch: true, sides: 'lr', frame: TRIM });
    k.cyl(8.6, 8.6, 9, -16, 19, 0, PALE, 24); for (let i = 0; i < 12; i++) k.move(-16, 0, 0, i * 30, () => k.box(.2, 5.5, 1.7, 8.6, 21, 0, k.GLASS, 1).box(.6, 8.4, .6, 8.5, 19.2, 2.2, TRIM));
    k.cyl(9.3, 9.3, .8, -16, 28, 0, TRIM, 24).dome(8.6, 10.5, -16, 28.8, 0, '#6f8f84').cyl(1.7, 1.5, 4, -16, 38.6, 0, TRIM, 12).dome(1.8, 2, -16, 42.6, 0, '#6f8f84', 12).cross(3.6, -16, 44.4, 0, '#c9b16a');
    k.move(30, 0, 22.5, 0, () => { k.box(10, 28, 10, 0, 0, 0, STONE); for (const y of [9, 18, 27.4]) k.box(10.8, .7, 10.8, 0, y, 0, TRIM); k.windows({ l: 10, w: 10, y: 19.5, h: 7, cols: 2, ww: 2, wh: 5.6, arch: true, frame: TRIM }).windows({ l: 10, w: 10, y: 10.5, h: 6, cols: 1, ww: 2, wh: 4.4, arch: true }); k.box(8, 8, 8, 0, 28, 0, STONE).windows({ l: 8, w: 8, y: 29, h: 6.4, cols: 1, ww: 3, wh: 5.4, arch: true, frame: TRIM }).box(8.8, .6, 8.8, 0, 36, 0, TRIM).cone(5, 7, 0, 36.6, 0, '#6f8f84', 4).cross(2.6, 0, 43.4, 0, '#c9b16a'); });
  });
  // Quiapo Church: cream front with twin bell towers and a dome
  landmark({ name: 'Quiapo Church', at: [-6057, 3190], turn: 256, clear: 12 }, k => {
    const C = '#e5d8ae', W = '#f4efdf';
    k.box(74, 15, 31, -1, 0, 0, C).box(74.6, .7, 31.8, -1, 14.8, 0, W).gable(66, 4, 30, -5, 15.5, 0, '#8d4a3b').windows({ l: 74, w: 31, x: -1, y: 3, h: 10, step: 6.4, ww: 1.9, wh: 6, arch: true, sides: 'lr', frame: W });
    k.front([[-15.5, 0], [15.5, 0], [15.5, 16], [8, 16], [6, 20], [0, 23.5], [-6, 20], [-8, 16], [-15.5, 16]], 1.4, 36.6, C).box(1.8, .8, 32, 36.8, 9.4, 0, W).box(1.8, .8, 32, 36.8, 15.6, 0, W);
    k.columns(6, 17, .55, 9.2, 38, .2, W).columns(6, 17, .45, 5.6, 37.9, 10.2, W).windows({ l: 74.8, w: 13, y: .2, h: 8, x: 0, cols: 3, ww: 2.7, wh: 6.6, arch: true, sides: 'f', c: '#3b2a1b' }).windows({ l: 74.8, w: 13, y: 10.2, h: 5, cols: 3, ww: 1.7, wh: 3.8, arch: true, sides: 'f' });
    k.move(37.5, 19, 0, 0, () => k.tilt(0, 0, 0, -90, () => k.cyl(1.5, 1.5, .4, 0, 0, 0, k.GLASS, 20, 1)));
    for (const s of [-1, 1]) k.move(33.5, 0, s * 12.2, 0, () => { k.box(7, 24, 7, 0, 0, 0, C).box(7.8, .7, 7.8, 0, 16, 0, W).box(7.8, .7, 7.8, 0, 24, 0, W).windows({ l: 7, w: 7, y: 17.2, h: 6, cols: 1, ww: 2.2, wh: 5, arch: true, frame: W }).cyl(3.1, 3.1, 4.5, 0, 24.7, 0, C, 8); for (let i = 0; i < 8; i++) k.move(0, 0, 0, i * 45, () => k.box(.2, 3.2, 1.1, 2.92, 25.2, 0, k.GLASS, 1)); k.dome(3.3, 3.6, 0, 29.2, 0, '#a8514a', 16).cross(2.4, 0, 32.6, 0, '#d8c06a'); });
    k.cyl(6.4, 6.4, 6, -20, 17, 0, C, 16).cyl(6.9, 6.9, .6, -20, 23, 0, W, 16).dome(6.5, 7, -20, 23.6, 0, '#a8514a').cyl(1.2, 1, 2.6, -20, 30.2, 0, W, 10).cross(2.4, -20, 32.8, 0, '#d8c06a'); for (let i = 0; i < 8; i++) k.move(-20, 0, 0, i * 45, () => k.box(.2, 3.4, 1.4, 6.3, 18.4, 0, k.GLASS, 1));
  });
  // San Sebastian Church: all steel, neo-Gothic, two openwork spires, pale green
  landmark({ name: 'San Sebastian Church', at: [-5497, 3284.2], turn: 156 }, k => {
    const C = '#b9c7b6', W = '#d3dccd', R = '#7f8f86';
    k.box(60, 11, 21, -1, 0, 0, C).box(60, 19, 10, -1, 0, 0, C).gable(60, 5, 10, -1, 19, 0, R).box(60, .5, 21.6, -1, 11, 0, W); for (const s of [-1, 1]) k.front([[s * 5, 11.2], [s * 10.8, 11.2], [s * 5, 14]], 60, -1, R);
    k.windows({ l: 60, w: 21, x: -1, y: 2, h: 8, step: 5, ww: 1.7, wh: 6, arch: true, sides: 'lr', frame: W }).windows({ l: 60, w: 10, x: -1, y: 13.6, h: 5, step: 5, ww: 1.4, wh: 3.6, arch: true, sides: 'lr', frame: W }); for (let i = 0; i < 12; i++) for (const s of [-1, 1]) k.box(.7, 12.6, .9, -28.5 + i * 5, 0, s * 10.8, W).cone(.5, 2.2, -28.5 + i * 5, 12.6, s * 10.8, W, 4);
    k.front([[-5, 0], [5, 0], [5, 19], [0, 25.5], [-5, 19]], 1.2, 29.6, C).windows({ l: 61, w: 10, y: 0, h: 8, cols: 1, ww: 4, wh: 7.4, arch: true, sides: 'f', c: '#33261a', frame: W }).move(30.3, 13.4, 0, 0, () => k.tilt(0, 0, 0, -90, () => k.cyl(2.6, 2.6, .2, 0, 0, 0, W, 24).cyl(2.1, 2.1, .35, 0, 0, 0, k.GLASS, 24, 1)));
    for (const s of [-1, 1]) k.move(28, 0, s * 7.7, 0, () => { k.box(5.8, 24, 5.8, 0, 0, 0, C); for (const y of [8.6, 16.4, 24]) k.box(6.3, .5, 6.3, 0, y, 0, W); k.windows({ l: 5.8, w: 5.8, y: 17, h: 6.6, cols: 2, ww: 1.2, wh: 5.8, arch: true, frame: W }).windows({ l: 5.8, w: 5.8, y: 9.4, h: 6, cols: 2, ww: 1.1, wh: 4.6, arch: true, frame: W }); for (const a of [-1, 1]) for (const b of [-1, 1]) k.cone(.7, 5, a * 2.6, 24.4, b * 2.6, W, 4); k.cone(3, 16, 0, 24.4, 0, C, 8); for (let i = 1; i < 6; i++) k.cyl(3.1 * (1 - i / 6.4), 3.1 * (1 - i / 6.4) - .1, .3, 0, 24.4 + i * 2.5, 0, W, 8); k.cross(1.8, 0, 40.2, 0, W, .12); });
    k.cyl(4, 4, 4, -16, 20.5, 0, C, 8).cone(4.2, 6, -16, 24.5, 0, R, 8);
  });
  // Manila Central Post Office: a long neoclassical block with a row of Ionic columns and round ends
  landmark({ name: 'Manila Central Post Office', at: [-6563.1, 2822.8], turn: -73 }, k => {
    const C = '#cdbfa4', W = '#ddd1b9';
    k.box(38, 21, 92, 0, 0, 0, C).box(39, 1.2, 93, 0, 17.4, 0, W).box(30, 5, 66, -2, 21, 0, C).box(30.8, .7, 66.8, -2, 26, 0, W); for (const s of [-1, 1]) k.cyl(17.5, 17.5, 18, 0, 0, s * 44, C, 32).cyl(18.2, 18.2, 1.2, 0, 17.4, s * 44, W, 32).cyl(14, 14, 3.5, 0, 18.6, s * 44, C, 32);
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) k.move(0, 0, s * 44, (i - 4) * 20 - s * 90 + (s > 0 ? 0 : 0), () => k.box(.25, 3.6, 1.7, 17.5, 9.6, 0, k.GLASS, 1).box(.25, 3, 1.7, 17.5, 3.6, 0, k.GLASS, 1));
    k.box(9, 1.6, 66, 22, 0, 0, W); for (let i = 0; i < 5; i++) k.box(1.2, 1.6 - i * .32, 60, 27 + i * 1.2, 0, 0, W); k.columns(14, 58, 1.02, 13, 24, 1.6, '#e2d8c4').box(7, 2.4, 64, 22.6, 14.6, 0, W).box(8, .8, 65, 22.8, 17, 0, W).box(6, 3.2, 62, 22, 17.8, 0, C);
    k.windows({ l: 38, w: 60, y: 2, h: 15, rows: 3, cols: 13, ww: 2, sides: 'f' }).windows({ l: 38, w: 88, y: 2, h: 15, rows: 3, cols: 20, ww: 2, sides: 'b' }).windows({ l: 30, w: 66, x: -2, y: 21.8, h: 4, cols: 17, ww: 1.7, wh: 2.4, sides: 'fb' });
  });
  // Manila City Hall clock tower, on the north end of the hall
  landmark({ name: 'Manila City Hall Clock Tower', at: [-6297.7, 2197.6], turn: 98, lift: 9 }, k => {
    const C = '#b9ab93', W = '#d8ccb6'; k.cyl(7.4, 7.4, 9, 0, -9, 0, C, 6).cyl(7.4, 7.2, 21, 0, 0, 0, C, 6).cyl(7.8, 7.8, .7, 0, 20.6, 0, W, 6).cyl(6, 5.9, 9, 0, 21.3, 0, C, 6).cyl(6.7, 6.7, .6, 0, 30.3, 0, W, 6).cyl(4.9, 4.7, 4.4, 0, 30.9, 0, C, 6).cyl(5.3, 5.3, .5, 0, 35.3, 0, W, 6).dome(4.4, 3.6, 0, 35.8, 0, '#8c4b3a', 12).rod([0, 39.2, 0], [0, 44, 0], .12, '#dddddd');
    for (let i = 0; i < 6; i++) k.move(0, 0, 0, i * 60, () => { k.box(.3, 14, 1.1, 6.35, 3, -1.6, k.GLASS, 1).box(.3, 14, 1.1, 6.35, 3, 1.6, k.GLASS, 1); k.tilt(5.25, 26, 0, -90, () => k.cyl(2.35, 2.35, .3, 0, 0, 0, W, 28).cyl(2.05, 2.05, .42, 0, 0, 0, '#f3efe2', 28)); k.box(.1, 1.7, .16, 5.72, 26, 0, '#201c18').move(0, 0, 0, 0, () => k.rod([5.72, 26, 0], [5.72, 26.5, 1.1], .09, '#201c18')); k.box(.25, 2.8, 1.3, 4.2, 31.6, 0, k.GLASS, 1); });
  });
  // Rizal Monument: bronze figures in front of a granite obelisk, guarded plaza; the flagpole stands before it
  landmark({ name: 'Rizal Monument', at: [-6810.2, 1291.4], turn: 210 }, k => {
    const S = '#b7b2a8'; k.box(26, .3, 26, 0, 0, 0, '#c9c2b2').steps(9, 9, 5, .32, .3, S, .45).box(5.4, 1.5, 5.4, 0, 1.9, 0, S).box(4.4, .4, 4.4, 0, 3.4, 0, S).cyl(1.55, .85, 8.3, 0, 3.8, 0, '#c4beb2', 4).cone(.86, .8, 0, 12.1, 0, '#c4beb2', 4);
    k.figure(3, 1.55, 3.7, 0, BRONZE, { robe: false }).figure(2, -1.7, 3.6, 0, BRONZE).figure(1.9, .2, 3.6, 1.9, BRONZE, { robe: false }).figure(1.9, .2, 3.6, -1.9, BRONZE); for (const y of [10.2, 10.9, 11.5]) k.move(1.02 - (y - 10) * .06, y, 0, 0, () => k.box(.1, .28, .3, 0, 0, 0, '#d9b64c'));
    for (let i = 0; i < 16; i++) { const a = i * 22.5; k.move(0, 0, 0, a, () => k.cyl(.12, .12, 1.1, 11, .3, 0, '#8b8578', 6).ball(.17, 11, 1.45, 0, '#8b8578', 6)); }
  });
  landmark({ name: 'Rizal Park flagpole', at: [-6832.7, 1278.4], turn: 210 }, k => { k.cyl(6.2, 6.2, .5, 0, 0, 0, '#cfc8b8', 32).cyl(3.4, 3.4, .5, 0, .5, 0, '#dcd6c8', 28).cyl(.42, .16, 44.6, 0, 1, 0, '#e8e8e6', 12).ball(.3, 0, 45.7, 0, '#d9b64c', 10); k.box(.04, 2.6, 10, 0, 42.6, 5.2, '#2047a0').box(.05, 2.6, 10, 0, 40, 5.2, '#bf2030').move(0, 0, 0, 0, () => k.front([[.2, 40], [.2, 45.2], [4.6, 42.6]], .08, 0, '#f4f4f0')).ball(.55, 0, 42.6, 1.7, '#f0c23a', 10, 1, .12); });
};
