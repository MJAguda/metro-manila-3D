// The search box at the top, and the list of places it shares with Trip time.
import { H, cityAt } from '../map/cities.js';
import { RAILDATA } from '../map/railway.js';
import { MARKS } from '../map/tiles.js';
import { go } from '../view/camera.js';
import { NAMES, highlight } from '../view/labels.js';
import { $ } from '../view/page.js';
import { suggest } from './box.js';
import { Places } from './places.js';
let P = null;
// made on the first search, when the landmarks have been built
export const find = (text, most, around) => { P ||= new Places(NAMES, [...MARKS.filter(m => m.q.name).map(m => ({ s: m.q.name, x: m.q.position.x, z: m.q.position.z })), ...(RAILDATA?.stations || []).map(s => ({ s: `${s.name} Station, ${s.line}`, x: s.x, z: -s.y, k: 3 }))].map(n => ({ ...n, h: H(n.x, n.z) + 12 })), (x, z) => cityAt(x, -z)?.meta.title); return P.find(text, most, around); };
suggest($('q'), $('hits'), { find: s => find(s, 7), take: n => { $('q').value = n.s; highlight(n); const g = H(n.x, n.z), d = n.k === 2 ? 380 : 90; go([n.x, g + d * .75, n.z + d * 1.1], [n.x, g + 4, n.z]); } });
