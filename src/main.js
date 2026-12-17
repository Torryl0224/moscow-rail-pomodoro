import * as THREE from 'three';
import { BEND, BEND_N, noBend } from './bend.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RUB_PER_STAR, fmtMoney, LINES, CARS, STAFF, MENU, CN_BORDER_KM, mkRoute, routeAt, geoAt, sunPos, seasonOf, REGIONS, clamp, lerp, curveAt, bendOffsets } from './data.js';
import * as T from './tex.js';
import { buildInterior, buildDiner, updateRain, HW, GW, suitcase } from './interior.js';
import { GOOD, INV_CAP, invLoad, shelfFor, hash01, isCnStation, SIM_OPS, REG_SIG } from './goods.js';
import { buildHall, buildWashroom, HALL } from './hall.js';
import { World } from './world.js';
import { buildTrain, makeFreight, setTrainLights } from './train.js';
import { makePerson, tray, scanner, teaGlass } from './people.js';
import { Sound, say, hasVoice } from './audio.js';
import { unwrapStep, makeDish, makeUtensil, makeMorsel, addLeftovers, SNACKS, makeSnack } from './food.js';
import { Planner, PT, fmtHM, blockAt, nextBlock, autoPlan } from './planner.js';

const $ = s => document.querySelector(s), QP = new URLSearchParams(location.search);
const XS = Math.max(1, +QP.get('x') || 1);              // debug time acceleration
let TS = 1;                                               // player fast-forward: 1× / 10× / 60× (back to 1× near every stop)
const xs = () => XS * TS;
const FLOOR = 1.33;                                       // car floor above rail top
const TRAIN_NAME = { okt: 'Красная стрела', trs: 'Россия', cn1: 'Россия — Китай', mur: 'Арктика', sev: 'Поморье', gor: 'Нижегородец', yug: 'Тихий Дон', bel: 'Смоленск' };

// ---------------- persistent state ----------------
const NEEDS_ON = true;                                    // default of the settings switch 旅途状态（清洁/饮食）
const PHONE_ON = true;                                    // default of the settings switch 手机与通信（电量/SIM）
const DEF = { phoneOn: PHONE_ON, phone: { bat: 100, sim: null, pb: null, cable: 0 }, needs: NEEDS_ON, pts: 0, owned: { seat: 1 }, car: 'seat', line: 'okt', from: 'okt0', to: 'okt4', hist: [], focus: 25, brk: 5, kit: 0, amen: {}, vol: .7, tts: true, light: 'train', wx: 'auto', sea: 'auto', q: 'high', spClient: '', spTok: null, inv: {}, souv: {}, books: 0, teaBags: 0, tasted: {}, cnSeat: 'yz', lugCol: -1 };
const S = Object.assign({}, DEF, JSON.parse((window.__LS || localStorage).getItem('rzd3d') || '{}'));
S.phone = Object.assign({ bat: 100, sim: null, pb: null, cable: 0 }, S.phone);
const save = () => { try { (window.__LS || localStorage).setItem('rzd3d', JSON.stringify(S)); } catch (e) {} };
const ST = {}; LINES.forEach(l => l.stations.forEach(s => ST[s.id] = s));
const CAR = id => CARS.find(c => c.id === id) || CARS[0];
const rangeOf = (car, r) => r && r.line && r.line.cn ? 99999 : car.range;      // the China line: a hard seat for the whole way is normal there, so the class range is lifted

// ---------------- renderer ----------------
const canvas = $('#gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', logarithmicDepthBuffer: true });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .8;
T.setAniso(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, .03, 16000); camera.rotation.order = 'YXZ';
// pr = the sharpest pixel ratio allowed; the game scales it down on its own when the frame rate drops (see adaptRes)
const Q = { high: { pr: Math.min(devicePixelRatio, 1.75), sh: 2048, samples: 4 }, mid: { pr: Math.min(devicePixelRatio, 1.25), sh: 2048, samples: 2 }, low: { pr: 1, sh: 1024, samples: 0 } };
let curPR = 1;
let composer, bloom, grade, needsVis = 0;
function setupComposer() {
  const q = Q[S.q] || Q.high; curPR = q.pr; renderer.setPixelRatio(curPR); renderer.setSize(innerWidth, innerHeight);
  const rt = new THREE.WebGLRenderTarget(innerWidth * curPR, innerHeight * curPR, { type: THREE.HalfFloatType, samples: q.samples });
  composer = new EffectComposer(renderer, rt); composer.setPixelRatio(curPR); composer.setSize(innerWidth, innerHeight);
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), .12, .35, 2.5); composer.addPass(bloom);
  composer.addPass(new OutputPass());
  grade = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVig: { value: .32 }, uGrain: { value: .012 }, uWarm: { value: 0 }, uSat: { value: 1 } },
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform sampler2D tDiffuse;uniform float uTime,uVig,uGrain,uWarm,uSat;varying vec2 vUv;
      float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
      void main(){vec2 d=vUv-.5;vec3 c=texture2D(tDiffuse,vUv).rgb;
      c*=1.-uVig*smoothstep(.25,.85,length(d*vec2(1.,.85)));c+= (h(vUv*1000.+uTime)-.5)*uGrain;c=mix(c,c*vec3(1.08,1.0,.84),uWarm);c=mix(vec3(dot(c,vec3(.299,.587,.114))),c,uSat);gl_FragColor=vec4(c,1.);}`
  });
  composer.addPass(grade);
  sun && (sun.shadow.mapSize.set(q.sh, q.sh), sun.shadow.map && (sun.shadow.map.dispose(), sun.shadow.map = null));
}

// Dynamic resolution: if frames take too long, render fewer pixels (and sharpen again when there is headroom).
let _fa = 1 / 60, _slow = 0, _fast = 0;
function adaptRes(dt) {
  if (document.hidden || dt > .25 || dt <= 0) return;
  _fa += (dt - _fa) * .05;
  const max = (Q[S.q] || Q.high).pr, min = Math.min(max, .85);
  if (_fa > 1 / 42) { _slow += dt; _fast = 0; } else if (_fa < 1 / 54) { _fast += dt; _slow = 0; } else { _slow = _fast = 0; }
  let n = curPR;
  if (_slow > 1.2) { n = Math.max(min, curPR * .86); _slow = 0; }
  else if (_fast > 5) { n = Math.min(max, curPR * 1.08); _fast = 0; }
  if (Math.abs(n - curPR) > .01) { curPR = n; renderer.setPixelRatio(n); composer.setPixelRatio(n); composer.setSize(innerWidth, innerHeight); }
}

// ---------------- sky & light ----------------
const sky = new Sky(); sky.scale.setScalar(13000); scene.add(sky);
const SU = sky.material.uniforms; SU.mieCoefficient.value = .005; SU.mieDirectionalG.value = .8;
const envScene = new THREE.Scene(); const sky2 = new Sky(); sky2.material = sky.material; sky2.scale.setScalar(80); envScene.add(sky2);
const pmrem = new THREE.PMREMGenerator(renderer); let envRT = null, envT = -99, lastSunY = 9;
const sun = new THREE.DirectionalLight('#fff6ea', 3); sun.castShadow = true;
sun.shadow.bias = -.0004; sun.shadow.normalBias = .025; scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight('#bcd4ff', '#5a6a45', .5); scene.add(hemi);
scene.fog = new THREE.FogExp2('#b9c8d6', .00018);
// stars + moon
const stars = (() => { const n = 2500, p = new Float32Array(n * 3), r = T.rng(5); for (let i = 0; i < n; i++) { const th = r() * Math.PI * 2, ph = Math.acos(r() * .95), R = 9000; p.set([R * Math.sin(ph) * Math.cos(th), R * Math.cos(ph), R * Math.sin(ph) * Math.sin(th)], i * 3); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); return new THREE.Points(g, new THREE.PointsMaterial({ color: '#ffffff', size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false })); })();
scene.add(stars);
const moon = new THREE.Mesh(new THREE.CircleGeometry(80, 32), new THREE.MeshBasicMaterial({ color: '#f4f1e2', fog: false, transparent: true, opacity: 0 })); scene.add(moon);

setupComposer();

// ---------------- world / train / interior ----------------
let world, interior = null, train = null;
const interiorRoot = new THREE.Group(); interiorRoot.position.y = FLOOR; scene.add(interiorRoot);
const sound = new Sound(); sound.vol = S.vol;

// weather particles (only outside the car)
const rainGeo = new THREE.BufferGeometry(), RN = 2400, rainPos = new Float32Array(RN * 6);
rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: '#c8d2dc', transparent: true, opacity: .45 })); rain.frustumCulled = false; scene.add(rain);
const snowGeo = new THREE.BufferGeometry(), SN = 3500, snowPos = new Float32Array(SN * 3);
snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: '#ffffff', size: .07, transparent: true, opacity: .9, depthWrite: false })); snow.frustumCulled = false; scene.add(snow);
const seedPart = () => { const r = Math.random; for (let i = 0; i < RN; i++) { const z = (r() < .5 ? -1 : 1) * (1.8 + r() * 40); rainPos.set([(r() - .3) * 90, r() * 22 - 2, z], i * 6); } for (let i = 0; i < SN; i++) snowPos.set([(r() - .3) * 90, r() * 22 - 2, (r() < .5 ? -1 : 1) * (1.8 + r() * 40)], i * 3); };
seedPart();

// ---------------- runtime state ----------------
let view = 'cabin', stage = 'idle', ride = null, scn = null, hall = null, washRoom = null;   // scn = scripted scene
let dist = 0, speed = 0, rideT = 0, last = performance.now(), NOW = 0;
let weather = 'clear', season = 'summer';
const look = { yaw: 0, pitch: -.08, fov: 62, drag: false, turn: 0, turnTarget: null, orbitAz: .75, orbitEl: .16, orbitR: 34, autoOrbit: true };
let conductor = null;

// ---------------- helpers: subtitle / announce / bubble ----------------
let subT = 0;
function sub(ru, zh = '', dur = 7) { $('#subRu').textContent = ru; $('#subZh').textContent = zh; $('#sub').classList.add('on'); subT = dur; }
function announce(ru, zh = '', chime = true, lang = '') {
  if (lang === 'zh') {                      // Chinese-side announcement: Chinese first (spoken only if the system has a Chinese voice), the Russian text under it
    if (ride && ride.sleep) { sub(zh, ru, 5); return; } if (chime) sound.chime();
    if (S.tts && hasVoice('zh')) setTimeout(() => say(zh, 'zh-CN'), chime ? 1300 : 0); sub(zh, ru, Math.max(7, zh.length / 5)); return;
  }
  if (ride && ride.sleep) { sub(ru, zh, 5); return; } if (chime) sound.chime(); if (S.tts) setTimeout(() => say(ru), chime ? 1300 : 0); sub(ru, zh, Math.max(7, ru.length / 12));
}
const annSt = (st, ru, zh, chime = true) => announce(ru, zh, chime, st && st.cn ? 'zh' : '');      // a station on the Chinese side announces in Chinese
const CN_ANN = { arr: (z, fin, min) => fin ? `旅客朋友们，前方到站终点站${z}站，请您整理好随身物品，准备下车。` : `旅客朋友们，前方到站${z}站，到${z}站下车的旅客请提前做好准备。${min ? `本站停车${min}分钟。` : ''}`,
  dep: z => `列车开车了，下一站${z}站。`, end: z => `旅客朋友们，列车已经到达终点站${z}站，请您带好随身物品下车，欢迎再次乘坐。` };
let bubbleObj = null, bubbleT = 0;
function bubble(obj, text, dur = 3) { bubbleObj = obj; bubbleT = dur; $('#bubble').textContent = text; $('#bubble').classList.add('on'); }
const fade = on => $('#fade').classList.toggle('on', on);

// ---------------- route / world setup ----------------
function currentRoute() { const a = ST[S.from], b = ST[S.to]; return mkRoute(a, b, S.car); }
function setupInterior(cls) {
  resetCars();
  if (interior) { interiorRoot.remove(interior.group); interior.group.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
  walkers.forEach(w => interiorRoot.remove(w.p.root)); walkers = [];
  foods.length = 0; moves.length = 0; eating = null; lapOut = false; drink = null;
  interior = buildInterior(cls); noBend(interior.group); interiorRoot.add(interior.group); placeLuggage();
  interior.group.traverse(o => { if (o.isMesh && o.material && 'envMapIntensity' in o.material) o.material.envMapIntensity = o.material.metalness > .5 ? .6 : .32; });
  conductor = makePerson({ kind: 'conductor' }); conductor.root.visible = false; interiorRoot.add(conductor.root);
  sound.setNoise(CAR(cls).noise);
  setTape(lastTape);
}
const pastGauge = () => false;      // China line (on hold): becomes true on the Chinese side of the border once gaugeScene() is implemented
function setupTrain(route, cls) {
  if (train) scene.remove(train);
  // HOOK (China line, trains step): the 3rd argument says which loco / consist to build. pastGauge() is true on the Chinese side of the border (HXD loco, Chinese cars),
  // false on the Russian side (EP20); it flips after the bogie exchange in gaugeScene(). buildTrain ignores the argument for now.
  train = buildTrain(route && !route.err ? (cls === 'seat' ? route.line.trainDay : 'night') : 'Ласточка', cls, { cn: !!(route && route.line && route.line.cn), loco: pastGauge() ? 'hxd' : 'ep20' }); scene.add(train);
}
function prepareWorld(route) {
  if (!route || route.err) return;
  const g = geoAt(route, 0);
  season = S.sea === 'auto' ? seasonOf(new Date(), g.lat) : S.sea;
  const reg = REGIONS[route.a.region] || REGIONS.central;
  world.setSeason(season, reg.soil);
  world.setRoute(route, (hashStr(route.a.id + route.b.id) ^ (S.car.length * 977)) >>> 0);
  dist = 0; world.update(0, 0, 0);
}
const hashStr = s => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
function pickWeather() {
  if (S.wx !== 'auto') return S.wx;
  const r = Math.random();
  if (season === 'winter') return r < .4 ? 'snow' : r < .7 ? 'cloudy' : r < .78 ? 'fog' : 'clear';
  if (season === 'autumn') return r < .3 ? 'rain' : r < .6 ? 'cloudy' : r < .7 ? 'fog' : 'clear';
  if (season === 'spring') return r < .2 ? 'rain' : r < .45 ? 'cloudy' : 'clear';
  return r < .15 ? 'rain' : r < .35 ? 'cloudy' : 'clear';
}

// ---------------- sun / sky update ----------------
function bearing(a, b) { const r = Math.PI / 180, y = Math.sin((b.lon - a.lon) * r) * Math.cos(b.lat * r), x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lon - a.lon) * r); return Math.atan2(y, x); }
const sunDir = new THREE.Vector3(); let sunAlt = .6, nightK = 0, tunnelK = 0;
function updateSky(dt) {
  const r = ride ? ride.route : previewRoute; if (!r || r.err) return;
  const km = dist / 1000, g = geoAt(r, km), p = r.pts; let i = 0; while (i < p.length - 2 && p[i + 1].km < km) i++;
  const head = bearing(p[i].st, p[Math.min(i + 1, p.length - 1)].st);
  let alt, d;
  if (S.light === 'day') { alt = .7; d = -1.0; } else if (S.light === 'dusk') { alt = .07; d = -1.3; } else if (S.light === 'night') { alt = -.35; d = 0; }
  else {
    let date = ride && ride.clock0 != null ? gameDate() : new Date();
    if (!ride && QP.get('clock')) { const [h, m] = QP.get('clock').split(':').map(Number); date = new Date(); date.setHours(h, m + (performance.now() / 60000) * XS, 0); }
    const wall = date.getHours() + date.getMinutes() / 60;
    if (S.light === 'local') date = new Date(date.getTime() - date.getTimezoneOffset() * 60000 - g.lon / 15 * 3600000);
    const sp = sunPos(date, g.lat, g.lon); alt = sp.alt; d = (sp.az + Math.PI) - head - curveAt(r, dist).th;
    if (S.light === 'local') { const x = (wall - 12.25) / 6.25; alt = Math.abs(x) < 1 ? .92 * Math.cos(x * Math.PI / 2) - .08 : -.08 - .3 * Math.min(1, Math.abs(x) - 1); }
  }
  sunAlt = alt;
  sunDir.set(Math.cos(d) * Math.cos(alt), Math.sin(alt), Math.sin(d) * Math.cos(alt));
  SU.sunPosition.value.copy(sunDir);
  const wxCov = { clear: .12, cloudy: .62, rain: .93, snow: .9, fog: .5 }[weather], wxDim = { clear: 1, cloudy: .55, rain: .22, snow: .3, fog: .35 }[weather];
  SU.cloudCoverage.value = wxCov; SU.cloudDensity.value = weather === 'clear' ? .35 : .75; SU.turbidity.value = weather === 'clear' ? 2.6 : 8; SU.rayleigh.value = weather === 'clear' ? 1.4 : 2.4; SU.time.value += dt * 40;
  const sa = Math.sin(alt), dayK = THREE.MathUtils.smoothstep(sa, -.12, .15);
  nightK = 1 - dayK;
  // sun light (or moonlight)
  const low = THREE.MathUtils.smoothstep(sa, 0, .35);
  sun.color.set('#ffb070').lerp(new THREE.Color('#fff4e6'), low);
  sun.intensity = Math.max(0, THREE.MathUtils.smoothstep(sa, -.02, .2)) * 2.2 * wxDim * (1 - tunnelK);
  if (sa < -.02) { sun.color.set('#9fb4ff'); sun.intensity = .18 * nightK * (1 - tunnelK) * wxDim; }
  hemi.intensity = (.06 + .22 * dayK * (.5 + wxDim * .5)) * (1 - tunnelK * .9) * (inCabin() ? .3 : 1);
  hemi.color.set(inCabin() ? '#ffe2b8' : weather === 'clear' ? '#bcd4ff' : '#c7ccd2'); hemi.groundColor.set(season === 'winter' ? '#c8d0dc' : '#5a6a45');
  // fog colour/density
  const fc = new THREE.Color(weather === 'clear' ? '#a9bccf' : '#8f979f').lerp(new THREE.Color('#e7b48a'), (1 - low) * dayK * (weather === 'clear' ? .8 : .3)).lerp(new THREE.Color('#0a0e16'), nightK);
  if (tunnelK > 0) fc.lerp(new THREE.Color('#050505'), tunnelK);
  scene.fog.color.copy(fc); scene.fog.density = { clear: .00012, cloudy: .0002, rain: .00045, snow: .0006, fog: .0018 }[weather];
  stars.material.opacity = Math.max(0, nightK - .3) * (weather === 'clear' ? 1 : .15);
  moon.material.opacity = stars.material.opacity; moon.position.set(-sunDir.x * 8000, Math.abs(sunDir.y) * 8000 + 1500, -sunDir.z * 8000 - 3000); moon.lookAt(camera.position);
  // environment map refresh
  if (NOW - envT > 25 || Math.abs(sunDir.y - lastSunY) > .03) {
    envT = NOW; lastSunY = sunDir.y; SU.showSunDisc.value = 0; const old = envRT; envRT = pmrem.fromScene(envScene, 0, .1, 200); scene.environment = envRT.texture; SU.showSunDisc.value = 1; if (old) old.dispose();
  }
  scene.environmentIntensity = (.05 + .22 * dayK) * (1 - tunnelK * .85) * (inCabin() ? .3 : 1);
  world.setNight(nightK);
  setTrainLights(Math.min(1, Math.max(THREE.MathUtils.smoothstep(nightK, .2, .8) * (ride || stage === 'boarding' ? 1 : .8), tunnelK) * 1.0 + .06));
}

// ---------------- camera ----------------
const camTarget = new THREE.Vector3(), tmpV = new THREE.Vector3();
function updateCamera(dt) {
  const moving = speed > .5;
  if (scn && scn.cam) { scn.cam(dt); return; }
  if (plat) { platCamera(dt); return; }
  if (hall) { hallCamera(dt); return; }
  if (washRoom) { washRoom.api.unwrap && washRoom.api.unwrap.update(performance.now()); camera.position.set(HALL_AT.x, 1.55 + Math.sin(NOW * 1.7) * .004, HALL_AT.z + .72); camera.lookAt(HALL_AT.x, 1.3, HALL_AT.z - .95); camera.fov += (64 - camera.fov) * Math.min(1, dt * 6); camera.updateProjectionMatrix(); return; }
  if (view === 'cabin' && interior) {
    const e = interior.eye, vib = moving ? Math.min(1, speed / 40) : 0;
    const bobY = Math.sin(NOW * 7.3) * .0025 * vib + Math.sin(NOW * 1.3) * .004 * vib, bobX = Math.sin(NOW * 2.1) * .004 * vib;
    camera.position.set(e.x + bobX, FLOOR + e.y + bobY, e.z + Math.sin(NOW * 1.7) * .006 * vib);
    let h = -Math.PI / 2 + interior.baseYaw + look.yaw;
    if (walk) walkCamera(dt, vib);
    else if (look.turnTarget) {             // turn head toward a person
      tmpV.copy(look.turnTarget).sub(camera.position); const ht = Math.atan2(-tmpV.x, -tmpV.z);
      let dh = ht - h; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      look.turn = Math.min(1, look.turn + dt * 1.3); h += dh * easeIO(look.turn);
      camera.rotation.set(look.pitch * (1 - easeIO(look.turn)) + .02 * easeIO(look.turn), h, Math.sin(NOW * 1.1) * .002 * vib);
    } else {
      if (look.turn > 0) { look.turn = Math.max(0, look.turn - dt * 1.1); }
      let pit = look.pitch;
      const ef = eatFocus();
      if (eatLook > .01 && ef) {
        ef.getWorldPosition(tmpV).sub(camera.position); const yT = Math.atan2(-tmpV.x, -tmpV.z), pT = Math.atan2(tmpV.y, Math.hypot(tmpV.x, tmpV.z)) + .14;
        let dh = yT - h; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); h += dh * eatLook * .65; pit += (pT - pit) * eatLook * .85;
      }
      camera.rotation.set(pit + drinkHead, h, Math.sin(NOW * 1.1) * .002 * vib);
      if (chewK > 0) camera.position.y += Math.abs(Math.sin(NOW * 8.5)) * .0022 * Math.min(1, chewK);
    }
    camera.fov += (look.fov - camera.fov) * Math.min(1, dt * 6); camera.updateProjectionMatrix();
    sun.target.position.set(e.x + 1, FLOOR, 0); sun.position.copy(sun.target.position).addScaledVector(sunDir, 40);
    const sc = sun.shadow.camera; if (sc.right !== 8) { sc.left = -8; sc.right = 8; sc.top = 8; sc.bottom = -8; sc.near = 1; sc.far = 90; sc.updateProjectionMatrix(); }
    // asleep: head down on the pillow, lying on the side facing the window
    const sk = ride && !walk ? easeIO(ride.sleepK) : 0;
    if (sk > 0) {
      const berth = interior.cls !== 'seat';
      camera.position.y -= (berth ? .5 : .16) * sk; camera.position.z += (berth ? .1 : 0) * sk; camera.position.x += (berth ? -.05 : 0) * sk;
      camera.rotateZ((berth ? .55 : .14) * sk); camera.rotateX(-.05 * sk);
    }
    // the whole car (and our head in it) rolls with the body; the world outside appears to tilt
    camera.position.y -= FLOOR; camera.position.applyAxisAngle(XAX, body.roll); camera.position.y += FLOOR;
    camera.quaternion.premultiply(qRoll.setFromAxisAngle(XAX, body.roll));
  } else if (view === 'outside') {
    if (fly && fly.phase !== 'out') {   // a spot beside the line: look at the train's head as it comes, then along its side as it passes
      const d = (train ? train.userData.frontX : 0) - fly.x;
      fly.tx += (fly.x + clamp(d, -40, 80) - fly.tx) * Math.min(1, dt * 3);
      camera.position.set(fly.x, 1.2, 8);
      camera.lookAt(fly.tx, 1.7, 0); camera.fov += (50 - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix();
    } else {
    if (look.autoOrbit) look.orbitAz += dt * .02;
    const cx = train ? train.userData.frontX - 16 : 4, cy = 2.4;
    camera.position.set(cx + Math.cos(look.orbitAz) * look.orbitR * Math.cos(look.orbitEl), cy + Math.sin(look.orbitEl) * look.orbitR, Math.sin(look.orbitAz) * look.orbitR * Math.cos(look.orbitEl));
    camera.position.y = Math.max(camera.position.y, -.2 + 1.2);
    camera.lookAt(cx, cy, 0); camera.fov += (55 - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix();
    }
    sun.target.position.set(0, 0, 0); sun.position.copy(sunDir).multiplyScalar(120);
    const sc = sun.shadow.camera; if (sc.right !== 70) { sc.left = -70; sc.right = 70; sc.top = 40; sc.bottom = -40; sc.near = 1; sc.far = 300; sc.updateProjectionMatrix(); }
  }
}
const eatFocus = () => eating ? (eating.bite && eating.bite.obj && false ? eating.bite.obj : eating.f.obj) : null;
const inCabin = () => (scn ? scn.inside : view === 'cabin');
// ---- curves: track bending, superelevation (cant) and body sway ----
const body = { roll: 0, vel: 0, k: 0 }, XAX = new THREE.Vector3(1, 0, 0), qRoll = new THREE.Quaternion();
function curveTick(dt) {
  const r = ride ? ride.route : previewRoute;
  bendOffsets(r && !r.err ? r : null, dist, BEND.uBend.value, BEND.uBJ0.value, BEND.uBCF.value, BEND.uBCB.value);
  const c = r && !r.err ? curveAt(r, dist) : { k: 0 };
  body.k = c.k;
  const vd = r && r.vmax ? r.vmax / 3.6 * .75 : 30;
  const cant = Math.sign(c.k) * Math.min(.035, Math.abs(c.k) * vd * vd / 9.81);      // superelevation leans the car into the curve
  const aU = c.k * speed * speed - 9.81 * cant;                                         // unbalanced lateral acceleration
  const target = cant - aU * .006;                                                       // suspension lets the body lean outward a little
  body.vel += ((target - body.roll) * 7 - body.vel * 2.0) * dt;                          // under-damped: sways when entering a curve
  if (speed > 3 && Math.random() < dt * 2.5) body.vel += (Math.random() - .5) * .006 * Math.min(1, speed / 40) * (interior ? (CAR(interior.cls).noise + .4) : 1);
  body.roll += body.vel * dt;
}
const easeIO = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

// ---------------- mouse lock: while riding, the cursor is hidden and the mouse turns the head; Esc frees it ----------------
// In the Mac app the shell does it natively (hides the cursor, detaches it, sends raw deltas back); in a browser it is the Pointer Lock API.
const NATIVE_MOUSE = !!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mouse);
const ml = { on: false, want: true, gesture: false, failed: false, told: false };
let lastPT = 'mouse';                                   // what the last touch on the scene was made with: mouse / touch / pen
function mlAllowed() { return !!ride && (stage === 'riding' || stage === 'arrived' || (stage === 'boarding' && !!hall)) && view === 'cabin' && !scn && !document.querySelector('dialog[open]') && !$('#map').classList.contains('on'); }
function lookDelta(dx, dy) {
  if (hall) { hall.yaw -= dx * .0032; hall.pitch = clamp(hall.pitch - dy * .0028, -1.1, .9); return; }
  if (plat) { plat.yaw -= dx * .0032; plat.pitch = clamp(plat.pitch - dy * .0028, -1.1, .9); return; }
  if (view === 'cabin' && walk) { walk.yaw -= dx * .0032; walk.pitch = clamp(walk.pitch - dy * .0028, -1.1, .9); walk.turnTo = undefined; }
  else if (view === 'cabin') { look.yaw = clamp(look.yaw - dx * .0028, -2.4, 2.0); look.pitch = clamp(look.pitch - dy * .0024, -.9, .7); }
}
function lockMouse() {
  if (ml.on || !mlAllowed()) return;
  ml.want = true;
  if (NATIVE_MOUSE) { window.webkit.messageHandlers.mouse.postMessage({ lock: true }); setLocked(true); }
  else if (canvas.requestPointerLock) {
    // a browser only grants this inside a click; a refusal (iPad Safari in a split-screen window, a sandboxed frame…) falls back to drag-to-look
    try { const r = canvas.requestPointerLock(); r && r.catch && r.catch(() => lockRefused()); } catch (e) { lockRefused(); }
  } else lockRefused();
}
function lockRefused() {
  if (!ml.gesture) return; ml.gesture = false; ml.failed = true; lockHint();
  if (!ml.told) { ml.told = true; sub('', navigator.maxTouchPoints > 0 ? '这个窗口不能隐藏鼠标（iPad 上要让 Safari 占满全屏，或从主屏幕图标打开）——按住画面拖动也能转头' : '浏览器没有让隐藏鼠标——按住画面拖动也能转头', 6); }
}
document.addEventListener('pointerlockerror', lockRefused);
function unlockMouse(keepWant) {
  if (!keepWant) ml.want = false;
  if (!ml.on) return;
  if (NATIVE_MOUSE) { window.webkit.messageHandlers.mouse.postMessage({ lock: false }); setLocked(false); }
  else if (document.pointerLockElement) document.exitPointerLock();
}
function setLocked(on) { ml.on = on; document.body.classList.toggle('mlock', on); lockHint(); }
function lockHint() {
  const h = $('#lockHint'); if (!h) return;
  const t = lastPT !== 'mouse' ? '' : ml.failed ? '按住画面拖动转头 · 滚轮缩放' : NATIVE_MOUSE || canvas.requestPointerLock ? '点击画面锁定视角 · 鼠标直接转头 · Esc 或 ` 键释放鼠标' : '';
  if (h.dataset.t !== t) { h.dataset.t = t; h.textContent = t; }
  h.classList.toggle('on', !!t && !ml.on && mlAllowed());
}
document.addEventListener('pointerlockchange', () => { const on = document.pointerLockElement === canvas; if (on) { ml.gesture = false; ml.failed = false; } if (!on && ml.on && !ml.keep) ml.want = false; ml.keep = false; setLocked(on); });
window.__mouseDelta = (dx, dy) => { if (ml.on) lookDelta(dx, dy); };
window.__mouseUnlocked = () => { if (ml.on) { ml.want = false; setLocked(false); } };   // Esc / window lost focus, from the Mac shell
// Esc frees the mouse; ` (top-left, where iPad keyboards without Esc have it) does too
addEventListener('keydown', e => { if ((e.key === 'Escape' || e.code === 'Backquote' || e.key === '`' || e.key === '~') && ml.on) { unlockMouse(); e.preventDefault(); } });
function mlTick() {
  if (ml.on && !mlAllowed()) { ml.keep = true; unlockMouse(true); }          // a dialog / map / cutscene: free the cursor, come back afterwards
  else if (!ml.on && ml.want && NATIVE_MOUSE && mlAllowed() && document.hasFocus()) lockMouse();
  lockHint();
}

// input
const fingers = new Map();                               // touches on the scene: id → last position
let pinch = null;
function dragLook(dx, dy, k = 1) {
  if (hall) { hall.yaw -= dx * .0045 * k; hall.pitch = clamp(hall.pitch - dy * .0035 * k, -1.1, .9); }
  else if (plat) { plat.yaw -= dx * .0045 * k; plat.pitch = clamp(plat.pitch - dy * .0035 * k, -1.1, .9); }
  else if (view === 'cabin' && walk) { walk.yaw -= dx * .0045 * k; walk.pitch = clamp(walk.pitch - dy * .0035 * k, -1.1, .9); walk.turnTo = undefined; }
  else if (view === 'cabin') { look.yaw = clamp(look.yaw - dx * .004 * k, -2.4, 2.0); look.pitch = clamp(look.pitch - dy * .003 * k, -.9, .7); }
  else { look.orbitAz -= dx * .005 * k; look.orbitEl = clamp(look.orbitEl + dy * .004 * k, .02, 1.3); }
}
function zoomBy(f) { if (view === 'cabin') look.fov = clamp(look.fov * f, 30, 80); else look.orbitR = clamp(look.orbitR * f, 8, 140); }
canvas.addEventListener('pointerdown', e => {
  sound.init(); lastPT = e.pointerType || 'mouse'; lockHint();
  if (ml.on) return;
  look.autoOrbit = false;
  try { canvas.setPointerCapture(e.pointerId); } catch (er) {}
  if (lastPT === 'mouse') {
    if (mlAllowed()) { ml.gesture = true; lockMouse(); }                 // if the lock is refused, this same press still drags the view
    look.drag = { x: e.clientX, y: e.clientY };
    return;
  }
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (fingers.size === 2) { const [a, b] = [...fingers.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1 }; }
});
canvas.addEventListener('pointermove', e => {
  if (ml.on && !NATIVE_MOUSE) { lookDelta(e.movementX || 0, e.movementY || 0); return; }
  if (fingers.has(e.pointerId)) {
    const f = fingers.get(e.pointerId), dx = e.clientX - f.x, dy = e.clientY - f.y; f.x = e.clientX; f.y = e.clientY;
    if (fingers.size >= 2) { const [a, b] = [...fingers.values()], d = Math.hypot(a.x - b.x, a.y - b.y) || 1; if (pinch) zoomBy(pinch.d / d); pinch = { d }; }
    else if (!pinch) dragLook(dx, dy, 1.15);
    return;
  }
  if (!look.drag) return; const dx = e.clientX - look.drag.x, dy = e.clientY - look.drag.y; look.drag = { x: e.clientX, y: e.clientY };
  dragLook(dx, dy);
});
const fingerUp = e => { fingers.delete(e.pointerId); if (!fingers.size) pinch = null; };   // after a pinch, the last finger doesn't turn the view until lifted
addEventListener('pointerup', e => { look.drag = false; fingerUp(e); });
addEventListener('pointercancel', e => { look.drag = false; fingerUp(e); });
// click / tap on my suitcase (not a drag) opens it; with the mouse locked the cursor is the screen centre
const _rc = new THREE.Raycaster(), _pd = { x: 0, y: 0, t: 0 };
canvas.addEventListener('pointerdown', e => { _pd.x = e.clientX; _pd.y = e.clientY; _pd.t = performance.now(); });
canvas.addEventListener('pointerup', e => {
  if (!lugObj || !ride || stage !== 'riding' || view !== 'cabin' || plat || hall || performance.now() - _pd.t > 450 || Math.hypot(e.clientX - _pd.x, e.clientY - _pd.y) > 6) return;
  _rc.setFromCamera(ml.on ? { x: 0, y: 0 } : { x: e.clientX / innerWidth * 2 - 1, y: -(e.clientY / innerHeight) * 2 + 1 }, camera);
  const h = _rc.intersectObject(lugObj, true)[0]; if (h && h.distance < 6) openSuitcase();
});
canvas.addEventListener('wheel', e => { if (view === 'cabin') look.fov = clamp(look.fov + e.deltaY * .03, 30, 80); else look.orbitR = clamp(look.orbitR + e.deltaY * .03, 8, 140); }, { passive: true });
for (const ev of ['keydown', 'pointerdown', 'touchstart']) addEventListener(ev, () => { sound.ac ? sound.ensure() : sound.init(); }, { passive: true });
addEventListener('focus', () => sound.ensure && sound.ensure()); addEventListener('pageshow', () => sound.ensure && sound.ensure());
document.addEventListener('visibilitychange', () => { if (!document.hidden && sound.ensure) sound.ensure(); });
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); composer.setPixelRatio(curPR); composer.setSize(innerWidth, innerHeight); });
let blindT = 0;
function act(k) {
  sound.init();
  if (k === 'k') { blindT = blindT > .5 ? 0 : 1; sound.blind && sound.blind(); }
  else if (k === 't') { if (!walk) drinkTea(); }
  else if (k === 'e') { if (hall) hallUse(); else if (plat) { if (plat.near) boardAgain(); else if (plat.nearV) openStall(); else if (plat.nearT) openTransfer(); else if (plat.nearU) openUnderpass(); else sub('', '走到车门口再按 E 上车', 2.5); } else if (walk) walkUse(); else if (!eatToggle()) { if (lugObj && ride && stage === 'riding') openSuitcase(); else sub('', '桌上没有吃的。按 M 点餐，或者 Shift 起身去售货机', 3); } }
  else if (k === 'shift') { if (plat) sub('', plat.near ? '按 E 回到车上' : '你在站台上——走回车门口按 E 上车', 2.5); else toggleWalk(); }
  else if (k === 'p') openPlanner();
  else if (k === 'f') cycleTS();
  else if (k === 'c') collectMeal();
  else if (k === 'm') orderMeal();
  else if (k === 'g') washUp();
  else if (k === 'b' || k === 'tab') openBag();
  else if (k === 'l') stowLuggage();
  else if (k === 'h') phoneInfo();
  else if (k === 'z') { if (dine || visit) sub('', '回到自己的座位再睡', 2.5); else toggleSleep(); }
  else if (k === 'x') { if (plat) cigStart(); else if (ride && stage === 'riding' && view === 'cabin') sub('Курение в поезде запрещено.', '车厢和连接处都禁止吸烟。停站时起身（Shift）走到车门口，下到站台上才能抽', 4); }
}
addEventListener('keydown', e => {
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || document.querySelector('dialog[open]')) return;
  const k = e.key === 'Shift' ? (e.repeat ? '' : 'shift') : (e.key || '').toLowerCase();
  if (k === 'tab') { e.preventDefault(); if (!e.repeat) act('tab'); }
  if (k === 'shift' || (k.length === 1 && 'ktepcmzxfgblh'.includes(k))) act(k);
  if (e.key === '1') setView('cabin'); if (e.key === '2') setView('outside'); if (e.key === '3') setView('map');
});

// Watch my own train pass: cut to a spot beside the line (outside the railway), let the train go by, then cut back to the cabin.
// The world scrolls past a fixed train, so the lineside camera moves backwards along the train at the train's speed.
let fly = null;   // { phase: 'out' (fading out) | 'shot' | 'back' (fading out again), t, x (camera, along the train), tx (look point) }
const watchBtn = $('#watchBtn');
const flyOk = () => !!ride && stage === 'riding' && !scn && !walk && !plat && !fly && !ride.sleep && !!train && speed > 8 &&
  !world.eventsIn(dist - 500, dist + 900).some(e => e.type === 'tunnel' || e.type === 'bridge');
