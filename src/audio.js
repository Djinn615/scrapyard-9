// Tiny synthesized sound engine (no audio files needed).
export class Audio {
  constructor() { this.ctx = null; this.muted = false; this.last = {}; }
  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = 0.55;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6;
    this.master.connect(comp); comp.connect(c.destination);
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    // engine
    this.eOsc = c.createOscillator(); this.eOsc.type = 'sawtooth'; this.eOsc.frequency.value = 40;
    this.eOsc2 = c.createOscillator(); this.eOsc2.type = 'square'; this.eOsc2.frequency.value = 20;
    this.eFilter = c.createBiquadFilter(); this.eFilter.type = 'lowpass'; this.eFilter.frequency.value = 300; this.eFilter.Q.value = 4;
    this.eGain = c.createGain(); this.eGain.gain.value = 0;
    const g2 = c.createGain(); g2.gain.value = 0.5;
    this.eOsc.connect(this.eFilter); this.eOsc2.connect(g2); g2.connect(this.eFilter);
    this.eFilter.connect(this.eGain); this.eGain.connect(this.master);
    this.eOsc.start(); this.eOsc2.start();
    // flamethrower roar (looping noise, gain driven per frame)
    const fs = c.createBufferSource(); fs.buffer = buf; fs.loop = true;
    const ff = c.createBiquadFilter(); ff.type = 'bandpass'; ff.frequency.value = 500; ff.Q.value = 0.6;
    this.fGain = c.createGain(); this.fGain.gain.value = 0;
    fs.connect(ff); ff.connect(this.fGain); this.fGain.connect(this.master); fs.start();
    this.flameVol = 0;
    // iOS unlock: play a silent buffer inside the gesture
    const sb = c.createBufferSource(); sb.buffer = c.createBuffer(1, 1, 22050); sb.connect(c.destination); sb.start(0);
  }
  flame(v) { this.flameVol = Math.max(this.flameVol, v); }
  tick() {
    if (!this.ctx) return;
    this.fGain.gain.setTargetAtTime(this.flameVol * 0.35, this.ctx.currentTime, 0.05);
    this.flameVol = 0;
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.55; }
  engine(speed01, throttle, active) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, f = 38 + speed01 * 95 + throttle * 12;
    this.eOsc.frequency.setTargetAtTime(f, t, 0.08);
    this.eOsc2.frequency.setTargetAtTime(f / 2, t, 0.08);
    this.eFilter.frequency.setTargetAtTime(250 + speed01 * 900 + throttle * 300, t, 0.1);
    this.eGain.gain.setTargetAtTime(active ? 0.07 + throttle * 0.05 : 0, t, 0.15);
  }
  _noise(dur, type, freq, vol, q = 1, sweepTo = null, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay;
    const s = c.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  _tone(type, f0, f1, dur, vol, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  _rate(name, min) { const n = performance.now(); if (this.last[name] && n - this.last[name] < min) return false; this.last[name] = n; return true; }
  play(name, vol = 1) {
    if (!this.ctx || this.muted || vol < 0.02) return;
    switch (name) {
      case 'gun': if (!this._rate('gun' + (vol > 0.6 ? 'p' : 'e'), 45)) return;
        this._noise(0.07, 'bandpass', 1800, 0.5 * vol, 1.2); this._tone('square', 180, 60, 0.05, 0.12 * vol); break;
      case 'missile': this._noise(0.6, 'bandpass', 600, 0.5 * vol, 2, 2500); this._tone('sawtooth', 200, 600, 0.3, 0.06 * vol); break;
      case 'boom': this._noise(1.4, 'lowpass', 1200, 1.2 * vol, 0.7, 80); this._tone('sine', 90, 30, 0.8, 0.9 * vol); break;
      case 'smallboom': this._noise(0.5, 'lowpass', 1500, 0.7 * vol, 0.7, 150); this._tone('sine', 120, 40, 0.3, 0.4 * vol); break;
      case 'hit': if (!this._rate('hit', 60)) return; this._noise(0.05, 'highpass', 3000, 0.35 * vol, 1); this._tone('triangle', 900, 500, 0.04, 0.08 * vol); break;
      case 'crash': if (!this._rate('crash', 150)) return; this._noise(0.35, 'lowpass', 900, 0.9 * vol, 1, 120); this._tone('square', 70, 35, 0.2, 0.2 * vol); break;
      case 'pickup': [523, 659, 784, 1046].forEach((f, i) => this._tone('triangle', f, f, 0.12, 0.18, i * 0.06)); break;
      case 'empty': if (!this._rate('empty', 250)) return; this._tone('square', 220, 200, 0.05, 0.08); break;
      case 'beep': this._tone('square', 660, 660, 0.15, 0.15); break;
      case 'go': this._tone('square', 990, 990, 0.4, 0.18); break;
      case 'turbo': if (!this._rate('turbo', 400)) return; this._noise(0.5, 'bandpass', 400, 0.4 * vol, 1, 1800); break;
      case 'mine': this._tone('square', 300, 120, 0.12, 0.15 * vol); this._noise(0.1, 'lowpass', 600, 0.3 * vol); break;
      case 'lock': if (!this._rate('lock', 300)) return; this._tone('sine', 1400, 1400, 0.06, 0.08); break;
      case 'win': [392, 523, 659, 784, 1046].forEach((f, i) => this._tone('triangle', f, f, 0.3, 0.2, i * 0.12)); break;
      case 'lose': [392, 311, 261, 196].forEach((f, i) => this._tone('sawtooth', f, f * 0.98, 0.4, 0.12, i * 0.2)); break;
    }
  }
}
