// Detailed RZD carriage interiors. Car-local frame: floor y=0, long axis X (direction of travel +X),
// left wall (window side for the viewer) at z=-HW, right wall at z=+HW.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import * as T from './tex.js';
import { makePerson, teaGlass, book, phone } from './people.js';

export const HW = 1.42;          // half inner width
const WALL_T = .12;

const std = (o) => new THREE.MeshStandardMaterial(o);
function texd(t, rx, ry) { const c = t.clone(); c.repeat.set(rx, ry); c.needsUpdate = true; return c; }
function matFrom(pack, o = {}, rep = [1, 1]) { return std({ map: texd(pack.map, ...rep), normalMap: texd(pack.normalMap, ...rep), normalScale: new THREE.Vector2(o.ns ?? .6, o.ns ?? .6), roughness: o.rough ?? .7, metalness: o.metal ?? 0, color: o.color ?? '#ffffff' }); }

function add(parent, geo, mat, x = 0, y = 0, z = 0, o = {}) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
  if (o.rx) m.rotation.x = o.rx; if (o.ry) m.rotation.y = o.ry; if (o.rz) m.rotation.z = o.rz;
  m.castShadow = o.cast ?? true; m.receiveShadow = o.recv ?? true; parent.add(m); return m;
}
const box = (p, w, h, d, mat, x, y, z, o) => add(p, new THREE.BoxGeometry(w, h, d), mat, x, y, z, o);
const rbox = (p, w, h, d, r, mat, x, y, z, o) => add(p, new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - .001, h / 2 - .001, d / 2 - .001)), mat, x, y, z, o);

function rrPath(path, x0, y0, x1, y1, r) {
  path.moveTo(x0 + r, y0); path.lineTo(x1 - r, y0); path.quadraticCurveTo(x1, y0, x1, y0 + r); path.lineTo(x1, y1 - r); path.quadraticCurveTo(x1, y1, x1 - r, y1);
  path.lineTo(x0 + r, y1); path.quadraticCurveTo(x0, y1, x0, y1 - r); path.lineTo(x0, y0 + r); path.quadraticCurveTo(x0, y0, x0 + r, y0); return path;
}
// a side wall from x0..x1, y 0..H with rounded window holes, inner face toward the car
function sideWall(g, side, x0, x1, H, wins, mat) {
  const s = new THREE.Shape(); s.moveTo(x0, 0); s.lineTo(x1, 0); s.lineTo(x1, H); s.lineTo(x0, H); s.lineTo(x0, 0);
  for (const w of wins) s.holes.push(rrPath(new THREE.Path(), w.x0, w.y0, w.x1, w.y1, w.r ?? .09));
  const geo = new THREE.ExtrudeGeometry(s, { depth: WALL_T, bevelEnabled: true, bevelThickness: .008, bevelSize: .008, bevelSegments: 2, curveSegments: 8 });
  const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true;
  m.position.z = side < 0 ? -HW - WALL_T : HW; g.add(m);
  return m;
}

// shared dynamic textures
let rainTex = null, rainCtx = null, drops = [];
export function rainTexture() {
  if (rainTex) return rainTex;
  const c = T.canvas(512, 512); rainCtx = c.getContext('2d'); rainTex = new THREE.CanvasTexture(c); rainTex.colorSpace = THREE.SRGBColorSpace; return rainTex;
}
export function updateRain(dt, intensity, speed) {
  if (!rainCtx) return;
  const g = rainCtx; g.clearRect(0, 0, 512, 512);
  if (intensity <= 0 && drops.length === 0) { rainTex.needsUpdate = true; return; }
  const spawn = intensity * 160 * dt; for (let i = 0; i < spawn; i++) drops.push({ x: Math.random() * 512, y: Math.random() * 512, r: 1 + Math.random() * 3.2, life: 1 + Math.random() * 3 });
  const drift = Math.min(1, speed / 30);
  for (const d of drops) {
    d.life -= dt; if (d.r > 2.4 || drift > .3) { d.x -= (40 + speed * 6) * dt * drift; d.y += (20 + d.r * 25) * dt * (1 - drift * .6); }
    const a = Math.min(1, d.life) * .55;
    g.fillStyle = `rgba(210,220,230,${a * .5})`; g.beginPath(); g.ellipse(d.x, d.y, d.r * (1 + drift), d.r, 0, 0, 7); g.fill();
    g.fillStyle = `rgba(255,255,255,${a})`; g.beginPath(); g.arc(d.x - d.r * .3, d.y - d.r * .3, d.r * .35, 0, 7); g.fill();
    if (drift > .3) { g.strokeStyle = `rgba(220,230,240,${a * .35})`; g.lineWidth = d.r * .7; g.beginPath(); g.moveTo(d.x, d.y); g.lineTo(d.x + 18 * drift * d.r, d.y - 3); g.stroke(); }
  }
  drops = drops.filter(d => d.life > 0 && d.x > -20 && d.y < 530).slice(-500);
  rainTex.needsUpdate = true;
}

// ---- window assembly (glass, dirt, rain, sill, curtains) ----
function windowAt(g, side, x, w, y0, y1, P, opts = {}) {
  const zi = side < 0 ? -HW : HW, zo = side < 0 ? -HW - WALL_T * .7 : HW + WALL_T * .7, dir = side < 0 ? 1 : -1;
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, y1 - y0), new THREE.MeshPhysicalMaterial({ color: '#cfe3ea', transparent: true, opacity: .1, roughness: .02, metalness: 0, envMapIntensity: .6, depthWrite: false }));
  glass.position.set(x, (y0 + y1) / 2, zo); glass.rotation.y = side < 0 ? 0 : Math.PI; glass.castShadow = false; glass.receiveShadow = false; glass.renderOrder = 2; g.add(glass);
  const dirt = new THREE.Mesh(new THREE.PlaneGeometry(w, y1 - y0), new THREE.MeshBasicMaterial({ map: T.glassDirt(), transparent: true, depthWrite: false, opacity: .9 }));
  dirt.position.set(x, (y0 + y1) / 2, zo + dir * .002); dirt.rotation.y = glass.rotation.y; dirt.renderOrder = 3; g.add(dirt);
  const rain = new THREE.Mesh(new THREE.PlaneGeometry(w, y1 - y0), new THREE.MeshBasicMaterial({ map: rainTexture(), transparent: true, depthWrite: false }));
  rain.position.set(x, (y0 + y1) / 2, zo - dir * .004); rain.rotation.y = glass.rotation.y; rain.renderOrder = 4; g.add(rain);
  // inner frame (rubber seal) + sill
  const seal = std({ color: '#2a2c30', roughness: .6 });
  box(g, w + .02, .02, .03, seal, x, y0 + .01, zi - dir * .01, { cast: false }); box(g, w + .02, .02, .03, seal, x, y1 - .01, zi - dir * .01, { cast: false });
  if (!opts.noSill) rbox(g, w + .16, .035, .14, .012, P.sill || P.trimMat, x, y0 - .02, zi + dir * .06);
  // middle glazing bar for split windows
  if (opts.split) box(g, .03, y1 - y0, .05, P.trimMat, x, (y0 + y1) / 2, zo + dir * .02, { cast: true });
  // roller blind (rolled up) housing
  rbox(g, w + .06, .07, .07, .02, P.trimMat, x, y1 + .055, zi + dir * .04);
  // roller blind / sun shade, hangs from the housing; scale.y = how far it is pulled down
  let blind = null;
  if (side < 0) {
    if (!P.blindMat) { const f = T.fabric(P.blindCol || '#59677a', P.blindCol || '#59677a', 'weave', 256); P.blindMat = std({ map: f.map, normalMap: f.normalMap, roughness: .95, side: THREE.DoubleSide, emissive: P.blindCol || '#59677a', emissiveIntensity: 0 }); P.blindMat.map.repeat.set(9, 6); P.blindMat.normalMap.repeat.set(9, 6); P.blindMat.normalScale.set(.4, .4); }
    const h = y1 - y0 + .04, bg = new THREE.PlaneGeometry(w + .02, h); bg.translate(0, -h / 2, 0);
    blind = new THREE.Mesh(bg, P.blindMat); blind.position.set(x, y1 + .03, zi + dir * .045); blind.castShadow = true; blind.receiveShadow = true; g.add(blind);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w + .03, .018, .02), P.trimMat); bar.position.y = -h; blind.add(bar);
    blind.userData.h = h; blind.scale.y = .001; bar.scale.y = 1000; blind.userData.bar = bar;
  }
  return { glass, rain, dirt, blind, x };
}
function curtains(g, side, x, w, y0, y1, col, open = .72) {
  const res = []; const zi = side < 0 ? -HW : HW, dir = side < 0 ? 1 : -1;
  const pk = T.curtain(col); const mat = std({ map: pk.map, normalMap: pk.normalMap, roughness: .9, side: THREE.DoubleSide });
  const cw = w * (1 - open) / 2 + .18;
  for (const sx of [-1, 1]) {
    const geo = new THREE.PlaneGeometry(cw, y1 - y0 + .16, 24, 6); const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) { const u = pos.getX(i); pos.setZ(i, Math.sin((u / cw + .5) * Math.PI * 7) * .025); }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat); m.position.set(x + sx * (w / 2 - cw / 2 + .12), (y0 + y1) / 2 - .02, zi + dir * .09); m.rotation.y = side < 0 ? 0 : Math.PI; m.castShadow = true; g.add(m); res.push(m);
    // tie-back
    const tb = add(g, new THREE.TorusGeometry(.05, .01, 6, 12), std({ color: '#c9a24a', metalness: .8, roughness: .3 }), m.position.x, (y0 + y1) / 2 - .08, zi + dir * .12, { ry: Math.PI / 2 });
  }
  box(g, w + .5, .02, .02, std({ color: '#c9c9c9', metalness: .9, roughness: .3 }), x, y1 + .14, zi + dir * .1);
  return res;
}

// ---- cassette player (on the table) ----
export function cassettePlayer() {
  const g = new THREE.Group();
  const body = rbox(g, .145, .03, .1, .008, std({ color: '#2b2d31', roughness: .35, metalness: .4 }), 0, .015, 0);
  const lid = rbox(g, .13, .006, .085, .004, std({ color: '#3a3d42', roughness: .3, metalness: .6 }), 0, .031, 0);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(.085, .035), std({ color: '#111', roughness: .05, metalness: 0, transparent: true, opacity: .55 })); win.rotation.x = -Math.PI / 2; win.position.set(0, .0345, -.008); g.add(win);
  const labC = T.canvas(512, 128), lab = new THREE.CanvasTexture(labC); lab.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Mesh(new THREE.PlaneGeometry(.11, .028), std({ map: lab, roughness: .8 })); label.rotation.x = -Math.PI / 2; label.position.set(0, .0346, .028); g.add(label);
  const reels = [];
  for (const sx of [-1, 1]) {
    const r = new THREE.Group(); r.position.set(sx * .022, .033, -.008); g.add(r);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .002, 16), std({ color: '#ddd', roughness: .4 })); r.add(hub);
    for (let i = 0; i < 6; i++) { const t = new THREE.Mesh(new THREE.BoxGeometry(.003, .003, .008), std({ color: '#777' })); t.position.set(Math.cos(i * 1.047) * .008, .002, Math.sin(i * 1.047) * .008); t.rotation.y = -i * 1.047; r.add(t); }
    const tape = new THREE.Mesh(new THREE.CylinderGeometry(sx < 0 ? .016 : .013, sx < 0 ? .016 : .013, .0015, 20), std({ color: '#3a2a1e', roughness: .5 })); tape.position.y = -.001; r.add(tape);
    reels.push(r);
  }
  const btn = std({ color: '#9aa0a6', metalness: .8, roughness: .3 });
  for (let i = 0; i < 4; i++) rbox(g, .018, .008, .012, .002, btn, -.04 + i * .027, .034, .044);
  const led = new THREE.Mesh(new THREE.SphereGeometry(.002, 8, 6), std({ color: '#300', emissive: '#ff2a1a', emissiveIntensity: 0 })); led.position.set(.062, .032, .04); g.add(led);
  // headphones cable coil
  const cable = new THREE.Mesh(new THREE.TorusGeometry(.03, .0015, 6, 30), std({ color: '#111' })); cable.rotation.x = Math.PI / 2; cable.position.set(.1, .002, .03); g.add(cable);
  const api = {
    group: g, playing: false,
    setText(title, artist) {
      const x = labC.getContext('2d'); x.fillStyle = '#efe6cf'; x.fillRect(0, 0, 512, 128); x.fillStyle = '#d64a2a'; x.fillRect(0, 0, 512, 18); x.fillStyle = '#2a6a9a'; x.fillRect(0, 110, 512, 18);
      x.fillStyle = '#222'; x.font = '600 36px "PingFang SC", Helvetica, sans-serif'; x.fillText((title || '没有磁带').slice(0, 24), 16, 62); x.font = '28px "PingFang SC", Helvetica, sans-serif'; x.fillStyle = '#555'; x.fillText((artist || 'Spotify 未连接').slice(0, 30), 16, 98); lab.needsUpdate = true;
    },
    update(dt) { if (api.playing) reels.forEach((r, i) => r.rotation.y -= dt * (i ? 5 : 3.8)); led.material.emissiveIntensity = api.playing ? 2 : 0; }
  };
  api.setText(); return api;
}

