// Exterior world: treadmill landscape generated in chunks along the line.
// Frame: rail top of our track at y=0, our track at z=0, travel direction +X, left side = -Z.
import * as THREE from 'three';
import { bendPatch } from './bend.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from './tex.js';
import { REGIONS, isSingle } from './data.js';
import { makePerson } from './people.js';

const std = o => new THREE.MeshStandardMaterial(o);
// The ground texture (snow above all) is a fine pattern: scrolling past quickly it crawls and flickers. So with speed the
// ground colour is read from a blurry mip level and its bumps fade, and it settles to a calm even surface at speed.
const GBL = { value: 0 };
function groundBlur(sh) {
  sh.uniforms.uBl = GBL;
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uBl;')
    .replace('#include <map_fragment>', '#include <map_fragment>\n#ifdef USE_MAP\n  diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(map, vMapUv, 8.0).rgb * diffuse, uBl);\n#endif');
}
const C = 200;                 // chunk length (m)
const SUB = 25;                // track sub-segment length
const NEIGH = -4.1;            // neighbour track z
const GROUND_Y = -1.25;

// ---------------- helpers ----------------
function hash(...a) { let h = 2166136261; for (const v of a) { h ^= (v * 73856093) | 0; h = Math.imul(h, 16777619); h ^= h >>> 13; } return (h >>> 0) / 4294967296; }
function colorize(geo, col) { const c = new THREE.Color(col), n = geo.attributes.position.count, arr = new Float32Array(n * 3); for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; } geo.setAttribute('color', new THREE.BufferAttribute(arr, 3)); return geo; }
function jitter(geo, amt, seed = 1) { const p = geo.attributes.position, r = T.rng(seed); const map = new Map(); for (let i = 0; i < p.count; i++) { const k = p.getX(i).toFixed(3) + p.getY(i).toFixed(3) + p.getZ(i).toFixed(3); if (!map.has(k)) map.set(k, [(r() - .5) * amt, (r() - .5) * amt, (r() - .5) * amt]); const j = map.get(k); p.setXYZ(i, p.getX(i) + j[0], p.getY(i) + j[1], p.getZ(i) + j[2]); } geo.computeVertexNormals(); return geo; }
function prep(geo) { geo.deleteAttribute('uv'); return geo; }
const merge = (list) => mergeGeometries(list.map(g => g.index ? g.toNonIndexed() : g), false);

const BIG = /Москва|Петербург|Тверь|Новгород|Екатеринбург|Новосибирск|Омск|Красноярск|Иркутск|Хабаровск|Владивосток|Пермь|Ярославль|Вологда|Архангельск|Мурманск|Петрозаводск|Воронеж|Ростов|Краснодар|Сочи|Смоленск|Тюмень|Чита|Улан-Удэ|Владимир|Киров|Тула|Орёл|Курск|Белгород|Липецк|Рязань|Самара|Казань|Харбин|Муданьцзян/;

// ---------------- templates (unit height ~1) ----------------
function treeTemplates(season) {
  const W = season === 'winter', A = season === 'autumn';
  const leaf = W ? null : A ? ['#c9a12a', '#d9822b', '#b7c23a'] : season === 'spring' ? ['#8fbf4a'] : ['#6f9a3a'];
  const t = {};
  // birch
  {
    const trunk = new THREE.CylinderGeometry(.012, .028, .92, 7, 3); trunk.translate(0, .46, 0);
    const br = []; if (W) for (let i = 0; i < 9; i++) { const b = new THREE.CylinderGeometry(.003, .008, .3, 4); b.translate(0, .15, 0); b.rotateZ((i % 2 ? 1 : -1) * (.5 + (i % 3) * .2)); b.rotateY(i * 2.1); b.translate(0, .45 + i * .045, 0); br.push(b); }
    const can = []; if (!W) for (let i = 0; i < 6; i++) { const s = new THREE.IcosahedronGeometry(.13 + (i % 3) * .03, 1); jitter(s, .05, i + 3); s.scale(1, 1.25, 1); s.translate(Math.sin(i * 2.4) * .09, .52 + i * .075, Math.cos(i * 2.4) * .09); can.push(s); }
    t.birch = { trunk: br.length ? merge([trunk, ...br]) : trunk, canopy: can.length ? merge(can) : null, bark: 'birch', leaf: leaf ? leaf : null };
  }
  // pine
  {
    const trunk = new THREE.CylinderGeometry(.012, .026, .86, 7, 2); trunk.translate(0, .43, 0);
    const can = []; for (let i = 0; i < 5; i++) { const s = new THREE.IcosahedronGeometry(.11 + (i % 2) * .03, 1); jitter(s, .05, i + 11); s.scale(1.25, .55, 1.25); s.translate(Math.sin(i * 2.2) * .07, .72 + i * .055, Math.cos(i * 2.2) * .07); can.push(s); }
    t.pine = { trunk, canopy: merge(can), bark: 'pine', leaf: ['#3f5f2a'] };
  }
  // spruce (layered cones)
  {
    const trunk = new THREE.CylinderGeometry(.008, .02, .3, 6); trunk.translate(0, .15, 0);
    const can = []; for (let i = 0; i < 7; i++) { const r = .2 * (1 - i / 8) + .03, h = .26; const c = new THREE.ConeGeometry(r, h, 9, 2); jitter(c, .025, i + 21); c.translate(0, .14 + i * .12 + h / 2, 0); can.push(c); }
    const g = merge(can);
    if (W) { const p = g.attributes.position, n = g.attributes.normal, col = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const s = n.getY(i) > .35 ? 1 : 0; const c = s ? [.92, .95, 1] : [.18, .28, .2]; col.set(c, i * 3); } g.setAttribute('color', new THREE.BufferAttribute(col, 3)); }
    t.spruce = { trunk, canopy: g, bark: 'pine', leaf: ['#2c4a2c'], vcol: W };
  }
  // poplar
  {
    const trunk = new THREE.CylinderGeometry(.01, .02, .35, 6); trunk.translate(0, .17, 0);
    const can = []; if (!W) for (let i = 0; i < 4; i++) { const s = new THREE.IcosahedronGeometry(.12, 1); jitter(s, .04, i + 31); s.scale(1, 2.2, 1); s.translate(Math.sin(i * 1.7) * .04, .45 + i * .12, Math.cos(i * 1.7) * .04); can.push(s); }
    else for (let i = 0; i < 10; i++) { const b = new THREE.CylinderGeometry(.003, .007, .5, 4); b.translate(0, .25, 0); b.rotateZ(.15 + (i % 3) * .05); b.rotateY(i * 1.9); b.translate(0, .3, 0); can.push(b); }
    t.poplar = { trunk, canopy: merge(can), bark: 'pine', leaf: W ? ['#4a3a2e'] : A ? ['#c9b02a'] : ['#5f8a34'] };
  }
  // cypress
  {
    const trunk = new THREE.CylinderGeometry(.01, .02, .2, 6); trunk.translate(0, .1, 0);
    const c = new THREE.ConeGeometry(.12, .95, 10, 4); jitter(c, .03, 41); c.translate(0, .58, 0);
    const s = new THREE.SphereGeometry(.12, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2); s.translate(0, .11, 0);
    t.cypress = { trunk, canopy: merge([c, s]), bark: 'pine', leaf: ['#2a4a2a'] };
  }
  // bush
  { const s = new THREE.IcosahedronGeometry(.5, 1); jitter(s, .25, 51); s.scale(1, .65, 1); s.translate(0, .25, 0); t.bush = { trunk: null, canopy: s, leaf: W ? ['#5a4a3e'] : A ? ['#a8662a'] : ['#557f34'] }; }
  return t;
}

function houseGeos() {
  // izba: walls 6 x 2.8 x 4.5, gable roof
  const walls = new THREE.BoxGeometry(6, 2.8, 4.5); walls.translate(0, 1.4, 0);
  const plinth = new THREE.BoxGeometry(6.2, .4, 4.7); plinth.translate(0, .2, 0);
  const roofShape = new THREE.Shape(); roofShape.moveTo(-2.65, 0); roofShape.lineTo(0, 2.1); roofShape.lineTo(2.65, 0); roofShape.lineTo(-2.65, 0);
  const roof = new THREE.ExtrudeGeometry(roofShape, { depth: 6.8, bevelEnabled: false }); roof.translate(0, 0, -3.4); roof.rotateY(Math.PI / 2); roof.translate(0, 2.8, 0);
  const gable = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-2.25, 0), new THREE.Vector2(0, 1.75), new THREE.Vector2(2.25, 0)]), { depth: 6.02, bevelEnabled: false }); gable.translate(0, 0, -3.01); gable.rotateY(Math.PI / 2); gable.translate(0, 2.8, 0);
  const trims = []; for (const x of [-1.8, 0, 1.8]) { const f = new THREE.BoxGeometry(.9, 1.15, .08); f.translate(x, 1.55, 2.27); trims.push(f); const top = new THREE.BoxGeometry(1.1, .2, .1); top.translate(x, 2.2, 2.28); trims.push(top); }
  const glass = []; for (const x of [-1.8, 0, 1.8]) { const gl = new THREE.PlaneGeometry(.7, .95); gl.translate(x, 1.55, 2.32); glass.push(gl); }
  const chim = new THREE.BoxGeometry(.45, 1.4, .45); chim.translate(1.2, 4.0, -.4);
  return { walls: merge([walls, gable]), plinth, roof, trim: merge(trims), glass: merge(glass), chim };
}
function blockGeo(floors = 5) { const h = floors * 3, b = new THREE.BoxGeometry(60, h, 12); b.translate(0, h / 2, 0); const uv = b.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * floors / 5); return b; }
function blockTex(night) {
  const c = T.canvas(512, 256), g = c.getContext('2d'); g.fillStyle = '#c9c4b8'; g.fillRect(0, 0, 512, 256);
  const r = T.rng(night ? 77 : 78);
  for (let fl = 0; fl < 5; fl++) for (let w = 0; w < 24; w++) { const x = 8 + w * 21, y = 14 + fl * 48; const lit = night && r() < .45; g.fillStyle = lit ? (r() < .5 ? '#ffd58a' : '#fff1c8') : '#2f3a44'; g.fillRect(x, y, 13, 22); g.fillStyle = '#e8e4dc'; g.fillRect(x - 1, y + 22, 15, 3); }
  for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(60,60,60,.08)'; g.fillRect(i * 85, 0, 2, 256); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function mastGeo() {
  const pole = new THREE.CylinderGeometry(.13, .19, 9.5, 10); pole.translate(0, 4.75 - 1.1, 0);
  const arm1 = new THREE.CylinderGeometry(.035, .035, 3.6, 6); arm1.rotateX(Math.PI / 2); arm1.translate(0, 6.6, -1.8);
  const arm2 = new THREE.CylinderGeometry(.03, .03, 3.9, 6); arm2.rotateX(Math.PI / 2 - .25); arm2.translate(0, 7.2, -1.8);
  const ins = []; for (const [y, z] of [[6.6, -.25], [7.6, -.25]]) { const i = new THREE.CylinderGeometry(.07, .07, .4, 8); i.rotateX(Math.PI / 2); i.translate(0, y, z); ins.push(i); }
  return { pole, arms: merge([arm1, arm2]), ins: merge(ins) };
}
function telPoleGeo() { const p = new THREE.CylinderGeometry(.09, .12, 7.5, 7); p.translate(0, 3.75 - 1.25, 0); const a = new THREE.BoxGeometry(.1, .1, 1.6); a.translate(0, 5.9, 0); const b = new THREE.BoxGeometry(.1, .1, 1.2); b.translate(0, 5.4, 0); return merge([p, a, b]); }

// ---------------- world ----------------

