// The time in Manila, how busy the roads and sidewalks usually are at that hour, the rules in force, and the line at the top.
import { floor, mix } from '../core/common.js';
import { counts } from './vehiclecount.js';
import { FOLK } from '../people/crowd.js';
import { FLOW } from '../traffic/flow.js';
import { rulesAt, say as rulesSay } from '../traffic/rules.js';
import { light } from '../view/light.js';
import { $ } from '../view/page.js';
// Typical weekday and weekend pattern, 0 empty to 1 rush hour, by hour. Estimated, not measured; live speeds replace it where there are any.
const WEEKDAY = [.08, .05, .04, .05, .12, .35, .68, .92, .95, .8, .68, .68, .66, .66, .7, .76, .86, .98, 1, .92, .72, .5, .3, .17], WEEKEND = [.1, .06, .05, .05, .07, .12, .22, .34, .45, .55, .64, .7, .7, .68, .68, .7, .74, .76, .76, .7, .58, .42, .28, .17];
// how many people are out on foot by hour, 0 to 1: a typical pattern, estimated
const FOOT = [.08, .05, .04, .05, .14, .4, .75, .95, .85, .7, .72, .82, .92, .82, .72, .78, .92, 1, 1, .92, .72, .5, .28, .14];
let mode = 'now', foot = 1; const manila = () => { const d = new Date(Date.now() + 288e5); return { h: d.getUTCHours() + d.getUTCMinutes() / 60, day: d.getUTCDay(), date: [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()], text: d.toLocaleString('en-US', { timeZone: 'UTC', weekday: 'short', hour: 'numeric', minute: '2-digit' }) }; }, SETS = { day: 13, golden: 17.8, night: 22 };
function setTime(m) { const jump = m !== mode; mode = m; const t = m === 'now' ? manila() : { h: SETS[m], day: 3 }, h = t.h, P = t.day % 6 ? WEEKDAY : WEEKEND; FLOW.level = mix(P[floor(h) % 24], P[(floor(h) + 1) % 24], h % 1); foot = mix(FOOT[floor(h) % 24], FOOT[(floor(h) + 1) % 24], h % 1); FOLK.level = foot; FOLK.dark = h < 6 || h > 18; FLOW.rules = rulesAt(t); if (jump) FLOW.obey(); { const [a, b] = rulesSay(FLOW.rules); $('coding').textContent = a; $('ban').textContent = b; $('ruled').textContent = FLOW.rules.digits && FLOW.rules.truck ? 'coding and truck ban on' : FLOW.rules.digits ? 'coding on' : FLOW.rules.truck ? 'truck ban on' : 'none on now'; } const n = m !== 'now' ? m : h < 5.4 || h >= 18.2 ? 'night' : h < 6.4 || h >= 17.2 ? 'golden' : 'day'; light(n, m === 'now' && h < 12 && n === 'golden'); document.querySelectorAll('[data-time]').forEach(b => b.setAttribute('aria-pressed', b.dataset.time === m)); counts(false); clock(); }
function clock() { const l = FLOW.level, w = l < .2 ? 'Light' : l < .55 ? 'Moderate' : l < .85 ? 'Busy' : 'Heavy'; $('clock').textContent = `${mode === 'now' ? manila().text + ' in Manila' : { day: 'Weekday, 1 PM', golden: 'Weekday, 5:50 PM', night: 'Weekday, 10 PM' }[mode]}. ${notes.live() && mode === 'now' ? 'Live speeds from TomTom' : w + ' traffic, typical for this hour'}${notes.more.map(f => f()).filter(Boolean).map(s => `. ${s}`).join('')}`; }
setInterval(() => { if (mode === 'now') setTime('now'); }, 30000);
const notes = { live: () => false, more: [] }; // live speeds shown? and what else to say in that line
document.querySelectorAll('[data-time]').forEach(b => { b.onclick = () => setTime(b.dataset.time); });
export { clock, foot, mode, notes, setTime };
