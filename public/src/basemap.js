// The flat street map around the 3D city: the standard OpenStreetMap picture tiles, laid on the ground up to the horizon.
// Only tiles in view are fetched, and none that the 3D city covers. Tile rules: https://operations.osmfoundation.org/policies/tiles/
import * as THREE from 'three';
const TILES = (z, i, j) => `https://tile.openstreetmap.org/${z}/${i}/${j}.png`; // change this line to use another tile server
const { PI, atan, sinh, tan, floor, max, min, hypot, log, cos } = Math, LON = 121.04, LAT = 14.57, MX = 107757, MY = 110631, FIRST = 8, LAST = 18, SEG = 12, KEEP = 220;
const X = (z, i) => (i / 2 ** z * 360 - 180 - LON) * MX, Y = (z, j) => (atan(sinh(PI * (1 - 2 * j / 2 ** z))) * 180 / PI - LAT) * MY;
const colOf = (z, lon) => floor((lon + 180) / 360 * 2 ** z), rowOf = (z, lat) => floor((1 - log(tan(lat * PI / 180) + 1 / cos(lat * PI / 180)) / PI) / 2 * 2 ** z);
export class Basemap {
  // height(x, y): ground in metres; covered(x, y): deep inside the 3D city; tone: colour for the time of day
  constructor({ scene, height, covered, anisotropy = 4 }) {
    Object.assign(this, { height, covered, anisotropy, tiles: new Map(), group: new THREE.Group(), tone: { value: new THREE.Color('#fff') }, n: 0, loader: new THREE.TextureLoader().setCrossOrigin('anonymous') }); scene.add(this.group);
    // plain land colour below everything, for tiles that are still loading or cannot be reached
    const g = new THREE.CircleGeometry(300000, 64).rotateX(-PI / 2); this.floor = new THREE.Mesh(g, this.material(null)); this.floor.renderOrder = 50; this.floor.frustumCulled = false; this.group.add(this.floor); this.floor.position.y = height(1e6, 1e6);
    this.roots = []; const a = colOf(FIRST, LON), b = rowOf(FIRST, LAT); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) this.roots.push([FIRST, a + i, b + j]);
  }
  // drawn after everything solid and at the far end of the depth range: only where no 3D is, and sharper tiles cover coarser ones
  material(map) { const m = new THREE.MeshBasicMaterial({ map, color: map ? '#fff' : '#f2efe9', depthWrite: false }); m.onBeforeCompile = s => { s.uniforms.tone = this.tone; s.vertexShader = s.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n gl_Position.z=gl_Position.w;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 tone;').replace('#include <opaque_fragment>', 'outgoingLight=pow(outgoingLight,vec3(1.35))*tone;\n#include <opaque_fragment>').replace('#include <fog_fragment>', 'gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,max(1.-exp(-fogDensity*fogDensity*vFogDepth*vFogDepth),smoothstep(45000.,170000.,vFogDepth)));'); }; m.customProgramCacheKey = () => 'basemap'; return m; }
  tile(z, i, j) {
    const k = `${z}/${i}/${j}`; let t = this.tiles.get(k); if (t) return t; const x0 = X(z, i), x1 = X(z, i + 1), y1 = Y(z, j), y0 = Y(z, j + 1); t = { k, z, i, j, x0, x1, y0, y1, mesh: null, state: 0, used: 0, hidden: false };
    if (z > 11) { const n = max(3, floor((x1 - x0) / 200) + 2); t.hidden = true; for (let a = 0; a < n && t.hidden; a++) for (let b = 0; b < n; b++) if (!this.covered(x0 + (x1 - x0) * a / (n - 1), y0 + (y1 - y0) * b / (n - 1))) { t.hidden = false; break; } }
    t.y = this.height((x0 + x1) / 2, (y0 + y1) / 2); t.box = new THREE.Box3(new THREE.Vector3(x0, t.y - 60, -y1), new THREE.Vector3(x1, t.y + 60, -y0)); this.tiles.set(k, t); return t;
  }
  load(t) { t.state = 1; this.loader.load(TILES(t.z, t.i, t.j), map => { map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = this.anisotropy; const P = [], V = [], I = []; for (let b = 0; b <= SEG; b++) for (let a = 0; a <= SEG; a++) { const x = X(t.z, t.i + a / SEG), y = Y(t.z, t.j + b / SEG); P.push(x, this.height(x, y), -y); V.push(a / SEG, 1 - b / SEG); if (a < SEG && b < SEG) { const p = b * (SEG + 1) + a, q = p + SEG + 1; I.push(p, q, p + 1, p + 1, q, q + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(V, 2)); g.setIndex(I); t.mesh = new THREE.Mesh(g, this.material(map)); t.mesh.renderOrder = 50 + t.z; t.state = 2; this.group.add(t.mesh); }, undefined, () => { t.state = 3; t.again = this.n + 600; }); }
  // pick the tiles for this view: sharp nearby, coarse far away, one coarse level as backdrop; at most six downloads at a time
  step(camera, seen, pixels) {
    this.n++; const c = camera.position, want = [], k = pixels / (2 * tan(camera.fov * PI / 360)), visit = (z, i, j) => { const t = this.tile(z, i, j); if (t.hidden || !seen.intersectsBox(t.box)) return; const d = hypot(max(t.x0 - c.x, 0, c.x - t.x1), max(-t.y1 - c.z, 0, c.z + t.y0), max(1, c.y - t.y)); if (d > 170000) return; t.used = this.n; const split = z < LAST && (t.x1 - t.x0) * k / d > 460; if ((!split || z === 11) && (!t.state || (t.state === 3 && this.n > t.again))) want.push(t); if (split) for (const a of [0, 1]) for (const b of [0, 1]) visit(z + 1, i * 2 + a, j * 2 + b); };
    for (const r of this.roots) visit(...r); let busy = 0; for (const t of this.tiles.values()) { if (t.state === 1) busy++; if (t.mesh) t.mesh.visible = t.used === this.n; } want.sort((a, b) => a.z - b.z); for (const t of want.slice(0, max(0, 6 - busy))) this.load(t);
    if (this.tiles.size > KEEP * 3 || (this.n % 40 === 0 && this.tiles.size > KEEP)) { const old = [...this.tiles.values()].filter(t => t.state !== 1 && t.used < this.n - 30).sort((a, b) => a.used - b.used); for (const t of old.slice(0, this.tiles.size - KEEP)) { if (t.mesh) { this.group.remove(t.mesh); t.mesh.geometry.dispose(); t.mesh.material.map.dispose(); t.mesh.material.dispose(); } this.tiles.delete(t.k); } }
  }
}