// ---------------- small countryside props: vertex-coloured merged meshes, one draw call each ----------------
const PC = (geo, col) => colorize(prep(geo), col);
const BX = (w, h, d, x, y, z, col) => PC(new THREE.BoxGeometry(w, h, d).translate(x, y, z), col);
function beam(a, b, th, col) { const d = new THREE.Vector3().subVectors(b, a), len = d.length(), g = new THREE.BoxGeometry(th, len, th); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); return PC(g, col); }
const PROP = {};
function propGeo(key) {
  if (PROP[key]) return PROP[key];
  const L = [], V = (x, y, z) => new THREE.Vector3(x, y, z);
  const [kind, variant] = key.split(':');
  if (kind === 'cow') {
    const [c1, c2] = variant === '0' ? ['#6b4228', '#efe8dc'] : variant === '1' ? ['#1d1c1b', '#f1efe9'] : ['#a2683c', '#a2683c'];
    L.push(BX(1.7, .82, .66, 0, 1.08, 0, c1), BX(.6, .5, .68, .35, 1.12, 0, c2), BX(.5, .44, .4, 1.05, .72, 0, c2), BX(.3, .26, .34, 1.32, .58, 0, '#d9a8a0'));
    for (const [x, z] of [[.68, .22], [.68, -.22], [-.68, .22], [-.68, -.22]]) L.push(BX(.15, .78, .15, x, .39, z, c1));
    L.push(BX(.06, .2, .06, 1.02, .98, .16, '#e8e0c8'), BX(.06, .2, .06, 1.02, .98, -.16, '#e8e0c8'), BX(.05, .7, .05, -.88, .95, 0, c1), BX(.3, .16, .28, .3, .62, 0, '#e3b2a8'));
  } else if (kind === 'stog') {
    const c = ['#a8884a', '#9c7c40', '#b39557'][+variant];
    L.push(PC(new THREE.CylinderGeometry(1.9, 2.2, 1.6, 12).translate(0, .8, 0), c), PC(new THREE.ConeGeometry(2.05, 3.8, 12).translate(0, 3.5, 0), c), BX(.08, 1.6, .08, 0, 5.6, 0, '#5a4630'));
  } else if (kind === 'well') {
    L.push(BX(1.2, .85, 1.2, 0, .43, 0, '#6b4f33'), BX(.9, .05, .9, 0, .87, 0, '#2a2420'), BX(.12, 1.9, .12, .56, 1.3, 0, '#5a4430'), BX(.12, 1.9, .12, -.56, 1.3, 0, '#5a4430'), PC(new THREE.CylinderGeometry(.09, .09, 1.2, 8).rotateZ(Math.PI / 2).translate(0, 1.6, 0), '#4a3a2a'));
    for (const sd of [-1, 1]) { const r = new THREE.BoxGeometry(1.5, .06, .78); r.rotateX(sd * .62); r.translate(0, 2.33, sd * .3); L.push(PC(r, '#7a3b2a')); }
  } else if (kind === 'wood') {
    L.push(BX(2.6, 1.1, .75, 0, .55, 0, '#7a5a3a'));
    for (let i = 0; i < 9; i++) L.push(PC(new THREE.CylinderGeometry(.1, .1, .78, 6).rotateX(Math.PI / 2).translate(-1.15 + i * .29, .2 + (i % 3) * .33, .02), '#b48a5c'));
    const r = new THREE.BoxGeometry(2.9, .05, 1.0); r.rotateX(-.25); r.translate(0, 1.25, 0); L.push(PC(r, '#4d4f50'));
  } else if (kind === 'garden') {
    const green = variant === '1';
    for (let i = 0; i < 7; i++) { L.push(BX(9, .16, .55, 0, .08, -3 + i * .95, '#4a3828')); if (green) L.push(BX(8.4, .26, .3, 0, .27, -3 + i * .95, i % 3 ? '#4f7d32' : '#6c8f3a')); }
  } else if (kind === 'lada') {
    const c = ['#e9e6de', '#8a1f1f', '#d8c9a0', '#2f5a3a', '#3a4f7a', '#bfc3c6'][+variant];
    L.push(BX(4.0, .62, 1.6, 0, .6, 0, c), BX(2.0, .52, 1.44, -.25, 1.16, 0, '#2a3238'), BX(2.0, .07, 1.46, -.25, 1.45, 0, c), BX(.08, .3, 1.5, 2.02, .56, 0, '#b8bcbf'), BX(.08, .3, 1.5, -2.02, .56, 0, '#b8bcbf'), BX(.05, .14, .3, 2.03, .72, .55, '#fff6d0'), BX(.05, .14, .3, 2.03, .72, -.55, '#fff6d0'));
    for (const [x, z] of [[1.3, .78], [1.3, -.78], [-1.3, .78], [-1.3, -.78]]) L.push(PC(new THREE.CylinderGeometry(.31, .31, .2, 12).rotateX(Math.PI / 2).translate(x, .31, z), '#1b1b1b'));
  } else if (kind === 'garages') {
    const R = T.rng(+variant + 7);
    for (let i = 0; i < 9; i++) {
      const x = -13 + i * 3.25, c = ['#7d5a44', '#5f6a6e', '#8a4a32', '#6e6650', '#4f5f4c', '#8c7f6a'][(R() * 6) | 0], d = ['#4a3a30', '#3d4a52', '#6e2f22', '#2f4a3a', '#5a5030'][(R() * 5) | 0];
      L.push(BX(3.2, 2.4 + R() * .2, 6, x, 1.2, 0, c), BX(2.7, 2.05, .06, x, 1.05, 3.02, d), BX(3.3, .12, 6.5, x, 2.5, .1, '#2b2b2b'));
    }
  } else if (kind === 'wtower') {
    L.push(PC(new THREE.CylinderGeometry(1.7, 2.3, 15, 14).translate(0, 7.5, 0), '#8e4a36'), PC(new THREE.CylinderGeometry(3.6, 3.0, 3.6, 16).translate(0, 16.8, 0), '#7c8286'), PC(new THREE.ConeGeometry(3.8, 1.8, 16).translate(0, 19.5, 0), '#5d6266'));
    for (let i = 0; i < 4; i++) L.push(BX(.4, .7, .1, Math.cos(i * 1.57) * 2.0, 6 + i * 2.5, Math.sin(i * 1.57) * 2.0, '#2a2622'));
  } else if (kind === 'chimney') {
    for (let i = 0; i < 8; i++) L.push(PC(new THREE.CylinderGeometry(1.75 - (i + 1) * .12, 1.75 - i * .12, 7.5, 16).translate(0, 3.75 + i * 7.5, 0), i % 2 ? '#e8e2da' : '#b8342c'));
    L.push(BX(14, 9, 22, -10, 4.5, 0, '#8a8478'), BX(14.4, .5, 22.4, -10, 9.2, 0, '#4a4a4a'));
  } else if (kind === 'pylon') {
    const col = '#8f979d', H = 29, base = 3.1, top = .85;
    const legs = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
    for (const [a, b] of legs) L.push(beam(V(a * base, 0, b * base), V(a * top, H, b * top), .22, col));
    for (let k = 0; k < 6; k++) {                       // lattice: rings + cross braces on the four faces
      const y0 = k * H / 6, y1 = (k + 1) * H / 6, w0 = base + (top - base) * y0 / H, w1 = base + (top - base) * y1 / H;
      for (const [a, b, c, d] of [[1, 1, 1, -1], [-1, 1, -1, -1], [1, 1, -1, 1], [1, -1, -1, -1]]) {
        L.push(beam(V(a * w0, y0, b * w0), V(c * w1, y1, d * w1), .09, col), beam(V(c * w0, y0, d * w0), V(a * w1, y1, b * w1), .09, col));
        if (k) L.push(beam(V(a * w0, y0, b * w0), V(c * w0, y0, d * w0), .1, col));
      }
    }
    L.push(BX(.4, .45, 13.5, 0, 23.6, 0, col), BX(.4, .45, 8.6, 0, 27.6, 0, col), beam(V(0, H, 0), V(0, H + 2.2, 0), .2, col));
    for (const [y, z] of [[23.4, 6.3], [23.4, -6.3], [27.4, 3.9], [27.4, -3.9]]) L.push(PC(new THREE.CylinderGeometry(.11, .11, 1.1, 6).translate(0, y - .55, z), '#3a4a5a'));
  }
  return (PROP[key] = merge(L));
}
const PYLON_WIRES = [[22.3, 6.3], [22.3, -6.3], [26.3, 3.9], [26.3, -3.9], [31.0, 0]];

export class World {
  constructor(scene, renderer) {
    this.scene = scene; this.renderer = renderer;
    this.movers = new THREE.Group(); scene.add(this.movers);
    this.origin = 0; this.dist = 0; this.chunks = new Map(); this.far = new Map();
    this.season = 'summer'; this.single = false; this.route = null; this.events = []; this.seed = 1;
    this.mats = {}; this.inst = {}; this.time = 0;
    this.buildStatic();
  }

