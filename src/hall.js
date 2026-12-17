// The station hall you start every ride in: in through the entrance doors, find the ticket gate, have the ticket checked,
// walk on to the platform. Hall-local frame: floor y=0, the entrance wall at z=+13 (you start here looking toward -z),
// the ticket gates in a line at z=GATE_Z, the platform doors in the back wall at z=-13. Lit by emissive surfaces only
// (adds no lights, so no shader ever recompiles when it is shown).
import * as THREE from 'three';
import * as T from './tex.js';
import { makePerson } from './people.js';

export const HALL = { W: 15, D: 13, H: 7.5, GATE_Z: -3.5, LANES: [-1.8, -.6, .6, 1.8], START: { x: 0, z: 11.6, yaw: 0 }, DOOR_X: 0, DOOR_Z: -12.4 };

const std = o => new THREE.MeshStandardMaterial(o);
const box = (p, w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); p.add(m); return m; };
const ctex = (c, rx = 1, ry = 1) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); return t; };
// a lit surface that needs no lamp: its own colour is also its glow
const GL = .5;                       // self-glow scale: the halls were washed out, light and shade now do more of the work
const lit = (color, glow = .5, o = {}) => std({ color, emissive: color, emissiveIntensity: glow * GL, roughness: .8, ...o });
const litMap = (map, glow = .5, o = {}) => std({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: glow * GL, roughness: .8, ...o });

function signTex(w, h, draw) { const c = T.canvas(w, h), x = c.getContext('2d'); draw(x, w, h); return ctex(c); }
function sign(g, wm, hm, px, draw, x, y, z, ry = 0, glow = .9) {
  const t = signTex(px, Math.round(px * hm / wm), draw);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(wm, hm), std({ map: t, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: glow, roughness: .6 }));
  m.position.set(x, y, z); m.rotation.y = ry; g.add(m); return m;
}
const panel = (bg, fg, ru, zh, arrow) => (c, W, H) => {
  c.fillStyle = bg; c.fillRect(0, 0, W, H); c.fillStyle = fg; c.textAlign = 'center';
  c.font = `700 ${H * .38}px Arial`; c.fillText(ru, W / 2, H * .46); c.font = `600 ${H * .3}px "PingFang SC", Arial`; c.fillText(zh + (arrow ? '  ' + arrow : ''), W / 2, H * .82);
};

