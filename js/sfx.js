/* Synthesized magical sound effects + background music bus (Web Audio, no files needed). */
window.SFX = (() => {
  'use strict';
  let ctx = null, master, reverbIn, noiseBuf, musicBus, musicGain;
  let on = localStorage.getItem('altik.sound') !== 'off';
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[(Math.random() * a.length) | 0];
  // C major pentatonic, two octaves+
  const PENTA = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 1760, 2093];

  function impulse(seconds, decay) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* iOS silent-switch fix */ }
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = on ? 0.85 : 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.25;
    master.connect(comp); comp.connect(ctx.destination);

    const conv = ctx.createConvolver();
    conv.buffer = impulse(3.4, 2.8);
    reverbIn = ctx.createGain();
    const wet = ctx.createGain(); wet.gain.value = 0.45;
    reverbIn.connect(conv); conv.connect(wet); wet.connect(master);

    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    musicBus = ctx.createGain(); musicBus.gain.value = on ? 1 : 0;
    musicGain = ctx.createGain(); musicGain.gain.value = 0;
    musicGain.connect(musicBus); musicBus.connect(ctx.destination);
    Music._attach();
  }
  const ok = () => ctx && on;

  function send(node, dry = 1, wet = 0.5, pan = 0) {
    let n = node;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; node.connect(p); n = p; }
    const d = ctx.createGain(); d.gain.value = dry; n.connect(d); d.connect(master);
    if (wet > 0) { const w = ctx.createGain(); w.gain.value = wet; n.connect(w); w.connect(reverbIn); }
  }

  // glassy bell: a few inharmonic sine partials with independent decays
  function bell(f, o = {}) {
    if (!ok()) return;
    const t = ctx.currentTime + (o.t || 0) + 0.01;
    const dur = o.dur || 2;
    const out = ctx.createGain(); out.gain.value = o.gain ?? 0.1;
    send(out, o.dry ?? 1, o.wet ?? 0.6, o.pan ?? rand(-0.35, 0.35));
    const partials = o.partials || [[1, 1], [2, 0.3], [3.01, 0.12], [4.17, 0.08], [5.43, 0.05]];
    partials.forEach(([r, a], i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f * r * (1 + (Math.random() - 0.5) * 0.003);
      const g = ctx.createGain();
      const d = dur / (1 + i * 0.7);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(a, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      osc.connect(g); g.connect(out);
      osc.start(t); osc.stop(t + d + 0.05);
    });
  }

  function noise(o) {
    if (!ok()) return;
    const t = ctx.currentTime + (o.t || 0) + 0.01;
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = o.type || 'bandpass';
    f.frequency.setValueAtTime(o.f || 1000, t);
    if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + o.dur);
    f.Q.value = o.q ?? 1;
    const g = ctx.createGain();
    const a = o.a ?? 0.005;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.gain ?? 0.2, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(o.dur, a + 0.01));
    src.connect(f); f.connect(g); send(g, 1, o.wet ?? 0.3, o.pan || 0);
    src.start(t, Math.random() * 1.5); src.stop(t + o.dur + 0.1);
  }

  function thump(o) {
    if (!ok()) return;
    const t = ctx.currentTime + (o.t || 0) + 0.01;
    const osc = ctx.createOscillator(); osc.type = 'sine';
    osc.frequency.setValueAtTime(o.f || 150, t);
    osc.frequency.exponentialRampToValueAtTime(o.f2 || 50, t + o.dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.gain ?? 0.3, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    osc.connect(g); send(g, 1, o.wet ?? 0.15);
    osc.start(t); osc.stop(t + o.dur + 0.05);
  }

  function pad(freqs, o = {}) {
    if (!ok()) return;
    const t = ctx.currentTime + (o.t || 0) + 0.01;
    const att = o.attack || 2, hold = o.hold || 1, rel = o.release || 3;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2;
    lp.frequency.setValueAtTime(o.f1 || 300, t);
    lp.frequency.exponentialRampToValueAtTime(o.f2 || 3200, t + att);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.gain || 0.05, t + att);
    g.gain.setValueAtTime(o.gain || 0.05, t + att + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + att + hold + rel);
    lp.connect(g); send(g, 1, 0.7);
    freqs.forEach((f) => [-7, 0, 7].forEach((cents) => {
      const osc = ctx.createOscillator();
      osc.type = cents === 0 ? 'triangle' : 'sawtooth';
      osc.frequency.value = f;
      osc.detune.value = cents;
      const og = ctx.createGain(); og.gain.value = cents === 0 ? 0.5 : 0.18;
      osc.connect(og); og.connect(lp);
      osc.start(t); osc.stop(t + att + hold + rel + 0.1);
    }));
  }

  const S = {
    init,
    get on() { return on; },
    setOn(v) {
      on = v; localStorage.setItem('altik.sound', v ? 'on' : 'off');
      if (ctx) {
        master.gain.setTargetAtTime(v ? 0.85 : 0, ctx.currentTime, 0.05);
        musicBus.gain.setTargetAtTime(v ? 1 : 0, ctx.currentTime, 0.1);
      }
      Music._muteFallback(!v);
    },
    hover(i = 0) { bell(PENTA[(i % 6) + 4], { gain: 0.03, dur: 0.9, wet: 0.5 }); },
    appear(i = 0) { bell(PENTA[i % PENTA.length], { gain: 0.028, dur: 1.4, wet: 0.7 }); },
    click() { bell(1568, { gain: 0.04, dur: 0.5 }); },
    enter() {
      [0, 2, 4, 5, 7, 9, 10].forEach((n, k) => bell(PENTA[n], { t: k * 0.07, gain: 0.07, dur: 2.6 }));
      noise({ type: 'bandpass', f: 400, f2: 5000, q: 0.8, dur: 1.3, gain: 0.06, a: 0.5, wet: 0.6 });
      pad([261.63, 392, 523.25], { attack: 0.8, hold: 0.4, release: 2.5, gain: 0.03 });
    },
    lift() {
      noise({ type: 'bandpass', f: 350, f2: 2600, q: 1.2, dur: 0.8, gain: 0.07, a: 0.35, wet: 0.5 });
      bell(1046.5, { gain: 0.05, dur: 1.6 }); bell(1318.5, { t: 0.09, gain: 0.04, dur: 1.6 });
    },
    charge() { bell(2093, { gain: 0.03, dur: 1.2, wet: 0.8 }); },
    shake(level = 0) {
      const n = 6 + level * 4;
      for (let k = 0; k < n; k++) {
        bell(rand(2300, 4300), { t: k * rand(0.03, 0.05), dur: 0.14, gain: 0.018 + level * 0.008, wet: 0.25, partials: [[1, 1], [2.7, 0.3]] });
      }
      noise({ type: 'bandpass', f: 3200, q: 2, dur: 0.38, gain: 0.02 + level * 0.01, a: 0.05 });
      thump({ f: 90, f2: 60, dur: 0.18, gain: 0.05 + level * 0.03 });
    },
    crack(level = 0) {
      const m = 3 + level * 3;
      let t = 0;
      for (let k = 0; k < m; k++) {
        t += rand(0.004, 0.022);
        noise({ t, type: 'highpass', f: rand(2500, 6500), q: 0.7, dur: rand(0.02, 0.07), gain: 0.22 + level * 0.09, a: 0.001, wet: 0.45, pan: rand(-0.4, 0.4) });
      }
      noise({ type: 'bandpass', f: 900, q: 3, dur: 0.09, gain: 0.1 + level * 0.04, a: 0.002 });
      thump({ f: 170, f2: 60, dur: 0.14, gain: 0.14 + level * 0.06 });
      bell(rand(3000, 4800), { t: 0.02, dur: 0.6, gain: 0.04 + level * 0.015, wet: 0.7 });
    },
    shatter() {
      noise({ type: 'highpass', f: 1800, q: 0.5, dur: 0.9, gain: 0.32, a: 0.002, wet: 0.6 });
      noise({ type: 'bandpass', f: 6500, f2: 1100, q: 0.8, dur: 0.7, gain: 0.12, a: 0.002 });
      thump({ f: 130, f2: 38, dur: 0.35, gain: 0.32 });
      for (let k = 0; k < 22; k++) {
        bell(rand(2600, 6000), { t: 0.03 + Math.pow(Math.random(), 1.6) * 0.95, dur: rand(0.12, 0.35), gain: rand(0.015, 0.045), wet: 0.5, partials: [[1, 1], [2.4, 0.4], [3.9, 0.2]] });
      }
    },
    reveal() {
      const base = pick([0, 1, 3]);
      [0, 2, 4, 5, 7, 9].forEach((n, k) => bell(PENTA[(n + base) % PENTA.length] * (n + base >= PENTA.length ? 2 : 1), { t: 0.05 + k * 0.065, gain: 0.065, dur: 3 }));
      noise({ type: 'highpass', f: 7000, q: 0.5, dur: 1.8, gain: 0.025, a: 0.5, wet: 0.9 });
      pad([523.25, 659.25, 783.99], { attack: 0.3, hold: 0.3, release: 2.4, gain: 0.018, f1: 1200, f2: 4000 });
    },
    page() { bell(pick(PENTA.slice(5)), { gain: 0.035, dur: 0.9 }); noise({ type: 'bandpass', f: 1200, f2: 3000, dur: 0.25, gain: 0.025, a: 0.08 }); },
    seal() {
      [1567.98, 1174.66, 880, 659.25].forEach((f, k) => bell(f, { t: k * 0.07, gain: 0.05, dur: 1.6 }));
      noise({ type: 'bandpass', f: 2600, f2: 300, q: 1, dur: 0.7, gain: 0.05, a: 0.2 });
    },
    settle() { bell(2093, { gain: 0.035, dur: 0.7, wet: 0.6 }); thump({ f: 220, f2: 120, dur: 0.06, gain: 0.05 }); },
    sparkle(n = 6) { for (let k = 0; k < n; k++) bell(pick(PENTA.slice(4)) * 2, { t: k * rand(0.04, 0.09), gain: 0.022, dur: 0.8 }); },
    rumble(dur = 2) { noise({ type: 'lowpass', f: 140, q: 0.8, dur, gain: 0.2, a: dur * 0.5, wet: 0.3 }); },
    roll(dur = 2.4) {
      if (!ok()) return;
      noise({ type: 'lowpass', f: 260, f2: 120, q: 1, dur, gain: 0.25, a: 0.3, wet: 0.2 });
      for (let t = 0, k = 0; t < dur - 0.2; k++) { t += 0.08 + (t / dur) * 0.28; thump({ t, f: 120, f2: 70, dur: 0.06, gain: 0.06 }); }
    },
    swell(dur = 2.5) {
      pad([130.81, 196, 261.63, 329.63, 392], { attack: dur, hold: 0.6, release: 3, gain: 0.05, f1: 200, f2: 3500 });
      noise({ type: 'bandpass', f: 300, f2: 6000, q: 0.6, dur: dur + 0.2, gain: 0.05, a: dur * 0.9, wet: 0.8 });
    },
    heartbeat(k = 0) { thump({ f: 75, f2: 42, dur: 0.28, gain: 0.45 + k * 0.1 }); thump({ t: 0.2, f: 70, f2: 40, dur: 0.26, gain: 0.3 + k * 0.08 }); bell(1046.5 * (1 + k * 0.25), { t: 0.02, gain: 0.03, dur: 1 }); },
    fanfare() {
      thump({ f: 160, f2: 35, dur: 0.6, gain: 0.45 });
      noise({ type: 'highpass', f: 2500, q: 0.4, dur: 1.6, gain: 0.16, a: 0.002, wet: 0.8 });
      [261.63, 329.63, 392, 523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98, 2093].forEach((f, k) => bell(f, { t: k * 0.045, gain: 0.07, dur: 4 }));
      pad([261.63, 329.63, 392, 523.25], { attack: 0.2, hold: 1.5, release: 4, gain: 0.04, f1: 1500, f2: 4500 });
      for (let k = 0; k < 34; k++) bell(pick(PENTA) * 2, { t: 0.3 + Math.random() * 2.2, gain: rand(0.012, 0.03), dur: 0.9 });
    },
    // ceramic knock on a golden vase; higher levels add cracking
    vaseTap(level = 0) {
      thump({ f: 300 - level * 35, f2: 120, dur: 0.1, gain: 0.24 + level * 0.06 });
      noise({ type: 'bandpass', f: 1700 + level * 250, q: 3.5, dur: 0.07, gain: 0.12 + level * 0.04, a: 0.001, wet: 0.25 });
      bell(rand(820, 1150), { dur: 0.45, gain: 0.05, wet: 0.35, partials: [[1, 1], [2.32, 0.5], [4.07, 0.25], [6.28, 0.1]] });
      if (level > 0) S.crack(Math.min(2, level - 1));
    },
    vaseBreak() {
      thump({ f: 150, f2: 36, dur: 0.45, gain: 0.42 });
      noise({ type: 'bandpass', f: 2600, f2: 900, q: 0.7, dur: 0.75, gain: 0.3, a: 0.002, wet: 0.5 });
      noise({ type: 'highpass', f: 4200, q: 0.5, dur: 0.5, gain: 0.12, a: 0.002 });
      for (let k = 0; k < 28; k++) { // pieces landing
        const t = 0.05 + Math.pow(Math.random(), 1.3) * 1.2;
        bell(rand(1100, 3600), { t, dur: rand(0.1, 0.3), gain: rand(0.015, 0.05), wet: 0.35, partials: [[1, 1], [2.32, 0.45], [4.07, 0.2]] });
        if (k % 4 === 0) thump({ t, f: rand(200, 320), f2: 120, dur: 0.05, gain: 0.05 });
      }
      S.reveal();
    },
    // every-30-seconds glimpse into the spheres
    preview() {
      noise({ type: 'highpass', f: 5000, f2: 9000, q: 0.4, dur: 1.4, gain: 0.03, a: 0.5, wet: 0.9 });
      [4, 6, 7, 9, 10].forEach((n, k) => bell(PENTA[n], { t: 0.1 + k * 0.12, gain: 0.025, dur: 2.2, wet: 0.8 }));
    },
    pop(i = 0) { bell(PENTA[(i % 7) + 3] * 1.5, { gain: 0.018, dur: 0.6, wet: 0.6, partials: [[1, 1], [2.7, 0.25]] }); },
    form(dur = 3) { // particles gathering into the new memory
      noise({ type: 'bandpass', f: 500, f2: 7000, q: 0.7, dur, gain: 0.06, a: dur * 0.85, wet: 0.9 });
      for (let k = 0; k < 18; k++) bell(PENTA[k % PENTA.length], { t: (k / 18) * dur, gain: 0.012 + (k / 18) * 0.03, dur: 1.6, wet: 0.8 });
    },
    success() { [0, 4, 7, 9].forEach((n, k) => bell(PENTA[n], { t: k * 0.08, gain: 0.06, dur: 2 })); },
  };

  /* ---------- background music: playlist through a gain node (so ducking works on iOS too) ---------- */
  const Music = {
    el: null, tracks: [], finaleTrack: null, idx: 0, src: null, mode: 'hall', ducked: false, started: false,
    setTracks(list) {
      this.tracks = list.filter((t) => !t.finale).map((t) => t.src);
      this.finaleTrack = (list.find((t) => t.finale) || {}).src || null;
      if (!this.tracks.length && this.finaleTrack) this.tracks = [this.finaleTrack];
    },
    _ensureEl() {
      if (this.el) return;
      this.el = new Audio();
      this.el.preload = 'auto';
      this.el.crossOrigin = 'anonymous';
      this.el.addEventListener('ended', () => {
        if (this.mode === 'finale' && this.finaleTrack) { this.el.currentTime = 0; this.el.play().catch(() => {}); return; }
        this.idx = (this.idx + 1) % this.tracks.length;
        this.el.src = this.tracks[this.idx]; this.el.play().catch(() => {});
      });
    },
    _attach() {
      if (!this.el || this.src || !ctx) return;
      try { this.src = ctx.createMediaElementSource(this.el); this.src.connect(musicGain); } catch (e) { this.src = null; }
    },
    _level() { return this.ducked ? 0.0 : (this.mode === 'finale' ? 0.75 : 0.5); },
    _apply(time = 0.6) {
      const v = this._level();
      if (this.src) musicGain.gain.setTargetAtTime(v, ctx.currentTime, time / 3);
      else if (this.el) this.el.volume = v; // fallback (desktop)
    },
    _muteFallback(m) { if (this.el && !this.src) this.el.muted = m; },
    start() {
      if (!this.tracks.length) return;
      this._ensureEl(); this._attach();
      if (!this.started) { this.started = true; this.el.src = this.tracks[0]; }
      this.el.play().catch(() => {});
      if (!on) this._muteFallback(true);
      this._apply(2.5);
    },
    duck(v) { this.ducked = v; if (this.el) this._apply(v ? 0.5 : 1.5); },
    async _switch(src) {
      if (!this.el || !src) return;
      if (this.src) musicGain.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
      await new Promise((r) => setTimeout(r, 900));
      this.el.src = src; this.el.play().catch(() => {});
      this._apply(1.5);
    },
    toFinale() {
      this.mode = 'finale';
      if (this.finaleTrack && this.el) this._switch(this.finaleTrack); else this._apply(2);
    },
    toHall() {
      const was = this.mode; this.mode = 'hall';
      if (was === 'finale' && this.finaleTrack && this.el && this.tracks.length) this._switch(this.tracks[this.idx]); else this._apply(2);
    },
  };
  S.music = Music;
  return S;
})();