function flyClick() {
  if (fly) { if (fly.phase === 'shot') { fly.phase = 'back'; fly.t = 0; fade(true); } return; }
  if (!flyOk()) return;
  sound.init(); fly = { phase: 'out', t: 0, x: 0, tx: 0 }; fade(true);
}
if (watchBtn) watchBtn.onclick = flyClick;
function flyTick(dt) {
  if (watchBtn) {
    const shot = !!fly && fly.phase === 'shot';
    watchBtn.style.display = (shot || flyOk()) && view !== 'map' ? '' : 'none';
    watchBtn.textContent = shot ? '回到车厢' : '看列车经过';
  }
  if (!fly) return;
  fly.t += dt;
  if (fly.phase === 'out') {
    if (fly.t > .8) { fly.phase = 'shot'; fly.t = 0; fly.x = train.userData.frontX + 130; fly.tx = fly.x + 80; setView('outside'); fade(false); }
  } else if (fly.phase === 'shot') {
    fly.x -= speed * dt;
    if (view !== 'outside') { fly = null; fade(false); return; }          // the player switched view: stop
    if (fly.x < train.userData.rearX - 45 || fly.t > 50 || speed < 2) { fly.phase = 'back'; fly.t = 0; fade(true); }
  } else if (fly.t > .8) { setView('cabin'); fade(false); fly = null; }
}
function setView(v) {
  if (v === 'map') { $('#map').classList.add('on'); drawMap(); } else $('#map').classList.remove('on');
  if (v !== 'map') view = v;
  document.querySelectorAll('#views button[data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  applyVisibility();
}
function applyVisibility() {
  const inside = (scn ? scn.inside : view === 'cabin' && !plat && !hall && !washRoom);
  interiorRoot.visible = inside; if (train) train.visible = !inside && !hall && !washRoom;
  rain.visible = weather === 'rain' && !hall && !washRoom; snow.visible = weather === 'snow' && !hall && !washRoom;
}
document.querySelectorAll('#views button[data-v]').forEach(b => b.onclick = () => { sound.init(); setView(b.dataset.v); });
$('#fs').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); };

// ---------------- points & time ----------------
const fmt = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(ss).padStart(2, '0'); };
const PTS_X = 5;                                          // earning multiplier (all sources)
const KM_PTS = PTS_X / 5;                                 // stars (= RUB_PER_STAR ₽ each, see data.js) per km ridden (× the car class multiplier)
function payKm(km) { if (!ride) return 0; const due = Math.floor(km / 5) * 5, paid = ride.kmPaid || 0; if (due <= paid) return 0; const n = Math.round((due - paid) * KM_PTS * CAR(ride.car).mult * needsMult() * 10) / 10; ride.kmPaid = due; ride.pts = Math.round((ride.pts + n) * 10) / 10; award(n, '', true); return n; }
function setTS(v, why) {
  v = [1, 10, 60].includes(v) ? v : 1; if (TS === v) return; TS = v;
  const b = $('#tsBtn'); if (b) { b.textContent = `⏩ ${v}×`; b.classList.toggle('on', v > 1); }
  if (why === 'stop') sub('', '快到站了，时间恢复正常速度', 3); else if (why !== 'quiet') sub('', v === 1 ? '时间恢复正常速度' : `时间快进 ${v}×（快到站会自动恢复 1×）`, 3);
}
function cycleTS() {
  if (!ride || stage !== 'riding') { sub('', '上车开起来以后才能快进', 2.5); return; }
  if (plat) { sub('', '在站台上不能快进——先回到车上', 2.5); return; }
  setTS(TS === 1 ? 10 : TS === 10 ? 60 : 1);
}
function award(n, why, raw) {
  const m = raw || n <= 0 ? 1 : needsMult(); if (m < 1) { const n0 = n; n = Math.round(n * m * 10) / 10; if (why) why = why.split(fmtMoney(n0, true)).join(fmtMoney(n, true)) + ` · 状态不佳 ×${m}（${needsBadWhy()}）`; }
  S.pts = Math.round((S.pts + n) * 10) / 10; save(); updateUI(); if (why) sub(fmtMoney(n, true), why, 3);
}
// ---------------- 旅途状态: two meters 0-100 (ride.needs = { clean, food, gift }), they sink with game time and the shops / washbasin / table fix them ----------------
// ok >= 50, low 25-50 (hint chip, one-time subtitle, the conductor mentions it), bad < 25 (points x0.85 / both x0.75, hungry naps are short, mild grey vignette)
const NEED = { cleanPerH: 5, foodPerH: 9, sleepK: .6,          // loss per game hour (neglected 15 h: clean 100 -> 25; a meal every ~5.5 h); food sinks x sleepK while asleep
  low: 50, bad: 25, multOne: .85, multBoth: .75,
  meal: 55, snack: 20, spoonSnack: 28, drink: 8, sip: 3,       // food gained: dining-car / tray meal, snack, spoon snack (noodles, porridge), bottle / can, a sip of tea
  rinse: 25, rinseMax: 45, awayK: .4, awayFloor: 30,           // washing with no kit: +rinse but never above rinseMax; time away from the app counts x awayK and never drops below awayFloor
  acheP: .5, acheMult: .95,                                      // food turning bad: 50% a headache (x0.95 points) until pain-killer / cold medicine, or a proper meal
  giftP: .2, giftSure: 10, giftGapMin: 180, giftFood: 22, napBadMin: 30 };   // staff visit with bad food: 20% (always below giftSure) a free hot water + bread, at most once per giftGapMin; hungry nap lasts napBadMin at most
const needsOn = () => S.needs !== false;
const needsNew = () => ({ clean: 100, food: 100, gift: -9999 });
const needsLv = v => v >= NEED.low ? 0 : v >= NEED.bad ? 1 : 2;
const needsBadN = () => !ride || !ride.needs || !needsOn() ? 0 : (needsLv(ride.needs.clean) === 2) + (needsLv(ride.needs.food) === 2);
const needsMult = () => [1, NEED.multOne, NEED.multBoth][needsBadN()] * (needsOn() && ride && ride.needs && ride.needs.ache ? NEED.acheMult : 1);
const needsBadWhy = () => [...[ride.needs.clean, ride.needs.food].map((v, i) => needsLv(v) === 2 ? ['没洗漱', '饿着肚子'][i] : ''), ride.needs.ache ? '头疼' : ''].filter(Boolean).join('、');
const needsBar = v => '●'.repeat(Math.round(v / 20)) + '○'.repeat(5 - Math.round(v / 20));
function needsCheck() {                      // one-time subtitle when a meter crosses into a worse tier
  if (!ride || !needsOn()) return;
  const lv = ride.needsLv || (ride.needsLv = { clean: 0, food: 0 });
  for (const k of ['clean', 'food']) {
    const l = needsLv(ride.needs[k]);
    if (l > lv[k] && ride.sleep) continue;   // told after waking up
    if (l > lv[k] && stage === 'riding') {
      const c = k === 'clean';
      if (!c && l === 2 && !ride.needs.ache && Math.random() < NEED.acheP) { ride.needs.ache = 1; setTimeout(() => ride && sub('Голова болит…', '🤕 饿得头疼——吃点东西，或者吃片止痛药 / 感冒药（得分 ×0.95）', 6), 6500); }
      sub(c ? (l === 2 ? 'Вы совсем не умывались…' : 'Пора бы умыться.') : (l === 2 ? 'Живот совсем пустой…' : 'Пора бы перекусить.'),
        c ? (l === 2 ? '🧼 你太久没洗漱了，状态不佳（得分打折）——按 G 去洗漱，没有牙刷香皂就在车站小卖部买' : '🧼 该洗漱了（清洁偏低）——按 G 去洗手间') : (l === 2 ? '🍞 饿得头晕，状态不佳（得分打折）——按 M 点餐，或按 B 打开行李包吃点东西' : '🍞 该吃点东西了（饮食偏低）——按 M 点餐，或按 B 拿零食'), 6);
    }
    lv[k] = l;
  }
}
function needsTick(dm) {                      // dm = game minutes passed
  if (!ride || !needsOn() || !(dm > 0)) return;
  const n = ride.needs; n.clean = clamp(n.clean - NEED.cleanPerH * dm / 60, 0, 100); n.food = clamp(n.food - NEED.foodPerH * dm / 60 * (ride.sleep ? NEED.sleepK : 1), 0, 100); needsCheck();
}
function needsGain(k, v) { if (!ride || !needsOn()) return; ride.needs[k] = clamp(ride.needs[k] + v, 0, 100); if (k === 'food' && ride.needs.ache && ride.needs.food >= NEED.low) { ride.needs.ache = 0; sub('', '吃了东西，头不疼了', 3); } needsCheck(); }
// the conductor on her rounds: a hungry passenger may get a free hot water and a slice of bread, otherwise she remarks on what is low
function needsStaff(kind, ev, meal, collecting) {
  if (!ride || !needsOn() || kind !== 'staff' || meal || collecting || !ev || ev.item === 'night') return;
  const n = ride.needs, now = absMin();
  if (needsLv(n.food) === 2 && now - n.gift > NEED.giftGapMin && (n.food < NEED.giftSure || Math.random() < NEED.giftP)) {
    n.gift = now; needsGain('food', NEED.giftFood); bubble(conductor, 'Вот, возьмите хлеб и горячую воду', 4); sub('Возьмите, пожалуйста — хлеб и горячая вода.', `乘务员见你没精神，递来一杯热水和一块面包（饮食 +${NEED.giftFood}）`, 5); return;
  }
  const cl = needsLv(n.clean), fl = needsLv(n.food); if (!cl && !fl) return;
  if (fl && (!cl || n.food <= n.clean)) { bubble(conductor, 'Вам бы перекусить', 4); sub('Вам бы перекусить, вы бледный.', '乘务员：您该吃点东西了（按 M 点餐，或按 B 拿零食）', 5); }
  else { bubble(conductor, 'Вам бы умыться', 4); sub('Вам бы умыться, пассажир.', '乘务员：您该洗漱了（按 G 去洗手间）', 5); }
}

// ---------------- 手机与通信: battery (S.phone.bat), SIM (S.phone.sim = { op, gb, exp }), power bank (S.phone.pb); signal depends on region + operator ----------------
const PH = { idleH: 4, simH: 2, musicH: 5, sleepK: .5,        // battery loss per game hour: screen/standby, with a SIM (mobile data), while streaming music; x sleepK asleep
  chargeH: 60, cableK: 1.3, pbChargeH: 30, pbGive: 60, low: 20,  // % per hour at the seat socket (x cableK with a fast cable); power bank recharges / gives; low-battery warning
  dataIdleH: .03, dataMusicH: .25, sigOk: .35 };                 // GB per hour: background / streaming; below sigOk the stream stalls
const phoneOn = () => S.phoneOn !== false;
const phoneSeated = () => !walk && !plat && !visit && !dine && !hall && !washRoom;
function regionKey() { if (!ride) return 'central'; const p = ride.route.pts, km = dist / 1000, q = p.find(x => x.km >= km) || p[p.length - 1]; return q.st.region; }
function phoneSig() {                           // 0..1: region x operator x a little local fluctuation; full at a station
  const sim = S.phone.sim; if (!ride || !sim) return 0;
  const reg = regionKey(), op = SIM_OPS[sim.op] || SIM_OPS.mts, cov = op.cov[reg] != null ? op.cov[reg] : op.cov._;
  let sg = Math.min(1, (REG_SIG[reg] != null ? REG_SIG[reg] : .8) * cov) * (.7 + .6 * hash01(ride.route.a.id + ride.route.b.id + Math.floor(dist / 3000)));
  if (stopNow()) sg = Math.max(sg, .9); return clamp(sg, 0, 1);
}
function phoneNet() {                           // can the phone use mobile data right now?
  const p = S.phone; if (!phoneOn() || !ride) return { ok: true };
  if (p.bat <= 0) return { ok: false, why: '手机没电了' }; if (!p.sim) return { ok: false, why: '没有 SIM 卡' };
  if (Date.now() > p.sim.exp) return { ok: false, why: 'SIM 卡过期了' }; if (p.sim.gb <= 0) return { ok: false, why: '流量用完了' };
  const sg = phoneSig(); return sg < PH.sigOk ? { ok: false, why: '这一带没有信号', sig: sg } : { ok: true, sig: sg };
}
const phoneDead = () => phoneOn() && ride && S.phone.bat <= 0;
function phoneChime() { if (phoneDead()) return false; if (phoneOn() && ride) S.phone.bat = Math.max(0, S.phone.bat - .2); sound.chime(); return true; }   // a phone alarm: silent when the phone is dead
function phoneTick(dm) {
  if (!ride || !phoneOn() || !(dm > 0)) return;
  const p = S.phone, net = phoneNet(), music = spPlaying && net.ok; if (net.ok) ride.fix = dist / 1000;   // last position the phone knew (grey dot on the map when offline)
  if (ride.plug && !phoneSeated()) { ride.plug = false; sub('', '手机从插座上拔下，带在身上了', 3); }
  if (ride.plug) {
    const g = PH.chargeH * (p.cable ? PH.cableK : 1) * dm / 60;
    if (p.bat < 100) p.bat = Math.min(100, p.bat + g); else if (p.pb != null && p.pb < 100) p.pb = Math.min(100, p.pb + PH.pbChargeH * dm / 60);
    if (p.bat >= 100 && (p.pb == null || p.pb >= 100)) { ride.plug = false; sub('', '手机（和充电宝）都充满了，拔下来', 3); }
  } else p.bat = Math.max(0, p.bat - (PH.idleH + (p.sim && p.bat > 0 ? PH.simH : 0) + (music ? PH.musicH : 0)) * (ride.sleep ? PH.sleepK : 1) * dm / 60);
  if (p.sim && p.bat > 0 && p.sim.gb > 0) p.sim.gb = Math.max(0, Math.round((p.sim.gb - (PH.dataIdleH + (music ? PH.dataMusicH : 0)) * dm / 60) * 1000) / 1000);
  const L = ride.phLv || (ride.phLv = { low: 0, dead: 0 });
  if (p.bat > PH.low + 5) L.low = L.dead = 0;
  if (p.bat <= 0 && !L.dead && !ride.sleep) { L.dead = L.low = 1; sub('Телефон разрядился.', '📱 手机没电了——听不到闹钟、看不了实时地图、放不了流媒体（按 B 在座位插座上充电）', 6); }
  else if (p.bat <= PH.low && !L.low && !ride.sleep) { L.low = 1; sub('Батарея садится.', `🔋 手机电量只剩 ${Math.round(p.bat)}%——按 B 打开行李包，插到座位的插座上充电`, 5); }
}
const phoneStr = () => { const p = S.phone, n = p.sim ? (Date.now() > p.sim.exp ? '卡已过期' : `${SIM_OPS[p.sim.op].zh} 剩 ${(Math.round(p.sim.gb * 10) / 10)} GB`) : '无 SIM 卡', sg = ride && p.sim && p.bat > 0 ? phoneSig() : 0; return `📱 ${Math.round(p.bat)}%${ride && ride.plug ? '⚡' : ''} · ${p.bat <= 0 ? '📵' : p.sim ? '📶' + (sg < PH.sigOk ? '✕' : sg < .6 ? '▂' : sg < .85 ? '▄' : '▆') : '📵'} ${n}${p.pb != null ? ' · 🔋' + Math.round(p.pb) + '%' : ''}`; };
// the phone status panel (H, or click the 手机 line of the HUD): battery / SIM / data / signal, and what is limited right now
function phoneInfo() {
  if (document.querySelector('dialog[open]')) return;
  if (!phoneOn()) { sub('', '手机与通信功能在设置里关着了', 3); return; }
  const p = S.phone, sim = p.sim, net = phoneNet(), dead = p.bat <= 0 && !!ride, expired = !!sim && Date.now() > sim.exp, days = sim ? Math.max(0, Math.ceil((sim.exp - Date.now()) / 864e5)) : 0;
  const sg = ride && sim && !dead ? phoneSig() : 0, bars = dead || !sim || expired ? '📵' : '📶 ' + (sg < PH.sigOk ? '无信号' : sg < .6 ? '弱 ▂' : sg < .85 ? '一般 ▄' : '良好 ▆');
  const row = (k, v) => `<div style="display:flex;justify-content:space-between;gap:14px;padding:3px 0;border-bottom:1px solid #ffffff14"><span style="color:var(--mute)">${k}</span><b>${v}</b></div>`;
  const live = net.ok || !ride, li = (ok, t) => `<div style="margin:3px 0;color:${ok ? '#9be28f' : '#ffb454'}">${ok ? '✓' : '✕'} ${t}</div>`;
  const cause = dead ? '手机没电了：按 B 把手机插到座位的插座上充电，或用充电宝。' : !sim ? '没有 SIM 卡：在大一点的车站小卖部可以办一张（要出示护照）。不办也能坐车，只是只能离线用。' : expired ? 'SIM 卡过期了：到大站的小卖部再办一张。' : sim.gb <= 0 ? '流量用完了：到大站的小卖部再买一张卡，流量会叠加。' : !net.ok ? '这一带没有信号：开出这片荒野就恢复，停靠大站时信号最好。' : '';
  $('#rT').textContent = '📱 手机';
  $('#rB').innerHTML = row('电量', `${Math.round(p.bat)}%${ride && ride.plug ? ' ⚡充电中' : ''}${p.pb != null ? ' · 充电宝 ' + Math.round(p.pb) + '%' : ''}`) + row('SIM 卡', !sim ? '没有' : expired ? `${SIM_OPS[sim.op].zh} · 已过期` : `${SIM_OPS[sim.op].zh} · 还有 ${days} 天`) + row('流量', sim && !expired ? `剩 ${(Math.round(sim.gb * 10) / 10)} GB` : '—') + row('当前信号', bars) + row('网络', net.ok ? '🟢 在线' : `📵 离线（${net.why}）`)
    + `<div style="margin-top:10px">` + li(live, '在线音乐（Spotify / 磁带机显示在播什么）' + (live ? '' : '——放不了，只能听磁带里已有的')) + li(live && !dead, '线路图上的实时位置（红点）' + (live && !dead ? '' : '——看不到，只记得最后一次定位（灰点）'))
    + `<div style="margin:3px 0;color:#9be28f">✓ 列车时刻、下一站、到站时间——行程存在手机里，离线也能看</div>`
    + `<div style="margin:3px 0;color:${dead ? '#ffb454' : '#9be28f'}">${dead ? '✕' : '✓'} 闹钟和作息提醒${dead ? '——手机没电，不会响了' : '——手机有电就会响，和网络无关'}</div></div>`
    + (cause ? `<div class="here">💡 ${cause}</div>` : '');
  $('#dlgRes').showModal();
}
function phoneUse(id) {                         // bag cards for the phone itself
  if (!ride) { sub('', '上了车才能在座位的插座上充电', 3); return false; }
  if (id === '_phone') {
    if (ride.plug) { ride.plug = false; sub('', '手机拔下来了', 2.5); return true; }
    if (!phoneSeated() || ride.sleep) { sub('', ride.sleep ? '先按 Z 起床' : '回到自己的座位才有插座（Shift 走回座位）', 3); return false; }
    if (S.phone.bat >= 100 && (S.phone.pb == null || S.phone.pb >= 100)) { sub('', '手机已经满电了', 2.5); return false; }
    ride.plug = true; sub('', `手机插到座位的插座上充电了${S.phone.cable ? '（快充线）' : ''}，不用时按 B 拔下`, 3.5); return true;
  }
  if (id === '_pb') {
    const p = S.phone; if (p.pb == null || p.pb < 10) { sub('', '充电宝没电了，先插到座位的插座上充', 3); return false; } if (p.bat >= 95) { sub('', '手机电量还很足', 2.5); return false; }
    const g = Math.min(PH.pbGive, p.pb, 100 - p.bat); p.pb -= g; p.bat += g; sub('', `用充电宝给手机充了 ${Math.round(g)}%（充电宝剩 ${Math.round(p.pb)}%）`, 3.5); save(); return true;
  }
}
// the conductor rents out bedding in 平板 / 软卧 / 豪华 (a flat fee); renting is part of the night's sleep quality
const LINEN_FEE = 70;       // stars: 350 ₽
// sleep quality of the night, as units (each unit = PTS_X stars when positive): sleep aids + (linen rented) + (warm gear in winter) + night cold medicine, minus what is missing
function sleepUnits() {
  const A = S.amen || {}, units = [], notes = [], on = needsOn() && ride.needs;
  const aids = [['mask', '眼罩'], ['plugs', '耳塞'], ['slip', '拖鞋']].filter(a => A[a[0]]); let n = aids.length;
  if (on) {
    if (ride.needs.aid) { n++; aids.push(['', '感冒药']); ride.needs.aid = 0; }
    if (['plac', 'kupe', 'sv'].includes(ride.car)) { if (ride.needs.linen) { n++; aids.push(['', '床上用品']); } else { n--; notes.push('没租床上用品，被褥凑合着盖'); } }
    if (season === 'winter') { if (A.warm) { n++; aids.push(['', '保暖']); } else { n--; notes.push('冬天夜里车窗漏风，有点冷'); } }
  }
  return { n, aids: aids.map(a => a[1]), notes };
}

// ---------------- scripted scenes ----------------
function runScene(def) {
  scn = Object.assign({ t: 0, cues: [], inside: true }, def); scn.cues = scn.cues.map(c => ({ at: c[0], f: c[1], done: false }));
  applyVisibility();
}
function sceneTick(dt) {
  if (!scn) return; if (!scn.hold) scn.t += dt;
  for (const c of scn.cues) if (!c.done && scn.t >= c.at) { c.done = true; c.f(); }
  scn.tick && scn.tick(dt, scn.t);
  if (scn.t >= scn.dur) { const done = scn.after; scn = null; applyVisibility(); done && done(); }
}
// conductor placement in car-local coordinates
function conductorTo(x, z, rotY, poseName, t) { conductor.root.visible = true; conductor.root.position.set(x, 0, z); conductor.root.rotation.y = rotY; conductor.pose(poseName, t); }
function headWorld(p) { return p.head.getWorldPosition(new THREE.Vector3()); }

// boarding on the platform
function boardingScene(route) {
  const doorX = 11.15, platY = .9;
  const actor = makePerson({ kind: 'conductor' }); scene.add(actor.root); actor.root.position.set(doorX + .6, platY, -2.25); actor.root.rotation.y = .5;
  actor.hold('R', scanner());
  const carNo = route.day ? 3 : 6, seatNo = route.day ? 24 : 15;
  runScene({
    dur: 11, inside: false,
    cam: (dt) => { const t = scn.t; camera.position.set(doorX + 4.2 - Math.min(t, 6) * .25, platY + 1.62 + Math.sin(t * 2) * .01, -4.6 + Math.min(t, 6) * .12); camera.lookAt(doorX + .6, platY + 1.45, -2.1); camera.fov = 50; camera.updateProjectionMatrix(); sun.target.position.set(doorX, 0, -3); sun.position.copy(sunDir).multiplyScalar(60).add(sun.target.position); },
    tick: (dt, t) => { actor.pose(t > 2.4 && t < 6.2 ? 'scan' : t > 6.6 && t < 8.6 ? 'wave' : 'stand', t, 1); actor.root.lookAt(camera.position.x, platY, camera.position.z); },
    cues: [
      [.3, () => { fade(false); sub('Здравствуйте! Ваш билет и паспорт, пожалуйста.', '您好！请出示车票和护照。', 4); if (S.tts) say('Здравствуйте! Ваш билет и паспорт, пожалуйста.'); bubbleT = 0; }],
      [4.2, () => { sound.beep(true); }],
      [5.0, () => { const s = `Спасибо. Вагон ${carNo}, место ${seatNo}. Проходите, пожалуйста!`; sub(s, `谢谢。${carNo} 号车厢，${seatNo} 号座位。请上车！`, 4); if (S.tts) say(s); }],
      [9.6, () => fade(true)],
    ],
    cleanup: () => scene.remove(actor.root),
    after: () => { scene.remove(actor.root); departure(); }
  });
}
function departure() {
  // the train does not pull out the moment you step on: it stands 1–2 minutes (ride.t counts up from -hold to 0), doors open, then the doors close and it goes
  const hold = 60 + Math.round(Math.random() * 60);
  stage = 'riding'; ride.t = -hold; ride.holdTotal = hold; ride.holdPending = true; ride.clock0 += hold / 60; rideT = ride.t; fade(false); setView('cabin');
  ml.want = true; if (NATIVE_MOUSE) setTimeout(lockMouse, 400);
  sub('Посадка заканчивается.', `你已经上车。列车还要停 ${hold >= 90 ? '1~2' : '约 1'} 分钟才发车，可以先坐好、放行李、四处看看。`, 7);
}
function departGo() {
  const r = ride.route, nm = r.day ? r.train : `фирменный поезд «${TRAIN_NAME[r.line.id] || 'Россия'}»`;
  const next = r.pts[1] ? r.pts.find((p, i) => i > 0 && (p.stop || i === r.pts.length - 1)).st : r.b;
  setTimeout(() => announce(`Уважаемые пассажиры! ${nm} сообщением ${r.a.name.replace(/ \(.+\)/, '')} — ${r.b.name.replace(/ \(.+\)/, '')} отправляется. Следующая остановка — ${next.name.replace(/ \(.+\)/, '')}. Желаем приятной поездки!`, `列车即将出发：${r.a.zh} → ${r.b.zh}，下一站 ${next.zh}。祝您旅途愉快！`), 600);
  setTimeout(() => sound.horn(), 3500);
}
function arrivalScene() {
  const r = ride.route, doorX = 11.15, platY = .9;
  const actor = makePerson({ kind: 'conductor' }); scene.add(actor.root); actor.root.position.set(doorX + .5, platY, -2.2);
  runScene({
    dur: 8, inside: false,
    cam: () => { const t = scn.t; camera.position.set(doorX - 2.5 - t * .35, platY + 1.62, -4.8 - t * .1); camera.lookAt(doorX + .5, platY + 1.5, -2.2); camera.fov = 50; camera.updateProjectionMatrix(); sun.target.position.set(doorX, 0, -3); sun.position.copy(sunDir).multiplyScalar(60).add(sun.target.position); },
    tick: (dt, t) => { actor.pose(t > 1 && t < 6 ? 'wave' : 'stand', t); actor.root.lookAt(camera.position.x, platY, camera.position.z); },
    cues: [[.4, () => { fade(false); const s = 'До свидания! Счастливого пути!'; sub(s, '再见！一路顺风！', 4); if (S.tts) say(s); }], [7.2, () => fade(true)]],
    after: () => { scene.remove(actor.root); fade(false); finishRide(true); }
  });
}

// staff visit inside the car (tea, meals, linen, lights out, ticket inspection)
function staffVisit(kind, ev) {
  if (visit || dine) return false;
  if (!interior || scn) return false;
  const I = interior, path = I.corridor, stand = I.doorStand, closedDoor = !!I.door && (I.cls === 'kupe' || I.cls === 'sv');
  const collecting = kind === 'collect';
  const meal = ev && ev.menu ? MENU[ev.menu] : null; let choice = null, declined = false;
  const item = (kind === 'inspect' || kind === 'supplement') ? null : tray(collecting || meal ? 'meal' : ev.item === 'linen' ? 'linen' : ev.item === 'night' ? null : ev.item === 'tea' || ev.item === 'breakfast' ? 'tea' : 'meal');
  if (item && (collecting || meal)) item.children.filter(c => c.userData.plate).forEach(c => item.remove(c));     // an empty service tray: the chosen dish goes on it
  let trayTea = null; if (meal && ev.menu === 'breakfast') { trayTea = teaGlass(); trayTea.position.set(.15, .008, -.08); item.add(trayTea); }
  conductor.hold('L', null); conductor.hold('R', (kind === 'inspect' || kind === 'supplement') ? scanner() : null);
  conductor.carry(item || null);
  const walkPose = item ? 'walkcarry' : 'walk';
  let reach = 0, handed = false, served = null;
  const walkIn = 4.2, stay = (kind === 'inspect' || kind === 'supplement') ? 6.5 : 6, walkOut = 4;
  const startX = path.x0, endX = stand.x;
  let doorOpen = 0;
  runScene({
    dur: walkIn + stay + walkOut, inside: true,
    tick: (dt, t) => {
      if (t < walkIn) { const k = t / walkIn; conductorTo(lerp(startX, endX, k), path.z, startX > endX ? -Math.PI / 2 : Math.PI / 2, walkPose, t); }
      else if (t < walkIn + stay) {
        const u = t - walkIn; reach = item && !declined ? Math.max(0, Math.sin(clamp((u - 2.2) / 2, 0, 1) * Math.PI)) : 0;
        if (item && !handed && !declined && u > (collecting ? 2.9 : 3.0)) {
          handed = true;
          if (collecting) clearToTray(item);
          else if (meal) { if (served && served.userData.kit) { served.visible = false; sub('', `${served.userData.zh}收进你的包里了` + (S.kit ? ` · 牙刷毛巾类洗漱用品还剩 ${S.kit} 次（到洗漱时间按 G 去洗漱）` : '（到洗漱时间按 G 去洗漱）'), 5); } else if (served) serveDish(served, ev.menu); if (trayTea) { trayTea.visible = false; if (interior.tea && interior.tea.userData.setLevel) interior.tea.userData.setLevel(1); } }
          else { const glass = item.children.find(c => c.type === 'Group'), plate = item.children.find(c => c.userData.plate); if (glass && ev.item !== 'linen') glass.visible = false; else if (!plate) item.visible = false; }
        }
        conductorTo(endX, stand.z, Math.atan2(I.eye.x - endX, I.eye.z - stand.z), (kind === 'inspect' || kind === 'supplement') ? (u > 1.8 && u < 4 ? 'scan' : 'stand') : item ? 'carry' : 'stand', t, reach);
      }
      else { const k = (t - walkIn - stay) / walkOut; conductorTo(lerp(endX, startX < endX ? endX + 6 : endX - 6, k), path.z, startX > endX ? -Math.PI / 2 : Math.PI / 2, walkPose, t); }
      if (closedDoor) { const tgt = t > walkIn - .8 && t < walkIn + stay + .6 ? 1 : 0; doorOpen += (tgt - doorOpen) * Math.min(1, dt * 3); I.doorOpenK = doorOpen; }
      // turn head toward her while she is close
      look.turnTarget = (t > walkIn - 1.4 && t < walkIn + stay + .8) ? headWorld(conductor) : null;
      const sp = new THREE.Vector3(); if (bubbleObj === conductor) { }
    },
    cues: [
      [walkIn + 1.2, () => { if (ride && lugObj && !ride.lug && !ride.lugWarned && kind !== 'collect') { ride.lugWarned = true; bubble(conductor, 'Уберите багаж, пожалуйста'); sub('Уберите багаж, пожалуйста.', '乘务员：请把行李放好（按 L 放到行李架或座位下）', 5); } }],
      [walkIn + 2.2, () => needsStaff(kind, ev, !!meal, collecting)],
      ...(kind === 'staff' && ev && ev.item === 'linen' && needsOn() && ['plac', 'kupe', 'sv'].includes(ride.car) ? [[walkIn + 1.0, () => {
        const me = scn; me.hold = true; ride.needs.linen = 0;
        askBox(`租一套床上用品（床单、被套、枕套）？<br>租金 <b>${fmtMoney(LINEN_FEE)}</b>。不租也行，但这一夜睡得会差一点。`, '租', '不租').then(y => { if (y && S.pts >= LINEN_FEE) { ride.needs.linen = 1; spend(LINEN_FEE, `租床上用品 ${fmtMoney(-LINEN_FEE)}`); } me.hold = false; });
      }]] : []),
      ...(closedDoor ? [[walkIn - 1.6, () => sound.knock()], [walkIn - .8, () => sound.doorSlide()], [walkIn + stay + .2, () => sound.doorSlide()]] : []),
      [walkIn + .3, () => {
        if (kind === 'supplement') { const fee = (ride && ride.supp && ride.supp.fee) || 0, pay = Math.min(fee, Math.floor(S.pts)); bubble(conductor, 'Оформим билет — доплата'); const s = 'У вас нет билета на этот поезд? Оформим доплату.'; sub(s, `上车补票：这趟车您还没有票，乘务员给您补一张，补票费 ${fmtMoney(pay)}${pay < fee ? '（钱不够，只收了你有的）' : ''}。`, 5); if (pay > 0) spend(pay); if (S.tts) say(s); }
        else if (kind === 'inspect') { bubble(conductor, 'Ваш билет, пожалуйста'); const s = 'Контроль. Ваш билет, пожалуйста.'; sub(s, '查票。请出示您的车票。', 3); if (S.tts) say(s); }
        else if (collecting) { bubble(conductor, 'Убрать посуду?'); sub('Можно забрать посуду?', '我来收走餐盘。', 3); }
        else if (meal) { bubble(conductor, ev.bubble); sub(meal.intro[0], meal.intro[1], 9); if (S.tts) say(meal.intro[0]); }
        else { bubble(conductor, ev.bubble); announce(ev.ru, ev.zh + ' · ' + staffZh(ev.item), true); }
      }],
      ...(meal ? [[walkIn + 1.4, () => {
        const me = scn; me.hold = true;
        const free = meal.free && !ride.bf.has(dayIdx());
        openMenu(ev.menu, free).then(it => {
          choice = it; declined = !it;
          if (it && free) ride.bf.add(dayIdx());
          if (it && it.kit) { S.kit = (S.kit | 0) + it.uses; save(); }
          if (it && it.amen) { S.amen = { ...(S.amen || {}), [it.amen]: 1 }; save(); }
          if (it && item) { served = it.kit || it.amen ? makeKit() : makeDish(it.dish); served.userData.zh = it.zh; if (it.kit || it.amen) served.userData.kit = true; served.position.set(-.04, .008, .01); item.add(served); if (!it.kit && !it.amen) lapAside(true); }
          const s = it ? 'Отличный выбор! Приятного аппетита.' : 'Хорошо. Если проголодаетесь — вагон-ресторан в середине поезда.';
          if (it) sub(s, `好的，这是您的${it.zh}。祝您用餐愉快！`, 4); else sub(s, '好的。饿了的话，餐车在列车中部（按 M 随时点餐）。', 5);
          bubble(conductor, it ? 'Приятного аппетита!' : 'Хорошо!', 2.5); if (S.tts) say(s); me.hold = false;
        });
      }]] : []),
      ...((kind === 'inspect' || kind === 'supplement') ? [[walkIn + 2.4, () => sound.beep(true)], [walkIn + 3.6, () => { const s = 'Спасибо. Приятной поездки!'; bubble(conductor, s, 2.5); if (S.tts) say(s); }]] : [
        [walkIn + 3.2, () => { if (collecting || meal) return; if (!(ev.item === 'linen' && needsOn() && ['plac', 'kupe', 'sv'].includes(ride.car) && !ride.needs.linen)) placeOnTable(ev.item); if (ev.item !== 'night') award(5 * PTS_X, `乘务员服务 ${fmtMoney(5 * PTS_X, true)}`); if (ev.item === 'night') { ride.dim = true; } }]]),
    ],
    after: () => { conductor.root.visible = false; conductor.carry(null); look.turnTarget = null; if (I.door) I.doorOpenK = 0; if (collecting) lapAside(false); }
  });
  return true;
}
const staffZh = it => ({ supper: '夜间小推车来了：夜宵、牙刷牙膏、香皂毛巾。', tea: '乘务员端来了一杯用传统杯托装的热茶和饼干。', breakfast: '早餐：热茶、粥和煎饼。', lunch: '餐车开始供应午餐。', dinner: '晚餐时间，餐车已开放。', linen: '乘务员送来了床单和被套。', night: '车厢灯光调暗，晚安。' }[it] || '');
function placeOnTable(item) {
  const g = interior.snack; g.clear();
  const tb = interior.table, M = (c, r = .7) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
  if (item === 'tea' || item === 'breakfast') {
    // a saucer of cookies and a lemon slice next to the tea glass (refilled)
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(.07, .055, .01, 28), M('#f6f4ef', .25)); plate.position.set(tb.x, tb.y + .005, tb.z); g.add(plate);
    for (let i = 0; i < 4; i++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(.022, .022, .006, 18), M('#c98a3a', .85)); c.position.set(tb.x + Math.cos(i * 1.6) * .03, tb.y + .013 + i * .004, tb.z + Math.sin(i * 1.6) * .03); g.add(c); }
    const lem = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, .004, 16), M('#f2d33a', .5)); lem.position.set(tb.x + .045, tb.y + .012, tb.z - .03); g.add(lem);
    if (interior.tea && interior.tea.userData.setLevel) interior.tea.userData.setLevel(1);
  } else if (item === 'linen') { const p = new THREE.Mesh(new THREE.BoxGeometry(.3, .07, .22), M('#f1f1ef', .9)); p.position.set(tb.x, tb.y + .035, tb.z); g.add(p); }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
}

