// Building blocks for landmarks. Each city describes its own in cities/<city>/landmarks.js.
// landmark({ at: [x, y] metres on the map, turn: degrees counted from east towards north }, k => { ... }) gives a local frame:
// clear: metres around it kept free of trees; lift: metres above the ground; glow: how brightly it is lit at night.
// +x is the way it faces, y is up from the ground, +z is to its right. k.box, k.cyl and the rest add parts to one mesh.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const { PI, sin, cos, abs, max, min, round } = Math, GLASS = '#1d2b36';
export function landmark({ scene, ground, lit, sky, at, turn = 0, name = '', lift = 0, glow = .16 }, draw) {
  const G = [], M = [new THREE.Matrix4()], c3 = new THREE.Color();
  const add = (g, c, shine = 0) => { if (g.index) g = g.toNonIndexed(); g.deleteAttribute('uv'); g.applyMatrix4(M[M.length - 1]); c3.set(c); const n = g.attributes.position.count, C = new Float32Array(n * 4); for (let i = 0; i < n; i++) C.set([c3.r, c3.g, c3.b, shine], i * 4); g.setAttribute('tone', new THREE.BufferAttribute(C, 4)); G.push(g); return k; };
  const k = {
    GLASS,
    // everything drawn inside f is moved and turned (degrees)
    move(x, y, z, turn, f) { const m = new THREE.Matrix4().makeRotationY(turn * PI / 180).setPosition(x, y, z).premultiply(M[M.length - 1]); M.push(m); f(); M.pop(); return k; },
    tilt(x, y, z, a, f) { const m = new THREE.Matrix4().makeRotationZ(a * PI / 180).setPosition(x, y, z).premultiply(M[M.length - 1]); M.push(m); f(); M.pop(); return k; },
    // l along x, h up, w along z; y is the underside
    box: (l, h, w, x, y, z, c, shine) => add(new THREE.BoxGeometry(l, h, w).translate(x, y + h / 2, z), c, shine),
    cyl: (r0, r1, h, x, y, z, c, n = 24, shine) => add(new THREE.CylinderGeometry(r1, r0, h, n).rotateY(PI / n).translate(x, y + h / 2, z), c, shine),
    cone: (r, h, x, y, z, c, n = 16) => add(new THREE.ConeGeometry(r, h, n).rotateY(PI / n).translate(x, y + h / 2, z), c),
    dome: (r, h, x, y, z, c, n = 32, shine) => add(new THREE.SphereGeometry(1, n, max(6, n >> 1), 0, 2 * PI, 0, PI / 2).scale(r, h, r).translate(x, y, z), c, shine),
    ball: (r, x, y, z, c, n = 20, sy = 1, sx = 1, sz = 1) => add(new THREE.SphereGeometry(r, n, max(6, n >> 1)).scale(sx, sy, sz).translate(x, y, z), c),
    // a shape turned around: points [radius, height]
    lathe: (P, x, y, z, c, n = 28, shine) => add(new THREE.LatheGeometry(P.map(p => new THREE.Vector2(...p)), n).translate(x, y, z), c, shine),
    // a rod from one point to another
    rod(a, b, r, c, n = 6, r2 = r) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(r2, r, d.length(), n); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2); return add(g, c); },
    // any outline [x, z], raised by h
    slab(P, h, y, c, shine) { const s = new THREE.Shape(P.map(([x, z]) => new THREE.Vector2(x, -z))); return add(new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 24 }).rotateX(-PI / 2).translate(0, y, 0), c, shine); },
    // an outline seen from the front [z, y], thickness t along x; holes are outlines too
    front(P, t, x, c, holes = []) { const s = new THREE.Shape(P.map(([z, y]) => new THREE.Vector2(z, y))); for (const h of holes) s.holes.push(new THREE.Path(h.map(([z, y]) => new THREE.Vector2(z, y)))); return add(new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false }).rotateY(-PI / 2).scale(1, 1, 1).translate(x + t / 2, 0, 0), c); },
    // a roof with its ridge along x
    gable(l, h, w, x, y, z, c, over = .4) { const a = l / 2, b = w / 2 + over, V = [-a, 0, -b, a, 0, -b, a, h, 0, -a, h, 0, -a, 0, b, a, 0, b], I = [0, 3, 2, 0, 2, 1, 4, 5, 2, 4, 2, 3, 0, 4, 3, 1, 2, 5, 0, 1, 5, 0, 5, 4]; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); g.setIndex(I); const n = g.toNonIndexed(); n.computeVertexNormals(); return add(n.translate(x, y, z), c); },
    // windows on the four sides of a box, or on the sides named: f front, b back, l left, r right
    windows({ l, w, x = 0, z = 0, y, h, rows = 1, step = 3.6, cols = 0, ww = 1.4, wh = h / rows * .62, arch = false, sides = 'fblr', c = GLASS, frame = null }) {
      const V = [], F = [], one = (px, pz, dx, dz, py) => { const n = arch ? 6 : 0, H = arch ? wh - ww / 2 : wh, put = (L, e, W, hh) => { const q = (s, v) => L.push(px + dx * s - dz * e, py + v, pz + dz * s + dx * e), a = W / 2; q(-a, 0); q(-a, hh); q(a, hh); q(-a, 0); q(a, hh); q(a, 0); for (let i = 0; i < n; i++) { const u = PI * i / n, v = PI * (i + 1) / n; q(0, hh); q(cos(v) * a, hh + sin(v) * a); q(cos(u) * a, hh + sin(u) * a); } }; if (frame) put(F, .05, ww + .5, H + .2); put(V, .1, ww, H); };
      for (const [s, len, off, dx, dz] of [['f', w, l / 2, 0, 1], ['b', w, -l / 2, 0, -1], ['l', l, -w / 2, 1, 0], ['r', l, w / 2, -1, 0]]) { if (!sides.includes(s)) continue; const n = cols || max(1, round((len - 1) / step)); for (let i = 0; i < n; i++) for (let r = 0; r < rows; r++) { const t = ((i + .5) / n - .5) * len, py = y + h * (r + .5) / rows - wh / 2; dz ? one(x + off, z + t, 0, -dz, py) : one(x + t, z + off, -dx, 0, py); } }
      const mk = (L, col, sh) => { if (!L.length) return; for (let i = 0; i < L.length; i += 9) { } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(L, 3)); g.computeVertexNormals(); add(g, col, sh); }; mk(F, frame, 0); mk(V, c, 1); return k; },
    // evenly spaced columns with a base and a head, along z
    columns(n, width, r, h, x, y, c, z = 0) { for (let i = 0; i < n; i++) { const q = z + (n > 1 ? (i / (n - 1) - .5) * width : 0); k.cyl(r, r * .85, h, x, y, q, c, 14); k.box(r * 2.5, .5, r * 2.5, x, y, q, c); k.box(r * 2.4, .6, r * 2.4, x, y + h - .6, q, c); } return k; },
    // a standing figure, height h
    figure(h, x, y, z, c, { arms = 0, robe = true } = {}) { const s = h / 1.8; k.lathe(robe ? [[.34 * s, 0], [.3 * s, .3 * s], [.24 * s, .9 * s], [.27 * s, 1.3 * s], [.12 * s, 1.5 * s], [0, 1.52 * s]] : [[.2 * s, 0], [.19 * s, .8 * s], [.26 * s, 1.3 * s], [.1 * s, 1.5 * s], [0, 1.52 * s]], x, y, z, c, 12); k.ball(.13 * s, x, y + 1.63 * s, z, c, 10, 1.2); for (const q of [-1, 1]) k.rod([x, y + 1.36 * s, z + q * .24 * s], [x + .12 * s, y + (1.36 + arms) * s - (arms ? 0 : .6 * s), z + q * (arms ? .75 : .34) * s], .07 * s, c, 6, .045 * s); return k; },
    cross(h, x, y, z, c, t = .18) { return k.box(t, h, t, x, y, z, c), k.box(t, t, h * .6, x, y + h * .62, z, c); },
    // steps all the way round
    steps(l, w, n, rise, y, c, grow = .4) { for (let i = 0; i < n; i++) k.box(l + (n - i) * grow * 2, rise, w + (n - i) * grow * 2, 0, y + i * rise, 0, c); return k; },
  };
  draw(k); const g = mergeGeometries(G), m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  // stone and paint are lit from below at night, windows glow, and glass mirrors the sky by day
  m.onBeforeCompile = s => { s.uniforms.lit = lit; s.uniforms.skyC = sky; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 tone; varying vec4 vTone; varying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vTone=tone; vAt=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vTone; varying vec3 vAt; uniform float lit; uniform vec3 skyC;').replace('#include <color_fragment>', 'diffuseColor.rgb=vTone.rgb;').replace('#include <emissivemap_fragment>', `float on=step(.45,fract(sin(dot(floor(vAt/vec3(3.4)),vec3(12.99,78.23,37.72)))*43758.5)); totalEmissiveRadiance+=vTone.a>.5?lit*on*vec3(1.,.72,.4)*.55:vTone.rgb*vec3(1.,.8,.55)*lit*${glow.toFixed(2)};`)
      .replace('#include <opaque_fragment>', 'if(vTone.a>.5){ vec3 V=normalize(vViewPosition), up=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz); float f=pow(1.-clamp(abs(dot(V,normal)),0.,1.),3.), u=smoothstep(-.15,.7,dot(reflect(-V,normal),up)); outgoingLight=mix(outgoingLight,skyC*1.1,min(.8,(.22+f*.7)*u)); }\n#include <opaque_fragment>'); };
  const q = new THREE.Mesh(g, m); q.name = name; q.castShadow = q.receiveShadow = true; const [x, y] = at; q.position.set(x, ground(x, -y) + lift, -y); q.rotation.y = turn * PI / 180; q.updateMatrixWorld(); scene.add(q); return q;
}