// ---- LED info display (canvas) ----
function infoDisplay(w = 1024, h = 128) {
  const c = T.canvas(w, h), tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const mat = std({ color: '#000', emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 1.3, roughness: .4 });
  let scroll = 0;
  return {
    mat, tex,
    draw(lines, dt) {
      const x = c.getContext('2d'); x.fillStyle = '#060606'; x.fillRect(0, 0, w, h);
      scroll += dt * 120; const text = lines.join('     •     '); x.font = `700 ${h * .62}px "Helvetica Neue", Arial, "PingFang SC", sans-serif`; x.fillStyle = '#ff4a1c';
      const tw = x.measureText(text).width + 200; const off = w - (scroll % (tw + w));
      x.fillText(text, off, h * .74);
      // dot-matrix mask
      x.fillStyle = 'rgba(0,0,0,.55)'; for (let yy = 0; yy < h; yy += 4) x.fillRect(0, yy, w, 1); for (let xx = 0; xx < w; xx += 4) x.fillRect(xx, 0, 1, h);
      tex.needsUpdate = true;
    }
  };
}

// ---- my suitcase: origin at the centre of the body (standing: .38 wide x .55 tall x .22 deep, wheels below) ----
export function suitcase(col = '#2f3f55') {
  const g = new THREE.Group(), shell = std({ color: col, roughness: .45 }), dark = std({ color: '#1c1d20', roughness: .6, metalness: .3 }), chrome = std({ color: '#c8cdd2', metalness: 1, roughness: .25 });
  rbox(g, .38, .55, .22, .045, shell, 0, 0, 0);
  for (const x of [-.11, 0, .11]) box(g, .014, .48, .008, dark, x, 0, .111, { cast: false });
  box(g, .16, .022, .035, dark, 0, .286, 0);                                             // top carry handle
  for (const x of [-.08, .08]) box(g, .012, .16, .012, chrome, x, .36, -.06, { cast: false });   // telescopic pull rod
  box(g, .2, .02, .03, dark, 0, .44, -.06);
  for (const x of [-.15, .15]) add(g, new THREE.CylinderGeometry(.03, .03, .035, 12), dark, x, -.3, -.07, { rz: Math.PI / 2 });
  rbox(g, .1, .06, .01, .004, std({ color: '#e8e3d6', roughness: .6 }), .1, .17, .113, { cast: false });   // luggage tag
  return g;
}

// ---- palettes per class ----
function palette(cls) {
  if (cls === 'seat') return {
    wall: matFrom(T.plastic('#ece4d4', 256, .02), { rough: .45 }), panel: matFrom(T.plastic('#d6ccb8'), { rough: .5 }), floor: matFrom(T.lino('#5e5448'), { rough: .8 }, [2, 2]),
    seat: matFrom(T.fabric('#2d4a73', '#22395a', 'check'), { rough: .95 }, [2, 2]), seat2: matFrom(T.fabric('#c8102e', '#a90d26', 'weave'), { rough: .9 }, [2, 2]), trim: '#b0a690', ceiling: '#f4ecdc', blindCol: '#4f5f78',
  };
  if (cls === 'plac') return {
    wall: matFrom(T.plastic('#e6dfcf', 256, .03), { rough: .5 }), panel: matFrom(T.plastic('#d8cfbc'), { rough: .5 }), floor: matFrom(T.lino('#6f665a'), { rough: .8 }, [2, 2]),
    seat: matFrom(T.leather('#2f4b6e'), { rough: .55 }, [2, 2]), seat2: matFrom(T.leather('#2a4262'), { rough: .55 }, [2, 2]), trim: '#a7acb1', ceiling: '#f1efe9', table: '#d9d1bf', blindCol: '#8a8f72',
  };
  if (cls === 'kupe') return {
    wall: matFrom(T.wood('#c9a77d', '#a8834f'), { rough: .55 }), panel: matFrom(T.plastic('#e9e1d0'), { rough: .5 }), floor: matFrom(T.carpet('#7a1c24', '#1f5d3a'), { rough: .95 }, [1, 3]),
    seat: matFrom(T.fabric('#6d1a24', '#822330', 'diamond'), { rough: .95 }, [2, 2]), seat2: matFrom(T.fabric('#6d1a24', '#822330', 'diamond'), { rough: .95 }, [2, 2]), trim: '#c2a25e', ceiling: '#efe8da', table: '#b08a5a', curtain: '#2c4a7a', blindCol: '#2c4a7a',
  };
  return {
    wall: matFrom(T.wood('#7a4a2a', '#4e2c16'), { rough: .4 }), panel: matFrom(T.wood('#8a5a35', '#5e3a20'), { rough: .45 }), floor: matFrom(T.carpet('#5a1f28', '#2b3a5a'), { rough: .95 }, [1, 2]),
    seat: matFrom(T.leather('#5b3a26'), { rough: .45 }, [2, 2]), seat2: matFrom(T.fabric('#3a1f2a', '#4a2836', 'stripe'), { rough: .9 }, [2, 2]), trim: '#c9a24a', ceiling: '#f3ead7', table: '#5e3a20', curtain: '#7a2034',
  };
}

// ---- berth (lower) running along Z from z0..z1, x0..x1, seat height y ----
function lowerBerth(g, P, x0, x1, z0, z1, backAtX, opts = {}) {
  const w = x1 - x0, L = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, h = .45;
  box(g, w - .04, h - .12, L - .02, P.panel, cx, (h - .12) / 2, cz);                 // base
  rbox(g, w, .13, L, .05, P.seat, cx, h - .06, cz);                                       // cushion
  for (let i = 1; i < 4; i++) box(g, w * .98, .005, .006, P.seamMat, cx, h + .004, z0 + L * i / 4, { cast: false });
  // backrest against the partition at backAtX
  const bx = backAtX + (backAtX < cx ? .06 : -.06);
  rbox(g, .1, .48, L - .1, .05, P.seat, bx, h + .27, cz, { rz: backAtX < cx ? -.06 : .06 });
  if (opts.headrest !== false) rbox(g, .1, .16, .5, .05, P.seat2, bx + (backAtX < cx ? .01 : -.01), h + .45, z0 + .35);
  // linen / pillow on top (made-up look in luxury)
  if (opts.pillow) { rbox(g, w * .7, .1, .4, .05, std({ color: '#f4f4f1', roughness: .95 }), cx, h + .05, z1 - .3); }
  if (opts.blanket) rbox(g, w * .95, .04, L * .45, .02, std({ color: opts.blanket, roughness: .95 }), cx, h + .01, z0 + L * .4);
}
function upperBerth(g, P, x0, x1, z0, z1, y, opts = {}) {
  const w = x1 - x0, L = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  rbox(g, w, .06, L, .02, P.panel, cx, y, cz);
  rbox(g, w - .02, .09, L - .02, .04, P.seat, cx, y + .07, cz);
  // safety rail on the open edge
  const ex = x0 < 0 ? x1 : x0;
  const rail = std({ color: P.trim, metalness: .9, roughness: .25 });
  add(g, new THREE.CylinderGeometry(.012, .012, L * .7, 10), rail, ex, y + .28, cz, { rx: Math.PI / 2 });
  for (const zz of [z0 + L * .15, z1 - L * .15]) add(g, new THREE.CylinderGeometry(.01, .01, .22, 8), rail, ex, y + .17, zz);
  if (opts.linen) rbox(g, w * .9, .05, L * .5, .02, std({ color: '#f4f4f1', roughness: .95 }), cx, y + .14, z0 + L * .6);
}

