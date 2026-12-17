// Synthesised train soundscape (WebAudio) + Russian announcements (speechSynthesis).
export class Sound {
  constructor() { this.ac = null; this.vol = .7; this.noiseK = 1; this.lastAxle = null; this.ready = false; }
  init() {
    if (this.ac) { this.ensure(); return; }
    let ac;
    try { ac = this.ac = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); } catch (e) { try { ac = this.ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e2) { this.ac = null; return; } }
    ac.onstatechange = () => { if (ac.state !== 'running' && ac.state !== 'closed') this.ensure(); };
    this.master = ac.createGain(); this.master.gain.value = this.vol; this.master.connect(ac.destination);
    // reverb (tunnel)
    const len = ac.sampleRate * 2.2, ir = ac.createBuffer(2, len, ac.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    this.conv = ac.createConvolver(); this.conv.buffer = ir; this.revSend = ac.createGain(); this.revSend.gain.value = .02; this.revSend.connect(this.conv); this.conv.connect(this.master);
    // bus for train noises (scaled by car class)
    this.trainBus = ac.createGain(); this.trainBus.connect(this.master); this.trainBus.connect(this.revSend);
    const noiseBuf = (type) => { const n = ac.sampleRate * 4, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); let last = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (type === 'brown') { last = (last + .02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; } return b; };
    this.brown = noiseBuf('brown'); this.white = noiseBuf('white');
    const loop = (buf) => { const s = ac.createBufferSource(); s.buffer = buf; s.loop = true; s.start(); return s; };
    // rolling rumble
    this.roll = ac.createGain(); this.roll.gain.value = 0; this.rollF = ac.createBiquadFilter(); this.rollF.type = 'lowpass'; this.rollF.frequency.value = 300;
    loop(this.brown).connect(this.rollF); this.rollF.connect(this.roll); this.roll.connect(this.trainBus);
    // wheel/rail hiss
    this.hiss = ac.createGain(); this.hiss.gain.value = 0; this.hissF = ac.createBiquadFilter(); this.hissF.type = 'bandpass'; this.hissF.frequency.value = 2200; this.hissF.Q.value = .6;
    loop(this.white).connect(this.hissF); this.hissF.connect(this.hiss); this.hiss.connect(this.trainBus);
    // wind
    this.wind = ac.createGain(); this.wind.gain.value = 0; this.windF = ac.createBiquadFilter(); this.windF.type = 'bandpass'; this.windF.frequency.value = 600; this.windF.Q.value = .4;
    loop(this.white).connect(this.windF); this.windF.connect(this.wind); this.wind.connect(this.trainBus);
    // cabin hum (air conditioning) — not class scaled
    this.hum = ac.createGain(); this.hum.gain.value = .015; const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 50; const hf = ac.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 160; o.connect(hf); hf.connect(this.hum); o.start();
    const hn = ac.createBiquadFilter(); hn.type = 'lowpass'; hn.frequency.value = 900; loop(this.white).connect(hn); const hg = ac.createGain(); hg.gain.value = .006; hn.connect(hg); hg.connect(this.hum); this.hum.connect(this.master);
    this.ready = true;
    this.loadRail();
  }
  // Keep the audio engine alive: the system can suspend or "interrupt" it (Mac sleep, a long fast-forward, switching windows, a Bluetooth
  // headset coming or going) and WebKit will not always resume it by itself. Resume it, and rebuild it from scratch if it was closed.
  ensure() {
    const ac = this.ac; if (!ac) return;
    if (ac.state === 'closed') { this.ac = null; this.ready = false; this.rail = undefined; this.init(); return; }
    if (ac.state !== 'running') { try { const p = ac.resume(); p && p.catch && p.catch(() => {}); } catch (e) {} }
  }
  _watch(dt) {
    this._wd = (this._wd || 0) + dt; if (this._wd < 1.5) return; this._wd = 0;
    this.ensure();
    if (this.rail === null && (this._railTry = (this._railTry || 0) + 1) <= 4) { this.rail = undefined; this.loadRail(); }   // the recording failed to load: try again
  }
  // A real recording of a train running over rail joints (src/rail.m4a, a seamless 2 minute loop). It plays all the time while the train moves:
  // the faster the train, the faster (and higher) the recording is played and the louder it gets; slowly rolling, it slows right down.
  async loadRail() {
    try {
      const buf = await (await fetch(new URL('./rail.m4a', import.meta.url))).arrayBuffer();
      const ac = this.ac, b = await new Promise((ok, no) => ac.decodeAudioData(buf, ok, no));
      const s = ac.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = .1;
      const g = ac.createGain(); g.gain.value = 0; s.connect(g); g.connect(this.trainBus); s.start(0, Math.random() * b.duration);
      this.rail = { src: s, gain: g };
    } catch (e) { this.rail = null; }
  }
  setVolume(v) { this.vol = v; if (this.master) this.master.gain.setTargetAtTime(v, this.ac.currentTime, .1); }
  setNoise(k) { this.noiseK = k; }

