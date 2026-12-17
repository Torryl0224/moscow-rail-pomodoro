// Simple but well-proportioned humanoids (conductor / passengers) with procedural poses.
import * as THREE from 'three';
import { faceTex, fabric } from './tex.js';

const M = (color, rough = .7, metal = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
function cap(r, len, mat, seg = 10) { const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 6, seg), mat); m.castShadow = true; return m; }
function lathe(profile, mat, seg = 20) { const g = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), seg); const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; return m; }

const SKINS = ['#eac3a2', '#e0b08c', '#f1cfb4', '#d29a74', '#c98d68'];
const HAIRS = ['#2a1c14', '#4a3020', '#7a5230', '#b08850', '#1b1b1b', '#9a9a9a'];
const COATS = ['#2f3f55', '#5a2f2f', '#3e5a3a', '#6b6f76', '#4a3b5e', '#8a6a3a', '#26303d', '#7a2e3e'];

export function makePerson(o = {}) {
  const kind = o.kind || 'passenger', female = o.female ?? (kind === 'conductor'), r = Math.random;
  const skinC = o.skin || SKINS[(r() * SKINS.length) | 0], hairC = o.hair || HAIRS[(r() * HAIRS.length) | 0];
  const coatC = kind === 'conductor' ? '#2a3344' : (o.coat || COATS[(r() * COATS.length) | 0]);
  const pantsC = kind === 'conductor' ? '#1f2633' : (o.pants || ['#22252c', '#2f3a4f', '#3b3a38', '#4a4f5a'][(r() * 4) | 0]);
  const skin = M(skinC, .55), hair = M(hairC, .6), coat = new THREE.MeshStandardMaterial({ color: coatC, roughness: .85, ...(kind === 'conductor' ? { map: fabric('#2a3344', '#2a3344', 'weave').map, normalMap: fabric('#2a3344', '#2a3344', 'weave').normalMap } : {}) });
  const pants = M(pantsC, .8), shoe = M('#141414', .35), red = M('#c8102e', .6), gold = M('#c9a227', .3, .8), white = M('#f2f2f2', .6);
  const s = o.scale || (female ? .96 : 1.02);

  const root = new THREE.Group(); root.name = 'person';
  const body = new THREE.Group(); root.add(body); body.scale.setScalar(s);
  const hips = new THREE.Group(); hips.position.y = .92; body.add(hips);

  // torso (jacket), local origin at hips, faces +Z
  const torso = new THREE.Group(); hips.add(torso);
  const tor = lathe([[0, 0], [.15, 0], [.165, .08], [.15, .2], [.16, .34], [.185, .44], [.17, .52], [.09, .56], [0, .57]], coat, 22);
  tor.scale.set(1, 1, .62); torso.add(tor);
  if (female && kind === 'conductor') { const sk = lathe([[0, .02], [.16, .02], [.2, -.18], [.23, -.42], [0, -.42]], coat, 22); sk.scale.set(1, 1, .7); hips.add(sk); }
  // collar/scarf
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(.065, .03, 8, 16), kind === 'conductor' ? red : M(['#d9d9d9', '#8a2a2a', '#2a4a8a'][(r() * 3) | 0], .8));
  scarf.rotation.x = Math.PI / 2; scarf.position.set(0, .56, .01); torso.add(scarf);
  if (kind === 'conductor') {
    for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(.009, 8, 6), gold); b.position.set(.03, .44 - i * .11, .105); torso.add(b); }
    const badge = new THREE.Mesh(new THREE.PlaneGeometry(.06, .02), white); badge.position.set(-.075, .42, .1); badge.rotation.y = -.25; torso.add(badge);
    const tie = new THREE.Mesh(new THREE.ConeGeometry(.03, .14, 4), red); tie.position.set(0, .47, .09); tie.rotation.x = Math.PI; torso.add(tie);
    for (const sx of [-1, 1]) { const ep = new THREE.Mesh(new THREE.BoxGeometry(.08, .01, .05), gold); ep.position.set(sx * .14, .535, 0); torso.add(ep); }
  }
  // neck + head
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(.045, .05, .08, 10), skin); neck.position.y = .6; torso.add(neck);
  const head = new THREE.Group(); head.position.y = .7; torso.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(.105, 28, 20), new THREE.MeshStandardMaterial({ map: faceTex(skinC, hairC, female), roughness: .55 }));
  skull.scale.set(.9, 1.12, .98); skull.rotation.y = -Math.PI / 2; skull.castShadow = true; head.add(skull);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(.014, .035, 6), skin); nose.rotation.x = Math.PI / 2; nose.position.set(0, -.012, .1); head.add(nose);
  for (const sx of [-1, 1]) { const ear = new THREE.Mesh(new THREE.SphereGeometry(.022, 8, 6), skin); ear.scale.set(.5, 1, .8); ear.position.set(sx * .094, 0, 0); head.add(ear); }
  // hair
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(.112, 24, 14, 0, Math.PI * 2, 0, Math.PI * .55), hair); hairCap.scale.set(.93, 1.12, 1.02); hairCap.rotation.x = -.35; hairCap.position.set(0, .012, -.008); head.add(hairCap);
  if (female) { const bun = new THREE.Mesh(new THREE.SphereGeometry(.05, 12, 10), hair); bun.position.set(0, -.02, -.1); head.add(bun); }
  if (kind === 'conductor') {
    const hat = new THREE.Group(); hat.position.set(0, .085, -.005); hat.rotation.x = -.08; head.add(hat);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(.118, .1, .07, 20), coat); crown.position.y = .02; hat.add(crown);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(.125, .118, .012, 20), coat); top.position.y = .058; hat.add(top);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(.102, .102, .022, 20), red); band.position.y = -.005; hat.add(band);
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(.1, .1, .008, 20, 1, false, -Math.PI / 2, Math.PI), M('#0d0d0d', .25)); visor.position.set(0, -.016, .05); visor.scale.set(1, 1, .7); visor.rotation.x = .25; hat.add(visor);
    const cockade = new THREE.Mesh(new THREE.SphereGeometry(.014, 8, 6), gold); cockade.position.set(0, .015, .11); hat.add(cockade);
  } else if (o.hat) { const beanie = new THREE.Mesh(new THREE.SphereGeometry(.115, 16, 10, 0, Math.PI * 2, 0, Math.PI * .5), M('#6a2a2a', .9)); beanie.position.y = .02; head.add(beanie); }

  // arms
  function arm(side) {
    const sh = new THREE.Group(); sh.position.set(side * .19, .5, 0); torso.add(sh);
    const up = cap(.045, .22, coat); up.position.y = -.14; sh.add(up);
    const el = new THREE.Group(); el.position.y = -.28; sh.add(el);
    const fo = cap(.04, .2, coat); fo.position.y = -.12; el.add(fo);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(.043, .043, .025, 10), kind === 'conductor' ? red : coat); cuff.position.y = -.23; el.add(cuff);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(.06, .09, .03), skin); hand.position.y = -.29; hand.castShadow = true; el.add(hand);
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(.012, .03, 4, 6), skin); thumb.position.set(-side * .025, -.27, .02); thumb.rotation.z = side * .5; el.add(thumb);
    for (let k = 0; k < 4; k++) { const fg = new THREE.Mesh(new THREE.CapsuleGeometry(.0085, .03 - Math.abs(k - 1.5) * .004, 3, 6), skin); fg.position.set((k - 1.5) * .0145, -.352, .004); el.add(fg); }
    const grip = new THREE.Group(); grip.position.y = -.31; el.add(grip);
    return { sh, el, grip };
  }
  const aL = arm(-1), aR = arm(1);
  // legs
  function leg(side) {
    const hp = new THREE.Group(); hp.position.set(side * .09, 0, 0); hips.add(hp);
    const th = cap(.065, .32, female && kind === 'conductor' ? skin : pants); th.position.y = -.22; hp.add(th);
    if (female && kind === 'conductor') th.material = M('#3a2f2a', .5);   // dark tights
    const kn = new THREE.Group(); kn.position.y = -.45; hp.add(kn);
    const sh = cap(.052, .32, female && kind === 'conductor' ? M('#3a2f2a', .5) : pants); sh.position.y = -.2; kn.add(sh);
    const ft = new THREE.Group(); ft.position.y = -.42; kn.add(ft);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(.09, .06, .24), shoe); sole.position.set(0, -.015, .05); sole.castShadow = true; ft.add(sole);
    return { hp, kn, ft };
  }
  const lL = leg(-1), lR = leg(1);

  const P = { root, body, hips, torso, head, aL, aR, lL, lR, kind };
  const hold = { L: null, R: null };
  P.hold = (side, obj) => { const g = side === 'L' ? aL.grip : aR.grip; if (hold[side]) g.remove(hold[side]); hold[side] = obj; if (obj) g.add(obj); };
  // carry an object (tray) level in front with both hands under it
  P.carry = (obj) => { if (P.carried) torso.remove(P.carried); P.carried = obj; if (obj) { obj.rotation.set(0, 0, 0); torso.add(obj); } };
  const _a = new THREE.Vector3(), _b = new THREE.Vector3();
  P.pose = (name, t = 0, k = 1) => {
    pose(P, name, t, k);
    if (P.carried) {
      const on = name === 'carry' || name === 'walkcarry'; P.carried.visible = on;
      if (on) { root.updateMatrixWorld(true); aL.grip.getWorldPosition(_a); aR.grip.getWorldPosition(_b); torso.worldToLocal(_a); torso.worldToLocal(_b); P.carried.position.set((_a.x + _b.x) / 2, (_a.y + _b.y) / 2 + .03, (_a.z + _b.z) / 2 - .02); P.carried.rotation.x = -torso.rotation.x; }
    }
  };
  pose(P, 'stand', 0);
  return P;
}