// ===================================================================================
export function buildInterior(cls, opt = {}) {
  const g = new THREE.Group(); g.name = 'interior';
  const P = palette(cls);
  P.trimMat = std({ color: P.trim, metalness: .85, roughness: .3 });
  P.seamMat = std({ color: '#111', roughness: 1 });
  P.sill = std({ color: cls === 'sv' ? '#4a2a15' : cls === 'kupe' ? '#9a7348' : '#e1ddd3', roughness: .4 });
  const ceilMat = std({ color: P.ceiling, roughness: .6, side: THREE.BackSide });
  const lamps = [], dyn = [], windows = [], people = [];
  const api = { group: g, cls, lamps, windows, people, guest: !!opt.guest };

  const LEN = cls === 'seat' ? 14 : cls === 'plac' ? 12 : 13, X0 = -LEN / 2 + (cls === 'seat' ? -1 : 0), X1 = X0 + LEN;
  const H = 2.15;
  // floor
  const floor = add(g, new THREE.PlaneGeometry(LEN, HW * 2), P.floor, (X0 + X1) / 2, 0, 0, { rx: -Math.PI / 2, cast: false });
  P.floor.map.repeat.set(LEN / 2, 1.4); P.floor.normalMap.repeat.copy(P.floor.map.repeat);
  // ceiling (arched)
  const R = 3.51, half = Math.asin(HW / R);
  const cg = new THREE.CylinderGeometry(R, R, LEN, 32, 1, true, Math.PI / 2 - half, half * 2); cg.rotateZ(Math.PI / 2);
  const ceil = add(g, cg, ceilMat, (X0 + X1) / 2, 2.45 - R, 0, { cast: true });
  // cornice / luggage-rack line along both walls
  for (const sd of [-1, 1]) box(g, LEN, .06, .05, P.trimMat, (X0 + X1) / 2, H + .02, sd * (HW - .02), { cast: false });
  // end walls
  // end walls: X0 opens into the vestibule, X1 into the gangway to the next car (both built once the corridor is known)

  // ---------- layout by class ----------
  let eye, baseYaw = .38, doorYaw = -1.35, table, doorStand, doorFace, corridor;
  const winY0 = cls === 'seat' ? .78 : .86, winY1 = cls === 'seat' ? 1.78 : 1.7;

  if (cls === 'seat') {
    // window band: one window per seat-pair row (pitch 1.0 m) except over the facing group
    const wins = []; for (let x = X0 + .9; x < X1 - .5; x += 1.9) wins.push({ x0: x - .72, x1: x + .72, y0: winY0, y1: winY1, r: .14 });
    sideWall(g, -1, X0, X1, H + .05, wins, P.wall); sideWall(g, 1, X0, X1, H + .05, wins, P.wall);
    for (const w of wins) for (const sd of [-1, 1]) windows.push(windowAt(g, sd, (w.x0 + w.x1) / 2, w.x1 - w.x0, w.y0, w.y1, P));
    // dado panels
    for (const sd of [-1, 1]) box(g, LEN, .5, .03, P.panel, (X0 + X1) / 2, .3, sd * (HW - .015), { cast: false });
    // seats
    const seatPair = (x, facing, zc, occ = []) => {
      const grp = new THREE.Group(); grp.position.set(x, 0, zc); grp.rotation.y = facing > 0 ? 0 : Math.PI; g.add(grp);
      for (const sz of [-.25, .25]) {
        rbox(grp, .48, .12, .46, .05, P.seat, 0, .46, sz);
        rbox(grp, .12, .74, .46, .05, P.seat, -.26, .86, sz, { rz: .12 });
        rbox(grp, .02, .22, .36, .01, std({ color: '#f2f2f0', roughness: .95, map: headrestTex() }), -.19, 1.12, sz, { rz: .12 });
      }
      for (const az of [-.5, 0, .5]) rbox(grp, .38, .05, .06, .02, P.panel, -.04, .66, az);
      box(grp, .3, .4, .9, std({ color: '#3a3d42', metalness: .6, roughness: .5 }), -.05, .2, 0);
      // seat-back tray table + pocket
      rbox(grp, .02, .3, .4, .01, P.panel, -.34, .82, -.25, { rz: .12 }); rbox(grp, .02, .3, .4, .01, P.panel, -.34, .82, .25, { rz: .12 });
      occ.forEach(([sz, pose]) => { const p = makePerson({}); p.pose(pose, Math.random() * 10); p.root.position.set(-.08, 0, sz); p.root.rotation.y = Math.PI / 2; grp.add(p.root); people.push(p); if (pose === 'sitread') p.hold('R', book()); if (pose === 'sitphone') p.hold('R', phone()); });
      return grp;
    };
    const zL = -HW + .08 + .5, zR = HW - .08 - .5;
    // my facing group at x 0..1.6 (left), also on the right
    seatPair(0, 1, zL); seatPair(1.62, -1, zL, [[.25, 'sitread']]);
    seatPair(0, 1, zR, [[-.25, 'sitphone']]); seatPair(1.62, -1, zR, [[.25, 'sit'], [-.25, 'sleep']]);
    for (const tz of [zL, zR]) { rbox(g, .62, .03, .92, .015, std({ map: T.wood('#c9a77d', '#a8834f').map, color: '#ffffff', roughness: .35 }), .81, .74, tz); box(g, .06, .7, .06, std({ color: '#55595f', metalness: .7, roughness: .4 }), .81, .37, tz + (tz < 0 ? -.3 : .3)); }
    for (let x = 2.65, k = 0; x < X1 - .6; x += 1.0, k++) { seatPair(x, 1, zL, k % 3 === 1 ? [[.25, 'sit']] : []); seatPair(x, 1, zR, k % 2 ? [[-.25, 'sitphone']] : [[.25, 'sleep']]); }
    for (let x = -1.0, k = 0; x > X0 + .6; x -= 1.0, k++) { seatPair(x, 1, zL, k % 2 ? [] : [[.25, 'sit']]); seatPair(x, 1, zR, k % 2 ? [[-.25, 'sitread']] : []); }
    // overhead luggage racks (glass)
    for (const sd of [-1, 1]) {
      const rack = add(g, new THREE.BoxGeometry(LEN - .2, .02, .42), std({ color: '#b8c4cc', transparent: true, opacity: .35, roughness: .1, metalness: .3 }), (X0 + X1) / 2, 1.95, sd * (HW - .25), { cast: false });
      box(g, LEN - .2, .03, .03, P.trimMat, (X0 + X1) / 2, 1.96, sd * (HW - .46), { cast: false });
      for (let x = X0 + 1; x < X1; x += 2.3) { const bag = rbox(g, .5, .22, .36, .06, std({ color: ['#2f3f55', '#5a2f2f', '#3a3a3a', '#6a5a3a'][(x * 7 | 0) & 3], roughness: .8 }), x, 2.08, sd * (HW - .26)); }
    }
    // LED ceiling lines + displays
    for (const sd of [-1, 1]) { const strip = add(g, new THREE.BoxGeometry(LEN - .4, .012, .12), std({ color: '#fff', emissive: '#ffcf8a', emissiveIntensity: 1.6 }), (X0 + X1) / 2, 2.33, sd * .55, { cast: false }); lamps.push(strip); }
    const disp = infoDisplay(); dyn.push(disp);
    for (const dx of [3.4, -3.2]) { rbox(g, .1, .2, 1.1, .02, std({ color: '#222', roughness: .4 }), dx, 2.18, 0); add(g, new THREE.PlaneGeometry(1.0, .13), disp.mat, dx - .052, 2.18, 0, { ry: -Math.PI / 2, cast: false }); }
    api.display = disp;
    // (the end door at X1 is the swinging gangway door, built with the other end walls)
    eye = new THREE.Vector3(-.1, 1.2, zL - .25); table = new THREE.Vector3(.65, .755, zL - .12);
    doorStand = new THREE.Vector3(.8, 0, -.05); doorFace = -Math.PI / 2 - .3; baseYaw = .32; doorYaw = -1.2;
    corridor = { z: 0, x0: X1 - 1, x1: X0 + 1 };
    // where my suitcase can be: standing in the aisle when I board, on the glass rack, or on the floor by my seats
    api.lugSpots = { aisle: { x: 1.3, y: 0, z: -.1, ry: .5, flat: false }, rack: { x: .75, y: 1.97, z: -(HW - .25), ry: Math.PI / 2, flat: true }, under: { x: .81, y: 0, z: -.62, ry: Math.PI / 2, flat: true } };
  } else {
    // compartments / bays of length 2.0 (plac 1.9)
    const B = cls === 'plac' ? 1.9 : 2.1;
    const nb = Math.floor(LEN / B), bx0 = (X0 + X1) / 2 - nb * B / 2;
    // plackart: bay 1.78 m deep, side berths .52 m, leaving a real ~.54 m aisle between them (staff and passengers fit)
    const zPart = cls === 'plac' ? .36 : .58;              // compartment edge toward corridor
    // window holes: one per bay on both walls
    const winsL = [], winsR = [];
    for (let i = 0; i < nb; i++) { const c = bx0 + B * (i + .5); winsL.push({ x0: c - .55, x1: c + .55, y0: winY0, y1: winY1, r: .1 }); winsR.push({ x0: c - .5, x1: c + .5, y0: winY0 + .05, y1: winY1, r: .1 }); }
    sideWall(g, -1, X0, X1, H + .05, winsL, P.wall); sideWall(g, 1, X0, X1, H + .05, winsR, P.wall);
    for (const w of winsL) windows.push(windowAt(g, -1, (w.x0 + w.x1) / 2, w.x1 - w.x0, w.y0, w.y1, P));
    for (const w of winsR) windows.push(windowAt(g, 1, (w.x0 + w.x1) / 2, w.x1 - w.x0, w.y0, w.y1, P, { noSill: cls === 'plac' }));
    for (const sd of [-1, 1]) box(g, LEN, .55, .03, P.panel, (X0 + X1) / 2, .32, sd * (HW - .015), { cast: false });
    const myBay = Math.floor(nb / 2), sv = cls === 'sv';
    const tk = 0;              // the boiler stands by bay tk (plac: in place of its side berths; kupe/sv: on the corridor wall after it)
    for (let i = 0; i < nb; i++) {
      const c = bx0 + B * (i + .5), xa = c - B / 2, xb = c + B / 2;
      if (i === nb - 1 && nb >= 4) { toiletBay(g, P, cls, xa, xb, c, zPart, lamps); api.wcX = c; continue; }
      // partitions (between bays) from window wall to zPart
      for (const px of [xa]) { box(g, .045, 2.12, zPart + HW, P.wall, px, 1.06, (zPart - HW) / 2); rbox(g, .07, .05, zPart + HW, .02, P.trimMat, px, 2.13, (zPart - HW) / 2, { cast: false }); }
      const bw = sv ? .74 : .62;
      // lower berths: along Z, against partitions
      const z0 = -HW + .01, z1 = zPart - .04;
      lowerBerth(g, P, xa + .03, xa + .03 + bw, z0, z1, xa, { pillow: sv, blanket: sv ? '#7a2034' : (cls === 'kupe' && i !== myBay ? '#2c4a7a' : null) });
      lowerBerth(g, P, xb - .03 - bw, xb - .03, z0, z1, xb, { pillow: sv, blanket: sv ? '#7a2034' : null });
      if (!sv) { upperBerth(g, P, xa + .03, xa + .03 + bw, z0, z1, 1.5, { linen: i % 2 === 0 }); upperBerth(g, P, xb - .03 - bw, xb - .03, z0, z1, 1.5, { linen: i % 3 === 0 }); }
      // table under the window
      const tw = sv ? .62 : .66;
      const ttop = rbox(g, (xb - xa) - 2 * bw - .02 + .12, .035, tw, .012, std({ map: T.wood(P.table || '#cfc6b4', '#a89a7f').map, color: '#ffffff', roughness: .35 }), c, .74, -HW + tw / 2 + .02);
      if (cls !== 'plac') { const run = add(g, new THREE.PlaneGeometry(.36, tw - .04), std({ map: T.runner(), roughness: .9 }), c, .7585, -HW + tw / 2 + .02, { rx: -Math.PI / 2, cast: false }); }
      box(g, .05, .7, .05, P.trimMat, c, .37, -HW + .1);
      // luggage shelf above the corridor side of the compartment
      box(g, xb - xa - .05, .03, .55, P.panel, c, 2.02, zPart - .28);
      // ceiling lamp
      const lamp = rbox(g, .5, .04, .3, .02, std({ color: '#fff', emissive: '#ffc77a', emissiveIntensity: 1.4 }), c, 2.31, -.4, { cast: false }); lamps.push(lamp);
      // reading lamps
      for (const lx of [xa + .12, xb - .12]) { const rl = rbox(g, .07, .05, .12, .02, std({ color: '#d9d4c7', emissive: '#ffb860', emissiveIntensity: .6 }), lx, 1.32, -HW + .45, { cast: false }); lamps.push(rl); }
      // --- lived-in details: coat hooks + coats, bags on the shelf, rolled mattresses, slippers, towels
      const hookM = P.trimMat, coatCols = ['#2b2f38', '#5a3a2a', '#3a4a3a', '#6a2a30', '#1f2a40'];
      for (const [hx, sd] of [[xa + .03, 1], [xb - .03, -1]]) {
        add(g, new THREE.CylinderGeometry(.008, .008, .06, 6), hookM, hx + sd * .03, 1.42, zPart - .25, { rz: Math.PI / 2, cast: false });
        if ((i * 3 + (sd > 0 ? 1 : 0)) % 3 !== 0 && !(i === myBay && sd > 0)) { const coat = rbox(g, .07, .45, .34, .035, std({ color: coatCols[(i + (sd > 0 ? 2 : 0)) % 5], roughness: .95 }), hx + sd * .17, 1.2, zPart - .25); coat.rotation.z = sd * .04; }
      }
      for (let k = 0; k < 2; k++) if ((i + k) % 3 !== 2 && !(i === myBay && !opt.guest)) rbox(g, .5, .26, .36, .06, std({ color: ['#2f3f55', '#5a2f2f', '#3a3a3a', '#6a5a3a', '#2a4a3a'][(i * 2 + k) % 5], roughness: .8 }), c + (k ? .4 : -.4), 2.17, zPart - .28);
      if (!sv) for (const [ux, on] of [[xa + .03 + bw / 2, i % 2 === 1], [xb - .03 - bw / 2, i % 3 === 1]]) if (on && i !== myBay) {
        const roll = add(g, new THREE.CylinderGeometry(.16, .16, bw * .92, 16), std({ map: T.fabric('#e9e4d6', '#5a6a8a', 'stripe').map, roughness: .95 }), ux, 1.77, -HW + .35); roll.rotation.set(0, 0, Math.PI / 2);
      }
      if (i % 2 === 0 || i === myBay) for (const sz of [-.07, .07]) rbox(g, .26, .03, .1, .03, std({ color: i === myBay ? '#3a4a6a' : '#7a6a5a', roughness: 1 }), c - .15 + (i % 3) * .1, .016, -HW + .55 + sz, { cast: false });
      if (cls === 'plac' && i % 2 === 1) { const tw2 = add(g, new THREE.PlaneGeometry(.3, .45), std({ color: '#f1efe9', roughness: 1, side: THREE.DoubleSide }), xa + .03 + bw, 1.3, -.1, { ry: Math.PI / 2, cast: false }); }
      // coat hooks / hangers / mirror + compartment wall toward corridor (kupe/sv)
      if (cls !== 'plac') {
        const doorW = .86, dz = zPart;
        // corridor partition with door opening x in [c-doorW/2, c+doorW/2]
        box(g, (B - doorW) / 2, 2.12, .05, P.wall, xa + (B - doorW) / 4, 1.06, dz);
        box(g, (B - doorW) / 2, 2.12, .05, P.wall, xb - (B - doorW) / 4, 1.06, dz);
        box(g, doorW, .12, .05, P.wall, c, 2.06, dz);
        // sliding door (mirror inside), half open on my compartment
        const door = new THREE.Group(); door.position.set(c, 0, dz + .05); g.add(door);
        rbox(door, doorW, 1.98, .04, .01, P.panel, 0, .99, 0);
        rbox(door, .04, .35, .05, .015, P.trimMat, doorW / 2 - .1, 1.0, -.03);
        if (i === myBay && opt.guest) { api.door = door; api.doorX = c; api.doorW = doorW; }
        else if (i === myBay) {
          const mirror = new Reflector(new THREE.PlaneGeometry(doorW - .16, 1.55), { textureWidth: 512, textureHeight: 768, color: 0xc8cccc, clipBias: .003 });
          mirror.position.set(0, 1.1, -.025); mirror.rotation.y = Math.PI; door.add(mirror); api.mirror = mirror;
          api.door = door; api.doorX = c; api.doorW = doorW;
        }
        door.position.x = c + (i === myBay ? 0 : 0);
        // compartment number plate
        add(g, new THREE.PlaneGeometry(.12, .08), std({ map: numberTex(i + 1), roughness: .5 }), c + doorW / 2 + .15, 1.75, dz + .03, { cast: false });
      } else {
        // plackart side berths along the corridor (two seats + table that fold into a berth); bay tk has the boiler there instead
        if (i === tk) { titan(g, c, HW - .3, P, -Math.PI / 2); api.titanPos = new THREE.Vector3(c, 0, HW - .3); api.titanTap = new THREE.Vector3(c, 1.27, HW - .56); add(g, new THREE.CylinderGeometry(.015, .015, 2.1, 10), P.trimMat, xa, 1.05, zPart + .02); continue; }
        const sz0 = HW - .54, sz1 = HW - .02, scz = (sz0 + sz1) / 2;
        box(g, B - .1, .33, .5, P.panel, c, .17, scz);
        rbox(g, (B - .55) / 2, .12, .5, .05, P.seat, xa + .05 + (B - .55) / 4, .45, scz);
        rbox(g, (B - .55) / 2, .12, .5, .05, P.seat, xb - .05 - (B - .55) / 4, .45, scz);
        rbox(g, .5, .035, .44, .015, std({ color: P.table, roughness: .4 }), c, .72, scz);
        upperBerth(g, P, xa + .05, xb - .05, sz0, sz1, 1.55, {});
        // hand rails at bay edges
        add(g, new THREE.CylinderGeometry(.015, .015, 2.1, 10), P.trimMat, xa, 1.05, zPart + .02);
      }
      // passengers in other bays (plac) or none (kupe/sv private)
      if (cls === 'plac' && i !== myBay) {
        const n = (i * 7) % 3; for (let k = 0; k < n; k++) { const p = makePerson({}); const poses = ['sit', 'sitread', 'sitphone', 'sleep']; const ps = poses[(i + k) % 4]; p.pose(ps, i * 3 + k); const left = k % 2 === 0; p.root.position.set(left ? xa + .35 : xb - .35, 0, -.35 - k * .25); p.root.rotation.y = left ? Math.PI / 2 : -Math.PI / 2; g.add(p.root); people.push(p); if (ps === 'sitread') p.hold('R', book()); if (ps === 'sitphone') p.hold('R', phone()); }
        if (i % 2) { const p = makePerson({}); p.pose('sitphone', i); p.root.position.set(c - .35, 0, HW - .28); p.root.rotation.y = Math.PI / 2; g.add(p.root); people.push(p); p.hold('R', phone()); }
      }
      if (i === myBay) {
        api.bay = { xa, xb, c, bw };
        // opposite traveller (plac & kupe) reading
        if (cls === 'kupe' || cls === 'plac') { const p = makePerson({ female: false }); p.pose('sitread', 2); p.root.position.set(xb - .33, 0, .05); p.root.rotation.y = -Math.PI / 2; g.add(p.root); p.hold('R', book()); people.push(p); }
        eye = new THREE.Vector3(xa + .33, 1.18, -.62); table = new THREE.Vector3(c - .1, .76, -HW + .3);
        const aisle = cls === 'plac' ? (zPart + HW - .54) / 2 : zPart + .42;
        doorStand = new THREE.Vector3(c + .05, 0, aisle); doorFace = Math.PI; corridor = { z: aisle, x0: X1 - .5, x1: X0 + .5 };
        if (sv) {
          // TV above the door, flowers, slippers
          const tv = rbox(g, .04, .3, .5, .01, std({ color: '#111', roughness: .3 }), c + .9, 1.72, -.3, {});
          const vase = add(g, new THREE.CylinderGeometry(.03, .04, .16, 16), std({ color: '#dfe8ef', transparent: true, opacity: .55, roughness: .05 }), c + .12, .84, -HW + .12);
          const fl = add(g, new THREE.SphereGeometry(.035, 10, 8), std({ color: '#c8102e', roughness: .7 }), c + .12, .98, -HW + .12); add(g, new THREE.CylinderGeometry(.003, .003, .14, 5), std({ color: '#2e6a2e' }), c + .12, .9, -HW + .12);
          for (const sz of [-.08, .08]) rbox(g, .26, .03, .1, .03, std({ color: '#e9e2d4', roughness: 1 }), xa + .4, .015, .2 + sz);
        }
      }
    }
    { const c = api.bay.c; api.lugSpots = { aisle: { x: c, y: 0, z: .15, ry: .3, flat: false }, rack: { x: c, y: 2.035, z: zPart - .28, ry: Math.PI / 2, flat: true }, under: { x: c, y: 0, z: -.5, ry: 0, flat: true } }; }
    // corridor wall decorations: handrail + info display + titan boiler at the car end
    const corrZ = cls === 'plac' ? (zPart + HW - .54) / 2 : (zPart + HW) / 2;
    if (cls !== 'plac') {
      add(g, new THREE.CylinderGeometry(.015, .015, LEN - .4, 10), P.trimMat, (X0 + X1) / 2, 1.0, HW - .07, { rz: Math.PI / 2 });
      for (let x = X0 + 1.2; x < X1 - .5; x += 2.1) rbox(g, .3, .03, .25, .02, P.panel, x, .62, HW - .15);   // fold-down seats
      const disp = infoDisplay(); dyn.push(disp); api.display = disp;
      rbox(g, .9, .16, .04, .02, std({ color: '#222' }), (X0 + X1) / 2 + 2, 2.0, HW - .03);
      add(g, new THREE.PlaneGeometry(.84, .11), disp.mat, (X0 + X1) / 2 + 2, 2.0, HW - .055, { ry: Math.PI, cast: false });
    } else { const disp = infoDisplay(); dyn.push(disp); api.display = disp; rbox(g, .04, .16, .9, .02, std({ color: '#222' }), X1 - .06, 2.0, .6); add(g, new THREE.PlaneGeometry(.84, .11), disp.mat, X1 - .085, 2.0, .6, { ry: -Math.PI / 2, cast: false }); }
    if (cls !== 'plac') { const tx = bx0 + B * (tk + 1); titan(g, tx, HW - .22, P, -Math.PI / 2, .72); api.titanPos = new THREE.Vector3(tx, 0, HW - .22); api.titanTap = new THREE.Vector3(tx, 1.29, HW - .42); api.titanNarrow = HW - .22 - .15; }
    carEnd(g, X1, corrZ, P);
    // corridor carpet runner
    if (cls !== 'plac') { const cr = add(g, new THREE.PlaneGeometry(LEN, .62), matFrom(T.carpet('#7a1c24', '#1f5d3a'), { rough: .95 }, [LEN / 1.2, 1]), (X0 + X1) / 2, .004, (zPart + HW) / 2, { rx: -Math.PI / 2, cast: false }); cr.material.map.rotation = Math.PI / 2; }
    // curtains on my window and others
    for (let i = 0; i < nb; i++) { const c = bx0 + B * (i + .5); if (cls !== 'plac' && !(i === nb - 1 && nb >= 4)) curtains(g, -1, c, 1.1, winY0, winY1, P.curtain); }
  }

  buildVestibule(g, X0, corridor.z, P, lamps, api);
  const fd = endDoor(g, X1, corridor.z, P, 1, true);
  api.X0 = X0; api.X1 = X1; api.rearX = api.vest.xa; api.frontZ = corridor.z;
  api.endDoors = { front: fd, rear: { leaf: api.vest.gd, closed: api.vest.gd.rotation.y, x: api.vest.xa, z: 0, k: 0 } };
  api.gang = { front: { x: api.vest.xa + .5, z: 0 }, back: { x: X1 - .42, z: corridor.z } };

  // ---------- my table props ----------
  // explicit layout per class so nothing intersects: laptop in front of me, tea at my right hand,
  // cassette by the window, bottle on the far side; "free" spot is where staff put things down.
  let spots;
  if (cls === 'seat') {
    const y = .755;
    spots = { lap: [.75, y, -1.0], tea: [.6, y, -.74], cas: [.6, y, -1.24], bottle: [1.02, y, -1.2], free: [.95, y, -.62] };
  } else {
    const b = api.bay, tw = cls === 'sv' ? .62 : .66, zc = -HW + tw / 2 + .02, y = .7575;
    // table spans x c±.38, z zc±.33; tea in its holder sits by the window like on every RZD table
    spots = { lap: [b.c - .1, y, zc + .1], tea: [b.c - .25, y, zc - .21], cas: [b.c + .06, y, zc - .2], bottle: [b.c + .3, y, zc - .22], free: [b.c + .24, y, zc + .17] };
  }
  const V = a => new THREE.Vector3(...a);
  const faceMe = (o) => { o.rotation.y = Math.atan2(eye.x - o.position.x, eye.z - o.position.z); };
  let cas = null, lap = null;
  if (!opt.guest) {
  const tg = teaGlass(); tg.position.copy(V(spots.tea)); g.add(tg); api.tea = tg;
  cas = cassettePlayer(); cas.group.position.copy(V(spots.cas)); faceMe(cas.group); g.add(cas.group); api.cassette = cas;
  // laptop (focus) — screen hinge on the far side, display facing me
  lap = laptop(); lap.group.position.copy(V(spots.lap)); faceMe(lap.group); g.add(lap.group); api.laptop = lap;
  // A grounded two-pin outlet and a flexible charging lead make the laptop feel plugged in.
  // Keep the outlet on the solid lower wall panel, beneath the window sill.
  const outletX = spots.lap[0] - .13, outletZ = -HW + .025, outletY = .43;
  rbox(g, .12, .105, .025, .012, std({ color: '#e5dfd2', roughness: .65 }), outletX, outletY, outletZ);
  add(g, new THREE.BoxGeometry(.075, .06, .008), std({ color: '#c8c2b7', roughness: .55 }), outletX, outletY, outletZ + .014);
  const socket = std({ color: '#26282a', roughness: .65 });
  for (const dx of [-.018, .018]) add(g, new THREE.SphereGeometry(.005, 8, 6), socket, outletX + dx, outletY, outletZ + .02);
  const plug = new THREE.Mesh(new RoundedBoxGeometry(.034, .026, .018, 2, .004), std({ color: '#26282a', roughness: .55 }));
  plug.position.set(outletX, outletY, outletZ + .035); g.add(plug);
  const cablePath = new THREE.QuadraticBezierCurve3(new THREE.Vector3(outletX, outletY, outletZ + .05), new THREE.Vector3((outletX + spots.lap[0]) / 2, .64, (outletZ + spots.lap[2]) / 2), new THREE.Vector3(spots.lap[0] - .13, spots.lap[1] + .018, spots.lap[2] - .08));
  const cable = new THREE.Mesh(new THREE.TubeGeometry(cablePath, 20, .004, 6, false), std({ color: '#202124', roughness: .72 })); g.add(cable);
  // water bottle
  const [bx, by, bz] = spots.bottle;
  add(g, new THREE.CylinderGeometry(.03, .03, .22, 16), new THREE.MeshPhysicalMaterial({ color: '#cfe8f5', roughness: .05, transparent: true, opacity: .55 }), bx, by + .11, bz);
  add(g, new THREE.CylinderGeometry(.031, .031, .06, 16), std({ color: '#1565c0', roughness: .5 }), bx, by + .12, bz);
  add(g, new THREE.CylinderGeometry(.012, .014, .02, 12), std({ color: '#1565c0' }), bx, by + .23, bz);
  }
  table = V(spots.free);
  api.snack = new THREE.Group(); g.add(api.snack);

  // lights inside the car
  const warm = cls === 'sv' || cls === 'kupe' ? '#ffa848' : '#ffb660';
  const pl = new THREE.PointLight(warm, 0, 6, 2); pl.position.set(eye.x + .6, 2.15, -.4); pl.castShadow = false; g.add(pl);
  const pl2 = new THREE.PointLight(warm, 0, 8, 2); pl2.position.set(eye.x + 3.5, 2.15, .4); g.add(pl2);
  const pl3 = new THREE.PointLight(warm, 0, 8, 2); pl3.position.set(eye.x - 2.5, 2.15, .4); g.add(pl3);
  const nightL = new THREE.PointLight('#5a7cff', 0, 5, 2); nightL.position.set(eye.x + .4, .25, .3); g.add(nightL);
  api.setLights = (level, night = false) => {          // level 0..1 interior lamps
    const k = level; pl.intensity = 4.5 * k; pl2.intensity = 4 * k; pl3.intensity = 4 * k; api.vest.light.intensity = 2.2 * Math.max(k, .12); nightL.intensity = night ? 1.2 : 0;
    lamps.forEach(l => { l.material.emissiveIntensity = (l.userData.base ?? (l.userData.base = l.material.emissiveIntensity)) * (.15 + k * .85); });
  };
  api.setLights(0);

  // my window's blind (nearest left window to my seat) + a few other passengers' blinds half down
  const lw = windows.filter(w => w.blind);
  const mine = lw.reduce((a, b) => Math.abs(b.x - (eye.x + .5)) < Math.abs(a.x - (eye.x + .5)) ? b : a, lw[0]);
  const setB = (w, k) => { const b = w.blind; b.scale.y = Math.max(.001, k); b.userData.bar.scale.y = 1 / b.scale.y; };
  lw.forEach((w, i) => { if (w !== mine) setB(w, (i * 37 % 10) < 3 ? .35 + (i % 3) * .2 : 0); });
  api.blind = 0; api.setBlind = k => { api.blind = k; if (mine) setB(mine, k); };
  api.blindGlow = v => { const m = mine && mine.blind.material; if (m) m.emissiveIntensity = v; };
  api.cls = cls; api.eye = eye; api.baseYaw = baseYaw; api.doorYaw = doorYaw; api.table = table; api.doorStand = doorStand; api.doorFace = doorFace; api.corridor = corridor;
  let tAcc = 0;
  api.update = (dt, t, info) => {
    tAcc += dt; if (cas) cas.update(dt); if (lap) lap.update(dt, t, info);
    if (tAcc > .05) { dyn.forEach(d => d.draw(info.display || ['РЖД'], tAcc)); tAcc = 0; }
    people.forEach((p, i) => { const base = p.root.userData.pose; });
    // tea surface wobble + spoon tilt with the ride
    if (api.tea) { const v = info.vib || 0; api.tea.rotation.z = Math.sin(t * 9.1) * .004 * v; }
    if (api.door) { const o = info.doorOpen || 0; api.door.position.x = api.doorX - o * (api.doorW - .1); }
  };
  return api;
}

