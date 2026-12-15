// Exterior train models: our train (loco + coaches or EMU) and oncoming freight trains.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from './tex.js';
import { bendPatch } from './bend.js';

const std = o => new THREE.MeshStandardMaterial(o);
const RB = (w, h, d, r, seg = 3) => new RoundedBoxGeometry(w, h, d, seg, r);
const merge = l => mergeGeometries(l.map(g => g.index ? g.toNonIndexed() : g), false);
const COACH = 24.5, GAP = .9, DOOR_W = .95, DOOR_Y0 = 1.1, DOOR_Y1 = 3.2;

let M = null;
function mats() {
  if (M) return M;
  M = {
    under: std({ color: '#2a2b2e', roughness: .8, metalness: .3 }),
    bogie: std({ color: '#1e1f22', roughness: .7, metalness: .5 }),
    wheel: std({ color: '#5a5650', roughness: .4, metalness: .8 }),
    roof: std({ color: '#8a9097', roughness: .55, metalness: .5 }),
    glass: std({ color: '#0e151b', roughness: .05, metalness: .6, envMapIntensity: 1.4 }),
    frame: std({ color: '#3a3d42', roughness: .4, metalness: .6 }),
    bellow: std({ color: '#151515', roughness: .95 }),
    redFace: std({ color: '#c81e24', roughness: .35, metalness: .3 }),
    headlight: std({ color: '#fff', emissive: '#fff7e0', emissiveIntensity: 3 }),
    tail: std({ color: '#300', emissive: '#ff2020', emissiveIntensity: 2 }),
    panto: std({ color: '#3a3a3a', metalness: .8, roughness: .4 }),
    step: std({ color: '#3b3e43', metalness: .6, roughness: .55 }),
    rail: std({ color: '#c9ccd0', metalness: .9, roughness: .25 }),
    plate: std({ map: plateTex(), roughness: .45 }),
    doorPanel: std({ color: '#8f969d', roughness: .4, metalness: .5 }),
    vWall: std({ color: '#d3cfc4', roughness: .6, emissive: '#8a7350', emissiveIntensity: .75 }),
    vFloor: std({ color: '#4a4c4f', roughness: .9, emissive: '#3a2f20', emissiveIntensity: .7 }),
    vDoor: std({ color: '#a7a9a6', roughness: .45, metalness: .3, emissive: '#5c4c34', emissiveIntensity: .7 }),
    vGlow: std({ color: '#222', emissive: '#ffe2b0', emissiveIntensity: 1.1 }),
    vLamp: std({ color: '#fff', emissive: '#fff1d2', emissiveIntensity: 2.2 }),
  };
  // passenger windows: dark glass by day, warm cabin glow behind it at night / in tunnels
  M.win = [0, 1, 2, 3].map(v => std({ color: '#0e151b', roughness: .06, metalness: .55, envMapIntensity: 1.4, emissive: '#ffffff', emissiveMap: winTex(v), emissiveIntensity: 0 }));
  return M;
}
// cabin seen through a window: warm ceiling light, seat backs / berths, curtains on some
function winTex(v) {
  const c = T.canvas(128, 96), g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 96); gr.addColorStop(0, '#ffd9a0'); gr.addColorStop(.45, '#e9a95e'); gr.addColorStop(1, '#5a3a20');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 96);
  g.fillStyle = 'rgba(255,240,210,.9)'; g.fillRect(0, 2, 128, 6);                       // ceiling lamp line
  if (v === 3) { g.fillStyle = '#120c08'; g.fillRect(0, 0, 128, 96); g.fillStyle = 'rgba(80,110,255,.25)'; g.fillRect(0, 70, 128, 26); }   // lights off, blue night light
  else {
    g.fillStyle = 'rgba(40,25,15,.75)';
    if (v === 0) { for (const x of [10, 70]) { g.fillRect(x, 48, 46, 48); g.beginPath(); g.ellipse(x + 23, 48, 23, 9, 0, 0, 7); g.fill(); } }          // seat backs
    else { g.fillRect(0, 60, 128, 8); g.fillRect(0, 30, 128, 5); g.beginPath(); g.ellipse(84, 52, 9, 11, 0, 0, 7); g.fill(); g.fillRect(74, 60, 22, 36); } // berths + passenger
    if (v === 2) { g.fillStyle = 'rgba(60,20,25,.85)'; g.fillRect(0, 0, 34, 96); g.fillRect(94, 0, 34, 96); g.fillStyle = 'rgba(255,255,255,.15)'; for (let x = 4; x < 34; x += 7) g.fillRect(x, 0, 2, 96); for (let x = 98; x < 128; x += 7) g.fillRect(x, 0, 2, 96); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function plateTex() {
  const c = T.canvas(256, 64), g = c.getContext('2d'); g.fillStyle = '#e8ebee'; g.fillRect(0, 0, 256, 64); g.fillStyle = '#d71920'; g.fillRect(0, 0, 14, 64);
  g.fillStyle = '#1d2530'; g.font = '700 30px Arial'; g.fillText('РЖД  ФПК', 28, 43);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function numTex(n) {
  const c = T.canvas(64, 64), g = c.getContext('2d'); g.fillStyle = '#1d2530'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#fff'; g.font = '700 40px Arial'; g.textAlign = 'center'; g.fillText(String(n).padStart(2, '0'), 32, 46);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// interior glow 0..1 for every passenger window in every train
export function setTrainLights(k) { const m = mats(); m.win.forEach((w, i) => w.emissiveIntensity = (i === 3 ? .5 : 1.25) * k); }
function bogie(x, wheelsArr) {
  const m = mats(), g = new THREE.Group(); g.position.set(x, .55, 0);
  const fr = new THREE.Mesh(new THREE.BoxGeometry(3.2, .45, 2.4), m.bogie); g.add(fr);
  for (const dx of [-1.2, 1.2]) for (const dz of [-.8, .8]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(.48, .48, .14, 20), m.wheel); w.rotation.x = Math.PI / 2; w.position.set(dx, -.07, dz); g.add(w); wheelsArr.push(w);
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(.7, .06, .16), m.under); spoke.position.copy(w.position); g.add(spoke); wheelsArr.push(spoke); spoke.userData.spoke = true;
  }
  for (const dz of [-1.25, 1.25]) { const spr = new THREE.Mesh(new THREE.CylinderGeometry(.13, .13, .35, 10), std({ color: '#7a2a1a', roughness: .6 })); spr.position.set(0, .2, dz); g.add(spr); }
  return g;
}

function coach(kind, i, windowsPerSide = 9) {
  const m = mats(), g = new THREE.Group(), wheels = [], doors = [];
  const liv = T.livery(kind === 'lastochka' ? 'lastochka' : kind === 'sapsan' ? 'sapsan' : 'coach');
  const body = new THREE.Mesh(RB(COACH, 3.0, 3.12, .28, 4), [std({ map: liv, roughness: .35, metalness: .25 })]);
  body.material = std({ map: liv, roughness: .35, metalness: .25 });
  // real door openings: the shell is cut away behind each door (the doors and a lit vestibule fill the hole)
  body.material.onBeforeCompile = sh => {
    bendPatch(sh);                     // a custom hook replaces the default one: keep following the curve of the track
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vShell;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvShell = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vShell;').replace('void main() {', `void main() {
      if (abs(vShell.z) > 1.2 && abs(abs(vShell.x) - ${(COACH / 2 - 1.1).toFixed(3)}) < ${(DOOR_W / 2).toFixed(3)} && vShell.y > ${(DOOR_Y0 - 2.55).toFixed(3)} && vShell.y < ${(DOOR_Y1 - 2.55).toFixed(3)}) discard;`);
  };
  body.material.customProgramCacheKey = () => 'coach-door-holes';
  body.position.y = 2.55; g.add(body);
  // roof
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, COACH - .4, 24, 1, false, Math.PI / 2 - .62, 1.24), m.roof); roof.geometry.rotateZ(Math.PI / 2); roof.position.set(0, 4.05 - 2.6 + .03, 0); roof.scale.set(1, 1, 1); g.add(roof);
  for (const ax of [-7, 7]) { const ac = new THREE.Mesh(RB(2.4, .35, 1.6, .1), m.roof); ac.position.set(ax, 4.25, 0); g.add(ac); }
  // windows on both sides
  const wy = kind === 'coach' ? 2.95 : 2.85, wh = kind === 'coach' ? .82 : 1.0;
  for (const sd of [-1, 1]) {
    for (let k = 0; k < windowsPerSide; k++) {
      const x = -COACH / 2 + 3.2 + k * ((COACH - 6.4) / (windowsPerSide - 1));
      const h = (i * 31 + k * 17 + (sd > 0 ? 7 : 0)) % 23, v = kind !== 'coach' ? (h < 2 ? 3 : 0) : (h < 3 ? 3 : h < 9 ? 2 : 1);
      const w = new THREE.Mesh(RB(1.15, wh, .06, .1), m.win[v]); w.position.set(x, wy, sd * 1.56); g.add(w);
      const f = new THREE.Mesh(RB(1.25, wh + .1, .04, .12), m.frame); f.position.set(x, wy, sd * 1.545); g.add(f);
    }
    for (const dx of [-COACH / 2 + 1.1, COACH / 2 - 1.1]) {
      // classic coaches: the door swings inward into the vestibule; EMUs (Сапсан, Ласточка): a plug door slides along the side
      const swing = kind === 'coach', hs = Math.sign(dx), door = new THREE.Group(); g.add(door);
      const off = swing ? -hs * DOOR_W / 2 : 0;
      door.position.set(swing ? dx + hs * DOOR_W / 2 : dx, 0, sd * 1.565);
      const panel = new THREE.Mesh(RB(DOOR_W, DOOR_Y1 - DOOR_Y0, .05, .05), m.doorPanel); panel.position.set(off, (DOOR_Y0 + DOOR_Y1) / 2, 0); door.add(panel);
      const glass = new THREE.Mesh(RB(.5, .6, .06, .05), m.glass); glass.position.set(off, 2.7, sd * .012); door.add(glass);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(.025, .23, .025), m.rail); handle.position.set(swing ? -hs * (DOOR_W - .13) : .34, 2.2, sd * .045); door.add(handle);
      doors.push({ group: door, x: door.position.x, dir: -hs, sd, swing, ang: -sd * hs * 1.62 });   // plug doors slide toward the middle, never past the coach end
      g.add(vestibule(dx, sd));
    }
  }
  const under = new THREE.Mesh(new THREE.BoxGeometry(COACH - 7, .6, 2.6), m.under); under.position.y = 1.0; g.add(under);
  // --- detail: door steps + grab rails, underframe equipment, roof gutters/vents, plates, tail lamps
  for (const sd of [-1, 1]) for (const dx of [-COACH / 2 + 1.1, COACH / 2 - 1.1]) {
    const doorEdge = new THREE.Mesh(new THREE.BoxGeometry(.035, 2.12, .04), m.frame); doorEdge.position.set(dx + .48, 2.15, sd * 1.59); g.add(doorEdge);
    for (let st = 0; st < 3; st++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(.8, .04, .26), m.step); s.position.set(dx, .55 + st * .3, sd * (1.42 + st * .03)); g.add(s);
      const nosing = new THREE.Mesh(new THREE.BoxGeometry(.72, .012, .012), std({ color: '#d9b43b', roughness: .55, metalness: .25 })); nosing.position.set(dx, .575 + st * .3, sd * (1.55 + st * .03)); g.add(nosing);
    }
    for (const rx of [-.55, .55]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(.022, .022, 1.5, 8), m.rail); r.position.set(dx + rx, 1.95, sd * 1.63); g.add(r); }
  }
  // connector housings and flexible air/electrical lines at each coach end
  for (const end of [-1, 1]) {
    const coupler = new THREE.Mesh(new THREE.BoxGeometry(.62, .2, .24), std({ color: '#303236', roughness: .7, metalness: .55 })); coupler.position.set(end * (COACH / 2 + .27), 1.12, 0); g.add(coupler);
    const knuckle = new THREE.Mesh(new THREE.BoxGeometry(.22, .16, .2), std({ color: '#45484b', roughness: .65, metalness: .6 })); knuckle.position.set(end * (COACH / 2 + .58), 1.12, 0); g.add(knuckle);
    for (const side of [-1, 1]) {
      const hose = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
        new THREE.Vector3(end * (COACH / 2 - .08), .92, side * .2),
        new THREE.Vector3(end * (COACH / 2 + .18), .72, side * .22),
        new THREE.Vector3(end * (COACH / 2 + .48), .82, side * .2),
      ]), 10, .025, 6, false), std({ color: side < 0 ? '#9c2525' : '#25282c', roughness: .8 })); g.add(hose);
    }
  }
  const eq = [[-5.6, 1.6, .55, 1.8, m.under], [-3.2, 1.1, .7, 2.0, m.bogie], [-1.2, 2.2, .5, 1.6, m.under], [1.8, 1.4, .65, 2.1, m.step], [4.4, 1.2, .5, 1.7, m.under], [6.0, .8, .45, 1.2, m.bogie]];
  for (const [x, l, h, d, mt] of eq) { const b = new THREE.Mesh(new THREE.BoxGeometry(l, h, d), mt); b.position.set(x, .95 - h / 2 + .25, 0); g.add(b); }
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(.42, .42, 2.6, 16), m.under); tank.rotation.z = Math.PI / 2; tank.position.set(.2, .85, 0); g.add(tank);
  for (const sd of [-1, 1]) { const gut = new THREE.Mesh(new THREE.BoxGeometry(COACH - .6, .05, .06), m.frame); gut.position.set(0, 4.03, sd * 1.5); g.add(gut); }
  for (let x = -9; x <= 9; x += 3) { if (Math.abs(Math.abs(x) - 7) < 1.6) continue; const vt = new THREE.Mesh(new THREE.CylinderGeometry(.16, .2, .14, 12), m.roof); vt.position.set(x, 4.2, (x / 3 & 1) ? .35 : -.35); g.add(vt); }
  if (kind === 'coach') for (const sd of [-1, 1]) {
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(1.6, .4), m.plate); pl.position.set(0, 2.2, sd * 1.592); pl.rotation.y = sd > 0 ? 0 : Math.PI; g.add(pl);
    const nm = new THREE.Mesh(new THREE.PlaneGeometry(.34, .34), std({ map: numTex(i + 1), roughness: .5 })); nm.position.set(-COACH / 2 + 2.05, 3.1, sd * 1.592); nm.rotation.y = sd > 0 ? 0 : Math.PI; g.add(nm);
  }
  for (const bx of [-8.7, 8.7]) g.add(bogie(bx, wheels));
  const bel = new THREE.Mesh(new THREE.BoxGeometry(.9, 2.6, 2.2), m.bellow); bel.position.set(COACH / 2 + .35, 2.55, 0); g.add(bel);
  if ((kind === 'sapsan' && (i === 2 || i === 5)) || (kind === 'lastochka' && i === 2)) panto(g, 5, 4.18, 1);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData.wheels = wheels; g.userData.doors = doors; return g;
}

// ---------- lofted streamlined cab (superellipse sections, vertex-coloured livery) ----------
function loft(len, dir, sec, col, segs = 56, ring = 112) {
  const pos = [], cols = [], idx = [], C = new THREE.Color();
  const pt = (s, a) => { const ca = Math.cos(a), sa = Math.sin(a), e = 2 / s.n; return [Math.sign(ca) * Math.pow(Math.abs(ca), e) * s.w / 2, (s.yb + s.yt) / 2 + Math.sign(sa) * Math.pow(Math.abs(sa), e) * (s.yt - s.yb) / 2]; };
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, s = sec(t), x = dir * t * len;
    for (let j = 0; j < ring; j++) { const a = j / ring * Math.PI * 2, [z, y] = pt(s, a); pos.push(x, y, z); col(t, a, y, s, C); cols.push(C.r, C.g, C.b); }
  }
  for (let i = 0; i < segs; i++) for (let j = 0; j < ring; j++) {
    const a = i * ring + j, b = (i + 1) * ring + j, c = (i + 1) * ring + (j + 1) % ring, d = i * ring + (j + 1) % ring;
    if (dir > 0) idx.push(a, b, d, b, c, d); else idx.push(a, d, b, b, d, c);
  }
  // flat-ish front cap
  const s1 = sec(1), ci = pos.length / 3; pos.push(dir * len, (s1.yb + s1.yt) / 2, 0); col(1.01, Math.PI * 1.5, (s1.yb + s1.yt) / 2, s1, C); cols.push(C.r, C.g, C.b);
  const last = segs * ring;
  for (let j = 0; j < ring; j++) { const p = last + j, q = last + (j + 1) % ring; if (dir > 0) idx.push(ci, q, p); else idx.push(ci, p, q); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)); g.setIndex(idx); g.computeVertexNormals();
  return new THREE.Mesh(g, std({ vertexColors: true, roughness: .28, metalness: .35 }));
}
// single-arm pantograph raised to the contact wire (5.75 m above rail)
function panto(g, x, roofY, dir = 1) {
  const m = mats(), p = new THREE.Group(); p.position.set(x, roofY, 0); g.add(p);
  for (const z of [-.55, .55]) { const ins = new THREE.Mesh(new THREE.CylinderGeometry(.06, .07, .28, 10), std({ color: '#7a3a2a', roughness: .5 })); ins.position.set(0, .14, z); p.add(ins); }
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.5, .08, 1.3), m.panto); base.position.y = .3; p.add(base);
  const H = 5.75 - roofY - .38, L1 = 1.75, k = Math.min(.98, (H * .52) / L1), a1 = Math.asin(k);
  const lo = new THREE.Mesh(new THREE.CylinderGeometry(.045, .055, L1, 8), m.panto); lo.rotation.z = dir * (Math.PI / 2 - a1); lo.position.set(-dir * Math.cos(a1) * L1 / 2, .34 + Math.sin(a1) * L1 / 2, 0); p.add(lo);
  const ex = -dir * Math.cos(a1) * L1, ey = .34 + Math.sin(a1) * L1, hy = H + .32, L2 = Math.hypot(ex, hy - ey) ;
  const up = new THREE.Mesh(new THREE.CylinderGeometry(.03, .035, L2, 8), m.panto); up.position.set(ex / 2, (ey + hy) / 2, 0); up.rotation.z = Math.atan2(-ex, hy - ey) * -1; p.add(up);
  const head = new THREE.Mesh(new THREE.BoxGeometry(.28, .06, 1.7), std({ color: '#2a2a2a', metalness: .6, roughness: .4 })); head.position.set(0, hy + .02, 0); p.add(head);
  for (const z of [-.95, .95]) { const horn = new THREE.Mesh(new THREE.TorusGeometry(.12, .02, 6, 10, Math.PI), m.panto); horn.position.set(0, hy - .05, z); horn.rotation.y = Math.PI / 2; horn.rotation.z = z > 0 ? -Math.PI / 2 : Math.PI / 2; p.add(horn); }
  return p;
}
const cHex = (C, h) => C.set(h);

function locoEP20() {
  // ЭП20 (TRANS MASH): grey/white body with red band, red streamlined cabs, two pantographs, louvres
  const m = mats(), g = new THREE.Group(), wheels = [], BL = 19.0, CL = 2.7;
  const side = T.livery('coach');
  const body = new THREE.Mesh(RB(BL, 3.15, 3.1, .12, 3), std({ map: side, roughness: .35, metalness: .3 })); body.position.set(0, 2.68, 0); g.add(body);
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, BL, 24, 1, false, Math.PI / 2 - .64, 1.28), m.roof); roof.geometry.rotateZ(Math.PI / 2); roof.position.set(0, 4.26 - 2.4 + .02, 0); g.add(roof);
  for (const dir of [-1, 1]) {
    const cab = loft(CL, dir, t => ({ w: 3.1 - .25 * t * t, yb: 1.1 + .05 * t, yt: 4.25 - 1.15 * Math.pow(t, 1.25), n: 5.5 - 1.3 * t }), (t, a, y, s, C) => {
      const top = Math.sin(a), front = t > .22;
      if (t > .3 && t <= 1 && top > .2 && y > 2.95) cHex(C, '#0d1319');             // big wrap windshield
      else if (front) cHex(C, y < 1.55 ? '#2b2d31' : '#c81e24');
      else if (y > 1.6 && y < 2.05) cHex(C, '#c81e24'); else if (y <= 1.6) cHex(C, '#7e858d'); else cHex(C, '#d5d8dc');
    });
    cab.position.set(dir * BL / 2, 0, 0); g.add(cab);
    const fx = dir * (BL / 2 + CL);
    // headlights low + roof light, buffer beam, coupler, snow plough
    for (const dz of [-1.0, 1.0]) { const hl = new THREE.Mesh(new THREE.CircleGeometry(.11, 16), dir > 0 ? m.headlight : m.tail); hl.position.set(fx + dir * .015, 2.05, dz); hl.rotation.y = dir * Math.PI / 2; g.add(hl); const hl2 = hl.clone(); hl2.position.z = dz * .75; g.add(hl2); }
    if (dir > 0) { const top = new THREE.Mesh(new THREE.CircleGeometry(.13, 16), m.headlight); top.position.set(fx - dir * .55, 3.25, 0); top.rotation.y = dir * Math.PI / 2 - dir * .5; g.add(top); }
    const logo = new THREE.Mesh(new THREE.PlaneGeometry(.95, .48), std({ map: new THREE.CanvasTexture(T.rzdLogo(256, 128, null, '#ffffff')), transparent: true, roughness: .4 })); logo.position.set(fx + dir * .02, 2.55, 0); logo.rotation.y = dir * Math.PI / 2; g.add(logo);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(.35, .45, 2.9), m.under); beam.position.set(fx - dir * .1, 1.0, 0); g.add(beam);
    const coup = new THREE.Mesh(new THREE.BoxGeometry(.6, .25, .3), std({ color: '#3a3a3a', metalness: .6, roughness: .5 })); coup.position.set(fx + dir * .2, 1.0, 0); g.add(coup);
    const plough = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, .55, 3, 1), std({ color: '#c81e24', roughness: .5, metalness: .3 })); plough.scale.set(.45, 1, 1); plough.rotation.y = dir > 0 ? 0 : Math.PI; plough.position.set(fx - dir * .35, .52, 0); g.add(plough);
    // cab side windows + door + handrails
    for (const sd of [-1, 1]) {
      const w = new THREE.Mesh(RB(.9, .7, .05, .08), m.glass); w.position.set(dir * (BL / 2 - .6), 3.3, sd * 1.56); g.add(w);
      const d = new THREE.Mesh(RB(.75, 2.0, .04, .05), std({ color: '#b9bec4', roughness: .4, metalness: .5 })); d.position.set(dir * (BL / 2 - 1.7), 2.3, sd * 1.56); g.add(d);
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, 1.4, 6), m.panto); rail.position.set(dir * (BL / 2 - 1.25), 2.1, sd * 1.6); g.add(rail);
    }
  }
  // machine-room louvres along both sides
  const louv = std({ color: '#2f3236', roughness: .6, metalness: .4 });
  for (const sd of [-1, 1]) for (let k = 0; k < 5; k++) { const lv = new THREE.Mesh(new THREE.BoxGeometry(1.5, .95, .04), louv); lv.position.set(-5.4 + k * 2.7, 3.35, sd * 1.565); g.add(lv); for (let r = 0; r < 6; r++) { const sl = new THREE.Mesh(new THREE.BoxGeometry(1.45, .02, .05), m.frame); sl.position.set(-5.4 + k * 2.7, 2.95 + r * .15, sd * 1.58); g.add(sl); } }
  // roof equipment: breakers, resistors, insulators
  for (const rx of [-1.5, 1.5]) { const bx = new THREE.Mesh(RB(1.6, .35, 1.4, .08), m.roof); bx.position.set(rx, 4.35, 0); g.add(bx); }
  const bus = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, 10, 6), m.panto); bus.rotation.z = Math.PI / 2; bus.position.set(0, 4.6, .35); g.add(bus);
  panto(g, -5.2, 4.28, 1); const p2 = panto(g, 5.2, 4.28, -1); p2.visible = false;   // rear pantograph raised, front one folded
  const pf = new THREE.Mesh(new THREE.BoxGeometry(1.8, .1, .25), m.panto); pf.position.set(5.2, 4.62, 0); g.add(pf);
  const under = new THREE.Mesh(new THREE.BoxGeometry(BL - 4, .8, 2.6), m.under); under.position.y = 1.05; g.add(under);
  for (const bx of [-6.6, 0, 6.6]) g.add(bogie(bx, wheels));
  const tank = new THREE.Mesh(new THREE.BoxGeometry(5, .6, 2.2), m.under); tank.position.set(-3.3, .75, 0); g.add(tank);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData.wheels = wheels; g.userData.len = BL + CL * 2; return g;
}

function emuHead(kind, dir) {
  // Сапсан (Velaro RUS) / Ласточка (Desiro RUS) head car with a lofted aerodynamic nose
  const m = mats(), g = new THREE.Group(), wheels = [];
  const liv = T.livery(kind), sap = kind === 'sapsan';
  const L = 26, NL = sap ? 7.2 : 4.2, BL = L - NL;
  const body = new THREE.Mesh(RB(BL, 3.0, 3.12, .3, 4), std({ map: liv, roughness: .3, metalness: .25 })); body.position.set(-dir * NL / 2, 2.55, 0); g.add(body);
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, BL - .4, 24, 1, false, Math.PI / 2 - .62, 1.24), m.roof); roof.geometry.rotateZ(Math.PI / 2); roof.position.set(-dir * NL / 2, 4.05 - 2.6 + .03, 0); g.add(roof);
  const x0 = dir * (BL / 2 - NL / 2);
  const sec = sap
    ? t => ({ w: 3.12 * (1 - .74 * Math.pow(t, 2.1)), yb: 1.05 + .12 * t * t, yt: 4.05 - 2.45 * Math.pow(t, 1.3), n: 5 - 2.4 * t })
    : t => ({ w: 3.12 * (1 - .3 * Math.pow(t, 2)), yb: 1.05 + .05 * t, yt: 4.05 - 1.75 * Math.pow(t, 1.15), n: 5 - 1.4 * t });
  const nose = loft(NL, dir, sec, (t, a, y, s, C) => {
    const top = Math.sin(a), yc = (s.yb + s.yt) / 2;
    const ws = sap ? (t > .2 && t < .58 && top > .15) : (t > .25 && t < .9 && top > .25);
    if (ws) cHex(C, '#0b1016');
    else if (!sap && t > .85) cHex(C, '#d71920');
    else if (y < s.yb + .3) cHex(C, '#8a9098');
    else if (sap && y > 1.6 && y < 2.2 && t < .75) cHex(C, '#d71920');
    else if (!sap && y > 1.75 && y < 2.05) cHex(C, '#d71920');
    else if (t < .2 && y > 2.49 && y < 3.15) cHex(C, '#1b1f26');
    else cHex(C, sap ? '#f1f2f4' : '#eef0f2');
  });
  nose.position.x = x0; g.add(nose);
  // headlights in the nose sides
  const ht = sap ? .78 : .93, s = sec(ht);
  for (const dz of [-1, 1]) { const hl = new THREE.Mesh(new THREE.SphereGeometry(sap ? .1 : .12, 12, 8), dir > 0 ? m.headlight : m.tail); hl.scale.set(.4, .7, 1.4); hl.position.set(x0 + dir * ht * NL, (s.yb + s.yt) / 2 - .05, dz * s.w * .36); g.add(hl); }
  const under = new THREE.Mesh(new THREE.BoxGeometry(BL - 6, .6, 2.6), m.under); under.position.set(-dir * NL / 2, 1.0, 0); g.add(under);
  for (const bx of [-dir * 9, dir * 4.5]) g.add(bogie(bx, wheels));
  for (const sd of [-1, 1]) for (let k = 0; k < 6; k++) { const x = -dir * NL / 2 - (BL - 6) / 2 + 2.5 + k * 2.6; const w = new THREE.Mesh(RB(1.9, 1.0, .06, .12), m.glass); w.position.set(x, 2.85, sd * 1.56); g.add(w); }
  if (!sap) panto(g, -dir * 7, 4.1, dir);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData.wheels = wheels; g.userData.len = L; return g;
}

// our train. myCar = index of the coach the passenger is in (its centre will be at x=0)
// behind an open door: the lit end vestibule of the coach (floor, walls, the inner door), so the way in is plain to see from the platform
function vestibule(dx, sd) {
  const m = mats(), v = new THREE.Group(), D = 1.05, W = DOOR_W + .06, H = DOOR_Y1 - DOOR_Y0, cy = (DOOR_Y0 + DOOR_Y1) / 2, inz = -sd;
  v.position.set(dx, 0, sd * 1.5);
  const box = (w, h, d, x, y, z, mt) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mt); b.position.set(x, y, z); v.add(b); return b; };
  box(W, .05, D, 0, DOOR_Y0 - .02, inz * D / 2, m.vFloor);                       // ribbed rubber floor
  box(W, .05, D, 0, DOOR_Y1 + .03, inz * D / 2, m.vWall);                        // ceiling
  for (const sx of [-1, 1]) box(.03, H + .1, D, sx * W / 2, cy, inz * D / 2, m.vWall);
  box(W, H + .1, .03, 0, cy, inz * D, m.vWall);                                   // the far wall…
  box(.68, 1.95, .02, 0, DOOR_Y0 + .99, inz * (D - .03), m.vDoor);               // …with the door into the corridor
  box(.36, .5, .025, 0, 2.62, inz * (D - .045), m.vGlow);                       // its window, the corridor lit behind
  box(.36, .025, .16, 0, DOOR_Y1 - .01, inz * .45, m.vLamp);                     // ceiling lamp
  box(W - .1, .1, .03, 0, DOOR_Y0 + .06, inz * (D - .02), m.step);              // kick plate
  v.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
  return v;
}

export function buildTrain(trainType, cls) {
  const g = new THREE.Group(); g.name = 'train';
  const wheels = [], doors = []; let x = 0;
  const cars = [];
  if (cls === 'seat') {
    const kind = trainType === 'Сапсан' ? 'sapsan' : 'lastochka';
    const n = kind === 'sapsan' ? 8 : 5;
    for (let i = 0; i < n; i++) {
      let c;
      if (i === 0) c = emuHead(kind, 1); else if (i === n - 1) c = emuHead(kind, -1); else c = coach(kind, i, 8);
      cars.push(c);
    }
  } else {
    cars.push(locoEP20());
    for (let i = 0; i < 12; i++) cars.push(coach('coach', i, 9));
  }
  // place from the front (+X) backwards
  const myIdx = cls === 'seat' ? 2 : 5;
  let cursor = 0; const centers = [];
  cars.forEach((c, i) => { const L = c.userData.len || COACH; centers.push(cursor - L / 2); cursor -= L + GAP; });
  const shift = -centers[myIdx];
  cars.forEach((c, i) => { c.position.x = centers[i] + shift; g.add(c); wheels.push(...c.userData.wheels); doors.push(...(c.userData.doors || [])); });
  g.userData.frontX = shift; g.userData.rearX = cursor + shift;
  g.userData.consist = { n: cars.length, my: myIdx, first: cls === 'seat' ? 0 : 1 };
  g.userData.update = (dt, speed) => { const a = speed * dt / .48; wheels.forEach(w => { if (w.userData.spoke) w.rotation.z -= a; else w.rotation.y -= a; }); };
  // only the platform side (−z) opens; swing doors turn in on their hinge, plug doors step out and slide
  g.userData.setDoors = open => {
    const k = THREE.MathUtils.clamp(open, 0, 1), e = k * k * (3 - 2 * k);
    doors.forEach(d => { const kk = d.sd < 0 ? e : 0; if (d.swing) d.group.rotation.y = d.ang * kk; else { d.group.position.x = d.x + d.dir * .9 * Math.max(0, kk * 1.1 - .1); d.group.position.z = d.sd * (1.565 + .06 * Math.min(1, kk * 6)); } });
  };
  return g;
}

// ---------- oncoming freight ----------
function freightGeos() {
  const tank = (() => { const c = new THREE.CylinderGeometry(1.45, 1.45, 11.5, 20); c.rotateZ(Math.PI / 2); c.translate(0, 2.9, 0); const f = new THREE.BoxGeometry(13.5, .5, 2.6); f.translate(0, 1.2, 0); const d = new THREE.CylinderGeometry(.45, .45, .4, 12); d.translate(0, 4.4, 0); return merge([c, f, d]); })();
  const box = (() => { const b = new THREE.BoxGeometry(13.6, 3.1, 3.0); b.translate(0, 2.9, 0); const f = new THREE.BoxGeometry(13.8, .5, 2.6); f.translate(0, 1.2, 0); return merge([b, f]); })();
  const gond = (() => { const parts = []; const fl = new THREE.BoxGeometry(12.5, .3, 3.0); fl.translate(0, 1.5, 0); parts.push(fl); for (const z of [-1.45, 1.45]) { const s = new THREE.BoxGeometry(12.5, 2.0, .1); s.translate(0, 2.5, z); parts.push(s); } for (const x of [-6.2, 6.2]) { const s = new THREE.BoxGeometry(.1, 2.0, 3.0); s.translate(x, 2.5, 0); parts.push(s); } return merge(parts); })();
  const coal = (() => { const c = new THREE.BoxGeometry(12.2, .6, 2.8, 12, 1, 4); const p = c.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setY(i, p.getY(i) + Math.sin(p.getX(i) * .8) * .25 + .2); c.computeVertexNormals(); c.translate(0, 3.2, 0); return c; })();
  const hopper = (() => { const b = new THREE.BoxGeometry(12.5, 2.4, 3.1); b.translate(0, 3.3, 0); const h = new THREE.CylinderGeometry(1.4, .4, 1.4, 4, 1); h.rotateY(Math.PI / 4); const hs = []; for (const x of [-4, 0, 4]) { const k = h.clone(); k.translate(x, 1.6, 0); hs.push(k); } const rf = new THREE.CylinderGeometry(1.55, 1.55, 12.5, 16, 1, false, 0, Math.PI); rf.rotateZ(Math.PI / 2); rf.scale(1, .35, 1); rf.translate(0, 4.5, 0); return merge([b, ...hs, rf]); })();
  const flat = (() => { const f = new THREE.BoxGeometry(13.6, .5, 2.8); f.translate(0, 1.3, 0); return f; })();
  const cont = (() => { const c = new THREE.BoxGeometry(6.0, 2.6, 2.44); c.translate(0, 2.85, 0); return c; })();
  const bog = (() => { const l = []; for (const x of [-4.6, 4.6]) { const b = new THREE.BoxGeometry(2.4, .7, 2.2); b.translate(x, .5, 0); l.push(b); } return merge(l); })();
  return { tank, box, gond, coal, hopper, flat, cont, bog };
}
let FG = null;
export function makeFreight(seed, length = 45) {
  FG = FG || freightGeos();
  const R = T.rng(seed), g = new THREE.Group();
  const types = [];
  const kind = R();
  for (let i = 0; i < length; i++) { const r = R(); types.push(kind < .3 ? (r < .85 ? 'tank' : 'box') : kind < .55 ? (r < .8 ? 'gond' : 'hopper') : kind < .75 ? (r < .7 ? 'flat' : 'box') : ['tank', 'box', 'gond', 'hopper', 'flat'][(r * 5) | 0]); }
  const counts = {}; types.forEach(t => counts[t] = (counts[t] || 0) + 1);
  const mats2 = { tank: std({ color: '#1d1d1f', roughness: .45, metalness: .4 }), box: std({ color: '#6d3a26', roughness: .8 }), gond: std({ color: '#3f5a3a', roughness: .8 }), coal: std({ color: '#121212', roughness: .95 }), hopper: std({ color: '#8a8e92', roughness: .7 }), flat: std({ color: '#3a2f28', roughness: .8 }), cont: std({ color: '#ffffff', roughness: .6, metalness: .3 }), bog: std({ color: '#1a1a1a', roughness: .8 }) };
  const ims = {};
  const mk = (k, n) => { const im = new THREE.InstancedMesh(FG[k], mats2[k], n); im.castShadow = true; im.frustumCulled = false; g.add(im); ims[k] = { im, i: 0 }; };
  for (const [k, n] of Object.entries(counts)) mk(k, n);
  mk('bog', length); if (counts.gond) mk('coal', counts.gond); if (counts.flat) mk('cont', counts.flat * 2);
  const M4 = new THREE.Matrix4(), col = new THREE.Color();
  let x = 0;
  // locomotive (2ES6 style, two sections)
  for (let s = 0; s < 2; s++) { const loco = new THREE.Group(); const b = new THREE.Mesh(RB(16, 3.2, 3.1, .2), std({ color: s ? '#2f5d8a' : '#2f5d8a', roughness: .4, metalness: .3 })); b.position.y = 2.7; loco.add(b); const f = new THREE.Mesh(RB(1.2, 3.2, 3.1, .2), std({ color: '#c81e24', roughness: .4 })); f.position.set(-8, 2.7, 0); loco.add(f); const w = new THREE.Mesh(RB(.1, 1, 2.6, .05), mats().glass); w.position.set(-8.62, 3.4, 0); loco.add(w); const hl = new THREE.Mesh(new THREE.CircleGeometry(.15, 12), mats().headlight); hl.position.set(-8.62, 1.9, 0); hl.rotation.y = -Math.PI / 2; if (!s) loco.add(hl); loco.position.x = x + 8; loco.rotation.y = s ? Math.PI : 0; g.add(loco); x += 16.6; }
  const contCols = ['#c62828', '#1565c0', '#2e7d32', '#f9a825', '#6d4c41', '#00838f', '#37474f'];
  types.forEach((t, i) => {
    const cx = x + 7.2;
    M4.makeTranslation(cx, 0, 0); ims[t].im.setMatrixAt(ims[t].i++, M4);
    ims.bog.im.setMatrixAt(ims.bog.i++, M4);
    if (t === 'gond') ims.coal.im.setMatrixAt(ims.coal.i++, M4);
    if (t === 'flat') for (const dx of [-3.2, 3.2]) { M4.makeTranslation(cx + dx, 0, 0); ims.cont.im.setColorAt(ims.cont.i, col.set(contCols[(R() * contCols.length) | 0])); ims.cont.im.setMatrixAt(ims.cont.i++, M4); }
    x += 14.4;
  });
  g.userData.len = x; return g;
}
