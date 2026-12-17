// Procedural textures (canvas based) with matching normal maps.
import * as THREE from 'three';

let ANISO = 4;
export function setAniso(a) { ANISO = a; }

// ---------- noise ----------
export function rng(seed) { let a = seed >>> 0 || 1; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const PERM = new Uint8Array(512); { const r = rng(1337), p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) PERM[i] = p[i & 255]; }
const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
function grad(h, x, y) { const u = (h & 1) ? x : -x, v = (h & 2) ? y : -y; return (h & 4) ? u + v * .5 : u * .5 + v; }
// periodic 2D gradient noise (period px,py in lattice units) -> ~[-1,1]
export function pnoise(x, y, px = 256, py = 256) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const X0 = ((xi % px) + px) % px, Y0 = ((yi % py) + py) % py, X1 = (X0 + 1) % px, Y1 = (Y0 + 1) % py;
  const h00 = PERM[PERM[X0 & 255] + (Y0 & 255)], h10 = PERM[PERM[X1 & 255] + (Y0 & 255)], h01 = PERM[PERM[X0 & 255] + (Y1 & 255)], h11 = PERM[PERM[X1 & 255] + (Y1 & 255)];
  const u = fade(xf), v = fade(yf);
  const a = grad(h00, xf, yf), b = grad(h10, xf - 1, yf), c = grad(h01, xf, yf - 1), d = grad(h11, xf - 1, yf - 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 1.2;
}
export function fbm(x, y, oct = 4, px = 256, py = 256) { let s = 0, a = .5, f = 1; for (let i = 0; i < oct; i++) { s += a * pnoise(x * f, y * f, px * f, py * f); a *= .5; f *= 2; } return s; }

// ---------- canvas helpers ----------
export function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
const hex = c => { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
// paint a canvas from a per-pixel function returning [r,g,b] (0..255) and height (0..1)
function paint(w, h, fn) {
  const c = canvas(w, h), g = c.getContext('2d'), img = g.createImageData(w, h), d = img.data;
  const H = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = fn(x, y), i = (y * w + x) * 4;
    d[i] = o[0]; d[i + 1] = o[1]; d[i + 2] = o[2]; d[i + 3] = o[4] === undefined ? 255 : o[4];
    H[y * w + x] = o[3] === undefined ? .5 : o[3];
  }
  g.putImageData(img, 0, 0); c.height_ = H; return c;
}
function normalFromHeight(H, w, h, strength = 2) {
  const c = canvas(w, h), g = c.getContext('2d'), img = g.createImageData(w, h), d = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const l = H[y * w + ((x - 1 + w) % w)], r = H[y * w + ((x + 1) % w)], u = H[((y - 1 + h) % h) * w + x], dn = H[((y + 1) % h) * w + x];
    let nx = (l - r) * strength, ny = (dn - u) * strength, nz = 1; const L = Math.hypot(nx, ny, nz); nx /= L; ny /= L; nz /= L;
    const i = (y * w + x) * 4; d[i] = (nx * .5 + .5) * 255; d[i + 1] = (ny * .5 + .5) * 255; d[i + 2] = (nz * .5 + .5) * 255; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0); return c;
}
export function toTex(c, { repeat = [1, 1], srgb = true, wrap = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (wrap) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.repeat.set(repeat[0], repeat[1]); t.anisotropy = ANISO; t.needsUpdate = true; return t;
}
function pack(c, strength, repeat, extra = {}) {
  const map = toTex(c, { repeat }), normalMap = toTex(normalFromHeight(c.height_, c.width, c.height, strength), { repeat, srgb: false });
  return { map, normalMap, ...extra };
}
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const cl = v => Math.max(0, Math.min(255, v));

const cache = new Map();
const memo = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };

