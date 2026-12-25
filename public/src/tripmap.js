// The Trip time panel, the route on the map, and the list of slowest main roads. trip.js does the thinking.
import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { Roads } from './trip.js';
const $ = id => document.getElementById(id), mins = s => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; }, fold = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export class TripMap {
  // names: places to search; live(): TomTom's data or null; go(x, z): fly there; frame(points): show all of them
  constructor({ scene, height, names, live, level, go, frame }) {
    Object.assign(this, { height, names, live, level, go, frame, roads: null, ends: [null, null], pick: -1, group: new THREE.Group(), lines: [] }); scene.add(this.group); this.fields = [$('from'), $('to')];
    this.wire = [new LineMaterial({ color: '#ffffff', linewidth: 9, depthTest: false, depthWrite: false, transparent: true, toneMapped: false }), new LineMaterial({ color: '#1f6fe0', linewidth: 5.5, depthTest: false, depthWrite: false, transparent: true, toneMapped: false })];
    this.fields.forEach((q, i) => { const box = $(i ? 'tohits' : 'fromhits'); let L = [], sel = 0; const take = n => { box.hidden = true; q.blur(); this.set(i, n.s, n.x, n.z); if (!this.ends[1 - i]) this.fields[1 - i].focus(); }, show = () => { box.replaceChildren(...L.map((n, j) => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'option'); b.setAttribute('aria-selected', j === sel); b.textContent = n.s; b.onpointerdown = e => { e.preventDefault(); take(n); }; return b; })); box.hidden = !L.length; };
      q.oninput = () => { const s = fold(q.value.trim()); sel = 0; L = s.length < 2 ? [] : this.names.filter(n => n.k < 6 && fold(n.s).includes(s)).sort((a, b) => fold(b.s).startsWith(s) - fold(a.s).startsWith(s) || a.s.length - b.s.length).slice(0, 6); show(); };
      q.onfocus = () => { this.pick = i; this.hint(); this.load(); q.select(); }; q.onblur = () => setTimeout(() => { box.hidden = true; }, 150);
      q.onkeydown = e => { if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && L.length) { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : L.length - 1)) % L.length; show(); } else if (e.key === 'Enter' && L[sel]) take(L[sel]); else if (e.key === 'Escape') { this.pick = -1; this.hint(); q.blur(); } }; });
    $('swap').onclick = () => { const [a, b] = this.ends; this.ends = [b, a]; this.fields.forEach((q, i) => { q.value = this.ends[i]?.s || ''; }); this.work(); }; $('wipe').onclick = () => { this.ends = [null, null]; this.fields.forEach(q => { q.value = ''; }); this.pick = -1; this.work(); this.hint(); };
    $('trip').ontoggle = () => { if ($('trip').open) this.load(); else { this.pick = -1; } this.hint(); this.group.visible = $('trip').open; this.pins(); };
  }
  hint() { $('said').textContent = this.failed ? 'The road map could not be loaded. Reload the page to try again.' : this.pick >= 0 ? `Type a place, or click the map to set where the trip ${this.pick ? 'ends' : 'starts'}.` : this.ends[0] && this.ends[1] ? '' : 'Choose where the trip starts and ends.'; }
  load() { return this.loading ||= fetch('cities/graph.json').then(r => { if (!r.ok) throw r.status; return r.json(); }).then(D => { this.roads = new Roads(D); }).catch(() => { this.failed = true; this.hint(); }); }
  // the map was clicked while a field waits for a place
  click(x, z) { if (this.pick < 0 || !$('trip').open) return false; let n = null, m = 260; for (const q of this.names) { if (q.k === 5 || q.k > 5) continue; const d = hypot2(q.x - x, q.z - z) * (q.k === 4 ? 1.3 : 1); if (d < m) { m = d; n = q; } } const i = this.pick; this.set(i, n ? `Near ${n.s}` : 'Point on the map', x, z); if (!this.ends[1 - i]) { this.pick = 1 - i; this.hint(); } return true; }
  set(i, s, x, z) { this.ends[i] = { s, x, z }; this.fields[i].value = s; this.pick = -1; this.hint(); this.work(true); }
  async work(look) {
    this.clean(); const [a, b] = this.ends; this.pins(); $('took').hidden = true; $('wipe').hidden = $('swap').hidden = !a && !b; if (!a || !b) return; $('said').textContent = 'Finding the quickest way…'; await this.load(); if (!this.roads || this.ends[0] !== a || this.ends[1] !== b) return; await new Promise(r => setTimeout(r, 20));
    const G = this.roads, L = this.live(); G.live = L; G.level = this.level(); const r = G.route([a.x, a.z], [b.x, b.z]); this.at = Date.now(); if (!r || !r.P.length) { $('said').textContent = r ? 'These two places are next to each other.' : 'No way by car was found between these places.'; return; }
    $('took').hidden = false; $('time').textContent = mins(r.now); const more = Math.round(r.now / 60) - Math.round(r.clear / 60); $('clear').textContent = `${mins(r.clear)} on clear roads${more > 0 ? `, so ${more} min lost to traffic` : ''}`; $('via').textContent = `${(r.dist / 1000).toFixed(1)} km${r.via.length ? ` by ${r.via.join(', ')}` : ''}${r.toll ? '. Uses an expressway, where tolls may apply' : ''}.`;
    $('said').textContent = L ? `Live speeds on ${Math.round(r.known * 100)}% of the way, the rest is estimated.` : 'Estimated from the usual traffic at this hour, not live.';
    const S = [], h = p => this.height(p[0], p[1]) + 6; for (let i = 1; i < r.P.length; i++) S.push(r.P[i - 1][0], h(r.P[i - 1]), r.P[i - 1][1], r.P[i][0], h(r.P[i]), r.P[i][1]); this.wire.forEach((m, i) => { const l = new LineSegments2(new LineSegmentsGeometry().setPositions(S), m); l.frustumCulled = false; l.renderOrder = 300 + i; this.group.add(l); this.lines.push(l); }); if (look) this.frame(r.P);
  }
  clean() { for (const l of this.lines) { this.group.remove(l); l.geometry.dispose(); } this.lines = []; }
  pins() { for (let i = this.names.length - 1; i >= 0; i--) if (this.names[i].k === 7) this.names.splice(i, 1); if ($('trip').open) this.ends.forEach((q, i) => { if (q) this.names.push({ s: `${i ? 'To' : 'From'}: ${q.s}`, x: q.x, z: q.z, h: this.height(q.x, q.z) + 8, k: 7, r: 2e5 }); }); }
  refresh() { if ($('trip').open && this.lines.length && Date.now() - this.at > 6e4) this.work(); }
  // slowest main roads; asked for again when new speeds have come in
  async slow() {
    const L = this.live(); $('roads').hidden = !L; if (!L || !$('roads').open) return; await this.load(); const G = this.roads; if (!G || this.ranked === L.version) return; this.ranked = L.version; G.live = L; const R = G.slowest(8);
    $('ranks').replaceChildren(...R.map(g => { const b = document.createElement('button'), n = document.createElement('span'), v = document.createElement('b'), i = document.createElement('i'); i.style.background = g.share >= .85 ? '#2f9e63' : g.share >= .65 ? '#e8b02c' : g.share >= .4 ? '#e4632b' : '#a3161c'; n.textContent = g.name; v.textContent = `${Math.round(g.kmh)} km/h`; b.title = `${g.km.toFixed(1)} km, ${Math.round(g.share * 100)}% of clear-road speed`; b.append(i, n, v); if (g.at) b.onclick = () => this.go(...g.at); else b.disabled = true; return b; })); $('ranked').textContent = R.length ? 'Average over the whole road, both directions. Click one to see its worst stretch.' : 'Waiting for live speeds.';
  }
}
const hypot2 = Math.hypot;
