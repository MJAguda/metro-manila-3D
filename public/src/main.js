// Starts the map and connects its parts. Each folder is one part: map, traffic, people, weather, trip, search, panels, and
// view for the camera and the picture. Files that work something out do not draw; the ones that draw say so in their first line.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PI, abs, clamp, hypot, max, min, mix, round } from './core/common.js';
import { CITIES, CITYS, H, meta } from './map/cities.js';
import { jobs, queue } from './map/jobs.js';
import { landmark } from './map/landmarks.js';
import { U, wave } from './map/materials.js';
import { RAIL } from './map/railway.js';
import { BASE, BLOCK, MARK, MARKS, SUP, TILE, loadSky, loaded, stream, tilesAt } from './map/tiles.js';
import { crowdSize, heads_ } from './panels/census.js';
import { clock, mode, notes, setTime } from './panels/clock.js';
import { BODIES, FOLK, MEN, REAL } from './people/crowd.js';
import { FLOW } from './traffic/flow.js';
import { LiveMap } from './traffic/livemap.js';
import { RIDING, onRoad, traffic } from './traffic/vehicles.js';
import { Works, WorksView } from './traffic/works.js';
import { find } from './search/search.js';
import './panels/buildingcard.js';
import { TripMap } from './trip/tripmap.js';
import { VIEWS, at, compass, go, move, nearestRoad, setWalk, view } from './view/camera.js';
import { FR, RAD, inView } from './view/instances.js';
import { NAMES, labels, nameAt, visit } from './view/labels.js';
import { TIMES, light, onLight, relight, shadows } from './view/light.js';
import { $, press, say } from './view/page.js';
import { AUDIO, noisy } from './view/sound.js';
import { V3, WEAK, camera, controls, renderer, scene, sky, skyU } from './view/stage.js';
import { state } from './view/state.js';
import { FloodView } from './weather/floodview.js';
import { RainView } from './weather/rainview.js';
// live traffic, with a TomTom key on the server or the visitor's own (see README and livemap.js)
const LIVE = new LiveMap({ scene, flow: FLOW, height: H, covered: (x, y) => BASE.covered(x, y), box: meta.view, names: NAMES, radius: RAD, changed: () => clock(), visit: (x, z) => { const g = H(x, z); go([x, g + 300, z + 380], [x, g + 4, z]); } });
const WORKS = new Works(FLOW), SITES = new WorksView(THREE, mergeGeometries, scene, WORKS);
const RAIN = new RainView({ scene, height: H, weak: WEAK, wet: U.wet, light: () => { state.dull = RAIN.dark; relight(); }, said: () => clock(), places: CITYS.map(c => { const v = c.meta.view, x = (v[0] + v[2]) / 2, y = (v[1] + v[3]) / 2; return { name: CITIES.find(q => q[0] === c.slug)[1], x, z: -y, lon: 121.04 + x / 107757, lat: 14.57 + y / 110631, size: clamp(hypot(v[2] - v[0], v[3] - v[1]), 3000, 16000) }; }) });
// flood water: seen, met by vehicles and people, and told on a click
const FLOOD = new FloodView({ scene, height: H, wave, sky: U.skyC, names: NAMES, rain: () => RAIN.live, said: () => clock(), changed: () => { const F = FLOOD.F, on = FLOOD.shown, at = (e, s, w, o) => FLOW.at(e, s, w, o); FLOW.wet = on ? e => F.road(e, at, H) : null; FOLK.wet = on ? (x, z) => F.depth(x, z) : null; for (const m of LIVE.wire) m.opacity = on ? .4 : .92; /* so the water shows under the traffic lines */ FLOW.flooded(); if (on) for (const w of FOLK.people) if (!w.dead && FOLK.wet(w.x, w.z) > .6) FOLK.drop(w); } });
const TRIP = new TripMap({ scene, height: H, names: NAMES, find, live: () => LIVE.ready && mode === 'now' ? LIVE.live : null, level: () => FLOW.level, go: (x, z) => { const g = H(x, z); go([x, g + 300, z + 380], [x, g + 4, z]); }, frame: P => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const [x, z] of P) { a = min(a, x); b = max(b, x); c = min(c, z); d = max(d, z); } const w = max(b - a, (d - c) * 1.2, 500) * (innerWidth < innerHeight ? 1.6 : 1.25), x = (a + b) / 2 - (innerWidth > 700 ? w * .12 : 0), z = (c + d) / 2; go([x, w * .75 + H(x, z), z + w * .75], [x, H(x, z), z + w * .06]); } });
const live = () => { const c = camera.position; LIVE.step({ x: c.x, z: c.z, up: max(0, c.y - H(c.x, c.z)), now: mode === 'now' }); WORKS.step(LIVE.ready && mode === 'now' ? LIVE.incidents : null); SITES.step(); TRIP.slow(); TRIP.refresh(); RAIN.tick(mode === 'now'); FLOOD.tick(mode === 'now'); };
setInterval(live, 1200);
onLight.push(n => RAIN.u.tint.value.setScalar(n === 'night' ? .42 : .95)); state.raining = () => RAIN.mm; notes.live = () => LIVE.ready; notes.more.push(() => RAIN.words(), () => FLOOD.words());

