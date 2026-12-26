// Caloocan's landmarks. Only this city uses this file: edit it, then reload the page. The parts are explained in src/map/landmarks.js.
export default ({ landmark }) => {
  // Bonifacio Monument (Monumento): a slim granite pylon with Winged Victory on top and bronze Katipuneros around the foot
  landmark({ name: 'Bonifacio Monument', at: [-6036.2, 9639.9], turn: 270, clear: 14 }, k => {
    const S = '#b9b2a4', B = '#4f5a48'; k.cyl(9, 9, .3, 0, 0, 0, '#aaa392', 8).cyl(6.6, 6.6, .35, 0, .3, 0, S, 8).cyl(5.2, 5.2, .35, 0, .65, 0, S, 8).cyl(3.9, 3.7, 1.5, 0, 1, 0, S, 8);
    for (const [a, w] of [[0, 1.5], [60, 1], [120, 1], [180, 1.5], [240, 1], [300, 1]]) k.move(0, 0, 0, a, () => k.box(.7, 9.4, w * .6, .55, 2.5, 0, '#c7c0b2')); k.cyl(1, .8, 9.9, 0, 2.5, 0, '#c7c0b2', 5).cyl(1, .7, .5, 0, 12.2, 0, S, 10);
    k.figure(1.9, 0, 12.6, 0, B, { arms: .4 }); for (const s of [-1, 1]) k.rod([-.1, 14, s * .15], [-.5, 14.9, s * 1], .2, B, 5, .05);
    k.figure(2.5, 2.7, 2.5, 0, B, { robe: false }).rod([2.9, 4.2, .5], [3.6, 3.6, 1.1], .05, '#8d8f8a', 4); for (let i = 1; i < 14; i++) { const a = i / 14 * 2 * Math.PI, r = 2.4 + (i % 3) * .3; k.move(0, 0, 0, a * 180 / Math.PI, () => k.figure(1.9 + (i % 2) * .2, r, 2.5, 0, B, { robe: i % 4 === 0, arms: i % 5 === 0 ? .4 : 0 })); }
  });
};