const E = (o, x = 0, y = 0, z = 0) => o.rotation.set(x, y, z);
function pose(P, name, t, k) {
  const { hips, torso, head, aL, aR, lL, lR, body } = P;
  E(hips); E(torso); E(head); [aL, aR].forEach(a => { E(a.sh); E(a.el); }); [lL, lR].forEach(l => { E(l.hp); E(l.kn); E(l.ft); });
  hips.position.y = .92; body.position.y = 0;
  aL.sh.rotation.z = -.08; aR.sh.rotation.z = .08; aL.el.rotation.x = -.15; aR.el.rotation.x = -.15;
  const breathe = Math.sin(t * 1.6) * .012; torso.rotation.x = breathe; head.rotation.x = -breathe;
  if (name === 'walk' || name === 'walkcarry') {
    const ph = t * (name === 'walkcarry' ? 4.4 : 5.2), sw = Math.sin(ph);
    lL.hp.rotation.x = sw * .45; lR.hp.rotation.x = -sw * .45;
    lL.kn.rotation.x = Math.max(0, -Math.cos(ph)) * .7 + .05; lR.kn.rotation.x = Math.max(0, Math.cos(ph)) * .7 + .05;
    lL.ft.rotation.x = -lL.hp.rotation.x * .3; lR.ft.rotation.x = -lR.hp.rotation.x * .3;
    aL.sh.rotation.x = -sw * .4; aR.sh.rotation.x = sw * .4;
    hips.position.y = .92 + Math.abs(Math.cos(ph)) * .025; hips.rotation.y = sw * .08; torso.rotation.y = -sw * .12;
    if (name === 'walkcarry') { torso.rotation.y = -hips.rotation.y; hips.position.y = .92 + Math.abs(Math.cos(ph)) * .012; }
  }
  if (name === 'carry' || name === 'walkcarry') {   // elbows bent ~90°, forearms forward, palms up under the tray; k>0 reaches out to hand it over
    const r = name === 'carry' ? k : 0;
    for (const [a, sz] of [[aL, -1], [aR, 1]]) { a.sh.rotation.x = -.3 - .55 * r; a.el.rotation.x = -1.4 + .75 * r; a.sh.rotation.z = sz * .1; a.el.rotation.y = -sz * .15; }
    head.rotation.x = .12 + .1 * r; torso.rotation.x = .03 + .06 * r;
  } else if (name === 'offer') {        // both arms forward (tray)
    aL.sh.rotation.x = -1.0 * k; aR.sh.rotation.x = -1.0 * k; aL.el.rotation.x = -.6 * k; aR.el.rotation.x = -.6 * k; aL.sh.rotation.z = -.2 * k; aR.sh.rotation.z = .2 * k;
    torso.rotation.x = .08 * k; head.rotation.x = .15 * k;
  } else if (name === 'scan') {          // right arm holding device forward, left hand at belly
    aR.sh.rotation.x = -1.15 * k; aR.el.rotation.x = -.5 * k; aR.sh.rotation.z = .1;
    aL.sh.rotation.x = -.5 * k; aL.el.rotation.x = -1.2 * k; head.rotation.x = .25 * k;
  } else if (name === 'wave') {
    aR.sh.rotation.z = 2.6 * k; aR.el.rotation.z = (.4 + Math.sin(t * 9) * .35) * k;
  } else if (name === 'hold') {          // right arm bent holding item
    aR.sh.rotation.x = -.45; aR.el.rotation.x = -1.3;
  } else if (name === 'sit' || name === 'sitread' || name === 'sitphone') {
    hips.position.y = .47; lL.hp.rotation.x = -1.5; lR.hp.rotation.x = -1.5; lL.kn.rotation.x = 1.45; lR.kn.rotation.x = 1.45; lL.ft.rotation.x = .05; lR.ft.rotation.x = .05;
    torso.rotation.x = -.08 + breathe;
    if (name === 'sitread') { aL.sh.rotation.x = -.7; aR.sh.rotation.x = -.7; aL.el.rotation.x = -1.2; aR.el.rotation.x = -1.2; aL.sh.rotation.z = -.25; aR.sh.rotation.z = .25; head.rotation.x = .45; }
    else if (name === 'sitphone') { aR.sh.rotation.x = -.6; aR.el.rotation.x = -1.5; aR.sh.rotation.z = .3; head.rotation.x = .5; aL.sh.rotation.x = -.3; aL.el.rotation.x = -.6; }
    else { aL.sh.rotation.x = -.35; aR.sh.rotation.x = -.35; aL.el.rotation.x = -.7; aR.el.rotation.x = -.7; }
  } else if (name === 'sleep') {
    hips.position.y = .47; lL.hp.rotation.x = -1.5; lR.hp.rotation.x = -1.5; lL.kn.rotation.x = 1.45; lR.kn.rotation.x = 1.45;
    torso.rotation.x = -.25; head.rotation.z = .35; head.rotation.x = .2;
  }
}

