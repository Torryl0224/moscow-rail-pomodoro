// Food on the table: railway china, realistic dishes built from parts that can be eaten bite by bite,
// cutlery, and vending-machine snacks.
//
// Every dish is a THREE.Group whose local +Z points at the person eating (placeOnTable turns it that way)
// and whose y = 0 is the table top. dish.userData.eat describes how it is eaten:
//   { tool: 'spoon' | 'fork' | 'hand' | 'drink', left(): bites remaining, bite(): { p: Vector3 (dish-local),
//     col: '#hex', kind: 'liquid' | 'chunk' | 'grain', obj?: Object3D (hand-held piece) } }
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GOOD, hash01 } from './goods.js';

// ---------- small helpers ----------
const MC = new Map();
const mat = (key, make) => MC.get(key) || (MC.set(key, make()), MC.get(key));
const std = o => new THREE.MeshStandardMaterial(o);
const phys = o => new THREE.MeshPhysicalMaterial(o);
function canvasTex(w, h, draw, { srgb = true, repeat = null } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4; if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const rr = (a, b) => a + (b - a) * rnd();
const speckle = (g, w, h, n, cols, rmin, rmax) => { for (let i = 0; i < n; i++) { g.fillStyle = cols[(rnd() * cols.length) | 0]; g.beginPath(); g.ellipse(rnd() * w, rnd() * h, rr(rmin, rmax), rr(rmin, rmax) * rr(.5, 1), rnd() * 3, 0, 7); g.fill(); } };
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
function mesh(geo, m, x = 0, y = 0, z = 0, parent = null) { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; if (parent) parent.add(o); return o; }
function lathe(profile, m, seg = 48) { return new THREE.Mesh(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), seg), m); }

// ---------- railway china: white porcelain, cobalt band + thin gold line (u = around, v = along profile) ----------
function chinaTex(bands) {
  return canvasTex(8, 256, (g, w, h) => {
    g.fillStyle = '#fbfaf6'; g.fillRect(0, 0, w, h);
    for (const [a, b, col] of bands) { g.fillStyle = col; g.fillRect(0, h * (1 - b), w, h * (b - a)); }   // bands given in lathe v (0 = start of profile)
  });
}
// profile helpers return the points and the v-ranges where the rim decoration goes
function plateProfile(r) {
  return [[0, 0], [r * .55, 0], [r * .6, .004], [r * .64, .006], [r * .66, .007], [r * .86, .013], [r * .97, .02], [r, .022], [r * .995, .025], [r * .96, .024], [r * .86, .017], [r * .66, .01], [r * .6, .009], [0, .009]];
}
const plateMat = () => mat('plate', () => std({ map: chinaTex([[.6, .615, '#c9a24a'], [.7, .755, '#1f4e9c'], [.785, .795, '#c9a24a']]), roughness: .16, metalness: 0 }));
function plate(r = .12) { const p = lathe(plateProfile(r), plateMat()); p.castShadow = p.receiveShadow = true; return p; }
function bowl(r = .085, h = .055) {
  const prof = [[0, 0], [r * .42, 0], [r * .46, .006], [r * .7, h * .35], [r * .9, h * .78], [r, h], [r * 1.12, h * 1.02], [r * 1.14, h * 1.06], [r * 1.1, h * 1.07], [r * .96, h * .98], [r * .86, h * .74], [r * .64, h * .3], [r * .4, .011], [0, .011]];
  const m = mat('bowl', () => std({ map: chinaTex([[.24, .3, '#1f4e9c'], [.44, .5, '#c9a24a']]), roughness: .16 }));
  const b = lathe(prof, m); b.castShadow = b.receiveShadow = true;
  b.userData.inner = y => { // inner radius at height y (for the soup surface)
    const pts = [[.011, r * .4], [h * .3, r * .64], [h * .74, r * .86], [h * .98, r * .96]];
    for (let i = 1; i < pts.length; i++) if (y <= pts[i][0]) { const k = (y - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]); return pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k; }
    return r * .96;
  };
  return b;
}
function saucer(r = .07) { const s = lathe([[0, 0], [r * .6, 0], [r * .7, .005], [r * .95, .013], [r, .015], [r * .96, .016], [r * .7, .008], [0, .007]], plateMat()); s.castShadow = s.receiveShadow = true; return s; }
function ramekin(r = .028, h = .025, fill = '#f3eee2') {
  const g = new THREE.Group();
  const m = mat('ramekin', () => std({ color: '#f8f6f1', roughness: .2 }));
  g.add(lathe([[0, 0], [r, 0], [r * 1.05, h], [r * .92, h], [r * .88, .004], [0, .004]], m, 28));
  mesh(new THREE.CircleGeometry(r * .9, 24).rotateX(-Math.PI / 2), mat('cream' + fill, () => std({ color: fill, roughness: .35 })), 0, h * .8, 0, g);
  return g;
}

// ---------- garnish / food materials ----------
const M = {
  smetana: () => mat('smetana', () => phys({ color: '#fbf6ea', roughness: .38, clearcoat: .3, clearcoatRoughness: .4 })),
  dill: () => mat('dill', () => std({ color: '#3b6e26', roughness: .7 })),
  parsley: () => mat('parsley', () => std({ color: '#2f6b2a', roughness: .6 })),
  butter: () => mat('butter', () => phys({ color: '#f6dc7a', roughness: .25, clearcoat: .5 })),
  crumb: (c) => mat('crumb' + c, () => std({ color: c, roughness: .9 })),
};
function dillSprigs(parent, n, R, y) {
  const geo = new THREE.CylinderGeometry(.0009, .0009, .012, 3);
  for (let i = 0; i < n; i++) { const a = rnd() * 7, d = Math.sqrt(rnd()) * R; const s = mesh(geo, M.dill(), Math.cos(a) * d, y + .001, Math.sin(a) * d, parent); s.rotation.set(Math.PI / 2 + rr(-.3, .3), 0, rnd() * 7); s.castShadow = false; }
}
function dollop(parent, x, y, z, r = .016) {
  const geo = new THREE.SphereGeometry(r, 20, 14); const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const yy = p.getY(i); const a = Math.atan2(p.getZ(i), p.getX(i)); p.setY(i, yy > 0 ? yy * (.62 + .12 * Math.sin(a * 3 + yy * 90)) : yy * .25); }
  geo.computeVertexNormals();
  return mesh(geo, M.smetana(), x, y, z, parent);
}

// ---------- eating bookkeeping ----------
// "surface": liquid in a bowl that lowers; "grains": instanced bits removed around the bite; "pieces": items bitten then gone;
// "slab": a single item cut from the eater's side.
function eater(tool) { return { tool, parts: [], i: 0 }; }
function finalize(g, E) {
  const total = () => E.parts.reduce((s, p) => s + p.n - p.k, 0);
  E.left = total;
  E.bite = () => {
    const open = E.parts.filter(p => p.k < p.n); if (!open.length) return null;
    // follow the part's natural order (e.g. smetana is stirred in first), else round-robin to vary the bites
    const part = open.find(p => p.first) || open[E.i++ % open.length];
    part.k++; if (part.first && part.k >= part.n) part.first = false;
    return part.take(part.k / part.n);
  };
  g.userData.eat = E;
  return g;
}
function surfacePart(E, b, surf, yTop, yBot, col, n, extras = []) {
  // surf: a disc mesh at yTop sized to the bowl's inner radius; lowered and narrowed as it's eaten
  const inner = y => b.userData.inner(y - b.position.y), r0 = inner(yTop);
  E.parts.push({ n, k: 0, take: k => {
    const y = yTop + (yBot - yTop) * k, s = inner(y) / r0;
    surf.position.y = y; surf.scale.set(s, 1, s);
    extras.forEach(o => { if (o.userData.sink !== undefined && k > o.userData.sink) o.visible = false; });
    if (k >= 1) surf.visible = false;
    const a = rr(-.8, .8); return { p: surf.parent.localToWorld(V3(Math.sin(a) * r0 * .3 * s, y, Math.cos(a) * r0 * .3 * s + r0 * .25 * s)), col, kind: 'liquid' };
  } });
}
function grainsPart(E, inst, centers, col, n, kind = 'grain') {
  // remove the grains nearest a bite point that moves around the mound, eater's side first
  const alive = centers.map((c, i) => ({ c, i, on: true })), per = Math.ceil(alive.length / n), zero = new THREE.Matrix4().makeScale(0, 0, 0);
  E.parts.push({ n, k: 0, take: () => {
    const live = alive.filter(a => a.on); if (!live.length) return null;
    live.sort((a, b) => (b.c.z - a.c.z) - (b.c.y - a.c.y) * .5);  // nearest the eater, from the top down
    const seedP = live[Math.min(live.length - 1, (rnd() * Math.min(6, live.length)) | 0)].c;
    live.sort((a, b) => a.c.distanceToSquared(seedP) - b.c.distanceToSquared(seedP));
    for (let j = 0; j < Math.min(per, live.length); j++) { live[j].on = false; inst.setMatrixAt(live[j].i, zero); }
    inst.instanceMatrix.needsUpdate = true;
    return { p: inst.localToWorld(seedP.clone()), col, kind };
  } });
}
function piecesPart(E, pieces, col, perPiece = 2, kind = 'chunk', byHand = false) {
  // each piece takes `perPiece` bites: shrinks after each, disappears after the last
  const n = pieces.length * perPiece;
  E.parts.push({ n, k: 0, take: k => {
    const idx = Math.min(pieces.length - 1, Math.floor((k * n - 1e-6) / perPiece)), o = pieces[idx], step = Math.round(k * n) - idx * perPiece;
    o.userData.s0 = o.userData.s0 || o.scale.clone();
    const after = () => { if (step >= perPiece) o.visible = false; else o.scale.copy(o.userData.s0).multiplyScalar(1 - .45 * step); };
    if (!byHand) after();
    return { p: o.getWorldPosition(V3(0, 0, 0)), col, kind, obj: byHand ? o : null, after: byHand ? after : null };
  } });
}
function slabPart(E, holder, depth, col, n) {
  // holder is a group whose origin is the slab's far edge; scaling z eats it from the near side
  E.parts.push({ n, k: 0, take: k => {
    holder.scale.z = Math.max(.001, 1 - k); if (k >= 1) holder.visible = false;
    const p = holder.position.clone(); p.z += depth * (1 - k) - .012; p.y += .012; return { p: holder.parent.localToWorld(p), col, kind: 'chunk' };
  } });
}
const slabHolder = (parent, x, y, zFar) => { const h = new THREE.Group(); h.position.set(x, y, zFar); parent.add(h); return h; };