// ---------- materials textures ----------
export function fabric(colA, colB = null, pattern = 'weave', size = 512) {
  return memo('fab' + colA + colB + pattern, () => {
    const A = hex(colA), B = hex(colB || colA);
    const c = paint(size, size, (x, y) => {
      const wx = Math.sin(x * Math.PI / 2) * Math.sin(y * Math.PI / 2);          // fine weave (2px)
      const thread = (Math.sin(x * 1.57 + Math.sin(y * .7) * .4) * .5 + .5) * ((y >> 1) & 1) + (Math.sin(y * 1.57) * .5 + .5) * ((x >> 1) & 1 ^ 1);
      const n = fbm(x / 64, y / 64, 3, size / 64, size / 64);
      let k = 0;
      if (pattern === 'diamond') { const u = (x + y) % 64, v = ((x - y) % 64 + 64) % 64; k = (u < 3 || v < 3) ? 1 : 0; }
      else if (pattern === 'stripe') { k = ((x % 48) < 6) ? 1 : 0; }
      else if (pattern === 'check') { k = (((x >> 5) + (y >> 5)) & 1) ? .6 : 0; }
      const base = mixc(A, B, k);
      const l = .86 + thread * .12 + n * .08;
      return [cl(base[0] * l), cl(base[1] * l), cl(base[2] * l), thread * .6 + wx * .2 + n * .2];
    });
    return pack(c, 3.5, [1, 1]);
  });
}
export function leather(col, size = 512) {
  return memo('lea' + col, () => {
    const A = hex(col);
    const c = paint(size, size, (x, y) => {
      const n = fbm(x / 9, y / 9, 3, size / 9 | 0, size / 9 | 0), m = fbm(x / 80, y / 80, 2, size / 80 | 0, size / 80 | 0);
      const cell = Math.abs(pnoise(x / 6, y / 6, size / 6 | 0, size / 6 | 0));
      const l = .9 + n * .1 + m * .08 - (cell < .06 ? .08 : 0);
      return [cl(A[0] * l), cl(A[1] * l), cl(A[2] * l), .5 + n * .3 - (cell < .06 ? .3 : 0)];
    });
    return pack(c, 2.2, [1, 1]);
  });
}
export function wood(colA, colB, size = 512, vertical = false) {
  return memo('wood' + colA + colB + vertical, () => {
    const A = hex(colA), B = hex(colB);
    const c = paint(size, size, (x, y) => {
      if (vertical) [x, y] = [y, x];
      const w = fbm(x / 160, y / 14, 4, size / 160 | 0 || 1, size / 14 | 0) * 6;
      const ring = Math.sin((y / 10 + w) * 1.1) * .5 + .5, fine = fbm(x / 3, y / 40, 2, size / 3 | 0, size / 40 | 0 || 1);
      const t = Math.pow(ring, 3) * .7 + fine * .15;
      const col = mixc(A, B, Math.max(0, Math.min(1, t)));
      return [cl(col[0]), cl(col[1]), cl(col[2]), ring * .4 + fine * .3];
    });
    return pack(c, 1.2, [1, 1]);
  });
}
export function plastic(col, size = 256, speck = .05) {
  return memo('pl' + col + speck, () => {
    const A = hex(col), r = rng(7);
    const c = paint(size, size, (x, y) => { const n = fbm(x / 20, y / 20, 2, size / 20 | 0, size / 20 | 0); const s = r() < speck ? .9 : 1; const l = (.97 + n * .04) * s; return [cl(A[0] * l), cl(A[1] * l), cl(A[2] * l), .5 + n * .2]; });
    return pack(c, .8, [1, 1]);
  });
}
export function carpet(colA = '#7a1c24', colB = '#1f5d3a', size = 512) {
  return memo('carp' + colA + colB, () => {
    const A = hex(colA), B = hex(colB), G = [190, 160, 80];
    const c = paint(size, size, (x, y) => {
      const pile = fbm(x / 2.2, y / 2.2, 2, size / 2.2 | 0, size / 2.2 | 0);
      let col = A; const u = x / size;
      if ((u > .06 && u < .11) || (u > .89 && u < .94)) col = B;
      if ((u > .13 && u < .145) || (u > .855 && u < .87)) col = G;
      if (u > .2 && u < .8) { const yy = y % 128, xx = x - size / 2; if (Math.abs(Math.abs(xx) / 1.3 + Math.abs(yy - 64)) < 26 && Math.abs(Math.abs(xx) / 1.3 + Math.abs(yy - 64)) > 20) col = G; }
      const l = .82 + pile * .22;
      return [cl(col[0] * l), cl(col[1] * l), cl(col[2] * l), pile * .5 + .5];
    });
    return pack(c, 4, [1, 1]);
  });
}
export function lino(col = '#6b6258', size = 512) {
  return memo('lino' + col, () => {
    const A = hex(col), r = rng(3);
    const c = paint(size, size, (x, y) => { const n = fbm(x / 30, y / 30, 3, size / 30 | 0, size / 30 | 0); const s = r(); const l = .9 + n * .12 + (s > .97 ? .12 : s < .03 ? -.12 : 0); return [cl(A[0] * l), cl(A[1] * l), cl(A[2] * l), .5]; });
    return pack(c, .5, [1, 1]);
  });
}
export function rzdLogo(w = 256, h = 128, bg = null, fg = '#e21a1a') {
  const c = canvas(w, h), g = c.getContext('2d');
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
  g.fillStyle = fg; g.font = `900 ${h * .62}px "Arial Black", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.save(); g.translate(w / 2, h / 2); g.transform(1, 0, -.12, 1, 0, 0); g.fillText('РЖД', 0, h * .04); g.restore();
  return c;
}
export function runner(size = 512) {
  return memo('runner', () => {
    const c = canvas(size, size), g = c.getContext('2d');
    g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, size, size);
    const n = paint(size, size, (x, y) => { const v = 235 + fbm(x / 3, y / 3, 2, size / 3 | 0, size / 3 | 0) * 14; return [v, v - 2, v - 6]; }); g.drawImage(n, 0, 0);
    g.fillStyle = '#c4161c'; g.fillRect(0, 22, size, 10); g.fillRect(0, size - 32, size, 10);
    g.fillStyle = '#c4161c'; for (let i = 0; i < size; i += 32) { g.fillRect(i + 8, 40, 14, 6); g.fillRect(i + 8, size - 46, 14, 6); }
    g.drawImage(rzdLogo(300, 150), size / 2 - 150, size / 2 - 75);
    return toTex(c, { wrap: false });
  });
}
export function curtain(col = '#2c4a7a', size = 512) {
  return memo('curt' + col, () => {
    const A = hex(col);
    const base = paint(size, size, (x, y) => { const fold = Math.sin(x / size * Math.PI * 14) * .5 + .5; const n = fbm(x / 3, y / 3, 2, size / 3 | 0, size / 3 | 0); const l = .75 + fold * .3 + n * .05; return [cl(A[0] * l), cl(A[1] * l), cl(A[2] * l), fold * .8 + n * .1]; });
    const g = base.getContext('2d'); g.globalAlpha = .55;
    const logo = rzdLogo(110, 55, null, '#e8e3d6'); for (let y = 30; y < size; y += 120) for (let x = ((y / 120) & 1) * 60; x < size; x += 130) g.drawImage(logo, x, y);
    g.globalAlpha = 1; return pack(base, 6, [1, 1]);
  });
}
export function brick(size = 512, col = '#8e3b2c') {
  return memo('brick' + col, () => {
    const A = hex(col), M = [200, 190, 175];
    const c = paint(size, size, (x, y) => {
      const bh = 16, bw = 48, row = Math.floor(y / bh), off = (row & 1) * bw / 2, xx = (x + off) % bw, yy = y % bh;
      const mortar = xx < 3 || yy < 3; const id = Math.floor((x + off) / bw) * 31 + row * 17; const v = (Math.sin(id * 12.9898) * 43758.5453 % 1 + 1) % 1;
      const n = fbm(x / 6, y / 6, 2, size / 6 | 0, size / 6 | 0);
      if (mortar) return [cl(M[0] + n * 20), cl(M[1] + n * 20), cl(M[2] + n * 20), .2];
      const l = .8 + v * .3 + n * .1; return [cl(A[0] * l), cl(A[1] * l), cl(A[2] * l), .7 + n * .2];
    });
    return pack(c, 3, [1, 1]);
  });
}
export function plaster(col = '#e8d9a8', size = 256) {
  return memo('plas' + col, () => { const A = hex(col); const c = paint(size, size, (x, y) => { const n = fbm(x / 12, y / 12, 4, size / 12 | 0, size / 12 | 0); const l = .9 + n * .12; return [cl(A[0] * l), cl(A[1] * l), cl(A[2] * l), .5 + n * .4]; }); return pack(c, 1.5, [1, 1]); });
}
export function planks(col = '#7a5a3a', size = 256) {
  return memo('plank' + col, () => {
    const A = hex(col);
    const c = paint(size, size, (x, y) => { const ph = 32, yy = y % ph, gap = yy < 2; const n = fbm(x / 40, y / 4, 3, size / 40 | 0 || 1, size / 4 | 0); const round = Math.sin(yy / ph * Math.PI); const l = gap ? .45 : (.7 + round * .3 + n * .12); return [cl(A[0] * l), cl(A[1] * l), cl(A[2] * l), gap ? 0 : round * .8 + n * .1]; });
    return pack(c, 3, [1, 1]);
  });
}
export function corrugated(col = '#3d6b4a', size = 128) {
  return memo('corr' + col, () => { const A = hex(col); const c = paint(size, size, (x, y) => { const w = Math.sin(x / size * Math.PI * 16) * .5 + .5, n = fbm(x / 20, y / 20, 2, size / 20 | 0 || 1, size / 20 | 0 || 1); const l = .75 + w * .3 + n * .08; return [cl(A[0] * l), cl(A[1] * l), cl(A[2] * l), w]; }); return pack(c, 4, [1, 1]); });
}
export function concrete(size = 256, col = '#9a9890') {
  return memo('conc' + col, () => { const A = hex(col), r = rng(11); const c = paint(size, size, (x, y) => { const n = fbm(x / 16, y / 16, 4, size / 16 | 0, size / 16 | 0), s = r() > .985 ? -.2 : 0; const l = .88 + n * .14 + s; return [cl(A[0] * l), cl(A[1] * l), cl(A[2] * l), .5 + n * .3 + s]; }); return pack(c, 1.6, [1, 1]); });
}
export function asphalt(size = 256) {
  return memo('asph', () => { const r = rng(5); const c = paint(size, size, (x, y) => { const n = fbm(x / 10, y / 10, 3, size / 10 | 0, size / 10 | 0), s = r(); const v = 58 + n * 14 + (s > .9 ? 18 : 0); return [v, v, v + 2, .5 + n * .2 + (s > .9 ? .2 : 0)]; }); return pack(c, 1.5, [1, 1]); });
}
export function gravel(size = 512) {
  return memo('grav', () => {
    const r = rng(17), c = canvas(size), g = c.getContext('2d'); g.fillStyle = '#5b554d'; g.fillRect(0, 0, size, size);
    const H = new Float32Array(size * size).fill(.2);
    for (let i = 0; i < 9000; i++) {
      const x = r() * size, y = r() * size, rr = 2 + r() * 4.5, v = 70 + r() * 80, tint = r() * 18;
      g.fillStyle = `rgb(${v + tint},${v + tint * .6},${v})`; g.beginPath(); g.ellipse(x, y, rr, rr * (.6 + r() * .4), r() * 3, 0, Math.PI * 2); g.fill();
      for (let yy = -rr; yy <= rr; yy++) for (let xx = -rr; xx <= rr; xx++) { const d = 1 - (xx * xx + yy * yy) / (rr * rr); if (d > 0) { const ix = (((x + xx) | 0) + size) % size, iy = (((y + yy) | 0) + size) % size; H[iy * size + ix] = Math.max(H[iy * size + ix], Math.sqrt(d)); } }
    }
    c.height_ = H; return pack(c, 2.5, [1, 1]);
  });
}
// ballast with concrete sleepers across (u along track, sleepers every 1/8 of texture)
export function trackBed(size = 512) {
  return memo('bed', () => {
    const base = gravel(512).map.image, c = canvas(size, size), g = c.getContext('2d');
    g.drawImage(base, 0, 0, size, size);
    const H = new Float32Array(size * size); const bh = base.height_ || null;
    const sleepers = 8, sw = size / sleepers * .42;
    for (let i = 0; i < sleepers; i++) {
      const x0 = i * size / sleepers + (size / sleepers - sw) / 2;
      const grd = g.createLinearGradient(x0, 0, x0 + sw, 0); grd.addColorStop(0, '#7d7b74'); grd.addColorStop(.5, '#a3a198'); grd.addColorStop(1, '#6f6d66');
      g.fillStyle = grd; g.fillRect(x0, size * .08, sw, size * .84);
      g.fillStyle = 'rgba(40,35,30,.35)'; g.fillRect(x0, size * .26, sw, size * .05); g.fillRect(x0, size * .69, sw, size * .05);
    }
    // rust/oil staining along the middle
    const n = paint(size, size, (x, y) => { const v = fbm(x / 40, y / 20, 3, size / 40 | 0, size / 20 | 0); const a = Math.max(0, .35 - Math.abs(y / size - .5)) * (v * .5 + .5); return [80, 50, 30, 0, a * 255]; });
    g.drawImage(n, 0, 0);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const xi = x % (size / sleepers); const on = xi > (size / sleepers - sw) / 2 && xi < (size / sleepers + sw) / 2 && y > size * .08 && y < size * .92; H[y * size + x] = on ? .9 : (bh ? bh[y * 512 / size * 512 + x] * .6 : .3); }
    c.height_ = H; return pack(c, 2.5, [1, 1]);
  });
}
export function ground(season, soil = '#5d7a3a', size = 1024) {
  return memo('gr' + season + soil, () => {
    const S = season, base = hex(soil);
    const pal = S === 'winter' ? [[232, 238, 246], [214, 224, 238], [245, 248, 252]] :
      S === 'autumn' ? [[150, 128, 60], [120, 100, 50], [175, 150, 80]] :
      S === 'spring' ? [mixc(base, [120, 140, 60], .3), [95, 120, 50], [140, 160, 80]] :
      [base, mixc(base, [60, 80, 30], .5), mixc(base, [150, 160, 70], .4)];
    const r = rng(23);
    const c = paint(size, size, (x, y) => {
      const n1 = fbm(x / 140, y / 140, 4, size / 140 | 0 || 1, size / 140 | 0 || 1), n2 = fbm(x / 14, y / 14, 3, size / 14 | 0, size / 14 | 0), n3 = pnoise(x / 2.5, y / 2.5, size / 2.5 | 0, size / 2.5 | 0);
      let col = mixc(pal[0], pal[1], Math.max(0, Math.min(1, n1 + .5)));
      col = mixc(col, pal[2], Math.max(0, n2) * .6);
      if (S !== 'winter' && n1 < -.32) col = mixc(col, [120, 100, 70], Math.min(1, (-.32 - n1) * 4));       // dirt patches
      const l = .9 + n3 * .14;
      let out = [cl(col[0] * l), cl(col[1] * l), cl(col[2] * l), .5 + n2 * .3 + n3 * .2];
      if (S === 'summer' && r() > .9993) out = [240, 230, 60, 1];
      if (S === 'summer' && r() > .9995) out = [235, 235, 240, 1];
      return out;
    });
    return pack(c, S === 'winter' ? 1 : 3, [1, 1]);
  });
}
export function birchBark(size = 256) {
  return memo('birch', () => {
    const r = rng(9), c = paint(size, size, (x, y) => { const n = fbm(x / 30, y / 6, 3, size / 30 | 0, size / 6 | 0); const v = 228 + n * 20; return [v, v - 4, v - 10, .6]; });
    const g = c.getContext('2d'); g.fillStyle = '#26221e';
    for (let i = 0; i < 70; i++) { const y = r() * size, x = r() * size, w = 8 + r() * 40, h = 1.5 + r() * 3.5; g.globalAlpha = .55 + r() * .45; g.fillRect(x, y, w, h); g.fillRect((x + size * .5) % size, y, w * .4, h); }
    g.globalAlpha = 1; return pack(c, 2, [1, 1]);
  });
}
export function pineBark(size = 256) {
  return memo('pine', () => { const c = paint(size, size, (x, y) => { const n = fbm(x / 10, y / 34, 4, size / 10 | 0, size / 34 | 0 || 1), cell = Math.abs(pnoise(x / 14, y / 30, size / 14 | 0, size / 30 | 0 || 1)); const crack = cell < .05; const base = crack ? [50, 35, 25] : [150 + n * 50, 85 + n * 30, 50 + n * 20]; return [cl(base[0]), cl(base[1]), cl(base[2]), crack ? 0 : .6 + n * .3]; }); return pack(c, 3, [1, 1]); });
}
export function foliage(col, size = 256, needles = false) {
  return memo('fol' + col + needles, () => {
    const A = hex(col), r = rng(31);
    const c = paint(size, size, (x, y) => { const n = fbm(x / 8, y / 8, 3, size / 8 | 0, size / 8 | 0), m = fbm(x / 40, y / 40, 2, size / 40 | 0, size / 40 | 0); const l = .7 + n * .45 + m * .2; return [cl(A[0] * l), cl(A[1] * l), cl(A[2] * l), .5 + n * .5]; });
    const g = c.getContext('2d');
    for (let i = 0; i < (needles ? 2500 : 1600); i++) { const x = r() * size, y = r() * size, l = .6 + r() * .7; g.strokeStyle = `rgba(${cl(A[0] * l)},${cl(A[1] * l)},${cl(A[2] * l)},.8)`; g.lineWidth = needles ? .8 : 2.2; g.beginPath(); const a = r() * 6.28, len = needles ? 5 : 3; g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke(); }
    return pack(c, 3, [1, 1]);
  });
}
export function water(size = 512) {
  return memo('water', () => { const c = paint(size, size, (x, y) => { const n = fbm(x / 22, y / 10, 4, size / 22 | 0, size / 10 | 0 || 1); return [40, 70, 90, n * .5 + .5]; }); return { normalMap: toTex(normalFromHeight(c.height_, size, size, 3), { srgb: false }) }; });
}
export function rock(size = 256, col = '#7d7870') {
  return memo('rock' + col, () => { const A = hex(col); const c = paint(size, size, (x, y) => { const n = fbm(x / 26, y / 26, 5, size / 26 | 0, size / 26 | 0); const l = .75 + n * .35; return [cl(A[0] * l), cl(A[1] * l * .98), cl(A[2] * l * .95), n * .5 + .5]; }); return pack(c, 4, [1, 1]); });
}
export function sunflowers(size = 512) {
  return memo('sunf', () => {
    const r = rng(41), c = canvas(size), g = c.getContext('2d'); g.fillStyle = '#4f6a2a'; g.fillRect(0, 0, size, size);
    for (let i = 0; i < 1400; i++) { const x = r() * size, y = r() * size, s = 3 + r() * 4; g.fillStyle = '#3c5a20'; g.fillRect(x - s, y - s * .3, s * 2, s * .6); g.fillStyle = `rgb(${230 + r() * 25},${170 + r() * 40},20)`; g.beginPath(); g.arc(x, y, s, 0, 7); g.fill(); g.fillStyle = '#4a2e12'; g.beginPath(); g.arc(x, y, s * .45, 0, 7); g.fill(); }
    const H = new Float32Array(size * size).fill(.5); c.height_ = H; return pack(c, 1, [1, 1]);
  });
}
export function wheatField(season, size = 512) {
  return memo('wheat' + season, () => {
    const pal = season === 'summer' ? [[200, 178, 92], [170, 150, 70]] : season === 'autumn' ? [[130, 105, 60], [100, 85, 50]] : season === 'spring' ? [[110, 150, 60], [90, 130, 50]] : [[235, 240, 248], [220, 228, 240]];
    const c = paint(size, size, (x, y) => { const rows = Math.sin(y / 3.2) * .5 + .5, n = fbm(x / 40, y / 40, 3, size / 40 | 0, size / 40 | 0); const col = mixc(pal[0], pal[1], rows * .5 + n * .5); const l = .9 + pnoise(x / 2, y / 2, size / 2, size / 2) * .1; return [cl(col[0] * l), cl(col[1] * l), cl(col[2] * l), rows]; });
    return pack(c, 2, [1, 1]);
  });
}

// maize rows on the black soil of the north-east plain (rows are wider apart and darker than wheat; spring = bare soil with sprouts)
export function cornField(season, size = 512) {
  return memo('corn' + season, () => {
    const pal = season === 'summer' ? [[52, 98, 38], [34, 72, 28]] : season === 'autumn' ? [[150, 118, 58], [112, 86, 44]] : season === 'spring' ? [[58, 46, 34], [78, 100, 44]] : [[235, 240, 248], [220, 228, 240]];
    const c = paint(size, size, (x, y) => { const rows = Math.sin(y / 4.6) * .5 + .5, n = fbm(x / 36, y / 36, 3, size / 36 | 0, size / 36 | 0); const col = mixc(pal[0], pal[1], rows * .65 + n * .35); const l = .88 + pnoise(x / 2, y / 2, size / 2, size / 2) * .12; return [cl(col[0] * l), cl(col[1] * l), cl(col[2] * l), rows]; });
    return pack(c, 2, [1, 1]);
  });
}

// ---------- signs / livery ----------
// Chinese platform name board: white, big hanzi + pinyin, the previous / next station small at the sides (no real logo, just the style)
export function stationSignCN(zh, py, prevZh, nextZh, w = 1024, h = 256) {
  const c = canvas(w, h), g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#1f5aa6'; g.fillRect(0, 0, w, h * .09); g.fillRect(0, h * .91, w, h * .09);
  g.textBaseline = 'middle'; g.textAlign = 'center';
  let fs = h * .46; const fam = '"PingFang SC","Heiti SC","Microsoft YaHei",sans-serif';
  g.font = `800 ${fs}px ${fam}`; while (g.measureText(zh).width > w * .5 && fs > 24) { fs -= 4; g.font = `800 ${fs}px ${fam}`; }
  g.fillStyle = '#111'; g.fillText(zh, w / 2, h * .42);
  g.fillStyle = '#333'; g.font = `600 ${h * .15}px Arial`; g.fillText(py || '', w / 2, h * .76);
  g.font = `500 ${h * .12}px ${fam}`; g.fillStyle = '#555';
  if (prevZh) { g.textAlign = 'left'; g.fillText('← ' + prevZh, w * .03, h * .42); }
  if (nextZh) { g.textAlign = 'right'; g.fillText(nextZh + ' →', w * .97, h * .42); }
  return toTex(c, { wrap: false });
}
export function stationSign(name, zh, w = 1024, h = 256) {
  const c = canvas(w, h), g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#0d47a1'; g.fillRect(0, 0, w, h * .12); g.fillRect(0, h * .88, w, h * .12);
  g.fillStyle = '#e21a1a'; g.fillRect(w * .03, h * .3, h * .38, h * .38);
  g.fillStyle = '#fff'; g.font = `900 ${h * .17}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('РЖД', w * .03 + h * .19, h * .49);
  g.fillStyle = '#111'; g.textAlign = 'left';
  let fs = h * .34; g.font = `700 ${fs}px "Helvetica Neue", Arial, sans-serif`;
  const nm = name.toUpperCase(); while (g.measureText(nm).width > w * .78 && fs > 20) { fs -= 4; g.font = `700 ${fs}px "Helvetica Neue", Arial, sans-serif`; }
  g.fillText(nm, w * .03 + h * .48, h * .42);
  g.fillStyle = '#444'; g.font = `500 ${h * .17}px "PingFang SC","Heiti SC",sans-serif`; g.fillText(zh || '', w * .03 + h * .48, h * .72);
  return toTex(c, { wrap: false });
}
export function livery(kind = 'coach', w = 2048, h = 256) {
  return memo('liv' + kind, () => {
    const c = canvas(w, h), g = c.getContext('2d');
    if (kind === 'sapsan') {
      g.fillStyle = '#f2f3f5'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#d71920'; g.fillRect(0, h * .62, w, h * .2); g.fillStyle = '#9aa0a8'; g.fillRect(0, h * .82, w, h * .18);
      g.fillStyle = '#1b1f26'; g.fillRect(0, h * .3, w, h * .22);
    } else if (kind === 'lastochka') {
      g.fillStyle = '#eef0f2'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#d71920'; g.fillRect(0, h * .58, w, h * .1); g.fillStyle = '#5a6068'; g.fillRect(0, h * .68, w, h * .32);
      g.fillStyle = '#1b1f26'; g.fillRect(0, h * .28, w, h * .24);
    } else if (kind === 'freight') {
      g.fillStyle = '#6d3a26'; g.fillRect(0, 0, w, h);
    } else {
      g.fillStyle = '#c9cdd2'; g.fillRect(0, 0, w, h);        // RZD long-distance: grey with red band
      g.fillStyle = '#d71920'; g.fillRect(0, h * .62, w, h * .14); g.fillStyle = '#7e858d'; g.fillRect(0, h * .76, w, h * .24);
      g.fillStyle = '#e8eaec'; g.fillRect(0, 0, w, h * .06);
    }
    const n = paint(512, 64, (x, y) => { const v = fbm(x / 30, y / 8, 3, 512 / 30 | 0, 8); return [0, 0, 0, 0, Math.max(0, v) * 30]; });
    g.drawImage(n, 0, 0, w, h);
    if (kind !== 'freight') { g.drawImage(rzdLogo(220, 110, null, kind === 'coach' ? '#d71920' : '#d71920'), w * .44, h * .06); }
    return toTex(c, { wrap: false });
  });
}
export function faceTex(skin = '#e8bd98', hair = '#4a3020', female = true) {
  return memo('face' + skin + hair + female, () => {
    const c = canvas(256, 256), g = c.getContext('2d');
    g.fillStyle = skin; g.fillRect(0, 0, 256, 256);
    // map: u wraps around the head, face centered at u=.75 (-Z faces... we rotate mesh instead)
    const cx = 128, cy = 140;
    g.fillStyle = 'rgba(200,110,100,.25)'; g.beginPath(); g.ellipse(cx - 30, cy + 22, 14, 9, 0, 0, 7); g.ellipse(cx + 30, cy + 22, 14, 9, 0, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(cx - 22, cy, 9, 5, 0, 0, 7); g.ellipse(cx + 22, cy, 9, 5, 0, 0, 7); g.fill();
    g.fillStyle = '#3b4a5a'; g.beginPath(); g.arc(cx - 22, cy, 4.2, 0, 7); g.arc(cx + 22, cy, 4.2, 0, 7); g.fill();
    g.fillStyle = '#111'; g.beginPath(); g.arc(cx - 22, cy, 2, 0, 7); g.arc(cx + 22, cy, 2, 0, 7); g.fill();
    g.strokeStyle = hair; g.lineWidth = 3; g.beginPath(); g.moveTo(cx - 33, cy - 12); g.quadraticCurveTo(cx - 22, cy - 18, cx - 11, cy - 12); g.moveTo(cx + 11, cy - 12); g.quadraticCurveTo(cx + 22, cy - 18, cx + 33, cy - 12); g.stroke();
    g.strokeStyle = 'rgba(120,70,60,.5)'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, cy + 4); g.lineTo(cx - 4, cy + 26); g.lineTo(cx + 3, cy + 28); g.stroke();
    g.fillStyle = female ? '#b3474f' : '#9a5a55'; g.beginPath(); g.moveTo(cx - 14, cy + 42); g.quadraticCurveTo(cx, cy + 50, cx + 14, cy + 42); g.quadraticCurveTo(cx, cy + 45, cx - 14, cy + 42); g.fill();
    return toTex(c, { wrap: false });
  });
}
export function screenTex(w = 512, h = 288) { const c = canvas(w, h); return { c, g: c.getContext('2d'), tex: toTex(c, { wrap: false }) }; }
export function glassDirt(size = 512) {
  return memo('dirt', () => { const c = paint(size, size, (x, y) => { const n = fbm(x / 60, y / 60, 4, size / 60 | 0, size / 60 | 0), b = Math.pow(y / size, 3); const a = Math.max(0, n * .5 + .5) * 22 + b * 40; return [190, 180, 160, 0, a]; }); return toTex(c, { wrap: false }); });
}