// car-end safety kit + signs: extinguisher, emergency hammer, no-smoking sign, bin, schedule frame
function carEnd(g, X1, z, P) {
  // the end wall now has the gangway door at the corridor: extinguisher on the window wall beside it, signs above the door
  const red = std({ color: '#c81e1e', roughness: .35, metalness: .2 }), ez = HW - .1;
  add(g, new THREE.CylinderGeometry(.07, .07, .42, 16), red, X1 - .25, .55, ez);
  add(g, new THREE.CylinderGeometry(.03, .03, .06, 10), std({ color: '#222' }), X1 - .25, .79, ez);
  rbox(g, .1, .18, .03, .01, red, X1 - .25, 1.5, HW - .03);
  z = z - .2; X1 = X1 + .001;
  const sg = (draw) => { const c = T.canvas(128, 128), x = c.getContext('2d'); draw(x); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return std({ map: t, roughness: .5 }); };
  const noSmoke = sg(x => { x.fillStyle = '#fff'; x.fillRect(0, 0, 128, 128); x.fillStyle = '#333'; x.fillRect(28, 58, 62, 12); x.fillStyle = '#c33'; x.fillRect(92, 58, 8, 12); x.strokeStyle = '#d00'; x.lineWidth = 10; x.beginPath(); x.arc(64, 64, 50, 0, 7); x.stroke(); x.beginPath(); x.moveTo(29, 29); x.lineTo(99, 99); x.stroke(); });
  add(g, new THREE.PlaneGeometry(.18, .18), noSmoke, X1 - .035, 2.2, z - .05, { ry: -Math.PI / 2, cast: false });
  const sched = sg(x => { x.fillStyle = '#f4f1e8'; x.fillRect(0, 0, 128, 128); x.fillStyle = '#d71920'; x.fillRect(0, 0, 128, 18); x.fillStyle = '#556'; for (let y = 28; y < 120; y += 9) x.fillRect(8, y, 60 + (y * 7 % 50), 3); });
  void sched;
}
// an end wall with a gangway door (closed; you go through it to the next car)
export const GW = 1.0;            // length of the rubber-bellows gangway between two cars
export function endDoor(g, x, cz, P, dir = 1, bellows = false) {
  const DW = .74, DH = 1.98, zl = cz - DW / 2, zr = cz + DW / 2, paint = P.wall;
  box(g, .06, 2.5, zl + HW, paint, x, 1.25, (zl - HW) / 2); box(g, .06, 2.5, HW - zr, paint, x, 1.25, (zr + HW) / 2); box(g, .06, 2.5 - DH, DW, paint, x, (2.5 + DH) / 2, cz);
  for (const z of [zl, zr]) box(g, .09, DH, .03, P.trimMat || std({ color: '#999', metalness: .8, roughness: .3 }), x, DH / 2, z, { cast: false });
  const glass = std({ color: '#a9bcc8', roughness: .04, metalness: .1, transparent: true, opacity: .16, depthWrite: false });
  const leaf = doorPanel(DW - .02, DH - .02, [.12, 1.0, DW - .14, 1.78], std({ color: '#c7c2b4', roughness: .45 }), glass, 1);
  leaf.rotation.y = -dir * Math.PI / 2; leaf.position.set(x - dir * .02, .01, dir > 0 ? zl + .01 : zr - .01); g.add(leaf);
  // the gangway to the next car (drawn by the car whose front end it is): a rubber bellows tunnel, steel bridge plates, a dim lamp
  let cap = null;
  if (bellows) {
    const z0 = Math.min(-.45, cz - .45), z1 = Math.max(.45, cz + .45), zc = (z0 + z1) / 2, w = z1 - z0, xc = x + GW / 2;
    const belM = signMat(256, 256, (c, W, H) => { c.fillStyle = '#1b1b1c'; c.fillRect(0, 0, W, H); for (let i = 0; i < W; i += 26) { const gr = c.createLinearGradient(i, 0, i + 26, 0); gr.addColorStop(0, '#2c2c2e'); gr.addColorStop(.5, '#0f0f10'); gr.addColorStop(1, '#2c2c2e'); c.fillStyle = gr; c.fillRect(i, 0, 26, H); } });
    belM.roughness = .85; belM.emissive = new THREE.Color('#3a342c'); belM.emissiveMap = belM.map; belM.emissiveIntensity = .55;   // a dim lamp in there: never pitch black
    for (const zz of [z0 - .03, z1 + .03]) add(g, new THREE.PlaneGeometry(GW, 2.2), belM, xc, 1.1, zz, { ry: zz < zc ? 0 : Math.PI, cast: false });
    add(g, new THREE.PlaneGeometry(GW, w + .06), belM, xc, 2.2, zc, { rx: Math.PI / 2, cast: false });
    const plate = std({ color: '#5d6064', metalness: .7, roughness: .45 });
    box(g, GW * .62, .025, w - .1, plate, x + GW * .3, .012, zc, { cast: false }); box(g, GW * .5, .02, w - .14, plate, x + GW * .72, .03, zc, { cast: false });
    box(g, GW + .1, .03, w + .1, std({ color: '#0c0c0c', roughness: 1 }), xc, -.02, zc, { cast: false });
    for (let i = 1; i < 5; i++) for (const zz of [z0, z1]) box(g, .025, 2.18, .035, std({ color: '#242426', roughness: .8 }), x + i * GW / 5, 1.09, zz, { cast: false });
    // the far end of the tunnel: closed with a rubber wall while no car stands behind it (main.js hides it when the next car is shown),
    // otherwise sitting down hides the next car and you look straight through the open bellows into the sky
    cap = add(g, new THREE.PlaneGeometry(w + .06, 2.2), belM, x + GW - .03, 1.1, zc, { ry: -Math.PI / 2, cast: false });
    const lamp = add(g, new THREE.BoxGeometry(.22, .03, .1), std({ color: '#fff', emissive: '#ffe2b0', emissiveIntensity: .7 }), xc, 2.17, zc, { cast: false }); void lamp;
  }
  const closed = leaf.rotation.y;
  return { leaf, closed, x, z: cz, k: 0, cap };
}
function titan(g, x, z, P, ry = 0, sc = 1) {
  // A Soviet/RZD wagon "Титан" water boiler: a brushed stainless cabinet on a plinth with a flue pipe to the roof,
  // a chrome tap with a drip tray and a rack of glass-holders in front, a water-level tube and a temperature display. Its front points along local −x.
  const grp = new THREE.Group(); grp.position.set(x, 0, z); grp.rotation.y = ry; grp.scale.set(sc, 1, 1); g.add(grp);
  const steel = std({ color: '#cfd2d6', metalness: .9, roughness: .3 }), dark = std({ color: '#2b2d30', roughness: .6, metalness: .4 }), chrome = std({ color: '#e8eaec', metalness: 1, roughness: .12 });
  rbox(grp, .32, .1, .42, .01, dark, 0, .05, 0);                                    // plinth
  rbox(grp, .3, 1.4, .38, .02, steel, 0, .8, 0);                                    // body
  rbox(grp, .31, .04, .39, .015, std({ color: '#9ea3a8', metalness: .9, roughness: .35 }), 0, 1.52, 0);   // top plate
  add(grp, new THREE.CylinderGeometry(.04, .04, .85, 14), std({ color: '#6b6f74', metalness: .8, roughness: .45 }), .08, 1.97, 0);   // flue pipe up to the roof
  add(grp, new THREE.CylinderGeometry(.052, .052, .03, 14), dark, .08, 1.56, 0);
  for (let i = 0; i < 5; i++) rbox(grp, .004, .012, .22, .002, dark, -.152, 1.42 - i * .026, 0);   // air slots
  rbox(grp, .02, .05, .13, .008, std({ color: '#c8102e', roughness: .5 }), -.153, 1.2, 0);           // "КИПЯТОК" plate
  // tap: horizontal arm + spout + knob
  add(grp, new THREE.CylinderGeometry(.016, .016, .1, 10), chrome, -.2, 1.0 + .0, 0, { rz: Math.PI / 2 });
  add(grp, new THREE.CylinderGeometry(.013, .013, .06, 10), chrome, -.245, .97, 0);
  add(grp, new THREE.CylinderGeometry(.02, .02, .018, 10), std({ color: '#c8102e', roughness: .4 }), -.2, 1.07, 0);
  // drip tray + glass-holder rack on the front
  rbox(grp, .12, .02, .24, .006, dark, -.2, .78, 0);
  for (const dz of [-.1, 0, .1]) {
    add(grp, new THREE.CylinderGeometry(.03, .026, .085, 14), std({ color: '#d6a640', metalness: .9, roughness: .25 }), -.2, .96 - .3, dz * .0);   // (hidden below: stored holders)
  }
  rbox(grp, .1, .012, .3, .004, steel, -.2, .47, 0);
  for (const dz of [-.11, 0, .11]) {
    add(grp, new THREE.CylinderGeometry(.03, .026, .09, 14), std({ color: '#d6a640', metalness: .9, roughness: .25 }), -.2, .52, dz);                // holder
    add(grp, new THREE.CylinderGeometry(.026, .024, .075, 14), std({ color: '#cfe3ee', transparent: true, opacity: .45, roughness: .05 }), -.2, .55, dz);   // tea glass
  }
  // water-level tube
  add(grp, new THREE.CylinderGeometry(.009, .009, .34, 10), std({ color: '#dff0fa', transparent: true, opacity: .5, roughness: .05 }), -.152, 1.15, .15);
  add(grp, new THREE.CylinderGeometry(.006, .006, .22, 10), std({ color: '#3a86c8', roughness: .3 }), -.152, 1.09, .15);
  // temperature display
  const tempC = T.canvas(128, 64), x2 = tempC.getContext('2d'); x2.fillStyle = '#111'; x2.fillRect(0, 0, 128, 64); x2.fillStyle = '#4caf50'; x2.font = '700 40px Arial'; x2.fillText('97°', 18, 48);
  const tt = new THREE.CanvasTexture(tempC); tt.colorSpace = THREE.SRGBColorSpace;
  add(grp, new THREE.PlaneGeometry(.11, .055), std({ map: tt, emissive: '#fff', emissiveMap: tt, emissiveIntensity: .6 }), -.1521, 1.36, -.06, { ry: -Math.PI / 2, cast: false });
  // a rail-company sticker
  add(grp, new THREE.PlaneGeometry(.09, .06), std({ color: '#c8102e', roughness: .5 }), -.1521, 1.28, .1, { ry: -Math.PI / 2, cast: false });
}
let _hr = null;
function headrestTex() { if (_hr) return _hr; const c = T.canvas(256, 128), x = c.getContext('2d'); x.fillStyle = '#f4f4f2'; x.fillRect(0, 0, 256, 128); x.drawImage(T.rzdLogo(120, 60), 68, 34); _hr = new THREE.CanvasTexture(c); _hr.colorSpace = THREE.SRGBColorSpace; return _hr; }
function numberTex(n) { const c = T.canvas(128, 96), x = c.getContext('2d'); x.fillStyle = '#c9a24a'; x.fillRect(0, 0, 128, 96); x.fillStyle = '#1a1a1a'; x.font = '700 64px Arial'; x.textAlign = 'center'; x.fillText(String(n), 64, 72); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }

