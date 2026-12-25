// Live traffic with a visitor's own TomTom key, where no server holds one (the published page). The key stays in this browser
// and goes only to TomTom, in the address of each request, because TomTom takes it no other way. Requests are counted here
// so that they stay inside the free allowance (200,000 tiles and 2,500 incident requests a month in December 2026).
const API = 'https://api.tomtom.com/traffic', LIMIT = { tile: [3000, 90000], incidents: [40, 1000] }; // a day, a month; serve.py counts its own
const FIELDS = '{incidents{geometry{type,coordinates},properties{iconCategory,magnitudeOfDelay,events{description},startTime,endTime,from,to,length,delay}}}', BOX = '120.90,14.34,121.14,14.79';
const read = k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, write = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); return true; } catch { return false; } };
export const saved = () => read('tomtom.key'), keep = v => write('tomtom.key', v), forget = () => write('tomtom.key', '');
export const tileAt = (key, kind, [z, x, y]) => `${API}/map/4/tile/flow/${kind}/${z}/${x}/${y}.pbf?${new URLSearchParams({ key, margin: '0.0' })}`;
export const incidentsAt = key => `${API}/services/5/incidentDetails?${new URLSearchParams({ key, bbox: BOX, fields: FIELDS, language: 'en-GB', timeValidityFilter: 'present' })}`;
export function allowed(kind, now = new Date()) {
  const day = now.toISOString().slice(0, 10), month = day.slice(0, 7); let n = {}; try { n = JSON.parse(read('tomtom.used')) || {}; } catch { /* start again */ }
  if (n.month !== month) n = { month, months: {} }; if (n.day !== day) { n.day = day; n.days = {}; } const a = n.days[kind] || 0, b = n.months[kind] || 0; if (a >= LIMIT[kind][0] || b >= LIMIT[kind][1]) return false; n.days[kind] = a + 1; n.months[kind] = b + 1; write('tomtom.used', JSON.stringify(n)); return true;
}
// asks TomTom, or answers 429 by itself when the day's share is used up. No referrer: TomTom need not know the page
export const ask = (kind, url) => allowed(kind) ? fetch(url, { referrerPolicy: 'no-referrer', credentials: 'omit' }) : Promise.resolve(new Response('', { status: 429 }));
