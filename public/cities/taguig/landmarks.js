// Taguig's landmarks. Only this city uses this file: edit it, then reload the page. The parts are explained in src/map/landmarks.js.
export default ({ landmark }) => {
  // Metrobank Center (Grand Hyatt Manila): the country's tallest building, roof at 282 m and spire to 318 m
  landmark({ name: 'Grand Hyatt Manila', at: [1293.2, -1441], turn: 72, glow: .06 }, k => {
    const W = '#c9d2d6'; k.box(140, 34, 62, 0, 0, 0, '#c9c6bd').box(141, 1.4, 63, 0, 34, 0, '#e4e2da').windows({ l: 140, w: 62, y: 1.5, h: 31, rows: 6, step: 4.6, ww: 3.6 });
    const seg = (l, w, y, h) => { k.box(l, h, w, 0, y, 0, '#20384a', 1); for (let i = 1; i < h / 4.2; i++) k.box(l + .16, .35, w + .16, 0, y + i * 4.2, 0, '#6f8895'); for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(1.2, h + 1, 1.2, a * l / 2, y, b * w / 2, W); }; seg(48, 38, 35, 178); seg(40, 33, 213, 42); seg(31, 27, 255, 26.7); for (const a of [-1, 1]) k.box(3, 246, 8, a * 23.6, 35, 0, W);
    k.box(18, 7, 16, 0, 281.7, 0, W).rod([0, 288, 0], [0, 318, 0], 1.1, '#e9eef0', 8, .2);
  });
};