// ---------------- food on the table: serving, eating bite by bite, clearing ----------------
// foods: everything edible on my table. Each dish is a group whose +Z faces me; dish.userData.eat drives the bites (see food.js).
const foods = [], moves = [];
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _q1 = new THREE.Quaternion(), _m4 = new THREE.Matrix4(), _e1 = new THREE.Euler();
const dayIdx = () => ride ? Math.floor(absMin() / 1440) : 0;
function absMin() { return ride ? ride.clock0 + ride.t / 60 : clockMin(); }             // minutes since midnight of the departure day
// move an object (re-parented, world pose kept) to a pose in `parent` along a small lifted arc
function moveTo(obj, parent, p1, q1, dur = .9, lift = .06, done = null) {
  parent.attach(obj);
  for (let i = moves.length - 1; i >= 0; i--) if (moves[i].obj === obj) moves.splice(i, 1);
  moves.push({ obj, p0: obj.position.clone(), q0: obj.quaternion.clone(), p1: p1.clone(), q1: q1.clone(), t: 0, dur, lift, done });
}
function movesTick(dt) {
  for (let i = moves.length - 1; i >= 0; i--) {
    const m = moves[i]; m.t += dt; const k = Math.min(1, m.t / m.dur), e = easeIO(k);
    m.obj.position.lerpVectors(m.p0, m.p1, e); m.obj.position.y += Math.sin(k * Math.PI) * m.lift;
    m.obj.quaternion.slerpQuaternions(m.q0, m.q1, e);
    if (k >= 1) { moves.splice(i, 1); m.done && m.done(); }
  }
}
// where things go on my table: the meal right in front of me, the laptop closed and pushed back toward the window
function towardMe() { const L = interior.laptop.group, h = L.userData.home || L.position; return _v3.set(interior.eye.x - h.x, 0, interior.eye.z - h.z).normalize().clone(); }
function faceMeQ(p) { return new THREE.Quaternion().setFromAxisAngle(YAX, Math.atan2(interior.eye.x - p.x, interior.eye.z - p.z)); }
function mealSpot() { const L = interior.laptop.group, h = L.userData.home || L.position; return h.clone().addScaledVector(towardMe(), .1).setY(interior.table.y); }
function snackSpot(i) { const t = interior.table; return new THREE.Vector3(t.x, t.y, t.z).addScaledVector(towardMe(), -.06 * i).add(new THREE.Vector3(.04 * (i % 2), 0, .03 * (i % 2))); }
let lapOut = false;
function lapAside(on) {
  if (!interior || !interior.laptop || lapOut === on) return; lapOut = on;
  const L = interior.laptop.group; L.userData.home = L.userData.home || L.position.clone();
  const tgt = on ? L.userData.home.clone().addScaledVector(towardMe(), -.17) : L.userData.home;
  setTimeout(() => { if (interior && interior.laptop.group === L) moveTo(L, interior.group, tgt, L.quaternion, 1.1, .015); }, on ? 700 : 300);
}
const lapWant = () => (lapOut || (walk && walk.k > .5) || (ride && ride.sleep) || (ride && ['read', 'daze'].includes(planMode()))) ? 0 : 1;
const BOWL = { borsch: 1, solyanka: 1, porridge: 1 };
function restPose(f) {
  // the utensil lies on the plate (in the bowl for soup), handle toward my right hand
  const d = f.obj, k = d.userData.kind;
  const p = f.tool === 'spoon' && BOWL[k] ? _v1.set(.012, .05, .004) : f.tool === 'spoon' && d.userData.snack ? _v1.set(.0, .1, .01) : _v1.set(.055, .019, .012);
  _e1.set(BOWL[k] || d.userData.snack ? -.42 : -.07, BOWL[k] ? .55 : .42, 0);
  const q = d.quaternion.clone().multiply(_q1.setFromEuler(_e1));
  return { p: interior.group.worldToLocal(d.localToWorld(p.clone())), q };
}
function addFood(obj, kind) {
  const eat = obj.userData.eat, f = { obj, eat, kind, tool: eat.tool, utensil: null, knife: null };
  if (f.tool === 'spoon' || f.tool === 'fork') {
    f.utensil = makeUtensil(f.tool); const r = restPose(f); f.utensil.position.copy(r.p); f.utensil.quaternion.copy(r.q); interior.group.add(f.utensil);
    if (f.tool === 'fork' && kind === 'meal') { f.knife = makeUtensil('knife'); const kp = interior.group.worldToLocal(obj.localToWorld(_v1.set(.095, .02, .0))); f.knife.position.copy(kp); f.knife.quaternion.copy(obj.quaternion).multiply(_q1.setFromEuler(_e1.set(-.05, .2, 0))); interior.group.add(f.knife); }
  }
  foods.push(f); return f;
}
function serveDish(dish, menuKind) {
  const p = mealSpot();
  moveTo(dish, interior.group, p, faceMeQ(p), 1.0, .05, () => {
    sound.clink && sound.clink(); addFood(dish, 'meal');
    sub(`${dish.userData.zh || '饭菜'}上桌了`, '按 E 开始吃饭，再按一次 E 放下餐具', 5);
  });
}
function clearToTray(trayObj) {
  // the conductor takes the dishes back: each one lifts from the table onto her tray
  const meals = foods.filter(f => f.kind === 'meal');
  meals.forEach((f, i) => {
    for (const o of [f.utensil, f.knife]) if (o) { moveTo(o, f.obj, new THREE.Vector3(.04 + (o === f.knife ? .02 : 0), .03, .02), new THREE.Quaternion(), .5, .02); }
    moveTo(f.obj, trayObj, new THREE.Vector3(-.04 + i * .05, .008 + i * .02, .01), new THREE.Quaternion(), .9, .06);
    foods.splice(foods.indexOf(f), 1);
  });
  if (eating) stopEating(true);
}
function collectMeal() {
  const done = foods.filter(f => f.kind === 'meal' && f.eat.left() === 0);
  if (!interior || !done.length) { sub('桌上没有要收的餐具。', foods.length ? '还没吃完呢，先按 E 吃完。' : '', 3); return false; }
  if (dine) { sub('', '餐车的服务员会收拾的', 2.5); return false; }
  if (scn || walk) { sub('Проводник сейчас занят.', '乘务员正在忙，稍后再试。', 3); return false; }
  return staffVisit('collect', { item: 'collect' });
}

// ---- eating: each bite = reach & scoop → to the mouth → bite → utensil back down → chew ----
let eating = null, eatLook = 0, eatLookT = 0, chewK = 0;
const MOUTH = [.0, -.085, -.17], HAND_AT_MOUTH = [.06, -.23, -.31];
const camLocal = (x, y, z, out = new THREE.Vector3()) => interior.group.worldToLocal(out.set(x, y, z).applyQuaternion(camera.quaternion).add(camera.position));
function canEat() { return interior && view === 'cabin' && !(scn && (scn.cam || !scn.inside)) && !look.turnTarget && !walk && !drink && !(ride && ride.sleep); }
function eatToggle() {
  if (eating) { eating.stop = true; sub('', '吃完这一口就放下', 2); return true; }
  const f = foods.find(x => x.kind === 'meal' && x.eat.left() > 0) || foods.find(x => x.eat.left() > 0);
  if (!f) return false;
  if (!canEat()) return true;
  if (f.obj.userData.snack === 'noodles' && !f.obj.userData.wet) { sub('Сначала залейте кипятком.', '泡面要先去开水炉加热水（Shift 起身）', 4); return true; }
  if (f.obj.userData.readyAt && performance.now() < f.obj.userData.readyAt) { sub('Ещё пару минут…', `面还没泡好，再等 ${Math.ceil((f.obj.userData.readyAt - performance.now()) / 1000)} 秒`, 3); return true; }
  eating = { f, t: 0, bite: null, phase: 'reach', pause: 0, stop: false, first: true };
  if (f.kind === 'meal' && !f.started) { f.started = true; sub('Приятного аппетита!', '开动了', 2.5); }
  const pk = f.obj.userData.pack;
  if (pk && !f.unwrapped) {                      // peel the foil lid / cling film off first
    f.unwrapped = true; unwrapping.push({ pk, d: f.obj, t: 0 }); eating.phase = 'pause'; eating.t = -1.2;
    sub('', pk.userData.kind === 'foil' ? '先揭开锡纸盖' : '先撕开保鲜膜', 2); sound.brush && sound.brush();
  }
  return true;
}
const unwrapping = [];
function unwrapTick(dt) {
  for (let i = unwrapping.length - 1; i >= 0; i--) {
    const u = unwrapping[i]; u.t += dt / 1.1; unwrapStep(u.pk, Math.min(1, u.t));
    if (u.t >= 1) { u.pk.removeFromParent(); u.d.userData.pack = null; unwrapping.splice(i, 1); }
  }
}
function stopEating(snap) {
  if (!eating) return; const e = eating, f = e.f;
  if (e.morsel) { e.morsel.removeFromParent(); e.morsel = null; }
  if (e.bite && e.bite.obj && e.home) { const o = e.bite.obj; o.position.copy(e.home.p); o.quaternion.copy(e.home.q); e.bite.after && e.bite.after(); }
  if (e.lift && e.home) { f.obj.position.copy(e.home.p); f.obj.quaternion.copy(e.home.q); }
  if (f.utensil && foods.includes(f)) { const r = restPose(f); if (snap) { f.utensil.position.copy(r.p); f.utensil.quaternion.copy(r.q); } else moveTo(f.utensil, interior.group, r.p, r.q, .6, .02); }
  eating = null;
}
function utensilPose(u, tip, hand) { _m4.lookAt(hand, tip, YAX); u.quaternion.setFromRotationMatrix(_m4); u.position.copy(tip); }
function finishFood(f) {
  const d = f.obj;
  needsGain('food', f.kind === 'meal' ? NEED.meal : f.tool === 'drink' ? NEED.drink : f.tool === 'spoon' ? NEED.spoonSnack : NEED.snack);
  if (f.kind === 'meal') {
    addLeftovers(d, BOWL[d.userData.kind] ? .021 : .0105, BOWL[d.userData.kind] ? .045 : .07);
    if (f.utensil && (BOWL[d.userData.kind])) { const r = restPose(f); moveTo(f.utensil, interior.group, r.p, r.q, .6, .02); }
    else if (f.utensil) { // knife and fork laid parallel at "twenty past four": finished
      const p = interior.group.worldToLocal(d.localToWorld(_v1.set(.035, .02, .035))); const q = d.quaternion.clone().multiply(_q1.setFromEuler(_e1.set(-.05, .95, 0)));
      moveTo(f.utensil, interior.group, p, q, .7, .03);
      if (f.knife) { const p2 = interior.group.worldToLocal(d.localToWorld(_v1.set(.055, .021, .015))); moveTo(f.knife, interior.group, p2, q, .8, .03); }
    }
    sub('Спасибо, было очень вкусно!', '吃完了。乘务员过一会儿会来收餐盘（也可以按 C 叫她）', 5);
    if (ride) ride.collectAt = ride.t + 150 * xs();
  } else {
    sub('', `${((SNACKS.find(s => s.id === d.userData.snack) || GOOD[d.userData.snack]) || {}).zh || '零食'}吃完了，包装纸收进了垃圾袋`, 3.5);
    setTimeout(() => { d.removeFromParent(); if (f.utensil) f.utensil.removeFromParent(); const i = foods.indexOf(f); if (i >= 0) foods.splice(i, 1); if (!foods.some(x => x.kind === 'meal')) lapAside(false); }, 2500);
  }
}
function eatTick(dt) {
  unwrapTick(dt);
  eatLook += (eatLookT - eatLook) * Math.min(1, dt * 3.2); eatLookT = 0; chewK = Math.max(0, chewK - dt);
  if (!eating) return;
  if (!canEat() || !foods.includes(eating.f)) { stopEating(true); return; }
  const e = eating, f = e.f, U = f.utensil, d = f.obj; e.t += dt;
  if (e.phase === 'pause') { eatLookT = .7; if (e.t >= 0) { e.phase = 'reach'; e.t = 0; } return; }
  const ease = x => easeIO(clamp(x, 0, 1));
  // --- choose the next bite
  if (e.phase === 'reach' && !e.bite) {
    if (f.eat.left() === 0) { eating = null; finishFood(f); return; }
    e.bite = f.eat.bite(); e.t = 0;
    if (!e.bite) { eating = null; finishFood(f); return; }
    e.hand = !!e.bite.obj || f.tool === 'hand';
    e.drinkIt = f.tool === 'drink';
    if (e.drinkIt) { e.lift = true; e.home = { p: d.position.clone(), q: d.quaternion.clone() }; }
    else if (e.bite.obj) { const o = e.bite.obj; e.home = { p: o.position.clone(), q: o.quaternion.clone() }; }
    else { e.target = interior.group.worldToLocal(e.bite.p.clone()); e.from = { p: U.position.clone(), q: U.quaternion.clone() }; }
  }
  const t = e.t;
  if (e.drinkIt) {
    // lift the glass / bottle / can to the lips, tip it, sip, put it back
    eatLookT = t < 1 ? .5 : .15;
    const up = t < 1.1 ? ease(t / 1.1) : t < 2.8 ? 1 : 1 - ease((t - 2.8) / 1.4), tilt = t < 1 ? 0 : t < 1.5 ? ease((t - 1) / .5) : t < 2.5 ? 1 : t < 3 ? 1 - ease((t - 2.5) / .5) : 0;
    const tgt = interior.group.worldToLocal(_v2.set(.03, -.1 + .02 * tilt, -.24 + .04 * tilt).applyQuaternion(camera.quaternion).add(camera.position)).sub(d.parent === interior.group ? _v3.set(0, .09, 0) : _v3.set(0, 0, 0));
    d.position.lerpVectors(e.home.p, tgt, up); d.position.y += Math.sin(up * Math.PI) * .05;
    d.quaternion.copy(e.home.q).slerp(faceMeQ(d.position).multiply(_q1.setFromAxisAngle(XAX, .85 * tilt)), Math.min(1, up * 1.5));
    if (!e.sipped && t > 1.4) { e.sipped = true; sound.sip && sound.sip(); }
    if (t >= 4.2) { d.position.copy(e.home.p); d.quaternion.copy(e.home.q); sound.clink && sound.clink(); e.lift = false; nextBite(e, 2 + Math.random() * 3); }
    return;
  }
  if (e.hand) {
    // a piece of bread / a pirozhok / a chocolate square goes to the mouth; one bite, and what's left goes back
    const o = e.bite.obj || null;
    eatLookT = t < .9 ? 1 : t < 2.6 ? .35 : .8;
    if (o) {
      const out = t < 1.2 ? ease(t / 1.2) : t < 2.3 ? 1 : 1 - ease((t - 2.3) / 1.1);
      const tgt = o.parent.worldToLocal(_v2.set(.01, -.075, -.15).applyQuaternion(camera.quaternion).add(camera.position));
      o.position.lerpVectors(e.home.p, tgt, out); o.position.y += Math.sin(out * Math.PI) * .04;
      o.quaternion.copy(e.home.q);
      if (!e.bitten && t > 1.5) { e.bitten = true; e.bite.after && e.bite.after(); (d.userData.snack === 'chips' || d.userData.snack === 'sushki' || d.userData.snack === 'wafers' ? sound.crunch : sound.chew).call(sound); chewK = 2.5; }
    } else if (!e.bitten && t > 1.5) { e.bitten = true; sound.chew && sound.chew(); chewK = 2.5; }
    if (t >= 3.4) { if (o) { o.position.copy(e.home.p); o.quaternion.copy(e.home.q); } nextBite(e, 2.5 + Math.random() * 3.5); }
    return;
  }
  // utensil bite
  const mouth = camLocal(...MOUTH, _v2), handM = camLocal(...HAND_AT_MOUTH, new THREE.Vector3());
  const tgt = e.target, toMe = towardMe();
  const handNear = tgt.clone().addScaledVector(toMe, .14).add(_v1.set(0, .09, 0));
  if (t < .85) {                                            // reach into the food (from where it lay)
    eatLookT = 1; const k = ease(t / .85);
    const hover = tgt.clone().add(_v1.set(0, .03, 0)).addScaledVector(toMe, .015);
    U.position.lerpVectors(e.from.p, hover, k); U.position.y += Math.sin(k * Math.PI) * .03;
    utensilPose(_dummy, hover, handNear); U.quaternion.copy(e.from.q).slerp(_dummy.quaternion, k);
  } else if (t < 1.3) {                                     // scoop / spear
    eatLookT = 1; const k = ease((t - .85) / .45);
    const tip = tgt.clone().add(_v1.set(0, .03 - .03 * Math.sin(k * Math.PI) - .004 * k, 0)).addScaledVector(toMe, .015 + .025 * k);
    utensilPose(U, tip, handNear);
    if (!e.morsel && k > .45) { e.morsel = makeMorsel(e.bite.kind, e.bite.col); e.morsel.position.copy(U.userData.tip).add(_v1.set(0, f.tool === 'spoon' ? .002 : .006, f.tool === 'fork' ? -.012 : 0)); U.add(e.morsel); f.tool === 'spoon' ? sound.scrape() : sound.clink && sound.clink(); }
  } else if (t < 2.2) {                                     // up to the mouth
    eatLookT = .45; const k = ease((t - 1.3) / .9);
    const start = tgt.clone().add(_v1.set(0, .03, 0)).addScaledVector(toMe, .04);
    const tip = start.clone().lerp(mouth, k); tip.y += Math.sin(k * Math.PI) * .03;
    utensilPose(U, tip, handNear.clone().lerp(handM, k));
  } else if (t < 2.55) {                                    // the bite
    eatLookT = .4; utensilPose(U, mouth, handM);
    if (e.morsel && t > 2.35) { e.morsel.removeFromParent(); e.morsel = null; sound.chew && sound.chew(); chewK = 3; }
  } else if (t < 3.4) {                                     // utensil back to the plate
    eatLookT = .8; const k = ease((t - 2.55) / .85), r = restPose(f);
    if (!e.back) e.back = { p: U.position.clone(), q: U.quaternion.clone() };
    U.position.lerpVectors(e.back.p, r.p, k); U.position.y += Math.sin(k * Math.PI) * .04; U.quaternion.copy(e.back.q).slerp(r.q, k);
  } else { const r = restPose(f); U.position.copy(r.p); U.quaternion.copy(r.q); if (Math.random() < .5) sound.clink && sound.clink(); nextBite(e, 2.2 + Math.random() * 3.2); }
}
const _dummy = new THREE.Object3D();
function nextBite(e, pause) {
  // chew, then the next bite (or put the utensil down for good when asked / when the plate is empty)
  e.bite = null; e.morsel = null; e.back = null; e.bitten = false; e.sipped = false; e.hand = false; e.drinkIt = false; e.phase = 'pause'; e.t = -pause;
  const f = e.f;
  if (e.stop || f.eat.left() === 0) { const stopNow = e.stop; eating = null; if (f.eat.left() === 0) finishFood(f); else if (stopNow) sub('', '放下了餐具，按 E 继续吃', 2.5); return; }
}


