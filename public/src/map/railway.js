// Railways of the whole metro, see rail.js.
import { ALL, CITYS, H } from './cities.js';
import { U } from './materials.js';
import { Rail } from './rail.js';
import { scene } from '../view/stage.js';
const RAILDATA = await fetch('metro/rail.json').then(r => r.ok ? r.json() : null).catch(() => null), RAIL = RAILDATA && new Rail({ scene, data: RAILDATA, cities: RAILDATA.cities, ground: H, lit: U.lit, sky: U.skyC, shown: ALL ? null : new Set(CITYS.map(c => c.slug)) });
export { RAIL, RAILDATA };
