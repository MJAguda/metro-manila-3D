// Workers build the pieces of the city, so the picture keeps moving meanwhile.
import { clamp } from '../core/common.js';
import { ALL, T, piece } from './cities.js';
const NW = clamp((navigator.hardwareConcurrency || 4) - 2, 2, 6), jobs = new Map(), queue = []; let jid = 0;
const pool = Array.from({ length: NW }, () => { const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); w.busy = 0; w.onerror = e => console.error('worker', e.message, e.filename, e.lineno); w.onmessage = ({ data }) => { w.busy = 0; const j = jobs.get(data.id); jobs.delete(data.id); if (data.error) { console.error(data.error); j.no(data.error); } else j.ok(data.out); pump(); }; return w; });
function pump() { for (const w of pool) { if (w.busy || !queue.length) continue; const { m, r } = queue.shift(); w.busy = 1; jobs.set(m.id, r); const { c, size: px, span = T, i, j, ...o } = m; w.postMessage({ ...o, i, j, size: px, dir: c.dir, join: ALL, grid: m.job === 'paint' ? null : piece(c, i * (m.unit || span), j * (m.unit || span), i * (m.unit || span) + span, j * (m.unit || span) + span) }); } }
const ask = (job, o = {}, first = false) => new Promise((ok, no) => { const q = { m: { id: ++jid, job, ...o }, r: { ok, no } }; first ? queue.unshift(q) : queue.push(q); pump(); });
export { NW, ask, jobs, queue };