// ---------------- leaving the seat (Shift): walk the corridor, the vestibule doors, the vending machine, the boiler ----------------
let walk = null, doorsOpenK = 0;
const keys = {}, pad = { x: 0, y: 0, on: false };        // pad: the on-screen stick, -1…1
addEventListener('keydown', e => { if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return; keys[e.code] = true; if ((walk || plat) && /^(Arrow|Key[WASD])/.test(e.code)) { if (walk) walk.goal = null; e.preventDefault(); } });
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
const EYE_H = 1.62, WALK_V = 1.25;
function walkGeo() {
  const I = cur();
  const gF = gangInfo('gangF'), gB = gangInfo('gangB');
  const gangs = { gangF: { x: I.gang.front.x, z: I.gang.front.z, yaw: Math.PI / 2, zh: '← ' + gF.zh, hint: gF.hint }, gangB: { x: I.gang.back.x, z: I.gang.back.z, yaw: -Math.PI / 2, zh: gB.zh + ' →', hint: gB.hint } };
  // the gangways: through my end door, along the bellows, through the next car's door (only where there is a next car)
  const gr = [];
  if (gB.i !== null) { const x = I.X1, z = I.frontZ, za = Math.min(0, z), zb = Math.max(0, z); gr.push({ x0: x - .45, x1: x + .15, z0: z - .24, z1: z + .24 }, { x0: x + .05, x1: x + GW - .05, z0: za - .3, z1: zb + .3 }, { x0: x + GW - .15, x1: x + GW + .3, z0: -.24, z1: .24 }); }
  if (gF.i !== null) { const x = I.rearX, z = carApi(gF.i).frontZ, za = Math.min(0, z), zb = Math.max(0, z); gr.push({ x0: x - .15, x1: x + .45, z0: -.24, z1: .24 }, { x0: x - GW + .05, x1: x - .05, z0: za - .3, z1: zb + .3 }, { x0: x - GW - .3, x1: x - GW + .15, z0: z - .24, z1: z + .24 }); }
  if (I.cls === 'dining') {
    const K = I.KX, Z = I.PZ, o = dineOrder;
    return { cz: 0, diner: true, X0: I.X0, stand: new THREE.Vector3(I.counter.x, 0, I.counter.z),
      rects: [{ x0: I.X0 + .3, x1: K - .2, z0: -.42, z1: .42 }, { x0: K - .75, x1: K - .2, z0: -.42, z1: Z + .25 }, { x0: K - .75, x1: I.X1 - .3, z0: Z - .25, z1: Z + .25 }, ...gr],
      spots: { ...gangs, ...(I.vending ? { vend: { x: I.vendSpot.x, z: I.vendSpot.z, yaw: 0, zh: '售货机', hint: 'E 使用售货机' } } : {}),
        order: { x: I.counter.x, z: I.counter.z, yaw: -Math.PI / 2, zh: '吧台点菜', hint: o ? (o.dish ? `菜在 ${o.t.n} 号桌上` : '菜正在做——去你的桌子坐下等') : 'E 点菜' },
        ...(o ? { dine: { x: o.t.x - .6, z: o.t.sd * .36, yaw: o.t.sd > 0 ? Math.PI : 0, zh: `${o.t.n} 号桌`, hint: 'E 坐下用餐' } } : {}) } };
  }
  const c = I.corridor, cz = c.z, v = I.vest;
  const hw = I.cls === 'seat' ? .14 : I.cls === 'plac' ? .07 : .19;
  const xEnd = I.gang.back.x + .05;
  const stand = I.cls === 'seat' ? new THREE.Vector3(I.eye.x + .15, 0, cz) : new THREE.Vector3(clamp(I.doorStand.x, I.X0 + .3, xEnd), 0, cz);
  return {
    cz, stand, X0: I.X0,
    rects: [
      { x0: I.X0 + .25, x1: xEnd, z0: cz - hw, z1: cz + hw },                         // the corridor / aisle
      { x0: I.X0 - .45, x1: I.X0 + .45, z0: cz - .1, z1: cz + .1 },                   // through the end door
      { x0: v.xa + .95, x1: v.xb - .25, z0: -HW + .28, z1: HW - .28 },               // vestibule
      { x0: v.xa + .3, x1: v.xa + .95, z0: -HW + 1.12, z1: HW - .28 },               // by the gangway door (vending machine in the corner)
      ...gr,
    ],
    spots: {
      door: { x: v.xb - .78, z: -HW + .5, yaw: 0, zh: '车门口', hint: '车门窗外' },
      ...(I.vestWc ? { wc: { x: I.vestWc.x, z: I.vestWc.z, yaw: Math.PI, zh: '厕所 · 洗漱间', hint: 'E 去洗漱 / 上厕所' } } : {}),
      ...(I.wcX !== undefined ? { wc: { x: I.wcX, z: cz, yaw: 0, zh: '厕所 · 洗漱间', hint: 'E 去洗漱 / 上厕所' } } : {}),
      ...(I.titanPos ? { titan: { x: I.titanPos.x, z: cz, yaw: Math.PI, zh: '开水炉', hint: 'E 接开水' } } : {}),
      ...(I === interior ? { seat: { x: stand.x, z: stand.z, yaw: Math.atan2(-(I.eye.x - stand.x), -(I.eye.z - stand.z)), zh: '回座位', hint: 'E / Shift 坐下' } } : {}),
      ...gangs,
    }
  };
}
const inRect = (r, x, z) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
function walkable(x, z) { return walk.geo.rects.some(r => inRect(r, x, z)); }
function toggleWalk() {
  if (dine) { endDine(); return; }
  if (walk && visit) { const c = consist(); walk.home = true; passThrough(visit.idx > c.my ? 'gangB' : 'gangF'); sub('', `走回 ${carNo(c.my)} 号车厢的座位`, 2.5); return; }
  if (walk) { if (walk.dir < 0) return; const s = walk.geo.stand; if (Math.hypot(walk.pos.x - s.x, walk.pos.z - s.z) < .45) sitDown(); else walkGoTo('seat'); return; }
  if (!interior || view !== 'cabin' || (scn) || (ride && ride.sleep) || stage === 'boarding') { if (ride && ride.sleep) sub('', '睡觉中，先按 Z 起床', 2.5); return; }
  if (eating) stopEating(true);
  if (drink) { interior.tea.position.copy(drink.home); interior.tea.quaternion.copy(drink.q0); drink = null; }
  const geo = walkGeo(), s = geo.stand;
  const startYaw = -Math.PI / 2 + interior.baseYaw + look.yaw;
  walk = { k: 0, dir: 1, geo, pos: s.clone(), yaw: Math.atan2(-(geo.X0 - s.x), 0) * 0 + (s.x > (interior.X0 + interior.X1) / 2 ? Math.PI / 2 : -Math.PI / 2), pitch: -.05, startYaw, vel: new THREE.Vector2(), bob: 0, stepAcc: 0, goal: null, held: { L: null, R: null }, near: null };
  walk.mid = new THREE.Vector3(s.x, 0, (interior.eye.z + s.z) / 2);
  // taking an almost-empty tea glass along, to refill it at the boiler
  const tg = interior.tea;
  if (tg && tg.userData.level < .5 && interior.titanPos) { tg.userData.home = { p: tg.position.clone(), q: tg.quaternion.clone() }; walk.held.L = { obj: tg, k: 0, from: null }; }
  $('#walkUI').classList.add('on'); walkButtons(); layoutCars();
  sound.step(.6);
}
function sitDown() {
  if (!walk || walk.dir < 0) return;
  walk.dir = -1; walk.goal = null; walk.startYaw = -Math.PI / 2 + interior.baseYaw; look.yaw = 0; look.pitch = -.08; walk.pos.copy(walk.geo.stand); sound.step(.6);
  $('#walkUI').classList.remove('on'); $('#walkHint').classList.remove('on');
}
function finishSit() {
  const h = walk.held;
  if (h.L) { const tg = h.L.obj, home = tg.userData.home; moveTo(tg, interior.group, home.p, home.q, .6, .03, () => sound.clink && sound.clink()); }
  if (h.R) { const o = h.R.obj, n = foods.filter(f => f.kind === 'snack').length, p = snackSpot(n); moveTo(o, interior.group, p, faceMeQ(p), .6, .03, () => { addFood(o, 'snack'); sub('', `${(SNACKS.find(s => s.id === o.userData.snack) || {}).zh}放在桌上了，按 E 吃`, 3); }); }
  look.yaw = 0; look.pitch = -.08;
  if (interior.door) interior.doorOpenK = 0;
  walk = null; sound.setNoise(CAR(interior.cls).noise); layoutCars(false);
}
function walkGoTo(id) {
  if (!walk || walk.dir < 0) return;
  const sp = walk.geo.spots[id]; if (!sp) return;
  if (walk.geo.diner) {
    const K = cur().KX - .45, Z = cur().PZ, inP = z => z > .55, h = walk.pos, pts = [];
    if (inP(h.z)) { pts.push([h.x, Z]); if (!inP(sp.z)) pts.push([K, Z], [K, 0], [sp.x, 0]); else pts.push([sp.x, Z]); }
    else { pts.push([h.x, 0]); if (inP(sp.z)) pts.push([K, 0], [K, Z], [sp.x, Z]); else pts.push([sp.x, 0]); }
    pts.push([sp.x, sp.z]); walk.goal = { id, pts, yaw: sp.yaw }; return;
  }
  const cz = walk.geo.cz, X0 = walk.geo.X0, inV = x => x < X0 - .05, here = walk.pos, pts = [];
  if (!inV(here.x) && Math.abs(here.z - cz) > .05) pts.push([here.x, cz]);
  if (inV(here.x) !== inV(sp.x)) { if (inV(here.x)) pts.push([X0 - .45, cz], [X0 + .45, cz]); else pts.push([X0 + .45, cz], [X0 - .45, cz]); }
  if (!inV(sp.x)) pts.push([sp.x, cz]);
  pts.push([sp.x, sp.z]);
  walk.goal = { id, pts, yaw: sp.yaw };
}
function walkButtons() {
  const sp = walk.geo.spots;
  $('#walkBtns').innerHTML = Object.entries(sp).map(([k, v]) => `<button data-w="${k}">${v.zh}</button>`).join('');
  $('#walkBtns').querySelectorAll('button').forEach(b => b.onclick = () => { sound.init(); walkGoTo(b.dataset.w); });
}
function nearSpot() {
  let best = null, bd = .75;
  for (const [id, s] of Object.entries(walk.geo.spots)) { const d = Math.hypot(walk.pos.x - s.x, walk.pos.z - s.z); if (d < bd) { bd = d; best = id; } }
  return best;
}
function walkUse() {
  if (!walk || walk.k < 1 || walk.busy) return;
  const n = nearSpot();
  if (n === 'vend') openVending();
  else if (n === 'titan') useTitan();
  else if (n === 'wc') washUp();
  else if (n === 'gangF' || n === 'gangB') passThrough(n);
  else if (n === 'order') dinerOrder();
  else if (n === 'dine') sitDine();
  else if (n === 'seat') sitDown();
  else if (n === 'door' && canStepOut()) stepOut();
  else if (n === 'door') sub(doorsOpenK > .3 ? 'Стоянка поезда.' : 'Выход на остановках.', doorsOpenK > .3 ? '车门开着，这是停站时间——别走远，马上要开车了' : '车门锁着，停站时乘务员才会开门', 3.5);
}
// ---- touch: buttons for every key action, and a stick to walk with (shown on touch screens; hidden while the mouse is locked) ----
const TOUCH = navigator.maxTouchPoints > 0;
const TB = {
  m: ['🍽', '点餐', 'M'], t: ['🍵', '喝茶', 'T'], c: ['🧺', '收餐具', 'C'], shift: ['🚶', '起身走走', '⇧'], z: ['😴', '睡觉', 'Z'],
};
function touchCtx() {
  if (!(TOUCH || lastPT !== 'mouse') || ml.on) return '';
  if (!ride || !(stage === 'riding' || stage === 'arrived') || view !== 'cabin' || document.querySelector('dialog[open]') || $('#map').classList.contains('on')) return '';
  if (scn && (scn.cam || !scn.inside)) return '';
  if (plat) return 'plat|' + (plat.near ? 1 : 0) + (cig ? 1 : 0);
  if (walk) return walk.k >= 1 && walk.dir > 0 ? 'walk|' + (walk.hintS || '') : '';
  if (ride.sleep) return 'sleep';
  return 'seat|' + (eating ? 1 : 0) + (blindT > .5 ? 1 : 0) + (foods.some(f => f.eat.left() > 0) ? 1 : 0);
}
const tBtn = (k, i, zh, key, cls = '') => `<button data-k="${k}" class="${cls}"><i>${i}</i><span>${zh}</span>${key ? `<kbd>${key}</kbd>` : ''}</button>`;
let tSig = null;
function touchTick() {
  const c = touchCtx();
  if (c === tSig) return; tSig = c;
  const dock = $('#tDock'), [kind, arg = ''] = c.split('|');
  let html = '';
  if (kind === 'seat') {
    html = (arg[2] === '1' || arg[0] === '1' ? tBtn('e', arg[0] === '1' ? '✋' : '🥢', arg[0] === '1' ? '放下' : '吃', 'E') : '')
      + ['m', 't', 'c', 'shift'].map(k => tBtn(k, ...TB[k])).join('')
      + tBtn('k', '🪟', arg[1] === '1' ? '拉开窗帘' : '拉上窗帘', 'K') + tBtn('z', ...TB.z);
  } else if (kind === 'sleep') html = tBtn('z', '☀️', '起床', 'Z', 'big');
  else if (kind === 'walk') html = (arg ? tBtn('e', '👆', arg.replace(/^E( \/ Shift)? /, ''), 'E', 'big') : '') + tBtn('shift', '🪑', '回座位', '⇧');
  else if (kind === 'plat') html = (arg[0] === '1' ? tBtn('e', '🚪', '回到车上', 'E', 'big') : '') + tBtn('x', '🚬', arg[1] === '1' ? '掐灭' : '抽一根', 'X');
  dock.innerHTML = html; dock.classList.toggle('on', !!html);
  dock.querySelectorAll('button').forEach(b => b.onclick = () => act(b.dataset.k));
  const stick = kind === 'walk' || kind === 'plat';
  $('#tPad').classList.toggle('on', stick); if (!stick) padReset();
}
function padReset() { pad.x = pad.y = 0; pad.on = false; pad.id = null; $('#tKnob').style.transform = ''; }
{
  const P = $('#tPad'), R = 50;
  const moveTo = e => {
    const b = P.getBoundingClientRect(); let dx = e.clientX - (b.left + b.width / 2), dy = e.clientY - (b.top + b.height / 2);
    const d = Math.hypot(dx, dy); if (d > R) { dx *= R / d; dy *= R / d; }
    $('#tKnob').style.transform = `translate(${dx}px,${dy}px)`;
    const k = Math.min(1, d / R), dead = .14, g = k < dead ? 0 : (k - dead) / (1 - dead);
    pad.x = d ? dx / Math.max(d, 1e-6) * g : 0; pad.y = d ? dy / Math.max(d, 1e-6) * g : 0;
  };
  P.addEventListener('pointerdown', e => { e.preventDefault(); sound.init(); pad.on = true; pad.id = e.pointerId; try { P.setPointerCapture(e.pointerId); } catch (er) {} if (walk) walk.goal = null; moveTo(e); });
  P.addEventListener('pointermove', e => { if (pad.on && e.pointerId === pad.id) moveTo(e); });
  const up = e => { if (e.pointerId === pad.id) padReset(); };
  P.addEventListener('pointerup', up); P.addEventListener('pointercancel', up); P.addEventListener('lostpointercapture', up);
}
// ---- vending machine ----
function openVending() {
  const vm = cur().vending, dlg = $('#dlgMenu');
  vm.drawScreen('ВЫБЕРИТЕ', 'ТОВАР'); sound.tap();
  $('#mT').textContent = '自动售货机'; $('#mRu').textContent = 'Снеки · Напитки'; $('#mPts').textContent = fmtMoney(S.pts);
  $('#mNote').textContent = '用现金购买，拿到手里后回座位会放在桌上。' + (walk.held.R ? '（手里已经拿着东西，先放回座位）' : '');
  $('#mGrid').innerHTML = SNACKS.filter(s => !s.vendor).map(it => { const i = SNACKS.indexOf(it), poor = it.price > S.pts || !!walk.held.R; return `<button class="dish" data-i="${i}" ${poor ? 'disabled' : ''}><span class="p">${fmtMoney(it.price)}</span><span class="e">${it.e}</span><div class="zh">${it.zh}</div><div class="ru">${it.ru}</div><div class="d">${it.d}</div></button>`; }).join('');
  $('#mNo').textContent = '不买了';
  const done = () => { dlg.onclose = null; dlg.oncancel = null; if (dlg.open) dlg.close(); $('#mNo').textContent = '不用了，谢谢'; };
  $('#mGrid').querySelectorAll('.dish').forEach(b => b.onclick = () => { const it = SNACKS[+b.dataset.i]; if (it.price > S.pts) return; done(); vendBuy(it); });
  $('#mNo').onclick = done; dlg.oncancel = e => { e.preventDefault(); done(); };
  dlg.showModal();
}
function vendBuy(it) {
  const vm = cur().vending, slot = vm.slots.find(s => s.id === it.id) || vm.slots[0];
  spend(it.price, `${it.zh} ${fmtMoney(-it.price)}`); vm.drawScreen('ОПЛАЧЕНО', fmtMoney(it.price)); sound.beep(true);
  walk.busy = true;
  setTimeout(() => {   // the coil turns, the item tips off the shelf and drops into the tray
    if (!walk) return; sound.vend();
    const drop = slot.obj.clone(); slot.obj.visible = false; slot.obj.parent.add(drop);
    const p0 = drop.position.clone(), p1 = new THREE.Vector3(vm.bin.x, vm.bin.y - .08, slot.z);
    const t0 = performance.now() + 900; let t = 0; const fall = () => { t = Math.max(0, (performance.now() - t0) / 1000); const k = Math.min(1, t / .5); if (k < .45) drop.position.x = p0.x + .08 * (k / .45); else { drop.position.y = p0.y - (p0.y - p1.y) * ((k - .45) / .55) ** 2; drop.rotation.z += .12; } if (k < 1) requestAnimationFrame(fall); else setTimeout(() => { drop.removeFromParent(); slot.obj.visible = true; }, 600); }; setTimeout(fall, 900);
    setTimeout(() => {
      if (!walk) return; vm.drawScreen('СПАСИБО!', 'ЗАБЕРИТЕ ТОВАР');
      const o = makeSnack(it.id); o.position.copy(cur().group.worldToLocal(vm.group.localToWorld(vm.bin.clone()))); cur().group.add(o);
      walk.held.R = { obj: o, k: 0, from: o.position.clone() }; walk.busy = false; sound.wrapper();
      sub('', `拿到了${it.zh}` + (it.needsWater ? '——去开水炉接热水' : '，回座位就能吃'), 3.5);
      setTimeout(() => vm.drawScreen('ВЫБЕРИТЕ', 'ТОВАР'), 4000);
    }, 2300);
  }, 500);
}
// ---- the boiler: refill the tea glass, pour water into instant noodles ----
const steam = [];
function steamPuff(at) {
  if (!steam.length) { const c = T.canvas(64, 64), x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 30); g.addColorStop(0, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); const tex = new THREE.CanvasTexture(c); for (let i = 0; i < 8; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 })); s.userData.t = 9; interiorRoot.add(s); steam.push(s); } }
  const s = steam.find(s => s.userData.t > 1.6) || steam[0]; s.userData.t = 0; s.userData.p = at.clone(); s.position.copy(at);
}
function steamTick(dt) { for (const s of steam) { const t = s.userData.t += dt; if (t > 1.6) { s.material.opacity = 0; continue; } s.position.copy(s.userData.p).add(_v1.set(Math.sin(t * 3) * .01, t * .12, 0)); s.scale.setScalar(.04 + t * .07); s.material.opacity = .35 * (1 - t / 1.6); } }
function useTitan() {
  const I = cur(), h = walk.held, tap = I.group.localToWorld(I.titanTap ? I.titanTap.clone() : I.titanPos.clone().add(_v1.set(-.26, 1.27, 0)));
  if (h.R && h.R.obj.userData.snack === 'noodles' && !h.R.obj.userData.wet) {
    walk.busy = true; sound.pour(3); sub('', '往泡面里加开水……', 3);
    let n = 0; const iv = setInterval(() => { steamPuff(tap); if (++n > 10) { clearInterval(iv); } }, 280);
    setTimeout(() => { if (!walk) return; h.R.obj.userData.addWater(); h.R.obj.userData.readyAt = performance.now() + 180000 / xs(); walk.busy = false; sub('', '盖上盖子，泡 3 分钟就能吃了', 4); }, 3000);
    return;
  }
  if (!h.L) { sub('', interior.tea && interior.tea.userData.level >= .5 ? '杯子里还有茶。喝到一半以下再起身，会顺手带上杯子来续水' : '杯子留在座位上了', 4); return; }
  const tg = h.L.obj; if (tg.userData.level > .95) { sub('', '杯子已经满了', 2); return; }
  walk.busy = true; sound.pour(3.2); sub('Кипяток', '接开水续茶……', 3);
  const L0 = tg.userData.level, t0 = performance.now(); let t = 0;
  const fill = () => { t = (performance.now() - t0) / 1000; tg.userData.setLevel(L0 + (1 - L0) * Math.min(1, t / 3)); if (Math.random() < .2) steamPuff(tap); if (t < 3 && walk) requestAnimationFrame(fill); else if (walk) { walk.busy = false; sub('', '续好了一杯热茶', 2.5); } };
  fill();
}
// ---------------- the rest of the train: through the gangways to the other cars; the restaurant car in the middle ----------------
let visit = null, dine = null, dineOrder = null;
const carCache = new Map();
const cur = () => (visit ? visit.api : interior);
function consist() {
  const c = (train && train.userData.consist) || { n: 8, my: 2, first: 0 };
  let diner = Math.round((c.first + c.n - 1) / 2); if (diner === c.my) diner++;
  return { ...c, diner };
}
const carNo = i => i + (consist().first ? 0 : 1);
function gangInfo(which) {        // gangF: the vestibule end (toward the rear), gangB: the far end (toward the front)
  const c = consist(), i = (visit ? visit.idx : c.my) + (which === 'gangF' ? 1 : -1);
  if (i > c.n - 1) return { i: null, zh: '车尾', hint: '这是最后一节车厢' };
  if (i < c.first) return { i: null, zh: '车头', hint: c.first ? '前面是机车，过不去' : '前面是司机室，过不去' };
  const nm = i === c.diner ? '餐车' : `${carNo(i)} 号车厢`;
  return { i, zh: nm, hint: `E 穿过连接处去${nm}` + (i === c.my ? '（你的座位）' : '') };
}
function carApi(i) {
  const c = consist(); if (i === c.my) return interior;
  if (!carCache.has(i)) {
    const api = i === c.diner ? buildDiner() : buildInterior(interior.cls, { guest: true });
    api.group.visible = false;
    api.group.traverse(o => { if (o.isMesh && o.material && 'envMapIntensity' in o.material) o.material.envMapIntensity = o.material.metalness > .5 ? .6 : .32; });
    interiorRoot.add(api.group); carCache.set(i, api);
  }
  return carCache.get(i);
}
// the cars on both sides stand behind their gangways while I'm up and walking (lit only by their windows: their lamps stay off
// so the light count — and every shader — stays the same); stepping past the far door makes that car the current one
function carLights(api, on) { api.group.traverse(o => { if (o.isPointLight) o.visible = on; }); }
function neighbour(sd) {
  const gi = gangInfo(sd === 'F' ? 'gangB' : 'gangF'); if (gi.i === null) return null;
  const api = carApi(gi.i), c = cur();
  return { i: gi.i, api, off: sd === 'F' ? c.X1 + GW - api.rearX : c.rearX - GW - api.X1 };
}
function layoutCars(show = true) {
  const c = cur(), keep = new Set([c.group]);
  c.group.position.x = 0; c.group.visible = true; carLights(c, true);
  if (walk) { walk.nbF = walk.nbR = null; }
  if (show && walk) for (const sd of ['F', 'R']) { const n = neighbour(sd); if (!n) continue; n.api.group.position.x = n.off; n.api.group.visible = true; carLights(n.api, false); keep.add(n.api.group); walk['nb' + sd] = n; }
  for (const a of [dine ? dine.home : interior, ...carCache.values()]) if (a && !keep.has(a.group)) { a.group.visible = false; a.group.position.x = 0; }
  // every front gangway is closed at its far end unless the car behind it is on show
  for (const a of [interior, dine && dine.home, ...carCache.values()]) { const cp = a && a.endDoors && a.endDoors.front && a.endDoors.front.cap; if (cp) cp.visible = true; }
  if (walk) { const cp = c.endDoors && c.endDoors.front && c.endDoors.front.cap; if (cp && walk.nbF) cp.visible = false; if (walk.nbR) { const q = walk.nbR.api.endDoors.front.cap; if (q) q.visible = false; } }
}
function crossTo(n) {
  const W = walk, c = consist();
  for (const sd of ['L', 'R']) if (W.held[sd]) n.api.group.attach(W.held[sd].obj);
  W.pos.x -= n.off; if (W.goal) W.goal.pts.forEach(p => { p[0] -= n.off; });
  visit = n.i === c.my ? null : { idx: n.i, api: n.api };
  layoutCars(); W.geo = walkGeo(); W.inV = undefined; W.hintS = null; W.near = null; walkButtons();
  walkers.forEach(w => w.p.root.visible = !visit);
  if (n.i === c.diner) sub('Вагон-ресторан', '餐车：走到吧台按 E 点菜，做好了坐下吃', 4);
  else sub('', `${carNo(n.i)} 号车厢` + (visit ? '' : ' · 你的车厢'), 2.5);
}
// E at a gangway door (or Shift from another car): walk up to the door, through the bellows, into the next car
function passThrough(which) {
  const gi = gangInfo(which);
  if (gi.i === null) { sub('', gi.hint, 2.5); if (walk) walk.home = false; return; }
  if (!walk || walk.busy) return;
  walkGoTo(which); if (!walk.goal) return;
  const I = cur(), pts = walk.goal.pts;
  if (which === 'gangB') { const x = I.X1, z = I.frontZ; pts.push([x + .25, z], [x + GW - .25, 0], [x + GW + .7, 0]); }
  else { const x = I.rearX, z = carApi(gi.i).frontZ; pts.push([x - .25, 0], [x - GW + .25, z], [x - GW - .7, z]); }
  walk.goal.id = 'pass'; walk.goal.yaw = undefined;
}
function resetCars() {
  if (dine) { interior = dine.home; foods.length = 0; foods.push(...dine.saved); eating = null; dine = null; }
  if (visit && walk) { walk = null; $('#walkUI').classList.remove('on'); $('#walkHint').classList.remove('on'); }
  visit = null; dineOrder = null;
  for (const a of carCache.values()) interiorRoot.remove(a.group);
  carCache.clear();
  if (interior) { interior.group.visible = true; interior.group.position.x = 0; carLights(interior, true); }
  walkers.forEach(w => w.p.root.visible = true);
}
// ---- the restaurant car: order at the bar, the cook makes it, eat it at your table ----
function dinerOrder() {
  const D = visit && visit.api.cls === 'dining' ? visit.api : null; if (!D) return;
  const o = dineOrder;
  if (o) { sub('', o.dish ? `${o.it.zh}在 ${o.t.n} 号桌上` : `厨师正在做${o.it.zh}，稍等`, 3); return; }
  const h = (clockMin() / 60) % 24, k = h >= 5 && h < 11 ? 'breakfast' : h >= 11 && h < 16.5 ? 'lunch' : 'dinner';
  if (walk) walk.busy = true;
  const hi = 'Добро пожаловать! Что будете заказывать?'; bubble(D.wait, hi, 3); if (S.tts) say(hi);
  openMenu(k, false, '餐车现做：点好以后厨师开始做，大约一刻钟（游戏里），服务员端到你的桌上。').then(it => {
    if (walk) walk.busy = false;
    if (!it) { bubble(D.wait, 'Хорошо, подходите ещё!', 2); return; }
    const t = (dine && dine.t) || D.tables.filter(t => !t.busy).sort((a, b) => b.x - a.x)[0];
    t.busy = true; dineOrder = { it, t, D, ready: performance.now() + 14000, dish: null };
    D.cooking = true; sound.sizzle(4);
    const s = 'Сейчас приготовим, присаживайтесь!'; bubble(D.wait, s, 3); if (S.tts) say(s);
    sub(s, dine ? `点了${it.zh}，厨师开始做了` : `点了${it.zh}。厨师开始做了——去 ${t.n} 号桌坐下（${t.sd < 0 ? '左' : '右'}手边靠窗）`, 5);
    if (walk) { walk.geo = walkGeo(); walkButtons(); }
  });
}
function dinerTick(dt) {
  const o = dineOrder; if (!o || o.dish) return;
  const D = o.D;
  if (Math.random() < dt * 2) steamPuff(D.group.localToWorld(new THREE.Vector3(5.7, 1.0, -HW + .38)));
  if (Math.random() < dt * .3 && visit && visit.api === D) sound.sizzle(2);
  if (performance.now() < o.ready) return;
  D.cooking = false;
  const dish = makeDish(o.it.dish); dish.userData.zh = o.it.zh; o.dish = dish;
  dish.position.set(o.t.x - .14, .76, o.t.z); dish.quaternion.setFromAxisAngle(YAX, -Math.PI / 2); D.group.add(dish);
  dish.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  if (visit && visit.api === D) { sound.clink(); bubble(D.wait, 'Приятного аппетита!', 2.5); }
  if (dine && dine.t === o.t) { addFood(dish, 'meal'); sub('Приятного аппетита!', `${o.it.zh}端上来了，按 E 开始吃`, 4); }
  else sub('', `${o.it.zh}做好了，服务员端到了餐车 ${o.t.n} 号桌`, 4);
  if (walk && visit && visit.api === D) { walk.geo = walkGeo(); walkButtons(); }
}
function sitDine() {
  const o = dineOrder; if (!walk || !o || walk.busy) return;
  walk.busy = true; fade(true); sound.step(.6);
  setTimeout(() => {
    if (!walk) { fade(false); return; }
    const home = interior, D = o.D, t = o.t, held = walk.held;
    if (held.L) { const tg = held.L.obj, hm = tg.userData.home; home.group.attach(tg); tg.position.copy(hm.p); tg.quaternion.copy(hm.q); }
    const carry = held.R ? held.R.obj : null;
    walk = null; $('#walkUI').classList.remove('on'); $('#walkHint').classList.remove('on'); layoutCars(false);
    const lapD = new THREE.Object3D(); lapD.position.set(t.x - .04, .76, t.z); D.group.add(lapD);
    // while I sit here, "my seat" is this table: the seat camera, the table and the eating all work as at home
    const proxy = Object.assign(Object.create(home), { group: D.group, eye: new THREE.Vector3(t.x - .52, 1.16, t.z), baseYaw: 0, table: new THREE.Vector3(t.x - .2, .76, t.z - t.sd * .2), laptop: { group: lapD, setOpen() {}, update() {} }, tea: null, door: null, snack: new THREE.Group() });
    dine = { home, D, t, saved: foods.splice(0), lapD };
    interior = proxy; eating = null;
    look.yaw = 0; look.pitch = -.2;
    if (carry) { const p = snackSpot(0); D.group.attach(carry); carry.position.copy(p); carry.quaternion.copy(faceMeQ(p)); addFood(carry, 'snack'); }
    if (o.dish) addFood(o.dish, 'meal');
    sound.setNoise(CAR(home.cls).noise * .8);
    fade(false);
    sub('', o.dish ? `${o.it.zh}在桌上了。按 E 吃 · Shift 起身` : '坐下了，菜马上就来 · Shift 起身', 4);
  }, 450);
}
function endDine() {
  const { home, D, t, saved, lapD } = dine;
  if (eating) stopEating(true);
  const keep = foods.filter(f => f.kind === 'snack' && f.eat.left() > 0), o = dineOrder;
  for (const f of foods.splice(0)) { for (const u of [f.utensil, f.knife]) if (u && u.parent) u.parent.remove(u); if (!keep.includes(f) && f.obj.parent) f.obj.parent.remove(f.obj); }
  D.group.remove(lapD);
  interior = home; foods.push(...saved); dine = null; eating = null;
  if (o && o.dish) { t.busy = false; dineOrder = null; }                 // eaten (or left): the waitress clears the table
  for (const f of keep) { const p = snackSpot(foods.filter(x => x.kind === 'snack').length); home.group.attach(f.obj); f.obj.position.copy(p); f.obj.quaternion.copy(faceMeQ(p)); addFood(f.obj, 'snack'); }
  walk = { k: 1, dir: 1, geo: null, pos: new THREE.Vector3(t.x - .6, 0, t.sd * .3), yaw: -Math.PI / 2, pitch: -.05, startYaw: -Math.PI / 2, vel: new THREE.Vector2(), bob: 0, stepAcc: 0, goal: null, held: { L: null, R: null }, near: null };
  walk.geo = walkGeo(); walk.mid = walk.pos.clone();
  $('#walkUI').classList.add('on'); walkButtons(); layoutCars(); sound.step(.6);
  sub('', o && o.dish ? '吃好了，起身。Shift 走回自己的座位' : '起身了。菜做好了会端到桌上', 3);
}
// ---------------- babushkas on the platform at some stops: pirozhki, potatoes, dried fish, ice cream ----------------
let vendor = null;
const hasVendor = st => hash01((st.id || st.name) + '·v') < .55;
// what sells on this platform: a kiosk where the stop is long (big stations), a babushka at some others, a trolley on the Chinese side
const vendorKind = h => !h || doorsOpenK <= .2 ? null : isCnStation(h.pt.st) ? (hasVendor(h.pt.st) || h.pt.dwell >= 600 ? 'cart' : null) : h.pt.dwell >= 600 ? 'kiosk' : hasVendor(h.pt.st) ? 'babushka' : null;
function vendorTick() {
  const h = ride && stage === 'riding' ? stopNow() : null, want = vendorKind(h);
  if (vendor && vendor.kind !== want) { scene.remove(vendor.g); vendor = null; }
  if (want && !vendor) vendor = want === 'kiosk' ? buildKiosk() : want === 'cart' ? buildCart() : buildStall();
}
function buildStall() {
  const g = new THREE.Group(), x = PLAT_DOOR.x + 4.4, z = -4.4, ry = -.45; g.position.set(x, PLAT_Y, z); g.rotation.y = ry; scene.add(g);
  const M = (c, r = .7, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
  const bx = (w, h, d, m, px, py, pz) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(px, py, pz); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  const winter = season === 'winter';
  const woman = makePerson({ female: true, coat: winter ? '#4a3b52' : '#6b4f3a', hair: '#bdb6ae' }); woman.pose('stand', 0); g.add(woman.root);
  // headscarf over the head
  const head = woman.root.getObjectByName ? null : null; void head;
  // folding table with a checked oilcloth
  const cloth = T.canvas(128, 128), cx = cloth.getContext('2d'); for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { cx.fillStyle = (i + j) % 2 ? '#c8102e' : '#f4efe4'; cx.fillRect(i * 16, j * 16, 16, 16); }
  const ct = new THREE.CanvasTexture(cloth); ct.colorSpace = THREE.SRGBColorSpace;
  bx(.9, .03, .55, new THREE.MeshStandardMaterial({ map: ct, roughness: .5 }), 0, .74, .55);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(.025, .74, .025, M('#8a8f94', .4, .7), sx * .4, .37, .55 + sz * .24);
  // a basket of pirozhki under a towel, a bucket of potatoes, dried fish on a string, an ice-cream box
  const bas = new THREE.Mesh(new THREE.CylinderGeometry(.17, .13, .12, 18), M('#a07a45', .9)); bas.position.set(-.22, .82, .5); g.add(bas);
  for (let i = 0; i < 7; i++) { const p = new THREE.Mesh(new THREE.SphereGeometry(.04, 12, 8), M('#d9963e', .6)); p.scale.set(1.2, .55, .8); p.position.set(-.22 + Math.cos(i) * .08, .89, .5 + Math.sin(i) * .07); g.add(p); }
  const tw = new THREE.Mesh(new THREE.PlaneGeometry(.2, .14), M('#f1ece0', .9)); tw.rotation.x = -1.2; tw.position.set(-.3, .91, .44); g.add(tw);
  const bk = new THREE.Mesh(new THREE.CylinderGeometry(.11, .09, .16, 18), M('#3d6b8a', .4, .5)); bk.position.set(.12, .835, .58); g.add(bk);
  for (let i = 0; i < 5; i++) { const k = new THREE.Mesh(new THREE.SphereGeometry(.035, 10, 8), M('#e9d38a', .6)); k.position.set(.12 + Math.cos(i * 1.3) * .05, .925, .58 + Math.sin(i * 1.3) * .05); g.add(k); }
  const ice = bx(.24, .14, .18, M('#e8eef4', .4), .32, .83, .45); void ice;
  for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.SphereGeometry(.06, 12, 8), M('#a98a52', .45, .25)); f.scale.set(.45, 1.6, .25); f.position.set(-.3 + i * .2, 1.05, .82); g.add(f); }
  bx(.9, .006, .006, M('#555'), 0, 1.16, .82);
  for (const sx of [-1, 1]) bx(.02, 1.16, .02, M('#8a8f94', .4, .7), sx * .45, .58, .82);
  // her little stool and a thermos
  bx(.3, .3, .3, M('#3a5a3a', .6), .45, .15, -.15);
  const th = new THREE.Mesh(new THREE.CylinderGeometry(.045, .045, .28, 14), M('#7a1f1f', .4, .4)); th.position.set(.38, .89, .62); g.add(th);
  const front = new THREE.Vector3(0, 0, 1.25).applyAxisAngle(YAX, ry).add(new THREE.Vector3(x, 0, z));
  return { g, woman, front, kind: 'babushka' };
}
// a platform kiosk (big stations, long stops): a shop booth with a lit sign and the seller behind the counter
function buildKiosk() {
  const g = new THREE.Group(), x = PLAT_DOOR.x + 4.4, z = -4.4, ry = -.45; g.position.set(x, PLAT_Y, z); g.rotation.y = ry; scene.add(g);
  const M = (c, r = .7, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
  const bx = (w, h, d, m, px, py, pz) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(px, py, pz); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  const body = M('#2b5d8a', .6);
  bx(2.5, 2.3, .06, body, 0, 1.15, -.7); for (const sx of [-1, 1]) bx(.06, 2.3, 1.46, body, sx * 1.22, 1.15, 0);
  bx(2.5, 1.0, .06, body, 0, .5, .7); bx(2.8, .12, 1.9, M('#c8102e', .6), 0, 2.36, 0); bx(2.6, .06, .6, M('#9a6a3c', .5), 0, 1.03, .78);
  const woman = makePerson({ female: true, coat: '#3a5a8a', hair: '#6a4a30' }); woman.pose('stand', 0); woman.root.position.set(0, 0, -.1); g.add(woman.root);
  for (let i = 0; i < 9; i++) { const c = ['#c8102e', '#e8b400', '#2f7a3a', '#f3efe6', '#1d6fb8'][i % 5]; bx(.14, .2 + (i % 3) * .06, .08, M(c, .5), -1 + i * .25, 1.17 + (i % 3) * .03, .8); }
  const cv = T.canvas(512, 96), cx = cv.getContext('2d'); cx.fillStyle = '#c8102e'; cx.fillRect(0, 0, 512, 96); cx.fillStyle = '#fff'; cx.textAlign = 'center'; cx.font = '700 44px Arial'; cx.fillText('ПРОДУКТЫ', 256, 46); cx.font = '600 30px "PingFang SC", Arial'; cx.fillText('小卖部 · 水 · 零食 · 日用品', 256, 84);
  const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace;
  const sg = new THREE.Mesh(new THREE.PlaneGeometry(2.4, .45), new THREE.MeshStandardMaterial({ map: tx, emissive: '#ffffff', emissiveMap: tx, emissiveIntensity: .6 })); sg.position.set(0, 1.98, .74); g.add(sg);
  const front = new THREE.Vector3(0, 0, 2.0).applyAxisAngle(YAX, ry).add(new THREE.Vector3(x, 0, z));
  return { g, woman, front, kind: 'kiosk' };
}
// the Chinese-side platform trolley: a white cart with red lettering
function buildCart() {
  const g = new THREE.Group(), x = PLAT_DOOR.x + 4.4, z = -4.4, ry = -.45; g.position.set(x, PLAT_Y, z); g.rotation.y = ry; scene.add(g);
  const M = (c, r = .7, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
  const bx = (w, h, d, m, px, py, pz) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(px, py, pz); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  bx(1.5, .7, .7, M('#f1f1ee', .5), 0, .75, .55); bx(1.56, .05, .76, M('#8a8f94', .4, .6), 0, 1.12, .55);
  for (const sx of [-.6, .6]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(.1, .1, .05, 14), M('#222', .8)); w.rotation.z = Math.PI / 2; w.position.set(sx, .1, .55); g.add(w); }
  for (let i = 0; i < 8; i++) bx(.12, .18 + (i % 3) * .05, .09, M(['#c8102e', '#e8b400', '#2f7a3a', '#1d6fb8'][i % 4], .5), -.6 + i * .17, 1.24, .55);
  const cv = T.canvas(256, 64), cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, 256, 64); cx.fillStyle = '#c8102e'; cx.textAlign = 'center'; cx.font = '700 28px "PingFang SC", Arial'; cx.fillText('啤酒饮料矿泉水', 128, 40);
  const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; const sg = new THREE.Mesh(new THREE.PlaneGeometry(1.4, .35), new THREE.MeshStandardMaterial({ map: tx })); sg.position.set(0, .8, .91); g.add(sg);
  const woman = makePerson({ female: true, coat: '#31507a', hair: '#1d1a18' }); woman.pose('stand', 0); woman.root.position.set(0, 0, -.2); g.add(woman.root);
  const front = new THREE.Vector3(0, 0, 1.55).applyAxisAngle(YAX, ry).add(new THREE.Vector3(x, 0, z));
  return { g, woman, front, kind: 'cart' };
}
// ---------------- goods: the shops (hall kiosk, platform kiosk / babushka / trolley) and the bag (S.inv = { id: count }) ----------------
const LOST_LUGGAGE = false;     // true: when the train leaves without you, half of what is in the bag (souvenirs excepted) rides on with the suitcase
const invAdd = (id, n = 1) => { const g = GOOD[id]; if (!g || invLoad(S.inv) + g.w * n > INV_CAP) return false; S.inv[id] = (S.inv[id] || 0) + n; save(); return true; };
const invTake = id => { if (!(S.inv[id] > 0)) return false; if (--S.inv[id] <= 0) delete S.inv[id]; save(); return true; };
const goodCard = (g, badge, free, dis, extra = '') => `<button class="dish" data-id="${g.id}" ${dis ? 'disabled' : ''}>${badge ? `<span class="p ${free ? 'free' : ''}">${badge}</span>` : ''}<span class="e">${g.e}</span><div class="zh">${g.zh}</div><div class="ru">${g.ru}</div><div class="d">${g.d}${extra}</div></button>`;
// the shared grid dialog (#dlgMenu): o = { t, ru, no, note(), html(), pick(id, done, paint), end?() }
function openGrid(o) {
  const dlg = $('#dlgMenu');
  const paint = () => { $('#mT').textContent = o.t; $('#mRu').textContent = o.ru; $('#mPts').textContent = fmtMoney(S.pts); $('#mNote').textContent = o.note(); $('#mGrid').innerHTML = o.html(); $('#mGrid').querySelectorAll('.dish').forEach(b => b.onclick = () => o.pick(b.dataset.id, done, paint)); };
  const done = () => { dlg.onclose = null; dlg.oncancel = null; if (dlg.open) dlg.close(); $('#mNo').textContent = '不用了，谢谢'; $('#dlgMenu .foot span').textContent = 'Вагон-ресторан · 餐车'; o.end && o.end(); };
  $('#mNo').textContent = o.no; $('#dlgMenu .foot span').textContent = o.foot || ''; $('#mNo').onclick = done; dlg.oncancel = e => { e.preventDefault(); done(); };
  paint(); dlg.showModal();
}
// a tiny tag on goods that fix a low meter
const needTag = g => {
  const tag = t => ` <b style="color:#ffb454">· ${t}</b>`, n = ride && ride.needs && needsOn() ? ride.needs : null, p = S.phone;
  if (n && g.use === 'kit' && needsLv(n.clean)) return tag('你缺这个（清洁）');
  if (n && g.cat === 'food' && g.use === 'snack' && needsLv(n.food)) return tag('你缺这个（饮食）');
  if (n && n.ache && g.use === 'med' && g.med !== 'motion' && g.med !== 'bandaid') return tag('你头疼，缺这个');
  if (phoneOn() && g.use === 'sim' && (!p.sim || Date.now() > p.sim.exp || p.sim.gb <= 0)) return tag('你没有可用的 SIM 卡');
  if (phoneOn() && g.use === 'pbank' && p.pb == null && p.bat < 40) return tag('手机电量低');
  if (g.use === 'amen' && g.amen === 'warm' && season === 'winter' && !(S.amen || {}).warm) return tag('冬天夜里冷');
  return '';
};
// st: the station (region -> prices & specialties), kind: 'kiosk' | 'babushka' | 'cart', who: the seller on the platform (speaks)
function openShop(st, kind, who) {
  if (!st) return;
  const shelf = shelfFor(st, kind);
  const I = { kiosk: ['车站小卖部', 'Киоск · Всё в дорогу', '水、零食、洗漱用品、旧书……买了放进行李包，上车慢慢用。'], babushka: ['站台上的大妈', 'Домашняя еда в дорогу', '自家做的，带上车慢慢吃。买好了回车门口按 E 上车。'], cart: ['列车小推车', '啤酒饮料矿泉水', '车上卖得贵一点，胜在方便。'] }[kind];
  if (who && who.woman) { const hi = kind === 'babushka' ? ['Пирожки горячие! С капустой, с картошкой!', 'Сынок, покушай в дорогу!', 'Вобла, картошечка, пломбир!'][(Math.random() * 3) | 0] : kind === 'kiosk' ? 'Здравствуйте! Что вам?' : '啤酒饮料矿泉水，花生瓜子八宝粥'; bubble(who.woman, hi, 3); if (S.tts && kind !== 'cart') say(hi); }
  openGrid({
    t: I[0], ru: I[1], no: '不买了',
    note: () => `${I[2]} · 行李 ${invLoad(S.inv)}/${INV_CAP}${invLoad(S.inv) >= INV_CAP ? '（装不下了，按 B 用掉一些）' : ''}`,
    html: () => shelf.map(({ g, price }) => goodCard(g, fmtMoney(price), false, price > S.pts || invLoad(S.inv) + g.w > INV_CAP, ((g.reg || []).includes(st.region) ? ' · 本地特产' : '') + (S.inv[g.id] ? ` · 包里 ×${S.inv[g.id]}` : '') + needTag(g))).join(''),
    pick: (id, done, paint) => {
      const it = shelf.find(x => x.g.id === id); if (!it || it.price > S.pts) return;
      if (it.g.use === 'sim') {
        const old = S.phone.sim && Date.now() < S.phone.sim.exp && S.phone.sim.gb > 0 && S.phone.sim.op !== it.g.op;
        askBox(`办理 <b>${it.g.zh}</b>（${fmtMoney(it.price)}）需要出示护照登记。${old ? '<br>换卡后旧卡作废。' : ''}`, '出示护照', '算了').then(y => {
          if (!y || it.price > S.pts) return; const sm = S.phone.sim, same = sm && sm.op === it.g.op && Date.now() < sm.exp;
          S.phone.sim = { op: it.g.op, gb: (same ? sm.gb : 0) + it.g.gb, exp: Math.max(same ? sm.exp : 0, Date.now()) + it.g.days * 864e5 }; save();
          spend(it.price, `${it.g.zh} ${fmtMoney(-it.price)}`); sound.wrapper(); sub('', `SIM 卡办好了：${it.g.gb} GB，${it.g.days} 天有效${same ? '（已和原来的卡叠加）' : ''}`, 4); paint();
        }); return;
      }
      if (!invAdd(id)) return;
      spend(it.price, `${it.g.zh} ${fmtMoney(-it.price)}`); sound.wrapper();
      if ((plat || hall) && canQuick(it.g)) askBox(`买好了。现在就${it.g.eat === 'drink' ? '喝' : '吃'}「${it.g.zh}」，还是先放进行李？`, it.g.eat === 'drink' ? '现在喝' : '现在吃', '放进行李').then(y => { if (y && S.inv[id] > 0) quickEat(id); paint(); });
      if (who && who.woman && kind !== 'cart') { const t = kind === 'babushka' ? 'Спасибо! Кушай на здоровье!' : 'Спасибо!'; bubble(who.woman, t, 2.5); if (S.tts) say(t); }
      paint();
    }
  });
}
function openStall() { if (!vendor || !plat) return; openShop(plat.st, vendor.kind, vendor); }
// ---- the bag: B ----
const lugWhere = () => !ride || !interior || !interior.lugSpots ? '' : ride.lug === 'rack' ? '行李箱在行李架上' : ride.lug === 'under' ? '行李箱在座位下' : '行李箱还在过道（按 L 放好）';
function tableBlock() {
  if (!ride || stage !== 'riding' || !interior) return '上了车才能拿出来吃——上车后坐回座位再按 B';
  if (plat) return '先回到车上、回到自己的座位，再拿出来吃';
  if (walk || visit || dine) return '回到自己的座位再拿（Shift 走回座位）';
  if (ride.sleep) return '先按 Z 起床';
  if (scn && (scn.cam || !scn.inside)) return '现在不方便拿东西';
  if (foods.filter(f => f.kind === 'snack').length >= 6) return '桌上放不下了，先吃点再拿';
  return null;
}
function putSnack(id) {
  const o = makeSnack(id), p = snackSpot(foods.filter(f => f.kind === 'snack').length), grp = interior.group;
  grp.add(o); o.position.copy(p).y += .22; o.quaternion.copy(faceMeQ(p)); sound.wrapper();
  moveTo(o, grp, p, faceMeQ(p), .5, .03, () => { if (interior && interior.group === grp) addFood(o, 'snack'); });
  const g = GOOD[id];
  sub('', `${g.zh}放到桌上了，按 E 吃` + (g.needsWater ? '（先去开水炉接热水）' : ''), 4);
  if (g.reg && !S.tasted[id]) { S.tasted[id] = 1; save(); award(3 * PTS_X, `尝鲜：${g.zh}`); }
  const cnLine = ride.route.line.cn;   // alcohol in a Russian car is not allowed; beer is fine on the Chinese side
  if (g.cat === 'alc' && !(cnLine && /beer|pivo/.test(id)) && Math.random() < .25) setTimeout(() => {
    if (!ride) return; const fine = Math.min(10 * PTS_X, Math.floor(S.pts));
    sub('Распивать в вагоне запрещено!', `乘务员走了过来：车厢里禁止喝酒——罚款 ${fmtMoney(fine)}`, 5); sound.knock && sound.knock(); if (fine) spend(fine);
  }, 7000);
}
// on the platform / in the station hall: a drink or a hand-held snack is consumed on the spot (no table); hot-water noodles and spoon food wait for the train
const canQuick = g => g.use === 'snack' && !g.needsWater && g.eat !== 'spoon';
function quickEat(id) {
  const g = GOOD[id], loc = plat ? '站台上' : '候车厅里', dr = g.eat === 'drink';
  if (g.needsWater) { sub('', `${g.zh}要用开水泡——回到车上，去开水炉接热水再吃`, 3.5); return false; }
  if (g.eat === 'spoon') { sub('', `${g.zh}得坐下来用勺子吃——回到车上再吃`, 3.5); return false; }
  if (!invTake(id)) return false;
  dr ? sound.sip && sound.sip() : sound.wrapper && sound.wrapper();
  needsGain('food', dr ? NEED.drink : NEED.snack);
  const warn = g.cat === 'alc' && Math.random() < .3 ? '（旁边的人看了你一眼——站台上喝点没人罚你，但别喝多）' : '';
  sub('', `${loc}${dr ? '喝了' : '吃了'}${g.zh}${warn}`, 3.5);
  if (g.reg && !S.tasted[id]) { S.tasted[id] = 1; save(); award(3 * PTS_X, `尝鲜：${g.zh}`); }
  return true;
}
function useGood(id, done = () => {}, paint = () => {}) {
  const g = GOOD[id]; if (!g || !(S.inv[id] > 0)) return false;
  if (g.use === 'snack' && (plat || hall)) { const ok = quickEat(id); paint(); return ok; }
  if (g.use === 'snack') {
    const why = tableBlock(); if (why) { sub('', why, 3.5); return false; }
    invTake(id); done();
    if (ride.lug === 'rack') { sub('', '站起来，从行李架上的箱子里翻出来……', 2.5); sound.step(.5); setTimeout(() => { if (ride && interior) putSnack(id); }, 1200); } else putSnack(id);
    return true;
  }
  if (g.use === 'amen' && S.amen[g.amen]) { sub('', `${g.zh}已经有了，不用再带`, 2.5); return false; }
  if (g.use === 'med' && g.med === 'pain' && !(ride && ride.needs && ride.needs.ache)) { sub('', '现在没有头疼，不用吃药', 2.5); return false; }
  if (g.use === 'cable' && S.phone.cable) { sub('', '已经有快充线了', 2.5); return false; }
  invTake(id);
  if (g.use === 'kit') { S.kit = (S.kit | 0) + g.uses; sub('', `${g.zh}收进了洗漱包 · 洗漱用品还剩 ${S.kit} 次（按 G 洗漱）`, 4); }
  else if (g.use === 'amen') { S.amen = { ...S.amen, [g.amen]: 1 }; sub('', `${g.zh}备好了，睡前用上，次日早上有睡眠奖励`, 4); }
  else if (g.use === 'book') { S.books = (S.books | 0) + 1; sub('', `${g.zh}放在手边了 · 手边有 ${S.books} 本书，读书时间（作息）结束时完成会多一笔奖金`, 4); }
  else if (g.use === 'tea') { S.teaBags = (S.teaBags | 0) + g.uses; sub('', `${g.zh}放在茶杯旁 · 还能泡 ${S.teaBags} 杯，每杯 ${fmtMoney(1, true)}`, 4); }
  else if (g.use === 'pbank') { S.phone.pb = 100; sub('', '充电宝装满电收进包里了（按 B 给手机充电；用完要自己插座上充）', 4); }
  else if (g.use === 'cable') { S.phone.cable = 1; sub('', '换上快充线——座位插座充手机快 30%', 3.5); }
  else if (g.use === 'flav') sub('', g.line, 3.5);
  else if (g.use === 'med') {
    const N = ride && ride.needs;
    if (g.med === 'pain') { sub('', N && N.ache ? '药起效了，头不疼了' : '吃了片止痛药', 3.5); if (N) N.ache = 0; }
    else if (g.med === 'cold') { const had = N && N.ache; if (N) { N.ache = 0; N.aid = 1; } sub('', (had ? '头不疼了，' : '') + '感冒药让人犯困，今晚能睡得更踏实', 4); }
    else sub('', g.med === 'motion' ? '吃了晕车药，山区的弯道再多也不晕了' : '创可贴贴好了，小伤口不碍事', 3.5);
  }
  else if (g.use === 'souv') { S.souv[id] = (S.souv[id] || 0) + 1; sub('', `${g.zh}收进了纪念品收藏（${Object.values(S.souv).reduce((a, b) => a + b, 0)} 件）`, 4); }
  save(); paint(); return true;
}
// what is in the suitcase from the start (flavour; the wash bag is real: S.kit)  [id, emoji, zh, ru, badge, description, click line]
const LUG_STARTER = [
  ['_fl_clothes', '👕', '换洗衣物', 'Сменная одежда', '×2', '两套叠好的衣服，还有一件睡觉穿的 T 恤', '衣服叠得整整齐齐，先放着，睡前再换'],
  ['_fl_wash', '🧴', '洗漱包', 'Косметичка', '', '牙刷、毛巾、一小块香皂。按 G 洗漱时会用掉一份', '洗漱包在箱子里——该洗漱的时候按 G'],
  ['_fl_papers', '🛂', '证件袋', 'Документы', '', '护照、车票、一点备用金。办手机卡要出示护照', '护照还在，办 SIM 卡的时候要用'],
  ['_fl_flask', '🍵', '保温杯', 'Термос', '', '出门前灌的热水，到现在温温的', '拧开喝一口——早就不烫了'],
];
function openBag() {
  if ($('#dlgMenu').open) return;
  const ids = () => Object.keys(S.inv).filter(id => GOOD[id]);
  const how = { snack: '拿出来吃', kit: '收进洗漱包', amen: '睡前用', book: '留着读书时间', tea: '放在茶杯旁', souv: '收进纪念品收藏', pbank: '装满电，收进包里', cable: '换上快充线', med: '吃一片', flav: '用一下' };
  const GRP = { food: '🍞 吃喝', drink: '🍞 吃喝', alc: '🍞 吃喝', daily: '🧼 日用', comm: '📡 通信', med: '💊 药品', book: '📚 书和纪念品', souv: '📚 书和纪念品' }, ph = phoneOn();
  const pcard = (id, e, zh, ru, badge, d) => goodCard({ id, e, zh, ru, d }, badge, true, false);
  openGrid({
    t: ride && lugObj ? '行李箱 · Чемодан' : '行李 · Багаж', ru: ride && lugObj ? 'Открытый чемодан' : 'Мой багаж', no: '关上',
    note: () => [`已装 ${invLoad(S.inv)}/${INV_CAP}`, lugWhere(), needsOn() && ride && ride.needs ? `🧼清洁 ${needsBar(ride.needs.clean)} ${Math.round(ride.needs.clean)} · 🍞饮食 ${needsBar(ride.needs.food)} ${Math.round(ride.needs.food)}${ride.needs.ache ? ' · 🤕头疼' : ''}` : '', `🪥牙刷香皂还能用 ${S.kit | 0} 次`, ph ? phoneStr() : '', S.books ? `书 ${S.books} 本` : '', `🫖茶包 ${S.teaBags | 0} 包`, Object.keys(S.souv).length ? '纪念品：' + Object.entries(S.souv).map(([id, n]) => (GOOD[id] ? GOOD[id].zh : id) + '×' + n).join(' ') : ''].filter(Boolean).join(' · '),
    html: () => {
      const hd = t => `<div class="note" style="grid-column:1/-1;margin:6px 0 0;color:#ffd36a">${t}</div>`, out = [];
      if (lugObj) out.push(hd('🧳 行李箱'), goodCard({ id: '_lug', e: '🧳', zh: '行李箱', ru: 'Чемодан', d: lugWhere() + '（快捷键 L）' }, '', true, false, `<br>点一下：${ride.lug ? '拿下来' : '放好'}`));
      out.push(hd('👜 一直带着的'));
      for (const f of LUG_STARTER) out.push(pcard(...f.slice(0, 5), f[5] + (f[0] === '_fl_wash' ? `<br>牙刷香皂还能用 ${S.kit | 0} 次` : '')));
      if (ph) { out.push(hd('📡 通信')); out.push(pcard('_phone', '📱', '手机', 'Телефон', Math.round(S.phone.bat) + '%', `${phoneStr()}<br>点一下：${ride && ride.plug ? '从座位插座上拔下' : '插到座位插座上充电'}${S.phone.bat < PH.low ? ' <b style="color:#ffb454">· 电量低</b>' : ''}`)); if (S.phone.pb != null) out.push(pcard('_pb', '🔋', '充电宝', 'Повербанк', Math.round(S.phone.pb) + '%', `点一下：给手机充 ${PH.pbGive}%（自己要在插座上充电）`)); }
      let last = ''; const list = ids().sort((a, b) => (GRP[GOOD[a].cat] || '').localeCompare(GRP[GOOD[b].cat] || '', 'zh'));
      for (const id of list) { const g = GOOD[id], gr = GRP[g.cat] || '其他'; if (gr !== last && !(gr === '📡 通信' && ph)) { out.push(hd(gr)); } last = gr; out.push(goodCard(g, '×' + S.inv[id], true, g.use === 'amen' && !!S.amen[g.amen], `<br>点一下：${(plat || hall) && g.use === 'snack' ? (!canQuick(g) ? '回到车上再吃' : g.eat === 'drink' ? '直接喝掉' : '直接吃掉') : how[g.use]}` + needTag(g))); }
      return out.join('') || '<div class="note" style="grid-column:1/-1">包里空空的。车站小卖部、站台上的大妈、列车上的小推车都能买到东西。</div>';
    },
    pick: (id, done, paint) => { if (id === '_lug') { done(); stowLuggage(); } else if (id.startsWith('_fl_')) sub('', LUG_STARTER.find(f => f[0] === id)[6], 3.5); else if (id[0] === '_') { phoneUse(id); paint(); } else useGood(id, done, paint); }
  });
}
// ---- the suitcase: L puts it on the rack / under the seat (or takes it down again) ----
let lugObj = null;
const lugPose = name => { const sp = interior.lugSpots[name]; return { p: new THREE.Vector3(sp.x, sp.y + (sp.flat ? .115 : .31), sp.z), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(sp.flat ? -Math.PI / 2 : 0, sp.ry, 0, 'YXZ')) }; };
function placeLuggage() {
  lugObj = null; if (!ride || !interior || !interior.lugSpots) return;
  if (S.lugCol < 0) { S.lugCol = (Math.random() * 6) | 0; save(); }
  lugObj = suitcase(['#2f3f55', '#7a2230', '#2e5a3f', '#3a3a3e', '#8a6a3a', '#4a3a6a'][S.lugCol % 6]); noBend(lugObj);
  const P = lugPose(ride.lug || 'aisle'); lugObj.position.copy(P.p); lugObj.quaternion.copy(P.q); interior.group.add(lugObj);
}
function lugTo(where) {                       // 'rack' | 'under' | null (aisle)
  if (!lugObj || !ride) return; ride.lug = where; const P = lugPose(where || 'aisle');
  moveTo(lugObj, interior.group, P.p, P.q, where === 'rack' ? 1.4 : 1, where === 'rack' ? .45 : .2, () => sound.step(.8)); sound.step(.5); saveRide();
}
const lugMenu = (O) => new Promise(res => {
  let ch = null; openGrid({ t: '行李箱', ru: 'Чемодан', no: '先不动', note: () => lugWhere() + '。放好行李才能安心睡觉。', html: () => O.map(g => goodCard(g, '', true, false)).join(''), pick: (id, done) => { ch = id; done(); }, end: () => res(ch) });
});
// open the suitcase = the bag panel; a case on the rack needs 1.2 s of standing up and reaching, under the seat / in the aisle is instant
let lugBusy = false;
function openSuitcase() {
  if ($('#dlgMenu').open || lugBusy) return;
  if (!ride || !lugObj || stage !== 'riding') { openBag(); return; }
  if (ride.sleep) { sub('', '先按 Z 起床', 2.5); return; }
  if (ride.lug !== 'rack') { openBag(); return; }
  lugBusy = true; sub('', '站起来，伸手够行李架上的行李箱……', 2); sound.step && sound.step(.5);
  setTimeout(() => { lugBusy = false; if (ride && !$('#dlgMenu').open && !ride.sleep) openBag(); }, 1200);
}
async function stowLuggage() {
  if (!ride || stage !== 'riding' || !lugObj) { sub('', '上了车才有行李箱可以放', 2.5); return; }
  const O = [{ id: 'open', e: '📂', zh: '打开行李箱', ru: 'Открыть чемодан', d: '翻翻里面都有什么（和 B 打开的是同一个）。在架上的要站起来够一下。' }];
  if (ride.lug) O.push({ id: 'down', e: '🧳', zh: ride.lug === 'rack' ? '从行李架上拿下来' : '从座位下拿出来', ru: 'Снять багаж', d: '放回过道。' });
  else O.push({ id: 'rack', e: '🧳', zh: '举到行李架上', ru: 'Багажная полка', d: '举到头顶的架子上，不占地方。要拿东西得站起来够，慢一点。' }, { id: 'under', e: '🧳', zh: '塞到座位下 / 脚边', ru: 'Под сиденье', d: '塞在座位下面，伸手就能拿到东西。' });
  const ch = await lugMenu(O); if (!ch) return;
  if (ch === 'open') { openSuitcase(); return; }
  if (!ride || !lugObj) return;
  if (plat || walk || visit || dine || ride.sleep || (scn && (scn.cam || !scn.inside))) { sub('', ride.sleep ? '先按 Z 起床' : '回到自己的座位再放行李（站台上、走动、串车厢时不行）', 3); return; }
  if (ch === 'down') { if (!ride.lug) return; const was = ride.lug === 'rack' ? '架上' : '座位下'; lugTo(null); sub('', `把行李箱从${was}拿下来，放在过道`, 3); }
  else if (!ride.lug) { lugTo(ch); sub('', ch === 'rack' ? '行李箱举上了行李架' : '行李箱塞到了座位下', 3); }
}
// ---- per frame ----
const _fw = new THREE.Vector3();
function walkTick(dt) {
  steamTick(dt);
  // the door from the corridor to the vestibule swings open for anyone close to it
  dinerTick(dt);
  if (interior && cur().vest) {
    const v = cur().vest, X0 = cur().X0;
    let want = 0;
    if (walk && walk.k > .5 && Math.abs(walk.pos.x - X0) < 1.0 && Math.abs(walk.pos.z - v.cz) < .7) want = 1;
    for (const w of walkers) if (Math.abs(w.p.root.position.x - X0) < 1.1) want = 1;
    const d = v.door; d.userData.k = d.userData.k ?? 0; const was = d.userData.k > .5;
    d.userData.k += clamp(want - d.userData.k, -dt * 1.4, dt * 2); d.rotation.y = -1.45 * easeIO(clamp(d.userData.k, 0, 1));
    if (was !== d.userData.k > .5) sound.doorSwing && sound.doorSwing(!was);
    // the exterior door on the platform side opens with the train's doors at a stop
    for (const sd of v.sides) { const k = sd.side < 0 ? doorsOpenK : 0; sd.hinge.rotation.y = -sd.side * 1.35 * easeIO(k); }
  }
  if (!walk) return;
  const W = walk;
  {
    const C = cur(), list = [[C, 'front', !!W.nbF], [C, 'rear', !!W.nbR]];
    if (W.nbF) list.push([W.nbF.api, 'rear', true]); if (W.nbR) list.push([W.nbR.api, 'front', true]);
    for (const [A, k, ok] of list) {
      const d = A.endDoors && A.endDoors[k]; if (!d) continue;
      const lx = W.pos.x - A.group.position.x, want = ok && W.k >= 1 && Math.abs(lx - d.x) < 1.7 && Math.abs(W.pos.z - d.z) < 1.1 ? 1 : 0, was = d.k > .5;
      d.k = clamp(d.k + clamp(want - d.k, -dt * 1.2, dt * 2.2), 0, 1); d.leaf.rotation.y = d.closed - 1.4 * easeIO(d.k);
      if (was !== d.k > .5 && A === C) sound.doorSwing(!was);
    }
    if (W.nbF && W.pos.x > C.X1 + GW + .05) crossTo(W.nbF);
    else if (W.nbR && W.pos.x < C.rearX - GW - .05) crossTo(W.nbR);
  }
  W.k = clamp(W.k + W.dir * dt / 1.5, 0, 1);
  if (W.dir < 0 && W.k <= 0) { finishSit(); return; }
  if (interior.door) interior.doorOpenK = Math.max(interior.doorOpenK || 0, Math.min(1, W.k * 2));
  // held items float at the hands, in front of the chest
  for (const side of ['L', 'R']) {
    const h = W.held[side]; if (!h) continue;
    h.k = Math.min(1, h.k + dt * 1.6);
    const tgt = camLocal(side === 'L' ? -.15 : .15, -.2 + Math.sin(W.bob * 2) * .004, -.36, _v2);
    if (h.k < 1) { const from = h.from || h.obj.position.clone(); h.from = from; h.obj.position.lerpVectors(from, tgt, easeIO(h.k)); } else h.obj.position.copy(tgt);
    h.obj.quaternion.copy(new THREE.Quaternion().setFromAxisAngle(YAX, Math.atan2(camera.position.x - h.obj.getWorldPosition(_fw).x, camera.position.z - _fw.z)));
    if (h.obj.parent !== cur().group) cur().group.attach(h.obj);
  }
  if (W.k < 1 || W.dir < 0) return;
  // movement: keys or auto-walk along the route
  let fx = clamp((keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - pad.y, -1, 1), sx = clamp((keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + pad.x, -1, 1);
  if (pad.on && W.goal) W.goal = null;
  if (fx || sx) W.home = false;
  const fwd = _fw.set(-Math.sin(W.yaw), 0, -Math.cos(W.yaw)), right = _v3.set(Math.cos(W.yaw), 0, -Math.sin(W.yaw));
  let vx = (fwd.x * fx + right.x * sx) * WALK_V, vz = (fwd.z * fx + right.z * sx) * WALK_V;
  if (W.goal && !W.busy) {
    const [gx, gz] = W.goal.pts[0], dx = gx - W.pos.x, dz = gz - W.pos.z, dd = Math.hypot(dx, dz);
    if (dd < .06) { W.goal.pts.shift(); if (!W.goal.pts.length) { W.turnTo = W.goal.yaw; const id = W.goal.id; W.goal = null; if (id === 'seat') setTimeout(sitDown, 350); else if (W.home && id === 'pass') setTimeout(() => { if (!walk) return; if (!visit) walkGoTo('seat'); else passThrough(visit.idx > consist().my ? 'gangB' : 'gangF'); }, 150); } }
    else { const sp = Math.min(WALK_V * .85, dd * 3); vx = dx / dd * sp; vz = dz / dd * sp; let dh = Math.atan2(-dx, -dz) - W.yaw; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); W.yaw += dh * Math.min(1, dt * 5); }
  }
  if (W.turnTo !== undefined) { let dh = W.turnTo - W.yaw; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); W.yaw += dh * Math.min(1, dt * 4); if (Math.abs(dh) < .01) W.turnTo = undefined; }
  if (W.busy) { vx = 0; vz = 0; }
  W.vel.x += (vx - W.vel.x) * Math.min(1, dt * 8); W.vel.y += (vz - W.vel.y) * Math.min(1, dt * 8);
  const nx = W.pos.x + W.vel.x * dt, nz = W.pos.z + W.vel.y * dt;
  if (walkable(nx, nz)) { W.pos.x = nx; W.pos.z = nz; } else if (walkable(nx, W.pos.z)) { W.pos.x = nx; W.vel.y = 0; } else if (walkable(W.pos.x, nz)) { W.pos.z = nz; W.vel.x = 0; } else { W.vel.set(0, 0); }
  const spd = W.vel.length();
  W.bob += spd * dt * 5.2; W.stepAcc += spd * dt;
  if (W.stepAcc > .68) { W.stepAcc = 0; sound.step(.8 + Math.random() * .3); }
  // noisier in the vestibule; hints
  const inV = !!cur().vest && W.pos.x < cur().X0 - .1;
  if (inV !== W.inV) { W.inV = inV; sound.setNoise(Math.min(1.6, CAR(interior.cls).noise * (inV ? 1.8 : 1) + (inV ? .2 : 0))); }
  const n = nearSpot();
  if (n !== W.near) W.near = n;
  { const hint = n ? (n === 'door' && canStepOut() ? 'E 下到站台' : walk.geo.spots[n].hint) : ''; if (hint !== W.hintS) { W.hintS = hint; $('#walkHint').textContent = hint; $('#walkHint').classList.toggle('on', !!hint); } }
}
// camera while standing / walking (returns true when it handled the camera)
function walkCamera(dt, vib) {
  const W = walk, I = interior, e = I.eye;
  if (W.k < 1 || W.dir < 0) {
    // stand up: from the seat over the berth edge into the aisle (and the reverse when sitting down)
    const k = easeIO(W.k), p0 = _v1.set(e.x, e.y, e.z), p1 = _v2.set(W.mid.x, 1.45, W.mid.z), p2 = _v3.set(W.dir < 0 ? W.pos.x : W.geo.stand.x, EYE_H, W.dir < 0 ? W.pos.z : W.geo.stand.z);
    const a = p0.clone().lerp(p1, k), b = p1.clone().lerp(p2, k); a.lerp(b, k);
    camera.position.set(a.x, FLOOR + a.y, a.z);
    if (W.dir < 0 && W.k <= .02) W.pos.copy(W.geo.stand);
    let dh = W.yaw - W.startYaw; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    camera.rotation.set(lerp(look.pitch, W.pitch, k) - .25 * Math.sin(k * Math.PI), W.startYaw + dh * k, 0);
    if (W.dir < 0 && W.k < .02) W.pos.copy(W.geo.stand);
  } else {
    const bobY = Math.sin(W.bob * 2) * .022 * Math.min(1, W.vel.length() / WALK_V), bobX = Math.cos(W.bob) * .012 * Math.min(1, W.vel.length() / WALK_V);
    camera.position.set(W.pos.x + Math.cos(W.yaw) * bobX, FLOOR + EYE_H + bobY + Math.sin(NOW * 7.3) * .002 * vib, W.pos.z - Math.sin(W.yaw) * bobX);
    camera.rotation.set(W.pitch, W.yaw, Math.sin(NOW * 1.1) * .003 * vib + Math.sin(W.bob) * .004);
  }
  camera.fov += (look.fov - camera.fov) * Math.min(1, dt * 6); camera.updateProjectionMatrix();
}