  // burst helpers
  burst(t0, dur, freq, q, gain, type = 'bandpass', dest = this.trainBus, buf = this.white, pan = 0) {
    const ac = this.ac, s = ac.createBufferSource(); s.buffer = buf; const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ac.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(gain, t0 + .004); g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
    let out = g; if (pan) { const p = ac.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p; }
    s.connect(f); f.connect(g); out.connect(dest); s.start(t0, Math.random() * 2, dur + .05);
  }
  tone(t0, freq, dur, gain, type = 'sine', dest = this.master, glide = 0) {
    const ac = this.ac, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t0); if (glide) o.frequency.linearRampToValueAtTime(freq * glide, t0 + dur);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(gain, t0 + .01); g.gain.exponentialRampToValueAtTime(.0001, t0 + dur); o.connect(g); g.connect(dest); o.start(t0); o.stop(t0 + dur + .05);
  }
  // the original axle clack (also used by the oncoming freight train and the points)
  clack(gain, pan = 0, bright = 1) {
    if (!this.ready) return; const t = this.ac.currentTime;
    this.burst(t, .07, 1800 * bright, 1.2, gain * .6, 'bandpass', this.trainBus, this.white, pan);
    this.burst(t, .16, 140, 1.0, gain * 1.2, 'lowpass', this.trainBus, this.brown, pan);
  }
  // a creak of rusty friction (not a pitched voice, which sounds like a quacking duck): noise through a narrow band-pass that sweeps slowly,
  // chopped into rough stick-slip pulses by a jittery low-frequency square wave; different every time
  creak(gain, pan = 0, bright = 1, dest = this.master, pitch = 1) {
    if (!this.ready) return; const ac = this.ac, t = ac.currentTime, dur = .42 + Math.random() * .3;
    const src = ac.createBufferSource(); src.buffer = this.white; src.loop = true;
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 7;
    const f0 = (520 + Math.random() * 260 * bright) * pitch, dir = Math.random() < .5 ? 1 : -1;
    f.frequency.setValueAtTime(f0, t); f.frequency.linearRampToValueAtTime(f0 * (1 + dir * .45), t + dur);
    const pulse = ac.createGain(); pulse.gain.value = .5;
    const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.type = 'square'; lfo.frequency.setValueAtTime(15 + Math.random() * 10, t); lfo.frequency.linearRampToValueAtTime(9 + Math.random() * 10, t + dur);
    lg.gain.value = .5; lfo.connect(lg); lg.connect(pulse.gain);
    const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain * 1.6, t + .06); g.gain.setValueAtTime(gain * 1.3, t + dur * .7); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    let out = g; if (pan) { const p = ac.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p; }
    src.connect(f); f.connect(pulse); pulse.connect(g); out.connect(dest);
    src.start(t, Math.random() * 2); lfo.start(t); src.stop(t + dur + .05); lfo.stop(t + dur + .05);
  }

  // per-frame: speed m/s, dist m, env {tunnel, bridge, freight, crossing}
  update(dt, speed, dist, env = {}) {
    if (!this.ready) return;
    this._watch(dt);
    if (this.ac.state !== 'running') return;
    const ac = this.ac, t = ac.currentTime, k = this.noiseK, v = Math.min(1, speed / 55);
    const tun = env.tunnel || 0, br = env.bridge ? 1 : 0;
    this.trainBus.gain.setTargetAtTime(k * (1 + tun * .9 + br * .4), t, .2);
    this.roll.gain.setTargetAtTime(speed > .2 ? .04 + v * .1 : 0, t, .3);   // the car is sealed: only a faint low rumble
    this.rollF.frequency.setTargetAtTime(180 + v * 420 + br * 120, t, .3);
    this.hiss.gain.setTargetAtTime(0, t, .3);
    this.wind.gain.setTargetAtTime(v * v * tun * .05, t, .3);   // no wind inside a closed car, only a little pressure in tunnels
    this.windF.frequency.setTargetAtTime(400 + v * 900, t, .3);
    this.revSend.gain.setTargetAtTime(.02 + tun * .8, t, .3);
    // flange squeal in tighter curves
    const sq = env.curve > 1 / 1600 && speed > 4 ? Math.min(1, (env.curve - 1 / 1600) * 2500) * Math.min(1, speed / 25) : 0;
    if (sq && !this.sq) { const o = ac.createOscillator(), o2 = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter(); o.type = 'sine'; o.frequency.value = 3400; o2.type = 'sine'; o2.frequency.value = 4130; f.type = 'bandpass'; f.frequency.value = 3600; f.Q.value = 3; g.gain.value = 0; o.connect(f); o2.connect(f); f.connect(g); g.connect(this.trainBus); o.start(); o2.start(); this.sq = { o, o2, g }; }
    if (this.sq) { this.sq.g.gain.setTargetAtTime(sq * .006 * (.6 + .4 * Math.sin(t * 3.1) ** 2), t, .25); this.sq.o.frequency.setTargetAtTime(3300 + Math.sin(t * .7) * 150, t, .4); }
    // rail joints every 25 m for each axle of our coach (listener at the centre)
    const axles = [-9.9, -7.5, 7.5, 9.9];
    if (this.lastAxle === null) this.lastAxle = axles.map(a => Math.floor((dist + a) / 25));
    if (this.rail) {
      // faster = louder (quiet at a crawl, full at ~35 m/s); the pitch only drifts a little with speed so a slow train does not sound like slow motion
      const rate = Math.min(1.35, Math.max(.75, .75 + .01 * speed)), lv = speed > .6 ? Math.min(1.25, Math.pow(speed / 35, .9)) : 0;
      this.rail.src.playbackRate.setTargetAtTime(rate, t, .25);
      this.rail.gain.gain.setTargetAtTime(lv * (env.welded ? .45 : 1) * (1 + tun * .35) * (br ? .85 : 1), t, .3);
    }
    if (speed > .5 && this.rail === null) axles.forEach((a, i) => {
      const j = Math.floor((dist + a) / 25);
      if (j !== this.lastAxle[i]) { this.lastAxle[i] = j; if (Math.random() > .04 + .5 * v * v) return; const near = 1 - Math.abs(a) / 14; this.clack((.25 + v * .35) * (.6 + near * .6) * (env.welded ? .35 : 1), a > 0 ? .15 : -.15, br ? .7 : 1); }
    }); else this.lastAxle = axles.map(a => Math.floor((dist + a) / 25));
  }
  // switches at stations: a quick volley of clacks
  switches() { if (!this.ready) return; for (let i = 0; i < 6; i++) setTimeout(() => this.clack(.45, (Math.random() - .5) * .4, 1.1), i * (110 + Math.random() * 120)); }
  horn(long = false) {
    if (!this.ready) return; const t = this.ac.currentTime, d = long ? 1.6 : .9;
    const g = this.ac.createGain(); g.gain.value = .0001; g.gain.linearRampToValueAtTime(.09 * this.noiseK + .02, t + .08); g.gain.setValueAtTime(.09 * this.noiseK + .02, t + d - .15); g.gain.linearRampToValueAtTime(.0001, t + d);
    const f = this.ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2400; g.connect(f); f.connect(this.master); f.connect(this.revSend);
    for (const fr of [311, 370, 466]) { const o = this.ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr; o.connect(g); o.start(t); o.stop(t + d + .05); }
  }
  // the level-crossing bell: a rusty creak instead of a ring
  bell(gain = .1, pan = 0) { if (!this.ready) return; this.creak(gain * 3.2, pan, 1.2, this.master, 1.15); }
  freightPass(dur) {
    if (!this.ready) return; const ac = this.ac, t = ac.currentTime, K = this.noiseK, tail = 3.2;
    // the air rush of the oncoming train: it swells as the nose arrives, holds while the cars go by, and when the tail has passed it dies away
    // slowly (turbulence trailing behind the train) with the filter closing, instead of cutting off
    const s = ac.createBufferSource(); s.buffer = this.white; s.loop = true; const f = ac.createBiquadFilter(); f.type = 'lowpass'; const g = ac.createGain();
    f.frequency.setValueAtTime(700, t); f.frequency.linearRampToValueAtTime(950, t + Math.min(1, dur * .3)); f.frequency.setValueAtTime(950, t + dur); f.frequency.setTargetAtTime(260, t + dur, 1.1);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.5 * K + .05, t + .35);
    g.gain.setValueAtTime(.42 * K + .045, t + Math.max(.4, dur - .3)); g.gain.setTargetAtTime(.0001, t + dur, 1.0);
    const p = ac.createStereoPanner(); p.pan.setValueAtTime(-.8, t); p.pan.linearRampToValueAtTime(-.5, t + dur); p.pan.linearRampToValueAtTime(-.2, t + dur + tail);
    s.connect(f); f.connect(g); g.connect(p); p.connect(this.master); s.start(t); s.stop(t + dur + tail + .2);
    // freight axle clatter
    const n = Math.floor(dur * 7); for (let i = 0; i < n; i++) setTimeout(() => this.clack(.35 * this.noiseK + .05, -.6, .8), i * (1000 / 7) + Math.random() * 40);
  }
  // air-pressure thump when two trains' noses meet + window rattle
  pressure() { if (!this.ready) return; const t = this.ac.currentTime; this.burst(t, .35, 90, .8, .9 * this.noiseK + .1, 'lowpass', this.master, this.brown); for (let i = 0; i < 5; i++) this.burst(t + .05 + i * .07, .05, 2600, 3, .05 * this.noiseK + .01, 'bandpass', this.master, this.white); }
  blind() { if (!this.ready) return; const t = this.ac.currentTime; this.burst(t, .55, 1400, .7, .06, 'bandpass', this.master, this.white); this.tone(t + .55, 160, .08, .05, 'sine'); }
  // the on-board announcement cue: three creaks, the middle one lower
  chime() { if (!this.ready) return; [[0, 1.1], [.5, .85], [1.0, 1.25]].forEach(([d, pt]) => setTimeout(() => this.creak(.2, 0, 1, this.master, pt), d * 1000)); }
  beep(ok = true) { if (!this.ready) return; const t = this.ac.currentTime; this.tone(t, ok ? 1760 : 420, .12, .06, 'square'); if (ok) this.tone(t + .13, 2350, .1, .05, 'square'); }
  knock() { if (!this.ready) return; for (let i = 0; i < 3; i++) { const t = this.ac.currentTime + i * .22; this.burst(t, .09, 220, 2, .5, 'bandpass', this.master, this.brown); } }
  doorSlide() { if (!this.ready) return; const t = this.ac.currentTime; this.burst(t, .7, 500, .5, .15, 'bandpass', this.master, this.white); this.tone(t + .65, 90, .15, .08, 'sine'); }
  // breathy noise with a slow swell (inhale / exhale / a lighter's flame)
  breath(t0, dur, freq, q, gain, att = .35) {
    const ac = this.ac, s = ac.createBufferSource(); s.buffer = this.white; const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = ac.createGain(); g.gain.setValueAtTime(.0001, t0); g.gain.linearRampToValueAtTime(gain, t0 + dur * att); g.gain.linearRampToValueAtTime(.0001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t0, Math.random() * 2, dur + .05);
  }
  lighter() { if (!this.ready) return; const t = this.ac.currentTime; this.burst(t, .09, 2600, 1.6, .05, 'bandpass', this.master, this.white); this.burst(t + .05, .04, 5200, 3, .06, 'bandpass', this.master, this.white); this.breath(t + .07, 1.0, 420, .5, .03, .08); }
  inhale(dur = 1.5) { if (!this.ready) return; const t = this.ac.currentTime; this.breath(t, dur, 1300, .8, .028, .7); for (let i = 0; i < 9; i++) this.burst(t + .15 + Math.random() * dur * .8, .018, 3800 + Math.random() * 2500, 5, .018 + Math.random() * .012, 'bandpass', this.master, this.white); }
  exhale(dur = 1.5) { if (!this.ready) return; const t = this.ac.currentTime; this.breath(t, dur, 700, .6, .04, .15); }
  ashTap() { if (!this.ready) return; const t = this.ac.currentTime; this.burst(t, .03, 900, 3, .012, 'bandpass', this.master, this.white); }
  sip() { if (!this.ready) return; const t = this.ac.currentTime; this.burst(t, .45, 900, 1.2, .05, 'bandpass', this.master, this.white); this.burst(t + .5, .35, 700, 1.4, .035, 'bandpass', this.master, this.white); this.tone(t + .95, 260, .12, .02, 'sine'); }
  clink() { if (!this.ready) return; const t = this.ac.currentTime; this.tone(t, 2300, .18, .02, 'sine'); this.tone(t + .01, 3700, .12, .01, 'sine'); this.burst(t, .05, 1800, 2, .06, 'bandpass', this.master, this.white); }
  snore(far = .5) { if (!this.ready) return; const t = this.ac.currentTime; this.burst(t, 1.3, 180, 3, .05 * far, 'lowpass', this.master, this.brown); this.burst(t + 1.6, 1.0, 260, 2, .025 * far, 'lowpass', this.master, this.brown); }
  // ---- walking around the car, eating, vending machine ----
  step(k = 1) { if (!this.ready) return; const t = this.ac.currentTime; this.burst(t, .07, 160 + Math.random() * 60, 1.4, .12 * k, 'lowpass', this.master, this.brown); this.burst(t + .01, .04, 2200, 1.5, .01 * k, 'bandpass', this.master, this.white); }
  pour(dur = 2.5) { if (!this.ready) return; const t = this.ac.currentTime; for (let i = 0; i < 6; i++) this.burst(t + i * dur / 6, dur / 5, 1100 + i * 140, 1.1, .035, 'bandpass', this.master, this.white); this.tone(t, 300, dur, .006, 'sine', this.master, 260); }
  tap() { if (!this.ready) return; const t = this.ac.currentTime; this.burst(t, .05, 1500, 3, .05, 'bandpass', this.master, this.white); this.tone(t, 900, .05, .01, 'square'); }
  vend() { if (!this.ready) return; const t = this.ac.currentTime; this.tone(t, 70, 1.3, .05, 'sawtooth'); this.burst(t, 1.3, 240, 2, .04, 'bandpass', this.master, this.brown); this.burst(t + 1.45, .14, 140, 1, .3, 'lowpass', this.master, this.brown); this.burst(t + 1.45, .06, 2600, 2, .04, 'bandpass', this.master, this.white); }
  doorSwing(open = true) { if (!this.ready) return; const t = this.ac.currentTime; this.burst(t, .25, open ? 380 : 300, 3, .05, 'bandpass', this.master, this.white); if (!open) this.burst(t + .22, .1, 120, 1, .35, 'lowpass', this.master, this.brown); }
  chew() { if (!this.ready) return; const t = this.ac.currentTime; for (let i = 0; i < 4; i++) this.burst(t + i * .38 + Math.random() * .05, .12, 260 + Math.random() * 120, 1.2, .025, 'lowpass', this.master, this.brown); }
  crunch() { if (!this.ready) return; const t = this.ac.currentTime; for (let i = 0; i < 5; i++) this.burst(t + i * .05, .04, 2600 + Math.random() * 1500, 1.5, .05, 'bandpass', this.master, this.white); }
  scrape() { if (!this.ready) return; const t = this.ac.currentTime; this.tone(t, 3100 + Math.random() * 500, .12, .006, 'sine'); this.burst(t, .14, 3600, 4, .012, 'bandpass', this.master, this.white); }
  // brushing teeth: quick back-and-forth scrubs
  brush() { if (!this.ready) return; const t = this.ac.currentTime; for (let i = 0; i < 14; i++) this.burst(t + i * .13 + Math.random() * .02, .1, 3200 + (i % 2) * 700, 1.2, .03, 'bandpass', this.master, this.white); }
  wrapper() { if (!this.ready) return; const t = this.ac.currentTime; for (let i = 0; i < 8; i++) this.burst(t + i * .06 + Math.random() * .03, .05, 3500 + Math.random() * 3000, 1, .03, 'highpass', this.master, this.white); }
  sizzle(dur = 3) { if (!this.ready) return; const t = this.ac.currentTime; for (let i = 0; i < dur * 14; i++) this.burst(t + i / 14 + Math.random() * .05, .05 + Math.random() * .09, 4500 + Math.random() * 3500, 1.4, .01 + Math.random() * .012, 'highpass', this.master, this.white); }
  spoon() { if (!this.ready) return; const t = this.ac.currentTime; this.tone(t, 4200 + Math.random() * 800, .25, .012, 'sine'); this.tone(t + .03, 6100, .15, .006, 'sine'); }
  brake(on) {
    if (!this.ready) return;
    if (on && !this.brk) { const ac = this.ac, o = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = 2900; f.type = 'bandpass'; f.frequency.value = 3000; f.Q.value = 8; g.gain.value = 0; o.connect(f); f.connect(g); g.connect(this.trainBus); o.start(); this.brk = { o, g }; }
    if (this.brk) { this.brk.g.gain.setTargetAtTime(on ? .015 : 0, this.ac.currentTime, .4); this.brk.o.frequency.setTargetAtTime(2700 + Math.random() * 500, this.ac.currentTime, .3); }
  }
}