function laptop() {
  const g = new THREE.Group();
  const al = std({ color: '#b9bcc0', metalness: .85, roughness: .32 });
  const base = add(g, new RoundedBoxGeometry(.31, .014, .215, 2, .006), al, 0, .007, 0);
  const kb = add(g, new THREE.PlaneGeometry(.27, .1), std({ color: '#1d1e20', roughness: .7 }), 0, .0145, -.025, { rx: -Math.PI / 2, cast: false });
  const pad = add(g, new THREE.PlaneGeometry(.11, .07), std({ color: '#a9acb0', roughness: .3, metalness: .7 }), 0, .0146, .065, { rx: -Math.PI / 2, cast: false });
  const hinge = new THREE.Group(); hinge.position.set(0, .014, -.105); g.add(hinge); hinge.rotation.x = -.32;
  add(hinge, new RoundedBoxGeometry(.31, .2, .007, 2, .005), al, 0, .1, -.003);
  const scr = T.screenTex(512, 330);
  const screen = add(hinge, new THREE.PlaneGeometry(.29, .18), std({ color: '#000', emissive: '#ffffff', emissiveMap: scr.tex, emissiveIntensity: .9, roughness: .15 }), 0, .1, .0006, { cast: false });
  let acc = 0, lines = [], open = 1, openT = 1;
  return {
    group: g,
    setOpen(k) { openT = k; },
    get open() { return open; },
    update(dt, t, info) {
      if (Math.abs(open - openT) > .001) { open += Math.sign(openT - open) * Math.min(Math.abs(openT - open), dt * .9); const e = open * open * (3 - 2 * open); hinge.rotation.x = 1.545 + (-.32 - 1.545) * e; screen.material.emissiveIntensity = .9 * Math.max(0, (open - .5) * 2); }
      acc += dt; if (acc < .25 || open < .5) return; acc = 0;
      const x = scr.g, w = 512, h = 330; const brk = info.phase === 'break';
      x.fillStyle = brk ? '#0d1b26' : '#1e1f24'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#2b2d33'; x.fillRect(0, 0, w, 22); x.fillStyle = '#ff5f57'; x.beginPath(); x.arc(14, 11, 5, 0, 7); x.fill(); x.fillStyle = '#febc2e'; x.beginPath(); x.arc(30, 11, 5, 0, 7); x.fill(); x.fillStyle = '#28c840'; x.beginPath(); x.arc(46, 11, 5, 0, 7); x.fill();
      if (!brk) {
        if (lines.length < 16 || Math.random() < .5) { lines.push({ ind: (Math.random() * 4 | 0) * 16, w: 60 + Math.random() * 260, c: ['#c792ea', '#82aaff', '#c3e88d', '#f78c6c', '#89ddff', '#9aa0a6'][Math.random() * 6 | 0] }); if (lines.length > 16) lines.shift(); }
        lines.forEach((l, i) => { x.fillStyle = l.c; x.fillRect(20 + l.ind, 34 + i * 18, l.w, 8); });
        x.fillStyle = '#fff'; if ((t * 2 | 0) % 2) x.fillRect(20 + (lines.at(-1)?.ind || 0) + (lines.at(-1)?.w || 0) + 4, 34 + (lines.length - 1) * 18, 6, 10);
      } else {
        x.fillStyle = '#e8eef2'; x.font = '600 42px "PingFang SC", sans-serif'; x.textAlign = 'center'; x.fillText('休息一下 ☕', w / 2, h / 2); x.textAlign = 'left';
      }
      scr.tex.needsUpdate = true;
    }
  };
}

