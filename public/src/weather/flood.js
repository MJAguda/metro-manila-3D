// How deep the water stands, from UP NOAH's flood maps (noah.up.edu.ph, ODC-ODbL; made ready by tools/flood.py). No drawing here.
// NOAH's maps count no drains, so real floods were shallower. AUGUST is measured: water at street corners reported in August 2026
// was about .39 times the square root of the depth on the 5-year map (tools/check_flood.py; half of the corners are within 6 inches).
import { clamp, floor, max, min, mix, sqrt } from '../core/maths.js';
export const AUGUST = .39, SHOWS = .06, LIGHT = .33, HEAVY = .66; // metres: seen as water; too deep for cars (13 inches, half a tire); for everyone (26 inches), as the MMDA reports it
// Live estimate from the rain of the last 24 hours (mm). Days with reported floods in August 2026 had 108 mm or more in the same
// weather model, days without a report found had 44 or less. In between is a guess
export const risk = mm => mm < 50 ? 0 : AUGUST * clamp(.4 + .6 * (mm - 50) / 50, 0, 1);
export class Flood {
  constructor(meta) { Object.assign(this, meta, { maps: new Map(), A: null, root: false, factor: null, version: 0 }); }
  // bytes: rows from south to north, depth in steps of 5 cm. factor(x, z): only for the shallower, corrected depths
  use(year, factor = null) { this.A = year ? this.maps.get(year) : null; this.year = year; this.root = !!factor; this.factor = factor; this.version++; }
  // metres on NOAH's map, between its 10 m points
  map(x, z) { const A = this.A, { w, h, step } = this; if (!A) return 0; const u = (x - this.x0) / step - .5, v = (-z - this.y0) / step - .5, i = floor(u), j = floor(v); if (i < 0 || j < 0 || i > w - 2 || j > h - 2) return 0; const k = j * w + i, f = u - i, g = v - j; return mix(mix(A[k], A[k + 1], f), mix(A[k + w], A[k + w + 1], f), g) * this.unit; }
  depth(x, z) { const d = this.map(x, z); return !d ? 0 : this.root ? this.factor(x, z) * sqrt(d) : d; }
  // water over a road surface at height y where the ground is g: bridges and flyovers stay dry
  over(x, y, z, g) { const d = this.depth(x, z); return d < SHOWS ? 0 : max(0, min(d, g + d - y)); }
  // water a driver meets on a road. One wet spot of 10 m is not counted on a longer road: often a creek that passes under it
  road(e, at, ground) { if (e.wetAt === this.version) return e.wet; e.wetAt = this.version; if (!this.A) return e.wet = 0; let a = 0, b = 0; const o = {}, n = max(1, Math.ceil(e.T / 10)); for (let i = 0; i <= n; i++) { at(e, e.T * i / n, e.o, o); const d = this.over(o.x, o.y, o.z, ground(o.x, o.z)); if (d > a) { b = a; a = d; } else if (d > b) b = d; } return e.wet = e.T > 30 ? b : a; }
}
export const tooDeep = (k, d) => d >= (k === 'bus' || k === 'truck' || k === 'jeepney' ? HEAVY : LIGHT);
export const LEVELS = ['dry', 'up to 0.5 m, below the knee', '0.5 to 1.5 m, knee to neck', 'over 1.5 m, above the neck'], levelOf = d => d < SHOWS ? 0 : d <= .5 ? 1 : d <= 1.5 ? 2 : 3;
