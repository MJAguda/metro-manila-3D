// Shows TomTom's live traffic: coloured roads from afar, a coloured strip on the asphalt closer by, signs for closures and
// accidents, and a panel with the state of the whole metro. live.js reads the data. The key is on the server (serve.py), or a
// visitor types their own (ownkey.js); without either, only the box to type one appears.
import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { Live, readTile, readIncidents, tilesAt } from './live.js';
import * as own from './ownkey.js';
import { hypot, max, round } from '../core/maths.js';
// share of the clear-road speed: colour, line width in pixels
const STATE = [['Moving freely', .85, '#2f9e63', 1.8], ['A little slow', .65, '#e8b02c', 2.4], ['Slow', .4, '#e4632b', 3.2], ['Jammed', -1, '#a3161c', 4.2], ['Closed', null, '#30343a', 3.4]];
const FRESH = 18e4, stateOf = (share, closed) => closed ? 4 : STATE.findIndex(s => share >= s[1]), $ = id => document.getElementById(id), MARKS = new Set([1, 3, 7, 8, 9, 11, 14]);
export class LiveMap {
  constructor({ scene, flow, height, covered, box, names, visit, radius, changed }) {
    Object.assign(this, { flow, height, covered, box, names, visit, radius, changed, on: false, show: true, live: new Live(), asked: new Map(), busy: 0, incidents: [], signs: [], incAt: -1e9, stop: 0, group: new THREE.Group(), last: 0, drawn: -1, far: new THREE.Group(), stripAt: '' });
    scene.add(this.group); this.group.add(this.far); this.wire = STATE.map(([, , color, linewidth]) => new LineMaterial({ color, linewidth, depthTest: false, depthWrite: false, transparent: true, opacity: .92, toneMapped: false })); this.lines = [];
    this.strip = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .5, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, side: THREE.DoubleSide })); this.strip.frustumCulled = false; this.strip.renderOrder = 1; this.group.add(this.strip);
    const [x0, y0, x1, y1] = box; this.metro = tilesAt((x0 + x1) / 2, -(y0 + y1) / 2, max(x1 - x0, y1 - y0) / 2, 12).filter(t => this.touches(t));
    this.key = ''; this.turn = 0; fetch('live/status').then(r => r.ok ? r.json() : {}).catch(() => ({})).then(s => { if (s.on) return this.switch(true); $('own').hidden = false; this.key = own.saved(); this.switch(!!this.key); });
    $('ownform').onsubmit = e => { e.preventDefault(); this.try($('ownkey').value.trim()); }; $('ownoff').onclick = () => { own.forget(); this.off('Your key was removed from this browser.'); };
    $('jam').onclick = () => { this.show = !this.show; $('jam').setAttribute('aria-pressed', this.show); this.stripAt = ''; };
  }
  switch(on) { this.on = on; for (const id of ['live', 'jam', 'ttcr']) $(id).hidden = !on; if (on) $('fleet').open = false; $('ownform').hidden = !!this.key; $('ownoff').hidden = !this.key; $('ownname').textContent = this.key ? 'Your TomTom key' : 'Live traffic'; $('ownis').textContent = this.key ? 'in use' : 'with your own key'; }
  off(why) { // back to typical traffic; answers still on their way are ignored
    this.turn++; this.key = ''; this.busy = 0; this.asking = false; this.asked.clear(); this.incAt = -1e9; this.stop = 0; for (const k of [...this.live.sets.keys()]) this.live.drop(k); this.incidents = []; this.signs = []; this.sync([]); this.shown = null; this.stale = false; this.stripAt = ''; for (const l of this.lines) { this.far.remove(l); l.geometry.dispose(); } this.lines = []; this.flow.live = null; this.group.visible = false; this.switch(false); $('ownsaid').textContent = why; this.changed();
  }
  async try(key) { // one request tells whether TomTom takes the key; only then is it kept
    if (!key) { $('ownsaid').textContent = 'Paste your key first.'; return; } if (!/^[\w-]{16,64}$/.test(key)) { $('ownsaid').textContent = 'That does not look like a TomTom key. Copy it again, without spaces.'; return; }
    $('ownsaid').textContent = 'Asking TomTom…'; let r; try { r = await own.ask('tile', own.tileAt(key, 'relative', this.metro[0])); } catch { $('ownsaid').textContent = 'TomTom could not be reached. Check your connection, and the key.'; return; }
    if (!r.ok) { $('ownsaid').textContent = r.status === 429 ? 'The free allowance for today is used up. Try again tomorrow.' : [400, 401, 403].includes(r.status) ? 'TomTom refused this key. Check it in your TomTom dashboard.' : 'TomTom did not answer. Try again in a minute.'; return; }
    $('ownkey').value = ''; const kept = own.keep(key); this.key = key; this.turn++; this.switch(true); $('own').open = !kept; $('live').open = true; $('ownsaid').textContent = kept ? 'Your key is saved in this browser.' : 'Your key works, but this browser does not save it. It is gone after a reload.';
  }
  get(kind, q) { return kind === 'incidents' ? this.key ? own.ask('incidents', own.incidentsAt(this.key)) : fetch('live/incidents') : this.key ? own.ask('tile', own.tileAt(this.key, kind, q)) : fetch(`live/tile?type=${kind}&z=${q[0]}&x=${q[1]}&y=${q[2]}`); }
  touches([z, i, j]) { const n = 2 ** z, X = a => ((i + a) / n * 360 - 180 - 121.04) * 107757, Y = b => (Math.atan(Math.sinh(Math.PI * (1 - 2 * (j + b) / n))) * 180 / Math.PI - 14.57) * 110631; for (let a = 0; a < 12; a++) for (let b = 0; b < 12; b++) if (this.covered(X((a + .5) / 12), Y((b + .5) / 12))) return true; return false; }
  get ready() { return this.on && this.live.sets.size > 0; }
  // ask for what is missing or older than 3 minutes, six at a time; roads near the camera first
  fetch(x, z, near) {
    const t = Date.now(), turn = this.turn; if (t < this.stop) return; const want = []; if (near) for (const q of tilesAt(x, z, this.radius, 13)) want.push(['absolute', q], ['relative', q]); for (const q of this.metro) want.push(['relative', q], ['absolute', q]);
    if (t - this.incAt > 12e5 && !this.asking) { this.asking = true; this.get('incidents').then(r => r.ok ? r.json() : null).then(d => { if (turn !== this.turn) return; this.asking = false; this.incAt = d ? t : t - 9e5; if (d) this.told(readIncidents(d)); }).catch(() => { if (turn !== this.turn) return; this.asking = false; this.incAt = t - 9e5; }); }
    for (const [kind, q] of want) { const k = kind + q.join('/'), a = this.asked.get(k); if (this.busy > 5) break; if (a && t - a < (q[0] === 12 ? FRESH * 5 / 3 : FRESH)) continue; /* the whole metro every 5 minutes */ this.busy++; this.asked.set(k, t);
      this.get(kind, q).then(async r => { if (turn !== this.turn) return; if (!r.ok) { if (this.key && [401, 403].includes(r.status)) { this.off('TomTom no longer accepts your key. Paste it again, or a new one.'); $('own').open = true; return; } if (r.status === 429) this.stop = Date.now() + 6e5; throw r.status; } const body = await r.arrayBuffer(); if (turn !== this.turn) return; this.live.put((q[0] === 12 ? 'far' : 'near') + k, q[0] === 12 ? kind === 'relative' ? 'far' : 'farkmh' : kind, readTile(body, q), t); if (q[0] === 12) this.stale = true; }).catch(() => { if (turn === this.turn) this.asked.set(k, Date.now() - FRESH + 3e4); }).finally(() => { if (turn === this.turn) this.busy--; }); }
    for (const [k, S] of this.live.sets) if (S.time && t - S.time > 9e5) { this.live.drop(k); if (S.kind === 'far') this.stale = true; } // old news is no news
  }
  told(L) { this.incidents = L.filter(i => this.covered(i.at[0], -i.at[1])); this.live.put('closures', 'closed', this.incidents.filter(i => i.kind === 8).map(i => ({ value: 0, P: i.P }))); this.stale = true; this.signs = this.incidents.filter(i => MARKS.has(i.kind)).map(i => ({ s: i.what, x: i.at[0], z: i.at[1], h: this.height(i.at[0], i.at[1]) + 9, k: 6, r: 5200, i })); }
  sync(signs) { for (let i = this.names.length - 1; i >= 0; i--) if (this.names[i].k === 6) this.names.splice(i, 1); this.names.push(...signs); }
  // every second or so. up: height above the ground
  step({ x, z, up, now }) {
    const use = this.on && now; this.group.visible = use && this.show; const signs = use && this.show ? this.signs : []; if (signs !== this.shown && (signs.length || this.shown?.length)) { this.shown = signs; this.sync(signs); }
    if (!this.on) return; if (!now) { this.flow.live = null; $('flow').textContent = 'Live traffic'; $('flowsaid').textContent = 'shows when Now is chosen'; $('state').hidden = true; return; } $('state').hidden = false;
    if (!document.hidden) this.fetch(x, z, up < this.radius * 1.4); const L = this.live; this.flow.live = L.sets.size ? e => L.of(e) : null; if (this.flow.live && this.flow.whole) for (const e of this.flow.active) if (L.of(e) && !e.thick && !e.fresh) { e.thick = true; if (e.lv.share < .65) this.flow.thicken(e); }
    if (this.stale && !this.busy) { this.stale = false; this.wide(); this.panel(); this.changed(); }
    const high = up > this.radius * .8; this.far.visible = high; this.strip.visible = !high && up > 45; if (this.strip.visible && this.show) this.paint();
  }
  wide() { // the whole metro as lines, the worst state on top
    for (const l of this.lines) { this.far.remove(l); l.geometry.dispose(); } this.lines = []; const B = STATE.map(() => []); this.km = [0, 0, 0, 0, 0]; let a = 0, b = 0;
    for (const S of this.live.sets.values()) if (S.kind === 'far' || S.kind === 'closed') for (const s of S.lines) { const q = stateOf(s.value, s.closed || S.kind === 'closed'); for (let i = 1; i < s.P.length; i++) { const p = s.P[i - 1], r = s.P[i], X = (p[0] + r[0]) / 2, Z = (p[1] + r[1]) / 2; if (!this.covered(X, -Z)) continue; const l = hypot(r[0] - p[0], r[1] - p[1]) / 1000; this.km[q] += l; if (q < 4) { a += l * s.value; b += l; } B[q].push(p[0], this.height(p[0], p[1]) + 4, p[1], r[0], this.height(r[0], r[1]) + 4, r[1]); } }
    B.forEach((P, i) => { if (!P.length) return; const l = new LineSegments2(new LineSegmentsGeometry().setPositions(P), this.wire[i]); l.frustumCulled = false; l.renderOrder = 200 + i; this.far.add(l); this.lines.push(l); }); this.share = b ? a / b : null;
  }
  paint() { // strips over the lanes of the roads around the camera
    const A = this.flow.active, k = `${this.live.version}|${A.length}|${A[0]?.id}|${A[A.length - 1]?.id}`; if (k === this.stripAt) return; this.stripAt = k; const V = [], C = [], I = [], c = new THREE.Color();
    for (const e of A) { const q = e.lv; if (!q || e.c === 4) continue; c.set(STATE[stateOf(q.share, q.closed)][2]); const N = this.flow.sides(e), w = e.L * 3.35 / 2 - .25; e.P.forEach((p, i) => { for (const o of [e.o - w, e.o + w]) { V.push(p[0] + N[i][0] * o, p[1] + .1, p[2] + N[i][1] * o); C.push(c.r, c.g, c.b); } if (i) { const n = V.length / 3; I.push(n - 4, n - 3, n - 2, n - 2, n - 3, n - 1); } }); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); this.strip.geometry.dispose(); this.strip.geometry = g;
  }
  panel() {
    if (this.share === null || this.share === undefined) return; const p = round(this.share * 100), all = this.km.reduce((a, b) => a + b, 0) || 1; $('flow').textContent = p > 92 ? 'Light traffic' : p > 82 ? 'Moderate traffic' : p > 70 ? 'Heavy traffic' : 'Very heavy traffic'; $('flowsaid').textContent = `now, ${p}% of clear-road speed`;
    $('mix').replaceChildren(...STATE.map(([name, , col], i) => { const d = document.createElement('div'), s = document.createElement('i'), t = document.createElement('span'), v = document.createElement('span'); s.style.background = col; t.textContent = name; v.textContent = i < 4 ? `${round(this.km[i] / all * 100)}%` : `${this.km[i] < 10 ? this.km[i].toFixed(1) : round(this.km[i])} km`; d.append(s, t, v); return d; }));
    const jams = this.incidents.filter(i => i.kind === 6).sort((a, b) => b.delay - a.delay).slice(0, 4), other = this.incidents.filter(i => MARKS.has(i.kind) && i.kind !== 8).slice(0, 2);
    $('trouble').replaceChildren(...[...other, ...jams].map(i => { const b = document.createElement('button'), t = document.createElement('b'), s = document.createElement('span'); t.textContent = i.kind === 6 ? `${max(1, round(i.delay / 60))} min delay` : i.what; s.textContent = i.from && i.to && i.from !== i.to ? `${i.from} to ${i.to}` : i.from || i.to || i.note; b.title = s.textContent; b.append(t, s); b.onclick = () => this.visit(i.at[0], i.at[1]); return b; }));
    const n = this.incidents.length, c = this.incidents.filter(i => i.kind === 8).length; $('told').textContent = n ? `${n} reports in the metro, ${c} of them closed roads. Click one to go there.` : 'No incidents reported.';
  }
}
