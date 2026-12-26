// Finds places from what somebody types: every word has to fit, small typing mistakes are forgiven, landmarks come first.
// Also names landmarks close to the best match. No page code here.
import { abs, floor, hypot, max, min } from '../core/maths.js';
export const fold = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’.]/g, '');
const SHORT = { street: 'st', saint: 'st', avenue: 'ave', av: 'ave', boulevard: 'blvd', road: 'rd', hospital: 'hosp', university: 'univ', barangay: 'brgy', santa: 'sta', santo: 'sto', fort: 'ft', mount: 'mt', highway: 'hwy', center: 'ctr', centre: 'ctr', building: 'bldg', general: 'gen', doctor: 'dr', extension: 'ext' }, brief = w => SHORT[w] || w, split = s => fold(s).split(/[^a-z0-9]+/).filter(Boolean);
// names people use that are not on the map as such
const ALSO = { luneta: 'rizal park', naia: 'ninoy aquino international airport', pgh: 'philippine general hospital', ust: 'university of santo tomas', bgc: 'bonifacio global city', moa: 'mall of asia', edsa: 'epifanio de los santos' };
const MARK = /\b(malls?|supermalls?|megamall|hospital|medical cent(er|re)|cathedral|basilica|shrine|church|university|college|city hall|municipal hall|airport|terminal|station|museum|stadium|coliseum|arena|park|monument|market|hotel|library|zoo|cemetery|plaza|theat(er|re)|town cent(er|re)|embassy)\b/i, NOT = /\b(parking|refilling|water|filling|gas|cafe|bar|betting|trading|tricycle|laundry|store|food|atm|gate|entrance|exit|building|tower|department|fire|police|coffee|computer|weather|taxi|toll|mrf|bingo|fx|lobby|cinemas|mini|bread|candle|mesa|ticket|ticketing|savemore|lokal|uv|jeepney|smoking|annex|lift|van|work|chagee)\b/i;
// well known by name alone, and places the map only knows by one of their parts: that part tells where they are
const BIG = /^(sm (city [a-z ]+|north edsa|megamall|southmall|aura premier|center [a-z ]+)|trinoma|glorietta|greenbelt \d|robinsons (place [a-z ]+|galleria|magnolia)|alabang town center|ayala malls [a-z ]+|gateway mall.*|malaca.ang palace|[a-z ]+ city hall|baclaran church|manila ocean park|naia terminal \d|ateneo de manila university)$/i;
const PART = { 'SM Megamall': 'SM Megamall Building B', 'SM Mall of Asia': 'SM Mall of Asia IMAX Theater', 'Philippine General Hospital': 'PGH Out-Patient Department', 'Philippine Heart Center': 'Philippine Heart Center Annex', 'Festival Mall': 'Festival Mall Jeepney Terminal', 'Rizal Park': 'Rizal Monument', 'Quezon Memorial Circle': 'Quezon Memorial Shrine' };
export const KINDS = ['Building', 'Place', 'Area', 'Station', 'Street', 'City'];
// how many letters differ, counting up to m; b may go on longer than a, because somebody is still typing
const wrong = (a, b, m) => { const n = min(b.length, a.length + m); let P = Array.from({ length: n + 1 }, (_, i) => i), Q = null; for (let i = 1; i <= a.length; i++) { const R = [i]; let low = i; for (let j = 1; j <= n; j++) { let v = min(P[j] + 1, R[j - 1] + 1, P[j - 1] + (a[i - 1] !== b[j - 1])); if (Q && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = min(v, Q[j - 2] + 1); R[j] = v; low = min(low, v); } if (low > m) return 9; Q = P; P = R; } return min(...P); };
export class Places {
  // names: { s, x, z, k, r }; known: [{ s, x, z }] landmarks we are sure of; city(x, z): the city's name
  constructor(names, known, city) {
    this.city = city; this.words = []; const ids = new Map(), id = w => { if (!ids.has(w)) { ids.set(w, this.words.length); this.words.push(w); } return ids.get(w); };
    for (const [s, part] of Object.entries(PART)) { const q = [...known, ...names].find(n => n.s === part); if (q) known = [...known, { ...q, s, k: 0 }]; }
    const sure = new Map(known.map(n => [fold(n.s), n])), there = new Set(), one = (n, mark) => ({ n, f: fold(n.s), joined: split(n.s).join(''), W: split(n.s).map(id), mark });
    this.list = names.filter(n => n.k < 6).map(n => { const q = n.k !== 4 && n.k !== 5 && sure.get(fold(n.s)), same = q && hypot(q.x - n.x, q.z - n.z) < 400; if (same) there.add(q); return one(n, same || n.k < 2 && BIG.test(n.s) ? 2 : n.k < 2 && MARK.test(n.s) && !NOT.test(n.s) ? 1 : 0); });
    for (const n of known) if (!there.has(n)) this.list.push(one({ k: 0, r: 260, ...n }, 2));
    this.grid = new Map(); for (const e of this.list) if (e.mark) { const k = this.cell(e.n.x, e.n.z); this.grid.has(k) ? this.grid.get(k).push(e) : this.grid.set(k, [e]); }
  }
  cell(x, z) { return floor(x / 500) * 4096 + floor(z / 500); }
  // landmarks within reach of any of these points, nearest first; the well-known ones count as closer
  near(points, reach = 700) { const D = new Map(); for (const p of points) for (let i = -2; i < 3; i++) for (let j = -2; j < 3; j++) for (const e of this.grid.get(this.cell(p.x + i * 500, p.z + j * 500)) || []) { const d = hypot(e.n.x - p.x, e.n.z - p.z); if (d <= reach && d < (D.get(e) ?? 1e9)) D.set(e, d); } return [...D].map(([e, d]) => ({ e, d })).sort((a, b) => a.d - (a.e.mark - 1) * 400 - b.d + (b.e.mark - 1) * 400); }
  match(text, loose) {
    const q = split(text); if (!q.length || q.join('').length < 2) return []; const joined = q.join(''), cost = q.map(w => { const c = new Float32Array(this.words.length).fill(9), s = brief(w), m = !loose || w.length < 4 || /\d/.test(w) ? 0 : w.length < 8 ? 1 : 2; this.words.forEach((v, i) => { if (v === w) c[i] = 0; else if (brief(v) === s) c[i] = .05; else if (v.startsWith(w)) c[i] = .2; else if (w.length > 3 && v.includes(w)) c[i] = .8; else if (m && v[0] === w[0] | v[1] === w[1] && v.length >= w.length - m) { const d = wrong(w, v, m); if (d <= m) c[i] = 1.5 * d; } }); return c; });
    const out = []; for (const e of this.list) { let v = 0, last = -1, order = 0, lost = loose && cost.length > 1 ? 1 : 0; for (const c of cost) { let b = 9, at = 0; e.W.forEach((w, i) => { if (c[w] < b) { b = c[w]; at = i; } }); if (b >= 9 && lost) { lost = 0; v += 3; continue; } v += b; if (v >= 9) break; order += at <= last; last = at; } if (v >= 9) { if (joined.length < 4 || !e.joined.includes(joined)) continue; v = .9; } v += order * .5 + min(1.2, abs(e.joined.length - joined.length) * .03) - (e.joined.startsWith(joined) ? .5 : 0) - [0, .7, 1.2][e.mark] - (e.n.k === 5 ? 1.4 : e.n.k === 2 ? .4 : e.n.k === 4 ? .5 * min(1, e.n.r / 1600) : 0); out.push({ e, v }); }
    return out.sort((a, b) => a.v - b.v);
  }
  // [{ n, note }], best first, then up to `around` landmarks near the best one
  find(text, most = 6, around = 0) {
    const also = ALSO[fold(text.trim())]; let L = this.match(text, false); if (also) L = [...this.match(also, false).slice(0, 3), ...L]; if (!L.length || L.length < 3 && text.length > 3) { const had = new Set(L.map(q => q.e)); L.push(...this.match(text, true).filter(q => !had.has(q.e))); }
    const out = [], had = new Set(), add = (e, note) => { const k = `${e.f}|${e.n.k === 4 ? this.city(e.n.x, e.n.z) : `${floor(e.n.x / 400)},${floor(e.n.z / 400)}`}`; if (had.has(k)) return false; had.add(k); out.push({ n: e.n, note }); return true; };
    for (const { e } of L) { if (out.length >= most) break; const c = this.city(e.n.x, e.n.z); add(e, e.n.k === 5 ? 'City' : `${e.mark ? 'Landmark' : KINDS[e.n.k]}${c ? `, ${c}` : ''}`); }
    if (around && L.length) { const b = L[0].e, points = b.n.k === 4 ? L.filter(q => q.e.f === b.f && hypot(q.e.n.x - b.n.x, q.e.n.z - b.n.z) < 3000).map(q => q.e.n) : [b.n]; let k = 0; if (b.n.k !== 5) for (const { e, d } of this.near(points)) { if (k >= around) break; if (e.f !== b.f && !out.some(q => fold(q.n.s) === e.f) && add(e, `Landmark, ${max(10, Math.round(d / 10) * 10)} m from ${b.n.s}`)) k++; } }
    return out;
  }
}
