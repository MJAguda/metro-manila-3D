// How hard it rains in each city: the UK Met Office's global model through Open-Meteo (open-meteo.com, CC BY-SA 4.0, free for
// non-commercial use, no key). Of seven models tried it came closest to PAGASA's Science Garden gauge on 17 and 29 August 2026,
// and still showed only 54 of 202 mm and 80 of 144 mm in the worst hours. Quarter hours come from hourly values. rainview.js draws.
import { clamp, exp, hypot, max } from '../core/maths.js';
export const EVERY = 9e5, STALE = 27e5; // ask every 15 minutes; after 45 it is old news
// millimetres an hour, from which each word is used: the steps of PAGASA's rain warnings
const WORDS = [[30, 'Torrential rain'], [15, 'Intense rain'], [7.5, 'Heavy rain'], [2.5, 'Moderate rain'], [.1, 'Light rain'], [-1, 'No rain']];
export const word = mm => WORDS.find(w => mm >= w[0])[1];
export const address = P => `https://api.open-meteo.com/v1/forecast?latitude=${P.map(p => p.lat.toFixed(3))}&longitude=${P.map(p => p.lon.toFixed(3))}&models=ukmo_seamless&current=precipitation&hourly=precipitation&past_hours=24&forecast_hours=1&minutely_15=precipitation&past_minutely_15=4&forecast_minutely_15=24&timeformat=unixtime&timezone=GMT`;
// P: [{ name, lon, lat, x, z }]. Gives each its rain now (mm an hour), what fell in the last hour and in the last 24, and when rain starts or stops
export function read(P, data, now = Date.now() / 1000) {
  const L = Array.isArray(data) ? data : [data]; if (L.length !== P.length) throw Error('rain: places do not match');
  return P.map((p, i) => { const { current: c, minutely_15: m, hourly: h } = L[i]; if (c.precipitation === null) throw Error('rain: no data'); const per = 3600 / c.interval, mm = max(0, (c.precipitation ?? 0) * per); let before = 0, turn = null; m.time.forEach((t, j) => { const v = m.precipitation[j]; if (v === null) return; if (t <= now) before += v; else if (!turn && v * 4 >= .1 !== mm >= .1) turn = t - 900 > now ? t - 900 : now; }); const day = h.time.reduce((a, t, j) => a + (t <= now && t > now - 86400 ? h.precipitation[j] || 0 : 0), 0); return { ...p, mm, before, day, turn }; });
}
// rain at a place between the cities: the nearer a city, the more it counts
export function at(L, x, z, k = 'mm') { let a = 0, b = 0; for (const p of L) { const w = 1 / (hypot(p.x - x, p.z - z) / 1000 + .5) ** 3; a += w * p[k]; b += w; } return b ? a / b : 0; }
export const wetness = (mm, before) => clamp(max(mm / 2, before / 1.5), 0, 1), gloom = mm => mm < .1 ? 0 : .35 + .65 * (1 - exp(-mm / 9));