// --- props ---
export function teaGlass() {
  // Russian "podstakannik": metal holder + glass of tea + spoon
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: '#b9b2a0', metalness: 1, roughness: .28 });
  const holder = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [.034, 0], [.036, .004], [.031, .012], [.033, .07], [.036, .072], [0.0335, .074]].map(p => new THREE.Vector2(...p)), 24), metal);
  holder.castShadow = true; g.add(holder);
  // filigree band
  const band = new THREE.Mesh(new THREE.CylinderGeometry(.0335, .033, .045, 24, 1, true), new THREE.MeshStandardMaterial({ color: '#a89f88', metalness: 1, roughness: .35, side: THREE.DoubleSide, alphaTest: .5, alphaMap: filigree() }));
  band.position.y = .04; g.add(band);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(.022, .0045, 8, 16, Math.PI * 1.2), metal); handle.position.set(.045, .045, 0); handle.rotation.z = -Math.PI * .6; g.add(handle);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(.031, .028, .1, 24, 1, true), new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: .05, transmission: .0, transparent: true, opacity: .22, metalness: 0, side: THREE.DoubleSide }));
  glass.position.y = .06; g.add(glass);
  const tea = new THREE.Mesh(new THREE.CylinderGeometry(.029, .027, .075, 24), new THREE.MeshStandardMaterial({ color: '#7a2e0a', roughness: .1, transparent: true, opacity: .88, emissive: '#2a0a00', emissiveIntensity: .2 }));
  tea.position.y = .045; g.add(tea);
  const spoon = new THREE.Mesh(new THREE.CylinderGeometry(.002, .002, .14, 6), metal); spoon.position.set(.012, .09, .006); spoon.rotation.z = -.18; g.add(spoon);
  const lemon = new THREE.Mesh(new THREE.CylinderGeometry(.016, .016, .003, 16), new THREE.MeshStandardMaterial({ color: '#f2d43a', roughness: .5 })); lemon.position.set(-.008, .083, .005); lemon.rotation.x = .2; g.add(lemon);
  g.userData.tea = tea; g.userData.lemon = lemon; g.userData.level = 1;
  // tea level 0..1: liquid shrinks from the top, lemon floats on it
  g.userData.setLevel = L => { L = Math.max(0, Math.min(1, L)); g.userData.level = L; tea.visible = L > .02; tea.scale.y = Math.max(.01, L); tea.position.y = .0075 + .0375 * L; lemon.position.y = .0085 + .075 * L; lemon.visible = L > .05; }; return g;
}
let _fil = null;
function filigree() { if (_fil) return _fil; const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 256, 64); x.strokeStyle = '#fff'; x.lineWidth = 3; for (let i = 0; i < 256; i += 32) { x.beginPath(); x.ellipse(i + 16, 32, 12, 24, 0, 0, 7); x.stroke(); x.beginPath(); x.arc(i + 16, 32, 5, 0, 7); x.stroke(); } x.fillStyle = '#fff'; x.fillRect(0, 0, 256, 5); x.fillRect(0, 59, 256, 5); _fil = new THREE.CanvasTexture(c); _fil.wrapS = THREE.RepeatWrapping; _fil.repeat.set(2, 1); return _fil; }