// ---------- instanced grains on a mound ----------
function mound(parent, { n, R, H, geo, colors, cx = 0, cz = 0, y0 = 0, tilt = 1, scaleV = [1, 1, 1] }) {
  const inst = new THREE.InstancedMesh(geo, std({ roughness: .5 }), n);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), centers = [], col = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * R, h = H * Math.pow(Math.max(0, 1 - (d / R) ** 2), .8);
    const y = y0 + h * Math.sqrt(rnd()) * .96 + .002;
    const p = V3(cx + Math.cos(a) * d, y, cz + Math.sin(a) * d);
    e.set(rnd() * tilt * 3, rnd() * 7, rnd() * tilt * 3); q.setFromEuler(e); s.set(scaleV[0] * rr(.8, 1.2), scaleV[1] * rr(.8, 1.2), scaleV[2] * rr(.8, 1.2));
    m4.compose(p, q, s); inst.setMatrixAt(i, m4); inst.setColorAt(i, col.set(colors[(rnd() * colors.length) | 0]).offsetHSL(0, 0, rr(-.04, .04))); centers.push(p);
  }
  inst.castShadow = true; inst.receiveShadow = true; parent.add(inst);
  return { inst, centers };
}

// ---------- textures for specific foods ----------
const TX = {
  borsch: () => mat('tx_borsch', () => canvasTex(256, 256, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w / 2); gr.addColorStop(0, '#9c1d33'); gr.addColorStop(1, '#6d0f22'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 90, ['rgba(255,150,60,.55)', 'rgba(255,190,90,.4)'], 1.5, 5);       // fat droplets
    speckle(g, w, h, 40, ['rgba(140,10,40,.7)'], 3, 9);
  })),
  solyanka: () => mat('tx_sol', () => canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#b4581c'; g.fillRect(0, 0, w, h); speckle(g, w, h, 120, ['rgba(255,170,60,.5)', 'rgba(255,120,30,.45)'], 1.5, 6); speckle(g, w, h, 30, ['rgba(90,30,10,.35)'], 4, 12);
  })),
  oats: () => mat('tx_oats', () => canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#e6d6b4'; g.fillRect(0, 0, w, h); speckle(g, w, h, 700, ['#d9c49b', '#efe3c8', '#cdb486', '#f4ead6'], 2, 6);
  })),
  blin: () => mat('tx_blin', () => canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#e8b866'; g.fillRect(0, 0, w, h); speckle(g, w, h, 160, ['rgba(176,104,38,.55)', 'rgba(150,80,25,.45)', 'rgba(240,206,140,.6)'], 3, 11);   // lacy browned spots
    speckle(g, w, h, 120, ['rgba(120,60,15,.55)'], 1, 2.5);
  })),
  crust: (base, dark) => mat('tx_crust' + base, () => canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h); speckle(g, w, h, 900, [dark, base, '#f0c57a', '#8a4c1c'], 1, 3.5);
  })),
  breadRye: () => mat('tx_rye', () => canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#4a2e1d'; g.fillRect(0, 0, w, h); speckle(g, w, h, 400, ['#3a2214', '#5c3a25', '#2c190e'], 1, 3); speckle(g, w, h, 40, ['#9a7a4a'], 1.2, 2);   // coriander seeds
  })),
  mash: () => mat('tx_mash', () => canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#f1e3ae'; g.fillRect(0, 0, w, h); speckle(g, w, h, 300, ['#f7ecc4', '#e6d396', '#fbf3d8'], 2, 7); })),
  leaf: () => mat('tx_leaf', () => canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#c8d79a'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(240,248,210,.9)'; g.lineWidth = 3;
    for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(0, i * 30 + 10); g.bezierCurveTo(80, i * 30 - 10, 170, i * 30 + 30, 256, i * 30 + 5); g.stroke(); }
    speckle(g, w, h, 60, ['rgba(150,170,90,.5)', 'rgba(200,90,50,.25)'], 3, 9);
  })),
  layers: (cols, n = 12) => mat('tx_layers' + cols.join(), () => canvasTex(64, 256, (g, w, h) => { for (let i = 0; i < n; i++) { g.fillStyle = cols[i % cols.length]; g.fillRect(0, h * i / n, w, h / n + 1); } speckle(g, w, h, 120, ['rgba(0,0,0,.08)', 'rgba(255,255,255,.1)'], 1, 3); })),
  shuba: () => mat('tx_shuba', () => canvasTex(64, 256, (g, w, h) => {
    const L = [['#6e1e4e', .32], ['#f1ead8', .06], ['#e3802f', .16], ['#f1ead8', .05], ['#e9dcae', .2], ['#b9b2a4', .21]];
    let y = 0; for (const [c, f] of L) { g.fillStyle = c; g.fillRect(0, y, w, h * f + 1); y += h * f; }
    speckle(g, w, h, 160, ['rgba(255,255,255,.15)', 'rgba(0,0,0,.12)'], 1, 3);
  })),
  char: () => mat('tx_char', () => canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#7b3b1c'; g.fillRect(0, 0, w, h); speckle(g, w, h, 500, ['#3a1a0a', '#a0552a', '#1d0d05', '#8a4a22'], 1, 5); })),
  lavash: () => mat('tx_lavash', () => canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#efdcb0'; g.fillRect(0, 0, w, h); speckle(g, w, h, 90, ['rgba(160,100,40,.45)', 'rgba(120,70,30,.5)'], 2, 7); })),
  lemon: () => mat('tx_lemon', () => canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#f3dc4a'; g.beginPath(); g.arc(64, 64, 64, 0, 7); g.fill(); g.fillStyle = '#fbf4c8'; g.beginPath(); g.arc(64, 64, 56, 0, 7); g.fill();
    for (let i = 0; i < 9; i++) { g.fillStyle = '#f7e16a'; g.beginPath(); g.moveTo(64, 64); g.arc(64, 64, 52, i * .698 + .06, (i + 1) * .698 - .06); g.fill(); }
  })),
};

// ---------- dishes ----------
export function makeDish(kind) {
  seed = 1000 + [...kind].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 100000;
  const g = new THREE.Group(); g.userData.kind = kind;
  const make = BUILD[kind] || BUILD.cutlet;
  make(g);
  g.traverse(o => { if (o.isMesh) { o.castShadow = o.castShadow !== false; o.receiveShadow = true; } });
  g.userData.pack = packaging(g, kind);
  return g;
}