export function buildHall(o = {}) {
  const g = new THREE.Group(), { W, D, H, GATE_Z, LANES } = HALL;
  const api = { group: g, passed: false, crossed: false, lane: -1 };
  const pn = (bg, fg, ru, zh, arrow) => o.cn ? panel(bg, fg, zh, ru, arrow) : panel(bg, fg, ru, zh, arrow);      // Chinese side: the Chinese line goes on top, big

  // ---- shell ----
  const tile = (() => { const c = T.canvas(256, 256), x = c.getContext('2d'); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const v = 206 + ((i + j) & 1 ? -14 : 0) + ((i * 7 + j * 3) % 5) * 2; x.fillStyle = `rgb(${v},${v - 4},${v - 12})`; x.fillRect(i * 64, j * 64, 64, 64); } x.strokeStyle = '#8f8a80'; x.lineWidth = 2; for (let i = 0; i <= 4; i++) { x.beginPath(); x.moveTo(i * 64, 0); x.lineTo(i * 64, 256); x.moveTo(0, i * 64); x.lineTo(256, i * 64); x.stroke(); } return ctex(c, W * 2 / 4, D * 2 / 4); })();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, D * 2), std({ map: tile, emissive: '#ffffff', emissiveMap: tile, emissiveIntensity: .2, roughness: .4, metalness: .05 }));
  floor.rotation.x = -Math.PI / 2; g.add(floor);
  const wallM = lit('#e9dfc7', .55), wallLow = lit('#8a7a5e', .4), ceilM = lit('#f3efe4', .9), trim = lit('#b8a888', .4);
  const wall = (w, h, x, y, z, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallM); m.position.set(x, y, z); m.rotation.y = ry; g.add(m); return m; };
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, D * 2), ceilM); ceil.position.y = H; ceil.rotation.x = Math.PI / 2; g.add(ceil);
  wall(D * 2, H, -W, H / 2, 0, Math.PI / 2); wall(D * 2, H, W, H / 2, 0, -Math.PI / 2);                // side walls
  // wainscot + cornice
  for (const sx of [-1, 1]) { box(g, .1, 1.1, D * 2, wallLow, sx * (W - .04), .55, 0); box(g, .16, .22, D * 2, trim, sx * (W - .06), H - .11, 0); }
  // entrance wall (z=+D): big glass doors, daylight (or the night street) beyond
  const outside = (() => { const c = T.canvas(512, 256), x = c.getContext('2d'); const day = !o.night; const gr = x.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, day ? '#cfe0ee' : '#0b1228'); gr.addColorStop(1, day ? '#f1f4f5' : '#1d2542'); x.fillStyle = gr; x.fillRect(0, 0, 512, 256); x.fillStyle = day ? '#a7b2bd' : '#05070f'; for (let i = 0; i < 24; i++) { const h = 40 + (i * 37 % 70); x.fillRect(i * 22, 190 - h, 18, h + 70); if (!day) { x.fillStyle = '#ffd98a'; for (let k = 0; k < 4; k++) x.fillRect(i * 22 + 3 + (k % 2) * 8, 190 - h + 8 + k * 14, 4, 6); x.fillStyle = '#05070f'; } } x.fillStyle = day ? '#d9dee3' : '#171d33'; x.fillRect(0, 214, 512, 42); return ctex(c); })();
  const out = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, H), std({ map: outside, emissive: '#ffffff', emissiveMap: outside, emissiveIntensity: o.night ? .8 : 1, roughness: 1 })); out.position.set(0, H / 2, D + 2.5); out.rotation.y = Math.PI; g.add(out);
  const frameM = std({ color: '#2b2f36', roughness: .5, metalness: .6, emissive: '#1a1d22', emissiveIntensity: .4 }), glassM = std({ color: '#cfe4f0', transparent: true, opacity: .14, roughness: .05, metalness: .1, depthWrite: false });
  for (let i = -5; i <= 5; i++) box(g, .12, 5.4, .14, frameM, i * 2.6, 2.7, D);                                  // mullions
  box(g, W * 2, .16, .16, frameM, 0, 5.4, D); box(g, W * 2, .12, .12, frameM, 0, 1.2, D);
  const gl = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, 5.4), glassM); gl.position.set(0, 2.7, D - .02); gl.rotation.y = Math.PI; g.add(gl);
  wall(W * 2, H - 5.4, 0, 5.4 + (H - 5.4) / 2, D, Math.PI);
  box(g, W * 2, 1.2, .3, wallLow, 0, .6, D - .12);
  // the doors you came in by (shut leaf frames, a handle bar each)
  for (const dx of [-1.9, -.65, .65, 1.9]) { box(g, 1.1, 2.4, .05, frameM, dx, 1.2, D - .06); const gm = new THREE.Mesh(new THREE.PlaneGeometry(.98, 2.26), glassM); gm.position.set(dx, 1.2, D - .1); gm.rotation.y = Math.PI; g.add(gm); box(g, .04, .9, .06, lit('#d9d9d9', .5), dx + (dx < 0 ? .42 : -.42), 1.15, D - .14); }
  sign(g, 7, 1.0, 1024, pn('#14304f', '#ffffff', 'ВОКЗАЛ · ' + (o.stRu || ''), (o.stZh || '车站') + ' · 出口 / ВЫХОД'), 0, 4.55, D - .2, Math.PI);
  // back wall (z=-D): the platform doors in the middle
  const back = std({ color: '#e9dfc7', emissive: '#e9dfc7', emissiveIntensity: .26, roughness: .8 });
  for (const [sx, w] of [[-1, W - 3.2], [1, W - 3.2]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, H), back); m.position.set(sx * (W + 3.2) / 2 - 0, H / 2, -D); g.add(m); }
  const topB = new THREE.Mesh(new THREE.PlaneGeometry(6.4, H - 3.4), back); topB.position.set(0, 3.4 + (H - 3.4) / 2, -D); g.add(topB);
  const platOut = (() => { const c = T.canvas(256, 256), x = c.getContext('2d'); const gr = x.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, o.night ? '#0e1630' : '#dbe7f1'); gr.addColorStop(1, o.night ? '#27304e' : '#f4f6f7'); x.fillStyle = gr; x.fillRect(0, 0, 256, 256); x.fillStyle = o.night ? '#3b4468' : '#c3ccd5'; x.fillRect(0, 150, 256, 106); x.fillStyle = o.night ? '#ffd88a' : '#b8c0c8'; for (let i = 0; i < 6; i++) x.fillRect(20 + i * 40, 90, 3, 60); return ctex(c); })();
  const pf = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 3.4), std({ map: platOut, emissive: '#ffffff', emissiveMap: platOut, emissiveIntensity: .7 })); pf.position.set(0, 1.7, -D - .5); g.add(pf);
  for (const dx of [-2.2, 0, 2.2]) { box(g, .1, 3.4, .14, frameM, dx + 1.1, 1.7, -D + .04); }
  box(g, .1, 3.4, .14, frameM, -3.3, 1.7, -D + .04); box(g, .1, 3.4, .14, frameM, 3.3, 1.7, -D + .04); box(g, 6.6, .14, .14, frameM, 0, 3.4, -D + .04);
  const gm2 = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 3.4), glassM); gm2.position.set(0, 1.7, -D + .06); g.add(gm2);
  sign(g, 5.2, .95, 1024, pn('#0d5c3a', '#ffffff', 'К ПОЕЗДАМ · ПЛАТФОРМА ' + (o.plat || '2'), '去站台 · ' + (o.plat || '2') + ' 号站台', '↑'), 0, 4.35, -D + .12, 0);

  // ---- columns and ceiling lights ----
  const colM = lit('#e4dcc8', .55);
  for (const x of [-9, 9]) for (const z of [8, 2, -8]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(.42, .46, H, 20), colM); c.position.set(x, H / 2, z); g.add(c); box(g, 1, .18, 1, trim, x, .09, z); box(g, 1, .22, 1, trim, x, H - .11, z); }
  const lampM = std({ color: '#fff', emissive: '#fff1d0', emissiveIntensity: 2.2 });
  for (let x = -12; x <= 12; x += 6) for (let z = -9; z <= 9; z += 6) { box(g, 2.2, .08, .5, lampM, x, H - .06, z); }
  for (const [x, z] of [[-4.5, 7], [4.5, 7], [0, 1]]) { const ch = new THREE.Group(); ch.position.set(x, H - 1.3, z); g.add(ch); box(ch, .03, 1.3, .03, frameM, 0, .65, 0); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; const m = new THREE.Mesh(new THREE.SphereGeometry(.1, 10, 8), lampM); m.position.set(Math.cos(a) * .55, 0, Math.sin(a) * .55); ch.add(m); } const ring = new THREE.Mesh(new THREE.TorusGeometry(.55, .02, 6, 24), frameM); ring.rotation.x = Math.PI / 2; ch.add(ring); }

  // ---- departures board over the concourse ----
  const rows = [['Нижний Новгород', 'ГОРЬКИЙ', 14], ['Санкт-Петербург', 'САПСАН', 22], ['Ярославль', 'ПОЕЗД', 31], ['Тверь', 'ЛАСТОЧКА', 38], ['Смоленск', 'ПОЕЗД', 47]];
  const boardC = T.canvas(1024, 512), bx = boardC.getContext('2d');
  const drawBoard = (blink) => {
    bx.fillStyle = '#071018'; bx.fillRect(0, 0, 1024, 512); bx.fillStyle = '#ffcf5a'; bx.font = '700 40px Arial'; bx.textAlign = 'left'; bx.fillText('ОТПРАВЛЕНИЕ  ·  出发', 28, 56);
    bx.font = '600 28px Arial'; bx.fillStyle = '#7fb4ff'; bx.fillText('ВРЕМЯ', 28, 100); bx.fillText('КУДА', 190, 100); bx.fillText('ПОЕЗД', 640, 100); bx.fillText('ПЛ.', 840, 100); bx.fillText('СТАТУС', 900, 100);
    const own = [o.dep || '--:--', o.destRu || '', o.trainName || '', o.plat || '2', '检票'];
    const list = [own, ...rows.map((r, i) => { const [h, m] = (o.dep || '12:00').split(':').map(Number); const t = (h * 60 + m + r[2]); return [String(Math.floor(t / 60) % 24).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'), r[0], r[1], String(1 + (i * 2 + 1) % 9), '']; })];
    list.forEach((r, i) => {
      const y = 150 + i * 58; if (i === 0) { bx.fillStyle = blink ? '#3a2a05' : '#241a03'; bx.fillRect(10, y - 38, 1004, 52); }
      bx.fillStyle = i === 0 ? '#ffd24a' : '#cfd8e0'; bx.font = '700 34px Arial'; bx.fillText(r[0], 28, y); bx.font = '600 32px Arial'; bx.fillText(String(r[1]).slice(0, 22), 190, y); bx.fillText(String(r[2]).slice(0, 12), 640, y); bx.fillText(r[3], 850, y);
      if (r[4]) { bx.fillStyle = blink ? '#7dff9a' : '#2f9a50'; bx.font = '600 28px "PingFang SC", Arial'; bx.fillText(r[4], 900, y); }
    });
  };
  drawBoard(true); const boardT = ctex(boardC); const boardM = std({ map: boardT, emissive: '#ffffff', emissiveMap: boardT, emissiveIntensity: .95, roughness: .4 });
  const bd = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 2.8), boardM); bd.position.set(0, 5.75, GATE_Z - 1.2); g.add(bd); box(g, 5.8, 3, .16, frameM, 0, 5.75, GATE_Z - 1.32);
  const bd2 = bd.clone(); bd2.rotation.y = Math.PI; bd2.position.z = GATE_Z - 1.44; g.add(bd2);   // back-to-back: readable from the platform side too
  let blink = true, blinkT = 0;

  // ---- ticket gates: a row of speed gates with a reader each, glass barrier either side ----
  const gateZ = GATE_Z, pedM = std({ color: '#4c525a', roughness: .35, metalness: .6, emissive: '#22262b', emissiveIntensity: .5 }), steel = std({ color: '#cfd3d8', roughness: .25, metalness: .8, emissive: '#555', emissiveIntensity: .25 });
  const glassF = std({ color: '#8fe0ff', transparent: true, opacity: .32, roughness: .1, depthWrite: false, emissive: '#2a7da0', emissiveIntensity: .5 });
  api.flaps = []; api.readers = [];
  const pedX = [-2.4, -1.2, 0, 1.2, 2.4];
  for (const px of pedX) { box(g, .3, 1.02, 1.5, pedM, px, .51, gateZ); box(g, .32, .04, 1.54, steel, px, 1.04, gateZ); }
  LANES.forEach((lx, i) => {
    const rd = new THREE.Mesh(new THREE.BoxGeometry(.2, .16, .22), std({ color: '#ff3b3b', emissive: '#ff2020', emissiveIntensity: 1.4 })); rd.position.set(lx + .06 - .0, 1.08, gateZ + .56); rd.rotation.x = -.5; g.add(rd);
    // on the pedestal to its right of the lane (so the reader faces the passenger coming in from +z)
    rd.position.x = pedX[i] + .0; rd.position.z = gateZ + .5;
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(.26, .26), std({ color: '#fff', emissive: '#fff', emissiveIntensity: .9, transparent: true, opacity: 0 })); sh.position.set(pedX[i], 1.34, gateZ + .5); g.add(sh);
    const fl = [-1, 1].map(s => { const f = box(g, .42, .86, .025, glassF, lx + s * .23, .6, gateZ); f.userData = { s, x0: lx + s * .23, lx }; return f; });
    api.flaps.push({ lane: i, fl, k: 0, want: 0 }); api.readers.push({ rd, mat: rd.material, arrow: sh });
  });
  // glass barrier + stainless rails from the end gates out to the walls
  for (const sx of [-1, 1]) { const w0 = 2.4 + .15, len = W - w0; const bl = box(g, len, 1.0, .04, glassF, sx * (w0 + len / 2), .6, gateZ); void bl; box(g, len, .05, .08, steel, sx * (w0 + len / 2), 1.12, gateZ); for (let i = 0; i <= 5; i++) box(g, .06, 1.1, .06, steel, sx * (w0 + i * len / 5), .55, gateZ); }
  // a wide staffed lane far right with an attendant
  sign(g, 4.6, .8, 1024, pn('#14304f', '#ffffff', 'КОНТРОЛЬ БИЛЕТОВ', '检票口 · 请出示车票'), 0, 3.6, gateZ + .3, 0);
  sign(g, 4.6, .8, 1024, pn('#14304f', '#ffffff', 'КОНТРОЛЬ БИЛЕТОВ', '检票口'), 0, 3.6, gateZ - .3, Math.PI);
  // pictograms over the lanes: green arrow when a lane lets you through
  api.lights = LANES.map((lx, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(.34, .34), std({ color: '#ff3b3b', emissive: '#ff2020', emissiveIntensity: 1.6 })); m.position.set(lx, 2.45, gateZ + .08); g.add(m); box(g, .46, .46, .06, frameM, lx, 2.45, gateZ + .05); const gm = m; return gm; });
  const rod = box(g, 5.4, .06, .06, frameM, 0, 2.7, gateZ); void rod;
  for (const lx of [-2.4, 2.4]) box(g, .08, 2.8, .08, frameM, lx, 1.4, gateZ);

  // ---- ticket office windows on the west wall, a cafe on the east wall, benches, a kiosk ----
  sign(g, 5, .9, 1024, pn('#9a1b26', '#ffffff', 'КАССЫ', '售票处'), -W + .1, 4.5, 6.5, Math.PI / 2);
  for (let i = 0; i < 4; i++) { const z = 9.5 - i * 2.2; box(g, .5, 1.9, 1.6, lit('#7a6a50', .35), -W + .25, .95, z); box(g, .08, 1.0, 1.1, std({ color: '#bfe3f2', transparent: true, opacity: .35, emissive: '#7fb4d0', emissiveIntensity: .6, depthWrite: false }), -W + .54, 1.55, z); box(g, .35, .06, 1.3, steel, -W + .42, 1.04, z); }
  sign(g, 4, .8, 1024, pn('#2b5d8a', '#ffffff', 'ЗАЛ ОЖИДАНИЯ', '候车大厅'), -W + .1, 5.6, -1.5, Math.PI / 2);
  sign(g, 4, .8, 1024, pn('#6b3a1c', '#ffe9c8', o.cn ? 'МАГАЗИН' : 'КИОСК · ЧАЙ', o.cn ? '小卖部 · 商店' : '小卖部 · 茶点'), W - .1, 4.5, 6.5, -Math.PI / 2);
  api.shop = { x: W - 2.3, z: 6.5 };                       // stand here and press E: the kiosk counter sells things for the road
  { const cols = ['#c8102e', '#2b5d8a', '#e8b400', '#2f7a3a', '#f3efe6', '#7a3b8a', '#d97a1c', '#1d6fb8'];
    for (let i = 0; i < 8; i++) { const h = .1 + (i % 3) * .04, b = new THREE.Mesh(new THREE.BoxGeometry(.1, h, .07), lit(cols[i], .5)); b.position.set(W - .5, 1.21 + h / 2, 4.55 + i * .5); g.add(b); }
    for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(.04, .04, .22, 10), lit(cols[(i * 3) % 8], .5)); b.position.set(W - 1.25, 1.31, 4.8 + i * .65); g.add(b); } }
  box(g, 1.2, 1.15, 4.2, lit('#7a4b28', .45), W - .8, .58, 6.5); box(g, 1.3, .06, 4.3, lit('#e8d9b8', .6), W - .8, 1.18, 6.5); box(g, .04, 1.0, 3.6, lit('#ffd9a0', 1.2), W - 1.42, 1.9, 6.5);
  for (const z of [5.2, 6.2, 7.2]) { const cup = new THREE.Mesh(new THREE.CylinderGeometry(.05, .04, .1, 10), lit('#ffffff', .6)); cup.position.set(W - .8, 1.27, z); g.add(cup); }
  const bench = (x, z, ry) => { const b = new THREE.Group(); b.position.set(x, 0, z); b.rotation.y = ry; g.add(b); const wd = lit('#9a6a3c', .45); box(b, 2.4, .08, .5, wd, 0, .46, 0); box(b, 2.4, .5, .06, wd, 0, .78, -.22); for (const s of [-1.1, 1.1]) box(b, .06, .44, .46, frameM, s, .22, 0); return b; };
  for (const [x, z] of [[-5.5, 8.5], [-5.5, 4.2], [5.5, 8.5], [5.5, 4.2], [-6, -8], [6, -8], [-6, -10.5], [6, -10.5]]) bench(x, z, x < 0 ? Math.PI / 2 : -Math.PI / 2);
  // luggage trolleys, bins and a potted palm
  for (const [x, z] of [[-12, -5.5], [12, -5.5]]) { const p = new THREE.Group(); p.position.set(x, 0, z); g.add(p); box(p, .7, .6, .7, lit('#2e5a38', .4), 0, .3, 0); for (let i = 0; i < 9; i++) { const l = new THREE.Mesh(new THREE.ConeGeometry(.12, 1.5, 6), lit('#2f7a3a', .55)); l.position.set(Math.cos(i) * .3, 1.4, Math.sin(i) * .3); l.rotation.set(Math.sin(i * 1.7) * .5, 0, Math.cos(i * 1.3) * .5); p.add(l); } }
  // direction signs on the pillars
  for (const x of [-9, 9]) sign(g, 1.5, .7, 512, pn('#14304f', '#ffffff', 'ПЛ. ' + (o.plat || '2'), '站台 ↑'), x, 3.2, 1.55, 0);

  // ---- a few passengers ----
  api.people = []; const wk = [];
  const stand = [[-7, 9.5, .6], [7.5, 3, 2.4], [-11, 2, 1.2], [11, -2.5, 3.6], [-3, 2.5, 0], [3.8, 9.2, 3.1]];
  stand.forEach(([x, z, ry], i) => { const p = makePerson({ kind: 'passenger', female: i % 2 === 0 }); p.root.position.set(x, 0, z); p.root.rotation.y = ry; p.pose('stand', i, 1); g.add(p.root); api.people.push({ p, kind: 'stand', i }); });
  for (const [x, z] of [[-5.5, 8.5], [5.5, 4.2]]) { const p = makePerson({ kind: 'passenger', female: z > 5 }); p.root.position.set(x + (x < 0 ? .04 : -.04), .02, z); p.root.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2; p.pose('sitphone', 0, 1); g.add(p.root); api.people.push({ p, kind: 'sit' }); }
  [[-8, 6, 1, 0], [8.5, 8, -1, 1.4], [10, 0, 1, 3]].forEach(([x, z, dir, ph]) => { const p = makePerson({ kind: 'passenger', female: ph > 1 }); p.root.position.set(x, 0, z); g.add(p.root); wk.push({ p, x, z0: z, dir, ph, span: 5 }); });
  // the gate attendant beside the lanes (behind them, watching)
  const att = makePerson({ kind: 'conductor' }); att.root.position.set(4.4, 0, gateZ - 1.3); att.root.rotation.y = Math.PI * .85; att.pose('stand', 0, 1); g.add(att.root); api.attendant = att;

  api.update = (dt, t) => {
    blinkT += dt; if (blinkT > .8) { blinkT = 0; blink = !blink; drawBoard(blink); boardT.needsUpdate = true; }
    for (const f of api.flaps) {
      f.k += (f.want - f.k) * Math.min(1, dt * 7);
      for (const m of f.fl) { m.position.x = m.userData.x0 + m.userData.s * f.k * .26; m.scale.x = 1 - .85 * f.k; }
      const L = api.lights[f.lane], open = f.want > .5; L.material.color.set(open ? '#38e06a' : '#ff3b3b'); L.material.emissive.set(open ? '#20ff60' : '#ff2020');
    }
    for (const w of wk) { const s = Math.sin(t * .35 + w.ph); w.p.root.position.z = w.z0 + s * w.span * w.dir; w.p.root.rotation.y = Math.cos(t * .35 + w.ph) * w.dir > 0 ? 0 : Math.PI; w.p.pose('walk', t + w.ph, 1); }
    for (const q of api.people) if (q.kind === 'stand') q.p.pose('stand', t + q.i * 1.3, 1);
    api.attendant.pose('stand', t, 1);
  };
  api.openLane = (i) => { api.lane = i; api.flaps[i].want = 1; const r = api.readers[i]; r.mat.color.set('#38e06a'); r.mat.emissive.set('#20ff60'); };
  api.closeLane = () => { for (const f of api.flaps) f.want = 0; for (const r of api.readers) { r.mat.color.set('#ff3b3b'); r.mat.emissive.set('#ff2020'); } };
  // where may a person walk? keeps inside the room, stops at the gate line unless a lane is open, and at the platform doors
  api.clamp = (x, z, pz) => {
    x = Math.max(-W + .6, Math.min(W - .6, x)); z = Math.max(-D + .8, Math.min(D - .7, z));
    for (const [cx, cz] of [[-9, 8], [-9, 2], [-9, -8], [9, 8], [9, 2], [9, -8]]) { const dx = x - cx, dz = z - cz, r = Math.hypot(dx, dz); if (r < .85) { x = cx + dx / (r || 1) * .85; z = cz + dz / (r || 1) * .85; } }
    if (z > 3.6 && z < 10.6) x = Math.max(x, -W + 1.3);                     // the ticket windows
    if (z > 4.1 && z < 8.9) x = Math.min(x, W - 1.9);                       // the cafe counter
    const L = api.lane, inLane = L >= 0 && Math.abs(x - LANES[L]) < .4;
    if (Math.abs(z - gateZ) < .85) {
      if (inLane) x = Math.max(LANES[L] - .33, Math.min(LANES[L] + .33, x));  // through an open lane, between its pedestals
      else z = pz >= gateZ ? gateZ + .85 : gateZ - .85;                      // the barrier line: stay on the side you came from
    }
    return { x, z };
  };
  api.setNight = () => {};
  return api;
}