  // ---------- static (follows the camera) ----------
  buildStatic() {
    const gPack = T.ground('summer');
    this.groundMat = std({ map: gPack.map, normalMap: gPack.normalMap, roughness: .95, normalScale: new THREE.Vector2(.8, .8) });
    this.groundMat.onBeforeCompile = (sh) => {
      bendPatch(sh);
      sh.uniforms.uOff = this.groundOff = { value: 0 };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWp = (modelMatrix * vec4(transformed,1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vWp; uniform float uOff;
        float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}`)
        .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 q = vec2(vWp.x + uOff, vWp.z);
        float m = n2(q*.012)*.6 + n2(q*.045)*.3 + n2(q*.2)*.1;
        diffuseColor.rgb *= mix(.78 + m*.42, .99, uBl);`);
      groundBlur(sh);
    };
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), this.groundMat);
    ground.rotation.x = -Math.PI / 2; ground.position.y = GROUND_Y - .02; ground.receiveShadow = true; this.scene.add(ground); this.ground = ground;
    this.groundMat.map.repeat.set(9000 / 22, 9000 / 22); this.groundMat.normalMap.repeat.copy(this.groundMat.map.repeat);

    // rails of both tracks: continuous long meshes (uniform along X)
    const railShape = new THREE.Shape([[-.036, 0], [.036, 0], [.036, .012], [.008, .03], [.008, .14], [.036, .15], [.036, .18], [-.036, .18], [-.036, .15], [-.008, .14], [-.008, .03], [-.036, .012]].map(([a, b]) => new THREE.Vector2(a, b)));
    const rg = new THREE.ExtrudeGeometry(railShape, { depth: 2400, bevelEnabled: false }); rg.translate(0, -.18, -1200); rg.rotateY(Math.PI / 2);
    this.railMat = std({ color: '#6b6058', metalness: .7, roughness: .45 });
    this.railHead = std({ color: '#d8d8d8', metalness: 1, roughness: .18 });
    this.rails = new THREE.Group(); this.scene.add(this.rails);
    this.railNeigh = [];
    for (const z of [-.76, .76, NEIGH - .76, NEIGH + .76]) { const m = new THREE.Mesh(rg, this.railMat); m.position.z = z; m.receiveShadow = true; this.rails.add(m); const h = new THREE.Mesh(new THREE.BoxGeometry(2400, .004, .07), this.railHead); h.position.set(0, .001, z); this.rails.add(h); if (z < -2) this.railNeigh.push(m, h); }

    // contact wires (continuous)
    const wireMat = new THREE.LineBasicMaterial({ color: '#2a2a2a', transparent: true, opacity: .85 });
    this.wireMat = wireMat;
    const wg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-1200, 0, 0), new THREE.Vector3(1200, 0, 0)]);
    this.contact = new THREE.Group(); this.scene.add(this.contact);
    this.wireNeigh = [];
    for (const [z, y] of [[0, 5.75], [NEIGH, 5.75]]) { const l = new THREE.Line(wg, wireMat); l.position.set(0, y, z); this.contact.add(l); if (z) this.wireNeigh.push(l); }

    // materials for chunks
    const bed = T.trackBed(), grav = T.gravel();
    const ballastMat = std({ map: bed.map, normalMap: bed.normalMap, roughness: .95 });
    const gravMat = std({ map: grav.map, normalMap: grav.normalMap, roughness: .95 });
    const slopeMat = std({ map: gPack.map, normalMap: gPack.normalMap, roughness: .95, color: '#d8d8d0' });
    slopeMat.onBeforeCompile = sh => { bendPatch(sh); groundBlur(sh); };
    this.mats.bed = ballastMat; this.mats.grav = gravMat; this.mats.slope = slopeMat;
    const cc = T.concrete(); this.mats.concrete = std({ map: cc.map, normalMap: cc.normalMap, roughness: .9 });
    const asp = T.asphalt(); this.mats.asphalt = std({ map: asp.map, normalMap: asp.normalMap, roughness: .9 });
    this.mats.steel = std({ color: '#5b6a5c', metalness: .6, roughness: .55 });
    this.mats.steelGrey = std({ color: '#7d8489', metalness: .6, roughness: .5 });
    this.mats.water = std({ color: '#3d5f70', roughness: .08, metalness: .1, normalMap: T.water().normalMap, normalScale: new THREE.Vector2(.6, .6) });
    this.mats.mast = std({ map: cc.map, color: '#b5b3ab', roughness: .85 });
    this.mats.wood = std({ color: '#5a4a3a', roughness: .9 });
    this.mats.white = std({ color: '#efefea', roughness: .6 });
    this.mats.red = std({ color: '#c81e1e', roughness: .5 });
    this.mats.dark = std({ color: '#1b1d20', roughness: .5 });
    this.mats.glass = std({ color: '#1f2b33', roughness: .1, metalness: .3 });
    this.mats.lampOn = std({ color: '#111', emissive: '#ffd98a', emissiveIntensity: 3 });
    this.mats.green = std({ color: '#062', emissive: '#22ff66', emissiveIntensity: 2.5 });
    this.mats.redLamp = std({ color: '#300', emissive: '#ff2020', emissiveIntensity: 0 });
    this.mats.blockDay = std({ map: blockTex(false), roughness: .85 });
    this.mats.blockNight = std({ map: blockTex(false), emissiveMap: blockTex(true), emissive: '#ffffff', emissiveIntensity: 0, roughness: .85 });
    this.mats.tunnel = std({ map: cc.map, normalMap: cc.normalMap, color: '#77746c', roughness: .95, side: THREE.DoubleSide });
    this.mats.rock = (() => { const r = T.rock(); return std({ map: r.map, normalMap: r.normalMap, roughness: .95 }); })();
    this.mats.vcol = std({ vertexColors: true, roughness: .95 });
    this.mats.vcolFlat = std({ vertexColors: true, roughness: .95, flatShading: true });
    this.mats.platform = std({ map: cc.map, normalMap: cc.normalMap, color: '#a8a59c', roughness: .9 });
    this.mats.yellow = std({ color: '#e0b72a', roughness: .6 });
    // night lamp glow: soft pool on the platform + halo around the lamp head
    const rad = (() => { const c = T.canvas(128, 128), g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,214,150,1)'); gr.addColorStop(.35, 'rgba(255,190,110,.45)'); gr.addColorStop(1, 'rgba(255,170,90,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
    this.mats.pool = new THREE.MeshBasicMaterial({ map: rad, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    this.mats.halo = new THREE.SpriteMaterial({ map: rad, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });

    this.mast = mastGeo(); this.telPole = telPoleGeo(); this.house = houseGeos(); this.block = blockGeo(5); this.blockGeos = [blockGeo(5), blockGeo(9), blockGeo(12), blockGeo(16)];
    this.kmTexCache = new Map();
    this.setSeason('summer');
  }

  setSeason(season, soil = '#5d7a3a') {
    if (this.season === season && this.soil === soil && this.trees) return;
    this.season = season; this.soil = soil;
    const gp = T.ground(season, soil);
    for (const m of [this.groundMat, this.mats.slope]) { const rep = m.map ? m.map.repeat.clone() : new THREE.Vector2(1, 1); m.map = gp.map.clone(); m.normalMap = gp.normalMap.clone(); m.map.repeat.copy(rep); m.normalMap.repeat.copy(rep); m.map.needsUpdate = m.normalMap.needsUpdate = true; m.needsUpdate = true; }
    this.trees = treeTemplates(season);
    const bark = { birch: T.birchBark(), pine: T.pineBark() };
    this.treeMats = {};
    for (const [k, t] of Object.entries(this.trees)) {
      const tm = t.trunk ? std({ map: bark[t.bark].map, normalMap: bark[t.bark].normalMap, roughness: .9 }) : null;
      const fol = T.foliage(t.vcol ? '#ffffff' : '#d4dccb', 256, k === 'spruce' || k === 'pine' || k === 'cypress');
      const cm = t.canopy ? std({ map: t.vcol ? null : fol.map, normalMap: fol.normalMap, roughness: .92, vertexColors: !!t.vcol, color: '#ffffff' }) : null;
      this.treeMats[k] = { tm, cm };
    }
    // reset chunks so new season content is generated
    for (const k of [...this.chunks.keys()]) this.dropChunk(k);
    for (const k of [...this.far.keys()]) { this.movers.remove(this.far.get(k)); this.far.delete(k); }
    this.rebuildInstances();
  }

  setRoute(route, seed) { this.route = route; this.seed = seed; this.single = !!(route && route.line && isSingle(route.line.id)); for (const m of [...this.railNeigh, ...this.wireNeigh]) m.visible = !this.single; for (const k of [...this.chunks.keys()]) this.dropChunk(k); for (const k of [...this.far.keys()]) { this.movers.remove(this.far.get(k)); this.far.delete(k); } this.events = this.planEvents(route); this.rebuildInstances(); }

  // ---------- events along the route (km based, relative to departure in metres) ----------
  planEvents(r) {
    const ev = []; if (!r) return ev;
    const rnd = T.rng((this.seed * 7919) >>> 0), Lm = r.km * 1000;
    const busy = (x, w) => ev.some(e => x + w > e.x0 - 150 && x - w < e.x1 + 150);
    // stations
    r.pts.forEach((p, i) => { const x = p.km * 1000; const big = BIG.test(p.st.name); let hh = 7; for (const ch of p.st.name) hh = (hh * 31 + ch.charCodeAt(0)) >>> 0; ev.push({ type: 'station', x0: x - 160, x1: x + 160, x, st: p.st, big, np: p.st.loop ? 0 : big ? 2 : (hh % 100 < 50 ? 1 : 0), stop: i === 0 || i === r.pts.length - 1 || p.stop, end: i === 0 ? 'start' : i === r.pts.length - 1 ? 'end' : '' }); });
    // big river bridges (real ones near these stations) + random rivers
    const bigRivers = { 'Тверь': 'Волга', 'Ярославль': 'Волга', 'Пермь II': 'Кама', 'Новосибирск': 'Обь', 'Красноярск': 'Енисей', 'Хабаровск': 'Амур', 'Ростов-Главный': 'Дон', 'Нижний Новгород': 'Ока', 'Омск': 'Иртыш', 'Тюмень': 'Тура', 'Смоленск': 'Днепр', 'Рязань-1': 'Ока', 'Вологда': 'Вологда', 'Архангельск': 'Северная Двина', 'Уссурийск': 'Раздольная' };
    r.pts.forEach(p => { const rv = bigRivers[p.st.name]; if (rv) { let x = p.km * 1000 + (p.km * 1000 > 3000 ? -2600 : 2600); if (x > 400 && x < Lm - 400 && !busy(x, 400)) ev.push({ type: 'bridge', x0: x - 400, x1: x + 400, x, river: rv, big: true }); } });
    for (let x = 2500; x < Lm - 2500; x += 9000 + rnd() * 16000) { const w = 40 + rnd() * 90; if (!busy(x, w)) ev.push({ type: 'bridge', x0: x - w, x1: x + w, x }); }
    // tunnels (coast / baikal / urals)
    for (let x = 3000; x < Lm - 3000; x += 2500 + rnd() * 6000) {
      const reg = this.regionAt(x / 1000); const p = reg.tunnels ? .7 : reg.hills > 300 ? .25 : reg.hills > 200 ? .08 : 0;
      if (rnd() < p) { const w = 150 + rnd() * 450; if (!busy(x, w)) ev.push({ type: 'tunnel', x0: x - w, x1: x + w, x }); }
    }
    // level crossings
    for (let x = 1800; x < Lm - 1200; x += 2500 + rnd() * 7000) { if (!busy(x, 30)) ev.push({ type: 'crossing', x0: x - 20, x1: x + 20, x, side: rnd() < .5 ? -1 : 1 }); }
    ev.sort((a, b) => a.x0 - b.x0); return ev;
  }
  regionAt(km) {
    const r = this.route; if (!r) return REGIONS.central;
    const p = r.pts; let a = p[0], b = p[p.length - 1];
    for (let i = 0; i < p.length - 1; i++) if (km <= p[i + 1].km) { a = p[i]; b = p[i + 1]; break; }
    const f = (km - a.km) / Math.max(1e-6, b.km - a.km);
    return REGIONS[hash(Math.floor(km * 2), this.seed) < f ? b.st.region : a.st.region] || REGIONS.central;
  }
  eventsIn(x0, x1) { return this.events.filter(e => e.x1 > x0 && e.x0 < x1); }
  eventAt(x) { for (const e of this.events) if (x >= e.x0 && x <= e.x1) return e; return null; }

  // ---------- chunk management ----------
  update(dt, dist, speed, info = {}) {
    this.time += dt; this.dist = dist;
    const k0 = Math.floor((dist - 500) / C), k1 = Math.floor((dist + 1700) / C);
    let changed = false;
    for (const k of [...this.chunks.keys()]) if (k < k0 || k > k1) { this.dropChunk(k); changed = true; }
    for (let k = k0; k <= k1; k++) if (!this.chunks.has(k)) { this.makeChunk(k); changed = true; }
    // far scenery (2 km tiles)
    const f0 = Math.floor((dist - 6000) / 2000), f1 = Math.floor((dist + 9000) / 2000);
    for (const k of [...this.far.keys()]) if (k < f0 || k > f1) { this.movers.remove(this.far.get(k)); this.far.get(k).traverse(o => o.geometry && o.geometry.dispose()); this.far.delete(k); }
    for (let k = f0; k <= f1; k++) if (!this.far.has(k)) { const g = this.makeFar(k); this.far.set(k, g); this.movers.add(g); }
    if (Math.abs(dist - this.origin) > 3000) { this.rebase(dist); changed = true; }
    if (changed) this.rebuildInstances();
    this.movers.position.x = this.origin - dist;
    // ground/tex scroll
    if (this.groundOff) this.groundOff.value = dist % 100000;
    const off = (dist / 22) % 1; this.groundMat.map.offset.x = off; this.groundMat.normalMap.offset.x = off;
    // calm the ground down as the speed goes up (about 30 m/s = 110 km/h and more: fully)
    GBL.value += (Math.max(0, Math.min(1, (speed - 8) / 22)) - GBL.value) * Math.min(1, dt * 2);
    const nk = .8 * (1 - .9 * GBL.value); this.groundMat.normalScale.set(nk, nk); this.mats.slope.normalScale.set(nk, nk);
    this.mats.water.normalMap.offset.set(this.time * .02, this.time * .013);
    // dynamic objects (oncoming trains etc.)
    if (this.dynamic) this.dynamic.forEach(d => d.update && d.update(dt, dist, speed));
    // blinking crossing lights
    const bl = (this.time * 1.6) % 1 < .5;
    this.mats.redLamp.emissiveIntensity = info.crossingNear ? (bl ? 4 : .2) : .1;
  }
  rebase(dist) {
    const shift = dist - this.origin; this.origin = dist;
    for (const ch of this.chunks.values()) ch.group.position.x -= shift;
    for (const g of this.far.values()) g.position.x -= shift;
  }
  dropChunk(k) { const ch = this.chunks.get(k); if (!ch) return; this.movers.remove(ch.group); ch.group.traverse(o => { if (o.geometry && o.userData.own) o.geometry.dispose(); }); this.chunks.delete(k); }

  makeChunk(k) {
    const x0 = k * C, km = x0 / 1000, reg = this.regionAt(km), R = T.rng((k * 2654435761 ^ this.seed) >>> 0);
    const group = new THREE.Group(); group.position.x = x0 - this.origin; this.movers.add(group);
    const ch = { k, x0, group, trees: [], masts: [], tel: [], houses: [], blocks: [], reg };
    this.chunks.set(k, ch);
    const evs = this.eventsIn(x0, x0 + C);
    const profAt = (x) => { const e = this.eventAt(x); return e ? e : null; };
    // ---- track bed sub-segments ----
    const bedGeos = [], gravGeos = [], slopeGeos = [];
    for (let s = 0; s < C; s += SUB) {
      const xs = x0 + s, e = profAt(xs + SUB / 2);
      if (e && e.type === 'bridge') continue;
      if (e && e.type === 'tunnel') continue;
      const isLoop = !!(e && e.type === 'station' && e.st.loop), isSt = !!(e && e.type === 'station') && !isLoop, one = this.single && !isSt && !isLoop;     // one = open single-track line
      // ballast tops (sleepers) for both tracks; uv along x in metres (tile 4.4 m)
      for (const zc of (one ? [0] : [0, isSt ? -9.4 : NEIGH])) bedGeos.push(strip(s, s + SUB, [[zc - 1.45, -.2], [zc + 1.45, -.2]], xs, 4.4, true));
      if (one) {
        gravGeos.push(strip(s, s + SUB, [[-2.4, -.55], [-1.45, -.2]], xs, 3));
        gravGeos.push(strip(s, s + SUB, [[1.45, -.2], [2.4, -.55]], xs, 3));
        slopeGeos.push(strip(s, s + SUB, [[-5.8, GROUND_Y], [-2.4, -.55]], xs, 6));
        slopeGeos.push(strip(s, s + SUB, [[2.4, -.55], [5.8, GROUND_Y]], xs, 6));
      } else if (!isSt) {
        gravGeos.push(strip(s, s + SUB, [[NEIGH - 2.4, -.55], [NEIGH - 1.45, -.2]], xs, 3));
        gravGeos.push(strip(s, s + SUB, [[NEIGH + 1.45, -.2], [-1.45, -.2]], xs, 3));
        gravGeos.push(strip(s, s + SUB, [[1.45, -.2], [2.4, -.55]], xs, 3));
        slopeGeos.push(strip(s, s + SUB, [[-10.5, GROUND_Y], [NEIGH - 2.4, -.55]], xs, 6));
        slopeGeos.push(strip(s, s + SUB, [[2.4, -.55], [5.8, GROUND_Y]], xs, 6));
      } else {
        gravGeos.push(strip(s, s + SUB, [[1.45, -.2], [2.4, -.55]], xs, 3));
        gravGeos.push(strip(s, s + SUB, [[-9.4 - 2.4, -.55], [-9.4 - 1.45, -.2]], xs, 3));
        slopeGeos.push(strip(s, s + SUB, [[2.4, -.55], [5.8, GROUND_Y]], xs, 6));
        slopeGeos.push(strip(s, s + SUB, [[-16, GROUND_Y], [-11.8, -.55]], xs, 6));
      }
    }
    const addMerged = (geos, mat) => { if (!geos.length) return; const m = new THREE.Mesh(mergeGeometries(geos), mat); m.receiveShadow = true; m.userData.own = true; group.add(m); };
    addMerged(bedGeos, this.mats.bed); addMerged(gravGeos, this.mats.grav); addMerged(slopeGeos, this.mats.slope);

    // ---- catenary masts every 65 m, telegraph poles every 50 m ----
    const mastStep = 65;
    for (let x = Math.ceil(x0 / mastStep) * mastStep; x < x0 + C; x += mastStep) {
      const e = this.eventAt(x); if (e && (e.type === 'tunnel' || e.type === 'bridge')) continue;
      ch.masts.push([x - x0, 3.35, 0]);
      const stn = e && e.type === 'station' && !e.st.loop;
      if (!this.single || stn || (e && e.type === 'station')) ch.masts.push([x - x0, stn ? -13.2 : -7.4, Math.PI]);
    }
    const tel = reg.forest < .9 && !reg.sea;
    if (tel) for (let x = Math.ceil(x0 / 50) * 50; x < x0 + C; x += 50) { const e = this.eventAt(x); if (e && e.type !== 'crossing') continue; ch.tel.push([x - x0, -16.5 + Math.sin(x * .001) * .4]); }
    // telegraph wires (sagging) + messenger wires per chunk
    const lines = [];
    if (tel && ch.tel.length > 1) for (let i = 0; i < ch.tel.length - 1; i++) { const a = ch.tel[i], b = ch.tel[i + 1]; for (const [dz, y] of [[-.7, 5.95], [-.25, 5.95], [.25, 5.95], [.7, 5.95], [-.5, 5.45], [.5, 5.45]]) sag(lines, a[0], b[0], a[1] + dz, y - 1.25 + .05, .35); }
    for (let x = Math.ceil(x0 / mastStep) * mastStep - mastStep; x < x0 + C; x += mastStep) { const e = this.eventAt(x); if (e && e.type === 'tunnel') continue; for (const z of (this.single && !(e && e.type === 'station') ? [0] : [0, NEIGH])) sag(lines, x - x0, x - x0 + mastStep, z, 7.05, .55); }
    if (lines.length) { const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3)); const ls = new THREE.LineSegments(lg, this.wireMat); ls.userData.own = true; group.add(ls); }

    // ---- kilometre posts ----
    for (let x = Math.ceil(x0 / 1000) * 1000; x < x0 + C; x += 1000) { const e = this.eventAt(x); if (e && e.type !== 'crossing') continue; group.add(this.kmPost(x - x0, Math.round((this.route ? this.route.a.km : 0) + (this.route && this.route.b.km < this.route.a.km ? -1 : 1) * x / 1000))); }
    // signals every ~1.6 km
    for (let x = Math.ceil(x0 / 1600) * 1600 + 300; x < x0 + C; x += 1600) { const e = this.eventAt(x); if (e) continue; group.add(this.signal(x - x0)); }

    // ---- land use per side ----
    for (const side of [-1, 1]) this.landUse(ch, side, R, reg, evs);
    // ---- a high-voltage line marching alongside for a few km now and then ----
    {
      const seg = Math.floor(x0 / 7000), STEP = 280;
      const nearBig = this.events.some(v => v.type === 'station' && v.big && Math.abs(v.x - x0) < 5500);
      if (hash(seg, 77, this.seed) < .42 && !nearBig) {
        const side = (reg.sea || reg.lake) ? 1 : hash(seg, 78, this.seed) < .5 ? -1 : 1, z = side * (150 + hash(seg, 79, this.seed) * 90), wl = [];
        const ok = x => Math.floor(x / 7000) === seg && !this.events.some(v => (v.type === 'station' && Math.abs(v.x - x) < 1100) || (v.type === 'tunnel' && x > v.x0 - 200 && x < v.x1 + 200));
        for (let x = Math.ceil(x0 / STEP) * STEP; x < x0 + C; x += STEP) {
          if (!ok(x)) continue;
          this.prop(group, 'pylon', x - x0, z, 0);
          if (ok(x + STEP)) for (const [y, dz] of PYLON_WIRES) sag(wl, x - x0, x - x0 + STEP, z + dz, GROUND_Y + y, y > 30 ? 2.4 : 3.4);
        }
        if (wl.length) { const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(wl, 3)); const ls = new THREE.LineSegments(lg, this.wireMat); ls.userData.own = true; group.add(ls); }
      }
    }
    // ---- events ----
    for (const e of evs) {
      if (e.built && e.built !== k && this.chunks.has(e.built)) continue;
      const lx = e.x - x0; if (e.x < x0 || e.x >= x0 + C) { if (!(e.type === 'bridge' || e.type === 'tunnel' || e.type === 'station')) continue; }
      if (e.type === 'station' && e.x >= x0 && e.x < x0 + C) { group.add(this.station(e, lx, R)); e.built = k; }
      if (e.type === 'crossing' && e.x >= x0 && e.x < x0 + C) { group.add(this.crossing(e, lx, R)); e.built = k; }
      if (e.type === 'bridge') { const g = this.bridgePart(e, x0, R); if (g) group.add(g); }
      if (e.type === 'tunnel') { const g = this.tunnelPart(e, x0, R); if (g) group.add(g); }
    }
  }

  landUse(ch, side, R, reg, evs) {
    const x0 = ch.x0, S = this.season, tr = reg.trees;
    const types = Object.keys(tr), cum = []; let acc = 0; for (const t of types) { acc += tr[t]; cum.push([acc, t]); }
    const pick = () => { const r = R() * acc; for (const [c, t] of cum) if (r <= c) return t; return types[0]; };
    const bridgeOrTunnel = evs.some(e => e.type === 'tunnel');
    // decide parcels of 100 m along x
    for (let px = 0; px < C; px += 100) {
      const ax = x0 + px, e = this.eventAt(ax + 50);
      if (e && (e.type === 'tunnel')) continue;
      const zIn = side < 0 ? 12 : 9;
      const nearSt = this.events.some(v => v.type === 'station' && Math.abs(v.x - (ax + 50)) < 900);
      const big = this.events.find(v => v.type === 'station' && v.big && Math.abs(v.x - (ax + 50)) < 4500);
      if (big && !(e && (e.type === 'bridge' || e.type === 'station'))) {
        // city: rows of 5/9/16-storey panel blocks getting denser and taller toward the station
        const d = Math.abs(big.x - (ax + 50)) / 4500, dens = 1 - d;
        if (R() < .35 + dens * .6) {
          if (R() < .5) this.concreteFence(ch.group, px, side * (zIn + 4), 100);
          for (let row = 0; row < 7; row++) {
            if (R() > .4 + dens * .6) continue;
            const z = side * (45 + row * 70 + R() * 25), h = row === 0 ? .55 + R() * .4 : .6 + R() * (0.6 + dens * 1.4);
            ch.blocks.push([px + 15 + R() * 70, z, side < 0 ? 0 : Math.PI, h, .7 + R() * .6]);
          }
          for (let i = 0; i < 6; i++) ch.trees.push([R() < .6 ? 'birch' : 'poplar', px + R() * 100, side * (zIn + 15 + R() * 60), 8 + R() * 8, R() * 6, R()]);
          if (R() < .25 * dens) for (let i = 0; i < 2; i++) ch.houses.push([px + R() * 100, side * (zIn + 20 + R() * 12), side < 0 ? 0 : Math.PI, R()]);
          if (R() < .045 * (.4 + dens)) this.prop(ch.group, 'chimney', px + 50, side * (280 + R() * 220), R() * 6);
          if (R() < .12) this.prop(ch.group, 'garages:' + ((R() * 3) | 0), px + 50, side * (zIn + 22 + R() * 10), side < 0 ? 0 : Math.PI);
          continue;
        }
      }
      const lu = hash(Math.floor(ax / 400), side, this.seed);
      let use = lu < reg.forest ? 'forest' : lu < reg.forest + reg.fields ? 'field' : 'meadow';
      if (nearSt && hash(Math.floor(ax / 300), side, 9) < .65) use = 'town';
      else if (hash(Math.floor(ax / 600), side, 3) < reg.villages * .6) use = 'village';
      if (reg.sea && side < 0) use = 'sea';
      if (reg.lake && side < 0) use = 'lake';
      if (e && e.type === 'bridge') { use = 'river'; }
      if (e && e.type === 'station') use = 'town';
      if (use === 'forest') {
        const n = Math.round(60 + R() * 40);
        for (let i = 0; i < n; i++) { const zz = zIn + Math.pow(R(), 1.4) * 330 + (i < 6 ? 0 : 6); const h = (12 + R() * 12) * (S === 'winter' ? 1 : 1); ch.trees.push([pick(), px + R() * 100, side * zz, h, R() * 6.28, R()]); }
        if (R() < .7) for (let i = 0; i < 6; i++) ch.trees.push(['bush', px + R() * 100, side * (zIn - 2 + R() * 8), 1.2 + R() * 1.5, R() * 6, R()]);
      } else if (use === 'field' || use === 'meadow') {
        if (use === 'field' && S !== 'winter') { const tex = reg.corn ? T.cornField(S) : reg.sunflower && S === 'summer' && hash(ax, 4) < .5 ? T.sunflowers() : T.wheatField(S); this.fieldPatch(ch.group, px, side, zIn + 6, 260 + R() * 300, tex); }
        for (let i = 0; i < 5; i++) ch.trees.push([R() < .5 ? 'bush' : pick(), px + R() * 100, side * (zIn + R() * 40), (R() < .5 ? 1.5 : 10) + R() * 4, R() * 6, R()]);
        // tree line at the end of the field
        for (let i = 0; i < 18; i++) ch.trees.push([pick(), px + R() * 100, side * (300 + R() * 60), 12 + R() * 10, R() * 6, R()]);
        if (use === 'field' && S !== 'winter' && R() < .35) for (let i = 0; i < 6; i++) this.hayBale(ch.group, px + R() * 100, side * (zIn + 20 + R() * 120), R);
        if (use === 'meadow' && S !== 'winter' && R() < .3) { const n = 3 + (R() * 6 | 0), cx = px + 15 + R() * 70, cz = side * (zIn + 28 + R() * 90), v = (R() * 3) | 0; for (let i = 0; i < n; i++) this.prop(ch.group, 'cow:' + (R() < .7 ? v : (R() * 3) | 0), cx + (R() - .5) * 26, cz + (R() - .5) * 18, R() * 6.28, .95 + R() * .1); }
        if (use === 'meadow' && R() < .22) for (let i = 0, n = 2 + (R() * 4 | 0); i < n; i++) this.prop(ch.group, 'stog:' + ((R() * 3) | 0), px + R() * 100, side * (zIn + 30 + R() * 160), R() * 6, .8 + R() * .4);
      } else if (use === 'village') {
        const n = 3 + (R() * 5 | 0), roadZ = side * (zIn + 18 + R() * 30);
        this.dirtRoad(ch.group, px, roadZ);
        for (let i = 0; i < n; i++) { const hx = px + 8 + i * (90 / n), hz = roadZ + side * (10 + R() * 4); ch.houses.push([hx, hz, side < 0 ? 0 : Math.PI, R()]); if (R() < .6) ch.trees.push(['birch', hx + 5, hz + side * 6, 10 + R() * 6, R() * 6, R()]); this.fence(ch.group, hx, hz - side * 6, 10); }
        // second row of izbas facing the road from the other side + sheds/banyas behind
        const n2 = 2 + (R() * 4 | 0);
        for (let i = 0; i < n2; i++) { const hx = px + 14 + i * (85 / n2), hz = roadZ - side * (9 + R() * 3); ch.houses.push([hx, hz, side < 0 ? Math.PI : 0, R()]); this.fence(ch.group, hx, hz + side * 6, 10); if (R() < .5) ch.trees.push([R() < .5 ? 'birch' : 'bush', hx - 4, hz - side * 5, 4 + R() * 8, R() * 6, R()]); }
        for (let i = 0; i < 3; i++) { const sx = px + R() * 100, sz = roadZ + side * (24 + R() * 10); const sh = new THREE.Mesh(new THREE.BoxGeometry(3 + R() * 2, 2.2, 3), (this._shedMat = this._shedMat || std({ color: '#5e4a36', roughness: .9 }))); sh.position.set(sx, GROUND_Y + 1.1, sz); sh.castShadow = true; sh.userData.own = true; ch.group.add(sh); }
        for (let i = 0; i < 8; i++) ch.trees.push([pick(), px + R() * 100, side * (zIn + 70 + R() * 200), 12 + R() * 10, R() * 6, R()]);
        if (R() < .55) this.prop(ch.group, 'well', px + 10 + R() * 80, roadZ - side * 3.2, R() * 6);
        if (S !== 'winter' && R() < .7) this.prop(ch.group, 'garden:' + (S === 'summer' || S === 'spring' ? 1 : 0), px + 15 + R() * 70, roadZ + side * (40 + R() * 6), 0);
        if (R() < .55) this.prop(ch.group, 'wood', px + R() * 100, roadZ + side * 17.5, side < 0 ? 0 : Math.PI);
        if (R() < .45) this.prop(ch.group, 'lada:' + ((R() * 6) | 0), px + 5 + R() * 90, roadZ + side * .4, (R() < .5 ? 0 : Math.PI) + (R() - .5) * .15);
        if (R() < .2) this.church(ch.group, px + 50, roadZ + side * 60, R);
      } else if (use === 'town') {
        if (R() < .5) ch.blocks.push([px + 50, side * (60 + R() * 60), side < 0 ? 0 : Math.PI]);
        if (R() < .5) ch.blocks.push([px + 50, side * (140 + R() * 80), side < 0 ? 0 : Math.PI]);
        for (let i = 0; i < 3; i++) ch.houses.push([px + R() * 100, side * (zIn + 22 + R() * 25), side < 0 ? 0 : Math.PI, R()]);
        for (let i = 0; i < 10; i++) ch.trees.push([R() < .6 ? 'birch' : 'poplar', px + R() * 100, side * (zIn + 15 + R() * 120), 9 + R() * 8, R() * 6, R()]);
        if (R() < .35) this.concreteFence(ch.group, px, side * (zIn + 4), 100);
        if (R() < .25) this.prop(ch.group, 'garages:' + ((R() * 3) | 0), px + 50, side * (zIn + 48 + R() * 25), side < 0 ? 0 : Math.PI);
        for (let i = 0; i < 2; i++) if (R() < .3) this.prop(ch.group, 'lada:' + ((R() * 6) | 0), px + R() * 100, side * (zIn + 11 + R() * 8), R() * 6.28);
        if (R() < .05) this.prop(ch.group, 'wtower', px + R() * 100, side * (zIn + 70 + R() * 90), 0);
      } else if (use === 'sea' || use === 'lake') {
        if (!ch.waterDone) { ch.waterDone = true; const w = new THREE.Mesh(new THREE.PlaneGeometry(C + 2, 5000), this.mats.water); w.rotation.x = -Math.PI / 2; w.position.set(C / 2, GROUND_Y - .3, side * (2500 + 40)); w.userData.own = true; ch.group.add(w); const beach = new THREE.Mesh(new THREE.PlaneGeometry(C + 2, 30), std({ color: use === 'sea' ? '#b9ab8a' : '#8a8270', roughness: 1 })); beach.rotation.x = -Math.PI / 2; beach.position.set(C / 2, GROUND_Y - .1, side * 30); beach.userData.own = true; ch.group.add(beach); }
        for (let i = 0; i < 4; i++) ch.trees.push([pick(), px + R() * 100, side * (zIn + R() * 10), 8 + R() * 8, R() * 6, R()]);
      } else if (use === 'river') {
        for (let i = 0; i < 3; i++) ch.trees.push(['bush', px + R() * 100, side * (zIn + R() * 30), 2 + R() * 2, R() * 6, R()]);
      }
      // rocks in rocky regions
      if (reg.rocks && R() < reg.rocks) for (let i = 0; i < 3; i++) this.boulder(ch.group, px + R() * 100, side * (zIn + 4 + R() * 40), 1 + R() * 3, R);
    }
  }

  fieldPatch(g, px, side, z0, depth, pack) {
    const geo = new THREE.PlaneGeometry(100, depth); geo.rotateX(-Math.PI / 2); geo.translate(px + 50, GROUND_Y + .03, side * (z0 + depth / 2));
    const m = new THREE.Mesh(geo, this.fieldMat(pack)); m.receiveShadow = true; m.userData.own = true; g.add(m);
  }
  fieldMat(pack) { const k = pack.map.uuid; this._fm = this._fm || {}; if (!this._fm[k]) { const mp = pack.map.clone(), nm = pack.normalMap.clone(); mp.repeat.set(4, 8); nm.repeat.set(4, 8); mp.needsUpdate = nm.needsUpdate = true; this._fm[k] = std({ map: mp, normalMap: nm, roughness: .95 }); } return this._fm[k]; }
  prop(g, key, x, z, ry = 0, sc = 1) { const m = new THREE.Mesh(propGeo(key), this.mats.vcol); m.position.set(x, GROUND_Y, z); m.rotation.y = ry; if (sc !== 1) m.scale.setScalar(sc); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; }
  hayBale(g, x, z, R) { const m = new THREE.Mesh(this._bale || (this._bale = new THREE.CylinderGeometry(.8, .8, 1.3, 14)), this._baleM || (this._baleM = std({ color: '#c9a95a', roughness: 1 }))); m.rotation.z = Math.PI / 2; m.rotation.y = R() * 3; m.position.set(x, GROUND_Y + .8, z); m.castShadow = true; g.add(m); }
  boulder(g, x, z, s, R) { const geo = this._rockG || (this._rockG = jitter(new THREE.IcosahedronGeometry(1, 1), .5, 3)); const m = new THREE.Mesh(geo, this.mats.rock); m.scale.set(s, s * .6, s * (.8 + R() * .5)); m.rotation.y = R() * 6; m.position.set(x, GROUND_Y + s * .2, z); m.castShadow = true; m.receiveShadow = true; g.add(m); }
  dirtRoad(g, px, z) { const m = new THREE.Mesh(new THREE.PlaneGeometry(100, 4), this._dirt || (this._dirt = std({ color: '#7a6a52', roughness: 1, map: T.gravel().map }))); m.rotation.x = -Math.PI / 2; m.position.set(px + 50, GROUND_Y + .04, z); m.receiveShadow = true; g.add(m); }
  fence(g, x, z, len) { const geo = this._fenceG || (this._fenceG = (() => { const l = []; for (let i = 0; i < 20; i++) { const p = new THREE.BoxGeometry(.08, 1.3, .03); p.translate(-5 + i * .5, .65, 0); l.push(p); } const r1 = new THREE.BoxGeometry(10, .08, .04); r1.translate(0, .35, -.03); const r2 = r1.clone(); r2.translate(0, .6, 0); l.push(r1, r2); return merge(l); })()); const m = new THREE.Mesh(geo, this._fenceM || (this._fenceM = std({ color: '#8a7a62', roughness: .9 }))); m.position.set(x, GROUND_Y, z); m.castShadow = true; g.add(m); }
  concreteFence(g, px, z, len) { for (let i = 0; i < len; i += 4) { const m = new THREE.Mesh(this._cfG || (this._cfG = new THREE.BoxGeometry(3.95, 2.5, .15)), this.mats.concrete); m.position.set(px + i + 2, GROUND_Y + 1.25, z); m.castShadow = true; g.add(m); } }
  church(g, x, z, R) {
    const grp = new THREE.Group(); grp.position.set(x, GROUND_Y, z);
    const wall = std({ color: '#f1ede4', roughness: .8 }), dome = std({ color: R() < .5 ? '#d9b23a' : '#2f6a9a', metalness: .9, roughness: .25 });
    const b = new THREE.Mesh(new THREE.BoxGeometry(10, 8, 10), wall); b.position.y = 4; grp.add(b);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(10.4, .5, 10.4), std({ color: '#3d6b4a' })); roof.position.y = 8.2; grp.add(roof);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(2, 2, 4, 16), wall); drum.position.y = 10.4; grp.add(drum);
    const on = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [2.3, 0], [2.6, 1], [2.3, 2.4], [1.2, 3.6], [.2, 4.6], [0, 4.8]].map(([a, b]) => new THREE.Vector2(a, b)), 20), dome); on.position.y = 12.4; grp.add(on);
    const cross = new THREE.Mesh(new THREE.BoxGeometry(.15, 2.2, .15), std({ color: '#d9b23a', metalness: 1, roughness: .3 })); cross.position.y = 18.2; grp.add(cross);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.1, .12, .12), cross.material); bar.position.y = 18.6; grp.add(bar);
    const bell = new THREE.Mesh(new THREE.BoxGeometry(4, 14, 4), wall); bell.position.set(0, 7, -9); grp.add(bell);
    const sp = new THREE.Mesh(new THREE.ConeGeometry(2.2, 6, 8), std({ color: '#3d6b4a' })); sp.position.set(0, 17, -9); grp.add(sp);
    grp.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); g.add(grp);
  }
  kmPost(x, km) {
    const grp = new THREE.Group(); grp.position.set(x, -.55, -6.7);
    const post = new THREE.Mesh(this._kmG || (this._kmG = new THREE.BoxGeometry(.12, 1.5, .5)), this.kmMat(km)); post.position.y = .75; post.rotation.y = Math.PI / 2; grp.add(post);
    const cap = new THREE.Mesh(this._kmC || (this._kmC = new THREE.BoxGeometry(.16, .06, .54)), this.mats.dark); cap.position.y = 1.52; grp.add(cap);
    return grp;
  }
  kmMat(km) {
    if (this.kmTexCache.has(km)) return this.kmTexCache.get(km);
    const c = T.canvas(128, 256), g = c.getContext('2d'); g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, 128, 256); g.fillStyle = '#111'; g.fillRect(0, 0, 128, 10); g.font = '900 64px Arial'; g.textAlign = 'center';
    const s = String(Math.abs(km)); g.save(); g.translate(64, 128); g.rotate(-Math.PI / 2); g.font = `900 ${s.length > 3 ? 48 : 64}px Arial`; g.fillText(s, 0, 22); g.restore();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const m = std({ map: t, roughness: .7 }); this.kmTexCache.set(km, m); return m;
  }
  signal(x) {
    const grp = new THREE.Group(); grp.position.set(x, -.55, 2.9);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(.08, .1, 6.5, 8), this.mats.steelGrey); mast.position.y = 3.25; grp.add(mast);
    const head = new THREE.Mesh(new THREE.BoxGeometry(.3, 1.2, .45), this.mats.dark); head.position.set(0, 5.6, 0); grp.add(head);
    const hood = new THREE.Mesh(new THREE.CylinderGeometry(.12, .12, .1, 12), this.mats.green); hood.rotation.z = Math.PI / 2; hood.position.set(-.18, 5.95, 0); grp.add(hood);
    for (const y of [5.6, 5.25]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(.11, .11, .06, 12), std({ color: '#222', roughness: .3 })); l.rotation.z = Math.PI / 2; l.position.set(-.17, y, 0); grp.add(l); }
    const box = new THREE.Mesh(new THREE.BoxGeometry(.7, 1.2, .5), this.mats.steelGrey); box.position.set(1.2, .6, .5); grp.add(box);
    grp.traverse(o => { if (o.isMesh) o.castShadow = true; }); return grp;
  }

  // ---------- stations ----------
  station(e, lx, R) {
    const grp = new THREE.Group(); grp.position.x = lx; const st = e.st;
    if (st.loop) {        // a passing loop: no platform, just a signal, a hut and a sign
      const hut = new THREE.Mesh(new THREE.BoxGeometry(5, 3, 3.4), std({ color: '#b9a98a', roughness: .9 })); hut.position.set(18, 1.4, -15); hut.castShadow = true; grp.add(hut);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(5.6, .3, 4), std({ color: '#5a3b2a', roughness: .8 })); roof.position.set(18, 3.05, -15); grp.add(roof);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(.08, .1, 5.5, 8), std({ color: '#3a3a3a', roughness: .6 })); pole.position.set(-14, 2.6, -6.2); pole.castShadow = true; grp.add(pole);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(.22, 12, 8), std({ color: '#ff3b2e', emissive: '#ff2a1a', emissiveIntensity: 2.2 })); lamp.position.set(-14, 5.2, -6.0); grp.add(lamp);
      const sign = new THREE.Mesh(new THREE.BoxGeometry(2.6, .8, .08), std({ color: '#f2f2ee', roughness: .6 })); sign.position.set(18, 4.1, -13.2); grp.add(sign);
      // the loop track beside the main line: it leaves the through line in a turnout at each end
      {
        const hx = e.x1 - e.x, RL = 110, ang = Math.atan2(4.1, RL), len = Math.hypot(RL, 4.1);
        const rail = (L, x, z, ry) => { const r = new THREE.Mesh(new THREE.BoxGeometry(L, .15, .07), this.railMat); r.position.set(x, -.11, z); r.rotation.y = ry; r.receiveShadow = true; grp.add(r); const h = new THREE.Mesh(new THREE.BoxGeometry(L, .006, .075), this.railHead); h.position.set(x, -.03, z); h.rotation.y = ry; grp.add(h); };
        for (const dz of [-.76, .76]) rail(hx * 2, 0, NEIGH + dz, 0);
        for (const sx of [-1, 1]) {
          const cx = sx * (hx + RL / 2), cz = NEIGH / 2, ry = -sx * ang;
          for (const dz of [-.76, .76]) rail(len, cx, cz + dz / Math.cos(ang), ry);
          const bd = new THREE.Mesh(new THREE.BoxGeometry(len, .03, 2.9), this.mats.bed); bd.position.set(cx, -.2, cz); bd.rotation.y = ry; bd.receiveShadow = true; grp.add(bd);
          const w = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(sx * hx, 5.75, NEIGH), new THREE.Vector3(sx * (hx + RL), 5.75, 0)]), this.wireMat); grp.add(w);
        }
        const w2 = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-hx, 5.75, NEIGH), new THREE.Vector3(hx, 5.75, NEIGH)]), this.wireMat); grp.add(w2);
      }
      grp.userData.isStation = true; grp.userData.e = e; return grp;
    }
    const big = /Москва|Санкт|Екатерин|Новосиб|Красноярск|Иркутск|Владивосток|Хабаровск|Ростов|Казан|Нижний|Тверь|Ярославль|Пермь|Омск|Сочи/.test(st.name);
    const Lp = big ? 300 : 180;
    // island platform between our track and the shifted neighbour track
    const plat = new THREE.Mesh(new THREE.BoxGeometry(Lp, 1.1, 5.9), this.mats.platform); plat.position.set(0, .55 - .2, -4.7); plat.receiveShadow = true; plat.castShadow = true; grp.add(plat);
    for (const z of [-1.8, -7.6]) { const edge = new THREE.Mesh(new THREE.BoxGeometry(Lp, .02, .25), this.mats.yellow); edge.position.set(0, .91, z + (z > -4 ? -.1 : .1)); grp.add(edge); }
    // the far track behind the island platform: its rails, and the turnouts where it swings out from the through line (trains on it follow farZ in main.js)
    {
      const hx = e.x1 - e.x, RL = 110, zs = this.single ? 0 : -4.1, ang = Math.atan2(9.4 + zs, RL), len = Math.hypot(RL, 9.4 + zs);
      const rail = (L, x, z, ry) => { const r = new THREE.Mesh(new THREE.BoxGeometry(L, .15, .07), this.railMat); r.position.set(x, -.11, z); r.rotation.y = ry; r.receiveShadow = true; grp.add(r); const h = new THREE.Mesh(new THREE.BoxGeometry(L, .006, .075), this.railHead); h.position.set(x, -.03, z); h.rotation.y = ry; grp.add(h); };
      for (const dz of [-.76, .76]) rail(hx * 2, 0, -9.4 + dz, 0);
      for (const sx of [-1, 1]) {
        const cx = sx * (hx + RL / 2), cz = (-9.4 + zs) / 2, ry = -sx * ang;
        for (const dz of [-.76, .76]) rail(len, cx + Math.sin(ry) * dz * 0, cz + dz / Math.cos(ang), ry);
        const bed = new THREE.Mesh(new THREE.BoxGeometry(len, .03, 2.9), this.mats.bed); bed.position.set(cx, -.2, cz); bed.rotation.y = ry; bed.receiveShadow = true; grp.add(bed);
      }
    }
    // extra island platforms beyond the far track, each with a track on its far side (trains standing there are placed by main.js)
    if (e.np) {
      const hx = e.x1 - e.x, RL = 110, zEnd = -9.4 - 9.4 * e.np - 2.6;
      const fill = new THREE.Mesh(new THREE.BoxGeometry((hx + RL) * 2, 1.05, -zEnd - 10.9), this.mats.bed); fill.position.set(0, -.2 - .525, (zEnd - 10.9) / 2); fill.receiveShadow = true; grp.add(fill);
      const rail = (L, x, z, ry) => { const r = new THREE.Mesh(new THREE.BoxGeometry(L, .15, .07), this.railMat); r.position.set(x, -.11, z); r.rotation.y = ry; grp.add(r); const h = new THREE.Mesh(new THREE.BoxGeometry(L, .006, .075), this.railHead); h.position.set(x, -.03, z); h.rotation.y = ry; grp.add(h); };
      const lampM = std({ color: '#fff', emissive: '#ffe0a8', emissiveIntensity: 1.2 });
      for (let k = 1; k <= e.np; k++) {
        const pz = -9.4 - 4.7 - (k - 1) * 9.4, tz = -9.4 - 9.4 * k;
        const pl = new THREE.Mesh(new THREE.BoxGeometry(Lp, 1.1, 5.9), this.mats.platform); pl.position.set(0, .35, pz); pl.receiveShadow = true; pl.castShadow = true; grp.add(pl);
        for (const z of [pz + 2.9, pz - 2.9]) { const ed = new THREE.Mesh(new THREE.BoxGeometry(Lp, .02, .25), this.mats.yellow); ed.position.set(0, .91, z + (z > pz ? -.1 : .1)); grp.add(ed); }
        // lamp posts and benches down the middle, a track-number plate
        for (let x = -Lp / 2 + 15; x < Lp / 2; x += 30) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(.07, .09, 4.6, 8), this.mats.steelGrey); post.position.set(x, 3.2, pz); grp.add(post);
          const hd = new THREE.Mesh(new THREE.BoxGeometry(.7, .12, .3), lampM); hd.position.set(x, 5.5, pz); grp.add(hd);
          const bn = new THREE.Mesh(new THREE.BoxGeometry(1.8, .45, .5), this.mats.steelGrey); bn.position.set(x + 7, 1.12, pz); grp.add(bn);
        }
        for (const dz of [-.76, .76]) rail(hx * 2, 0, tz + dz, 0);
        for (const sx of [-1, 1]) {                                       // the fan of turnouts back to the through line
          const zs2 = this.single ? 0 : -4.1, dz0 = zs2 - tz, ang = Math.atan2(dz0, RL), len = Math.hypot(RL, dz0), ry = -sx * ang;
          for (const dz of [-.76, .76]) rail(len, sx * (hx + RL / 2), (tz + zs2) / 2 + dz / Math.cos(ang), ry);
        }
      }
    }
    // right side low platform
    const pr = new THREE.Mesh(new THREE.BoxGeometry(Lp * .7, .4, 4), this.mats.platform); pr.position.set(0, -.25, 4.4); pr.receiveShadow = true; grp.add(pr);
    // canopy on the island
    const cl = big ? Lp * .7 : 40;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(cl, .25, 5.2), std({ color: '#3d6b4a', roughness: .6 })); roof.position.set(0, 4.3, -4.7); roof.castShadow = true; grp.add(roof);
    for (let x = -cl / 2 + 3; x <= cl / 2 - 3; x += 9) { const col = new THREE.Mesh(new THREE.CylinderGeometry(.13, .13, 3.4, 10), std({ color: '#2d4a36', metalness: .5, roughness: .5 })); col.position.set(x, 2.6, -4.7); col.castShadow = true; grp.add(col); }
    // name signs
    const sign = st.cn ? T.stationSignCN(st.zh, st.py, st.line.stations[st.idx - 1] && st.line.stations[st.idx - 1].zh, st.line.stations[st.idx + 1] && st.line.stations[st.idx + 1].zh) : T.stationSign(st.name.replace(/ \(.+\)/, ''), st.zh);
    const sm = std({ map: sign, roughness: .5 });
    for (const x of [-Lp * .35, 0, Lp * .35]) {
      const pan = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.05, .08), [this.mats.white, this.mats.white, this.mats.white, this.mats.white, sm, sm]); pan.position.set(x, 3.1, -2.6); grp.add(pan);
      for (const px of [-1.8, 1.8]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, 2.6, 8), this.mats.steelGrey); p.position.set(x + px, 1.85, -2.6); grp.add(p); }
    }
    // lamp posts + benches
    for (let x = -Lp / 2 + 10; x < Lp / 2; x += 22) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(.06, .08, 5, 8), this.mats.steelGrey); p.position.set(x, 3.3, -6.8); grp.add(p);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(.08, .08, 1.0), this.mats.steelGrey); arm.position.set(x, 5.85, -6.35); grp.add(arm);
      const l = new THREE.Mesh(new THREE.BoxGeometry(.6, .12, .3), this.mats.lampOn); l.position.set(x, 5.8, -5.9); grp.add(l); (this.stationLamps = this.stationLamps || []).push(l);
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(11, 7), this.mats.pool); pool.rotation.x = -Math.PI / 2; pool.position.set(x, .915, -4.7); pool.renderOrder = 2; grp.add(pool);
      const halo = new THREE.Sprite(this.mats.halo); halo.scale.set(2.6, 2.6, 1); halo.position.set(x, 5.7, -5.9); grp.add(halo);
      if ((x / 22 | 0) % 2) { const b = new THREE.Mesh(this._bench || (this._bench = merge([Object.assign(new THREE.BoxGeometry(1.8, .06, .45)).translate(0, .45, 0), new THREE.BoxGeometry(1.8, .5, .05).translate(0, .75, -.2), new THREE.BoxGeometry(.08, .45, .4).translate(-.8, .22, 0), new THREE.BoxGeometry(.08, .45, .4).translate(.8, .22, 0)])), this.mats.wood); b.position.set(x + 6, .9, -6.2); grp.add(b); }
    }
    // platform furniture: an urn beside every bench, a marked smoking spot past the canopy, a lit kiosk, track numbers on the columns
    const urnM = this._urnM || (this._urnM = std({ color: '#7e7c77', roughness: .92 })), urnG = this._urnG || (this._urnG = merge([new THREE.CylinderGeometry(.21, .17, .62, 14).translate(0, .31, 0), new THREE.CylinderGeometry(.235, .235, .05, 14).translate(0, .64, 0), new THREE.TorusGeometry(.17, .025, 6, 14).rotateX(Math.PI / 2).translate(0, .62, 0)]));
    const urn = (x, z) => { const u = new THREE.Mesh(urnG, urnM); u.position.set(x, .9, z); u.castShadow = true; grp.add(u); };
    for (let x = -Lp / 2 + 10; x < Lp / 2; x += 22) if ((x / 22 | 0) % 2) urn(x + 7.4, -6.35);
    const plateTex = (lines, bg, fg, w = 512, h = 160) => { const c = T.canvas(w, h), g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
      lines.forEach((l, i) => { g.font = `${i ? 600 : 800} ${i ? h * .2 : h * .3}px Arial`; g.fillText(l, w / 2, h * (lines.length === 1 ? .5 : .36 + i * .36)); }); return T.toTex(c, { wrap: false }); };
    const plate = (tex, w, h, x, y, z, ry = 0) => { const m = std({ map: tex, roughness: .5 }), b = new THREE.Mesh(new THREE.BoxGeometry(w, h, .04), [this.mats.white, this.mats.white, this.mats.white, this.mats.white, m, m]); b.position.set(x, y, z); b.rotation.y = ry; grp.add(b); return b; };
    // smoking spot (место для курения), a short walk from the canopy
    const sx = cl / 2 + 7;
    if (sx < Lp / 2 - 4) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(.04, .04, 2.3, 8), this.mats.steelGrey); post.position.set(sx, 2.05, -6.5); grp.add(post);
      plate(this._smokeSign || (this._smokeSign = plateTex(['МЕСТО ДЛЯ КУРЕНИЯ', '吸烟处'], '#1d4e9e', '#ffffff')), .9, .3, sx, 3.05, -6.5);
      urn(sx + .45, -6.2); urn(sx - .5, -6.55);
    }
    // a little kiosk: snacks and papers, its window lit
    const kx = -cl / 2 - 9;
    if (kx > -Lp / 2 + 4) {
      const kio = new THREE.Group(); kio.position.set(kx, .9, -6.55); grp.add(kio);
      const kb = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.4, 1.5), this._kioM || (this._kioM = std({ color: '#e6dfcd', roughness: .7 }))); kb.position.y = 1.2; kb.castShadow = true; kio.add(kb);
      const kr = new THREE.Mesh(new THREE.BoxGeometry(3.1, .14, 1.8), this.mats.steelGrey); kr.position.y = 2.47; kio.add(kr);
      const kw = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.05), this._kioW || (this._kioW = std({ color: '#2a2418', emissive: '#ffd9a0', emissiveIntensity: .9, roughness: .2 }))); kw.position.set(0, 1.45, .756); kio.add(kw);
      for (let i = 0; i < 4; i++) { const sh = new THREE.Mesh(new THREE.BoxGeometry(2.2, .03, .3), this.mats.white); sh.position.set(0, 1.05 + i * .27, .6); kio.add(sh); for (let j = 0; j < 7; j++) { const it = new THREE.Mesh(new THREE.BoxGeometry(.18, .14 + (hash(i, j, st.km) * .08), .1), std({ color: ['#c8302c', '#2f6fb3', '#e8c23a', '#3a8a4a', '#eee'][(hash(j, i) * 5) | 0], roughness: .6 })); it.position.set(-.95 + j * .32, 1.13 + i * .27, .62); kio.add(it); } }
      const ks = new THREE.Mesh(new THREE.PlaneGeometry(2.6, .36), std({ map: this._kioSign || (this._kioSign = plateTex(['ПРОДУКТЫ · ПРЕССА'], '#b3262b', '#ffffff', 512, 72)), roughness: .5, emissive: '#ffffff', emissiveMap: this._kioSign, emissiveIntensity: .25 })); ks.position.set(0, 2.18, .757); kio.add(ks);
      const ledge = new THREE.Mesh(new THREE.BoxGeometry(2.6, .05, .3), this.mats.steelGrey); ledge.position.set(0, .9, .88); kio.add(ledge);
    }
    // track numbers on every other canopy column, facing each track
    const putT = this._putT || (this._putT = [1, 2].map(n => plateTex([`${n} ПУТЬ`], '#ffffff', '#1d4e9e', 256, 96)));
    for (let x = -cl / 2 + 3, i = 0; x <= cl / 2 - 3; x += 9, i++) if (i % 2 === 0) { plate(putT[0], .55, .2, x, 3.25, -4.55); plate(putT[1], .55, .2, x, 3.25, -4.85, Math.PI); }
    // station building
    const bw = big ? 70 : 24, bh = big ? 14 : 7.5, BZ = -(e.np || 0) * 9.4;
    const wallCol = ['#e8d9a8', '#f1e4c8', '#d9b28a', '#e9e6dc', '#c9d6c2'][(hash(st.km, 3) * 5) | 0];
    const pl = T.plaster(wallCol);
    const bmat = std({ map: pl.map, normalMap: pl.normalMap, roughness: .85 });
    const bld = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 14), bmat); bld.position.set(Lp * .1, -1.25 + bh / 2, -24 + BZ); bld.castShadow = true; bld.receiveShadow = true; grp.add(bld);
    const broof = new THREE.Mesh(new THREE.BoxGeometry(bw + 1.2, 1.2, 15.2), std({ color: '#3d6b4a', roughness: .6 })); broof.position.set(Lp * .1, -1.25 + bh + .6, -24 + BZ); grp.add(broof);
    for (let i = 0; i < (big ? 14 : 5); i++) { const w = new THREE.Mesh(new THREE.PlaneGeometry(2, big ? 4.5 : 2.8), this.mats.glass); w.position.set(Lp * .1 - bw / 2 + 3 + i * (bw - 6) / ((big ? 14 : 5) - 1), -1.25 + bh * .55, -16.98 + BZ); grp.add(w); const f = new THREE.Mesh(new THREE.PlaneGeometry(2.4, .4), this.mats.white); f.position.set(w.position.x, w.position.y + (big ? 2.5 : 1.6), -16.97 + BZ); grp.add(f); }
    if (big) { const tower = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), bmat); tower.position.set(Lp * .1, -1.25 + bh + 5, -22 + BZ); grp.add(tower); const clk = new THREE.Mesh(new THREE.CircleGeometry(2.2, 24), this.mats.white); clk.position.set(Lp * .1, -1.25 + bh + 6, -16.95 + BZ); grp.add(clk); const spire = new THREE.Mesh(new THREE.ConeGeometry(4, 9, 4), std({ color: '#3d6b4a' })); spire.rotation.y = Math.PI / 4; spire.position.set(Lp * .1, -1.25 + bh + 14.5, -22 + BZ); grp.add(spire); }
    const bs = new THREE.Mesh(new THREE.PlaneGeometry(bw * .5, bw * .5 * .25), std({ map: sign, roughness: .5 })); bs.position.set(Lp * .1, -1.25 + bh - 1, -16.95 + BZ); grp.add(bs);
    // people on the platform
    const n = e.stop ? (big ? 16 : 9) : 4;
    for (let i = 0; i < n; i++) { const p = makePerson({ hat: this.season === 'winter' && R() < .5 }); const walk = R() < .3; p.root.position.set((R() - .5) * Lp * .6, .9, -3.2 - R() * 3.6); p.root.rotation.y = R() < .5 ? Math.PI / 2 : -Math.PI / 2; p.root.userData.walk = walk; p.root.userData.ph = R() * 10; p.pose(walk ? 'walk' : 'stand', p.root.userData.ph); if (!walk && R() < .5) p.root.add(suitcase(R)); grp.add(p.root); (grp.userData.people = grp.userData.people || []).push(p); }
    grp.userData.isStation = true; grp.userData.e = e;
    grp.traverse(o => { if (o.isMesh && o.castShadow === false && o.geometry.type !== 'PlaneGeometry') o.castShadow = true; });
    return grp;
  }

  crossing(e, lx, R) {
    const grp = new THREE.Group(); grp.position.x = lx;
    const road = new THREE.Mesh(new THREE.PlaneGeometry(7, 900), this.mats.asphalt); road.rotation.x = -Math.PI / 2; road.position.set(0, GROUND_Y + .05, 0); road.receiveShadow = true; grp.add(road);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(7, .2, 14), std({ color: '#2a2a2a', roughness: .9 })); deck.position.set(0, -.12, -2); grp.add(deck);
    for (const sd of [-1, 1]) {
      const zz = sd < 0 ? -10 : 6.5;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, 3, 8), this.mats.white); post.position.set(sd * 4.5, GROUND_Y + 1.5, zz); grp.add(post);
      for (const dz of [-.25, .25]) { const lamp = new THREE.Mesh(new THREE.CylinderGeometry(.13, .13, .08, 12), this.mats.redLamp); lamp.rotation.x = Math.PI / 2; lamp.position.set(sd * 4.5 + dz, GROUND_Y + 2.6, zz + (sd < 0 ? .1 : -.1)); lamp.rotation.y = sd < 0 ? 0 : Math.PI; grp.add(lamp); }
      // St. Andrew's cross
      for (const r of [.6, -.6]) { const b = new THREE.Mesh(new THREE.BoxGeometry(.12, 1.5, .04), this.mats.white); b.position.set(sd * 4.5, GROUND_Y + 3.4, zz); b.rotation.x = r; grp.add(b); }
      // barrier arm (down)
      const arm = new THREE.Group(); arm.position.set(sd * 4.8, GROUND_Y + 1.0, zz + (sd < 0 ? -2 : 2)); grp.add(arm);
      for (let i = 0; i < 8; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(.5, .12, .1), i % 2 ? this.mats.white : this.mats.red); s.position.set(-sd * (.3 + i * .5), 0, 0); arm.add(s); }
      // waiting cars
      for (let c = 0; c < 1 + (R() * 3 | 0); c++) { const car = carMesh(R); car.position.set(sd * 1.8, GROUND_Y + .05, zz + (sd < 0 ? -1 : 1) * (8 + c * 6)); car.rotation.y = sd < 0 ? 0 : Math.PI; grp.add(car); }
    }
    grp.traverse(o => { if (o.isMesh) o.castShadow = true; });
    return grp;
  }

  bridgePart(e, x0, R) {
    const a = Math.max(e.x0, x0), b = Math.min(e.x1, x0 + C); if (b <= a) return null;
    const grp = new THREE.Group(); const L = b - a, cx = (a + b) / 2 - x0;
    // river water across, banks
    const ww = e.x1 - e.x0 - 30;
    const water = new THREE.Mesh(new THREE.PlaneGeometry(L, 4000), this.mats.water); water.rotation.x = -Math.PI / 2; water.position.set(cx, GROUND_Y - 2.5, 0); grp.add(water);
    // sunken river bed (dark band so the ground plane does not show)
    const bed = new THREE.Mesh(new THREE.PlaneGeometry(L, 4000), std({ color: '#2a3a3a' })); bed.rotation.x = -Math.PI / 2; bed.position.set(cx, GROUND_Y - .015, 0); grp.add(bed);
    // deck and truss for both tracks
    const step = 9, h = e.big ? 9 : 6.5;
    for (const zc of (this.single ? [0] : [0, NEIGH])) {
      const deck = new THREE.Mesh(new THREE.BoxGeometry(L, .7, 4.2), this.mats.steel); deck.position.set(cx, -.55, zc); deck.receiveShadow = true; grp.add(deck);
      const sl = new THREE.Mesh(new THREE.PlaneGeometry(L, 2.9), this.mats.bed); sl.rotation.x = -Math.PI / 2; sl.position.set(cx, -.19, zc); grp.add(sl);
      for (const tz of [zc - 2.25, zc + 2.25]) {
        const top = new THREE.Mesh(new THREE.BoxGeometry(L, .35, .35), this.mats.steel); top.position.set(cx, h - .5, tz); grp.add(top);
        const bot = new THREE.Mesh(new THREE.BoxGeometry(L, .5, .4), this.mats.steel); bot.position.set(cx, -.3, tz); grp.add(bot);
        for (let x = Math.ceil(a / step) * step; x < b; x += step) {
          const v = new THREE.Mesh(new THREE.BoxGeometry(.3, h - .5, .3), this.mats.steel); v.position.set(x - x0, (h - .5) / 2 - .3, tz); grp.add(v);
          const d = new THREE.Mesh(new THREE.BoxGeometry(.22, Math.hypot(step, h - .5), .22), this.mats.steel); d.position.set(x - x0 + step / 2, (h - .5) / 2 - .3, tz); d.rotation.z = ((x / step) & 1 ? 1 : -1) * Math.atan2(step, h - .5); grp.add(d);
        }
      }
      for (let x = Math.ceil(a / step) * step; x < b; x += step * 2) { const cr = new THREE.Mesh(new THREE.BoxGeometry(.25, .25, 4.5), this.mats.steel); cr.position.set(x - x0, h - .5, zc); grp.add(cr); }
    }
    for (let x = Math.ceil(e.x0 / 60) * 60; x < e.x1; x += 60) if (x >= a && x < b) { const pier = new THREE.Mesh(new THREE.BoxGeometry(4, 6, 12), this.mats.concrete); pier.position.set(x - x0, -3.6, this.single ? 0 : -2); grp.add(pier); }
    grp.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return grp;
  }

  tunnelPart(e, x0, R) {
    const a = Math.max(e.x0, x0), b = Math.min(e.x1, x0 + C); if (b <= a) return null;
    const grp = new THREE.Group(); const L = b - a, cx = (a + b) / 2 - x0;
    // arched tube around both tracks
    const tube = new THREE.CylinderGeometry(6.2, 6.2, L, 28, 1, true, Math.PI / 2 - 1.75, 3.5); tube.rotateZ(Math.PI / 2); tube.translate(cx, .4, this.single ? 0 : -2.05);
    const m = new THREE.Mesh(tube, this.mats.tunnel); m.receiveShadow = true; m.userData.own = true; grp.add(m);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(L, 12), this.mats.grav); floor.rotation.x = -Math.PI / 2; floor.position.set(cx, -.3, this.single ? 0 : -2.05); grp.add(floor);
    for (const zc of (this.single ? [0] : [0, NEIGH])) { const sl = new THREE.Mesh(new THREE.PlaneGeometry(L, 2.9), this.mats.bed); sl.rotation.x = -Math.PI / 2; sl.position.set(cx, -.19, zc); grp.add(sl); }
    // wall lamps + cable trays
    for (let x = Math.ceil(a / 25) * 25; x < b; x += 25) for (const z of [-7.9, 3.9]) { const l = new THREE.Mesh(new THREE.BoxGeometry(.5, .15, .1), this.mats.lampOn); l.position.set(x - x0, 2.6, z); grp.add(l); }
    for (const z of [-7.8, 3.8]) { const tr = new THREE.Mesh(new THREE.BoxGeometry(L, .12, .3), this.mats.dark); tr.position.set(cx, 1.4, z); grp.add(tr); }
    // portal + mountain at the ends
    for (const [px, dir] of [[e.x0, -1], [e.x1, 1]]) {
      if (px < x0 || px >= x0 + C) continue;
      const pg = new THREE.Group(); pg.position.x = px - x0;
      const face = new THREE.Shape(); face.moveTo(-40, -2); face.lineTo(40, -2); face.lineTo(40, 16); face.lineTo(-40, 16); face.lineTo(-40, -2);
      const hole = new THREE.Path(); hole.absarc(-2.05, .4, 6.2, Math.PI * .08, Math.PI * .92, false); hole.lineTo(-8, -2); hole.lineTo(4, -2); face.holes.push(hole);
      const pf = new THREE.Mesh(new THREE.ExtrudeGeometry(face, { depth: 2, bevelEnabled: false }), this.mats.concrete); pf.rotation.y = Math.PI / 2; pf.position.x = dir < 0 ? 0 : -2; pg.add(pf);
      const hill = new THREE.Mesh(jitter(new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), .18, (px | 0) % 97), this.mats.rock); hill.scale.set(120, 55, 160); hill.position.set(dir * 120, GROUND_Y, -2); grp.add(hill); pg.add(hill); hill.position.x = dir * 115; hill.receiveShadow = true;
      grp.add(pg);
    }
    grp.traverse(o => { if (o.isMesh) o.receiveShadow = true; });
    return grp;
  }

  // ---------- far terrain ----------
  makeFar(k) {
    const g = new THREE.Group(); const x0 = k * 2000; g.position.x = x0 - this.origin;
    const reg = this.regionAt(Math.max(0, (x0 + 1000) / 1000));
    const S = this.season, hills = reg.hills;
    for (const side of [-1, 1]) {
      if ((reg.sea || reg.lake) && side < 0) { if (reg.lake) this.farRange(g, side, 8000, 14000, 900, reg, x0, true); continue; }
      this.farRange(g, side, 420, 2600, hills, reg, x0, false);
      if (hills > 120 || reg.lake) this.farRange(g, side, 2600, 9000, hills * 3.2, reg, x0, true);
    }
    return g;
  }
  farRange(g, side, z0, z1, H, reg, x0, mountains) {
    const nx = 40, nz = 22, geo = new THREE.PlaneGeometry(2000.5, z1 - z0, nx, nz); geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position, col = new Float32Array(p.count * 3), S = this.season;
    const forestC = S === 'winter' ? [.55, .58, .62] : S === 'autumn' ? [.42, .38, .2] : [.2, .3, .16];
    const fieldC = S === 'winter' ? [.86, .89, .94] : S === 'autumn' ? [.55, .5, .3] : [.42, .52, .26];
    const rockC = [.45, .44, .42], snowC = [.94, .96, 1];
    for (let i = 0; i < p.count; i++) {
      const lx = p.getX(i) + 1000, lz = p.getZ(i) + (z0 + z1) / 2, wx = x0 + lx, t = (lz - z0) / (z1 - z0);
      const n = T.fbm(wx / 900, lz / 900, 4, 1e6, 1e6) * .5 + .5, ridge = 1 - Math.abs(T.pnoise(wx / 1700, lz / 1300, 1e6, 1e6));
      let h = mountains ? Math.pow(ridge, 2.2) * H * (.3 + t) + n * H * .3 : n * H * Math.min(1, t * 3);
      const y = GROUND_Y + h - (t < .02 ? 0 : 0);
      p.setY(i, y); p.setZ(i, side * lz);
      const f = T.fbm(wx / 300, lz / 300, 2, 1e6, 1e6);
      let c = f > .0 - reg.forest * .4 ? forestC : fieldC;
      if (mountains && h > H * .45) c = rockC; if (mountains && h > H * .7 && (S === 'winter' || H > 900)) c = snowC;
      col.set(c.map(v => v * (.9 + n * .2)), i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
    if (side < 0) geo.index && geo.setIndex(Array.from(geo.index.array).reduce((a, v, i, arr) => { if (i % 3 === 0) a.push(arr[i], arr[i + 2], arr[i + 1]); return a; }, []));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, this.mats.vcol); m.position.x = 1000; m.receiveShadow = false; m.userData.own = true; g.add(m);
  }

  // ---------- instancing (trees, masts, poles, houses) ----------
  rebuildInstances() {
    if (this.instGroup) { this.instGroup.parent && this.instGroup.parent.remove(this.instGroup); this.instGroup.traverse(o => { if (o.isInstancedMesh) o.dispose(); }); }
    const ig = new THREE.Group(); this.instGroup = ig; this.movers.add(ig);
    const byType = {}; const masts = [], tels = [], houses = [], blocks = [];
    for (const ch of this.chunks.values()) {
      const ox = ch.x0 - this.origin;
      for (const t of ch.trees) (byType[t[0]] = byType[t[0]] || []).push([t[1] + ox, t[2], t[3], t[4], t[5]]);
      for (const m of ch.masts) masts.push([m[0] + ox, m[1], m[2]]);
      for (const p of ch.tel) tels.push([p[0] + ox, p[1]]);
      for (const h of ch.houses) houses.push([h[0] + ox, h[1], h[2], h[3]]);
      for (const b of ch.blocks) blocks.push([b[0] + ox, b[1], b[2], b[3] || .6, b[4] || 1]);
    }
    const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), Sc = new THREE.Vector3(), col = new THREE.Color();
    for (const [type, list] of Object.entries(byType)) {
      const t = this.trees[type]; if (!t) continue; const mats = this.treeMats[type];
      const mk = (geo, mat, colorize) => {
        const im = new THREE.InstancedMesh(geo, mat, list.length); im.castShadow = true; im.receiveShadow = true;
        list.forEach((d, i) => { Q.setFromAxisAngle(V.set(0, 1, 0), d[3]); const s = d[2]; Sc.set(s * (type === 'spruce' ? .9 : 1), s, s * (type === 'spruce' ? .9 : 1)); M4.compose(V.set(d[0], GROUND_Y - .05, d[1]), Q, Sc); im.setMatrixAt(i, M4); if (colorize) { const L = t.leaf || ['#6f9a3a']; col.set(L[(d[4] * L.length) | 0]).offsetHSL((d[4] - .5) * .04, 0, (d[4] - .5) * .12); im.setColorAt(i, col); } });
        im.frustumCulled = false; ig.add(im);
      };
      if (t.trunk) mk(t.trunk, mats.tm, false);
      if (t.canopy) mk(t.canopy, mats.cm, !t.vcol);
    }
    if (masts.length) { const parts = [[this.mast.pole, this.mats.mast], [this.mast.arms, this.mats.steelGrey], [this.mast.ins, std({ color: '#8a4a2a', roughness: .4 })]]; for (const [geo, mat] of parts) { const im = new THREE.InstancedMesh(geo, mat, masts.length); masts.forEach((m, i) => { Q.setFromAxisAngle(V.set(0, 1, 0), m[2]); M4.compose(V.set(m[0], 0, m[1]), Q, Sc.set(1, 1, 1)); im.setMatrixAt(i, M4); }); im.castShadow = true; im.frustumCulled = false; ig.add(im); } }
    if (tels.length) { const im = new THREE.InstancedMesh(this.telPole, this.mats.wood, tels.length); tels.forEach((p, i) => { M4.compose(V.set(p[0], 0, p[1]), Q.identity(), Sc.set(1, 1, 1)); im.setMatrixAt(i, M4); }); im.castShadow = true; im.frustumCulled = false; ig.add(im); }
    if (houses.length) {
      const pl = T.planks('#9a8a7a');
      const wallM = std({ map: pl.map, normalMap: pl.normalMap, roughness: .9 }), roofM = std({ map: T.corrugated('#ffffff').map, normalMap: T.corrugated('#ffffff').normalMap, roughness: .55, metalness: .3 });
      const parts = [[this.house.walls, wallM, ['#8a6a4a', '#5a7a9a', '#7a9a6a', '#c9a24a', '#6a4a3a', '#9a5a4a']], [this.house.plinth, this.mats.concrete], [this.house.roof, roofM, ['#3d6b4a', '#8a2a2a', '#2f4f7a', '#6a6a6a', '#7a5a3a']], [this.house.trim, this.mats.white], [this.house.glass, this.mats.glass], [this.house.chim, std({ color: '#8e3b2c' })]];
      for (const [geo, mat, cols] of parts) { const im = new THREE.InstancedMesh(geo, mat, houses.length); houses.forEach((h, i) => { Q.setFromAxisAngle(V.set(0, 1, 0), h[2]); const s = .85 + h[3] * .3; M4.compose(V.set(h[0], GROUND_Y, h[1]), Q, Sc.set(s, s, s)); im.setMatrixAt(i, M4); if (cols) { im.setColorAt(i, col.set(cols[(h[3] * 97 | 0) % cols.length])); } }); im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; ig.add(im); }
    }
    if (blocks.length) for (let gi = 0; gi < 4; gi++) {
      const list = blocks.filter(b => (b[3] < .8 ? 0 : b[3] < 1.3 ? 1 : b[3] < 1.7 ? 2 : 3) === gi); if (!list.length) continue;
      const im = new THREE.InstancedMesh(this.blockGeos[gi], this.night ? this.mats.blockNight : this.mats.blockDay, list.length);
      list.forEach((b, i) => { Q.setFromAxisAngle(V.set(0, 1, 0), b[2]); M4.compose(V.set(b[0], GROUND_Y, b[1]), Q, Sc.set(b[4], 1, 1)); im.setMatrixAt(i, M4); });
      im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; ig.add(im);
    }
  }

  setNight(k) {           // 0 day .. 1 night
    this.night = k > .5;
    this.mats.lampOn.emissiveIntensity = k > .3 ? 4 : .2;
    const lk = THREE.MathUtils.smoothstep(k, .25, .6); this.mats.pool.opacity = .32 * lk; this.mats.halo.opacity = .7 * lk;
    this.mats.blockNight.emissiveIntensity = k * 1.2;
    if (this.instGroup) this.instGroup.traverse(o => { if (o.isInstancedMesh && (o.material === this.mats.blockDay || o.material === this.mats.blockNight)) o.material = this.night ? this.mats.blockNight : this.mats.blockDay; });
  }

  // nearby station groups (for people animation)
  animatePeople(dt) {
    for (const ch of this.chunks.values()) ch.group.children.forEach(o => { if (o.userData.isStation && o.userData.people) o.userData.people.forEach(p => { const u = p.root.userData; u.ph += dt; if (u.walk) { p.pose('walk', u.ph); p.root.position.x += Math.sin(p.root.rotation.y) * 1.2 * dt; if (Math.abs(p.root.position.x) > 100) p.root.rotation.y += Math.PI; } else p.pose('stand', u.ph); }); });
  }
}