// Dining-car packaging: soups come under a crimped foil lid, everything else under a clear cling film with a paper label.
// main.js peels it off (see unwrapStep) the moment the passenger starts eating.
const FOIL = new Set(['borsch', 'solyanka', 'porridge']), NOPACK = new Set(['mors']);
function packaging(g, kind) {
  if (NOPACK.has(kind)) return null;
  const bb = new THREE.Box3().setFromObject(g), sz = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
  const pk = new THREE.Group(); pk.name = 'pack'; const rad = Math.max(sz.x, sz.z) / 2;
  if (FOIL.has(kind)) {
    const foil = new THREE.MeshStandardMaterial({ color: '#d9dce0', metalness: .95, roughness: .28 });
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(rad * .8, rad * .8, .004, 36), foil); lid.position.set(c.x, bb.max.y - .004, c.z); pk.add(lid);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(rad * .8, .004, 6, 36), foil); rim.rotation.x = Math.PI / 2; rim.position.set(c.x, bb.max.y - .004, c.z); pk.add(rim);
    const tab = new THREE.Mesh(new THREE.BoxGeometry(.03, .002, .012), foil); tab.position.set(c.x + rad * .8, bb.max.y - .002, c.z); pk.add(tab);
    pk.userData.kind = 'foil';
  } else {
    const film = new THREE.MeshPhysicalMaterial({ color: '#ffffff', transparent: true, opacity: .2, roughness: .05, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), film); dome.scale.set(rad * .98, Math.max(.025, sz.y * 1.05), rad * .98); dome.position.set(c.x, bb.min.y, c.z); pk.add(dome);
    const knot = new THREE.Mesh(new THREE.SphereGeometry(.012, 8, 6), film); knot.position.set(c.x, bb.min.y + Math.max(.025, sz.y * 1.05), c.z); pk.add(knot);
    pk.userData.kind = 'film';
  }
  // paper label on the front (+z): "Вагон-ресторан"
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 96; const x = cv.getContext('2d');
  x.fillStyle = '#f6f3ea'; x.fillRect(0, 0, 256, 96); x.fillStyle = '#c8102e'; x.fillRect(0, 0, 256, 22); x.fillStyle = '#fff'; x.font = '700 16px Arial'; x.fillText('РЖД · ВАГОН-РЕСТОРАН', 10, 17);
  x.fillStyle = '#222'; x.font = '700 28px Arial'; x.fillText(kind.slice(0, 12).toUpperCase(), 10, 62); x.font = '14px Arial'; x.fillStyle = '#555'; x.fillText('Приятного аппетита', 10, 86);
  const lt = new THREE.CanvasTexture(cv); lt.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Mesh(new THREE.PlaneGeometry(.07, .026), new THREE.MeshStandardMaterial({ map: lt, roughness: .8 })); label.position.set(c.x, bb.min.y + .012, bb.max.z + .001); pk.add(label);
  g.add(pk); return pk;
}
export function unwrapStep(pk, k) {
  // k 0..1: foil lid lifts, tilts and slides off; film shrinks upward and fades, then the label peels away
  const e = k * k * (3 - 2 * k);
  if (!pk.userData.base) pk.userData.base = pk.position.clone();
  pk.position.y = pk.userData.base.y + e * .09; pk.rotation.z = e * (pk.userData.kind === 'foil' ? .9 : .2); pk.position.x = pk.userData.base.x + e * .07;
  pk.traverse(o => { if (o.isMesh && o.material) { if (!o.userData.m) { o.userData.m = o.material.clone(); o.material = o.userData.m; o.userData.o0 = o.material.opacity; } o.material.transparent = true; o.material.opacity = (o.userData.o0 ?? 1) * (1 - Math.max(0, (k - .55) / .45)); } });
}