// ---------- vestibule (тамбур) beyond the X0 end: swing door from the corridor, exterior doors with windows on both sides,
// gangway door to the next car, emergency brake, and a snack & drinks vending machine in the far corner ----------
const signMat = (w, h, draw, emissive = 0) => { const c = T.canvas(w, h), x = c.getContext('2d'); draw(x, w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return std({ map: t, roughness: .5, ...(emissive ? { emissive: '#ffffff', emissiveMap: t, emissiveIntensity: emissive } : {}) }); };
function doorPanel(w, h, win, mat, glassMat, handleSide = 1) {
  // a door leaf in the XY plane (x 0..w, y 0..h), thickness along z, with a rounded window
  const g = new THREE.Group();
  const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(w, 0); s.lineTo(w, h); s.lineTo(0, h); s.lineTo(0, 0);
  if (win) s.holes.push(rrPath(new THREE.Path(), win[0], win[1], win[2], win[3], .05));
  const geo = new THREE.ExtrudeGeometry(s, { depth: .04, bevelEnabled: true, bevelThickness: .004, bevelSize: .004, bevelSegments: 1 }); geo.translate(0, 0, -.02);
  add(g, geo, mat);
  if (win) {
    const gw = win[2] - win[0], gh = win[3] - win[1];
    add(g, new THREE.PlaneGeometry(gw, gh), glassMat, (win[0] + win[2]) / 2, (win[1] + win[3]) / 2, 0, { cast: false });
    // rubber seal round the glass
    const seal = std({ color: '#1b1b1b', roughness: .8 });
    for (const [x, y, sw, sh] of [[(win[0] + win[2]) / 2, win[1], gw, .015], [(win[0] + win[2]) / 2, win[3], gw, .015], [win[0], (win[1] + win[3]) / 2, .015, gh], [win[2], (win[1] + win[3]) / 2, .015, gh]]) box(g, sw, sh, .05, seal, x, y, 0, { cast: false });
  }
  // lever handle on both faces + kick plate
  const chrome = std({ color: '#cfd3d7', metalness: .95, roughness: .2 });
  const hx = handleSide > 0 ? w - .08 : .08;
  for (const sz of [-1, 1]) { add(g, new THREE.CylinderGeometry(.012, .012, .04, 10), chrome, hx, 1.02, sz * .04, { rx: Math.PI / 2 }); rbox(g, .13, .022, .022, .008, chrome, hx - handleSide * .06, 1.02, sz * .065); }
  box(g, w - .06, .22, .046, std({ color: '#8b9095', metalness: .7, roughness: .45 }), w / 2, .13, 0, { cast: false });
  return g;
}
// the last compartment of every car is the toilet + washroom: a closed door on the corridor, tiles, a toilet, a basin, a frosted window
function toiletBay(g, P, cls, xa, xb, c, zPart, lamps) {
  const B = xb - xa, doorW = .86, tile = std({ color: '#cfd8dc', roughness: .5 }), floor = std({ color: '#59636b', roughness: .6 }), white = std({ color: '#f1f3f4', roughness: .4 });
  box(g, .045, 2.12, zPart + HW, P.wall, xa, 1.06, (zPart - HW) / 2);
  // corridor wall with a closed door and a "free" plate
  box(g, (B - doorW) / 2, 2.12, .05, P.wall, xa + (B - doorW) / 4, 1.06, zPart); box(g, (B - doorW) / 2, 2.12, .05, P.wall, xb - (B - doorW) / 4, 1.06, zPart); box(g, doorW, .14, .05, P.wall, c, 2.05, zPart);
  rbox(g, doorW, 1.98, .04, .01, P.panel, c, .99, zPart + .02); rbox(g, .04, .3, .05, .015, P.trimMat, c + doorW / 2 - .1, 1.0, zPart + .05);
  const pl = add(g, new THREE.PlaneGeometry(.26, .12), (signMat(128, 60, (x, w, h) => { x.fillStyle = '#1d6b3a'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.font = 'bold 30px sans-serif'; x.textAlign = 'center'; x.fillText('WC', w / 2, 30); x.font = '14px sans-serif'; x.fillText('свободно', w / 2, 50); }, 1)), c, 1.6, zPart + .05, { cast: false });
  // inside: tiled walls, floor, toilet, basin, mirror, frosted window on the outer wall
  add(g, new THREE.PlaneGeometry(B, 2 * HW), floor, c, .006, 0, { rx: -Math.PI / 2, cast: false });
  box(g, B - .06, .9, .02, tile, c, .45, -HW + .02, { cast: false }); box(g, .02, .9, HW + zPart - .1, tile, xa + .03, .45, (zPart - HW) / 2, { cast: false });
  const wc = new THREE.Group(); wc.position.set(c + .45, 0, -.45); g.add(wc);
  rbox(wc, .36, .4, .5, .08, white, 0, .2, 0); rbox(wc, .3, .5, .16, .05, white, 0, .6, -.28); rbox(wc, .38, .04, .46, .02, std({ color: '#e3e6e8', roughness: .5 }), 0, .43, .02);
  rbox(g, .52, .14, .4, .04, white, c - .55, .85, -HW + .24); rbox(g, .5, .8, .36, .02, P.panel, c - .55, .4, -HW + .22);
  box(g, .03, .15, .03, std({ color: '#cfd4d8', metalness: .8, roughness: .25 }), c - .55, .98, -HW + .1);
  box(g, .5, .62, .015, std({ color: '#b9c9d2', metalness: .6, roughness: .12 }), c - .55, 1.55, -HW + .03, { cast: false });
  const fr = add(g, new THREE.PlaneGeometry(.95, .62), std({ color: '#d9e6ee', emissive: '#6d8a9a', emissiveIntensity: .35, roughness: .9 }), c + .1, 1.45, -HW + .035, { cast: false });
  const roll = add(g, new THREE.CylinderGeometry(.05, .05, .1, 12), white, c + .85 - .02, .75, -.15, { rz: Math.PI / 2, cast: false });
  const lamp = rbox(g, .4, .04, .2, .02, std({ color: '#fff', emissive: '#d9f0ff', emissiveIntensity: 1.3 }), c, 2.31, -.3, { cast: false }); lamps.push(lamp);
}

function buildVestibule(g, X0, cz, P, lamps, api) {
  const VL = 2.4, xa = X0 - VL, xb = X0, H = 2.3;
  const paint = std({ color: '#b8b3a5', roughness: .65 }), dark = std({ color: '#2a2c2f', roughness: .6 });
  const glass = std({ color: '#a9bcc8', roughness: .04, metalness: .1, transparent: true, opacity: .14, depthWrite: false });
  // ribbed steel floor plate
  const fl = signMat(256, 256, (x, w, h) => { x.fillStyle = '#6d7073'; x.fillRect(0, 0, w, h); for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) { x.save(); x.translate(i * 21.3 + 10, j * 21.3 + 10); x.rotate((i + j) % 2 ? .78 : -.78); x.fillStyle = '#8d9094'; x.fillRect(-7, -1.6, 14, 3.2); x.fillStyle = '#4e5154'; x.fillRect(-7, 1.6, 14, 1.2); x.restore(); } });
  fl.map.wrapS = fl.map.wrapT = THREE.RepeatWrapping; fl.map.repeat.set(VL * 2.5, HW * 5); fl.metalness = .6; fl.roughness = .5; fl.bumpMap = fl.map; fl.bumpScale = 1.5;
  add(g, new THREE.PlaneGeometry(VL, HW * 2), fl, (xa + xb) / 2, .002, 0, { rx: -Math.PI / 2, cast: false });
  box(g, VL, .04, HW * 2, std({ color: '#d9d6cc', roughness: .8 }), (xa + xb) / 2, H + .02, 0, { cast: false });
  const lamp = box(g, .5, .03, .18, std({ color: '#fff', emissive: '#fff1d6', emissiveIntensity: 1.4 }), (xa + xb) / 2, H - .015, 0, { cast: false }); lamps.push(lamp);
  const vl = new THREE.PointLight('#ffe6c0', 0, 4.5, 2); vl.position.set((xa + xb) / 2, H - .2, 0); g.add(vl);
  // end wall of the car (X0) with a doorway at the corridor, and a swing door with a glass panel
  const DW = .74, DH = 1.98;
  const zl = cz - DW / 2, zr = cz + DW / 2;
  box(g, .06, 2.5, zl + HW, P.wall, X0, 1.25, (zl - HW) / 2); box(g, .06, 2.5, HW - zr, P.wall, X0, 1.25, (zr + HW) / 2); box(g, .06, 2.5 - DH, DW, P.wall, X0, (2.5 + DH) / 2, cz);
  for (const z of [zl, zr]) box(g, .09, DH, .03, P.trimMat, X0, DH / 2, z, { cast: false });
  const hinge = new THREE.Group(); hinge.position.set(X0 - .035, 0, zl); g.add(hinge);
  const leaf = doorPanel(DW - .02, DH - .02, [.12, 1.0, DW - .14, 1.78], std({ color: '#c7c2b4', roughness: .45 }), glass, 1);
  leaf.rotation.y = -Math.PI / 2; leaf.position.set(0, .01, .01); hinge.add(leaf);
  // exterior side doors (both sides) with windows: inward-opening leaves hinged toward the gangway end
  const sx0 = X0 - 1.18, sx1 = X0 - .36, sDH = 2.02;
  const sides = [];
  for (const sd of [-1, 1]) {
    const z = sd * HW;
    box(g, sx0 - xa, H, .05, paint, (xa + sx0) / 2, H / 2, z); box(g, xb - sx1, H, .05, paint, (sx1 + xb) / 2, H / 2, z); box(g, sx1 - sx0, H - sDH, .05, paint, (sx0 + sx1) / 2, (H + sDH) / 2, z);
    // step well under the door: you look down at the steps when it's open
    box(g, sx1 - sx0, .02, .32, std({ color: '#3a3d40', metalness: .6, roughness: .5 }), (sx0 + sx1) / 2, -.2, z - sd * .02, { cast: false });
    const h = new THREE.Group(); h.position.set(sx0, 0, z - sd * .035); g.add(h);
    const d = doorPanel(sx1 - sx0, sDH - .01, [.16, 1.08, sx1 - sx0 - .16, 1.82], std({ color: '#9aa1a6', roughness: .5, metalness: .2 }), glass, 1); h.add(d);
    sides.push({ hinge: h, side: sd });
    // handrails beside the door
    add(g, new THREE.CylinderGeometry(.016, .016, 1.0, 10), std({ color: '#cfd3d7', metalness: .95, roughness: .2 }), sx1 + .1, 1.15, z - sd * .07);
  }
  // gangway end wall with a door to the next car (rubber bellows behind its window)
  const gw = .8;
  box(g, .06, H, HW - gw / 2, paint, xa, H / 2, -(HW + gw / 2) / 2); box(g, .06, H, HW - gw / 2, paint, xa, H / 2, (HW + gw / 2) / 2); box(g, .06, H - 1.98, gw, paint, xa, (H + 1.98) / 2, 0);
  const gd = doorPanel(gw - .02, 1.97, [.14, 1.0, gw - .16, 1.78], std({ color: '#c7c2b4', roughness: .45 }), glass, -1); gd.rotation.y = Math.PI / 2; gd.position.set(xa + .03, .005, gw / 2 - .01); g.add(gd);
  const bel = signMat(128, 256, (x, w, h) => { x.fillStyle = '#141414'; x.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 16) { x.fillStyle = '#262626'; x.fillRect(0, y, w, 7); } });
  void bel; if (false) box(g, .02, 2.2, 1.3, bel, xa - .7, 1.1, 0, { cast: false }); box(g, .7, .02, 1.3, dark, xa - .35, 2.2, 0, { cast: false }); box(g, .7, .02, 1.3, std({ color: '#3b3d40', metalness: .5, roughness: .6 }), xa - .35, 0, 0, { cast: false });
  // emergency brake handle (стоп-кран) with its sign, rubbish bin, notice frame
  const red = std({ color: '#c81e1e', roughness: .35 });
  box(g, .05, .08, .2, std({ color: '#555', metalness: .6, roughness: .4 }), xa + .05, 1.9, .95); rbox(g, .04, .05, .2, .02, red, xa + .08, 1.84, .95);
  add(g, new THREE.PlaneGeometry(.26, .12), signMat(256, 118, (x, w, h) => { x.fillStyle = '#c81e1e'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.font = '700 44px Arial'; x.textAlign = 'center'; x.fillText('СТОП-КРАН', w / 2, 58); x.font = '500 20px Arial'; x.fillText('только в экстренных случаях', w / 2, 96); }), xa + .036, 1.66, .95, { ry: Math.PI / 2, cast: false });
  add(g, new THREE.CylinderGeometry(.14, .12, .5, 18), std({ color: '#5a5e64', metalness: .6, roughness: .4 }), xa + .25, .25, 1.15);
  add(g, new THREE.PlaneGeometry(.3, .2), signMat(256, 170, (x, w, h) => { x.fillStyle = '#f4f1e8'; x.fillRect(0, 0, w, h); x.fillStyle = '#d71920'; x.fillRect(0, 0, w, 26); x.fillStyle = '#fff'; x.font = '700 18px Arial'; x.fillText('ПРАВИЛА ПРОЕЗДА', 10, 19); x.fillStyle = '#556'; for (let y = 40; y < 160; y += 11) x.fillRect(10, y, 120 + (y * 13 % 100), 4); }), X0 - .035, 1.5, zr + .34 < HW - .2 ? zr + .34 : zl - .34, { ry: -Math.PI / 2, cast: false });
  // (the snack machine lives in the restaurant car only, so nothing stands next to the exit door)
  // cars without a toilet compartment (seated cars) have the toilet door in the vestibule
  if (api.wcX === undefined) {
    const wx = xa + .6, wz = HW - .03;
    box(g, .74, 2.0, .05, std({ color: '#c3c8cb', roughness: .5 }), wx, 1.0, wz); box(g, .04, .26, .03, std({ color: '#2a2c2f', roughness: .4 }), wx + .27, 1.0, wz - .04);
    add(g, new THREE.PlaneGeometry(.26, .12), signMat(128, 60, (x, w, h) => { x.fillStyle = '#1d6b3a'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.font = 'bold 30px sans-serif'; x.textAlign = 'center'; x.fillText('WC', w / 2, 30); x.font = '14px sans-serif'; x.fillText('свободно', w / 2, 50); }, 1), wx, 1.65, wz - .035, { ry: Math.PI, cast: false });
    api.vestWc = { x: wx, z: wz - .5 };
  }
  api.vest = { gd, xa, xb, cz, DW, door: hinge, sides, light: vl };
}
function vendingMachine() {
  const g = new THREE.Group();
  const D = .62, W = .82, H = 1.86;
  const body = std({ color: '#262a31', roughness: .4, metalness: .45 });
  const fx = D / 2;
  const z0 = -W / 2 + .04, z1 = W / 2 - .3, y0 = .52, y1 = 1.72, cw = z1 - z0;
  // cabinet: a solid back block plus a front frame round the product window (open, so the lit shelves show)
  const FD = .33, bx = fx - FD;
  rbox(g, D - FD, H, W, .02, body, (-D / 2 + bx) / 2, H / 2, 0);
  box(g, FD, H, z0 + W / 2, body, bx + FD / 2, H / 2, (-W / 2 + z0) / 2);
  box(g, FD, H, W / 2 - z1, body, bx + FD / 2, H / 2, (z1 + W / 2) / 2);
  box(g, FD, y0, cw, body, bx + FD / 2, y0 / 2, (z0 + z1) / 2);
  box(g, FD, H - y1, cw, body, bx + FD / 2, (H + y1) / 2, (z0 + z1) / 2);
  // lit product window
  box(g, .02, y1 - y0, cw, std({ color: '#eef1f4', emissive: '#eef4ff', emissiveIntensity: .35, roughness: .6 }), fx - .3, (y0 + y1) / 2, (z0 + z1) / 2, { cast: false });
  box(g, .3, .015, cw, std({ color: '#cfd5da', metalness: .5, roughness: .4 }), fx - .15, y0 - .008, (z0 + z1) / 2, { cast: false });
  for (const zz of [z0 - .005, z1 + .005]) box(g, .3, y1 - y0, .01, std({ color: '#cfd5da', metalness: .5, roughness: .4 }), fx - .15, (y0 + y1) / 2, zz, { cast: false });
  const strip = box(g, .02, .02, cw, std({ color: '#fff', emissive: '#ffffff', emissiveIntensity: 2.2 }), fx - .03, y1 - .02, (z0 + z1) / 2, { cast: false });
  const pl = new THREE.PointLight('#f4f8ff', .22, 1.3, 2); pl.position.set(fx - .04, y1 - .05, (z0 + z1) / 2); g.add(pl);
  // five shelves of products on coil spirals
  const coil = (() => { const pts = []; for (let i = 0; i <= 80; i++) { const a = i / 80 * Math.PI * 2 * 5; pts.push(new THREE.Vector3(-.13 + i / 80 * .26, Math.sin(a) * .028, Math.cos(a) * .028)); } return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, .0016, 5, false); })();
  const steel = std({ color: '#c9cdd1', metalness: .95, roughness: .25 });
  const cols = 4, rowsY = [.56, .8, 1.04, 1.28, 1.5], slots = [];
  const lab = (bg, fg, t) => signMat(64, 64, (x, w, h) => { x.fillStyle = bg; x.fillRect(0, 0, w, h); x.fillStyle = fg; x.font = '700 15px Arial'; x.textAlign = 'center'; x.fillText(t, w / 2, 38); });
  const KINDS = [
    ['water', () => { const m = new THREE.Group(); add(m, new THREE.CylinderGeometry(.028, .028, .17, 16), std({ color: '#d8eef8', roughness: .08, transparent: true, opacity: .6 }), 0, .085, 0); add(m, new THREE.CylinderGeometry(.0285, .0285, .05, 16), lab('#1d6fb8', '#fff', 'ВОДА'), 0, .09, 0); add(m, new THREE.CylinderGeometry(.012, .012, .02, 10), std({ color: '#1d6fb8' }), 0, .18, 0); return m; }],
    ['coffee', () => { const m = new THREE.Group(); add(m, new THREE.CylinderGeometry(.026, .026, .115, 16), lab('#2b2b2e', '#e9c77a', 'КОФЕ'), 0, .058, 0); return m; }],
    ['juice', () => { const m = new THREE.Group(); add(m, new THREE.BoxGeometry(.03, .1, .045), lab('#5aa02c', '#fff', 'СОК'), 0, .05, 0); return m; }],
    ['chips', () => { const m = new THREE.Group(); const gg = new THREE.SphereGeometry(.06, 14, 10); gg.scale(1, 1.35, .32); add(m, gg, std({ color: '#f0b400', roughness: .25, metalness: .4 }), 0, .08, 0); return m; }],
    ['choc', () => { const m = new THREE.Group(); add(m, new THREE.BoxGeometry(.012, .15, .07), lab('#f3efe6', '#b01020', 'ШОК'), 0, .075, 0); return m; }],
    ['wafers', () => { const m = new THREE.Group(); add(m, new THREE.BoxGeometry(.02, .12, .06), std({ color: '#6b3a1e', roughness: .4, metalness: .3 }), 0, .06, 0); return m; }],
    ['noodles', () => { const m = new THREE.Group(); add(m, new THREE.CylinderGeometry(.045, .034, .09, 18), lab('#c8102e', '#fff', 'ЛАПША'), 0, .045, 0); return m; }],
    ['sushki', () => { const m = new THREE.Group(); add(m, new THREE.BoxGeometry(.03, .1, .08), std({ color: '#f1e2c2', roughness: .3, transparent: true, opacity: .85 }), 0, .05, 0); return m; }],
  ];
  const rowKinds = [['noodles', 'noodles', 'sushki', 'sushki'], ['chips', 'chips', 'wafers', 'wafers'], ['choc', 'choc', 'choc', 'wafers'], ['coffee', 'coffee', 'juice', 'juice'], ['water', 'water', 'water', 'juice']];
  rowsY.forEach((y, r) => {
    box(g, .3, .01, cw, std({ color: '#9aa1a8', metalness: .6, roughness: .4 }), fx - .15, y, (z0 + z1) / 2, { cast: false });
    for (let c = 0; c < cols; c++) {
      const z = z0 + cw * (c + .5) / cols;
      const sp = add(g, coil, steel, fx - .15, y + .03, z, { cast: false }); void sp;
      const id = rowKinds[r][c], mk = KINDS.find(k => k[0] === id)[1];
      for (let k = 0; k < 2; k++) { const it = mk(); it.position.set(fx - .22 + k * .1, y + .006, z); it.rotation.y = Math.PI / 2; g.add(it); if (k === 1) slots.push({ id, obj: it, y, z }); }
      // price tag on the shelf edge
      add(g, new THREE.PlaneGeometry(.05, .02), lab('#ffe94a', '#222', String(10 + ((r * 4 + c) % 3) * 5)), fx - .004, y - .004, z, { ry: Math.PI / 2, cast: false });
    }
  });
  add(g, new THREE.PlaneGeometry(cw, y1 - y0), std({ color: '#b8c8d4', roughness: .03, metalness: .2, transparent: true, opacity: .12, depthWrite: false }), fx + .002, (y0 + y1) / 2, (z0 + z1) / 2, { ry: Math.PI / 2, cast: false });
  // header sign
  add(g, new THREE.PlaneGeometry(W - .06, .11), signMat(512, 68, (x, w, h) => { x.fillStyle = '#c8102e'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.font = '700 40px Arial'; x.textAlign = 'center'; x.fillText('СНЕКИ · НАПИТКИ', w / 2, 48); }, .8), fx + .003, 1.79, 0, { ry: Math.PI / 2, cast: false });
  // control column: screen, keypad, card reader, coin slot
  const pz = W / 2 - .15;
  const scr = T.canvas(256, 96), sx = scr.getContext('2d'), stex = new THREE.CanvasTexture(scr); stex.colorSpace = THREE.SRGBColorSpace;
  const drawScreen = (a, b = '') => { sx.fillStyle = '#06140a'; sx.fillRect(0, 0, 256, 96); sx.fillStyle = '#5dff8a'; sx.font = '700 26px Arial'; sx.textAlign = 'center'; sx.fillText(a, 128, 40); sx.font = '500 20px Arial'; sx.fillText(b, 128, 74); stex.needsUpdate = true; };
  drawScreen('ВЫБЕРИТЕ', 'ТОВАР');
  box(g, .01, .9, .22, std({ color: '#1a1c20', roughness: .5 }), fx + .004, 1.18, pz, { cast: false });
  add(g, new THREE.PlaneGeometry(.16, .06), std({ map: stex, emissive: '#ffffff', emissiveMap: stex, emissiveIntensity: .9 }), fx + .011, 1.5, pz, { ry: Math.PI / 2, cast: false });
  const key = std({ color: '#c9ccd0', metalness: .8, roughness: .3 });
  for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) rbox(g, .012, .028, .036, .005, key, fx + .014, 1.38 - r * .04, pz - .045 + c * .045);
  add(g, new THREE.PlaneGeometry(.12, .08), signMat(128, 86, (x, w, h) => { x.fillStyle = '#2a2d33'; x.fillRect(0, 0, w, h); x.strokeStyle = '#8fd3ff'; x.lineWidth = 4; for (let i = 0; i < 3; i++) { x.beginPath(); x.arc(46, 43, 10 + i * 10, -.8, .8); x.stroke(); } x.fillStyle = '#8fd3ff'; x.font = '600 14px Arial'; x.fillText('КАРТА', 74, 48); }, .4), fx + .011, 1.15, pz, { ry: Math.PI / 2, cast: false });
  box(g, .012, .045, .006, std({ color: '#111' }), fx + .012, 1.02, pz - .03, { cast: false }); box(g, .012, .012, .09, std({ color: '#111' }), fx + .012, .94, pz, { cast: false });
  // pickup flap at the bottom
  box(g, .02, .2, cw, std({ color: '#0e0f11', roughness: .7 }), fx - .005, .3, (z0 + z1) / 2, { cast: false });
  const flap = add(g, new THREE.PlaneGeometry(cw - .04, .18), std({ color: '#333840', roughness: .4, metalness: .5, transparent: true, opacity: .85 }), fx + .006, .3, (z0 + z1) / 2, { ry: Math.PI / 2, cast: false });
  add(g, new THREE.PlaneGeometry(.2, .03), signMat(256, 38, (x, w, h) => { x.fillStyle = '#262a31'; x.fillRect(0, 0, w, h); x.fillStyle = '#ddd'; x.font = '600 22px Arial'; x.textAlign = 'center'; x.fillText('ВЗЯТЬ ТОВАР ▼', w / 2, 27); }), fx + .004, .43, (z0 + z1) / 2, { ry: Math.PI / 2, cast: false });
  return { group: g, slots, drawScreen, flap, bin: new THREE.Vector3(fx - .06, .3, (z0 + z1) / 2) };
}

