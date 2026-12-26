// The stage: renderer, camera, sun, fog and sky.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PI, min } from '../core/common.js';
import { $ } from './page.js';
const V3 = THREE.Vector3;
const renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true, powerPreference: 'high-performance' }); $('view').append(renderer.domElement);
Object.assign(renderer.shadowMap, { enabled: true, type: THREE.PCFShadowMap, autoUpdate: false }); renderer.toneMapping = THREE.ACESFilmicToneMapping;
const gi = renderer.getContext().getExtension('WEBGL_debug_renderer_info'), GPU = gi ? renderer.getContext().getParameter(gi.UNMASKED_RENDERER_WEBGL) : '', WEAK = /Intel|Mali|Adreno|SwiftShader|Basic/i.test(GPU) && !/Arc/i.test(GPU);
const ANISO = min(8, renderer.capabilities.getMaxAnisotropy()), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(42, 1, 1, 400000), controls = new OrbitControls(camera, renderer.domElement);
// left button grabs the map and moves it, right button turns and tilts it, the wheel zooms
controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
Object.assign(controls, { enableDamping: true, dampingFactor: .08, maxPolarAngle: PI / 2 - .01, minDistance: 6, maxDistance: 60000, zoomToCursor: true, screenSpacePanning: false });
const sun = new THREE.DirectionalLight('#fff', 3); sun.castShadow = true; sun.shadow.mapSize.setScalar(WEAK ? 3072 : 4096); sun.shadow.bias = -.0004; const hemi = new THREE.HemisphereLight('#fff', '#888', 1); scene.add(sun, sun.target, hemi); scene.fog = new THREE.FogExp2('#fff', .0002);
// ---------- sky ----------
const skyU = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunC: { value: new THREE.Color() }, sunD: { value: new V3(0, 1, 0) }, cloud: { value: new THREE.Color() }, amt: { value: .5 }, stars: { value: 0 }, time: { value: 0 } };
const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU, vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*vec4(mat3(modelViewMatrix)*position,1.); gl_Position=p.xyww; }',
  fragmentShader: `varying vec3 d; uniform vec3 top,hor,sunC,sunD,cloud; uniform float amt,stars,time;
  float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
  float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*n(p); p=p*2.03+vec2(17.,9.); a*=.5; } return s; }
  void main(){ vec3 v=normalize(d); float y=max(v.y,0.), s=max(dot(v,sunD),0.); vec3 c=mix(hor,top,pow(1.-pow(1.-y,3.),1.2)); c+=sunC*(pow(s,900.)*7.+pow(s,60.)*.22+pow(s,7.)*.14);
  if(v.y>.015){ vec2 u=v.xz/(v.y+.12)*1.5+time*.004; float f=fbm(u), k=smoothstep(.48,.76,f+amt*.12)*smoothstep(.015,.2,v.y); float l=clamp((f-fbm(u+sunD.xz*.16))*2.6+.72,.3,1.25); c=mix(c,cloud*l+sunC*pow(s,12.)*.35,k*amt); vec2 g=floor(v.xz/(v.y+.3)*260.); c+=stars*step(.9975,h(g))*h(g+3.)*(1.-k)*.9; } gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  }` })); sky.frustumCulled = false; sky.renderOrder = -1; scene.add(sky);
export { ANISO, V3, WEAK, camera, controls, hemi, renderer, scene, sky, skyU, sun };
