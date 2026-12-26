// Flood water on the map and the Flood panel. flood.js knows the depths.
import * as THREE from 'three';
import { Flood, AUGUST, LEVELS, SHOWS, levelOf, risk } from './flood.js';
import { at as between } from './rain.js';
import { clamp, hypot, max, round } from '../core/maths.js';
const $ = id => document.getElementById(id), N = 128, STEP = 10, FK = [16, 32], inch = d => `about ${round(d / .0254)} inches (${round(d * 100)} cm)`;
const blank = () => { const t = new THREE.DataTexture(new Uint8Array(1), 1, 1, THREE.RedFormat); t.needsUpdate = true; return t; };
// what the shaders need to know; the ground and the walls use it too
export const FLOODED = { fMap: { value: blank() }, fK: { value: blank() }, fBox: { value: new THREE.Vector4(0, 0, 1, 1) }, fOn: { value: 0 }, fRoot: { value: 0 }, fSee: { value: 0 } };
export const GLSL = `uniform highp sampler2D fMap,fK; uniform highp vec4 fBox; uniform float fOn,fRoot,fSee;
  float flood(highp vec2 p){ if(fOn<=0.) return 0.; highp vec2 u=(vec2(p.x,-p.y)-fBox.xy)/fBox.zw; if(u.x<0.||u.y<0.||u.x>1.||u.y>1.) return 0.; float d=texture(fMap,u).r*12.75; return fOn*(fRoot>.5?texture(fK,u).r*sqrt(d):d); }
  vec3 floodTint(float d){ return d<.5?mix(vec3(.34,.66,.95),vec3(.13,.42,.86),d*2.):d<1.5?mix(vec3(.13,.42,.86),vec3(.05,.2,.6),d-.5):mix(vec3(.05,.2,.6),vec3(.03,.08,.32),clamp(d-1.5,0.,1.)); }`;
