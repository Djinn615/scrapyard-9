// v6 sound engine: CC0 samples (assets/audio, see assets/licenses/AUDIO-CREDITS.md) layered over the old synth,
// mixed through buses (sfx / engine / ambience / music) with ducking, stereo pan + distance muffling.
// Samples load lazily after the first tap; until they arrive (or if one fails) the synth versions play.
let _as = 12345; const arand = () => ((_as = (_as * 1103515245 + 12345) >>> 0) / 4294967296); // own RNG so sound never shifts a seeded run
export class Audio {
  constructor() {
    this.ctx = null; this.muted = false; this.last = {};
    const ls = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
    // v7: never start silent because of a bad saved value ('' / NaN / 0 from an old slider glitch)
    const vol = (k, d) => { const v = parseFloat(ls(k)); return Number.isFinite(v) && v > 0.02 ? Math.min(1, v) : d; };
    this.musVol = vol('sy9mus2', 0.85); this.sfxVol = vol('sy9sfx2', 0.55); this.muted = ls('sy9mute') === '1'; // v7.2 mix: new keys so the new defaults apply once
    // v7 iOS: Web Audio is 'ambient' by default, so the ring/silent switch mutes the whole game; ask for media playback
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
    this._unlockOn();
    this.mus = { want: null, cur: null, buf: {}, loading: {} };
  }
  // v7: browsers (iOS Safari above all) only let audio start inside a real activation gesture: touchend / pointerup /
  // click / keydown. pointerdown from a finger does NOT count, and v6 only unlocked on pointerdown, so on iPhone the
  // context stayed suspended (and stayed 'interrupted' after a call or screen lock). Keep listening until it runs.
  _unlockOn() {
    if (this._unl) return; this._unl = () => this.unlock();
    for (const ev of ['touchend', 'pointerup', 'click', 'keydown']) addEventListener(ev, this._unl, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && this.ctx && this.ctx.state !== 'running' && !this.offline) this.ctx.resume?.().catch(() => {}); });
  }
  unlock() {
    if (this.offline) return;
    if (!this.ctx) { this.init(); if (!this.ctx) return; }
    const c = this.ctx;
    if (c.state !== 'running') {
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
      c.resume?.().catch(() => {});
      try { const sb = c.createBufferSource(); sb.buffer = c.createBuffer(1, 1, 22050); sb.connect(c.destination); sb.start(0); } catch (e) {}
    }
  }
  // recorder only (?rec=1): render the mix offline against the video clock instead of the speakers
  initOffline(sec, clock) {
    this.ctx = null; this.offline = true; this.clock = clock;
    this.init(() => { const c = new OfflineAudioContext(2, Math.ceil(sec * 44100), 44100); Object.defineProperty(c, 'currentTime', { get: clock }); return c; });
  }
  async renderOffline() {
    const b = await this.ctx.startRendering(), n = b.length, L = b.getChannelData(0), R = b.getChannelData(1);
    const buf = new ArrayBuffer(44 + n * 4), v = new DataView(buf), w = (o, str) => { for (let i = 0; i < str.length; i++) v.setUint8(o + i, str.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
    v.setUint32(24, 44100, true); v.setUint32(28, 44100 * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 4, true);
    for (let i = 0, o = 44; i < n; i++, o += 4) { v.setInt16(o, Math.max(-1, Math.min(1, L[i])) * 32767, true); v.setInt16(o + 2, Math.max(-1, Math.min(1, R[i])) * 32767, true); }
    const u8 = new Uint8Array(buf); let bin = ''; for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    this.ctx = null; return btoa(bin);
  }
  init(make) {
    if (this.ctx) { if (!this.offline) this.ctx.resume()?.catch?.(() => {}); return; }
    if (this.offline && !make) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC && !make) return;
    const c = this.ctx = make ? make() : new AC();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.55;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6;
    this.master.connect(comp); comp.connect(c.destination);
    const bus = v => { const g = c.createGain(); g.gain.value = v; g.connect(this.master); return g; };
    this.sfx = bus(this.sfxVol); this.engBus = bus(0.9 * this.sfxVol); this.ambBus = bus(0.5 * this.sfxVol);
    // music: bus -> lowpass ("intensity": muffled when nothing is near you, opens up in a fight) -> master
    this.musBus = c.createGain(); this.musBus.gain.value = this.musGain(); this.musLP = c.createBiquadFilter(); this.musLP.type = 'lowpass'; this.musLP.frequency.value = 20000;
    this.musBus.connect(this.musLP); this.musLP.connect(this.master);
    this.duckT = 0; this.buf = {}; this.loops = {};
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = arand() * 2 - 1;
    this.noise = buf;
    // engine
    this.eOsc = c.createOscillator(); this.eOsc.type = 'sawtooth'; this.eOsc.frequency.value = 40;
    this.eOsc2 = c.createOscillator(); this.eOsc2.type = 'square'; this.eOsc2.frequency.value = 20;
    this.eFilter = c.createBiquadFilter(); this.eFilter.type = 'lowpass'; this.eFilter.frequency.value = 300; this.eFilter.Q.value = 4;
    this.eGain = c.createGain(); this.eGain.gain.value = 0;
    const g2 = c.createGain(); g2.gain.value = 0.5;
    this.eOsc.connect(this.eFilter); this.eOsc2.connect(g2); g2.connect(this.eFilter);
    this.eFilter.connect(this.eGain); this.eGain.connect(this.engBus);
    this.eOsc.start(); this.eOsc2.start();
    // flamethrower roar (looping noise, gain driven per frame)
    const fs = c.createBufferSource(); fs.buffer = buf; fs.loop = true;
    const ff = c.createBiquadFilter(); ff.type = 'bandpass'; ff.frequency.value = 500; ff.Q.value = 0.6;
    this.fGain = c.createGain(); this.fGain.gain.value = 0;
    fs.connect(ff); ff.connect(this.fGain); this.fGain.connect(this.sfx); fs.start();
    this.flameVol = 0;
    // iOS unlock: play a silent buffer inside the gesture
    const sb = c.createBufferSource(); sb.buffer = c.createBuffer(1, 1, 22050); sb.connect(c.destination); sb.start(0);
    this.ready = this.load();
    if (this.mus.want) { const w = this.mus.want; this.music(w.name, w); }
  }
  // ---- samples
  async load() {
    const core = ['eng_lo', 'eng_hi', 'eng_heavy', 'skid', 'gun1', 'gun2', 'boom', 'boom_s', 'crash0', 'crash1', 'crash2', 'hit0', 'hit1', 'hit2', 'missile', 'turbo', 'mine', 'pickup', 'lock', 'empty', 'beep', 'go', 'click', 'win', 'lose', 'heart', 'debris', 'glass'];
    const later = ['amb_city', 'amb_scrap', 'amb_free']; // ambience beds stream in after the core set
    const get = async n => {
      try {
        const r = await fetch(`assets/audio/${n}.mp3?v=13`); if (!r.ok) return;
        const ab = await r.arrayBuffer(); const c = this.ctx; if (!c) return;
        this.buf[n] = await new Promise((res, rej) => { const pr = c.decodeAudioData(ab, res, rej); if (pr && pr.then) pr.then(res, rej); });
      } catch (e) { /* keep the synth fallback */ }
    };
    await Promise.all(core.map(get));
    this._startLoops();
    await Promise.all(later.map(get));
    this._startLoops();
  }
  _loop(name, bus, rate = 1) {
    if (this.loops[name] || !this.buf[name]) return this.loops[name];
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.buf[name]; s.loop = true; s.playbackRate.value = rate;
    const g = c.createGain(); g.gain.value = 0; s.connect(g); g.connect(bus); s.start(c.currentTime + 0.01, arand() * this.buf[name].duration * 0.5);
    return (this.loops[name] = { s, g });
  }
  _startLoops() {
    if (!this.ctx) return;
    for (const n of ['eng_lo', 'eng_hi', 'eng_heavy']) this._loop(n, this.engBus);
    this._loop('skid', this.sfx); this._loop('heart', this.sfx);
    for (const n of ['amb_city', 'amb_scrap', 'amb_free']) this._loop(n, this.ambBus);
    if (this.loops.eng_lo && !this.synthOff) { this.synthOff = true; this.eGain.disconnect(); } // samples take over from the synth engine
  }
  _smp(name, vol, rate = 1, pan = 0, muffle = 1, delay = 0) {
    const b = this.buf && this.buf[name]; if (!b) return false;
    const c = this.ctx, t = c.currentTime + delay, s = c.createBufferSource(); s.buffer = b; s.playbackRate.value = rate;
    const g = c.createGain(); g.gain.value = vol; let node = s;
    if (muffle < 0.98) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600 + muffle * muffle * 16000; node.connect(f); node = f; }
    if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); node.connect(p); node = p; }
    node.connect(g); g.connect(this.sfx); s.start(t); return true;
  }
  _pick(base, n) { return base + Math.floor(arand() * n); }
  duck(amount = 0.45, hold = 0.35) { // big hits cut through: dip music/ambience/engine, then recover
    if (!this.ctx || !this.musBus) return; const t = this.ctx.currentTime;
    for (const [b, base] of [[this.musBus, this.musGain()], [this.ambBus, 0.5 * this.sfxVol], [this.engBus, 0.9 * this.sfxVol]]) {
      b.gain.cancelScheduledValues(t); b.gain.setTargetAtTime(base * (b === this.musBus ? Math.max(0.75, amount) : amount), t, 0.02); b.gain.setTargetAtTime(base, t + hold, 0.35);
    }
  }
  // per-frame state from the game: skid 0..1, low-health 0..1, zone name, heavy car, boost on
  state({ skid = 0, low = 0, zone = '', heavy = 0, boost = 0, inGame = true } = {}) {
    if (!this.ctx || !this.loops) return; const t = this.ctx.currentTime, L = this.loops;
    if (L.skid) L.skid.g.gain.setTargetAtTime(inGame ? skid * 0.32 : 0, t, 0.06);
    if (L.heart) { L.heart.g.gain.setTargetAtTime(inGame ? low * 0.55 : 0, t, 0.2); L.heart.s.playbackRate.setTargetAtTime(0.9 + low * 0.35, t, 0.3); }
    const zmap = { SCRAPYARD: 'amb_scrap', FREEWAY: 'amb_free' }, want = zmap[zone] || 'amb_city';
    for (const n of ['amb_city', 'amb_scrap', 'amb_free']) if (L[n]) L[n].g.gain.setTargetAtTime(n === want ? (inGame ? 0.9 : 0.5) : 0, t, 0.9);
    this.heavy = heavy; this.boost = boost;
  }
  setPan(p) { this.pendPan = p; } // listener-relative pan for the next play() (set by main.volAt)
  flame(v) { this.flameVol = Math.max(this.flameVol, v); this.pendPan = 0; }
  tick() {
    if (!this.ctx) return;
    this.fGain.gain.setTargetAtTime(this.flameVol * 0.35, this.ctx.currentTime, 0.05);
    this.flameVol = 0;
  }
  setMuted(m) { this.muted = m; try { localStorage.setItem('sy9mute', m ? '1' : '0'); } catch (e) {} if (this.master) this.master.gain.value = m ? 0 : 0.55; }
  setVolumes(mus = this.musVol, sfx = this.sfxVol) {
    this.musVol = mus; this.sfxVol = sfx; try { localStorage.setItem('sy9mus2', mus); localStorage.setItem('sy9sfx2', sfx); } catch (e) {}
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.musBus.gain.setTargetAtTime(this.musGain(), t, 0.05); this.sfx.gain.setTargetAtTime(sfx, t, 0.05);
    this.engBus.gain.setTargetAtTime(0.9 * sfx, t, 0.05); this.ambBus.gain.setTargetAtTime(0.5 * sfx, t, 0.05);
  }
  // ---- music (Josh's soundtrack, assets/music): lazy per-track fetch, Opus where supported else MP3, 1.5 s crossfades
  music(name, { loop = true, fade = 1.5 } = {}) {
    this.mus.want = { name, loop, fade };
    if (!this.ctx || this.offline) return;
    const M = this.mus;
    if (M.cur && M.cur.name === name && loop) return;
    if (!name) { this._musOut(fade); return; }
    if (M.buf[name]) return this._musIn(name, loop, fade);
    this._fetchMus(name);
  }
  _fetchMus(name) {
    const M = this.mus; if (M.buf[name] || M.loading[name]) return;
    // v7: only take Opus when the browser is sure ('probably'); Safari answers 'maybe'/'' and gets the MP3
    const ext = (() => { try { return new window.Audio().canPlayType('audio/ogg; codecs=opus') === 'probably' ? 'ogg' : 'mp3'; } catch (e) { return 'mp3'; } })();
    M.loading[name] = (async () => {
      const get = async e => { const r = await fetch(`assets/music/${name}.${e}?v=13`); if (!r.ok) throw 0; const ab = await r.arrayBuffer(); return await new Promise((res, rej) => { const pr = this.ctx.decodeAudioData(ab, res, rej); if (pr && pr.then) pr.then(res, rej); }); };
      try { M.buf[name] = await get(ext); } catch (e) { try { M.buf[name] = await get('mp3'); } catch (e2) { return; } }
      const w = M.want; if (w && w.name === name && !(M.cur && M.cur.name === name)) this._musIn(name, w.loop, w.fade);
    })();
  }
  _musOut(fade) {
    const M = this.mus, c = this.ctx; if (!M.cur) return; const t = c.currentTime, o = M.cur;
    o.g.gain.cancelScheduledValues(t); o.g.gain.setValueAtTime(o.g.gain.value, t); o.g.gain.linearRampToValueAtTime(0, t + fade); o.s.stop(t + fade + 0.05); M.cur = null;
  }
  _musIn(name, loop, fade) {
    const M = this.mus, c = this.ctx, t = c.currentTime;
    this._musOut(loop ? fade : 0.35);
    const s = c.createBufferSource(); s.buffer = M.buf[name]; s.loop = loop;
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + (loop ? fade : 0.05));
    s.connect(g); g.connect(this.musBus); s.start(t); M.cur = { name, s, g };
  }
  prefetchMusic(names) { if (!this.ctx || this.offline) return; for (const n of names) this._fetchMus(n); }
  musGain() { return 1.0 * this.musVol; } // v7.2: music bus 0.5 -> 1.0 x slider
  intensity(x) { if (this.musLP) this.musLP.frequency.setTargetAtTime(6000 + Math.pow(Math.max(0, Math.min(1, x)), 1.5) * 14000, this.ctx.currentTime, 0.6); }
  engine(speed01, throttle, active) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, f = 38 + speed01 * 95 + throttle * 12;
    this.eOsc.frequency.setTargetAtTime(f, t, 0.08);
    this.eOsc2.frequency.setTargetAtTime(f / 2, t, 0.08);
    this.eFilter.frequency.setTargetAtTime(250 + speed01 * 900 + throttle * 300, t, 0.1);
    this.eGain.gain.setTargetAtTime(active ? 0.07 + throttle * 0.05 : 0, t, 0.15);
    const L = this.loops; if (!L.eng_lo) return;
    // RPM model: pitch rises with speed inside a fake gear, drops at each shift; boost adds a whine on top
    const gears = 4, gp = Math.min(gears - 0.001, speed01 * gears), inGear = gp - Math.floor(gp);
    const rpm = Math.min(1, 0.18 + speed01 * 0.45 + inGear * 0.32 + throttle * 0.08);
    const r = 0.62 + rpm * 0.95 + (this.boost ? 0.12 : 0), on = active ? 1 : 0, hv = this.heavy || 0;
    L.eng_lo.s.playbackRate.setTargetAtTime(r * (hv ? 0.82 : 1), t, 0.06);
    L.eng_hi.s.playbackRate.setTargetAtTime(r * 0.9, t, 0.06);
    L.eng_heavy.s.playbackRate.setTargetAtTime(0.7 + rpm * 0.7, t, 0.06);
    L.eng_lo.g.gain.setTargetAtTime(on * (0.32 + (1 - rpm) * 0.25) * (hv ? 0.6 : 1), t, 0.08);
    L.eng_hi.g.gain.setTargetAtTime(on * (rpm * rpm * 0.45 * (0.55 + throttle * 0.45) + (this.boost ? 0.15 : 0)), t, 0.08);
    L.eng_heavy.g.gain.setTargetAtTime(on * (hv ? 0.5 : 0.08 + throttle * 0.08), t, 0.1);
  }
  _noise(dur, type, freq, vol, q = 1, sweepTo = null, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay;
    const s = c.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = 0.8 + arand() * 0.4;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.sfx || this.master);
    s.start(t, arand()); s.stop(t + dur + 0.05);
  }
  _tone(type, f0, f1, dur, vol, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.sfx || this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  _rate(name, min) { const n = this.clock ? this.clock() * 1000 : performance.now(); if (this.last[name] && n - this.last[name] < min) return false; this.last[name] = n; return true; }
  play(name, vol = 1) {
    const pan = this.pendPan || 0; this.pendPan = 0;
    if (!this.ctx || this.muted || vol < 0.02) return;
    const mf = Math.min(1, vol * 1.6), R = (a = 0.08) => 1 - a + arand() * a * 2; // far = muffled; small pitch variance
    switch (name) {
      case 'gun': if (!this._rate('gun' + (vol > 0.6 ? 'p' : 'e'), 45)) return;
        if (this._smp(arand() < 0.5 ? 'gun1' : 'gun2', 0.55 * vol, R(0.06), pan, mf)) { this._tone('square', 140, 50, 0.04, 0.06 * vol); return; }
        this._noise(0.07, 'bandpass', 1800, 0.5 * vol, 1.2); this._tone('square', 180, 60, 0.05, 0.12 * vol); break;
      case 'missile': if (this._smp('missile', 0.75 * vol, R(), pan, mf)) return; this._noise(0.6, 'bandpass', 600, 0.5 * vol, 2, 2500); this._tone('sawtooth', 200, 600, 0.3, 0.06 * vol); break;
      case 'boom': if (vol > 0.35) this.duck(0.35, 0.45);
        if (this._smp('boom', 1.1 * vol, R(0.1), pan, mf)) { this._smp('debris', 0.45 * vol, R(), pan, mf, 0.18); if (arand() < 0.5) this._smp('glass', 0.3 * vol, R(), -pan, mf, 0.3); this._tone('sine', 70, 28, 0.6, 0.5 * vol); return; }
        this._noise(1.4, 'lowpass', 1200, 1.2 * vol, 0.7, 80); this._tone('sine', 90, 30, 0.8, 0.9 * vol); break;
      case 'smallboom': if (this._smp('boom_s', 0.85 * vol, R(0.12), pan, mf)) return; this._noise(0.5, 'lowpass', 1500, 0.7 * vol, 0.7, 150); this._tone('sine', 120, 40, 0.3, 0.4 * vol); break;
      case 'hit': if (!this._rate('hit', 60)) return; if (this._smp(this._pick('hit', 3), 0.5 * vol, R(0.12), pan, mf)) return; this._noise(0.05, 'highpass', 3000, 0.35 * vol, 1); this._tone('triangle', 900, 500, 0.04, 0.08 * vol); break;
      case 'crash': if (!this._rate('crash', 150)) return; if (vol > 0.6) this.duck(0.6, 0.2);
        if (this._smp(this._pick('crash', 3), 0.9 * vol, R(0.1), pan, mf)) { if (vol > 0.5) this._smp('debris', 0.3 * vol, R(), pan, mf, 0.05); return; }
        this._noise(0.35, 'lowpass', 900, 0.9 * vol, 1, 120); this._tone('square', 70, 35, 0.2, 0.2 * vol); break;
      case 'pickup': if (this._smp('pickup', 0.6 * vol)) return; [523, 659, 784, 1046].forEach((f, i) => this._tone('triangle', f, f, 0.12, 0.18 * vol, i * 0.06)); break;
      case 'empty': if (!this._rate('empty', 250)) return; if (this._smp('empty', 0.4)) return; this._tone('square', 220, 200, 0.05, 0.08); break;
      case 'beep': this._smp('beep', 0.6); this._tone('square', 660, 660, 0.15, 0.1); break;
      case 'go': this._smp('go', 0.7); this._tone('square', 990, 990, 0.4, 0.12); break;
      case 'click': if (this._smp('click', 0.5)) return; this._tone('triangle', 1200, 900, 0.04, 0.06); break;
      case 'turbo': if (!this._rate('turbo', 400)) return; if (this._smp('turbo', 0.6 * vol, R(), pan, mf)) return; this._noise(0.5, 'bandpass', 400, 0.4 * vol, 1, 1800); break;
      case 'mine': if (this._smp('mine', 0.6 * vol, R(), pan, mf)) return; this._tone('square', 300, 120, 0.12, 0.15 * vol); this._noise(0.1, 'lowpass', 600, 0.3 * vol); break;
      case 'lock': if (!this._rate('lock', 300)) return; if (this._smp('lock', 0.35)) return; this._tone('sine', 1400, 1400, 0.06, 0.08); break;
      case 'win': this._smp('win', 0.7); [392, 523, 659, 784, 1046].forEach((f, i) => this._tone('triangle', f, f, 0.3, 0.14, i * 0.12)); break;
      case 'lose': this._smp('lose', 0.7); [392, 311, 261, 196].forEach((f, i) => this._tone('sawtooth', f, f * 0.98, 0.4, 0.09, i * 0.2)); break;
    }
  }
  missileWarn(dist = 40) {
    if (!this.ctx || this.muted) return;
    const interval = Math.max(0.14, Math.min(0.45, dist / 90));
    if (!this._rate('missileWarn', interval * 1000)) return;
    const rate = 1.15 + Math.max(0, 1 - dist / 90) * 0.4;
    if (!this._smp('beep', 0.36, rate)) this._tone('square', 820 * (rate / 1.15), 820 * (rate / 1.15), 0.08, 0.07);
  }
  specialReady() {
    this.play('pickup', 0.45);
  }
}