// ---------------- journey planner (P) ----------------
const routeKey = r => `${r.a.id}>${r.b.id}`;
const todayStr = () => new Date().toDateString();
function planCtx() {
  const r = ride ? ride.route : currentRoute();
  const dep = ride ? ride.clock0 : Math.ceil(clockMin()), dur = r.sec / 60;
  const stations = r.pts.filter(p => !p.st.loop).map(p => ({ zh: p.st.zh, name: p.st.name, t: dep + p.t / 60, stop: p.stop, dwell: p.dwell / 60, major: p.st.major }));
  return { key: routeKey(r), title: `${r.a.zh} → ${r.b.zh}`, dep, dur, stations, now: ride ? absMin() : null, line: r.line.color };
}
// the day on board runs itself: an automatic routine built from the timetable (meals, scenery, a nap, reading, platform walks)
let routineCache = null;
function planBlocks() {
  const r = ride ? ride.route : currentRoute(); if (!r || r.err) return null;
  const c = planCtx(), key = routeKey(r) + '@' + Math.round(c.dep);
  if (!routineCache || routineCache.key !== key) routineCache = { key, blocks: autoPlan(c) };
  if (ride) { if (!ride.plan) ride.plan = routineCache.blocks; return ride.plan; }      // my own edits live with the ride and are saved with it
  return routineCache.blocks;
}
const planSkipped = b => !!(ride && b && ride.fired.has('skip:' + b.id));
const planner = new Planner({ ctx: planCtx, load: () => planBlocks(), types: ['study', 'daze', 'read', 'view', 'nap', 'wash', 'free'],
  save: bl => { const r = ride ? ride.route : currentRoute(); if (!r || r.err) return; const b2 = bl.map(b => ({ ...b, tasks: (b.tasks || []).map(t => ({ ...t })) })); if (ride) { ride.plan = b2; saveRide(); } else routineCache = { key: routeKey(r) + '@' + Math.round(planCtx().dep), blocks: b2 }; }, skipped: planSkipped,
  toggleSkip: b => { if (!ride) return; const k = 'skip:' + b.id; if (ride.fired.has(k)) ride.fired.delete(k); else { ride.fired.add(k); if (b.type === 'nap' && ride.nap) setSleep(false, 'napEnd'); } saveRide(); } });
function openPlanner() {
  const r = ride ? ride.route : currentRoute(); if (!r || r.err) return;
  if (document.querySelector('dialog[open]')) return;
  sound.init(); planner.open();
}
function planMode() { const B = planBlocks(); if (!B || !B.length || !ride) return null; const b = blockAt(B, absMin()); return b && !planSkipped(b) ? b.type : 'free'; }
function updatePlanBtn() { const B = planBlocks(); $('#planBtn').textContent = B && B.length ? `🗓 旅途作息 · 可自己修改（${B.length} 项）` : '🗓 旅途作息'; }
function planTick() {
  const B = planBlocks(); if (!B || !B.length) return;
  const m = absMin(), cur0 = blockAt(B, m), cur = cur0 && !planSkipped(cur0) ? cur0 : null, id = cur ? cur.id + ':' + cur.type : null;
  if (id !== ride.planCur) {
    const first = ride.planCur === undefined, prev = null;
    ride.planCur = id;
    void prev;
    if (cur) {
      const p = PT[cur.type], ring = phoneChime();
      sub(first ? 'Расписание на сегодня' : p.ru, `作息 · ${p.ico} ${p.zh}${cur.title ? '「' + cur.title + '」' : ''} · 到 ${fmtHM(cur.e)}` + (ring ? '' : ' · 📵手机没电，闹钟没响') + (cur.tasks.length ? ` · 要做：${cur.tasks.filter(t => !t.done).map(t => t.t).slice(0, 2).join('、')}` : ''), 7);
      if (cur.type === 'view' || cur.type === 'daze') blindT = 0;
      if (cur.type === 'wash' && !ride.fired.has('wash:' + cur.id)) setTimeout(() => { if (ride && stage === 'riding' && !scn && !ride.sleep) washAsk(cur); }, 2500);
      if (cur.type === 'nap' && !ride.sleep && !walk && !plat && !scn) { const hungry = needsOn() && needsLv(ride.needs.food) === 2; ride.napUntil = hungry ? Math.min(cur.e, m + NEED.napBadMin) : cur.e; setSleep(true, 'nap'); if (hungry) sub('', '肚子咕咕叫，这个午觉睡不踏实——只能眯一小会儿', 5); }
    } else if (!first) sub('', '作息：现在是自由时间', 3);
  }
  if (ride.nap && (!cur || cur.type !== 'nap' || m >= ride.napUntil)) setSleep(false, 'napEnd');
}
// ---------------- washing up (洗漱): at the planned wash times, or whenever you like (G); toiletries bought from the night trolley are used up ----------------
function washAsk(b) {
  const el = $('#planToast'); if (el.classList.contains('on') || ride.fired.has('wash:' + b.id)) return;
  const kit = S.kit | 0, rs = () => { $('#ptY').textContent = '完成了 ✅'; $('#ptN').textContent = '没完成'; };
  $('#ptT').innerHTML = `🪥 <b>${b.title || '洗漱'}</b>时间到了——去洗漱吗？<div class="tk">${kit ? `洗漱用品还剩 ${kit} 次` : '没有洗漱用品（晚上 22:00 夜间小推车上有卖）。只用清水洗把脸也行'}${toiletLock() ? '<br>⚠ 洗手间现在锁着（停站/大站前后），先在站前洗漱好' : ''}</div>`;
  $('#ptY').textContent = '去洗漱'; $('#ptN').textContent = '等会儿（按 G 随时去）';
  const fin = ok => { el.classList.remove('on'); clearTimeout(el._t); rs(); if (ok) washUp(); };
  $('#ptY').onclick = () => fin(true); $('#ptN').onclick = () => fin(false);
  el.classList.add('on'); clearTimeout(el._t); el._t = setTimeout(() => { el.classList.remove('on'); rs(); }, 90000);
}
// Old cars (плацкарт / купе) lock the toilets while the train stands at a station and for TOILET_LOCK_MIN game-minutes before arriving at / after leaving a big station (sanitary rule of
// flush-to-track toilets); seat class (EMU) and СВ have closed (bio) toilets and can always be used. Based on secondary sources, NOT verified against the official rules.
const TOILET_LOCK_ON = true, TOILET_LOCK_MIN = 10;
function toiletLock() {                      // null = open, else { min: game minutes until it opens again }
  if (!TOILET_LOCK_ON || !ride || !['plac', 'kupe'].includes(ride.car)) return null;
  const P = ride.route.pts, T = TOILET_LOCK_MIN * 60; let until = 0;
  P.forEach((pt, i) => { if (!(pt.stop || i === 0 || i === P.length - 1) || (pt.st && pt.st.loop)) return; const m = pt.st && pt.st.major ? T : 0, lo = pt.t - m, hi = pt.t + (pt.dwell || 0) + m; if (ride.t >= lo && ride.t <= hi) until = Math.max(until, hi); });
  return until ? { min: Math.max(1, Math.ceil((until - ride.t) / 60)) } : null;
}
function washUp() {
  if (!ride || stage !== 'riding') return;
  if (visit || dine || scn || plat || hall || ride.washing || (walk && walk.busy)) { sub('', '现在不方便去洗漱', 2.5); return; }
  if (ride.sleep) { sub('', '先按 Z 起床再去洗漱', 2.5); return; }
  const tl = toiletLock(); if (tl) { sub(ride.wcMsg ? '' : 'Туалеты закрыты.', `洗手间已锁（停站/进站前后，车厢卫生规定）——约 ${tl.min} 分钟后开放。先在站前洗漱好`, 5); ride.wcMsg = 1; return; }
  const B = planBlocks(), cur = B && blockAt(B, absMin()), blk = cur && cur.type === 'wash' && !ride.fired.has('wash:' + cur.id) ? cur : null;
  const kit = S.kit | 0, A = S.amen || {};
  // what I do at the basin, in order: only what I actually have
  const steps = [['拧开水龙头，热水来了', 'pour'], [kit > 0 ? '撕开牙刷包装，挤牙膏，刷牙' : '没有牙刷，只能用手指擦擦牙', 'brush']];
  if (A.mouth) steps.push(['漱口水，薄荷味', 'pour']);
  steps.push([kit > 0 ? '香皂洗脸，毛巾擦干' : '捧水洗把脸', 'pour']);
  if (A.shampoo) steps.push(['洗头', 'pour']); if (A.razor) steps.push(['刮胡子', 'brush']); if (A.comb) steps.push(['对着镜子梳头', 'brush']); if (A.cream) steps.push(['擦护手霜', 'tap']);
  const step = 1.5, total = .8 + steps.length * step + .6;
  ride.washing = true; fade(true); sound.step(.7);
  setTimeout(() => {
    if (!ride) return; sound.doorSwing && sound.doorSwing(true);
    const api = buildWashroom(); api.group.position.copy(HALL_AT); scene.add(api.group); washRoom = { api }; applyVisibility(); fade(false);
    sub('Умывальник', '洗手间：洗手池、镜子、小架子、毛巾钩。' + (blk ? '' : '（不是计划的洗漱时间）'), 3);
    steps.forEach(([txt, snd], i) => setTimeout(() => {
      if (!washRoom) return; sub('', `${i + 1}/${steps.length} · ${txt}`, step + .3);
      if (i === 1 && api.unwrap) api.unwrap.start(performance.now(), kit > 0);
      api.stream.visible = snd === 'pour'; if (snd === 'pour') sound.pour(step); else if (snd === 'brush') { sound.brush(); } else sound.tap();
    }, (.8 + i * step) * 1000));
    setTimeout(() => api.stream && (api.stream.visible = false), (.8 + steps.length * step) * 1000);
    setTimeout(() => fade(true), (total - .7) * 1000);
    setTimeout(() => {
      scene.remove(api.group); api.group.traverse(o => { if (o.isMesh) { o.geometry.dispose(); const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => { for (const k of ['map', 'emissiveMap']) m[k] && m[k].dispose(); m.dispose(); }); } });
      washRoom = null; applyVisibility(); ride && (ride.washing = false); fade(false);
      if (!ride) return;
      const extras = ['comb', 'razor', 'shampoo', 'cream', 'mouth'].filter(k => A[k]).length;
      const N = needsOn() ? ride.needs : null, hint = ' · 买牙刷牙膏、香皂毛巾：车站小卖部有卖';
      // with a kit the basin makes me clean again (outside the planned wash time only if I really need it); without one it is only a rinse in cold water
      const useKit = kit > 0 && (blk || !N || N.clean < 85);
      let cn = '';
      if (N) {
        if (useKit) { N.clean = 100; cn = ' · 清洁恢复到满'; }
        else if (kit > 0) cn = ' · 本来就很干净';
        else if (N.clean < NEED.rinseMax) { N.clean = Math.min(NEED.rinseMax, N.clean + NEED.rinse); cn = ` · 只用冷水冲了冲，清洁 ${Math.round(N.clean)}（上限 ${NEED.rinseMax}）` + hint; bubble(conductor, 'Мыло и щётку — на станции!', 3); }
        else cn = ' · 光用清水洗不干净了' + hint;
        needsCheck();
      }
      if (!blk) {
        if (useKit && N) S.kit = kit - 1, save();
        sub('Умылся.', '洗漱完毕，清爽多了' + cn + (useKit && N ? ` · 牙刷毛巾类还剩 ${S.kit} 次` : '') + (N ? '（不是计划的洗漱时间，没有奖励）' : '（不是计划的洗漱时间，没用掉洗漱用品，也没有奖励）'), 5);
        return;
      }
      ride.fired.add('wash:' + blk.id);
      const n = (kit > 0 ? 3 * PTS_X : PTS_X) + Math.round(extras * PTS_X / 2);
      if (kit > 0) { S.kit = kit - 1; save(); award(n, `洗漱完毕 ${fmtMoney(n, true)}${extras ? '（带齐了' + extras + ' 样小东西）' : ''} · 牙刷毛巾类还剩 ${S.kit} 次${cn}`); }
      else award(n, `只用清水洗了把脸 ${fmtMoney(n, true)}${cn || ' · 晚上 22:00 夜间小推车上可以买洗漱用品'}`);
    }, total * 1000);
  }, 700);
}
// a small toiletry pouch with a folded towel, for the tray of the night trolley
function makeKit() {
  const g = new THREE.Group(), M = (c, r = .8) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
  const bag = new THREE.Mesh(new THREE.BoxGeometry(.16, .05, .1), M('#2f6fa8', .55)); bag.position.y = .025; g.add(bag);
  const zip = new THREE.Mesh(new THREE.BoxGeometry(.15, .004, .01), M('#ddd', .3)); zip.position.set(0, .052, 0); g.add(zip);
  const tw = new THREE.Mesh(new THREE.BoxGeometry(.13, .035, .08), M('#f4f1ea', .95)); tw.position.set(.0, .07, 0); g.add(tw);
  const br = new THREE.Mesh(new THREE.CylinderGeometry(.006, .006, .13, 8), M('#2fbf9a', .4)); br.rotation.z = Math.PI / 2; br.position.set(0, .1, .02); g.add(br);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
  return g;
}
function askDone(b) {
  const p = PT[b.type], el = $('#planToast');
  $('#ptT').innerHTML = `${p.ico} <b>${b.title || p.zh}</b>（${fmtHM(b.s)}–${fmtHM(b.e)}）结束了——完成了吗？` + (b.tasks.length ? `<div class="tk">${b.tasks.map((t, i) => `<label><input type="checkbox" data-i="${i}" ${t.done ? 'checked' : ''}> ${t.t.replace(/</g, '&lt;')}</label>`).join('')}</div>` : '');
  el.querySelectorAll('.tk input').forEach(x => x.onchange = () => { b.tasks[+x.dataset.i].done = x.checked; save(); });
  const fin = ok => { b.done = ok; save(); el.classList.remove('on'); clearTimeout(el._t); if (ok) { const n = 2 * PTS_X; award(n, `按计划完成 ${fmtMoney(n, true)}`); if (b.type === 'read' && S.books > 0) { S.books--; save(); setTimeout(() => award(3 * PTS_X, `读完了一本书 ${fmtMoney(3 * PTS_X, true)}（手边还有 ${S.books} 本）`), 400); } } };
  $('#ptY').onclick = () => fin(true); $('#ptN').onclick = () => fin(false);
  el.classList.add('on'); phoneChime(); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('on'), 90000);
}
// an open book on the table during reading time
let readProp = null;
function readTick() {
  if (!interior) return;
  const want = !!ride && planMode() === 'read' && !walk && !foods.some(f => f.kind === 'meal') && !ride.sleep;
  if (want && !readProp) {
    const g = new THREE.Group(), paper = new THREE.MeshStandardMaterial({ color: '#f3ecd9', roughness: .9 }), cover = new THREE.MeshStandardMaterial({ color: '#6e2a2a', roughness: .6 });
    for (const sd of [-1, 1]) { const pg = new THREE.Mesh(new THREE.BoxGeometry(.105, .012, .16), paper); pg.position.set(sd * .055, .009, 0); pg.rotation.z = -sd * .06; g.add(pg); const cv = new THREE.Mesh(new THREE.BoxGeometry(.112, .003, .166), cover); cv.position.set(sd * .057, .002, 0); cv.rotation.z = -sd * .06; g.add(cv); }
    const lines = T.canvas(128, 192), x = lines.getContext('2d'); x.fillStyle = '#f3ecd9'; x.fillRect(0, 0, 128, 192); x.fillStyle = '#8a8478'; for (let y = 14; y < 182; y += 8) x.fillRect(10, y, 100 + (y * 7 % 9), 2);
    const tx = new THREE.CanvasTexture(lines); tx.colorSpace = THREE.SRGBColorSpace;
    for (const sd of [-1, 1]) { const pl = new THREE.Mesh(new THREE.PlaneGeometry(.098, .15), new THREE.MeshStandardMaterial({ map: tx, roughness: .9 })); pl.rotation.x = -Math.PI / 2; pl.rotation.y = 0; pl.position.set(sd * .055, .0155 + .003, 0); pl.rotation.order = 'YXZ'; g.add(pl); }
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    const p = mealSpot(); g.position.copy(p); g.quaternion.copy(faceMeQ(p)); interior.group.add(g); readProp = g; sound.blind && sound.blind();
  } else if (!want && readProp) { readProp.removeFromParent(); readProp = null; }
}
function planReview() {
  const B = planBlocks(); if (!B || !B.length) return '';
  const end = absMin(), past = B.filter(b => b.s < end);
  if (!past.length) return '';
  const mins = t => past.filter(b => b.type === t).reduce((s, b) => s + Math.min(b.e, end) - b.s, 0);
  return `<div class="rev"><h4>🗓 这一路的作息</h4>
    <div class="revs"><span>☕ 自由 <b>${Math.round(mins('free'))} 分</b></span><span>📚 学习 <b>${Math.round(mins('study'))} 分</b></span><span>😶 发呆 <b>${Math.round(mins('daze'))} 分</b></span><span>📖 阅读 <b>${Math.round(mins('read'))} 分</b></span><span>🌲 看风景 <b>${Math.round(mins('view'))} 分</b></span><span>😴 午睡 <b>${Math.round(mins('nap'))} 分</b></span></div>
    <div class="revl">${past.map(b => `<div>${fmtHM(b.s)} ${PT[b.type].ico} ${(b.title || PT[b.type].zh).replace(/</g, '&lt;')}</div>`).join('')}</div></div>`;
}

// ---------------- where I am: you can only leave from the station you're at (change lines within the same city) ----------------
const cityOf = st => st.name.replace(/ \(.+\)/, '').replace(/-Пасс\.?$/, '').replace(/-Главный$/, '').trim();
function hereStation() { if (!S.at || !ST[S.at]) S.at = ST[S.from] ? S.from : LINES[0].stations[0].id; return ST[S.at]; }
function lastStopId() {
  // getting off early: you stand on the platform of the last station the train stopped at (or the departure station)
  const r = ride.route, st = routeAt(r, ride.t); let i = st.atStation ? r.pts.indexOf(st.atStation) : st.i;
  for (; i > 0; i--) if (r.pts[i].stop && r.pts[i].t <= ride.t) break;
  return r.pts[Math.max(0, i)].st.id;
}

// ---------------- sleeping: 23:00 lights out, the passenger lies down; 07:00 wake-up ----------------
const inNight = cm => cm >= 23 * 60 || cm < 7 * 60;
function setSleep(on, why) {
  if (!ride || ride.sleep === on) return;
  ride.sleep = on; $('#sleep').classList.toggle('on', on);
  if (on) {
    if (lugObj && !ride.lug) { lugTo('under'); sub('', '乘务员帮你把行李箱推到了座位下', 3); }
    if (drink) { interior.tea.position.copy(drink.home); interior.tea.quaternion.copy(drink.q0); drink = null; }
    if (eating) stopEating(true);
    blindT = 1; ride.dim = true; look.yaw = 0; look.pitch = -.05; ride.nap = why === 'nap';
    if (why === 'nap') sub('Тихий час.', '作息：午睡时间，拉下窗帘躺一会儿', 5);
    else if (why !== 'key') sub('Спокойной ночи. Подъём в семь утра.', '晚安。早上 7 点叫你起床（按 F 可以快进这一夜）。', 6);
  } else {
    blindT = 0; ride.dim = false; sound.ensure && sound.ensure(); sound.chime(); const wasNap = ride.nap; ride.nap = false;
    let nn = '';
    if (!wasNap && why === 'morning') { const q = sleepUnits(), n = q.n; nn = q.notes.join('，'); if (n > 0) award(n * PTS_X, `睡得很好 ${fmtMoney(n * PTS_X, true)}（${q.aids.length ? q.aids.join(' / ') : '眼罩 / 耳塞 / 拖鞋'}）`); if (needsOn() && ride.needs) { if (needsLv(ride.needs.clean) === 2) nn += (nn ? '，' : '') + '昨晚没洗漱，睡得不太舒服'; if (needsLv(ride.needs.food) === 2) nn += (nn ? '，' : '') + '空着肚子睡的，半夜饿醒过'; } }
    if (wasNap && why !== 'key') { sub('Подъём!', '午睡结束，精神了吗？', 5); return; }
    const s = why === 'morning' ? 'Доброе утро! Через полчаса — завтрак.' : 'Не спится? Свет включён.';
    sub(s, (why === 'morning' ? '早上好！半小时后送早餐。' : '睡不着？那就起来坐会儿（Z 再躺下）。') + (nn && why === 'morning' ? `（${nn}）` : ''), 6); if (S.tts && why === 'morning') say(s);
  }
}
function toggleSleep() {
  if (!ride || stage !== 'riding' || (scn && (scn.cam || !scn.inside))) return;
  if (walk) { sub('', '先回座位（Shift）再睡', 2.5); return; }
  if (ride.sleep) { ride.awake = true; setSleep(false, 'key'); } else { if (lugObj && !ride.lug) { sub('', '行李箱还在过道上——先按 L 把它放好再睡', 3); return; } ride.awake = false; setSleep(true, 'key'); }
}
let snoreT = 6;
function sleepTick(dt, cm) {
  const night = inNight(cm);
  if (!night) { ride.awake = false; if (ride.sleep && !ride.nap) setSleep(false, 'morning'); }
  else if (!ride.sleep && !ride.awake && !scn && !walk && !plat && (ride.fired.has('night') || cm >= 23 * 60 + 20 || cm < 7 * 60)) setSleep(true, 'night');
  ride.sleepK = clamp(ride.sleepK + (ride.sleep ? dt / 4 : -dt / 2.5), 0, 1);
  // neighbours snoring in plackart / kupe
  if (ride.sleep && interior.cls !== 'sv' && interior.cls !== 'seat' && (snoreT -= dt) < 0) { snoreT = 7 + Math.random() * 12; sound.snore && sound.snore((interior.cls === 'plac' ? .6 : .35) * (S.amen && S.amen.plugs ? .25 : 1)); }
  if (ride.sleep) {
    const left = ride.nap ? Math.max(0, ride.napUntil - absMin()) : ((7 * 60 - cm) + 1440) % 1440, st = routeAt(ride.route, ride.t);
    $('#slLeft').textContent = `${Math.floor(left / 60)} 小时 ${Math.floor(left % 60)} 分钟`;
    $('#slNext').textContent = st.next ? `下一站 ${st.next.st.zh} · ${Math.max(0, Math.round(st.next.km - st.km))} км` : '';
  }
}

