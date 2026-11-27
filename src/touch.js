// On-screen touch controls: floating joystick (left) + action buttons (right).
export class TouchControls {
  constructor(game) {
    this.game = game;
    this.state = { active: false, x: 0, y: 0, fire: false, missile: false, special: false, turbo: false, brake: false };
    const root = this.root = document.getElementById('touch');
    root.classList.remove('hidden');
    this.zone = document.getElementById('stickZone');
    this.base = document.getElementById('stickBase');
    this.knob = document.getElementById('stickKnob');
    this.stickId = null; this.R = 60;
    this.zone.addEventListener('pointerdown', e => this.stickDown(e));
    this.zone.addEventListener('pointermove', e => this.stickMove(e));
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) this.zone.addEventListener(ev, e => this.stickUp(e));
    const btn = (id, key) => {
      const el = document.getElementById(id);
      const on = e => { e.preventDefault(); el.setPointerCapture?.(e.pointerId); this.state[key] = true; if (key === 'missile' || key === 'special') this.game.input.latch[key] = true; el.classList.add('down'); this.game.audio.init(); };
      const off = e => { this.state[key] = false; el.classList.remove('down'); };
      el.addEventListener('pointerdown', on);
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, off);
      return el;
    };
    btn('tbFire', 'fire'); btn('tbMissile', 'missile'); btn('tbSpecial', 'special'); btn('tbTurbo', 'turbo'); btn('tbBrake', 'brake');
    const tap = (id, fn) => document.getElementById(id).addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); fn(); });
    tap('tbPause', () => this.game.togglePause());
    tap('tbFlip', () => this.game.resetPlayer());
    tap('tbSwap', () => this.game.player?.cycleSpecial());
    // safety net: when no fingers remain, release everything (guards against a missed pointerup)
    const releaseAll = e => {
      if (e.touches && e.touches.length) return;
      for (const k of ['fire', 'missile', 'special', 'turbo', 'brake']) this.state[k] = false;
      root.querySelectorAll('.tb.down').forEach(el => el.classList.remove('down'));
      if (this.stickId !== null) { this.stickId = null; this.state.active = false; this.state.x = this.state.y = 0; this.home(); }
    };
    document.addEventListener('touchend', releaseAll); document.addEventListener('touchcancel', releaseAll);
    this.home();
  }
  home() { // resting joystick position
    const r = this.zone.getBoundingClientRect();
    this.bx = r.left + Math.min(150, r.width * 0.4); this.by = r.bottom - Math.min(120, r.height * 0.4);
    this.place(this.bx, this.by, 0, 0); this.base.classList.remove('live');
  }
  place(bx, by, dx, dy) {
    this.base.style.transform = `translate(${bx}px,${by}px) translate(-50%,-50%)`;
    this.knob.style.transform = `translate(${bx + dx}px,${by + dy}px) translate(-50%,-50%)`;
  }
  stickDown(e) {
    e.preventDefault();
    if (this.stickId !== null) return;
    this.stickId = e.pointerId; this.zone.setPointerCapture?.(e.pointerId);
    this.bx = e.clientX; this.by = e.clientY; this.base.classList.add('live');
    this.state.active = true; this.state.x = this.state.y = 0; this.place(this.bx, this.by, 0, 0);
    this.game.audio.init();
  }
  stickMove(e) {
    if (e.pointerId !== this.stickId) return;
    e.preventDefault();
    let dx = e.clientX - this.bx, dy = e.clientY - this.by;
    const d = Math.hypot(dx, dy), R = this.R;
    if (d > R) { // drag the base along so the stick never "runs out"
      const over = d - R; this.bx += dx / d * over; this.by += dy / d * over; dx = dx / d * R; dy = dy / d * R;
    }
    const nx = dx / R, ny = -dy / R;
    const dzf = v => (Math.abs(v) < 0.14 ? 0 : Math.sign(v) * Math.min(1, (Math.abs(v) - 0.14) / 0.8));
    this.state.x = dzf(nx); this.state.y = dzf(ny);
    this.place(this.bx, this.by, dx, dy);
  }
  stickUp(e) {
    if (e.pointerId !== this.stickId) return;
    this.stickId = null; this.state.active = false; this.state.x = this.state.y = 0; this.home();
  }
  update() {
    const p = this.game.player; if (!p) return;
    document.getElementById('tbMissileN').textContent = p.missiles;
    const sp = p.special === 'drv' ? (p.spCharge >= 1 ? '✓' : Math.floor(p.spCharge * 100) + '%') : p.special === 'flame' ? `${Math.ceil(p.fuel)}%` : p.special === 'super' ? p.supers : p.mines;
    document.getElementById('tbSpecialN').textContent = sp;
    document.getElementById('tbSpecial').dataset.kind = p.special;
    document.getElementById('tbSpecial').classList.toggle('empty', p.special === 'drv' ? p.spCharge < 1 : !p.hasSpecial(p.special));
    document.getElementById('tbMissile').classList.toggle('empty', p.missiles <= 0);
    document.getElementById('tbSwap').classList.toggle('hidden', ((p.mines > 0) + (p.fuel > 0) + (p.supers > 0) + !!p.drv) < 2);
    document.getElementById('tbFlip').classList.toggle('hidden', !(p.alive && (p.mode === 'tumble' || (p.mode === 'drive' && p.stuckT > 1.5))));
    document.getElementById('tbTurboFill').style.height = (p.turbo * 100) + '%';
  }
}