// The washroom at the end of the car: a small lit room with a basin, mirror, shelf, towel and toilet. You stand at the basin.
export function buildWashroom() {
  const g = new THREE.Group(), W = 2.0, D = 1.9, H = 2.3;
  const wallM = lit('#6f9fb0', .38), floorM = lit('#3d4852', .3), trim = lit('#2c3a44', .4), steel = std({ color: '#dfe3e6', metalness: .25, roughness: .4, emissive: '#a9b1b8', emissiveIntensity: .7 });
  const plane = (w, h, mat, x, y, z, ry = 0, rx = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); g.add(m); return m; };
  plane(W, D, floorM, 0, 0, 0, 0, -Math.PI / 2); plane(W, D, lit('#f3f6f8', .9), 0, H, 0, 0, Math.PI / 2);
  plane(W, H, wallM, 0, H / 2, -D / 2); plane(W, H, wallM, 0, H / 2, D / 2, Math.PI); plane(D, H, wallM, -W / 2, H / 2, 0, Math.PI / 2); plane(D, H, wallM, W / 2, H / 2, 0, -Math.PI / 2);
  // basin under the mirror on the back wall
  box(g, .62, .08, .46, steel, 0, .86, -D / 2 + .26); box(g, .5, .05, .34, lit('#ffffff', .6), 0, .905, -D / 2 + .26); box(g, .6, .8, .4, lit('#f4f6f8', .55), 0, .4, -D / 2 + .25);
  box(g, .03, .16, .03, steel, 0, 1.0, -D / 2 + .12); box(g, .03, .03, .1, steel, 0, 1.08, -D / 2 + .17);
  const stream = box(g, .012, .16, .012, std({ color: '#cfe9ff', transparent: true, opacity: .75, emissive: '#7fb6e6', emissiveIntensity: .6 }), 0, .98, -D / 2 + .22); stream.visible = false;
  const mir = new THREE.Mesh(new THREE.PlaneGeometry(.6, .72), lit('#c9d9e1', 1.0)); mir.position.set(0, 1.62, -D / 2 + .03); g.add(mir); box(g, .66, .78, .02, trim, 0, 1.62, -D / 2 + .005);
  // shelf with a cup and a soap dish, a towel on a hook, a window
  box(g, .5, .025, .12, steel, .95 - .5, 1.25, -D / 2 + .08 + 0); const cup = new THREE.Mesh(new THREE.CylinderGeometry(.03, .025, .09, 12), lit('#f2f2f2', .7)); cup.position.set(.5 - .05, 1.31, -D / 2 + .08); g.add(cup);
  const brush = new THREE.Mesh(new THREE.CylinderGeometry(.004, .004, .16, 6), lit('#2fbf9a', .8)); brush.position.set(.5 - .05, 1.38, -D / 2 + .08); brush.rotation.z = .15; g.add(brush);
  box(g, .04, .04, .04, steel, -.55, 1.7, -D / 2 + .03); box(g, .22, .5, .03, lit('#f4f1ea', .95), -.55, 1.45, -D / 2 + .06);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(.5, .5), lit('#cfe3f2', 1.2)); win.position.set(W / 2 - .01, 1.55, -.25); win.rotation.y = -Math.PI / 2; g.add(win); box(g, .02, .56, .56, trim, W / 2 - .02, 1.55, -.25);
  // the toilet on the right, paper roll, a bin, the door behind you
  box(g, .36, .4, .5, lit('#f2f2f2', .75), W / 2 - .55, .2, .2); box(g, .3, .45, .18, lit('#ececec', .7), W / 2 - .55, .55, -.12); box(g, .34, .05, .42, lit('#e4e4e4', .7), W / 2 - .55, .43, .22);
  const roll = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, .11, 14), lit('#faf8f2', .9)); roll.rotation.z = Math.PI / 2; roll.position.set(W / 2 - .1, .85, .35); g.add(roll);
  const bin = new THREE.Mesh(new THREE.CylinderGeometry(.11, .1, .3, 12), lit('#6c747b', .5)); bin.position.set(-W / 2 + .2, .15, .55); g.add(bin);
  box(g, .8, 2.1, .04, lit('#c9d1d6', .55), -.1, 1.05, D / 2 - .02); box(g, .04, .14, .05, steel, .2, 1.0, D / 2 - .06);
  sign(g, .6, .14, 256, panel('#e8eef2', '#2b3a47', 'УМЫВАЛЬНИК', '洗手间'), -.1, 2.05, D / 2 - .05, Math.PI);
  // a blister-packed toothbrush on the basin: it is torn open (film lifts, card slides away) and the brush rises to be used
  const pk = new THREE.Group(); pk.position.set(0, .95, -D / 2 + .5); g.add(pk);
  const card = new THREE.Mesh(new THREE.BoxGeometry(.07, .003, .2), lit('#f4f4f4', .9)); card.position.y = .0015; pk.add(card);
  const band = new THREE.Mesh(new THREE.BoxGeometry(.07, .0035, .035), lit('#2f7fc8', .9)); band.position.set(0, .0016, -.08); pk.add(band);
  const tb = new THREE.Group(); tb.position.y = .01; pk.add(tb);
  const hnd = new THREE.Mesh(new THREE.BoxGeometry(.014, .012, .15), lit('#2fbf9a', .9)); hnd.position.z = .01; tb.add(hnd);
  const head = new THREE.Mesh(new THREE.BoxGeometry(.016, .01, .035), lit('#2fbf9a', .9)); head.position.z = -.08; tb.add(head);
  const bris = new THREE.Mesh(new THREE.BoxGeometry(.014, .012, .03), lit('#ffffff', 1)); bris.position.set(0, .011, -.08); tb.add(bris);
  const filmM = new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: .38, roughness: .05, emissive: '#bcd', emissiveIntensity: .35, depthWrite: false });
  const film = new THREE.Mesh(new THREE.BoxGeometry(.074, .022, .2), filmM); film.position.y = .013; pk.add(film);
  let t0 = null, usedPack = true;
  const unwrap = { start(now, has) { t0 = now; usedPack = has; if (!has) pk.visible = false; },
    update(now) {
      if (t0 === null || !usedPack) return; const k = Math.min(1, (now - t0) / 1100), e = k * k * (3 - 2 * k);
      film.position.y = .013 + e * .07; film.rotation.x = -e * .8; film.scale.z = 1 - e * .6; filmM.opacity = .38 * (1 - Math.max(0, (k - .5) / .5));
      card.position.x = e * .25; band.position.x = e * .25; card.visible = band.visible = k < .98;
      tb.position.y = .01 + e * .22; tb.position.z = e * .12; tb.rotation.x = -e * .55;
      if (k >= 1) { const w = (now - t0 - 1100) / 1000; tb.position.x = Math.sin(w * 14) * .012; tb.rotation.z = Math.sin(w * 14) * .08; film.visible = false; }
    } };
  return { group: g, stream, brush, cup, unwrap };
}