// ---------------- dining car: grid menu, ordering, dishes ----------------
function spend(n, why) { S.pts = Math.round((S.pts - n) * 10) / 10; save(); updateUI(); if (why) sub(fmtMoney(-n), why, 3); }
function openMenu(kind, free, note) {
  const m = MENU[kind], dlg = $('#dlgMenu');
  $('#mT').textContent = m.zh; $('#mRu').textContent = m.ru; $('#mPts').textContent = fmtMoney(S.pts);
  $('#mNote').textContent = note || m.note || (free ? '早餐已包含在车票里，选一样就好。' : '午餐和晚餐用现金购买，点哪样乘务员就把哪样放到你桌上。');
  $('#mGrid').innerHTML = m.items.map((it, i) => { const p = free ? 0 : it.price, poor = p > S.pts || !!(it.amen && S.amen && S.amen[it.amen]); return `<button class="dish" data-i="${i}" ${poor ? 'disabled title="钱不够"' : ''}><span class="p ${p ? '' : 'free'}">${p ? fmtMoney(p) : '免费'}</span><span class="e">${it.e}</span><div class="zh">${it.zh}</div><div class="ru">${it.ru}</div><div class="d">${it.d}</div></button>`; }).join('');
  return new Promise(res => {
    const done = it => { dlg.onclose = null; dlg.oncancel = null; if (dlg.open) dlg.close(); res(it); };
    $('#mGrid').querySelectorAll('.dish').forEach(b => b.onclick = () => { const it = m.items[+b.dataset.i], p = free ? 0 : it.price; if (p > S.pts || (it.amen && S.amen && S.amen[it.amen])) return; if (p) spend(p, `${it.zh} ${fmtMoney(-p)}`); sound.chime && sound.beep(true); done(it); });
    $('#mNo').onclick = () => done(null); dlg.oncancel = e => { e.preventDefault(); done(null); };
    dlg.showModal();
  });
}
function orderMeal() {
  if (!ride || stage !== 'riding' || !interior) return;
  if (dine || (visit && visit.api.cls === 'dining')) { dinerOrder(); return; }
  if (visit) { sub('', '在别的车厢。回座位点餐，或者去餐车吃', 3); return; }
  if (scn) { sub('Проводник сейчас занят.', '乘务员正在忙，稍后再点。', 3); return; }
  if (walk) { sub('', '先回座位再点餐', 2.5); return; }
  if (foods.some(f => f.kind === 'meal')) { sub('', foods.some(f => f.kind === 'meal' && f.eat.left() > 0) ? '桌上的饭还没吃完' : '先按 C 请乘务员收走餐盘', 3); return; }
  const h = (clockMin() / 60) % 24, k = h >= 5 && h < 11 ? 'breakfast' : h >= 11 && h < 16.5 ? 'lunch' : h >= 21 || h < 5 ? 'supper' : 'dinner';
  staffVisit('staff', { id: 'order', item: k, menu: k, order: true, bubble: 'Меню, пожалуйста!' });
}
// ---------------- station lamp light rig: real lights at the nearest platform lamps at night ----------------
const stLights = [0, 1, 2, 3].map(() => { const p = new THREE.PointLight('#ffd49a', 0, 34, 1.5); scene.add(p); return p; });
const stTmp = new THREE.Vector3(); let stPrune = 0;
function stationLightTick(dt) {
  const k = THREE.MathUtils.smoothstep(nightK, .25, .6) * (1 - tunnelK);
  if ((stPrune += dt) > 1 && world.stationLamps) { stPrune = 0; world.stationLamps = world.stationLamps.filter(l => { let o = l; while (o.parent) o = o.parent; return o === scene; }); }
  const cand = [];
  if (k > 0 && world.stationLamps) for (const l of world.stationLamps) { l.getWorldPosition(stTmp); const d = Math.abs(stTmp.x - camera.position.x); if (d < 90) cand.push([d, stTmp.x, stTmp.y, stTmp.z]); }
  cand.sort((a, b) => a[0] - b[0]);
  stLights.forEach((p, i) => { const c = cand[i]; if (c) { p.position.set(c[1], c[2] - .35, c[3] + .2); p.intensity = 55 * k; } else p.intensity = 0; });
}

// ---------------- drinking tea (T, or now and then on a break) ----------------
let drink = null, drinkHead = 0;
const dTmp = new THREE.Vector3(), dQ = new THREE.Quaternion(), dQ2 = new THREE.Quaternion(), YAX = new THREE.Vector3(0, 1, 0);
function drinkTea(auto = false) {
  if (!interior || !interior.tea || drink || eating || walk || (scn && (scn.cam || !scn.inside)) || view !== 'cabin' || look.turnTarget) return false;
  const tg = interior.tea;
  if (tg.userData.level < .08) { if (!auto) sub('Чай закончился…', '茶喝完了，等乘务员再送一杯吧', 3); return false; }
  drink = { t: 0, home: tg.position.clone(), q0: tg.quaternion.clone(), sipped: false }; return true;
}
function drinkTick(dt) {
  const tg = interior && interior.tea;
  if (!drink || !tg) { drinkHead *= Math.max(0, 1 - dt * 4); return; }
  if ((scn && (scn.cam || !scn.inside)) || look.turnTarget || view !== 'cabin') { tg.position.copy(drink.home); tg.quaternion.copy(drink.q0); drink = null; return; }
  drink.t += dt; const t = drink.t, D = 4.6;
  // lift 0-1.2s, sip 1.2-3.0s, put down 3.0-4.6s
  const up = t < 1.2 ? easeIO(t / 1.2) : t < 3.0 ? 1 : 1 - easeIO(Math.min(1, (t - 3.0) / 1.6));
  const tilt = t < 1.0 ? 0 : t < 1.6 ? easeIO((t - 1.0) / .6) : t < 2.7 ? 1 : t < 3.3 ? 1 - easeIO((t - 2.7) / .6) : 0;
  // in front of the mouth, a bit low and to the right hand
  dTmp.set(.03, -.1 + .02 * tilt, -.24 + .04 * tilt).applyQuaternion(camera.quaternion).add(camera.position); interior.group.worldToLocal(dTmp);
  const arc = Math.sin(up * Math.PI) * .06;
  tg.position.lerpVectors(drink.home, dTmp, up); tg.position.y += arc - .03 * tilt;
  const yaw = Math.atan2(interior.eye.x - tg.position.x, interior.eye.z - tg.position.z);
  dQ.setFromAxisAngle(YAX, yaw); dQ2.setFromAxisAngle(XAX, .75 * tilt * up); dQ.multiply(dQ2);
  tg.quaternion.copy(drink.q0).slerp(dQ, Math.min(1, up * 1.5));
  drinkHead = .07 * tilt * up;
  if (!drink.sipped && t > 1.5) { drink.sipped = true; sound.sip && sound.sip(); tg.userData.setLevel(tg.userData.level - .16); needsGain('food', NEED.sip); if (S.teaBags > 0) { S.teaBags--; award(1); } }
  if (t >= D) { tg.position.copy(drink.home); tg.quaternion.copy(drink.q0); drink = null; sound.clink && sound.clink(); }
}

// ---------------- ride lifecycle ----------------
let previewRoute = null;
// ---------------- the station hall: every ride starts at the entrance; find the ticket gate, have the ticket checked, go to the platform ----------------
const HALL_AT = new THREE.Vector3(0, 0, 300);              // the hall stands apart from the track, closed in: nothing of the world shows
function hallStart(route) {
  const dm = Math.round(ride.clock0 || 0) % 1440, st = route.a;
  const api = buildHall({ cn: isCnStation(route.a), night: nightK > .5, stRu: st.name.replace(/ \(.+\)/, ''), stZh: st.zh, dep: String(Math.floor(dm / 60)).padStart(2, '0') + ':' + String(dm % 60).padStart(2, '0'), destRu: route.b.name.replace(/ \(.+\)/, ''), trainName: route.day ? route.train : (TRAIN_NAME[route.line.id] || 'Россия'), plat: String(1 + (route.a.id.length * 3 + (ride.car ? ride.car.length : 0)) % 6) });
  api.group.position.copy(HALL_AT); scene.add(api.group);
  hall = { api, route, x: HALL.START.x, z: HALL.START.z, yaw: HALL.START.yaw, pitch: -.03, vel: new THREE.Vector3(), bob: 0, hintS: '', near: null, nearShop: false, busy: false, t: 0 };
  applyVisibility(); ml.want = true; fade(false);
  sub('Добро пожаловать на вокзал!', `欢迎来到${st.zh}站。穿过大厅，找到前方的检票口（闸机），按 E 检票，再去站台上车。WASD 走动，鼠标转头`, 9);
}
function hallEnd() {
  if (!hall) return;
  scene.remove(hall.api.group); hall.api.group.traverse(o => { if (o.isMesh) { o.geometry.dispose(); const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => { for (const k of ['map', 'emissiveMap']) m[k] && m[k].dispose(); m.dispose(); }); } });
  hall = null; $('#walkHint').classList.remove('on'); applyVisibility();
}
function hallCamera(dt) {
  const sp = Math.min(1, Math.hypot(hall.vel.x, hall.vel.z) / 1.5);
  camera.position.set(HALL_AT.x + hall.x, 1.62 + Math.sin(hall.bob * 2) * .022 * sp, HALL_AT.z + hall.z);
  camera.rotation.set(hall.pitch, hall.yaw, Math.sin(hall.bob) * .004 * sp, 'YXZ');
  camera.fov += (look.fov - camera.fov) * Math.min(1, dt * 6); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
}
function hallTick(dt) {
  if (!hall) return;
  if (!ride || stage !== 'boarding') { hallEnd(); return; }
  const H = hall, A = H.api; H.t += dt; A.update(dt, H.t);
  if (!H.busy) {
    const f = clamp((keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - pad.y, -1, 1), sd = clamp((keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + pad.x, -1, 1);
    const fx = -Math.sin(H.yaw), fz = -Math.cos(H.yaw), rx = Math.cos(H.yaw), rz = -Math.sin(H.yaw), run = keys.ShiftLeft || keys.ShiftRight ? 1.6 : 1;
    const tx = (fx * f + rx * sd) * 1.5 * run, tz = (fz * f + rz * sd) * 1.5 * run;
    H.vel.x += (tx - H.vel.x) * Math.min(1, dt * 8); H.vel.z += (tz - H.vel.z) * Math.min(1, dt * 8);
    const c = A.clamp(H.x + H.vel.x * dt, H.z + H.vel.z * dt, H.z); H.x = c.x; H.z = c.z;
    const sp = Math.hypot(H.vel.x, H.vel.z), step = dt * sp * 5.2; H.bob += step;
    if (sp > .3 && Math.floor(H.bob / Math.PI) !== Math.floor((H.bob - step) / Math.PI)) sound.step(.45);
  }
  // after the gate: the lane closes behind me
  if (A.passed && !A.crossed && H.z < HALL.GATE_Z - 1.1) { A.crossed = true; A.closeLane(); A.lane = -1; sub('', '检票通过。往前走，从正前方的玻璃门去站台，按 E 出站台上车', 5); }
  H.near = null;
  if (!A.passed) HALL.LANES.forEach((lx, i) => { if (Math.abs(H.x - lx) < .55 && H.z > HALL.GATE_Z + .8 && H.z < HALL.GATE_Z + 2.4) H.near = { lane: i }; });
  const atDoor = Math.abs(H.x - HALL.DOOR_X) < 3.2 && H.z < HALL.DOOR_Z + 1.9;
  H.nearShop = !!A.shop && Math.hypot(H.x - A.shop.x, H.z - A.shop.z) < 1.5;
  const hs = H.busy ? '' : H.near ? 'E 在闸机上刷票检票' : H.nearShop ? 'E 去小卖部买东西（买了放进行李包，按 B 查看）' : atDoor ? (A.passed ? 'E 去站台，上车' : 'E 去站台（要先检票）') : '';
  if (hs !== H.hintS) { H.hintS = hs; $('#walkHint').textContent = hs; $('#walkHint').classList.toggle('on', !!hs); }
}
function hallUse() {
  const H = hall; if (!H || H.busy) return; const A = H.api;
  if (H.nearShop && !H.near) { openShop(H.route.a, 'kiosk'); return; }
  if (H.near) {
    H.busy = true; H.vel.set(0, 0, 0); const i = H.near.lane;
    sub('Приложите билет к считывателю.', '把车票贴在读卡器上……', 3); if (S.tts) say('Приложите билет к считывателю.');
    setTimeout(() => { if (!hall) return; sound.beep(true); A.openLane(i); A.passed = true; H.busy = false; sub('Проходите!', '检票通过，绿灯亮了——从闸机中间走过去', 4); }, 900);
  } else if (Math.abs(H.x - HALL.DOOR_X) < 3.2 && H.z < HALL.DOOR_Z + 1.9) {
    if (!A.passed) { sound.beep(false); sub('Сначала пройдите контроль.', '还没检票。先回到检票口，在闸机上刷票', 3); return; }
    H.busy = true; $('#walkHint').classList.remove('on'); fade(true); sound.step(.8);
    const r = H.route; setTimeout(() => { hallEnd(); if (ride && stage === 'boarding' && ride.route === r) boardingScene(r); }, 700);
  } else sub('', A.passed ? '往前走，从玻璃门去站台' : '前方的闸机就是检票口，走到闸机前按 E 刷票', 2.5);
}


// ---------------- a ride survives closing the tab / app: it is saved every few seconds and picked up again on the next launch ----------------
// While closed, the train keeps running on real time: on reopening the ride jumps ahead, focus minutes in the gap count, and if the
// train has arrived meanwhile the ride is settled as arrived.
let rideSavedAt = 0;
function saveRide() {
  if (!ride || stage === 'boarding') return;
  const r = ride.route;
  S.cur = { v: 1, a: r.a.id, b: r.b.id, car: ride.car, t: ride.t, kmPaid: ride.kmPaid || 0, pts: ride.pts,
    sleep: !!ride.sleep, nap: !!ride.nap, napUntil: ride.napUntil || 0, insp: ride.insp, clock0: ride.clock0, date: ride.date, from: ride.from,
    lug: ride.lug || null, needs: ride.needs, fired: [...ride.fired], bf: [...ride.bf], ann: [...ride.ann], boarded: [...ride.boardedStops], planCur: ride.planCur, plan: ride.plan || null, alight: ride.alight || null, plat: plat ? plat.st.id : null, weather, wall: Date.now() };
  rideSavedAt = performance.now(); save();
}
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveRide(); });
addEventListener('pagehide', saveRide);
function resumeRide() {
  const c = S.cur; if (!c || c.v !== 1) return false;
  const a = ST[c.a], b = ST[c.b], car = CAR(c.car);
  if (!a || !b) { S.cur = null; save(); return false; }
  const r = mkRoute(a, b, car.id); if (!r || r.err) { S.cur = null; save(); return false; }
  let gap = Math.max(0, (Date.now() - (c.wall || Date.now())) / 1000), endNote = null;
  if (c.alight || c.plat) {            // booked to get off / was out on the platform: did that stop come (and go) while away?
    const i = r.pts.findIndex(p => p.st.id === (c.plat || c.alight) && p.t + 1 >= (c.plat ? 0 : c.t)), pt = r.pts[i];
    if (pt) {
      const dep = pt.t + (pt.dwell || 0);
      if (c.plat && c.t + gap * XS >= dep - 1) { gap = Math.max(0, (pt.t + 1 - c.t) / XS); endNote = `发车时你不在车上：列车开走了，你留在了 ${pt.st.zh} 站，这趟行程按放弃结算。`; }
      else if (c.alight && c.t + gap * XS >= pt.t) { gap = Math.max(0, (pt.t + 1 - c.t) / XS); endNote = `你离开期间列车到了 ${pt.st.zh}，你按计划在这站下了车。`; }
    }
  }
  const km0 = routeAt(r, c.t).km;
  ride = { route: r, car: car.id, t: c.t, kmPaid: c.kmPaid != null ? c.kmPaid : Math.floor(km0 / 5) * 5, sleep: false, sleepK: 0, awake: false, done: false, fired: new Set(c.fired), pts: c.pts || 0,
    nextFreight: 45 + Math.random() * 60, insp: c.insp, ann: new Set(c.ann), boardedStops: new Set(c.boarded), bf: new Set(c.bf), collectAt: 0,
    clock0: c.clock0, date: c.date, from: c.from, planCur: c.planCur, plan: c.plan || null, napUntil: c.napUntil, alight: c.alight || null, lug: c.lug || null, needs: c.needs && typeof c.needs.clean === 'number' ? { ...needsNew(), ...c.needs } : needsNew() };
  if (needsOn()) for (const k of ['clean', 'food']) { const per = k === 'clean' ? NEED.cleanPerH : NEED.foodPerH, o = ride.needs[k]; ride.needs[k] = Math.max(o - per * gap * XS / 3600 * NEED.awayK, Math.min(o, NEED.awayFloor)); }
  ride.needsLv = { clean: needsLv(ride.needs.clean), food: needsLv(ride.needs.food) };
  // while closed the train kept running at normal speed: the km covered meanwhile earn points on resuming
  const night = mm => { const h = ((mm % 1440) + 1440) % 1440; return h >= 23 * 60 || h < 7 * 60; };
  ride.t = c.t + gap * XS; TS = 1;
  const gotKm = Math.max(0, Math.round(routeAt(r, Math.min(ride.t, r.sec)).km - km0));
  setupInterior(car.id); setupTrain(r, car.id); prepareWorld(r);
  weather = c.weather || pickWeather(); applyVisibility();
  $('#plan').classList.add('hide'); $('#toggle').style.display = 'block'; $('#hud').style.display = 'block'; $('#go').textContent = '下车（放弃行程）';
  stage = 'riding'; rideT = ride.t; setView('cabin');
  const got = payKm(routeAt(r, Math.min(ride.t, r.sec)).km);
  const away = gap >= 3600 ? `${Math.floor(gap / 3600)} 小时 ${Math.round(gap % 3600 / 60)} 分钟` : `${Math.max(1, Math.round(gap / 60))} 分钟`;
  if (endNote) { ride.awayNote = endNote; ride.alighting = true; setTimeout(() => { if (ride) finishRide(false); }, 300); }
  else if (ride.t >= r.sec) {                                        // arrived while away
    // the normal arrival (announcement, getting off) runs on the next tick; the summary says what happened meanwhile
    ride.awayNote = `你离开的 ${away}里，列车已经到达 ${r.b.zh}` + (gotKm ? `，又开了 ${gotKm} км` : '') + '。';
  } else {
    if (c.sleep && (c.nap ? absMin() < c.napUntil : night(absMin()))) { ride.napUntil = c.napUntil; setSleep(true, c.nap ? 'nap' : 'key'); }
    sub('С возвращением!', gap > 90 ? `欢迎回来。你离开了 ${away}，火车一直在开` + (gotKm ? `，又开了 ${gotKm} км ${fmtMoney(got, true)}` : '') : '欢迎回来，继续这趟车', 7);
    ml.want = true; if (NATIVE_MOUSE) setTimeout(lockMouse, 400);
  }
  rideSavedAt = performance.now();
  return true;
}
// ---------------- in-page yes/no box (window.confirm is refused in the online viewer) ----------------
function askBox(text, ok = '确定', no = '取消') {
  return new Promise(res => {
    const d = $('#dlgAsk'); $('#askT').innerHTML = text; $('#askOk').textContent = ok; $('#askNo').textContent = no;
    const done = v => { d.close(); $('#askOk').onclick = $('#askNo').onclick = null; d.oncancel = null; res(v); };
    $('#askOk').onclick = () => done(true); $('#askNo').onclick = () => done(false); d.oncancel = e => { e.preventDefault(); done(false); };
    d.showModal();
  });
}
window.askBox = askBox;

// ---------------- getting off: only at a station ----------------
// While moving, "下车" books getting off at the next stop. While standing at a station you can get off right away,
// or walk out through the open door onto the platform; if the train leaves without you, the ride ends there.
function stopNow() { if (!ride) return null; const st = routeAt(ride.route, ride.t); return st.atStation && st.atStation.stop && !st.atStation.st.loop && st.dwellLeft !== undefined ? { pt: st.atStation, left: st.dwellLeft } : null; }
function nextStopPt() { const r = ride.route, st = routeAt(r, ride.t); return r.pts.find((p, i) => i > st.i && (p.stop || i === r.pts.length - 1)); }
function updateGoBtn() {
  const b = $('#go'); let t;
  if (!ride) t = '检票上车';
  else if (stage !== 'riding') t = '下车';
  else if (stopNow()) t = `在本站下车（${stopNow().pt.st.zh}）`;
  else if (ride.alight) t = `取消：${ST[ride.alight].zh} 下车`;
  else t = '下一站下车';
  if (b.textContent !== t) b.textContent = t;
}
async function getOffBtn() {
  if (ride && stage === 'boarding') {          // not on the train when it leaves = the ride is given up
    if (await askBox('不坐这趟车了？<br>列车发车时你不在车上，这趟行程按放弃结算。', '不坐了', '上车') && ride && stage === 'boarding') { ride.awayNote = '发车前你没有上车，这趟行程按放弃结算。'; if (scn && scn.cleanup) scn.cleanup(); scn = null; fade(false); finishRide(false); }
    return;
  }
  if (!ride || stage !== 'riding' || ride.alighting) return;
  if (plat) { if (await askBox(`就在 <b>${plat.st.zh}</b> 站下车，不回车上了？<br>没有到站奖励。`, '下车', '再想想')) alightHere(`你在 ${plat.st.zh} 站下了车。`); return; }
  const here = stopNow();
  if (here) {
    if (await askBox(`在 <b>${here.pt.st.zh}</b>（${here.pt.st.name.replace(/ \(.+\)/, '')}）下车？<br>这趟车就到这里，没有到站奖励。`, '下车', '继续坐')) alightHere('你在停站时下了车。');
    return;
  }
  if (ride.alight) { ride.alight = null; sub('Хорошо, едем дальше.', '好的，不下车了，继续坐下去', 3); updateGoBtn(); return; }
  const r = ride.route, nx = nextStopPt();
  if (!nx || nx === r.pts[r.pts.length - 1]) { sub('', `下一站就是终点站 ${r.b.zh}，坐到终点还有到站奖励`, 4); return; }
  const mins = Math.max(1, Math.round((nx.t - ride.t) / 60 / xs()));
  if (await askBox(`列车行驶中不能下车。<br>要在下一站 <b>${nx.st.zh}</b> 下车吗？大约 ${mins} 分钟后到，没有到站奖励。`, `在 ${nx.st.zh} 下车`, '不下了')) {
    if (!ride) return;
    ride.alight = nx.st.id; updateGoBtn();
    sub(`Выходите на станции ${nx.st.name.replace(/ \(.+\)/, '')}.`, `好的，到 ${nx.st.zh} 你就下车（再按一次可以取消）`, 5);
  }
}
function alightHere(note) {
  if (!ride || ride.alighting === true) return;
  ride.alighting = true; ride.awayNote = note;
  if (plat) leavePlatform();
  fade(true);
  setTimeout(() => { if (ride) finishRide(false); fade(false); }, 900);
}

// ---------------- standing on the platform during a stop ----------------
let plat = null;
const PLAT_DOOR = { x: 11.15, z: -2.05 }, PLAT_Y = .9;
function canStepOut() { const h = stopNow(); return !!(h && walk && walk.geo.spots.door && h.left / xs() > 6 && doorsOpenK > .6 && walk && walk.k >= 1 && !walk.busy); }
function stepOut() {
  if (!canStepOut()) return;
  const h = stopNow();
  walk.busy = true; fade(true); sound.step(.8);
  setTimeout(() => {
    if (!ride || !walk) { fade(false); return; }
    // whatever was in my hands goes back where it was
    const held = walk.held;
    if (held.L) { const tg = held.L.obj, home = tg.userData.home; interior.group.attach(tg); tg.position.copy(home.p); tg.quaternion.copy(home.q); }
    if (held.R) { const o = held.R.obj, n = foods.filter(f => f.kind === 'snack').length, p = snackSpot(n); interior.group.attach(o); o.position.copy(p); o.quaternion.copy(faceMeQ(p)); addFood(o, 'snack'); }
    if (visit) { visit = null; dineOrder = null; walkers.forEach(w => w.p.root.visible = true); }          // got off from another car: back to my own car's door
    walk = null; $('#walkUI').classList.remove('on'); $('#walkHint').classList.remove('on'); layoutCars(false);
    plat = { x: PLAT_DOOR.x - .3, z: -2.75, yaw: -.55, pitch: -.04, vel: new THREE.Vector3(), bob: 0, st: h.pt.st, warned: false, hintS: '' };
    $('#platUI').classList.add('on'); $('#platN').textContent = h.pt.st.zh;
    applyVisibility(); fade(false);
    sub(`Станция ${h.pt.st.name.replace(/ \(.+\)/, '')}.`, `你下到了 ${h.pt.st.zh} 站的站台。想抽烟可以按 X（只限站台）。发车前回到车门口按 E 上车，不然列车会开走`, 6);
  }, 500);
}
function boardAgain() {
  if (!plat) return;
  const hadCig = !!cig, bag = plat.bag || [];
  fade(true); sound.step(.8);
  setTimeout(() => {
    leavePlatform();
    if (ride && stage === 'riding') {
      toggleWalk();
      if (walk) { const d = walk.geo.spots.door; walk.k = 1; walk.pos.set(d.x, 0, d.z); walk.yaw = Math.PI / 2 + .3; walk.pitch = -.05; }
      // what I bought on the platform: one in my hand, the rest straight onto my table
      bag.forEach((id, i) => {
        const o = makeSnack(id);
        if (i === 0 && walk && !walk.held.R) { interior.group.add(o); o.position.set(walk.pos.x, 1.1, walk.pos.z); walk.held.R = { obj: o, k: 0, from: o.position.clone() }; }
        else { const p = snackSpot(foods.filter(f => f.kind === 'snack').length); interior.group.add(o); o.position.copy(p); o.quaternion.copy(faceMeQ(p)); addFood(o, 'snack'); }
      });
      sub('С возвращением в вагон!', hadCig ? '上车前把烟掐了（车厢里禁止吸烟）。Shift 回座位' : '回到车上了。Shift 回座位', 3);
    }
    fade(false);
  }, 500);
}
function leavePlatform() { cigReset(); for (const s of puffs) { s.visible = false; s.userData.t = 9; } plat = null; $('#platUI').classList.remove('on'); $('#walkHint').classList.remove('on'); applyVisibility(); }
function platTick(dt) {
  if (!plat) return;
  if (!ride || stage !== 'riding') { leavePlatform(); return; }
  const h = stopNow();
  if (!h || h.left / xs() < 1.2) {                         // the doors shut and the train pulls out without me
    const st = plat.st;
    sub('Поезд ушёл.', `列车开走了——你留在了 ${st.zh} 站` + (LOST_LUGGAGE ? '。你的行李箱跟着火车走了，包里的东西少了一半' : ''), 6); sound.horn && sound.horn();
    if (LOST_LUGGAGE) { for (const id of Object.keys(S.inv)) if (GOOD[id] && GOOD[id].use !== 'souv') { S.inv[id] >>= 1; if (!S.inv[id]) delete S.inv[id]; } save(); }
    alightHere(`发车时你不在车上：列车开走了，你留在了 ${st.zh} 站，这趟行程按放弃结算。`);
    return;
  }
  const left = Math.ceil(h.left / xs());
  $('#platT').textContent = left > 90 ? `停站还有 ${Math.round(left / 60)} 分钟` : `${left} 秒后发车`;
  if (left <= 30 && !plat.warned) { plat.warned = true; sub('Поезд скоро отправится!', cig ? '还有 30 秒发车——掐了烟快回车上！' : '还有 30 秒发车，快回车上！', 4); }
  // walk on the platform
  const f = clamp((keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - pad.y, -1, 1), sd = clamp((keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + pad.x, -1, 1);
  const fx = -Math.sin(plat.yaw), fz = -Math.cos(plat.yaw), rx = Math.cos(plat.yaw), rz = -Math.sin(plat.yaw);
  const tx = (fx * f + rx * sd) * 1.35, tz = (fz * f + rz * sd) * 1.35;
  plat.vel.x += (tx - plat.vel.x) * Math.min(1, dt * 8); plat.vel.z += (tz - plat.vel.z) * Math.min(1, dt * 8);
  plat.x = clamp(plat.x + plat.vel.x * dt, PLAT_DOOR.x - 16, PLAT_DOOR.x + 16); { const pk = plat.pk || 0, c = platZ(pk); plat.z = clamp(plat.z + plat.vel.z * dt, pk ? c - 2.45 : -7.1, pk ? c + 2.45 : -2.45); }
  const sp = Math.hypot(plat.vel.x, plat.vel.z); plat.bob += dt * sp * 5.2;
  if (sp > .3 && Math.floor(plat.bob / Math.PI) !== Math.floor((plat.bob - dt * sp * 5.2) / Math.PI)) sound.step(.45);
  const near = !plat.pk && Math.abs(plat.x - PLAT_DOOR.x) < 1.3 && plat.z > -3.6;
  plat.nearV = !near && !!vendor && Math.hypot(plat.x - vendor.front.x, plat.z - vendor.front.z) < 1.1;
  plat.tr = !near && !plat.nearV ? nearFarTrain() : null; plat.nearT = !!plat.tr;
  plat.nearU = !near && !plat.nearV && !plat.nearT ? nearUnderpass() : null;
  const hs = near ? 'E 回到车上' : plat.nearV ? (vendor.kind === 'babushka' ? 'E 跟大妈买点吃的' : vendor.kind === 'cart' ? 'E 在小推车买东西' : 'E 去售货亭买东西') : plat.nearT ? `E 换乘这趟车（${plat.tr.k + 1} 道 · 开往 ${plat.tr.d.b.zh}）` : plat.nearU ? 'E 走地下通道去别的站台' : '';
  if (hs !== plat.hintS) { plat.hintS = hs; $('#walkHint').textContent = hs; $('#walkHint').classList.toggle('on', !!hs); }
  plat.near = near;
}
function platCamera(dt) {
  const sp = Math.min(1, Math.hypot(plat.vel.x, plat.vel.z) / 1.35);
  camera.position.set(plat.x, PLAT_Y + 1.62 + Math.sin(plat.bob * 2) * .022 * sp, plat.z);
  camera.rotation.set(plat.pitch + (cig ? cig.tilt : 0), plat.yaw, Math.sin(plat.bob) * .004 * sp, 'YXZ');
  camera.fov += (look.fov - camera.fov) * Math.min(1, dt * 6); camera.updateProjectionMatrix();
  camera.updateMatrixWorld(); cigTick(dt);
}
// ---------------- a cigarette on the platform (X): only out here, never in the car; no points, just the moment ----------------
// Built and drawn in camera space: the rig follows the camera, the hand moves between poses. Smoke lives in the world and stays behind.
let cig = null, cigRig = null;
const CIG = { R: .0039, F: .024, P: .06 };                  // radius, filter, tobacco length (m)
const _cq = new THREE.Quaternion(), _cm = new THREE.Matrix4(), _cx = new THREE.Vector3(), _cy = new THREE.Vector3(), _cz = new THREE.Vector3();
function hdr(r, g, b) { return new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) }); }
function buildCigRig() {
  const rig = new THREE.Group(); rig.visible = false; scene.add(rig);
  // the hand: cigarette along local +X (tip side = back of the hand), fingers along +Y, side by side along Z
  const hand = new THREE.Group(); rig.add(hand);
  // (no hand drawn: like the glass and the cutlery elsewhere, things simply float where the hand would hold them)
  // the cigarette: along +X from the filter end
  const cg = new THREE.Group(); cg.position.set(-.028, .02, 0); hand.add(cg);
  const cyl = (r, len, mat) => { const g = new THREE.CylinderGeometry(r, r, len, 14, 1); g.rotateZ(-Math.PI / 2); g.translate(len / 2, 0, 0); return new THREE.Mesh(g, mat); };
  const filter = cyl(CIG.R, CIG.F, new THREE.MeshStandardMaterial({ color: '#c98b52', roughness: .7 })); cg.add(filter);
  const ring = cyl(CIG.R * 1.01, .0012, new THREE.MeshStandardMaterial({ color: '#cdb06a', roughness: .35, metalness: .6 })); ring.position.x = CIG.F - .0014; cg.add(ring);
  const paper = cyl(CIG.R, 1, new THREE.MeshStandardMaterial({ color: '#f3f0e8', roughness: .82 })); paper.position.x = CIG.F; cg.add(paper);
  const ember = new THREE.Mesh(new THREE.CylinderGeometry(CIG.R * .98, CIG.R * .9, .0026, 14).rotateZ(-Math.PI / 2), hdr(3, .8, .15)); cg.add(ember);
  const ash = cyl(CIG.R * .93, 1, new THREE.MeshStandardMaterial({ color: '#9c9994', roughness: 1 })); cg.add(ash);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex(), color: '#ff7a2a', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 })); halo.scale.setScalar(.022); cg.add(halo);
  // a cheap plastic lighter (held by the other hand, coming up from below)
  const lt = new THREE.Group(); lt.visible = false; rig.add(lt);
  const body = new THREE.Mesh(new THREE.BoxGeometry(.024, .066, .012), new THREE.MeshStandardMaterial({ color: '#b3262b', roughness: .25 })); body.position.y = -.04; lt.add(body);
  const hood = new THREE.Mesh(new THREE.BoxGeometry(.025, .013, .013), new THREE.MeshStandardMaterial({ color: '#a2a6ab', roughness: .3, metalness: .85 })); hood.position.y = -.0005; lt.add(hood);
  const flame = new THREE.Group(); flame.position.y = .006; lt.add(flame);
  const fo = new THREE.Mesh(new THREE.ConeGeometry(.0045, .022, 10).translate(0, .011, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 2.2, .5), transparent: true, opacity: .85, depthWrite: false })); flame.add(fo);
  const fi2 = new THREE.Mesh(new THREE.ConeGeometry(.0022, .009, 8).translate(0, .0045, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(.6, 1.1, 4), transparent: true, opacity: .8, depthWrite: false })); flame.add(fi2);
  for (const o of [rig]) o.traverse(m => { if (m.isMesh) { m.castShadow = false; m.receiveShadow = false; m.frustumCulled = false; } });
  return { rig, hand, cg, paper, ember, ash, halo, lt, flame };
}
let _smokeTex = null;
function smokeTex() {
  if (_smokeTex) return _smokeTex;
  const c = T.canvas(64, 64), x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 1, 32, 32, 31);
  g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(.45, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return _smokeTex = new THREE.CanvasTexture(c);
}
// smoke: a pool of soft sprites in the world
const puffs = [];
function puff(at, vel, life, s0, s1, op) {
  if (!puffs.length) for (let i = 0; i < 160; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex(), transparent: true, depthWrite: false, opacity: 0 })); s.visible = false; s.renderOrder = 3; scene.add(s); s.userData = { t: 9, life: 1 }; puffs.push(s); }
  const s = puffs.reduce((a, b) => (b.userData.t / b.userData.life > a.userData.t / a.userData.life ? b : a));
  Object.assign(s.userData, { t: 0, life, s0, s1, op, v: vel.clone(), rot: (Math.random() - .5) * .8 });
  s.position.copy(at); s.material.rotation = Math.random() * 6.28; s.visible = true;
}
const cigWind = new THREE.Vector3();
function puffTick(dt) {
  const L = .9 - .65 * nightK;                               // smoke isn't lit by itself: darker at night
  for (const s of puffs) {
    const u = s.userData; if (u.t >= u.life) { if (s.visible) s.visible = false; continue; }
    u.t += dt; const k = Math.min(1, u.t / u.life);
    u.v.multiplyScalar(Math.exp(-dt * 1.6)); u.v.y += dt * .05;                       // a puff slows down, warm smoke rises
    s.position.addScaledVector(u.v, dt).addScaledVector(cigWind, dt * Math.min(1, u.t * .8));
    s.scale.setScalar(u.s0 + (u.s1 - u.s0) * Math.sqrt(k));
    s.material.rotation += u.rot * dt; s.material.color.setScalar(L);
    s.material.opacity = u.op * Math.min(1, u.t * 6) * (1 - k) * (1 - k);
  }
}
// poses, in camera space: where the filter end sits, where the cigarette points, which way the fingers go
const POSE = {
  off: { o: [.2, -.46, -.3], d: [-.6, .25, -.75], up: [.15, 1, .1] },
  hold: { o: [.075, -.17, -.38], d: [-.62, .3, -.72], up: [.25, 1, .12] },
  mouth: { o: [.004, -.047, -.05], d: [.2, -.18, -1], up: [-.12, 1, .15], filter: true },
};
function poseQ(p, out) {
  _cx.fromArray(p.d).normalize(); _cy.fromArray(p.up); _cy.addScaledVector(_cx, -_cy.dot(_cx)).normalize(); _cz.crossVectors(_cx, _cy);
  return out.setFromRotationMatrix(_cm.makeBasis(_cx, _cy, _cz));
}
function poseO(p, q, out) {                                     // "mouth" is given by the filter end; turn it into the hand's origin
  out.fromArray(p.o); if (p.filter) out.add(_cx.set(.028, -.02, 0).applyQuaternion(q)); return out;
}
const CIG_SEQ = { raise: .8, light: 2.1, lower: .85, up: .75, drag: 1.5, flick: .45, out: .9 };
function cigStart() {
  if (!plat) return;
  if (cig) { cigOut(false); return; }
  if (!cigRig) cigRig = buildCigRig();
  cigRig.paper.scale.x = CIG.P; cigRig.ash.scale.x = .0001;
  cig = { ph: 'raise', t: 0, burn: 0, ash: 0, lit: 0, glow: 0, drags: 0, hold: 0, tilt: 0, from: null, to: 'mouth', exh: 0, wisp: 0 };
  const a = Math.random() * 6.28; cigWind.set(Math.cos(a) * .12, 0, Math.sin(a) * .06);
  cigRig.rig.visible = true; cigFrom('off');
  sub('', '点上一根。X 掐灭 · 发车前记得回到车上', 3);
}
function cigFrom(p) {                                           // start a move from the current pose (or a named one) to cig.to
  const q = new THREE.Quaternion(), o = new THREE.Vector3();
  if (typeof p === 'string') { poseQ(POSE[p], q); poseO(POSE[p], q, o); } else { q.copy(cigRig.hand.quaternion); o.copy(cigRig.hand.position); }
  cig.from = { q, o };
}
function cigGo(ph, to) { cig.ph = ph; cig.t = 0; cigFrom(null); if (to) cig.to = to; }
function cigOut(quiet, why) {
  if (!cig || cig.ph === 'out') return;
  cig.why = why || (cig.burn >= 1 ? '抽完了，烟头按灭在站台的垃圾桶里' : '把烟掐了，烟头扔进站台的垃圾桶');
  if (quiet) { cigReset(); return; }
  cigRig.lt.visible = false; cigGo('out', 'off');
}
function cigReset() { cig = null; if (cigRig) { cigRig.rig.visible = false; cigRig.lt.visible = false; } }
function cigTick(dt) {
  if (puffs.length) puffTick(dt);
  if (!cig) return;
  if (!plat) { cigReset(); return; }
  const R = cigRig, c = cig; c.t += dt;
  R.rig.position.copy(camera.position); R.rig.quaternion.copy(camera.quaternion);
  const T0 = CIG_SEQ[c.ph] || 1, k = Math.min(1, c.t / T0);
  // the hand moves along to the target pose
  const tp = POSE[c.to], tq = poseQ(tp, new THREE.Quaternion()), to = poseO(tp, tq, new THREE.Vector3());
  const mv = c.ph === 'hold' || c.ph === 'flick' ? 1 : easeIO(Math.min(1, c.t / Math.min(T0, .8)));
  R.hand.quaternion.copy(c.from.q).slerp(tq, mv); R.hand.position.lerpVectors(c.from.o, to, mv);
  if (c.ph === 'hold') { R.hand.position.y += Math.sin(NOW * .9) * .003; R.hand.position.x += Math.sin(NOW * .6) * .002; }
  if (c.ph === 'flick') R.hand.position.y += Math.sin(k * Math.PI * 3) * .008 * (1 - k);
  // head dips a little for a drag, so the glowing tip is in sight
  const tiltT = c.ph === 'drag' || c.ph === 'light' || (c.ph === 'up' && k > .4) ? -.13 : 0; c.tilt += (tiltT - c.tilt) * Math.min(1, dt * 3);
  // burning: the tobacco shortens, ash grows, the ember glows harder while drawing
  const drawing = (c.ph === 'drag') || (c.ph === 'light' && c.t > .9 && c.t < 1.7);
  if (c.lit) { const rate = drawing ? .04 : .0012; c.burn = Math.min(1, c.burn + rate * dt); c.ash = Math.min(.016, c.ash + rate * dt * CIG.P * .85); }
  const glowT = !c.lit ? 0 : drawing ? 1 : .22; c.glow += (glowT - c.glow) * Math.min(1, dt * (drawing ? 5 : 1.6));
  const fl = 1 + (Math.random() - .5) * (drawing ? .35 : .15);
  const P = CIG.P * (1 - c.burn) + .0001; R.paper.scale.x = P;
  const ex = CIG.F + P; R.ember.position.x = ex; R.ember.visible = c.lit > 0;
  R.ember.material.color.setRGB(1.2 + 8 * c.glow * fl, .25 + 2.2 * c.glow * fl, .05 + .35 * c.glow);
  R.ash.position.x = ex + .0012; R.ash.scale.x = c.ash + .0001; R.ash.visible = c.ash > .0005;
  R.halo.position.x = ex + .002; R.halo.material.opacity = c.lit ? (.2 + .45 * c.glow) * (.3 + .7 * nightK) * fl : 0; R.halo.scale.setScalar(.011 + .011 * c.glow);
  // the thin ribbon of smoke off the tip
  const tipW = R.cg.localToWorld(_v1.set(ex + .003, 0, 0));
  if (c.lit && c.ph !== 'out' && (c.wisp -= dt) < 0) { c.wisp = .07 + Math.random() * .05; puff(tipW, _v2.set((Math.random() - .5) * .02, .1 + Math.random() * .05, (Math.random() - .5) * .02), 2.4, .006, .07, .22); }
  // breathing out: a stream of smoke from the mouth, forward and a bit down
  if (c.exh > 0) {
    c.exh -= dt;
    const m = _v3.set(0, -.075, -.06).applyQuaternion(camera.quaternion).add(camera.position), f = _fw.set(0, -.18, -1).applyQuaternion(camera.quaternion);
    if (Math.random() < .75) puff(m, f.clone().multiplyScalar(.6 + Math.random() * .45).add(_v2.set((Math.random() - .5) * .14, (Math.random() - .5) * .08, (Math.random() - .5) * .14)), 2.6 + Math.random() * 1.2, .015, .2 + Math.random() * .1, .15 * Math.min(1, c.exh + .3));
  }
  // the lighter: up from below, a flick, a flame, back down
  if (c.ph === 'light') {
    R.lt.visible = true;
    const tipL = _v1.set(ex, 0, 0); R.cg.localToWorld(tipL); R.rig.worldToLocal(tipL);   // the tip, in camera space
    const at = _v2.copy(tipL).add(_v3.set(.004, -.016, .002)), low = _v3.set(.05, -.3, -.2);
    const u = c.t < .55 ? easeIO(c.t / .55) : c.t < 1.65 ? 1 : 1 - easeIO(Math.min(1, (c.t - 1.65) / .45));
    R.lt.position.lerpVectors(low, at, u); R.lt.rotation.set(0, 0, .12 - u * .1);
    const on = c.t > .58 && c.t < 1.62; R.flame.visible = on; if (on) R.flame.scale.set(1, .85 + Math.random() * .35 + (drawing ? .25 : 0), 1);
    if (!c.clicked && c.t > .56) { c.clicked = true; sound.lighter && sound.lighter(); }
    if (!c.inh && c.t > .85) { c.inh = true; sound.inhale && sound.inhale(1.0); }
    if (!c.lit && c.t > 1.05) c.lit = 1;
  } else R.lt.visible = false;
  // what comes next
  if (k < 1 && c.ph !== 'hold') return;
  if (c.ph === 'raise') cigGo('light');
  else if (c.ph === 'light') { R.lt.visible = false; cigGo('lower', 'hold'); c.exh = 1.3; sound.exhale && sound.exhale(1.5); c.hold = 4 + Math.random() * 3; }
  else if (c.ph === 'up') { cigGo('drag'); sound.inhale && sound.inhale(1.4); }
  else if (c.ph === 'drag') { c.drags++; cigGo('lower', 'hold'); c.exh = 1.2 + Math.random() * .4; sound.exhale && sound.exhale(1.6); c.hold = 9 + Math.random() * 7; }
  else if (c.ph === 'lower') { cigGo('hold'); c.from = { q: R.hand.quaternion.clone(), o: R.hand.position.clone() }; c.to = 'hold'; }
  else if (c.ph === 'flick') { cigGo('hold'); c.to = 'hold'; }
  else if (c.ph === 'hold') {
    if (c.burn >= 1) { cigOut(false); return; }
    if (c.ash > .009 && c.t > 1.5 && !c.flicked) {                 // tap the ash off
      c.flicked = true; cigGo('flick'); c.from = { q: R.hand.quaternion.clone(), o: R.hand.position.clone() }; c.to = 'hold';
      const a = R.cg.localToWorld(new THREE.Vector3(ex + c.ash / 2, 0, 0)); dropAsh(a, c.ash); c.ash = 0; sound.ashTap && sound.ashTap(); return;
    }
    if (c.t > c.hold) { c.flicked = false; cigGo('up', 'mouth'); }
  }
  else if (c.ph === 'out') { const w = c.why; cigReset(); if (w) sub('', w, 3); }
}
function dropAsh(at, len) {                                     // a little grey crumb falls to the platform and breaks up
  const m = new THREE.Mesh(new THREE.CylinderGeometry(CIG.R * .9, CIG.R * .9, len, 8), new THREE.MeshStandardMaterial({ color: '#a19e99', roughness: 1, transparent: true }));
  m.position.copy(at); m.rotation.set(Math.random(), Math.random(), Math.PI / 2); scene.add(m);
  let vy = 0, t = 0; const t0 = performance.now();
  const fall = () => { const now = performance.now(), dt = Math.min(.05, (now - (fall.last || t0)) / 1000); fall.last = now; t += dt;
    if (m.position.y > PLAT_Y + .003) { vy -= 9.8 * dt * .6; m.position.y = Math.max(PLAT_Y + .003, m.position.y + vy * dt); m.position.x += cigWind.x * dt; m.rotation.x += dt * 4; }
    else { m.scale.multiplyScalar(1 - dt * .8); m.material.opacity = Math.max(0, m.material.opacity - dt * .5); }
    if (t < 3 && plat) requestAnimationFrame(fall); else { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); } };
  requestAnimationFrame(fall);
}

