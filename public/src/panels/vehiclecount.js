// Vehicle count: an estimate for this hour, or whatever is typed in.
import { min } from '../core/common.js';
import { FLOW } from '../traffic/flow.js';
import { COUNTED, estimate } from '../traffic/traffic.js';
import { $ } from '../view/page.js';
const MINE = (() => { try { return JSON.parse(localStorage.getItem('vehicles')) || {}; } catch { return {}; } })(), num = n => Math.round(n).toLocaleString('en-US'), box = k => $('n-' + k);
function counts(now) { const E = estimate(FLOW.level), N = {}; let all = 0; for (const k of COUNTED) { N[k] = MINE[k] ?? E[k]; all += N[k]; if (document.activeElement !== box(k)) box(k).value = num(N[k]); box(k).classList.toggle('mine', k in MINE); } $('total').textContent = num(all); $('reset').hidden = !Object.keys(MINE).length; if (now) FLOW.recount(N); else FLOW.count = N; }
function nearby() { if ($('fleet').open) $('nearby').textContent = !FLOW.cars.length ? 'Zoom in to the streets to see them drive.' : `${num(FLOW.cars.length)} of them drive on the roads around you.${FLOW.thin > 1.02 ? ' That is the most this computer can show smoothly.' : ''}`; }
const keep = () => { try { localStorage.setItem('vehicles', JSON.stringify(MINE)); } catch { } counts(true); nearby(); };
for (const k of COUNTED) { const b = box(k), was = () => { const v = b.value.replace(/[^0-9]/g, ''); if (v === '') delete MINE[k]; else MINE[k] = min(5e6, +v); keep(); }; b.onfocus = () => b.select(); b.onchange = was; b.onkeydown = e => { if (e.key === 'Enter') b.blur(); }; }
$('reset').onclick = () => { for (const k in MINE) delete MINE[k]; keep(); }; $('fleet').ontoggle = nearby; if (innerWidth > 700) $('fleet').open = true; setInterval(nearby, 1000);
export { counts, num };
