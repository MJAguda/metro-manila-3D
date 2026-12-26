// The traffic of this map. traffic.js works it out; roads load in 1 km blocks as the camera gets near.
import { hypot, max } from '../core/common.js';
import { ALL, CITYS, S } from '../map/cities.js';
import { VEHICLES } from '../map/props.js';
import { draw as FLEET_DRAW } from './fleet.js';
import { Traffic } from './traffic.js';
import { MOST, RAD, inView } from '../view/instances.js';
import { camera } from '../view/stage.js';
const FLOW = new Traffic({ fleet: FLEET_DRAW, lengths: Object.fromEntries(Object.entries(VEHICLES).map(([k, v]) => [k, v.l])), radius: RAD, limit: MOST, all: ALL, lines: await fetch('metro/routes.json').then(r => r.ok ? r.json() : null).catch(() => null), metres: (await fetch('metro/roads.json').then(r => r.json())).laneMetres, seen: (x, y, z) => hypot(x - camera.position.x, y - camera.position.y, z - camera.position.z) < RAD * .94 && inView(x, y, z) });
const ROADS = CITYS.flatMap(c => c.meta.roads.map(([i, j]) => ({ c, i, j, state: 0 }))), gap2 = (b, x, z) => hypot(max(b.i * S - x, 0, x - b.i * S - S), max(-b.j * S - S - z, 0, z + b.j * S));
const needRoads = (x, z, r) => { let ready = true; for (const b of ROADS) if (b.state < 2 && gap2(b, x, z) < r) { ready = false; if (!b.state) { b.state = 1; fetch(`${b.c.dir}/tiles/n_${b.i}_${b.j}.json`).then(q => q.json()).then(D => { FLOW.add(D); b.state = 2; }).catch(e => { b.state = 2; console.error('roads', b.c.slug, b.i, b.j, e); }); } } return ready; };
export { FLOW, gap2, needRoads };
