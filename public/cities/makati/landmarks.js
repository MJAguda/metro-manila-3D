// Makati's landmarks. Only this city uses this file: edit it, then reload the page. The parts are explained in src/map/landmarks.js.
export default ({ landmark }) => {
  // PBCom Tower: 259 metres, blue-green glass with pale ribs, stepped top and mast; it rises from the mapped podium
  landmark({ name: 'PBCom Tower', at: [-2223.7, -1270.2], turn: 56, glow: .05 }, k => {
    const W = '#d5d8d6'; const part = (l, w, y, h) => { k.box(l, h, w, 0, y, 0, '#27424b', 1); for (let i = 1; i < h / 4.4; i++) k.box(l + .25, .7, w + .25, 0, y + i * 4.4, 0, W); for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(4, h, 4, a * (l / 2 - 1.6), y, b * (w / 2 - 1.6), W); };
    k.box(48, 36, 46, 0, 0, 0, '#cfd2cf').windows({ l: 48, w: 46, y: 2, h: 33, rows: 8, step: 4, ww: 3 }); part(38, 36, 36, 150); part(32, 30, 186, 34); part(23, 22, 220, 13); k.cyl(12.5, 12.5, 4.4, 0, 186, 0, W, 28).box(14, 5, 14, 0, 233, 0, W).rod([0, 238, 0], [0, 259, 0], .7, '#e6e6e4', 8, .15); for (const s of [-1, 1]) k.box(39.4, 150, 5, 0, 36, s * 6, '#dfe2e0').box(5, 150, 37.4, s * 6, 36, 0, '#dfe2e0');
  });
};