export class FloodView {
  // rain(): the list of rain.js, or [] ; changed(): water on the roads is different now
  constructor({ scene, height, wave, sky, rain, names, changed, said, go }) {
    Object.assign(this, { height, rain, names, changed, said, go, pick: 'live', now: true, F: null, on: 0, cx: 1e9, cz: 1e9, mark: null, spots: [], told: '', turn: 0 });
    const P = new Float32Array((N + 1) ** 2 * 3), T = new Float32Array((N + 1) ** 2 * 2), I = new Uint32Array(N * N * 6), Z = new Float32Array(P.length); for (let i = 1; i < Z.length; i += 3) Z[i] = 1; let q = 0; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; I.set([a, b, a + 1, a + 1, b, b + 1], q); q += 6; }
    const g = this.g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.BufferAttribute(T, 2)); g.setAttribute('normal', new THREE.BufferAttribute(Z, 3)); g.setIndex(new THREE.BufferAttribute(I, 1));
    this.mid = { value: new THREE.Vector2() }; const m = new THREE.MeshPhongMaterial({ color: '#4d4838', specular: '#6d7880', shininess: 90, normalMap: wave, normalScale: new THREE.Vector2(.14, .14), transparent: true, depthWrite: false });
    m.onBeforeCompile = s => { Object.assign(s.uniforms, FLOODED, { mid: this.mid, skyC: sky }); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying highp vec2 vW; ${GLSL}`).replace('#include <begin_vertex>', '#include <begin_vertex>\n vW=position.xz; { float d=flood(vW); transformed.y+=d-.35*(1.-smoothstep(0.,.1,d)); }');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying highp vec2 vW; uniform vec2 mid; uniform vec3 skyC; ${GLSL}`).replace('#include <map_fragment>', `float d=flood(vW); diffuseColor.rgb*=mix(1.12,.72,clamp(d,0.,1.)); diffuseColor.a=smoothstep(.03,.11,d)*mix(.72,.94,clamp(d*1.6,0.,1.))*(1.-smoothstep(520.,625.,length(vW-mid))); if(diffuseColor.a<.01) discard;`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
 { float g=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.); totalEmissiveRadiance+=skyC*(.09+.75*g); diffuseColor.a=mix(diffuseColor.a,diffuseColor.a*1.05,g); }`); };
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.renderOrder = 3; this.mesh.visible = false; this.mesh.matrixAutoUpdate = false; scene.add(this.mesh);
    document.querySelectorAll('[data-flood]').forEach(b => { b.onclick = () => this.choose(b.dataset.flood); });
  }
  get shown() { return !!this.F?.A; }
  // the corrected depth for the live estimate, city by city from the last 24 hours of rain
  field(x, z) { return this.pick === 'august' ? AUGUST : between(this.levels || [], x, z, 'k'); }
  async load(year) {
    this.meta ||= fetch('metro/flood/flood.json').then(r => { if (!r.ok) throw r.status; return r.json(); }).then(m => { this.F = new Flood(m); FLOODED.fBox.value.set(m.x0, m.y0, m.w * m.step, m.h * m.step); }); await this.meta; const F = this.F; if (F.maps.has(year)) return;
    const r = await fetch(`metro/flood/${year}.png`); if (!r.ok) throw r.status; const b = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), A = new Uint8Array(F.w * F.h), c = document.createElement('canvas'), n = 256; c.width = F.w; c.height = n; const x = c.getContext('2d', { willReadFrequently: true });
    for (let y = 0; y < F.h; y += n) { x.clearRect(0, 0, F.w, n); x.drawImage(b, 0, -y); const D = x.getImageData(0, 0, F.w, n).data; for (let j = 0; j < n && y + j < F.h; j++) for (let i = 0, o = (F.h - 1 - y - j) * F.w, q = j * F.w * 4; i < F.w; i++) A[o + i] = D[q + i * 4]; } b.close(); F.maps.set(year, A);
  }
  async choose(pick) {
    this.pick = pick; this.mark = null; const mine = ++this.turn, year = pick === 'live' ? (this.now && this.levels?.some(l => l.k) ? 5 : 0) : pick === 'august' ? 5 : +pick; this.busy = !!year && !this.F?.maps.has(year); this.failed = false; this.panel();
    try { if (year) await this.load(year); if (pick === 'august' && !this.reports) this.reports = await fetch('metro/flood/reports.json').then(r => r.json()); } catch { this.failed = mine === this.turn; } if (mine !== this.turn) return; this.busy = false; if (this.failed || !this.F) { this.panel(); if (this.F) this.set(0); return; } this.set(year);
  }
  set(year) {
    const F = this.F, soft = this.pick === 'live' || this.pick === 'august'; F.use(year, year && soft ? (x, z) => this.field(x, z) : null); this.fade = year ? 1 : 0;
    if (year) { const A = F.maps.get(year), t = new THREE.DataTexture(A, F.w, F.h, THREE.RedFormat); Object.assign(t, { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, unpackAlignment: 1, needsUpdate: true }); FLOODED.fMap.value.dispose(); FLOODED.fMap.value = t; FLOODED.fRoot.value = +soft;
      if (soft) { const [a, b] = FK, K = new Uint8Array(a * b); for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) K[j * a + i] = round(this.field(F.x0 + (i + .5) / a * F.w * F.step, -(F.y0 + (j + .5) / b * F.h * F.step)) * 255); const k = new THREE.DataTexture(K, a, b, THREE.RedFormat); Object.assign(k, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, unpackAlignment: 1, needsUpdate: true }); FLOODED.fK.value.dispose(); FLOODED.fK.value = k; } this.on = 0; }
    this.labels(); this.changed(); this.panel();
  }
  // now: the map shows the present. Every second or so
  tick(now) {
    const L = this.rain(), key = now ? L.map(p => round(p.day / 10)).join() : ''; if (key !== this.key || now !== this.now) { this.key = key; this.now = now; this.levels = now ? L.map(p => ({ x: p.x, z: p.z, name: p.name, day: p.day, k: risk(p.day) })) : []; if (this.pick === 'live') { if (this.levels.some(l => l.k) || this.shown) this.choose('live'); } } this.panel();
  }
  step(dt, camera, target, up) {
    const U = FLOODED; this.on = clamp(this.on + (this.fade ? dt / 2.5 : -dt / .6), 0, 1); U.fOn.value = this.on * this.on * (3 - 2 * this.on); U.fSee.value = clamp((up - 900) / 2200, 0, 1); const near = this.mesh.visible = this.on > 0 && this.shown && up < 1500; if (!near) return;
    // the sheet of water lies around the place one looks at, moved along in steps
    const c = camera.position, d = hypot(target.x - c.x, target.z - c.z) || 1, f = Math.min(d, 300) / d, x = c.x + (target.x - c.x) * f, z = c.z + (target.z - c.z) * f; if (hypot(x - this.cx, z - this.cz) < 90) return; this.cx = round(x / STEP) * STEP; this.cz = round(z / STEP) * STEP; this.mid.value.set(this.cx, this.cz);
    const F = this.F, P = this.g.attributes.position, T = this.g.attributes.uv, x0 = F.x0 + (round((this.cx - F.x0) / STEP) - N / 2 + .5) * STEP, z0 = -F.y0 + (round((this.cz + F.y0) / STEP) - N / 2 + .5) * STEP, ux = Math.floor(x0 / 15) * 15, uz = Math.floor(z0 / 15) * 15; for (let j = 0, k = 0; j <= N; j++) for (let i = 0; i <= N; i++, k++) { const X = x0 + i * STEP, Z = z0 + j * STEP; P.setXYZ(k, X, this.height(X, Z) + .02, Z); T.setXY(k, X - ux, Z - uz); } P.needsUpdate = T.needsUpdate = true;
  }
  // a click on the map: how deep is it there?
  click(x, z) { if (!this.shown) return false; this.mark = { x, z }; $('flood').open = true; this.labels(); this.panel(); return true; }
  say(x, z) { const F = this.F, d = F.depth(x, z), raw = F.map(x, z); return d < SHOWS ? 'no water' : F.root ? inch(d) : LEVELS[levelOf(raw)]; }
  labels() {
    for (let i = this.names.length - 1; i >= 0; i--) if (this.names[i].k === 8) this.names.splice(i, 1); if (!this.shown) return; const put = (s, x, z, r) => this.names.push({ s, x, z, h: this.height(x, z) + 7, k: 8, r });
    if (this.pick === 'august') for (const [x, z, , n, day] of this.reports || []) put(`${n} inches reported, Aug ${day}`, x, z, 1500); if (this.mark) put(`Here: ${this.say(this.mark.x, this.mark.z).split(',')[0]}`, this.mark.x, this.mark.z, 2e5);
  }
  words() { return !this.shown ? '' : this.pick === 'live' ? 'Flooding possible' : this.pick === 'august' ? 'Flood like August 2026, a simulation' : `${this.pick}-year flood, a simulation`; }
  panel() {
    const p = this.pick, L = (this.levels || []).filter(l => l.k).sort((a, b) => b.day - a.day), known = this.levels?.length; let head = 'Flood', sub = '', line = '';
    if (p === 'live') { sub = !this.now ? 'shows when Now is chosen' : !known ? 'is waiting for the rain data' : L.length ? `is possible in ${L.length > 1 ? `${L.length} cities` : L[0].name}` : 'not expected now'; line = !this.now ? 'Choose Now for the live estimate, or pick a flood below.' : !known ? '' : L.length ? `Up to ${round(L[0].day)} mm of rain in 24 hours, most in ${L[0].name}. The water shown is an estimate, not a report.` : `At most ${round(max(...this.levels.map(l => l.day)))} mm of rain in the last 24 hours. An estimate from rain, not from reports.`; }
    else if (p === 'august') { sub = 'like August 2026'; line = 'Depths corrected with street reports. Half of the corners tested were within 6 inches. Some streets shown wet may have stayed dry. The labels show what was reported.'; }
    else { sub = `from ${p}-year rain`; line = `A storm with a 1 in ${p} chance each year. NOAH’s notes mention no drains, so real floods can be shallower.`; }
    if (this.busy) line = 'Loading the flood map…'; if (this.failed) line = 'The flood map did not load. Choose it again to retry.'; const here = this.shown ? this.mark ? `Where you clicked: ${this.say(this.mark.x, this.mark.z)}.` : 'Click the map to see how deep it is there.' : '';
    const k = [p, sub, line, here].join('|'); if (k === this.told) return; this.told = k; document.querySelectorAll('[data-flood]').forEach(b => b.setAttribute('aria-pressed', b.dataset.flood === p)); $('floodname').textContent = head; $('floodsub').textContent = sub; $('floodline').textContent = line; $('floodhere').textContent = here; $('floodhere').hidden = !here; $('floodkey').hidden = !this.shown; this.said();
  }
}