export function scanner() { const g = new THREE.Group(); const b = new THREE.Mesh(new THREE.BoxGeometry(.07, .15, .025), new THREE.MeshStandardMaterial({ color: '#1c1f24', roughness: .4 })); g.add(b); const sc = new THREE.Mesh(new THREE.PlaneGeometry(.055, .07), new THREE.MeshStandardMaterial({ color: '#000', emissive: '#4fc3f7', emissiveIntensity: .9 })); sc.position.set(0, .02, .0131); g.add(sc); g.userData.screen = sc; g.rotation.x = -.6; g.position.set(0, -.03, .05); return g; }
export function tray(items = 'tea') {
  const g = new THREE.Group();
  const t = new THREE.Mesh(new THREE.BoxGeometry(.42, .015, .3), new THREE.MeshStandardMaterial({ color: '#c0c3c7', metalness: .9, roughness: .3 })); g.add(t);
  if (items === 'tea' || items === 'breakfast') for (let i = 0; i < 3; i++) { const tg = teaGlass(); tg.position.set(-.12 + i * .12, .008, -.05); g.add(tg); }
  if (items !== 'linen' && items !== 'tea') { const plate = new THREE.Mesh(new THREE.CylinderGeometry(.09, .07, .015, 24), new THREE.MeshStandardMaterial({ color: '#f4f4f4', roughness: .3 })); plate.userData.plate = true; plate.position.set(0, .015, .07); g.add(plate); }
  if (items === 'tea') for (let i = 0; i < 5; i++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(.022, .022, .006, 16), new THREE.MeshStandardMaterial({ color: '#c98a3a', roughness: .8 })); c.position.set(-.12 + i * .06, .012, .09); g.add(c); }
  if (items === 'linen') { g.clear(); const p = new THREE.Mesh(new THREE.BoxGeometry(.4, .12, .3), new THREE.MeshStandardMaterial({ color: '#f1f1ef', roughness: .9 })); g.add(p); const band = new THREE.Mesh(new THREE.BoxGeometry(.41, .03, .31), new THREE.MeshStandardMaterial({ color: '#c8102e' })); g.add(band); }
  g.position.set(0, -.02, .22); return g;
}
export function book() { const g = new THREE.Group(); const c = new THREE.Mesh(new THREE.BoxGeometry(.15, .21, .025), new THREE.MeshStandardMaterial({ color: ['#7a2e2e', '#2e4a7a', '#2e6a3e'][Math.random() * 3 | 0], roughness: .7 })); g.add(c); const p = new THREE.Mesh(new THREE.BoxGeometry(.14, .2, .022), new THREE.MeshStandardMaterial({ color: '#f1ead8' })); p.position.z = .003; g.add(p); g.rotation.x = -1.0; return g; }
export function phone() { const g = new THREE.Group(); const b = new THREE.Mesh(new THREE.BoxGeometry(.072, .15, .008), new THREE.MeshStandardMaterial({ color: '#111', roughness: .3 })); g.add(b); const s = new THREE.Mesh(new THREE.PlaneGeometry(.066, .14), new THREE.MeshStandardMaterial({ color: '#000', emissive: '#9fc8ff', emissiveIntensity: .7 })); s.position.z = .0045; g.add(s); g.rotation.x = -1.1; return g; }
