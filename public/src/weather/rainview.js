// Rain on the map: falling drops, wet ground, grey light, its sound, and the Rain panel. rain.js reads the data.
import * as THREE from 'three';
import { EVERY, STALE, word, address, read, at, wetness, gloom } from './rain.js';
import { clamp, max, min, mix } from '../core/maths.js';
const $ = id => document.getElementById(id), TEST = { light: 1.5, heavy: 14 }, BOX = 32, clockOf = t => new Date(t * 1000).toLocaleTimeString('en-US', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' });
export class RainView {
  // places: [{ name, lon, lat, x, z }]; height(x, z); wet: uniform shared by the ground; light(): called when the light must change
  constructor({ scene, places, height, wet, weak, light, said }) {
    Object.assign(this, { places, height, wet, light, said, list: [], asked: -1e12, got: 0, test: null, now: true, mm: 0, dark: 0, shown: 0, told: '' });
    const N = weak ? 6000 : 18000, G = new THREE.BufferGeometry(), P = new Float32Array(N * 12), C = new Float32Array(N * 12), I = new Uint32Array(N * 6); this.n = N;
    for (let i = 0; i < N; i++) { const p = [Math.random(), Math.random(), Math.random()], s = Math.random(); for (let k = 0; k < 4; k++) { P.set(p, i * 12 + k * 3); C.set([k % 2 - .5, k >> 1, s], i * 12 + k * 3); } I.set([0, 1, 2, 2, 1, 3].map(q => q + i * 4), i * 6); }
    G.setAttribute('position', new THREE.BufferAttribute(P, 3)); G.setAttribute('corner', new THREE.BufferAttribute(C, 3)); G.setIndex(new THREE.BufferAttribute(I, 1));
    this.u = { eye: { value: new THREE.Vector3() }, move: { value: new THREE.Vector3() }, tint: { value: new THREE.Color() }, thick: { value: .001 }, wind: { value: 1.6 } };
    // each drop falls through a box that travels with the camera; it is a thin strip turned towards the viewer
    this.drops = new THREE.Mesh(G, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: `attribute vec3 corner; uniform vec3 eye,move; uniform float thick,wind; varying float a; varying float v;
      void main(){ vec3 p=mod(position*${BOX}.+move*(.85+corner.z*.3)-eye,${BOX}.)-${BOX / 2}.; vec3 fall=normalize(vec3(wind,-9.,wind*.4)), side=normalize(cross(fall,p+vec3(.001))); float d=length(p); p+=fall*(corner.y-.5)*(.5+corner.z*.5)+side*corner.x*max(.006,d*thick*1.2); a=smoothstep(${BOX / 2}.,${BOX / 4}.,d)*smoothstep(1.5,5.,d); v=corner.y; gl_Position=projectionMatrix*viewMatrix*vec4(p+eye,1.); }`,
      fragmentShader: 'uniform vec3 tint; varying float a; varying float v; void main(){ gl_FragColor=vec4(tint,a*.42*smoothstep(0.,.5,v)); }' })); this.drops.frustumCulled = false; this.drops.renderOrder = 400; this.drops.visible = false; scene.add(this.drops);
    // from high up: a soft blue patch over each city where it rains
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(.55, '#fffa'); r.addColorStop(1, '#fff0'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); const map = new THREE.CanvasTexture(c), flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.patches = places.map(p => { const m = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map, color: '#5aa2ff', transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, toneMapped: false })); m.position.set(p.x, height(p.x, p.z) + 60, p.z); m.scale.setScalar(p.size); m.renderOrder = 190; m.visible = false; scene.add(m); return m; });
    document.querySelectorAll('[data-rain]').forEach(b => { b.onclick = () => { this.test = TEST[b.dataset.rain] ?? null; this.panel(); }; });
  }
  get live() { return Date.now() - this.got < STALE ? this.list : []; }
  // now: the map shows the present, so live rain counts. Every second or so
  tick(now) {
    this.now = now; const t = Date.now(); if (now && !document.hidden && t - this.asked > EVERY) { this.asked = t; fetch(address(this.places), { referrerPolicy: 'no-referrer' }).then(r => { if (!r.ok) throw r.status; return r.json(); }).then(d => { this.list = read(this.places, d); this.got = Date.now(); this.failed = false; }).catch(() => { this.failed = true; this.asked = t - EVERY + 18e4; }).finally(() => this.panel()); }
    this.panel();
  }
  target(x, z) { if (this.test !== null) return [this.test, this.test]; const L = this.now ? this.live : []; return [at(L, x, z), at(L, x, z, 'before')]; }
  // every frame. up: camera height above the ground; pace: seconds passed, 0 when the map is paused
  step(dt, pace, camera, up, thick) {
    const { x, z } = camera.position, [mm, before] = this.target(x, z), f = 1 - Math.exp(-dt * .9); this.mm = Math.abs(mm - this.mm) < .01 ? mm : mix(this.mm, mm, f); this.wet.value = mix(this.wet.value, wetness(mm, before), f * .6); const high = clamp((up - 2500) / 2500, 0, 1), dark = gloom(this.mm) * (1 - .75 * high); if (Math.abs(dark - this.dark) > .015 || !dark && this.dark) { this.dark = dark; this.light(); }
    const near = this.mm >= .1 && up < 260; this.drops.visible = near; if (near) { const u = this.u, w = 1.2 + min(4, this.mm * .12); u.wind.value = w; u.eye.value.copy(camera.position); u.move.value.x = (u.move.value.x + w * pace) % (BOX * 20); u.move.value.y = (u.move.value.y - 9 * pace) % (BOX * 20); u.move.value.z = (u.move.value.z + w * .4 * pace) % (BOX * 20); u.thick.value = thick; this.drops.geometry.setDrawRange(0, 6 * (this.n * clamp(.1 + this.mm / 16, 0, 1) | 0)); }
    this.patches.forEach((m, i) => { const v = this.test ?? (this.now ? this.live[i]?.mm || 0 : 0); m.material.opacity = v < .1 ? 0 : clamp((up - 8000) / 10000, 0, 1) * clamp(.24 + v / 75, 0, .42); m.visible = m.material.opacity > 0; });
  }
  // a steady hiss, brighter and louder the harder it rains
  sound(audio, on, up) {
    if (!audio) return; if (!this.hiss) { const n = audio.sampleRate * 3, b = audio.createBuffer(1, n, audio.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; const s = audio.createBufferSource(), f = audio.createBiquadFilter(), h = audio.createBiquadFilter(), g = audio.createGain(); s.buffer = b; s.loop = true; f.type = 'lowpass'; h.type = 'highpass'; h.frequency.value = 350; g.gain.value = 0; s.connect(h).connect(f).connect(g).connect(audio.destination); s.start(); this.hiss = { f, g }; }
    const v = on && this.mm >= .1 ? (.008 + .035 * min(1, this.mm / 20)) / (1 + (max(0, up) / 90) ** 2) : 0; this.hiss.g.gain.setTargetAtTime(v, audio.currentTime, .4); this.hiss.f.frequency.setTargetAtTime(1800 + 4200 * min(1, this.mm / 20), audio.currentTime, .5);
  }
  // what the clock says, or '' when it is dry
  words() { return this.test !== null ? `${word(this.test)}, only a test` : this.now && this.mm >= .1 ? word(this.mm) : ''; }
  panel() {
    const L = this.live, wet = L.filter(p => p.mm >= .1).sort((a, b) => b.mm - a.mm), test = this.test !== null; document.querySelectorAll('[data-rain]').forEach(b => b.setAttribute('aria-pressed', (TEST[b.dataset.rain] ?? null) === this.test));
    const head = test ? word(this.test) : !this.now ? 'Rain' : !L.length ? 'Rain' : wet.length ? word(wet[0].mm) : 'No rain', sub = test ? 'as a test' : !this.now ? 'shows when Now is chosen' : !L.length ? this.failed ? 'is not available' : 'is loading' : wet.length ? wet.length === L.length ? L.length > 1 ? 'in all cities' : 'now' : wet.length > 1 ? `in ${wet.length} cities` : `in ${wet[0].name}` : 'now';
    let line; if (test) line = 'This is not the real weather. Choose Live to go back.'; else if (!this.now) line = 'Choose Now for the real rain, or try a test.'; else if (!L.length) line = this.failed ? 'The rain data did not load. The map tries again every few minutes.' : 'Asking for the rain…'; else { const soon = L.filter(p => p.turn && p.mm < .1).sort((a, b) => a.turn - b.turn)[0], ends = wet.length && wet.every(p => p.turn) ? max(...wet.map(p => p.turn)) : 0; line = wet.length ? ends ? `It may stop everywhere by about ${clockOf(ends)}.` : 'Rain may go on for the next 6 hours.' : soon ? `Rain may start at about ${clockOf(soon.turn)} in ${soon.name}.` : 'No rain expected in the next 6 hours.'; }
    const k = [head, sub, line, ...wet.map(p => p.name + p.mm.toFixed(1)), test, this.now].join('|'); if (k === this.told) return; this.told = k; $('rainname').textContent = head; $('rainsub').textContent = sub; $('rainline').textContent = line; $('raining').replaceChildren(...(test || !this.now ? [] : wet).flatMap(p => { const a = document.createElement('span'), b = document.createElement('span'); a.textContent = p.name; b.textContent = `${p.mm.toFixed(1)} mm an hour`; return [a, b]; })); this.said();
  }
}