// ---- speech ----
let voices = [];
function loadVoices() { try { voices = speechSynthesis.getVoices(); } catch (e) {} }
if (window.speechSynthesis) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }
export const hasVoice = lang => { if (!voices.length) loadVoices(); return voices.some(v => v.lang.replace('_', '-').slice(0, 2) === lang.slice(0, 2)); };
export function say(text, lang = 'ru-RU', rate = .95) {
  const ss = window.speechSynthesis; if (!ss || !window.SpeechSynthesisUtterance) return;
  try {
    if (!voices.length) loadVoices();
    if (ss.paused) ss.resume();
    if (ss.pending && !ss.speaking) ss.cancel();                  // the speech queue sometimes jams in WebKit: clear it and carry on
    const u = new SpeechSynthesisUtterance(text); u.lang = lang; u.rate = rate; u.pitch = 1.02; u.volume = 1;
    const v = voices.find(v => v.lang === lang && /Milena|Yuri|Katya|Google/.test(v.name)) || voices.find(v => v.lang.replace('_', '-') === lang) || voices.find(v => v.lang.startsWith(lang.slice(0, 2)));
    if (!v && lang.slice(0, 2) !== 'ru') return;                  // no voice for that language (e.g. Chinese): stay silent, the subtitle still shows
    if (v) u.voice = v;
    ss.speak(u);
  } catch (e) {}
}
