// Which vehicles drive around: the commonest models in the Philippines, with their real length and width in metres.
// how often: units sold in 2025 where they were published (Toyota and Mitsubishi per model, Ford Everest); the others are estimates
// svc: government and service vehicles. They need no plate check and no truck ban; how often they are seen is an estimate
const list = (...L) => L.map(([m, n, l, w, svc]) => ({ m, n, l, w, svc }));
export const FLEET = {
  car: list(['xpander', 28081, 4.595, 1.75], ['vios', 27811, 4.425, 1.73], ['hilux', 23819, 5.325, 1.855], ['wigo', 19063, 3.76, 1.665], ['mirage', 17757, 4.305, 1.67], ['innova', 16112, 4.735, 1.83], ['fortuner', 13089, 4.795, 1.855], ['montero', 10886, 4.84, 1.815], ['everest', 7317, 4.914, 1.923],
    ['ranger', 9000, 5.37, 1.918], ['navara', 8000, 5.26, 1.85], ['ertiga', 8000, 4.395, 1.735], ['city', 5000, 4.58, 1.748], ['seagull', 9000, 3.78, 1.715], ['sealion', 8000, 4.738, 1.86], ['police', 1300, 5.45, 1.855, 1], ['policecar', 900, 4.735, 1.83, 1], ['barangay', 900, 5.45, 1.855, 1]),
  van: list(['hiace', 20526, 5.265, 1.95], ['l300', 14938, 4.44, 1.695], ['ambulance', 700, 5.265, 1.95, 1], ['rescue', 500, 5.265, 1.95, 1]),
  // box truck, ten-wheel wing van, dump truck: usual sizes, not one brand; how often is an estimate
  truck: list(['box', 60, 6.02, 2.1], ['wing', 25, 9.8, 2.5], ['dump', 15, 7.9, 2.5]),
  service: list(['fire', 25, 8.25, 2.48, 1], ['garbage', 45, 6.6, 2.3, 1], ['tow', 30, 6.3, 2.04, 1]),
  // no sales per motorcycle model are published: all estimates
  motorcycle: list(['click', 20], ['mio', 16], ['beat', 13], ['nmax', 13], ['aerox', 12], ['raider', 10], ['tmx', 9], ['barako', 7]),
  tricycle: list(['tmx', 55], ['barako', 45]),
};
export const draw = (k, r) => { const L = FLEET[k]; if (!L) return null; let t = r * L.reduce((a, q) => a + q.n, 0); return L.find(q => (t -= q.n) < 0) || L[0]; };