function startRide(opt = {}) {
  sound.init();
  const r = currentRoute(); if (r.err) return msg(r.err);
  const car = CAR(S.car); if (r.km > rangeOf(car, r)) return msg(`${car.zh} 最远只能乘 ${car.range} км，请换更高等级车厢`);
  TS = 1; setTS(1, 'quiet');
  ride = { route: r, car: car.id, t: 0, kmPaid: 0, sleep: false, sleepK: 0, awake: false, done: false, fired: new Set(), pts: 0, nextFreight: 45 + Math.random() * 60, insp: false, ann: new Set(), boardedStops: new Set(), bf: new Set(), collectAt: 0, clock0: clockMin(), date: todayStr(), from: S.at, lug: null, needs: needsNew(), needsLv: { clean: 0, food: 0 } };
  setupInterior(car.id); setupTrain(r, car.id); prepareWorld(r);
  weather = pickWeather(); applyVisibility();
  stage = 'boarding'; $('#plan').classList.add('hide'); $('#toggle').style.display = 'block'; $('#hud').style.display = 'block'; $('#go').textContent = '下车（放弃行程）';
  if (opt.transfer) { ride.supp = { fee: opt.fee || 0 }; fade(true); setTimeout(() => { if (ride && stage === 'boarding' && ride.route === r) departure(); }, 650); return; }   // a transfer: no station hall, the conductor sells the ticket on the train
  fade(true); setTimeout(() => { if (ride && stage === 'boarding' && ride.route === r) hallStart(r); }, 650);
}
function abandonRide() { if (!ride) return; scn = null; finishRide(false); }
function finishRide(arrived) {
  hallEnd();
  if (washRoom) { scene.remove(washRoom.api.group); washRoom = null; }
  if (plat) leavePlatform();
  resetCars();
  const r = ride.route, car = CAR(ride.car);
  let bonus = 0; if (arrived) { bonus = Math.floor(r.km / 5 * car.mult * PTS_X * needsMult()); award(bonus, '', true); }
  const total = Math.round((ride.pts + bonus) * 10) / 10;
  S.hist.unshift({ d: new Date().toLocaleDateString(), a: r.a.name, az: r.a.zh, b: r.b.name, bz: r.b.zh, km: Math.round(r.km), pts: total, ok: arrived }); S.hist = S.hist.slice(0, 30); save();
  $('#rT').textContent = arrived ? `到站：${r.b.name} ${r.b.zh}` : '提前下车';
  const here = arrived ? r.b : ST[lastStopId()];
  $('#rB').innerHTML = (ride.awayNote ? `<div style="margin-bottom:6px;color:var(--gold)">${ride.awayNote}</div>` : '') + (arrived ? `乘坐 <b>${Math.round(r.km)} км</b> · ${car.zh}<br>里程收入 <b>${fmtMoney(ride.pts)}</b> · 到站奖金 <b>${fmtMoney(bonus)}</b> · 合计 <b>${fmtMoney(total)}</b>` : `本次收入 <b>${fmtMoney(total)}</b>，没有到站奖金。<br>你在 <b>${here.zh}</b> 下了车。`) + `<div class="here">📍 现在你在 <b>${here.zh}</b>（${here.name.replace(/ \(.+\)/, '')}），下一趟车从这里出发。</div>` + planReview();
  $('#dlgRes').showModal();
  $('#sleep').classList.remove('on');
  if (plat) leavePlatform();
  unlockMouse(); setTS(1, 'quiet'); S.cur = null; ride = null; stage = 'idle'; speed = 0; look.turnTarget = null; if (conductor) conductor.root.visible = false;
  $('#go').textContent = '检票上车'; $('#plan').classList.remove('hide'); $('#toggle').style.display = 'none'; $('#hud').style.display = 'none';
  S.at = here.id; S.from = here.id; S.line = here.line.id; { const st = here.line.stations, i = st.indexOf(here); S.to = (i < st.length - 1 ? st[i + 1] : st[i - 1]).id; }
  if (S.plan && S.plan.key === routeKey(r)) S.plan = null;
  walk = null; $('#walkUI').classList.remove('on'); $('#walkHint').classList.remove('on'); $('#planToast').classList.remove('on'); save();
  fillSelects(); refreshPreview();
}
$('#rOk').onclick = () => $('#dlgRes').close();

function gameDate() { const d = new Date(ride.date); if (isNaN(d)) return new Date(); d.setHours(0, 0, 0, 0); return new Date(d.getTime() + absMin() * 60000); }
function clockMin() { if (ride && ride.clock0 != null) return ((absMin() % 1440) + 1440) % 1440; if (QP.get('clock')) { const [h, m] = QP.get('clock').split(':').map(Number); return h * 60 + m + performance.now() / 60000 * XS; } const d = new Date(); return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60; }

function rideTick(dt) {
  const r = ride.route; ride.t += dt * xs(); rideT = ride.t;
  if (performance.now() - rideSavedAt > 10000) saveRide();
  const st = routeAt(r, ride.t);
  speed = st.v; dist = st.km * 1000;
  if (st.done && stage === 'riding') {
    stage = 'arrived'; speed = 0; sound.brake(false);
    announce(`Поезд прибыл на конечную станцию ${r.b.name.replace(/ \(.+\)/, '')}. Благодарим вас за поездку!`, `列车已到达终点站 ${r.b.zh}。感谢您的乘坐！`);
    setTimeout(() => { fade(true); setTimeout(arrivalScene, 700); }, 5000);
    return;
  }
  // Stop at every intermediate station, slide the exterior doors, and let waiting passengers board.
  let doorsOpen = 0;
  const stop = st.atStation;
  if (ride.t < 0) { const total = ride.holdTotal || 90; doorsOpen = Math.min(1, (total + ride.t) / xs() / 1.5, -ride.t / xs() / 6); }       // waiting to leave: doors open, then they close
  if (ride.holdPending && ride.t >= 0) { ride.holdPending = false; departGo(); }
  if (stop && stop.stop && !stop.st.loop && st.dwellLeft !== undefined) {
    const sid = stop.st.id;
    const elapsedReal = (stop.dwell - st.dwellLeft) / xs(), leftReal = st.dwellLeft / xs();
    doorsOpen = Math.min(1, elapsedReal / 1.5, leftReal / 5);
    if (doorsOpen > .7 && !ride.boardedStops.has(sid)) {
      ride.boardedStops.add(sid);
      const c = interior && interior.corridor;
      if (c) {
        const count = stop.st.major ? 2 : 1 + (Math.random() < .35 ? 1 : 0);
        const dir = 1, startX = interior.X0 - .75;            // they climb in through the open vestibule door on the platform side
        for (let i = 0; i < count; i++) {
          const p = makePerson({ female: Math.random() < .5, hat: season === 'winter' && Math.random() < .5 });
          const targetX = interior.X0 + 2.2 + i * 1.9 + Math.random() * 1.5;
          p.root.position.set(startX - i * .9, 0, -HW + .55);
          p.root.rotation.y = dir * Math.PI / 2; p.pose('walk', 0); interiorRoot.add(p.root);
          walkers.push({ p, x1: targetX, dir, v: .82 + Math.random() * .18, t: 0, hold: false, boarding: true });
        }
        sub('Пассажиры садятся в поезд.', `${stop.st.zh}站有乘客上车。`, 4);
      }
    }
  }
  if (train && train.userData.setDoors) train.userData.setDoors(doorsOpen);
  doorsOpenK = doorsOpen;
  if (ride.alight && stop && stop.st.id === ride.alight && doorsOpen > .7 && !scn && !ride.alighting) { sub(`Станция ${stop.st.name.replace(/ \(.+\)/, '')}. Ваша остановка.`, `到 ${stop.st.zh} 了，你在这站下车`, 4); setTimeout(() => alightHere(`你按计划在 ${stop.st.zh} 站下了车。`), 2200); ride.alighting = 'soon'; }
  updateGoBtn();
  // announcements for stops / passing stations
  const nx = st.next;
  if (nx && st.segTotal) {
    const left = (st.segTotal - st.segT) / XS, key = nx.st.id;
    const final = nx === r.pts[r.pts.length - 1];
    if (nx.st.loop && left < 90 && !ride.ann.has('a' + key)) { ride.ann.add('a' + key); announce('Уважаемые пассажиры! Поезд остановится на разъезде для пропуска встречного поезда.', '各位旅客请注意，列车将在会让站临时停车，等待对向列车先通过。'); }
    else if ((nx.stop || final) && left < 75 && !ride.ann.has('a' + key)) { ride.ann.add('a' + key); announce(`Поезд прибывает на станцию ${nx.st.name.replace(/ \(.+\)/, '')}.${final ? ' Конечная.' : ` Стоянка ${Math.round(nx.dwell / 60)} ${nx.dwell >= 120 ? 'минуты' : 'минута'}.`}`, `列车即将到达 ${nx.st.zh}${final ? '，终点站' : `，停车 ${Math.round(nx.dwell / 60)} 分钟`}。`); }
    if (!nx.stop && !final && left < 25 && !ride.ann.has('p' + key)) { ride.ann.add('p' + key); sub(`Проезжаем ${nx.st.name}`, `途经 ${nx.st.zh}`, 5); }
    sound.brake(left < 30 && speed > 1 && speed < 25 && (nx.stop || final));
  }
  if (st.dwellLeft !== undefined && !(stop && stop.st.loop) && (ride.t >= 0 || -ride.t < 8 * xs())) { if (st.dwellLeft < 8 && !ride.ann.has('d' + st.i)) { ride.ann.add('d' + st.i); const nn = r.pts.find((p, i) => i > st.i && (p.stop || i === r.pts.length - 1)); announce(`Осторожно, двери закрываются! Следующая остановка — ${nn.st.name.replace(/ \(.+\)/, '')}.`, `车门即将关闭，下一站 ${nn.st.zh}。`); setTimeout(() => sound.horn(), 4000); } }
  // fast-forward drops back to 1× before every stop (and while you're out on the platform)
  if (TS > 1) {
    const ns = nextStopPt(), lg = ns ? ns.t - ride.t : Infinity, here = stop && stop.stop && st.dwellLeft !== undefined;
    if (plat) setTS(1, 'quiet');
    else if (ns && lg < 150 && ride.tsStop !== ns.st.id) { ride.tsStop = ns.st.id; setTS(1, 'stop'); }
    else if (here && ride.tsStop !== stop.st.id) { ride.tsStop = stop.st.id; setTS(1, 'stop'); }
  }
  // points by the km: paid every 5 km
  payKm(st.km);
  needsTick(dt * xs() / 60); phoneTick(dt * xs() / 60);
  planTick();
  const resting = !!(stop && stop.stop);
  if (!ride.sleep && Math.random() < dt / (resting ? 35 : 240)) drinkTea(true);      // the passenger (you) sips now and then
  // staff by clock
  const cm = clockMin();
  if (ride.collectAt && ride.t > ride.collectAt && !scn && !walk && !plat && !eating && !ride.sleep) { ride.collectAt = 0; if (foods.some(f => f.kind === 'meal' && f.eat.left() === 0)) staffVisit('collect', { item: 'collect' }); }
  if (!scn && !ride.sleep && !walk && !plat) for (const ev of STAFF) { const [h, m] = ev.t.split(':').map(Number), em = h * 60 + m; let d = cm - em; if (d < 0) d += 1440; if (d >= 0 && d < 20 && !ride.fired.has(ev.id)) { ride.fired.add(ev.id); if (ev.menu === 'breakfast' && ride.bf.has(dayIdx())) continue; if (ev.menu && foods.some(f => f.kind === 'meal')) continue; if (staffVisit('staff', ev)) break; } }
  // transfer: the conductor comes to sell the ticket once the train has pulled out
  if (ride.supp && !ride.supp.done && ride.t > 35 && !scn && !walk && !plat && !ride.sleep) { ride.supp.done = true; staffVisit('supplement'); }
  // ticket inspection
  sleepTick(dt, cm);
  if (!scn && !walk && !plat && !ride.sleep && !ride.insp && r.sec > 1200 && ride.t > r.sec * .3) { ride.insp = true; staffVisit('inspect'); }
  flyTick(dt);
  // waiting in a passing loop: the oncoming train comes through on the main line, then we go on
  { const lp = stop && stop.st.loop && st.dwellLeft !== undefined ? stop : null; ride.loopSeen = ride.loopSeen || new Set();
    if (lp && freight && !freight.met && !ride.loopSeen.has(lp.st.id)) { ride.loopSeen.add(lp.st.id); sub('Встречный поезд.', '对向列车来了，我们在会让站等它先过。', 5); }   // one is already on its way: that is the one we wait for
    if (lp && !freight && !ride.loopSeen.has(lp.st.id) && (lp.dwell - st.dwellLeft) > 25) { ride.loopSeen.add(lp.st.id); spawnFreight(['coach', 'emu', 'coach', 'emu'][(Math.random() * 4) | 0], 1000); sub('Встречный поезд.', '对向列车来了，我们在会让站等它先过。', 5); } }
  // oncoming freight
  if (speed > 8 && !world.single && ride.t > ride.nextFreight && !freight && !world.eventsIn(dist - 1500, dist + 2500).some(e => e.type === 'tunnel' || e.type === 'bridge')) spawnFreight(world.eventsIn(dist - 1800, dist + 3200).some(e => e.type === 'station') ? (Math.random() < .55 ? 'emu' : 'coach') : undefined);
  // standing at a station: now and then a train runs through on the far track (never while one stands there)
  { const h = stopNow(); if (h && !freight && !farTrains.some(f => f.k === 0) && ride.farSeen && ride.farSeen.has(h.pt.st.id) && h.left / xs() > 25 && ride.t > (ride.nextPass || 0)) { ride.nextPass = ride.t + (90 + Math.random() * 240) * xs(); if (Math.random() < .5) spawnFreight(Math.random() < .5 ? 'emu' : 'coach', 900 + Math.random() * 700); } }
  if (ride.t > ride.nextFreight && freight) ride.nextFreight = ride.t + 30;
  // spoon clinks
  if (speed > 5 && Math.random() < dt * .08) sound.spoon();
}

// the neighbour track swings out behind the island platform at every station (world.js draws the turnouts): z at world distance ax
const FAR_Z = -9.4, RAMP = 110;
function farZ(ax) {
  const nz = world.single ? 0 : -4.1;          // on a single-track line the "neighbour" track only exists at stations and passing loops
  for (const e of world.eventsIn(ax - RAMP, ax + RAMP)) if (e.type === 'station') {
    const d = ax < e.x0 ? e.x0 - ax : ax > e.x1 ? ax - e.x1 : 0;
    if (e.st.loop) return -4.1 + 4.1 * d / RAMP;
    if (d === 0) return FAR_Z; return FAR_Z + (nz - FAR_Z) * d / RAMP;
  }
  return nz;
}
// a train turned around (rotation π) on that track: every car follows the track's z, and turns along the turnouts
function bendCars(g) {
  for (const c of g.children) {
    if (!c.userData.len && !c.userData.wheels) continue;
    const wx = g.position.x - c.position.x, ax = dist + wx, z = farZ(ax), s = (farZ(ax + 4) - farZ(ax - 4)) / 8;
    c.position.z = g.position.z - z; c.rotation.y = -Math.atan(s);
  }
}
// ---------------- passenger trains standing on the far track: some stops have one, you can walk across the platform and change to it ----------------
let farTrains = [], underpass = null;
function transferDests(here) {
  const car = CAR(S.car), out = [];
  for (const a of LINES.flatMap(l => l.stations.filter(s => s.name === here.name))) for (const b of a.line.stations) {
    if (b === a || (ride && b.id === ride.route.b.id)) continue;
    const r = mkRoute(a, b, S.car); if (r.err || r.km > rangeOf(car, r) || r.km < 15) continue; out.push({ a, b, r });
  }
  return out;
}
const trackZ = k => -9.4 - 9.4 * k;                 // standing tracks: 0 = behind platform 1, 1 = behind platform 2, …
const platZ = k => k === 0 ? -4.7 : -9.4 - 4.7 - (k - 1) * 9.4;   // platform centres (0 = ours)
const stEvent = () => world.eventsIn(dist - 400, dist + 400).find(e => e.type === 'station');
function farTrainTick(dt) {
  if (farTrains.length) for (const f of farTrains.slice()) { f.g.position.x -= speed * dt; if (f.g.position.x < -1500 || !ride) { scene.remove(f.g); farTrains.splice(farTrains.indexOf(f), 1); } }
  if (underpass && (!ride || !stopNow())) { scene.remove(underpass.g); underpass = null; }
  const h = ride && stage === 'riding' ? stopNow() : null; if (!h || freight) return;
  ride.farSeen = ride.farSeen || new Set(); const key = h.pt.st.id; if (ride.farSeen.has(key)) return; ride.farSeen.add(key);
  const e = stEvent(), np = (e && e.np) || 0;
  if (np) buildUnderpass(np);
  // completely random: often nothing, sometimes one train, at a big station now and then every track is full
  const r = Math.random(), want = np === 0 ? (r < (h.pt.st.major ? .6 : .4) ? 1 : 0) : r < .2 ? 0 : r < .55 ? 1 : r < .85 ? 2 : np + 1;
  const ds = transferDests(h.pt.st).sort(() => Math.random() - .5), tracks = [...Array(np + 1).keys()].sort(() => Math.random() - .5), seat = S.car === 'seat', used = new Set();
  for (let n = 0; n < Math.min(want, np + 1); n++) {
    const d = ds.find(x => !used.has(x.b.id)) || ds[n % Math.max(1, ds.length)]; if (!d) break; used.add(d.b.id);
    const k = tracks[n], g = buildTrain(seat ? d.r.line.trainDay : 'night', seat ? 'seat' : 'kupe'); g.rotation.y = Math.PI;
    const cx = (e ? e.x - dist : PLAT_DOOR.x) + (g.userData.frontX + g.userData.rearX) / 2 + (Math.random() - .5) * 30;
    g.position.set(cx, 0, k === 0 ? -4.1 : trackZ(k)); scene.add(g); if (k === 0) bendCars(g); g.userData.setDoors && g.userData.setDoors(1);
    farTrains.push({ g, d, k, half: (g.userData.frontX - g.userData.rearX) / 2, here: h.pt.st });
  }
  if (farTrains.length) sub('', farTrains.length === 1 ? `${farTrains[0].k + 1} 道停着一趟开往${farTrains[0].d.b.zh}的列车——想换乘可以下车走过去` : `站上停着 ${farTrains.length} 趟列车：` + farTrains.map(f => `${f.k + 1} 道去${f.d.b.zh}`).join('，') + (np ? '。去别的站台走地下通道' : ''), 6);
}
// the underpass: a glass pavilion with stairs down on every platform, next to where my car stops
function buildUnderpass(np) {
  const g = new THREE.Group(); scene.add(g); const ex = PLAT_DOOR.x - 7, ents = [];
  const glass = new THREE.MeshStandardMaterial({ color: '#9fb4c0', roughness: .1, metalness: .3, transparent: true, opacity: .35 }), frame = new THREE.MeshStandardMaterial({ color: '#3d6b4a', roughness: .5, metalness: .4 });
  const sc = T.canvas(256, 64), sx = sc.getContext('2d'); sx.fillStyle = '#1d4f9a'; sx.fillRect(0, 0, 256, 64); sx.fillStyle = '#fff'; sx.font = '700 30px Arial'; sx.textAlign = 'center'; sx.fillText('⇩ ПЕРЕХОД', 128, 42);
  const st = new THREE.CanvasTexture(sc); st.colorSpace = THREE.SRGBColorSpace; const signM = new THREE.MeshStandardMaterial({ map: st, emissive: '#ffffff', emissiveMap: st, emissiveIntensity: .5 });
  for (let k = 0; k <= np; k++) {
    const z = platZ(k), p = new THREE.Group(); p.position.set(ex, PLAT_Y, z); g.add(p);
    const b = (w, h, d, m, x, y, zz) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, zz); o.castShadow = true; p.add(o); return o; };
    b(3.2, .08, 1.9, frame, 0, 2.3, 0); for (const sd of [-1, 1]) b(3.2, 2.2, .05, glass, 0, 1.15, sd * .92); b(.05, 2.2, 1.9, glass, -1.6, 1.15, 0);
    for (let i = 0; i < 6; i++) b(.32, .05, 1.7, new THREE.MeshStandardMaterial({ color: '#8a8a86', roughness: .8 }), 1.3 - i * .38, -.05 - i * .18, 0);
    const sg = new THREE.Mesh(new THREE.PlaneGeometry(1.4, .35), signM); sg.position.set(1.62, 2.05, 0); sg.rotation.y = Math.PI / 2; p.add(sg);
    ents.push({ k, x: ex + 2.0, z });
  }
  underpass = { g, ents, np };
}
function nearFarTrain() {
  if (!plat || !farTrains.length) return null;
  const k = plat.pk || 0, edge = platZ(k) - 2.9;                 // trains stand on the far side of each platform
  if (plat.z > edge + .75) return null;
  return farTrains.find(f => f.k === k && Math.abs(plat.x - f.g.position.x) < f.half - 3) || null;
}
function nearUnderpass() { if (!underpass || !plat) return null; return underpass.ents.find(en => en.k === (plat.pk || 0) && Math.abs(plat.x - en.x) < 1.2 && Math.abs(plat.z - en.z) < 1.3) || null; }
function openUnderpass() {
  const u = underpass; if (!u || !plat) return;
  const dlg = $('#dlgMenu'), here = plat.pk || 0;
  $('#mT').textContent = '地下通道 · Переход'; $('#mRu').textContent = 'К платформам'; $('#mPts').textContent = fmtMoney(S.pts);
  $('#mNote').textContent = '从地下通道走到别的站台。回自己的车要回到 1 号站台的车门口。';
  $('#mGrid').innerHTML = u.ents.filter(en => en.k !== here).map(en => { const t = farTrains.filter(f => f.k === en.k || f.k === en.k - 1); return `<button class="dish" data-k="${en.k}"><span class="p free">${en.k + 1} 号站台</span><span class="e">🚉</span><div class="zh">去 ${en.k + 1} 号站台</div><div class="d">${en.k === 0 ? '你的列车停在这里' : t.length ? '旁边：' + t.map(f => `${f.k + 1} 道去${f.d.b.zh}`).join('，') : '旁边没有车'}</div></button>`; }).join('');
  $('#mNo').textContent = '不去了';
  const done = () => { dlg.onclose = null; dlg.oncancel = null; if (dlg.open) dlg.close(); $('#mNo').textContent = '不用了，谢谢'; };
  $('#mGrid').querySelectorAll('.dish').forEach(b => b.onclick = () => {
    const k = +b.dataset.k, en = u.ents.find(x => x.k === k); done();
    fade(true); sound.step(.8);
    setTimeout(() => { if (!plat) { fade(false); return; } plat.pk = k; plat.x = en.x - 1.4; plat.z = en.z; plat.yaw = Math.PI / 2; fade(false); sound.step(.7); sub('', `到了 ${k + 1} 号站台` + (k ? '。回车上要从地下通道回 1 号站台' : ''), 3.5); }, 900);
  });
  $('#mNo').onclick = done; dlg.oncancel = e => { e.preventDefault(); done(); };
  dlg.showModal();
}
function openTransfer() {
  const f = plat && plat.tr; if (!f || !plat) return;
  const dlg = $('#dlgMenu'), d = f.d, car = CAR(S.car), mins = Math.round(d.r.sec / 60);
  $('#mT').textContent = `换乘 · 开往 ${d.b.zh}`; $('#mRu').textContent = `${d.a.name.replace(/ \(.+\)/, '')} → ${d.b.name.replace(/ \(.+\)/, '')}`; $('#mPts').textContent = fmtMoney(S.pts);
  $('#mNote').textContent = `这一段坐到这里就结束（已经拿到的里程收入都算数，没有到站奖金），然后从 ${f.here.zh} 坐这趟车出发。`;
  $('#mGrid').innerHTML = `<button class="dish" data-go="1"><span class="p free">${Math.round(d.r.km)} км</span><span class="e">🚆</span><div class="zh">上车，去${d.b.zh}</div><div class="ru">${d.r.train || ''}</div><div class="d">${car.zh} · 约 ${mins >= 60 ? Math.floor(mins / 60) + ' 小时 ' : ''}${mins % 60} 分钟 · 预计 ${fmtMoney(Math.floor(d.r.km / 5 * car.mult * PTS_X), true)} 到站奖金</div></button>`;
  $('#mNo').textContent = '不换了';
  const done = () => { dlg.onclose = null; dlg.oncancel = null; if (dlg.open) dlg.close(); $('#mNo').textContent = '不用了，谢谢'; };
  $('#mGrid').querySelector('.dish').onclick = () => { done(); doTransfer(f); };
  $('#mNo').onclick = done; dlg.oncancel = e => { e.preventDefault(); done(); };
  dlg.showModal();
}
function doTransfer(f) {
  const d = f.d, got = ride ? ride.pts : 0;
  fade(true); sound.step(.8);
  setTimeout(() => {
    if (!ride) { fade(false); return; }
    for (const t of farTrains) scene.remove(t.g); farTrains = [];
    ride.awayNote = `在 ${f.here.zh} 换乘去 ${d.b.zh}`;
    finishRide(false); if ($('#dlgRes').open) $('#dlgRes').close();
    S.line = d.a.line.id; S.at = d.a.id; S.from = d.a.id; S.to = d.b.id; save(); fillSelects(); refreshPreview();
    startRide({ transfer: true, fee: Math.max(5, Math.round(d.r.km / 20)) });
    sub('换乘', `上一段收入 ${fmtMoney(got, true)}。现在坐上了开往 ${d.b.zh} 的列车，稍后乘务员会来给你补票`, 6);
  }, 700);
}
// oncoming trains on the neighbour track: freight, EMU (Lastochka / Sapsan) or a long-distance coach train
let freight = null;
function spawnFreight(kind, from = 1800) {
  const r = Math.random(); kind = kind || (r < .5 ? 'freight' : r < .75 ? 'emu' : 'coach');
  let g, v, len, off;
  if (kind === 'freight') { g = makeFreight((Math.random() * 1e9) | 0, 30 + (Math.random() * 30 | 0)); v = 16 + Math.random() * 8; len = g.userData.len; off = 0; }
  else {
    g = buildTrain(kind === 'emu' ? (Math.random() < .5 ? 'Сапсан' : 'Ласточка') : 'night', kind === 'emu' ? 'seat' : 'kupe');
    g.rotation.y = Math.PI; off = g.userData.frontX; len = g.userData.frontX - g.userData.rearX; v = kind === 'emu' ? 30 + Math.random() * 25 : 22 + Math.random() * 10;
  }
  g.position.set(from + off, 0, -4.1); scene.add(g);
  freight = { g, v, len, off, kind, heard: false };
  if (ride) ride.nextFreight = ride.t + 150 + Math.random() * 260;
}
function freightTick(dt) {
  if (!freight) return; const f = freight; f.g.position.x -= (speed + f.v) * dt;
  const head = f.g.position.x - f.off;
  if (f.g.userData.update) f.g.userData.update(dt, f.v);
  if (f.kind !== 'freight') bendCars(f.g);
  if (!f.heard && head < 60 + (speed + f.v) * 1.2) { f.heard = true; sound.horn(f.kind !== 'emu'); }
  if (!f.met && head < 2) { f.met = true; sound.freightPass(f.len / (speed + f.v + .1)); sound.pressure && sound.pressure(); }
  if (head + f.len < -800) { scene.remove(f.g); f.g.traverse(o => { if (o.isInstancedMesh) o.dispose(); }); freight = null; }
}

// ---------------- passengers walking along the aisle (more around lunch / dinner: to and from the dining car) ----------------
let walkers = [], walkAcc = 0;
function aisleTick(dt) {
  if (!interior) return;
  const c = interior.corridor;
  if (ride && stage === 'riding' && !scn && walkers.length < 2) {
    const cm = clockMin(), meal = (cm > 11.75 * 60 && cm < 14.5 * 60) || (cm > 18 * 60 && cm < 20.5 * 60);
    walkAcc += dt; const rate = meal ? 1 / 30 : 1 / 150;
    if (walkAcc > 4 && Math.random() < dt * rate) {
      walkAcc = 0; const p = makePerson({ female: Math.random() < .5 }); const dir = Math.random() < .5 ? 1 : -1;
      const back = Math.random() < .5;            // coming back from the dining car with something
      if (back) p.hold('R', Math.random() < .6 ? teaGlass() : (() => { const b = new THREE.Mesh(new THREE.BoxGeometry(.12, .16, .08), new THREE.MeshStandardMaterial({ color: '#e9e2d0', roughness: .9 })); b.position.y = -.08; return b; })());
      const lo = interior.X0 - 1.3, hi = Math.max(c.x0, c.x1);
      const x0 = dir > 0 ? lo : hi, x1 = dir > 0 ? hi : lo;
      p.root.position.set(x0, 0, c.z + (Math.random() - .5) * .08); p.root.rotation.y = dir * Math.PI / 2; interiorRoot.add(p.root);
      walkers.push({ p, x1, dir, v: .9 + Math.random() * .35, t: Math.random() * 5, hold: back });
    }
  }
  for (const w of walkers) {
    if (walk && walk.k > .9 && Math.abs(walk.pos.z - c.z) < .5) {
      const ahead = (walk.pos.x - w.p.root.position.x) * w.dir;
      if (ahead > 0 && ahead < .8) { w.wait = (w.wait || 0) + dt; if (w.wait < 8) { w.p.pose('stand', w.t); if (w.wait > 1 && !w.asked) { w.asked = true; bubble(w.p, 'Разрешите пройти?', 2.5); sub('Разрешите пройти?', '有人想过去——让一让（退到连接处或座位旁）', 3); } continue; } }
    }
    w.t += dt; w.p.root.position.x += w.dir * w.v * dt * (speed > 1 ? 1 : 1);
    if (w.boarding) w.p.root.position.z = c.z + (w.p.root.position.z - c.z) * .98;
    w.p.pose('walk', w.t, 1); if (w.hold) { w.p.aR.sh.rotation.x = -.35; w.p.aR.el.rotation.x = -1.2; }
    w.p.root.position.z += Math.sin(w.t * 1.7) * .0015 * Math.min(1, speed / 20);   // sway with the car
  }
  walkers = walkers.filter(w => { const done = (w.x1 - w.p.root.position.x) * w.dir < 0; if (done) interiorRoot.remove(w.p.root); return !done; });
}