const BUILD = {
  // ---- soups in deep bowls on a saucer, rye bread on the side ----
  borsch(g) {
    const E = eater('spoon');
    const under = plate(.1); g.add(under);
    const b = bowl(.082, .055); b.position.y = .009; g.add(b);
    const yTop = .009 + .046, yBot = .009 + .014;
    const surf = mesh(new THREE.CircleGeometry(b.userData.inner(.046), 40).rotateX(-Math.PI / 2), phys({ map: TX.borsch(), roughness: .12, clearcoat: .8 }), 0, yTop, 0, g);
    // floating beet & cabbage strips, a potato cube, smetana dollop and dill
    const strips = [];
    for (let i = 0; i < 14; i++) { const a = rnd() * 7, d = rnd() * .045; const s = mesh(new THREE.BoxGeometry(rr(.012, .022), .0025, .0035), std({ color: i % 3 ? '#8e1030' : '#e8d9a0', roughness: .5 }), Math.cos(a) * d, .001, Math.sin(a) * d, surf); s.rotation.y = rnd() * 7; s.userData.sink = rr(.3, .9); strips.push(s); }
    const dl = dollop(surf, .006, .004, .004, .017); dl.userData.sink = .12;
    dillSprigs(surf, 10, .04, .006);
    surf.children.forEach(c => { if (c.userData.sink === undefined) c.userData.sink = .55; });
    surfacePart(E, b, surf, yTop, yBot, '#8e1b2a', 9, surf.children);
    // bread: two slices of rye on a small saucer at the side, eaten by hand
    const sc = saucer(.06); sc.position.set(.135, 0, -.02); g.add(sc);
    const bread = [];
    for (let i = 0; i < 2; i++) { const sl = mesh(new RoundedBoxGeometry(.075, .011, .055, 2, .004), [std({ map: TX.breadRye(), roughness: .95 })][0], .135 + i * .006, .018 + i * .012, -.02 + i * .008, g); sl.rotation.y = .3 + i * .5; bread.push(sl); }
    piecesPart(E, bread, '#4a2e1d', 2, 'chunk', true);
    return finalize(g, E);
  },
  solyanka(g) {
    const E = eater('spoon');
    g.add(plate(.1)); const b = bowl(.082, .055); b.position.y = .009; g.add(b);
    const yTop = .055, yBot = .023;
    const surf = mesh(new THREE.CircleGeometry(b.userData.inner(.046), 40).rotateX(-Math.PI / 2), phys({ map: TX.solyanka(), roughness: .1, clearcoat: .9 }), 0, yTop, 0, g);
    const lem = mesh(new THREE.CylinderGeometry(.019, .019, .003, 28), [std({ map: TX.lemon(), roughness: .4 }), std({ color: '#f3dc4a' }), std({ map: TX.lemon(), roughness: .4 })], .012, .003, -.008, surf); lem.userData.sink = .35;
    for (let i = 0; i < 5; i++) { const a = i * 1.3 + .4, d = .032; const ol = mesh(new THREE.TorusGeometry(.0045, .0028, 8, 14), std({ color: '#141410', roughness: .2 }), Math.cos(a) * d, .002, Math.sin(a) * d, surf); ol.rotation.x = Math.PI / 2; ol.userData.sink = rr(.2, .8); }
    for (let i = 0; i < 6; i++) { const a = rnd() * 7, d = rr(.01, .04); const sa = mesh(new THREE.CylinderGeometry(.007, .007, .003, 12, 1, false, 0, Math.PI), std({ color: i % 2 ? '#c96a6a' : '#5f7a3a', roughness: .5 }), Math.cos(a) * d, .001, Math.sin(a) * d, surf); sa.rotation.y = rnd() * 7; sa.userData.sink = rr(.3, .9); }
    const dl = dollop(surf, -.014, .003, .012, .014); dl.userData.sink = .12;
    dillSprigs(surf, 6, .035, .005);
    surfacePart(E, b, surf, yTop, yBot, '#b4581c', 9, surf.children);
    const sc = saucer(.06); sc.position.set(.135, 0, -.02); g.add(sc);
    const bread = [mesh(new RoundedBoxGeometry(.075, .011, .055, 2, .004), std({ map: TX.breadRye(), roughness: .95 }), .135, .018, -.02, g)]; bread[0].rotation.y = .4;
    piecesPart(E, bread, '#4a2e1d', 2, 'chunk', true);
    return finalize(g, E);
  },
  // ---- breakfast ----
  porridge(g) {
    const E = eater('spoon');
    g.add(plate(.1)); const b = bowl(.075, .05); b.position.y = .009; g.add(b);
    const yTop = .009 + .043, yBot = .022;
    const geo = new THREE.CircleGeometry(b.userData.inner(.043), 40).rotateX(-Math.PI / 2); const pp = geo.attributes.position;
    for (let i = 0; i < pp.count; i++) { const x = pp.getX(i), z = pp.getZ(i); pp.setY(i, .004 * Math.max(0, 1 - (x * x + z * z) / .0016) + .0012 * Math.sin(x * 220) * Math.cos(z * 190)); }
    geo.computeVertexNormals();
    const surf = mesh(geo, std({ map: TX.oats(), roughness: .75 }), 0, yTop, 0, g);
    const butter = mesh(new RoundedBoxGeometry(.016, .006, .016, 2, .003), M.butter(), .004, .006, 0, surf); butter.rotation.y = .5; butter.userData.sink = .25;
    const pool = mesh(new THREE.CircleGeometry(.014, 20).rotateX(-Math.PI / 2), mat('btpool', () => phys({ color: '#f2cf52', roughness: .1, clearcoat: 1, transparent: true, opacity: .7 })), .004, .0045, 0, surf); pool.userData.sink = .3;
    for (let i = 0; i < 12; i++) { const a = rnd() * 7, d = rr(.014, .04); const berry = mesh(new THREE.SphereGeometry(i % 3 ? .0042 : .005, 10, 8), std({ color: i % 3 ? '#8f0f2c' : '#2a3570', roughness: .25 }), Math.cos(a) * d, .005, Math.sin(a) * d, surf); berry.userData.sink = rr(.2, .9); }
    surfacePart(E, b, surf, yTop, yBot, '#e6d6b4', 9, surf.children);
    return finalize(g, E);
  },
  blini(g) {
    const E = eater('fork');
    g.add(plate());
    const geoFold = () => { // a blin folded into quarters: a quarter disc with a soft rounded edge and slight droop
      const r = .07, geo = new THREE.CylinderGeometry(r, r, .005, 40, 1, false, 0, Math.PI / 2); const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), d = Math.hypot(x, z); p.setY(i, p.getY(i) + .006 * Math.sin(d / r * Math.PI) - .004 * (d / r) ** 2); }
      geo.computeVertexNormals(); return geo;
    };
    const m = std({ map: TX.blin(), roughness: .6 }), pieces = [];
    for (let i = 0; i < 3; i++) { const b = mesh(geoFold(), m, -.045 + i * .012, .012 + i * .006, .035 - i * .02, g); b.rotation.y = -1.1 + i * .3; pieces.push(b); }
    const rm = ramekin(.026, .022, '#fbf6ea'); rm.position.set(.055, .009, -.045); g.add(rm);
    const jam = ramekin(.022, .02, '#7a0c1c'); jam.position.set(.07, .009, .015); g.add(jam);
    piecesPart(E, pieces.reverse(), '#e8b866', 3);
    return finalize(g, E);
  },
  syrniki(g) {
    const E = eater('fork');
    g.add(plate());
    const top = std({ map: TX.crust('#c98a3e', '#8a4d1c'), roughness: .55 }), side = std({ color: '#f2e2bd', roughness: .7 });
    const pieces = [];
    for (let i = 0; i < 4; i++) { const a = i * 1.57 + .5, d = .042; const s = mesh(new THREE.CylinderGeometry(.03, .031, .018, 28, 1), [side, top, top], Math.cos(a) * d, .018, Math.sin(a) * d, g); pieces.push(s); }
    dollop(g, 0, .02, 0, .018);
    // icing sugar dusting + a few berries
    const sugar = mesh(new THREE.CircleGeometry(.095, 40).rotateX(-Math.PI / 2), mat('sugar', () => std({ map: canvasTex(256, 256, (g2, w, h) => { g2.clearRect(0, 0, w, h); speckle(g2, w, h, 900, ['rgba(255,255,255,.85)'], .6, 1.6); }), transparent: true, roughness: .9, depthWrite: false })), 0, .0285, 0, g); sugar.castShadow = false;
    for (let i = 0; i < 5; i++) mesh(new THREE.SphereGeometry(.005, 10, 8), std({ color: '#9b1530', roughness: .25 }), rr(-.06, .06), .012, rr(.06, .08), g);
    piecesPart(E, pieces.sort((a, b) => b.position.z - a.position.z), '#c98a3e', 2);
    return finalize(g, E);
  },
  omelet(g) {
    const E = eater('fork');
    g.add(plate());
    // half-moon folded omelette: a flattened, browned half-cylinder
    const geo = new THREE.CylinderGeometry(.055, .055, .09, 32, 1, false, 0, Math.PI); geo.rotateZ(Math.PI / 2); geo.rotateY(Math.PI / 2);
    const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * .38);
    geo.computeVertexNormals();
    const h = slabHolder(g, -.015, .009, -.045);
    const om = mesh(geo, std({ map: TX.crust('#f0c94e', '#d18f2a'), roughness: .5 }), 0, 0, .045, h);
    slabPart(E, h, .09, '#f0c94e', 5);
    for (let i = 0; i < 2; i++) { const ham = mesh(new THREE.CylinderGeometry(.03, .03, .003, 28), std({ color: '#e2969a', roughness: .5 }), .05, .012 + i * .004, .01 - i * .02, g); ham.rotation.z = .08; }
    for (let i = 0; i < 3; i++) { const t = mesh(new THREE.CylinderGeometry(.017, .017, .005, 20), [std({ color: '#c3271c' }), std({ color: '#e0412e', roughness: .35 }), std({ color: '#e0412e' })], .06 - i * .016, .012, .06 - i * .006, g); t.rotation.z = .2; }
    dillSprigs(g, 8, .03, .03);
    void om;
    return finalize(g, E);
  },
  // ---- lunch ----
  pelmeni(g) {
    const E = eater('fork');
    g.add(plate());
    const dough = phys({ color: '#efe6d1', roughness: .38, clearcoat: .35, sheen: .4 });
    const pelmenGeo = (() => { // plump round dumpling with a thin pleated rim folded round it
      const geo = new THREE.SphereGeometry(.016, 22, 14); const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x); const r = Math.hypot(x, z); const rim = Math.max(0, 1 - Math.abs(y) / .006); p.setXYZ(i, x * (1 + .35 * rim), y * .62, z * (1 + .35 * rim) + .0008 * Math.sin(a * 9) * rim); void r; }
      geo.computeVertexNormals(); return geo;
    })();
    const pieces = [];
    for (let i = 0; i < 12; i++) { const a = i * 2.4, d = .058 * Math.sqrt((i + .5) / 12); const pm = mesh(pelmenGeo, dough, Math.cos(a) * d, .018 + (i < 4 ? .008 : 0), Math.sin(a) * d, g); pm.rotation.set(rr(-.3, .3), rnd() * 7, rr(-.3, .3)); pieces.push(pm); }
    // melted butter sheen and dill, smetana in a ramekin
    mesh(new THREE.CircleGeometry(.07, 32).rotateX(-Math.PI / 2), mat('butsheen', () => phys({ color: '#f4d873', roughness: .05, clearcoat: 1, transparent: true, opacity: .35, depthWrite: false })), 0, .0102, 0, g).castShadow = false;
    dillSprigs(g, 16, .06, .034);
    const rm = ramekin(.026, .022); rm.position.set(.085, .009, -.065); g.add(rm);
    piecesPart(E, pieces.sort((a, b) => b.position.z - a.position.z), '#efe6d1', 1);
    return finalize(g, E);
  },
  cutlet(g) {
    const E = eater('fork');
    g.add(plate());
    // mashed potatoes: a swirled mound with a melting butter pat
    const prof = [[0, 0]]; for (let i = 0; i <= 16; i++) { const t = i / 16; prof.push([.045 * Math.cos(t * Math.PI / 2) + .0025 * Math.sin(t * 26) * (1 - t), .032 * Math.sin(t * Math.PI / 2)]); }
    prof.push([0, .033]);
    const mash = lathe(prof, std({ map: TX.mash(), roughness: .8 }), 40);
    { const pp = mash.geometry.attributes.position; for (let i = 0; i < pp.count; i++) { const x = pp.getX(i), z = pp.getZ(i), a = Math.atan2(z, x); const k = 1 + .05 * Math.sin(a * 7 + pp.getY(i) * 260); pp.setX(i, x * k); pp.setZ(i, z * k); } mash.geometry.computeVertexNormals(); }
    const hM = slabHolder(g, -.045, .009, -.035 - .045); mash.position.z = .045; hM.add(mash);
    mesh(new RoundedBoxGeometry(.014, .005, .014, 2, .0025), M.butter(), 0, .032, .045, hM);
    // chicken Kiev: breaded torpedo with a paper frill on the bone
    const kiev = new THREE.CapsuleGeometry(.025, .065, 10, 20); kiev.rotateZ(Math.PI / 2); kiev.scale(1, .75, 1);
    const hK = slabHolder(g, .04, .03, -.06);
    const cut = mesh(kiev, std({ map: TX.crust('#c27a2c', '#7c4012'), bumpMap: TX.crust('#c27a2c', '#7c4012'), bumpScale: 2, roughness: .75 }), 0, 0, .06, hK);
    cut.rotation.y = Math.PI / 2;
    const bone = mesh(new THREE.CylinderGeometry(.004, .004, .03, 8), std({ color: '#efe6d6', roughness: .6 }), .045, .03, .075, g); bone.rotation.z = Math.PI / 2 - .2;
    const frill = mesh(new THREE.CylinderGeometry(.009, .006, .018, 16, 1, true), std({ color: '#ffffff', roughness: .9, side: THREE.DoubleSide }), .063, .034, .075, g); frill.rotation.z = Math.PI / 2 - .2;
    // peas & a cucumber fan
    const peas = mound(g, { n: 24, R: .02, H: .006, geo: new THREE.SphereGeometry(.0045, 8, 6), colors: ['#6aa03a', '#5c9030', '#78ac44'], cx: -.04, cz: .055, y0: .009 });
    for (let i = 0; i < 3; i++) { const c = mesh(new THREE.CylinderGeometry(.013, .013, .003, 20), [std({ color: '#2f5a1d' }), std({ color: '#cfe0a0', roughness: .5 }), std({ color: '#cfe0a0' })], .02 + i * .012, .012, .075, g); c.rotation.z = .25; }
    slabPart(E, hK, .12, '#c27a2c', 5);
    slabPart(E, hM, .09, '#f1e3ae', 3);
    grainsPart(E, peas.inst, peas.centers, '#6aa03a', 2);
    return finalize(g, E);
  },
  stroganov(g) {
    const E = eater('fork');
    g.add(plate());
    // buckwheat: ~520 tiny triangular grains in a mound
    const grainGeo = new THREE.TetrahedronGeometry(.0028); grainGeo.scale(1, .8, 1.25);
    const buck = mound(g, { n: 520, R: .05, H: .028, geo: grainGeo, colors: ['#6b4428', '#7a4e2c', '#5a381f', '#8a5a33'], cx: -.035, cz: .01, y0: .009 });
    // beef strips in a glossy cream sauce with mushrooms
    mesh(new THREE.CircleGeometry(.05, 32).rotateX(-Math.PI / 2), phys({ color: '#c79a66', roughness: .2, clearcoat: .6 }), .045, .0105, -.005, g);
    const strips = [];
    for (let i = 0; i < 10; i++) { const s = mesh(new RoundedBoxGeometry(.034, .008, .009, 2, .003), std({ map: TX.crust('#7a4528', '#4e2a16'), roughness: .5 }), .045 + rr(-.025, .025), .015 + rnd() * .006, -.005 + rr(-.03, .03), g); s.rotation.set(rr(-.2, .2), rnd() * 7, rr(-.2, .2)); strips.push(s); }
    for (let i = 0; i < 4; i++) { const mu = mesh(new THREE.CylinderGeometry(.008, .008, .003, 14, 1, false, 0, Math.PI), std({ color: '#d9c4a0', roughness: .6 }), .045 + rr(-.02, .02), .018, rr(-.025, .02), g); mu.rotation.set(Math.PI / 2, rnd() * 7, 0); }
    dillSprigs(g, 10, .03, .03);
    grainsPart(E, buck.inst, buck.centers, '#6b4428', 4);
    piecesPart(E, strips.sort((a, b) => b.position.z - a.position.z), '#7a4528', 1);
    return finalize(g, E);
  },
  salad(g) {
    const E = eater('fork');
    g.add(plate(.1));
    // Olivier: a domed mound of diced potato, carrot, peas, egg, pickle and ham, bound with mayonnaise
    const cube = new RoundedBoxGeometry(.0065, .0065, .0065, 1, .0015);
    const mnd = mound(g, { n: 380, R: .052, H: .035, geo: cube, colors: ['#efe3b6', '#efe3b6', '#f0e6c4', '#e98b3a', '#6aa03a', '#f7f1df', '#f2cf48', '#8cab4a', '#e8a7a0'], y0: .009 });
    const mayo = mesh(new THREE.SphereGeometry(.05, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), phys({ color: '#fbf6e8', roughness: .25, clearcoat: .4, transparent: true, opacity: .35, depthWrite: false }), 0, .009, 0, g); mayo.scale.y = .66; mayo.castShadow = false;
    mayo.userData.sink = 0;
    const parsley = mesh(new THREE.SphereGeometry(.007, 8, 6), M.parsley(), 0, .045, 0, g); parsley.scale.y = .4;
    grainsPart(E, mnd.inst, mnd.centers, '#efe3b6', 6);
    E.parts[0].take = ((t) => k => { if (k > .2) mayo.visible = parsley.visible = false; return t(k); })(E.parts[0].take);
    return finalize(g, E);
  },
  mors(g) {
    const E = eater('drink');
    const glass = phys({ color: '#ffffff', roughness: .04, transmission: .9, thickness: .004, transparent: true, opacity: .35, side: THREE.DoubleSide });
    mesh(new THREE.CylinderGeometry(.034, .029, .13, 32, 1, true), glass, 0, .065, 0, g);
    mesh(new THREE.CylinderGeometry(.029, .029, .006, 32), glass, 0, .003, 0, g);
    const liq = mesh(new THREE.CylinderGeometry(.032, .028, .1, 32), phys({ color: '#a10f2a', roughness: .08, transmission: .4, thickness: .05, transparent: true, opacity: .88 }), 0, .056, 0, g);
    const ice = []; for (let i = 0; i < 3; i++) ice.push(mesh(new RoundedBoxGeometry(.017, .016, .017, 2, .004), phys({ color: '#eef6fb', roughness: .05, transmission: .8, transparent: true, opacity: .6 }), Math.cos(i * 2.1) * .011, .1, Math.sin(i * 2.1) * .011, g));
    for (let i = 0; i < 2; i++) mesh(new THREE.SphereGeometry(.0045, 10, 8), std({ color: '#7a0c1c', roughness: .2 }), .012 - i * .02, .107, .008, g);
    const straw = mesh(new THREE.CylinderGeometry(.0025, .0025, .19, 8), std({ color: '#e44a3a', roughness: .4 }), .012, .11, 0, g); straw.rotation.z = .2;
    const n = 6; E.parts.push({ n, k: 0, take: k => { liq.scale.y = Math.max(.02, 1 - k); liq.position.y = .006 + .05 * (1 - k); ice.forEach(c => c.position.y = Math.max(.012, .1 - k * .085)); return { p: g.localToWorld(V3(0, .1, 0)), col: '#a10f2a', kind: 'liquid' }; } });
    return finalize(g, E);
  },
  // ---- dinner ----
  plov(g) {
    const E = eater('spoon');
    g.add(plate());
    const rice = new THREE.CapsuleGeometry(.0013, .005, 3, 6); rice.rotateZ(Math.PI / 2);
    const mnd = mound(g, { n: 900, R: .062, H: .032, geo: rice, colors: ['#e9c46a', '#e3b955', '#f1d38c', '#d9a441', '#f4e2b0'], y0: .009 });
    const carrot = new THREE.BoxGeometry(.016, .0022, .0022);
    const car = mound(g, { n: 70, R: .06, H: .031, geo: carrot, colors: ['#e46b1f', '#ee7f2b', '#d95e16'], y0: .011 });
    const lamb = [];
    for (let i = 0; i < 6; i++) { const a = i * 1.1, d = rr(.01, .04); const l = mesh(new RoundedBoxGeometry(.018, .013, .016, 2, .004), std({ map: TX.char(), roughness: .6 }), Math.cos(a) * d, .03 + rnd() * .008, Math.sin(a) * d, g); l.rotation.set(rnd(), rnd() * 7, rnd()); lamb.push(l); }
    // the whole head of garlic crowning the plov
    const garlic = new THREE.Group(); garlic.position.set(0, .041, -.006); g.add(garlic);
    for (let i = 0; i < 8; i++) { const c = mesh(new THREE.SphereGeometry(.008, 12, 10), std({ color: '#efe4cf', roughness: .5 }), Math.cos(i * .785) * .0075, 0, Math.sin(i * .785) * .0075, garlic); c.scale.set(.75, 1.3, .75); c.rotation.z = Math.cos(i * .785) * .3; c.rotation.x = -Math.sin(i * .785) * .3; }
    const ch = mound(g, { n: 10, R: .045, H: .02, geo: new THREE.SphereGeometry(.0042, 10, 8), colors: ['#d8b36a'], y0: .02 });
    grainsPart(E, mnd.inst, mnd.centers, '#e9c46a', 7);
    grainsPart(E, car.inst, car.centers, '#e46b1f', 2);
    piecesPart(E, lamb.sort((a, b) => b.position.z - a.position.z), '#7b3b1c', 1);
    grainsPart(E, ch.inst, ch.centers, '#d8b36a', 1);
    return finalize(g, E);
  },
  shashlik(g) {
    const E = eater('fork');
    const p = plate(.13); g.add(p);
    // lavash under the skewer
    const lgeo = new THREE.PlaneGeometry(.16, .12, 12, 8); lgeo.rotateX(-Math.PI / 2); const lp = lgeo.attributes.position;
    for (let i = 0; i < lp.count; i++) lp.setY(i, .002 * Math.sin(lp.getX(i) * 60) + .002 * Math.cos(lp.getZ(i) * 50));
    lgeo.computeVertexNormals(); mesh(lgeo, std({ map: TX.lavash(), roughness: .85, side: THREE.DoubleSide }), 0, .013, -.01, g);
    // skewer with a twisted handle ring
    const st = mat('steel', () => std({ color: '#cfd2d6', metalness: 1, roughness: .25 }));
    const sk = new THREE.Group(); sk.position.set(0, .03, -.005); sk.rotation.y = .35; g.add(sk);
    mesh(new THREE.BoxGeometry(.25, .0025, .005), st, 0, 0, 0, sk);
    mesh(new THREE.TorusGeometry(.012, .0022, 8, 18), st, .136, 0, 0, sk).rotation.x = Math.PI / 2;
    const chunks = [];
    for (let i = 0; i < 6; i++) { const c = mesh(new RoundedBoxGeometry(.026, .022, .024, 2, .006), std({ map: TX.char(), bumpMap: TX.char(), bumpScale: 3, roughness: .7 }), -.08 + i * .03, 0, 0, sk); c.rotation.set(rnd() * .6, rnd() * .6, rnd() * .6); chunks.push(c); }
    // pickled onion rings and a ramekin of red sauce
    for (let i = 0; i < 6; i++) { const o = mesh(new THREE.TorusGeometry(rr(.01, .016), .0022, 8, 22), std({ color: '#efe0ef', roughness: .35 }), rr(-.05, .05), .016, rr(.04, .07), g); o.rotation.x = Math.PI / 2 + rr(-.2, .2); }
    const rm = ramekin(.024, .022, '#a3251a'); rm.position.set(.08, .009, .06); g.add(rm);
    dillSprigs(g, 10, .05, .018);
    piecesPart(E, chunks, '#7b3b1c', 2);
    return finalize(g, E);
  },
  golubcy(g) {
    const E = eater('fork');
    g.add(plate());
    mesh(new THREE.CircleGeometry(.075, 36).rotateX(-Math.PI / 2), phys({ color: '#b8452a', roughness: .2, clearcoat: .7 }), 0, .0103, 0, g);
    const rolls = [];
    for (const [x, z] of [[-.026, .0], [.026, -.004]]) {
      const geo = new THREE.CapsuleGeometry(.022, .045, 10, 20); geo.rotateX(Math.PI / 2);
      const h = slabHolder(g, x, .028, z - .045); mesh(geo, std({ map: TX.leaf(), roughness: .55 }), 0, 0, .045, h); rolls.push(h);
    }
    dollop(g, 0, .05, .0, .015); dillSprigs(g, 10, .04, .052);
    slabPart(E, rolls[0], .09, '#c8d79a', 4); slabPart(E, rolls[1], .09, '#c8d79a', 4);
    return finalize(g, E);
  },
  shuba(g) {
    const E = eater('fork');
    g.add(plate(.1));
    const sideM = std({ map: TX.shuba(), roughness: .7 }), topM = std({ color: '#f2ecd9', roughness: .6 });
    const h = slabHolder(g, 0, .009, -.045);
    mesh(new THREE.CylinderGeometry(.045, .046, .045, 40), [sideM, topM, topM], 0, .0225, .045, h);
    // grated egg yolk & white on top
    const egg = mound(h, { n: 160, R: .042, H: .002, geo: new THREE.BoxGeometry(.0035, .002, .0035), colors: ['#f4d34a', '#f8f3e4', '#f6dc6a'], y0: .046, cz: .045 });
    dillSprigs(h, 6, .02, .05); void egg;
    slabPart(E, h, .09, '#7a2350', 6);
    return finalize(g, E);
  },
  pirozhki(g) {
    const E = eater('hand');
    g.add(plate());
    const glaze = phys({ map: TX.crust('#c9823a', '#9a5a22'), roughness: .3, clearcoat: .7, clearcoatRoughness: .3 });
    const pieces = [];
    for (let i = 0; i < 3; i++) {
      const geo = new THREE.SphereGeometry(.03, 28, 18); geo.scale(1.65, .62, 1); const p = geo.attributes.position;
      for (let j = 0; j < p.count; j++) { const y = p.getY(j), z = p.getZ(j); if (y > 0) p.setY(j, y + .0016 * Math.max(0, 1 - Math.abs(z) / .004)); }   // seam ridge
      geo.computeVertexNormals();
      const pz = mesh(geo, glaze, -.035 + i * .036, .022, -.02 + (i % 2) * .04, g); pz.rotation.y = .4 - i * .3; pieces.push(pz);
    }
    piecesPart(E, pieces.sort((a, b) => b.position.z - a.position.z), '#c9823a', 3, 'chunk', true);
    return finalize(g, E);
  },
  medovik(g) {
    const E = eater('fork');
    g.add(plate(.09));
    // a slice of honey cake: extruded sector, tip toward the eater; thin layers on every side, crumb on top
    const w = .7, r = .085, hgt = .055;
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.absarc(0, 0, r, Math.PI / 2 + w / 2, Math.PI / 2 - w / 2, true); sh.lineTo(0, 0);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: hgt, bevelEnabled: true, bevelThickness: .002, bevelSize: .002, bevelSegments: 2, curveSegments: 16 });
    geo.rotateX(-Math.PI / 2);     // extrusion → up, sector y → -z (arc far from the eater, tip at z = 0)
    const lay = TX.layers(['#c4853a', '#f1dfb8'], 14).clone(); lay.wrapS = lay.wrapT = THREE.RepeatWrapping; lay.repeat.set(8, 12); lay.needsUpdate = true;
    const h = slabHolder(g, 0, .011, -r * .55);
    const cake = mesh(geo, [std({ map: TX.crust('#d9a04e', '#a86a2a'), roughness: .9 }), std({ map: lay, roughness: .8 })], 0, 0, r, h);
    void cake;
    for (let i = 0; i < 18; i++) mesh(new THREE.SphereGeometry(rr(.0015, .003), 6, 5), M.crumb(i % 2 ? '#b97a35' : '#d9a04e'), rr(-.05, .05), .001, rr(.02, .07), g);
    slabPart(E, h, r, '#c98a3a', 5);
    return finalize(g, E);
  },

};

