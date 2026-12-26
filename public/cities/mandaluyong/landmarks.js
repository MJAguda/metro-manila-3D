// Mandaluyong's landmarks. Only this city uses this file: edit it, then reload the page. The parts are explained in src/map/landmarks.js.
export default ({ landmark }) => {
  // One Shangri-La Place: twin towers, 227 metres, over the mall wing
  landmark({ name: 'One Shangri-La Place', at: [1693.5, 1294], turn: 135, glow: .06 }, k => {
    const W = '#dcd9d0', D = '#b9b5aa'; k.box(104, 26, 84, 0, 0, 0, '#d2cbbd').box(105, 1.2, 85, 0, 26, 0, W).windows({ l: 104, w: 84, y: 1, h: 24, rows: 5, step: 5, ww: 3.6 });
    for (const s of [-1, 1]) k.move(s * 27, 27, s * 8, 0, () => { k.box(30, 192, 32, 0, 0, 0, '#2c3a42', 1); for (let i = 0; i < 58; i++) k.box(31, .75, 33, 0, i * 3.3, 0, W); for (const z of [-11, 0, 11]) k.box(31.6, 194, 2.2, 0, 0, z, D); for (const x of [-9, 9]) k.box(2.2, 194, 33.6, x, 0, 0, D); k.box(24, 6, 26, 0, 192, 0, W).box(3, 200, 14, 14.6, 0, 0, W); });
  });
};
