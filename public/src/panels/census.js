// People per city: the 2024 census, or whatever is typed in.
import { clamp, min } from '../core/common.js';
import { ALL, CITIES, CITY, cityAt } from '../map/cities.js';
import { foot } from './clock.js';
import { num } from './vehiclecount.js';
import { FOLK } from '../people/crowd.js';
import { $ } from '../view/page.js';
import { controls } from '../view/stage.js';
import { state } from '../view/state.js';
const CENSUS = (await fetch('metro/population.json').then(r => r.json())).people, SAID = (() => { try { return JSON.parse(localStorage.getItem('people')) || {}; } catch { return {}; } })(), lives = c => SAID[c] ?? CENSUS[c];
$('towns').append(...CITIES.flatMap(([c, n]) => { const l = document.createElement('label'), i = document.createElement('input'); l.htmlFor = i.id = 'p-' + c; l.textContent = n; i.inputMode = 'numeric'; i.autocomplete = 'off'; i.onfocus = () => i.select(); i.onkeydown = e => { if (e.key === 'Enter') i.blur(); }; i.onchange = () => { const v = i.value.replace(/[^0-9]/g, ''); if (v === '' || +v === CENSUS[c]) delete SAID[c]; else SAID[c] = min(5e7, +v); try { localStorage.setItem('people', JSON.stringify(SAID)); } catch { } heads_(); }; return [l, i]; }));
function heads_() { let all = 0; for (const [c] of CITIES) { all += lives(c); const i = $('p-' + c); if (document.activeElement !== i) i.value = num(lives(c)); i.classList.toggle('mine', c in SAID); } $('people').textContent = num(ALL ? all : lives(CITY)); $('where').textContent = `people in ${ALL ? 'Metro Manila' : CITIES.find(c => c[0] === CITY)[1]}`; $('census').hidden = !Object.keys(SAID).length; crowdSize(); }
$('census').onclick = () => { for (const c in SAID) delete SAID[c]; try { localStorage.removeItem('people'); } catch { } heads_(); };
// the streets around the camera are as busy with people as that city's number says, against the census
function crowdSize() { const c = cityAt(controls.target.x, -controls.target.z)?.slug, m = c && CENSUS[c] ? clamp(lives(c) / CENSUS[c], 0, 6) : 1; FOLK.level = foot * m * (1 - .6 * clamp(state.raining() / 12, 0, 1)); /* fewer people walk in the rain */ if ($('folk').open) $('onfoot').textContent = !FOLK.people.length ? 'Zoom in to the streets to see people walk.' : `${num(FOLK.people.length)} of them walk on the streets around you.`; }
$('folk').ontoggle = crowdSize;
export { crowdSize, heads_ };