// strip geometry along x (sx..ex) with a cross-section polyline [[z,y],...]; uv.x in metres/tile
function strip(sx, ex, sec, worldX, tile, flipV = false) {
  const pos = [], uv = [], idx = [];
  const L = ex - sx;
  let acc = 0; const vs = [0]; for (let i = 1; i < sec.length; i++) { acc += Math.hypot(sec[i][0] - sec[i - 1][0], sec[i][1] - sec[i - 1][1]); vs.push(acc); }
  for (let i = 0; i < sec.length; i++) for (const [x, u] of [[sx, worldX / tile], [ex, (worldX + L) / tile]]) { pos.push(x, sec[i][1], sec[i][0]); uv.push(u, flipV ? i / (sec.length - 1) : vs[i] / tile); }
  for (let i = 0; i < sec.length - 1; i++) { const a = i * 2, b = a + 1, c = a + 2, d = a + 3; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  // make sure normals point up
  const n = g.attributes.normal; let up = 0; for (let i = 0; i < n.count; i++) up += n.getY(i); if (up < 0) { g.setIndex(idx.map((v, i) => idx[i - (i % 3) + [0, 2, 1][i % 3]])); g.computeVertexNormals(); }
  return g;
}
function sag(out, xa, xb, z, y, s) { const n = 8; for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 1) / n; out.push(xa + (xb - xa) * t0, y - s * 4 * t0 * (1 - t0), z, xa + (xb - xa) * t1, y - s * 4 * t1 * (1 - t1), z); } }
function suitcase(R) { const g = new THREE.Group(); const c = ['#2d4a8a', '#8a2a2a', '#2a2a2a', '#6a5a3a'][(R() * 4) | 0]; const b = new THREE.Mesh(new THREE.BoxGeometry(.42, .6, .24), std({ color: c, roughness: .5 })); b.position.set(.32, .33, .1); b.castShadow = true; g.add(b); const h = new THREE.Mesh(new THREE.BoxGeometry(.02, .35, .02), std({ color: '#222' })); h.position.set(.32, .8, .1); g.add(h); return g; }
export function carMesh(R) {
  const g = new THREE.Group(); const col = ['#b0b4b8', '#2f4f7a', '#8a2a2a', '#e8e8e6', '#3a3a3a', '#4a6a3a'][(R() * 6) | 0];
  const paint = std({ color: col, metalness: .6, roughness: .35 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.65, .6, 4.1), paint); body.position.y = .55; g.add(body);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.5, .5, 2.2), paint); cab.position.set(0, 1.1, -.2); g.add(cab);
  const gl = new THREE.Mesh(new THREE.BoxGeometry(1.52, .38, 2.0), std({ color: '#1a2228', roughness: .1, metalness: .5 })); gl.position.set(0, 1.1, -.2); g.add(gl);
  for (const [x, z] of [[-.75, 1.3], [.75, 1.3], [-.75, -1.3], [.75, -1.3]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(.3, .3, .2, 14), std({ color: '#111', roughness: .8 })); w.rotation.z = Math.PI / 2; w.position.set(x, .3, z); g.add(w); }
  const hl = new THREE.Mesh(new THREE.BoxGeometry(1.4, .12, .05), std({ color: '#fff', emissive: '#fff6d8', emissiveIntensity: 1.5 })); hl.position.set(0, .65, 2.06); g.add(hl);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; }); return g;
}
