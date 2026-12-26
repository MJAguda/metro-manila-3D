// Double-click a building: what it is, and the line to paste into that city's edits.py.
import * as THREE from 'three';
import { H, T } from '../map/cities.js';
import { hit, tilesAt } from '../map/tiles.js';
import { letGo, locked } from '../view/camera.js';
import { $ } from '../view/page.js';
import { camera, renderer } from '../view/stage.js';
import { state } from '../view/state.js';
{ const KIND = 'INFORMAL HOUSE ROWHOUSE APARTMENT TOWER OFFICE SHOP MALL SHED SCHOOL CHURCH CIVIC CANOPY'.split(' '), ray = new THREE.Raycaster(), card = $('card');
  renderer.domElement.addEventListener('dblclick', e => { ray.setFromCamera(locked() ? new THREE.Vector2(0, 0) : new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), camera); const o = ray.ray.origin, d = ray.ray.direction; card.hidden = true;
    for (let s = 1; s < 900; s += .5) { const x = o.x + d.x * s, y = o.y + d.y * s, z = o.z + d.z * s; if (y > 400) continue; if (y < H(x, z) - 1) return; for (const [a, b] of [[0, 0], [T, 0], [-T, 0], [0, T], [0, -T]]) for (const t of tilesAt(x + a, z + b)) { const n = t.foot ? hit(t.foot, (x - t.x) * 10, (t.z - z) * 10) : 0; if (!n) continue; const [id, k, h, fl, g, known] = t.about[n - 1]; if (y > g + h + 1) continue;
      const line = `${id}: dict(type='${KIND[k]}', floors=${fl}),`; $('what').textContent = `${KIND[k][0] + KIND[k].slice(1).toLowerCase()}, ${fl} floor${fl > 1 ? 's' : ''}, ${h.toFixed(1)} m (${known ? 'from the map' : 'estimated'})`; $('line').textContent = line; $('file').textContent = `public/cities/${t.c.slug}/edits.py`; $('copy').textContent = 'Copy line'; $('copy').onclick = () => navigator.clipboard.writeText(line).then(() => { $('copy').textContent = 'Copied'; }); card.hidden = false; if (state.walk) letGo(); return; } } });
  $('shut').onclick = () => { card.hidden = true; }; }