// ---------- clicks on the map ----------
// click a city or area name to go there
{ let down = null; view.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; }); view.addEventListener('click', e => { if (!down || hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return; const spot_ = () => { const v = new V3(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2, .5).unproject(camera).sub(camera.position), o = camera.position; if (v.y < 0) { let h = 0, x = 0, z = 0; for (let i = 0; i < 5; i++) { const t = (h - o.y) / v.y; x = o.x + v.x * t; z = o.z + v.z * t; h = H(x, z); } return [x, z]; } return null; }; if (TRIP.pick >= 0 && $('trip').open) { const p = spot_(); if (p && TRIP.click(...p)) return; } const n = nameAt(e); if (n) visit(n); else if (FLOOD.shown && !state.walk) { const p = spot_(); if (p) FLOOD.click(...p); } }); view.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && !e.buttons) view.style.cursor = nameAt(e) ? 'pointer' : ''; }); }

// ---------- loop ----------
let PR = min(devicePixelRatio, WEAK ? 1.25 : 2), FT = 0, slow = 0, time = 0, last = 0; function size() { renderer.setPixelRatio(PR); renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.fov = state.walk ? 62 : innerWidth < innerHeight ? 50 : 42; camera.updateProjectionMatrix(); }
function frame(dt) { if (state.moving) time += dt; skyU.time.value += dt; wave.offset.set(time * .01, time * .02); move(dt); const g0 = camera.position.y - H(camera.position.x, camera.position.z), nr = clamp(g0 * .03, .25, 12), fv = state.walk ? 62 : innerWidth < innerHeight ? 50 : 42; if (abs(nr - camera.near) > camera.near * .2 || camera.fov !== fv) { camera.near = nr; camera.fov = fv; camera.updateProjectionMatrix(); } FLOOD.step(dt, camera, state.walk ? camera.position : controls.target, g0); RAIN.step(dt, state.moving ? dt : 0, camera, g0, 2 * Math.tan(camera.fov * PI / 360) / renderer.domElement.height); RAIN.sound(AUDIO, noisy && state.moving && !document.hidden, g0); scene.fog.density = TIMES[state.now].fd * (1 + RAIN.dark * min(6, RAIN.mm * .35) * clamp(1.2 - g0 / 1500, 0, 1)) / (1 + max(0, g0 - 200) / 700); camera.updateMatrixWorld(); if (state.frames % 4 === 0) stream(); traffic(state.moving ? dt : 0); if (RAIL) RAIL.step(time, camera.position, inView, state.frames < 200 ? 9 : 5); sky.position.copy(camera.position); shadows(); BASE.step(camera, FR, innerHeight); renderer.render(scene, camera); labels(); compass(); state.frames++; }
function loop(ms) { requestAnimationFrame(loop); const dt = min(.1, (ms - last) / 1000); last = ms; frame(dt); FT = mix(FT || dt, dt, .1); if (state.frames > 60 && !document.hidden && !jobs.size && !queue.length) { slow = FT > .04 ? slow + dt : 0; if (slow > 2 && PR > .75) { PR = max(.75, PR * .85); slow = 0; size(); } } }

// ---------- controls ----------
document.title = `${meta.title} in 3D`; 
$('move').onclick = () => { state.moving = !state.moving; press('move', state.moving); }; $('relief').onclick = () => { const v = U.relief.value = 1 - U.relief.value; press('relief', !!v); $('key').hidden = !v; }; $('lo').textContent = `${round(U.lo.value)} m`; $('hi').textContent = `${round(U.hi.value)} m`;
addEventListener('resize', size);

// ---------- start ----------
size(); setTime('now'); heads_(); setInterval(crowdSize, 1000); go(...VIEWS.over, true); say('Raising the city…');
const all = SUP.map(s => loadSky(s).then(() => { say(`Raising the city… ${round(loaded / SUP.length * 100)}%`); }));
for (const c of CITYS) try { c.look.extras?.({ THREE, scene, place: at, landmark: (o, draw) => { const q = landmark({ scene, ground: H, lit: U.lit, sky: U.skyC, ...o }, draw); q.geometry.computeBoundingBox(); MARKS.push({ q, b: q.geometry.boundingBox.clone().expandByScalar(o.clear || 0) }); return q; } }); } catch (e) { console.error(`${c.slug}/look.js extras:`, e); }
MARK.setup = performance.now(); await Promise.all(all); MARK.done = performance.now(); $('load').remove(); requestAnimationFrame(loop);
Object.assign(window, { READY: true, MAP: { scene, MARK, RAIL, FLOW, FOLK, MEN, BODIES, REAL, RIDING, LIVE, WORKS, TRIP, RAIN, FLOOD, setTime, NAMES, BLOCK, SUP, tilesAt, CITYS, go, light, setWalk, nearestRoad, camera, controls, renderer, TILE, H, U, meta, box: meta.box, info: () => ({ fps: round(1 / FT), PR, tris: renderer.info.render.triangles, calls: renderer.info.render.calls, geos: renderer.info.memory.geometries, tex: renderer.info.memory.textures, waiting: jobs.size + queue.length, tiles: TILE.filter(t => t.g).length, near: TILE.filter(t => t.n).length, sharp: TILE.filter(t => t.size === 2048).length, cars: FLOW.cars.length, onRoad, heap: round((performance.memory?.usedJSHeapSize || 0) / 1e6), counts: meta.counts }) } });