// ---------------- background clock: keeps the ride + pomodoro going when the window is on another desktop / hidden ----------------
// rAF stops when the window isn't visible; this 1 s timer takes over the simulation (no rendering) until frames resume.
setInterval(() => {
  const now = performance.now(); if (now - last < 600) return;          // frames are running normally
  const raw = (now - last) / 1000; last = now;
  try {
    sceneTick(Math.min(raw, 2));
    if (ride && stage === 'riding') rideTick(raw);
    if (stage === 'arrived') speed = 0;
    uiTick(raw);
  } catch (e) { console.error(e); if (!window.__err) window.__err = String(e.stack || e); }
}, 1000);

// ---------------- per-frame ----------------
function frame(now) { requestAnimationFrame(frame); step(now); }
function step(now) {
  const raw = Math.max(0, (now - last) / 1000), dt = Math.min(.1, raw); last = now; NOW += dt;
  try {
    // the ride runs on real elapsed time (not capped frame time), so a throttled / hidden window never loses minutes
    sceneTick(Math.min(raw, 2)); mlTick(); touchTick();
    if (ride && (stage === 'riding')) rideTick(raw);
    if (stage === 'boarding' || stage === 'idle' || stage === 'arrived') { if (stage !== 'arrived') speed = 0; }
    freightTick(dt); aisleTick(dt); readTick();
    // environment info for audio / world
    const ev = world.eventAt(dist);
    const tunTarget = ev && ev.type === 'tunnel' && dist > ev.x0 + 5 && dist < ev.x1 - 5 ? 1 : 0;
    tunnelK += (tunTarget - tunnelK) * Math.min(1, dt * 3);
    const crossingNear = world.events.some(e => e.type === 'crossing' && Math.abs(e.x - dist) < 600);
    world.update(dt, dist, speed, { crossingNear }); world.animatePeople(dt);
    curveTick(dt); drinkTick(dt); movesTick(dt); eatTick(dt); walkTick(dt); platTick(dt); hallTick(dt); vendorTick(); farTrainTick(dt); stationLightTick(dt); interiorRoot.rotation.x = scn && !scn.inside ? 0 : body.roll; if (train) train.rotation.x = body.roll * .8;
    if (train && train.userData.update) train.userData.update(dt, speed);
    updateSky(dt);
    try { sound.update(dt, speed, dist, { curve: Math.abs(body.k), tunnel: tunnelK, bridge: ev && ev.type === 'bridge', welded: ride && ride.route.line.id === 'okt' }); } catch (e) { if (!window.__sndErr) { window.__sndErr = String(e.stack || e); console.error(e); } }
    if (crossingNear && speed > 3 && Math.random() < dt * 3) sound.bell(.05 + .1 * (1 - Math.min(1, Math.abs(world.events.find(e => e.type === 'crossing' && Math.abs(e.x - dist) < 600).x - dist) / 600)));
    if (ev && ev.type === 'crossing' && !ev.horned && ride) { ev.horned = true; sound.horn(); }
    if (ev && ev.type === 'station' && !ev.sw && speed > 3) { ev.sw = true; sound.switches(); }
    // interior update
    if (interior) {
      const ph = { ph: ride && (ride.sleep || stopNow()) ? 'break' : 'focus' };
      const disp = ride ? [`${ride.route.a.name.replace(/ \(.+\)/, '')} — ${ride.route.b.name.replace(/ \(.+\)/, '')}`, `Скорость ${Math.round(speed * 3.6)} км/ч`, `Московское время ${mskTime()}`, `t° ${outsideTemp()}°C`] : ['РЖД · Добро пожаловать'];
      if (Math.abs(interior.blind - blindT) > .001) interior.setBlind(interior.blind + clamp(blindT - interior.blind, -dt * 1.6, dt * 1.6));
      interior.blindGlow((1 - nightK) * (1 - tunnelK) * .35 * interior.blind);
      interior.laptop.setOpen(lapWant());
      interior.update(dt, NOW, { phase: ph.ph, display: disp, vib: Math.min(1, speed / 30), doorOpen: interior.doorOpenK || 0 });
      const night = nightK > .6 || (ride && ride.dim);
      const sk = ride ? ride.sleepK : 0, lv = ride && ride.dim ? .06 : Math.max(tunnelK, nightK > .4 ? 1 : .9);
      interior.setLights(lv * (1 - sk) + .015 * sk, !!(ride && (ride.dim || ride.sleep)));
      if (visit) { visit.api.setLights(lv); visit.api.update(dt, NOW, { phase: 'break', display: disp, vib: Math.min(1, speed / 30), doorOpen: 0 }); }
    }
    // weather
    updateWeather(dt);
    updateRain(dt, weather === 'rain' && tunnelK < .5 ? 1 : 0, speed);
    updateCamera(dt);
    // exposure (auto)
    const inside = scn ? scn.inside : view === 'cabin' && !plat;
    const expT = hall ? .6 : inside ? (nightK > .5 ? 1.0 : .48) + tunnelK * .35 : (nightK > .5 ? 1.0 : .4);
    renderer.toneMappingExposure += (expT - renderer.toneMappingExposure) * Math.min(1, dt * 1.5);
    grade.uniforms.uTime.value = NOW; grade.uniforms.uWarm.value = inside ? .6 : .15;
    needsVis += ((ride ? needsBadN() : 0) - needsVis) * Math.min(1, dt * .8); grade.uniforms.uSat.value = 1 - .16 * needsVis; grade.uniforms.uVig.value = .32 + .07 * needsVis;   // mild grey vignette when a meter is bad
    bloom.strength = nightK > .5 || tunnelK > .5 ? .35 : .1;
    adaptRes(dt);
    composer.render();
    uiTick(dt);
  } catch (e) { console.error(e); if (!window.__err) { window.__err = String(e.stack || e); } }
}
function updateWeather(dt) {
  const ox = 0;
  if (weather === 'rain') {
    const wind = speed * .9 + 2;
    for (let i = 0; i < RN; i++) { const o = i * 6; let x = rainPos[o] - wind * dt, y = rainPos[o + 1] - 16 * dt; if (y < -1.3) { y += 22; x = (Math.random() - .3) * 90; } if (x < -40) x += 90; rainPos[o] = x; rainPos[o + 1] = y; rainPos[o + 3] = x + wind * .035; rainPos[o + 4] = y + .5; rainPos[o + 5] = rainPos[o + 2]; }
    rainGeo.attributes.position.needsUpdate = true; rain.position.x = camera.position.x * 0;
  }
  if (weather === 'snow') {
    const wind = speed * .95 + 1;
    for (let i = 0; i < SN; i++) { const o = i * 3; let x = snowPos[o] - wind * dt + Math.sin(NOW + i) * .3 * dt, y = snowPos[o + 1] - 1.3 * dt; if (y < -1.3) { y += 22; x = (Math.random() - .3) * 90; } if (x < -40) x += 90; snowPos[o] = x; snowPos[o + 1] = y; }
    snowGeo.attributes.position.needsUpdate = true;
  }
}
// the instant the world runs on: my own clock as it is on the wall ("我这里的时间" = it is that time where the train is), or the real instant (Moscow evening when it is morning on my side)
function worldInstant(lon) { const gd = ride && ride.clock0 != null ? gameDate() : new Date(); return S.light === 'local' ? new Date(gd.getTime() - gd.getTimezoneOffset() * 60000 - lon / 15 * 3600000) : gd; }
const hhmmUTC = d => String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
function mskTime() { const lon = ride && ride.route && !ride.route.err ? geoAt(ride.route, dist / 1000).lon : 37.6, v = worldInstant(lon); return hhmmUTC(new Date(v.getTime() + 3 * 3600000)); }
function outsideTemp() { const g = ride ? geoAt(ride.route, dist / 1000) : { lat: 56 }; const base = { winter: -14, spring: 6, summer: 21, autumn: 6 }[season]; return Math.round(base - (g.lat - 55) * .6 - nightK * 5); }

// ---------------- UI ----------------
let uiAcc = 0;
function uiTick(dt) {
  if (subT > 0) { subT -= dt; if (subT <= 0) $('#sub').classList.remove('on'); }
  if (bubbleT > 0 && bubbleObj) {
    bubbleT -= dt; const p = headWorld(bubbleObj).add(new THREE.Vector3(0, .35, 0)).project(camera);
    const b = $('#bubble'); if (p.z < 1 && Math.abs(p.x) < 1.1) { b.style.left = (p.x * .5 + .5) * innerWidth + 'px'; b.style.top = (-p.y * .5 + .5) * innerHeight + 'px'; b.classList.add('on'); } else b.classList.remove('on');
    if (bubbleT <= 0) b.classList.remove('on');
  }
  uiAcc += dt; if (uiAcc < .2) return; uiAcc = 0;
  if (ride) {
    const r = ride.route, st = routeAt(r, ride.t), ff = TS > 1 ? ` · ⏩ ${TS}×` : '';
    const B = planBlocks(), now = absMin(), cur = B && blockAt(B, now), nb = B && nextBlock(B, now);
    // riding = the long stretch between stops; a stop = a break: get off, stretch your legs
    const sn = stopNow(), ns = stage === 'riding' && !sn ? nextStopPt() : null;
    if (stage === 'boarding') { $('#hPh').textContent = '检票上车'; $('#hTm').textContent = '--:--'; }
    else if (ride.t < 0) { $('#hPh').textContent = '已上车 · 等待发车'; $('#hTm').textContent = fmt(-ride.t / xs()); }
    else if (stage === 'arrived') { $('#hPh').textContent = `到站 · ${r.b.zh}`; $('#hTm').textContent = '00:00'; }
    else if (sn) { $('#hPh').textContent = `停站休息 · ${sn.pt.st.zh} · 可以下车走走`; $('#hTm').textContent = fmt(sn.left / xs()); }
    else if (ns) { $('#hPh').textContent = `行驶中 · 下一个停站 ${ns.st.zh}${ff}`; $('#hTm').textContent = fmt((ns.t - ride.t) / xs()); }
    $('#hPlanRow').style.display = B && B.length ? '' : 'none';
    if (B && B.length) $('#hPlan').textContent = cur ? `${PT[cur.type].ico} ${cur.title || PT[cur.type].zh} · 到 ${fmtHM(cur.e)}` : nb ? `${fmtHM(nb.s)} ${PT[nb.type].ico} ${nb.title || PT[nb.type].zh}` : '今天的作息都结束了';
    $('#hBar').style.width = Math.max(0, 100 * ride.t / r.sec).toFixed(1) + '%';
    const nx = st.next; $('#hNext').textContent = nx ? `${nx.st.zh} · ${fmt(((st.segTotal || 0) - (st.segT || 0)) / xs())}` : r.b.zh;
    $('#hSpd').textContent = Math.round(speed * 3.6) + ' км/ч';
    $('#hKm').textContent = `${(dist / 1000).toFixed(1)} / ${Math.round(r.km)} км`;
    const g = geoAt(r, dist / 1000), loc = new Date(worldInstant(g.lon).getTime() + g.lon / 15 * 3600000);
    $('#hClk').textContent = mskTime() + ' · ' + hhmmUTC(loc);
    $('#hPts').textContent = fmtMoney(S.pts) + (ride.pts ? `（本次 ${fmtMoney(ride.pts, true)}）` : '');
    $('#hPhoneRow').style.display = phoneOn() ? '' : 'none'; if (phoneOn()) $('#hPhone').textContent = phoneStr().replace(/^📱 /, '');
    const nr = $('#hNeedRow'), nv = needsOn() && ride.needs ? [['🧼', ride.needs.clean, '清洁'], ['🍞', ride.needs.food, '饮食']].filter(x => needsLv(x[1])) : []; if (nv.length && needsOn() && ride.needs.ache) nv.push(['🤕', 0, '头疼']);
    nr.style.display = nv.length ? '' : 'none';
    if (nv.length) $('#hNeeds').innerHTML = nv.map(([e, v, n]) => `<span title="${n} ${Math.round(v)}" style="color:${needsLv(v) === 2 ? '#ff6b5b' : '#ffc062'}">${e}${n === '头疼' ? '' : ' ' + Math.round(v)}</span>`).join(' &nbsp;');
  }
}
function msg(t) { $('#err').textContent = t || ''; }
function fillSelects() {
  const here = hereStation(), city = cityOf(here);
  const lines = LINES.filter(l => l.stations.some(st => cityOf(st) === city));
  if (!lines.includes(LINES.find(l => l.id === S.line))) S.line = here.line.id;
  $('#selLine').innerHTML = lines.map(l => `<option value="${l.id}">${l.zh}</option>`).join('');
  $('#selLine').value = S.line;
  const L = LINES.find(l => l.id === S.line) || here.line, from = L.stations.find(st => cityOf(st) === city) || here;
  S.from = from.id;
  $('#selFrom').innerHTML = `<option value="${from.id}">📍 ${from.name.replace(/ \(.+\)/, '')} ${from.zh}</option>`; $('#selFrom').disabled = true;
  $('#selTo').innerHTML = L.stations.filter(st => st !== from).map(s => `<option value="${s.id}">${s.name.replace(/ \(.+\)/, '')} ${s.zh} · ${Math.abs(s.km - from.km)} км</option>`).join('');
  if (!ST[S.to] || ST[S.to].line !== L || S.to === from.id) { const i = L.stations.indexOf(from); S.to = (i < L.stations.length - 1 ? L.stations[i + 1] : L.stations[i - 1]).id; }
  $('#selTo').value = S.to;
  const xfer = from !== here ? ` · 市内换乘到 <b>${from.zh}</b>` : '';
  $('#here').innerHTML = `📍 你现在在 <b>${here.zh}</b>${xfer}<br><span>出发站不能改——想去别处，只能坐火车过去。${lines.length > 1 ? `这座城市有 ${lines.length} 条线路可以换乘。` : ''}</span>`;
  save(); updateUI();
}
$('#selLine').onchange = () => { S.line = $('#selLine').value; S.to = ''; fillSelects(); refreshPreview(); };
$('#selTo').onchange = () => { S.to = $('#selTo').value; save(); updateUI(); refreshPreview(); };
// reference rail fare in ₽ per class (real-world-ish rates: 3.6 / 4.4 / 7.2 / 13 ₽ per km, at least 150 ₽); display only - in this game riding pays you, the fare is not charged
const FARE_KM = { seat: 3.6, plac: 4.4, kupe: 7.2, sv: 13 };
const fareOf = (km, c) => Math.max(150, Math.round(km * (FARE_KM[c.id] || 4) / 10) * 10);
function updateUI() {
  $('#pPts').textContent = fmtMoney(S.pts);
  const r = currentRoute(), car = CAR(S.car), fareTxt = c => r.err ? '' : ` · 票价约 ${fmtMoney(fareOf(r.km, c) / RUB_PER_STAR)}`;
  if (r.err) { $('#sum').innerHTML = ''; msg(r.err); }
  else {
    msg(r.km > rangeOf(car, r) ? `${car.zh} 最远 ${car.range} км，这段 ${Math.round(r.km)} км 需要更高等级车厢` : '');
    const h = Math.floor(r.sec / 3600), m = Math.round(r.sec % 3600 / 60);
    const est = Math.round(Math.floor(r.km / 5) * 5 * KM_PTS * car.mult + Math.floor(r.km / 5 * car.mult * PTS_X));
    $('#sum').innerHTML = `距离 <b>${Math.round(r.km)} км</b> · 列车 <b>${r.day ? r.train : '«' + (TRAIN_NAME[r.line.id] || 'Россия') + '»'}</b><br>行程 <b>${h ? h + ' 小时 ' : ''}${m} 分钟</b>（1× 真实时长，车上可以快进）<br>途经 ${r.pts.length - 2} 站 · 预计收入 <b>${fmtMoney(est, true)}</b>`;
  }
  $('#cars').innerHTML = CARS.map(c => { const own = S.owned[c.id]; return `<div class="car ${S.car === c.id ? 'sel' : ''}" data-id="${c.id}"><div><div class="n">${c.zh} · ${c.ru}</div><div class="d">最远 ${c.range > 9999 ? '不限' : c.range + ' км'} · 噪音 ${Math.round(c.noise * 100)}% · 收入 ×${c.mult}${fareTxt(c)}</div></div><div class="p">${own ? (S.car === c.id ? '✓ 使用中' : '已拥有') : '解锁 ' + fmtMoney(c.price)}</div></div>`; }).join('');
  document.querySelectorAll('.car').forEach(el => el.onclick = () => {
    if (ride) return; const c = CAR(el.dataset.id);
    if (!S.owned[c.id]) { if (S.pts < c.price) { msg(`钱不够：需要 ${fmtMoney(c.price)}`); return; } askBox(`用 <b>${fmtMoney(c.price)}</b> 解锁「${c.zh}」？`, '解锁').then(y => { if (!y || ride || S.pts < c.price || S.owned[c.id]) return; S.pts -= c.price; S.owned[c.id] = 1; S.car = c.id; save(); updateUI(); refreshPreview(); }); return; }
    S.car = c.id; save(); updateUI(); refreshPreview();
  });
  $('#go').disabled = !ride && (r.err || r.km > rangeOf(car, r));
  $('#hist').innerHTML = S.hist.length ? S.hist.map(h => `<div>${h.d} · ${h.az} → ${h.bz} · ${h.km} км · ${h.ok ? fmtMoney(h.pts, true) : '提前下车'}</div>`).join('') : '<div>还没有乘车记录</div>';
  $('#staffList').innerHTML = STAFF.map(s => `<div>${s.t} · ${s.zh}</div>`).join('');
  updatePlanBtn();
}
$('#go').onclick = () => { if (ride) getOffBtn(); else startRide(); };
// ---- save code: carry progress between devices / versions (Mac app, online, GitHub copy) ----
function saveCode() {
  if (ride) saveRide();
  const d = Object.assign({}, S); for (const k of ['spTok', 'spClient', 'spRef', 'spExp']) delete d[k];
  const bytes = new TextEncoder().encode(JSON.stringify(d)); let bin = ''; bytes.forEach(b => bin += String.fromCharCode(b));
  return 'RZD1:' + btoa(bin);
}
function readCode(code) {
  const m = /RZD1:([A-Za-z0-9+/=\s]+)/.exec(code || ''); if (!m) return null;
  try { const bin = atob(m[1].replace(/\s+/g, '')), bytes = Uint8Array.from(bin, c => c.charCodeAt(0)); const d = JSON.parse(new TextDecoder().decode(bytes)); return d && typeof d === 'object' && 'pts' in d && d.owned ? d : null; } catch (e) { return null; }
}
$('#sExp').onclick = async () => {
  const code = saveCode();
  const y = await askBox(`这是你现在的存档码（现金 ${fmtMoney(S.pts)}${ride ? '，含正在坐的这趟车' : ''}）。复制后，到另一台设备的「粘贴存档码」里粘贴：<textarea readonly style="width:100%;height:90px;margin-top:8px;font:11px ui-monospace,monospace;word-break:break-all">${code}</textarea>`, '复制', '关闭');
  if (y) { try { await navigator.clipboard.writeText(code); msg('已复制存档码'); } catch (e) { msg('浏览器不让自动复制：请在框里全选后手动复制'); } }
};
$('#sImp').onclick = async () => {
  const y = await askBox('把另一台设备上复制的存档码粘贴到这里：<textarea id="impCode" style="width:100%;height:90px;margin-top:8px;font:11px ui-monospace,monospace"></textarea><div style="color:var(--mute);font-size:12px;margin-top:6px">载入后，这台设备现在的进度会被替换。</div>', '载入', '取消');
  if (!y) return;
  const d = readCode(($('#impCode') || {}).value);
  if (!d) { msg('存档码不对，请检查有没有复制完整'); return; }
  const keep = { spTok: S.spTok, spClient: S.spClient };
  const L = window.__LS || localStorage;
  try { L.setItem('rzd3d', JSON.stringify(Object.assign(d, keep))); L.setItem('rzd3d_at', String(Date.now())); } catch (e) { msg('保存失败'); return; }
  ride = null; location.reload();
};
$('#platBoard').onclick = () => boardAgain();
$('#platStay').onclick = () => getOffBtn();
$('#toggle').onclick = () => $('#plan').classList.toggle('hide');
$('#hPhoneRow').onclick = () => { sound.init(); phoneInfo(); }; $('#hPhoneRow').style.cursor = 'pointer'; $('#hPhoneRow').title = '手机状态（H）';
$('#bagBtn').onclick = () => { sound.init(); openBag(); };
$('#planBtn').onclick = () => openPlanner(); $('#planV').onclick = () => openPlanner(); $('#tsBtn').onclick = () => { sound.init(); cycleTS(); };
// settings
const bindSel = (id, key, f) => { const el = $(id); el.value = S[key]; el.onchange = () => { S[key] = el.value; save(); f && f(); }; };
bindSel('#sLight', 'light'); bindSel('#sWx', 'wx', () => { weather = pickWeather(); applyVisibility(); }); bindSel('#sSea', 'sea', () => refreshPreview()); bindSel('#sQ', 'q', () => setupComposer());
$('#sVol').value = S.vol; $('#sVol').oninput = () => { S.vol = +$('#sVol').value; sound.setVolume(S.vol); save(); };
$('#sPhone').checked = S.phoneOn !== false; $('#sPhone').onchange = () => { S.phoneOn = $('#sPhone').checked; save(); };
$('#sNeeds').checked = S.needs !== false; $('#sNeeds').onchange = () => { S.needs = $('#sNeeds').checked; save(); };
$('#sTts').checked = S.tts; $('#sTts').onchange = () => { S.tts = $('#sTts').checked; save(); };

function refreshPreview() {
  if (ride) return;
  previewRoute = currentRoute(); if (previewRoute.err) return;
  setupInterior(S.car); setupTrain(previewRoute, S.car); prepareWorld(previewRoute); weather = pickWeather(); applyVisibility();
}

// ---------------- map (wheel / pinch zoom, drag pan, follow train) ----------------
const MV = { z: 1, cx: null, cy: null, follow: false, pickFrom: true, drag: null, moved: 0 };
function mapBase() {
  const W = innerWidth, H = innerHeight, lon0 = 28, lon1 = 135, lat0 = 42, lat1 = 70;
  const k = Math.min((W - 120) / ((lon1 - lon0) * .55), (H - 120) / (lat1 - lat0));
  return { W, H, P: (lat, lon) => [60 + (lon - lon0) * .55 * k, 60 + (lat1 - lat) * k] };
}
function drawMap() {
  const svg = $('#mapSvg'), { W, H, P: P0 } = mapBase();
  if (MV.cx == null) { MV.cx = W / 2; MV.cy = H / 2; }
  const phDead = !!phoneDead(), phNet = phoneNet(), phLive = !phDead && phNet.ok; if (phLive && ride) ride.fix = dist / 1000; if (MV.follow && ride && phLive) { const g = geoAt(ride.route, dist / 1000); [MV.cx, MV.cy] = P0(g.lat, g.lon); }
  const z = MV.z, P = (lat, lon) => { const [x, y] = P0(lat, lon); return [(x - MV.cx) * z + W / 2, (y - MV.cy) * z + H / 2]; };
  const fs = Math.min(15, 11 + Math.log2(z)), sw = Math.min(7, 3.5 * Math.sqrt(z));
  let h = `<rect width="${W}" height="${H}" fill="transparent"/>`;
  // faint graticule so zoom/pan has a sense of place
  for (let lon = 30; lon <= 135; lon += 10) { const [x1, y1] = P(42, lon), [x2, y2] = P(72, lon); h += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#ffffff0d"/>`; }
  for (let lat = 45; lat <= 70; lat += 5) { const [x1, y1] = P(lat, 26), [x2, y2] = P(lat, 140); h += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#ffffff0d"/>`; }
  for (const L of LINES) {
    h += `<polyline fill="none" stroke="${L.color}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round" points="${L.stations.map(s => P(s.lat, s.lon).join(',')).join(' ')}"/>`;
    L.stations.forEach((s, i) => {
      const [x, y] = P(s.lat, s.lon); if (x < -80 || y < -40 || x > W + 80 || y > H + 40) return;
      const sel = s.id === S.from || s.id === S.to, label = z >= 3.5 || i === 0 || i === L.stations.length - 1 || sel || (z >= 1.8 ? s.km % 200 < 90 : s.km % 400 < 90);
      const r = (sel ? 6 : 3.5) * Math.min(1.8, Math.sqrt(z));
      h += `<g class="st" data-id="${s.id}"><circle cx="${x}" cy="${y}" r="${r + 6}" fill="transparent"/><circle cx="${x}" cy="${y}" r="${r}" fill="${sel ? '#fff' : L.color}" stroke="#0b0f15" stroke-width="1.5"/>${label ? `<text x="${x + r + 4}" y="${y - r - 2}" style="font-size:${fs}px">${s.zh}${z >= 5 ? ` <tspan style="fill:#6f7a86;font-size:${fs - 2}px">${s.name.replace(/ \(.+\)/, '')} · ${s.km} км</tspan>` : ''}</text>` : ''}</g>`;
    });
  }
  if (ride && !phLive && ride.fix != null) { const g = geoAt(ride.route, ride.fix), [x, y] = P(g.lat, g.lon); h += `<circle cx="${x}" cy="${y}" r="8" fill="#8a929b" stroke="#fff" stroke-width="2" opacity=".75"/><text x="${x + 13}" y="${y + 4}" style="font-size:12px;fill:#9aa3ad">最后定位</text>`; }
  if (ride && phLive) { const g = geoAt(ride.route, dist / 1000), [x, y] = P(g.lat, g.lon); h += `<circle cx="${x}" cy="${y}" r="9" fill="#d71920" stroke="#fff" stroke-width="3"><animate attributeName="r" values="8;12;8" dur="1.6s" repeatCount="indefinite"/></circle>`; }
  h += `<text x="60" y="${H - 40}" style="font-size:13px;fill:#9aa3ad">滚轮/双指缩放，拖动平移 · 点击车站：第一次选出发站，第二次选到达站（同一条线） · 按 1 返回车厢${phDead ? ' · 📵 手机没电：看不到实时位置，充上电再看' : !phLive ? ` · 📵 离线（${phNet.why}）：看不到实时位置，只有路线和车站` : ''}</text>`;
  svg.innerHTML = h;
  $('#mapZ').textContent = `${z < 10 ? z.toFixed(1) : Math.round(z)}×`; $('#mapFollow').classList.toggle('on', MV.follow);
  svg.querySelectorAll('.st').forEach(el => el.onclick = () => {
    if (ride || MV.moved > 4) return; const s = ST[el.dataset.id];
    if (MV.pickFrom || s.line.id !== S.line) { S.line = s.line.id; S.from = s.id; MV.pickFrom = false; } else { S.to = s.id; MV.pickFrom = true; }
    save(); fillSelects(); drawMap(); refreshPreview();
  });
}
function mapZoom(f, sx = innerWidth / 2, sy = innerHeight / 2) {
  const W = innerWidth, H = innerHeight, z1 = clamp(MV.z * f, 1, 40), f2 = z1 / MV.z;
  if (!MV.follow) { MV.cx += (sx - W / 2) / MV.z * (1 - 1 / f2); MV.cy += (sy - H / 2) / MV.z * (1 - 1 / f2); }
  MV.z = z1; drawMap();
}
{
  const svg = $('#mapSvg');
  svg.addEventListener('wheel', e => { e.preventDefault(); mapZoom(Math.exp(-e.deltaY * (e.ctrlKey ? .012 : .0025)), e.clientX, e.clientY); }, { passive: false });
  svg.addEventListener('gesturestart', e => { e.preventDefault(); MV.gs = 1; });
  svg.addEventListener('gesturechange', e => { e.preventDefault(); mapZoom(e.scale / (MV.gs || 1), e.clientX, e.clientY); MV.gs = e.scale; });
  svg.addEventListener('pointerdown', e => { MV.drag = { x: e.clientX, y: e.clientY }; MV.moved = 0; });
  addEventListener('pointermove', e => { if (!MV.drag || !$('#map').classList.contains('on')) return; const dx = e.clientX - MV.drag.x, dy = e.clientY - MV.drag.y; MV.moved += Math.abs(dx) + Math.abs(dy); if (MV.moved < 4) return; MV.follow = false; MV.cx -= dx / MV.z; MV.cy -= dy / MV.z; MV.drag = { x: e.clientX, y: e.clientY }; drawMap(); });
  addEventListener('pointerup', () => { MV.drag = null; setTimeout(() => MV.moved = 0, 0); });
  $('#mapIn').onclick = () => mapZoom(1.6); $('#mapOut').onclick = () => mapZoom(1 / 1.6);
  $('#mapFollow').onclick = () => { MV.follow = !MV.follow && !!ride; if (MV.follow && MV.z < 6) MV.z = 6; drawMap(); };
  $('#mapAll').onclick = () => { MV.follow = false; MV.z = 1; MV.cx = innerWidth / 2; MV.cy = innerHeight / 2; drawMap(); };
  setInterval(() => { if ($('#map').classList.contains('on') && ride) drawMap(); }, 2000);
}

// ---------------- Spotify (PKCE) ----------------
const REDIR = location.origin + location.pathname;
let lastTape = null, spPlaying = false;
const rndStr = n => { const a = new Uint8Array(n); crypto.getRandomValues(a); return Array.from(a, x => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[x % 62]).join(''); };
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function spConnect() {
  const id = $('#spI').value.trim(); if (!id) { msg('请先填 Client ID'); return; }
  if (!crypto.subtle) { msg('需要用 http://127.0.0.1:端口 打开'); return; }
  S.spClient = id; save(); const ver = rndStr(64); sessionStorage.setItem('sp_ver', ver);
  const ch = b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ver)));
  location.href = 'https://accounts.spotify.com/authorize?' + new URLSearchParams({ client_id: id, response_type: 'code', redirect_uri: REDIR, code_challenge_method: 'S256', code_challenge: ch, scope: 'user-read-currently-playing user-read-playback-state user-modify-playback-state' });
}
async function spToken(body) { const r = await fetch('https://accounts.spotify.com/api/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) }); if (!r.ok) throw new Error('token'); const j = await r.json(); S.spTok = { a: j.access_token, r: j.refresh_token || (S.spTok && S.spTok.r), exp: Date.now() + j.expires_in * 1000 }; save(); }
async function spApi(path, method = 'GET') { if (!S.spTok) return null; if (Date.now() > S.spTok.exp - 60000) { try { await spToken({ grant_type: 'refresh_token', refresh_token: S.spTok.r, client_id: S.spClient }); } catch (e) { S.spTok = null; save(); return null; } } return fetch('https://api.spotify.com/v1' + path, { method, headers: { Authorization: 'Bearer ' + S.spTok.a } }); }
async function spPoll() { try { const r = await spApi('/me/player/currently-playing'); if (!r || r.status === 204) { setTape(null); return; } if (!r.ok) return; const j = await r.json(), it = j.item; if (!it) { setTape(null); return; } spPlaying = !!j.is_playing; setTape({ t: it.name, a: (it.artists || []).map(a => a.name).join(', '), img: it.album?.images?.at(-1)?.url || '' }); } catch (e) { } }
function setTape(o) {
  lastTape = o;
  const nb = phoneNet(), off = nb.ok ? '' : ' · 📵离线：' + nb.why;
  $('#dT').textContent = o ? o.t : (S.spTok ? '没有在播放' : '没有磁带'); $('#dA').textContent = (o ? o.a : (S.spTok ? '打开 Spotify 播放音乐' : '点 ⚙ 连接 Spotify')) + off;
  $('#dArt').style.backgroundImage = o && o.img ? `url(${o.img})` : ''; $('#deck').classList.toggle('play', !!(o && spPlaying));
  if (interior && interior.cassette) { interior.cassette.setText(o ? o.t : '', (o ? o.a : (S.spTok ? '没有在播放' : 'Spotify 未连接')) + (nb.ok ? '' : ' 📵')); interior.cassette.playing = !!(o && spPlaying); }
}
async function spCtl(path, method) { const nb = phoneNet(); if (!nb.ok) { sub('', `📵 ${nb.why}——流媒体放不了，只能听磁带里已有的（离线）`, 4); return; } const r = await spApi(path, method); if (r && r.status === 403) sub('', '需要 Spotify Premium 才能远程控制播放', 4); setTimeout(spPoll, 600); }
$('#kPlay').onclick = () => spCtl(spPlaying ? '/me/player/pause' : '/me/player/play', 'PUT');
$('#kNext').onclick = () => spCtl('/me/player/next', 'POST'); $('#kPrev').onclick = () => spCtl('/me/player/previous', 'POST');
$('#kCfg').onclick = () => { $('#spR').value = REDIR; $('#spI').value = S.spClient || ''; $('#dlgSp').showModal(); };
$('#spX').onclick = () => $('#dlgSp').close(); $('#spOn').onclick = spConnect; $('#spOff').onclick = () => { S.spTok = null; save(); setTape(null); $('#dlgSp').close(); };
(async () => { const code = QP.get('code'); if (code && S.spClient) { try { await spToken({ grant_type: 'authorization_code', code, redirect_uri: REDIR, client_id: S.spClient, code_verifier: sessionStorage.getItem('sp_ver') }); } catch (e) { } history.replaceState(null, '', REDIR); } if (S.spTok) { spPoll(); setInterval(spPoll, 5000); } })();

// ---------------- boot ----------------
// start-up timing (ms since page start), kept in window.__bootT; ?perf sends it to the local server log
const BT = window.__bootT = Object.assign(window.__bootT || {}, { mainStart: Math.round(performance.now()) });
const paint = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));        // let the loading text show
const stageMsg = t => { const m = document.getElementById('lmsg'); if (m) m.textContent = t; };
async function boot() {
  BT.boot = Math.round(performance.now());
  stageMsg('① 正在铺设铁轨（生成沿途风景）…'); await paint();
  world = new World(scene, renderer); BT.world = Math.round(performance.now());
  stageMsg('② 正在布置车厢…'); await paint();
  fillSelects(); refreshPreview(); setView('cabin'); BT.preview = Math.round(performance.now());
  stageMsg('③ 正在准备画面（第一次会久一点）…'); await paint();
  try { resumeRide(); } catch (e) { console.error(e); S.cur = null; save(); ride = null; stage = 'idle'; }
  BT.resume = Math.round(performance.now());
  requestAnimationFrame(t => { last = t; requestAnimationFrame(t2 => { frame(t2); BT.firstFrame = Math.round(performance.now()); requestAnimationFrame(() => { BT.secondFrame = Math.round(performance.now()); if (QP.has('perf')) fetch('/__perf?' + new URLSearchParams(Object.entries(BT).map(([k, v]) => [k, String(v)]))).catch(() => {}); }); }); });
  setTimeout(() => { $('#loading').style.opacity = 0; setTimeout(() => $('#loading').remove(), 900); }, 400);
}
setTimeout(boot, 50);

// debug hooks
window.__rzd = { toiletLock, get camera() { return camera; }, S, invAdd, openShop, fmtMoney, money: fmtMoney, RUB_PER_STAR, openSuitcase, phoneInfo, quickEat, useGood, get lugObj() { return lugObj; }, get phone() { return S.phone; }, setPhone: (bat, sim) => { if (bat != null) S.phone.bat = bat; if (sim !== undefined) S.phone.sim = sim; save(); }, phoneTick: dm => phoneTick(dm), phoneNet, phoneSig, phoneUse, sleepUnits, get needs() { return ride && ride.needs; }, setNeeds: (c, f) => { if (!ride) return; if (c != null) ride.needs.clean = c; if (f != null) ride.needs.food = f; needsCheck(); }, needsTick: dm => needsTick(dm), needsMult, departure: () => { hallEnd(); departure(); }, get freightNow() { return freight; }, washAsk, washUp, get hall() { return hall; }, hallUse, hallStart, farZ, openTransfer, openUnderpass, get farTrains() { return farTrains; }, get underpass() { return underpass; }, get freight() { return freight; }, spawnFreight, passThrough, layoutCars, dinerOrder, sitDine, endDine, openStall, consist, cur, get visit() { return visit; }, get dineOrder() { return dineOrder; }, get vendor() { return vendor; }, get stage() { return stage; }, get train() { return train; }, getOffBtn, stepOut, boardAgain, stopNow, get plat() { return plat; }, get cig() { return cig; }, cigStart: () => cigStart(), act: k => act(k), askBox, saveRide, resumeRide, ml, lockMouse, unlockMouse, lookDelta, run: (sec, fps = 30) => { for (let i = 0; i < sec * fps; i++) step(last + 1000 / fps); }, drinkTea: (...a) => drinkTea(...a), toggleWalk: () => toggleWalk(), walkGoTo: id => walkGoTo(id), walkUse: () => walkUse(), get walk() { return walk; }, get foods() { return foods; }, get eating() { return eating; }, eatToggle: () => eatToggle(), staffVisit: (k, e) => staffVisit(k, e), orderMeal: () => orderMeal(), openPlanner: () => openPlanner(), planner, autoPlan: () => planner, keys, vendBuy: id => vendBuy(SNACKS.find(s => s.id === id)), useTitan: () => useTitan(), get readProp() { return readProp; }, makeDish, fillSelects: () => fillSelects(), refreshPreview: () => refreshPreview(), finishRide: a => finishRide(a), setSleep: (a, b) => setSleep(a, b), get lapOut() { return lapOut; }, get drink() { return drink; }, get composer() { return composer; }, get bloom() { return bloom; }, get grade() { return grade; }, sun, hemi, get S() { return S; }, get ride() { return ride; }, get scn() { return scn; }, get world() { return world; }, get interior() { return interior; }, scene, camera, renderer, setView, startRide, staff: id => staffVisit(id === 'inspect' ? 'inspect' : 'staff', STAFF.find(s => s.id === id)), jump: sec => { if (ride) ride.t = sec; }, freight: k => spawnFreight(k), walker: () => { walkAcc = 99; }, previewTrain: cls => { setupTrain(previewRoute || currentRoute(), cls); applyVisibility(); }, setWeather: w => { weather = w; applyVisibility(); }, look, sound, openBag, invAdd, invTake, useGood, openShop, stowLuggage, lugTo, placeLuggage, get lug() { return lugObj; }, get inv() { return S.inv; }, shelf: (id, kind = 'kiosk') => shelfFor(ST[id], kind).map(x => `${x.g.id}:${x.price}`) };