// ---------- the restaurant car (вагон-ресторан): 5 tables a side with white cloths and little lamps, a bar counter,
// an open kitchen with a cook at the stove, and a side passage past the kitchen to the next car ----------
export function buildDiner() {
  const g = new THREE.Group(); g.name = 'diner';
  const LEN = 15, X0 = -7.5, X1 = 7.5, H = 2.15, KX = 3.55, PZ = .95;   // KX: bar counter front; PZ: passage line past the kitchen
  const wood = T.wood('#7a4a2a', '#5a3218');
  const P = { wall: std({ map: wood.map, color: '#e3cfae', roughness: .55 }), panel: std({ color: '#5b2f22', roughness: .6 }), trimMat: std({ color: '#c9a24a', metalness: .85, roughness: .3 }), sill: std({ color: '#4a2a15', roughness: .4 }), blindCol: '#7a2034' };
  const lamps = [], windows = [], people = [];
  const api = { group: g, cls: 'dining', lamps, windows, people, X0, X1 };
  add(g, new THREE.PlaneGeometry(LEN, HW * 2), std({ map: T.planks('#4a3222').map, roughness: .8 }), 0, 0, 0, { rx: -Math.PI / 2, cast: false });
  add(g, new THREE.PlaneGeometry(KX - X0, .9), matFrom(T.carpet('#7a1c24', '#c9a24a'), { rough: .95 }, [(KX - X0) / 1.2, 1]), (X0 + KX) / 2, .004, 0, { rx: -Math.PI / 2, cast: false });
  const Rr = 3.51, half = Math.asin(HW / Rr), cg = new THREE.CylinderGeometry(Rr, Rr, LEN, 32, 1, true, Math.PI / 2 - half, half * 2); cg.rotateZ(Math.PI / 2);
  add(g, cg, std({ color: '#efe3c8', roughness: .6, side: THREE.BackSide }), 0, 2.45 - Rr, 0);
  for (const sd of [-1, 1]) box(g, LEN, .06, .05, P.trimMat, 0, H + .02, sd * (HW - .02), { cast: false });
  // windows: one per table in the hall, two small ones in the kitchen
  const tx = []; for (let k = 0; k < 5; k++) tx.push(X0 + 1.25 + k * 1.95);
  const hallW = tx.map(x => ({ x0: x - .66, x1: x + .66, y0: .86, y1: 1.74, r: .12 }));
  const kitW = [{ x0: 4.4, x1: 5.3, y0: 1.0, y1: 1.7, r: .1 }, { x0: 6.0, x1: 6.9, y0: 1.0, y1: 1.7, r: .1 }];
  for (const sd of [-1, 1]) { const ws = (sd < 0 ? hallW.slice(1) : hallW).concat(kitW); sideWall(g, sd, X0, X1, H + .05, ws, P.wall); box(g, KX - X0, .62, .03, P.panel, (X0 + KX) / 2, .33, sd * (HW - .015), { cast: false }); for (const w of ws) windows.push(windowAt(g, sd, (w.x0 + w.x1) / 2, w.x1 - w.x0, w.y0, w.y1, P, { noSill: w.y0 > .9 })); for (const w of hallW) curtains(g, sd, (w.x0 + w.x1) / 2, 1.32, w.y0, w.y1, '#7a2034', .6); }
  // tables, benches facing each other across each table
  const cloth = std({ color: '#f4f1ea', roughness: .9 }), seatM = std({ color: '#7a2a30', roughness: .55 }), brass = P.trimMat;
  const shadeM = () => std({ color: '#f6e7c8', emissive: '#ffcf8a', emissiveIntensity: .75, roughness: .8, side: THREE.DoubleSide });
  api.tables = [];
  tx.forEach((x, ti) => [-1, 1].forEach(sd => {
    if (ti === 0 && sd < 0) return;                                  // this corner holds the vending machine
    const tz = sd * (HW - .4);
    rbox(g, .74, .04, .6, .015, cloth, x, .74, tz); box(g, .76, .14, .015, cloth, x, .67, tz - sd * .3, { cast: false });
    add(g, new THREE.CylinderGeometry(.04, .05, .72, 12), std({ color: '#2a2a2a', metalness: .6, roughness: .4 }), x, .36, tz);
    add(g, new THREE.CylinderGeometry(.03, .045, .03, 16), brass, x, .775, tz + sd * .2); add(g, new THREE.CylinderGeometry(.007, .007, .2, 8), brass, x, .87, tz + sd * .2);
    lamps.push(add(g, new THREE.CylinderGeometry(.05, .09, .1, 18, 1, true), shadeM(), x, .99, tz + sd * .2, { cast: false }));
    add(g, new THREE.CylinderGeometry(.018, .026, .12, 12), std({ color: '#dfe8ef', transparent: true, opacity: .5, roughness: .05 }), x + .2, .82, tz + sd * .17);
    add(g, new THREE.SphereGeometry(.028, 10, 8), std({ color: ['#c8102e', '#e8c23a', '#f4f1ea'][(ti + (sd > 0 ? 1 : 0)) % 3], roughness: .7 }), x + .2, .9, tz + sd * .17);
    rbox(g, .06, .08, .035, .01, std({ color: '#c9ccd0', metalness: .9, roughness: .25 }), x - .22, .8, tz + sd * .2);
    for (const bx of [-1, 1]) { const sx = x + bx * .6; rbox(g, .42, .1, .6, .04, seatM, sx, .45, tz); rbox(g, .09, .58, .6, .04, seatM, sx + bx * .2, .84, tz); box(g, .38, .4, .56, P.panel, sx, .2, tz); }
    api.tables.push({ n: api.tables.length + 1, x, z: tz, sd, busy: false });
  }));
  // diners at some tables
  const occ = [[0, 1, -1, 'sit'], [1, 1, 1, 'sitphone'], [2, -1, 1, 'sit'], [2, -1, -1, 'sitread'], [4, 1, -1, 'sit']];
  for (const [ti, sd, bx, pose] of occ) {
    const T0 = api.tables.find(t => t.x === tx[ti] && t.sd === sd); T0.busy = true;
    const p = makePerson({ female: (ti + bx) % 2 === 0 }); p.pose(pose, ti * 2 + bx); p.root.position.set(T0.x + bx * .56, 0, T0.z); p.root.rotation.y = bx > 0 ? -Math.PI / 2 : Math.PI / 2; g.add(p.root); people.push(p);
    const plate = add(g, new THREE.CylinderGeometry(.11, .08, .015, 24), std({ color: '#fbfaf6', roughness: .25 }), T0.x + bx * .17, .768, T0.z); void plate;
  }
  // the snack & drinks vending machine, against the window wall at the hall end, facing the aisle
  { const vm = vendingMachine(); vm.group.position.set(tx[0] + .05, 0, -HW + .34); vm.group.rotation.y = -Math.PI / 2; g.add(vm.group); api.vending = vm; api.vendSpot = { x: tx[0] + .05, z: -.34 }; }
  // bar counter across the car, leaving the passage at z > .6
  const ctrW = HW + .6, ctrZ = -HW + ctrW / 2;
  rbox(g, .5, 1.02, ctrW, .03, std({ map: wood.map, color: '#8a5a3a', roughness: .45 }), KX + .25, .51, ctrZ);
  rbox(g, .62, .05, ctrW + .06, .02, std({ color: '#2a1a12', roughness: .25, metalness: .1 }), KX + .25, 1.045, ctrZ);
  box(g, .04, .06, ctrW, brass, KX - .02, .1, ctrZ, { cast: false });
  const sam = new THREE.Group(); sam.position.set(KX + .25, 1.07, -1.05); g.add(sam);
  add(sam, new THREE.CylinderGeometry(.1, .14, .07, 20), brass, 0, .035, 0); add(sam, new THREE.SphereGeometry(.15, 20, 14), brass, 0, .22, 0); add(sam, new THREE.CylinderGeometry(.06, .09, .1, 16), brass, 0, .39, 0);
  add(sam, new THREE.CylinderGeometry(.011, .011, .13, 8), brass, -.18, .15, 0, { rz: Math.PI / 2 }); add(sam, new THREE.SphereGeometry(.026, 10, 8), std({ color: '#111' }), -.25, .15, 0);
  api.titanTap = new THREE.Vector3(KX + .25 - .25, 1.2, -1.05);
  add(g, new THREE.BoxGeometry(.36, .26, .5), std({ color: '#cfe3ea', transparent: true, opacity: .22, roughness: .05, depthWrite: false }), KX + .25, 1.2, -.35, { cast: false });
  for (let i = 0; i < 3; i++) add(g, new THREE.CylinderGeometry(.065, .065, .06, 16), std({ color: ['#f2d8b0', '#5a3320', '#e8b0b8'][i], roughness: .6 }), KX + .25, 1.1, -.52 + i * .17);
  for (let i = 0; i < 5; i++) add(g, new THREE.CylinderGeometry(.024, .021, .09, 12), std({ color: '#e8f2f6', transparent: true, opacity: .5, roughness: .05 }), KX + .1, 1.115, .05 + i * .06 - .2);
  // kitchen wall along the passage (glass above 1.1 m so you see the cook), and the end wall with shelves
  const kz = .5;
  box(g, X1 - (KX + .5), 1.1, .05, P.panel, (KX + .5 + X1) / 2, .55, kz);
  add(g, new THREE.PlaneGeometry(X1 - (KX + .5) - .1, .95), std({ color: '#cfe3ea', transparent: true, opacity: .14, roughness: .03, depthWrite: false }), (KX + .5 + X1) / 2, 1.58, kz, { cast: false });
  box(g, X1 - (KX + .5), .05, .07, brass, (KX + .5 + X1) / 2, 1.1, kz, { cast: false });
  const steel = std({ color: '#b9bec4', metalness: .85, roughness: .3 });
  // stove + pans along the kitchen's window side, a worktop, the cold cabinet, shelves with bottles at the end
  rbox(g, 1.6, .88, .62, .02, steel, 6.0, .44, -HW + .34); box(g, 1.55, .02, .58, std({ color: '#222', roughness: .5 }), 6.0, .89, -HW + .34);
  const pan = new THREE.Group(); pan.position.set(5.7, .91, -HW + .38); g.add(pan);
  add(pan, new THREE.CylinderGeometry(.13, .11, .05, 24, 1, true), std({ color: '#2a2a2a', metalness: .7, roughness: .4, side: THREE.DoubleSide }), 0, .03, 0); add(pan, new THREE.CircleGeometry(.11, 24), std({ color: '#2a2a2a', metalness: .7, roughness: .4 }), 0, .006, 0, { rx: -Math.PI / 2 });
  add(pan, new THREE.CylinderGeometry(.012, .012, .22, 8), std({ color: '#111' }), .22, .04, 0, { rz: Math.PI / 2 });
  const fry = add(pan, new THREE.CircleGeometry(.09, 20), std({ color: '#c98a3a', roughness: .5 }), 0, .012, 0, { rx: -Math.PI / 2 }); fry.visible = false;
  add(g, new THREE.CylinderGeometry(.14, .14, .26, 20), steel, 6.35, 1.02, -HW + .38);
  rbox(g, 1.1, .88, .55, .02, steel, 6.9 - .55, .44, kz - .33);
  box(g, .5, 1.9, .6, std({ color: '#e8e8e6', roughness: .4, metalness: .2 }), X1 - .3, .95, -HW + .35);
  for (const y of [1.35, 1.7]) box(g, .9, .025, .25, P.panel, 5.0, y, -HW + .14);
  for (let i = 0; i < 6; i++) add(g, new THREE.CylinderGeometry(.03, .03, .18, 10), std({ color: ['#2f5a3a', '#7a2a1a', '#d9c27a'][i % 3], roughness: .2 }), 4.65 + i * .13, 1.455, -HW + .14);
  // the cook at the stove, the waitress by the counter
  const cook = makePerson({ female: false }); cook.pose('stand', 0); cook.root.position.set(5.75, 0, -HW + .95); cook.root.rotation.y = Math.PI; g.add(cook.root); people.push(cook);
  const capM = std({ color: '#ffffff', roughness: .8 }); const cap = add(g, new THREE.CylinderGeometry(.1, .09, .16, 16), capM, 5.75, 1.83, -HW + .95); void cap;
  const wait = makePerson({ female: true }); wait.pose('stand', 1); wait.root.position.set(KX + .85, 0, -.55); wait.root.rotation.y = -Math.PI / 2; g.add(wait.root); people.push(wait);
  // menu board above the counter
  const menu = T.canvas(512, 320), mx = menu.getContext('2d'); mx.fillStyle = '#1d2a22'; mx.fillRect(0, 0, 512, 320); mx.strokeStyle = '#c9a24a'; mx.lineWidth = 6; mx.strokeRect(8, 8, 496, 304);
  mx.fillStyle = '#f2e6c8'; mx.font = '700 42px Georgia'; mx.textAlign = 'center'; mx.fillText('РЕСТОРАН', 256, 58); mx.font = '500 25px Georgia';
  [['Борщ со сметаной', '350'], ['Пельмени', '420'], ['Котлета с пюре', '450'], ['Блины', '250'], ['Чай / Кофе', '60']].forEach(([a, b], i) => { mx.textAlign = 'left'; mx.fillText(a, 34, 108 + i * 42); mx.textAlign = 'right'; mx.fillText(b + ' ₽', 478, 108 + i * 42); });
  const mt = new THREE.CanvasTexture(menu); mt.colorSpace = THREE.SRGBColorSpace;
  add(g, new THREE.PlaneGeometry(.8, .5), std({ map: mt, roughness: .7 }), KX + .02, 1.82, -.55, { ry: -Math.PI / 2, cast: false });
  box(g, .04, .62, .9, P.panel, KX + .04, 1.82, -.55, { cast: false });
  // gangway doors: hall end at the aisle, kitchen end at the passage
  api.endDoors = { rear: endDoor(g, X0, 0, P, -1), front: endDoor(g, X1, PZ, P, 1, true) }; api.rearX = X0; api.frontZ = PZ;
  // ceiling lights
  for (let x = X0 + 1; x < X1; x += 2.1) lamps.push(rbox(g, .6, .04, .28, .02, std({ color: '#fff', emissive: '#ffd59a', emissiveIntensity: .8 }), x, 2.31, x > KX ? -.3 : 0, { cast: false }));
  const pls = [-5, -1.5, 2, 5.6].map(x => { const l = new THREE.PointLight('#ffb867', 0, 8, 2); l.position.set(x, 2.1, 0); g.add(l); return l; });
  api.setLights = (k) => {
    const v = Math.max(k, .3);
    pls.forEach(l => l.intensity = 2.6 * v);
    lamps.forEach(l => { l.material.emissiveIntensity = (l.userData.base ?? (l.userData.base = l.material.emissiveIntensity)) * (.35 + v * .65); });
  };
  api.setLights(.9);
  api.corridor = { z: 0 }; api.KX = KX; api.PZ = PZ;
  api.counter = { x: KX - .42, z: -.35 };
  api.gang = { front: { x: X0 + .45, z: 0 }, back: { x: X1 - .45, z: PZ } };
  api.cook = cook; api.pan = pan; api.fry = fry; api.wait = wait;
  api.update = (dt, t) => { const c = api.cooking; cook.root.rotation.y = Math.PI + (c ? Math.sin(t * 2.3) * .15 : 0); pan.position.x = 5.7 + (c ? Math.sin(t * 9) * .012 : 0); fry.visible = !!c; };
  return api;
}