// ---------- cutlery: tip at the origin, handle along +Z (towards the eater), tilted up a little ----------
export function makeUtensil(kind) {
  const g = new THREE.Group(), st = mat('steelU', () => std({ color: '#e6e8eb', metalness: .72, roughness: .26, envMapIntensity: 1.4 }));
  const ext = (shape, depth = .0016) => { const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: .0004, bevelSize: .0004, bevelSegments: 1, curveSegments: 10 }); geo.rotateX(Math.PI / 2); geo.translate(0, depth / 2, 0); return geo; };
  if (kind === 'spoon') {
    const bowlG = new THREE.SphereGeometry(.018, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2); bowlG.scale(.78, .38, 1.1);
    const b = mesh(bowlG, st, 0, .006, 0, g); b.material = mat('steel2', () => std({ color: '#e6e8eb', metalness: .72, roughness: .26, envMapIntensity: 1.4, side: THREE.DoubleSide }));
    const hs = new THREE.Shape(); hs.moveTo(-.003, .018); hs.lineTo(.003, .018); hs.quadraticCurveTo(.006, .11, .007, .15); hs.quadraticCurveTo(0, .158, -.007, .15); hs.quadraticCurveTo(-.006, .11, -.003, .018);
    const hm = mesh(ext(hs), st, 0, .005, 0, g); hm.rotation.x = -.12;
    g.userData.tip = V3(0, .006, 0);
  } else if (kind === 'fork') {
    const s = new THREE.Shape(); s.moveTo(-.011, 0);
    for (let i = 0; i < 4; i++) { const x0 = -.011 + i * .0059; s.lineTo(x0, -.032); s.lineTo(x0 + .0035, -.032); s.lineTo(x0 + .0035, -.006); if (i < 3) s.lineTo(x0 + .0059, -.006); }
    s.lineTo(.0115, -.032); s.lineTo(.0115, 0); s.quadraticCurveTo(.004, .02, .0035, .03); s.quadraticCurveTo(.006, .11, .0072, .15); s.quadraticCurveTo(0, .158, -.0072, .15); s.quadraticCurveTo(-.006, .11, -.0035, .03); s.quadraticCurveTo(-.004, .02, -.011, 0);
    const f = mesh(ext(s), st, 0, .004, .032, g); f.rotation.x = -.1;
    g.userData.tip = V3(0, .006, .004);
  } else {   // table knife
    const s = new THREE.Shape(); s.moveTo(0, -.09); s.quadraticCurveTo(.011, -.07, .01, 0); s.lineTo(.006, .005); s.lineTo(.0065, .12); s.quadraticCurveTo(0, .128, -.0065, .12); s.lineTo(-.0055, .005); s.lineTo(-.003, 0); s.lineTo(-.003, -.07); s.quadraticCurveTo(-.002, -.088, 0, -.09);
    mesh(ext(s, .0014), st, 0, .002, .09, g);
    g.userData.tip = V3(0, .003, 0);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
// a paper napkin wrapped round a fork and knife, as served on the train
export function makeCutleryRoll() {
  const g = new THREE.Group();
  const paper = mat('napkin', () => std({ map: canvasTex(128, 64, (c, w, h) => { c.fillStyle = '#f7f6f2'; c.fillRect(0, 0, w, h); c.fillStyle = '#c8102e'; c.fillRect(0, h * .42, w, h * .16); }), roughness: .95 }));
  const r = mesh(new THREE.CylinderGeometry(.011, .011, .17, 16), paper, 0, .011, 0, g); r.rotation.x = Math.PI / 2;
  mesh(new THREE.CylinderGeometry(.0055, .0045, .03, 10), mat('steel', () => std({ color: '#d4d7db', metalness: 1, roughness: .22 })), 0, .011, -.098, g).rotation.x = Math.PI / 2;
  return g;
}
// what sits on the spoon / fork while it travels to the mouth
export function makeMorsel(kind, col) {
  const m = std({ color: col, roughness: kind === 'liquid' ? .1 : .55 });
  if (kind === 'liquid') { const d = new THREE.Mesh(new THREE.SphereGeometry(.013, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), m); d.scale.set(.8, .18, 1.05); return d; }
  if (kind === 'grain') { const d = new THREE.Mesh(new THREE.SphereGeometry(.011, 12, 8), m); d.scale.set(1, .55, 1.15); return d; }
  const d = new THREE.Mesh(new RoundedBoxGeometry(.016, .012, .016, 2, .004), m); return d;
}
// leftovers once the plate is empty: a light sauce smear and a few crumbs
export function addLeftovers(dish, y = .0105, R = .07) {
  const col = { borsch: 'rgba(140,20,45,.45)', solyanka: 'rgba(180,90,30,.4)', stroganov: 'rgba(160,110,70,.4)', golubcy: 'rgba(184,69,42,.45)', shashlik: 'rgba(163,37,26,.35)' }[dish.userData.kind] || 'rgba(170,140,90,.28)';
  const t = canvasTex(256, 256, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = col; g.lineCap = 'round'; for (let i = 0; i < 4; i++) { g.lineWidth = rr(8, 22); g.beginPath(); g.moveTo(rr(60, 200), rr(60, 200)); g.quadraticCurveTo(rr(40, 220), rr(40, 220), rr(60, 200), rr(60, 200)); g.stroke(); } speckle(g, w, h, 14, [col], 2, 5); });
  const s = new THREE.Mesh(new THREE.CircleGeometry(R, 32).rotateX(-Math.PI / 2), std({ map: t, transparent: true, roughness: .3, depthWrite: false }));
  s.position.y = y; s.castShadow = false; dish.add(s);
}

