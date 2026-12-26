// Runs the traffic by itself around one point and counts what must not happen. Needs the viewer's server running.
//   node tools/check_traffic.mjs 121.0509 14.5817 [level 0-1] [seconds]
const src = process.env.SRC || new URL('../public/src/', import.meta.url).href, { Traffic, estimate } = await import(src + 'traffic/traffic.js');
const { draw } = await import(src + 'traffic/fleet.js');
const [lon, lat, level = .8, secs = 240] = process.argv.slice(2).map(Number), X = (lon - 121.04) * 107757, Z = -(lat - 14.57) * 110631, url = 'http://localhost:8840/cities/';
let q = 7; const random = () => { q = (q * 16807) % 2147483647; return q / 2147483647; };
const lanes = (await (await fetch(url + '../metro/roads.json')).json()).laneMetres, T = new Traffic({ fleet: draw, lines: await (await fetch(url + '../metro/routes.json')).json(), metres: lanes, count: estimate(level), lengths: { car: 4.4, van: 4.9, jeepney: 6.8, bus: 11.5, tricycle: 2.5, motorcycle: 2 }, radius: 850, random, seen: (x, y, z) => Math.hypot(x - X, z - Z) < 600 }); T.level = level;
{ const { Enforcers } = await import(src + 'traffic/enforcers.js'); T.enforcers = new Enforcers(T); }
for (const [c] of await (await fetch(url + 'index.json')).json()) { const m = await (await fetch(url + c + '/tiles/area.json')).json(); await Promise.all(m.roads.filter(([i, j]) => Math.abs((i + .5) * 1000 - X) < 1700 && Math.abs((j + .5) * 1000 + Z) < 1700).map(async ([i, j]) => T.add(await (await fetch(`${url}${c}/tiles/n_${i}_${j}.json`)).json()))); }
let lost = 0, touching = 0, ran = 0, jumps = 0, snaps = 0, seen = 0, stuck = 0, v = 0, busy = 0, worst = 0, fast = 0; const why = {}, last = new Map(), drop = T.drop.bind(T), t0 = performance.now(), dt = 1 / 30;
T.drop = c => { if (Math.hypot(c.x - X, c.z - Z) < 590) { lost++; const w = `${c.e.id} ${c.s.toFixed(0)}/${c.e.T.toFixed(0)} out${c.e.b.out.length} wait${c.wait.toFixed(0)} ${c.k}`; why[w] = 1; } drop(c); };
for (let k = 0; k < secs / dt; k++) {
  const a = performance.now(); T.step(dt, X, 0, Z); const used = performance.now() - a; busy += used; if (k > 300) worst = Math.max(worst, used);
  for (const c of T.cars) { if (c.dead) continue; const p = last.get(c); if (p) { if (Math.hypot(c.x - X, c.z - Z) < 390) { if (Math.hypot(c.x - p[0], c.z - p[1]) > .5 + c.v * dt * 1.6) jumps++; if (Math.abs(Math.atan2(p[2] * c.dz - p[3] * c.dx, p[2] * c.dx + p[3] * c.dz)) > .12) snaps++; } p[0] = c.x; p[1] = c.z; p[2] = c.dx; p[3] = c.dz; } else last.set(c, [c.x, c.z, c.dx, c.dz]); }
  if (k % 10 === 0) for (const c of T.cars) { if (c.dead) continue; const x = (c.x + c.rx) / 2, z = (c.z + c.rz) / 2; if (T.hits(c, x, c.y, z, c.dx, c.dz)) touching++; }
  if (k % 150 === 149 && k > 900) for (const c of T.cars) { if (c.dead) continue; seen++; v += c.v; if (c.wait > 60) { stuck++; } if (c.v > 60 / 3.6 + .1) fast++; if (c.e.sig && !c.go && c.s + c.l * .2 > c.e.stop + 1.5 && T.light(c.e.sig, c.e.f) === 2) ran++; }
}
const jam = {}; for (const c of T.cars) if (!c.dead && c.wait > 60) { const w = c.eye ? `eye:${c.eye.wait > 60 ? 'stuck' : 'ok'}${c.eye.eye === c ? ' mutual' : ''}${c.go ? ' go' : ''}` : c.go ? 'go' : c.e.sig ? 'light' : 'yield/queue'; jam[w] = (jam[w] || 0) + 1; }
console.log(JSON.stringify({ at: [lon, lat], cars: T.cars.length, goal: Math.round(T.goal), kmh: +(v / seen * 3.6).toFixed(1), touching, laneChanges: T.changes, vanishedInView: lost, pastRedPct: +(ran / seen * 100).toFixed(2), speeding: fast, stuckPct: +(stuck / seen * 100).toFixed(1), jumps, snaps, contacts: T.bumps, msPerStep: +(busy / (secs / dt)).toFixed(2), worstMs: +worst.toFixed(0), took: Math.round((performance.now() - t0) / 1000), jam, why: Object.keys(why).slice(0, 4) }));
process.exitCode = touching ? 1 : 0;