// ---------- vending machine snacks (on the table or in your hand) ----------
export const SNACKS = [
  { id: 'water', zh: '矿泉水', ru: 'Вода питьевая', price: 10, e: '💧', d: '0.5 升，不含气', eat: 'drink', bites: 5 },
  { id: 'noodles', zh: '杯面', ru: 'Лапша быстрого приготовления', price: 16, e: '🍜', d: '去开水炉接热水，泡 3 分钟', eat: 'spoon', bites: 8, needsWater: true },
  { id: 'choc', zh: '牛奶巧克力', ru: 'Шоколад молочный', price: 15, e: '🍫', d: '经典的女孩包装巧克力', eat: 'hand', bites: 4 },
  { id: 'chips', zh: '薯片', ru: 'Чипсы', price: 15, e: '🥔', d: '酸奶油洋葱味', eat: 'hand', bites: 6 },
  { id: 'wafers', zh: '威化饼', ru: 'Вафли', price: 10, e: '🧇', d: '榛子奶油夹心', eat: 'hand', bites: 4 },
  { id: 'coffee', zh: '罐装咖啡', ru: 'Кофе в банке', price: 15, e: '☕', d: '冰美式，提神', eat: 'drink', bites: 4 },
  { id: 'juice', zh: '苹果汁', ru: 'Сок яблочный', price: 12, e: '🧃', d: '小盒装，带吸管', eat: 'drink', bites: 3 },
  { id: 'sushki', zh: '小面包圈', ru: 'Сушки', price: 8, e: '🥯', d: '配茶的经典小干圈', eat: 'hand', bites: 6 },
  // sold by the babushkas on the platform
  { id: 'pirozhki', vendor: true, zh: '卷心菜馅饼', ru: 'Пирожки с капустой', price: 12, e: '🥟', d: '刚炸好的，还热乎，三个一包', eat: 'hand', bites: 6 },
  { id: 'kartoshka', vendor: true, zh: '莳萝煮土豆', ru: 'Картошка с укропом', price: 15, e: '🥔', d: '一包热土豆，黄油和莳萝', eat: 'hand', bites: 5 },
  { id: 'vobla', vendor: true, zh: '风干鱼', ru: 'Вобла', price: 18, e: '🐟', d: '伏尔加河的咸干鱼，配啤酒的那种', eat: 'hand', bites: 4 },
  { id: 'plombir', vendor: true, zh: '华夫筒冰淇淋', ru: 'Пломбир', price: 10, e: '🍦', d: '经典苏联奶油冰淇淋', eat: 'hand', bites: 4 },
];
export function makeSnack(id) {
  seed = 99 + id.length * 13;
  const g = new THREE.Group(); g.userData.snack = id;
  const E = eater(((SNACKS.find(s => s.id === id) || GOOD[id]) || {}).eat || 'hand');
  const label = (bg, fg, text, sub = '') => canvasTex(256, 128, (c, w, h) => { c.fillStyle = bg; c.fillRect(0, 0, w, h); c.fillStyle = fg; c.font = '700 34px Arial'; c.textAlign = 'center'; c.fillText(text, w / 2, h * .5); c.font = '500 18px Arial'; c.fillText(sub, w / 2, h * .78); });
  if (id === 'water' || id === 'coffee') {
    const isW = id === 'water';
    const body = isW ? phys({ color: '#dceff8', roughness: .05, transmission: .85, transparent: true, opacity: .45 }) : std({ map: label('#2b2b2e', '#e9c77a', 'КОФЕ', 'americano'), roughness: .35, metalness: .6 });
    mesh(new THREE.CylinderGeometry(isW ? .032 : .027, isW ? .032 : .027, isW ? .2 : .12, 28), body, 0, isW ? .1 : .06, 0, g);
    if (isW) { const lab = mesh(new THREE.CylinderGeometry(.0325, .0325, .06, 28, 1, true), std({ map: label('#1d6fb8', '#ffffff', 'ВОДА', '0,5 л'), roughness: .5 }), 0, .1, 0, g); void lab; mesh(new THREE.CylinderGeometry(.013, .014, .022, 16), std({ color: '#1d6fb8', roughness: .4 }), 0, .21, 0, g); }
    else mesh(new THREE.CylinderGeometry(.022, .027, .01, 24), std({ color: '#c9ccd0', metalness: 1, roughness: .2 }), 0, .125, 0, g);
    const liq = isW ? mesh(new THREE.CylinderGeometry(.03, .03, .17, 24), phys({ color: '#e8f6fd', transmission: .9, transparent: true, opacity: .3, roughness: .02 }), 0, .088, 0, g) : null;
    E.parts.push({ n: isW ? 5 : 4, k: 0, take: k => { if (liq) { liq.scale.y = Math.max(.02, 1 - k); liq.position.y = .004 + .085 * (1 - k); } return { p: g.localToWorld(V3(0, .15, 0)), col: isW ? '#e8f6fd' : '#3a2416', kind: 'liquid' }; } });
  } else if (id === 'juice') {
    mesh(new RoundedBoxGeometry(.045, .1, .03, 2, .004), std({ map: label('#5aa02c', '#ffffff', 'СОК', 'яблоко'), roughness: .6 }), 0, .05, 0, g);
    const st = mesh(new THREE.CylinderGeometry(.002, .002, .05, 6), std({ color: '#ffffff' }), .01, .12, 0, g); st.rotation.z = .2;
    E.parts.push({ n: 3, k: 0, take: () => ({ p: g.localToWorld(V3(0, .1, 0)), col: '#e3c14a', kind: 'liquid' }) });
  } else if (id === 'noodles') {
    const cup = std({ map: label('#c8102e', '#ffffff', 'ЛАПША', 'курица'), roughness: .5 });
    mesh(new THREE.CylinderGeometry(.048, .036, .1, 32, 1, true), cup, 0, .05, 0, g).material.side = THREE.DoubleSide;
    mesh(new THREE.CircleGeometry(.036, 24).rotateX(-Math.PI / 2), std({ color: '#efe9de' }), 0, .002, 0, g);
    const lid = mesh(new THREE.CircleGeometry(.05, 32).rotateX(-Math.PI / 2), std({ color: '#d9dbdf', metalness: .7, roughness: .3, side: THREE.DoubleSide }), 0, .1005, 0, g); lid.name = 'lid';
    const broth = mesh(new THREE.CircleGeometry(.046, 32).rotateX(-Math.PI / 2), phys({ color: '#d79a3e', roughness: .1, clearcoat: .7 }), 0, .085, 0, g); broth.visible = false; broth.name = 'broth';
    const nd = mesh(new THREE.TorusKnotGeometry(.02, .0035, 120, 8, 5, 7), std({ color: '#f1d88c', roughness: .5 }), 0, .075, 0, g); nd.scale.y = .45; nd.visible = false; nd.name = 'noodle';
    g.userData.wet = false;
    g.userData.addWater = () => { lid.rotation.x = -Math.PI / 2 + .5; lid.position.set(0, .1, -.05); broth.visible = nd.visible = true; g.userData.wet = true; };
    E.parts.push({ n: 8, k: 0, take: k => { broth.position.y = .085 - .07 * k; nd.position.y = .075 - .06 * k; nd.scale.setScalar(1 - k * .7); nd.scale.y = .45 * (1 - k * .7); if (k >= 1) broth.visible = nd.visible = false; return { p: g.localToWorld(V3(0, broth.position.y, .01)), col: '#f1d88c', kind: 'grain' }; } });
  } else if (id === 'choc') {
    const bar = new THREE.Group(); bar.position.y = .006; g.add(bar);
    mesh(new RoundedBoxGeometry(.075, .01, .16, 2, .002), std({ map: label('#f3efe6', '#b01020', 'ШОКОЛАД', 'молочный'), roughness: .5 }), 0, 0, 0, bar);
    const pieces = []; for (let i = 0; i < 4; i++) pieces.push(mesh(new RoundedBoxGeometry(.07, .008, .035, 2, .002), std({ color: '#5a3320', roughness: .45 }), 0, .009, -.055 + i * .037, bar));
    piecesPart(E, pieces.reverse(), '#5a3320', 1, 'chunk', true);
  } else if (id === 'chips') {
    const bag = new THREE.SphereGeometry(.07, 24, 16); bag.scale(.75, .3, 1.05);
    mesh(bag, std({ map: label('#f0b400', '#1d3b8a', 'ЧИПСЫ', 'сметана и лук'), roughness: .25, metalness: .4 }), 0, .022, 0, g);
    const chips = []; for (let i = 0; i < 6; i++) { const c = mesh(new THREE.SphereGeometry(.014, 12, 8, 0, Math.PI * 2, 0, Math.PI / 3), std({ color: '#efc463', roughness: .5, side: THREE.DoubleSide }), rr(-.02, .02), .045, rr(-.04, .03), g); c.scale.y = .4; c.rotation.set(rnd(), rnd() * 7, rnd()); chips.push(c); }
    piecesPart(E, chips, '#efc463', 1, 'chunk', true);
  } else if (id === 'wafers') {
    const pk = mesh(new RoundedBoxGeometry(.06, .02, .13, 2, .004), std({ map: label('#6b3a1e', '#f5d98a', 'ВАФЛИ', 'фундук'), roughness: .4, metalness: .3 }), 0, .01, 0, g);
    const w = []; for (let i = 0; i < 4; i++) w.push(mesh(new THREE.BoxGeometry(.05, .01, .025), std({ map: TX.crust('#e2b768', '#c48c3c'), roughness: .7 }), .07, .006 + i * .0101, -.02 + (i % 2) * .005, g));
    piecesPart(E, w.reverse(), '#e2b768', 1, 'chunk', true); void pk;
  } else if (id === 'sushki') {
    const bagM = std({ color: '#f6efe0', roughness: .3, transparent: true, opacity: .75 });
    mesh(new RoundedBoxGeometry(.09, .025, .12, 2, .01), bagM, 0, .0125, 0, g);
    const s = []; for (let i = 0; i < 6; i++) s.push(mesh(new THREE.TorusGeometry(.014, .0055, 10, 22), std({ map: TX.crust('#d99a48', '#a8662a'), roughness: .5 }), rr(-.03, .03), .028 + i * .002, rr(-.04, .04), g));
    s.forEach(t => t.rotation.x = Math.PI / 2 + rr(-.3, .3));
    piecesPart(E, s, '#d99a48', 1, 'chunk', true);
  }
  else if (id === 'pirozhki') {
    mesh(new THREE.CircleGeometry(.11, 6).rotateX(-Math.PI / 2), std({ color: '#efe6d2', roughness: .9, side: THREE.DoubleSide }), 0, .002, 0, g);
    const p = []; for (let i = 0; i < 3; i++) { const b = mesh(new THREE.SphereGeometry(.04, 20, 12), std({ map: TX.crust('#d9963e', '#a8622a'), roughness: .6 }), -.045 + i * .045, .018, (i % 2) * .02 - .01, g); b.scale.set(.75, .45, 1.15); b.rotation.y = .3 * (i - 1); p.push(b); }
    piecesPart(E, p, '#d9963e', 2, 'chunk', true);
  } else if (id === 'kartoshka') {
    mesh(new THREE.CylinderGeometry(.075, .06, .03, 24, 1, true), std({ color: '#e9dfc8', roughness: .9, side: THREE.DoubleSide }), 0, .015, 0, g);
    mesh(new THREE.CircleGeometry(.06, 24).rotateX(-Math.PI / 2), std({ color: '#e9dfc8', roughness: .9 }), 0, .002, 0, g);
    const p = []; for (let i = 0; i < 5; i++) { const a = i * 1.26; const k = mesh(new THREE.SphereGeometry(.024, 14, 10), std({ color: '#ecd58c', roughness: .55 }), Math.cos(a) * .03, .025 + (i % 2) * .006, Math.sin(a) * .03, g); k.scale.set(1, .8, 1.2); p.push(k);
      for (let j = 0; j < 4; j++) { const d = mesh(new THREE.BoxGeometry(.006, .002, .003), std({ color: '#3f7a2a' }), rr(-.015, .015), .02, rr(-.015, .015), k); d.rotation.y = rr(0, 3); } }
    piecesPart(E, p, '#ecd58c', 1, 'chunk', true);
  } else if (id === 'vobla') {
    mesh(new THREE.PlaneGeometry(.26, .1).rotateX(-Math.PI / 2), std({ color: '#d8cdb0', roughness: .95 }), 0, .002, 0, g);
    const fishM = std({ color: '#a98a52', roughness: .45, metalness: .25 }), p = [];
    for (let i = 0; i < 4; i++) { const s2 = mesh(new THREE.SphereGeometry(.032 - Math.abs(i - 1.2) * .005, 16, 10), fishM, -.075 + i * .045, .018, 0, g); s2.scale.set(1.15, .55, .6); p.push(s2); }
    const tail = mesh(new THREE.ConeGeometry(.025, .05, 4), fishM, .12, .018, 0, g); tail.rotation.z = Math.PI / 2; tail.scale.z = .3;
    mesh(new THREE.SphereGeometry(.005, 8, 6), std({ color: '#111' }), -.1, .024, .01, g);
    piecesPart(E, p, '#c7a26a', 1, 'chunk', true);
  } else if (id === 'plombir') {
    const cup = mesh(new THREE.CylinderGeometry(.034, .024, .06, 20, 1, true), std({ map: TX.crust('#d9a858', '#b07a32'), roughness: .7, side: THREE.DoubleSide }), 0, .03, 0, g); void cup;
    const p = []; for (let i = 0; i < 3; i++) p.push(mesh(new THREE.SphereGeometry(.03 - i * .004, 18, 12), std({ color: '#fbf6ea', roughness: .35 }), 0, .06 + i * .02, 0, g));
    piecesPart(E, p.reverse(), '#fbf6ea', 1, 'chunk', true);
  } else if (GOOD[id]) {    // any other good has no hand-built model: a labelled bottle / cup / pack, colour from the id
    const G = GOOD[id], hue = hash01(id), hex = '#' + new THREE.Color().setHSL(hue, .5, .42).getHexString(), word = G.ru.replace(/[«»(),.]/g, '').split(' ').filter(w => w.length > 2)[0] || G.ru;
    const tag = canvasTex(256, 128, (c, w, h) => { c.fillStyle = hex; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = '56px Arial'; c.fillText(G.e, w / 2, h * .56); c.font = '700 22px Arial'; c.fillText(word.toUpperCase().slice(0, 13), w / 2, h * .9); });
    const n = G.bites || 4;
    if (G.eat === 'drink') {
      const tall = G.cat === 'alc' ? .26 : .2, r = G.cat === 'alc' ? .03 : .028;
      mesh(new THREE.CylinderGeometry(r, r, tall * .75, 24), phys({ color: hex, roughness: .12, transmission: .5, transparent: true, opacity: .65 }), 0, tall * .375, 0, g);
      mesh(new THREE.CylinderGeometry(r * .45, r, tall * .12, 24), phys({ color: hex, roughness: .12, transparent: true, opacity: .65 }), 0, tall * .81, 0, g);
      mesh(new THREE.CylinderGeometry(r * .45, r * .45, tall * .16, 16), phys({ color: hex, roughness: .12, transparent: true, opacity: .65 }), 0, tall * .95, 0, g);
      mesh(new THREE.CylinderGeometry(r * 1.01, r * 1.01, tall * .34, 24, 1, true), std({ map: tag, roughness: .5, side: THREE.DoubleSide }), 0, tall * .36, 0, g);
      mesh(new THREE.CylinderGeometry(r * .5, r * .5, .014, 12), std({ color: '#d9d9d9', metalness: .8, roughness: .3 }), 0, tall + .005, 0, g);
      const liq = mesh(new THREE.CylinderGeometry(r * .9, r * .9, tall * .7, 20), std({ color: hex, roughness: .3, transparent: true, opacity: .5 }), 0, tall * .36, 0, g);
      E.parts.push({ n, k: 0, take: k => { liq.scale.y = Math.max(.02, 1 - k); liq.position.y = .004 + tall * .35 * (1 - k); return { p: g.localToWorld(V3(0, tall * .75, 0)), col: hex, kind: 'liquid' }; } });
    } else if (G.eat === 'spoon') {
      mesh(new THREE.CylinderGeometry(.04, .03, .09, 28, 1, true), std({ map: tag, roughness: .5, side: THREE.DoubleSide }), 0, .045, 0, g);
      mesh(new THREE.CircleGeometry(.03, 24).rotateX(-Math.PI / 2), std({ color: '#efe9de' }), 0, .002, 0, g);
      const fill = mesh(new THREE.CircleGeometry(.038, 28).rotateX(-Math.PI / 2), std({ color: '#b98a4a', roughness: .5 }), 0, .075, 0, g);
      const lid = mesh(new THREE.CylinderGeometry(.042, .042, .004, 28), std({ color: '#d9dbdf', metalness: .6, roughness: .3 }), 0, .092, -.045, g); lid.rotation.x = -.5;
      E.parts.push({ n, k: 0, take: k => { fill.position.y = .075 - .06 * k; if (k >= 1) fill.visible = false; return { p: g.localToWorld(V3(0, fill.position.y, .01)), col: '#b98a4a', kind: 'grain' }; } });
    } else {
      mesh(new RoundedBoxGeometry(.09, .028, .13, 2, .006), std({ map: tag, roughness: .45 }), 0, .014, 0, g);
      const pcs = []; for (let i = 0; i < n; i++) pcs.push(mesh(new RoundedBoxGeometry(.034, .012, .024, 2, .004), std({ color: new THREE.Color().setHSL((hue + .08) % 1, .45, .6), roughness: .55 }), .085, .008 + (i % 2) * .001, -.045 + i * .03, g));
      piecesPart(E, pcs, '#c9a064', 1, 'chunk', true);
    }
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return finalize(g, E);
}
