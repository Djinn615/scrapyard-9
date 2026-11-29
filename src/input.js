// Merges keyboard, mouse, gamepad (standard mapping) and touch into one action set.
const DZ = 0.16;
const dz = v => (Math.abs(v) < DZ ? 0 : (v - Math.sign(v) * DZ) / (1 - DZ));

export class Input {
  constructor(game) {
    this.game = game; this.keys = {}; this.mouse = { l: false, r: false };
    this.touch = null; this.padPrev = []; this.latch = { missile: false, special: false }; this.padName = null; this.usingPad = false;
    this.actions = { throttle: 0, steer: 0, mg: false, missile: false, special: false, turbo: false, handbrake: false, lookBack: false };
    const block = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab']);
    addEventListener('keydown', e => {
      const g = this.game;
      if (g.lb?.editing && g.lb.handleKey(e)) return;
      if (g.lbOpen) {
        if (e.code === 'Escape' || e.code === 'Backspace' || e.code === 'Enter') { e.preventDefault(); g.openLeaderboard(false); }
        return;
      }
      if (block.has(e.code)) e.preventDefault();
      this.keys[e.code] = true; this.usingPad = false;
      if (e.repeat) return;
      // latch quick taps so a press+release inside one frame still fires
      if (e.code === 'KeyE' || e.code === 'KeyK') this.latch.missile = true;
      if (e.code === 'KeyQ' || e.code === 'KeyI') this.latch.special = true;
      if (e.code === 'Enter') g.primary();
      if (e.code === 'KeyR') { if (g.state === 'over' || g.paused) g.restart(); else g.resetPlayer(); }
      if (e.code === 'KeyF') g.resetPlayer();
      if ((e.code === 'KeyP' || e.code === 'Escape') && g.state !== 'select') g.togglePause();
      if (e.code === 'KeyM') { g.audio.setMuted(!g.audio.muted); const m = document.getElementById('muteChk'); if (m) m.checked = g.audio.muted; }
      if (e.code === 'Tab') g.player?.cycleSpecial();
      if (e.code === 'KeyN') g.toggleMap();
      if (g.state === 'title' && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) g.cycleDiff(e.code === 'ArrowLeft' ? -1 : 1);
      if (g.state === 'select') {
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') g.cycleDriver(-1);
        if (e.code === 'ArrowRight' || e.code === 'KeyD') g.cycleDriver(1);
        if (e.code === 'Space') g.confirmSelect();
        if (e.code === 'Escape' || e.code === 'Backspace') g.backToTitle();
      } else if (g.state === 'intro' && e.code !== 'Enter') g.endIntro();
    });
    addEventListener('keyup', e => { this.keys[e.code] = false; });
    addEventListener('blur', () => { this.keys = {}; this.mouse.l = this.mouse.r = false; if (this.game.state === 'play') this.game.togglePause(true); });
    const cv = document.getElementById('c');
    cv.addEventListener('mousedown', e => { if (e.button === 0) this.mouse.l = true; if (e.button === 2) { this.mouse.r = true; this.latch.missile = true; } });
    addEventListener('mouseup', e => { if (e.button === 0) this.mouse.l = false; if (e.button === 2) this.mouse.r = false; });
    addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('gamepadconnected', e => { this.padName = e.gamepad.id; this.game.hud?.toast('🎮 Controller connected', '#9fdcff'); });
  }

  poll() {
    const k = this.keys, a = this.actions, g = this.game;
    let thr = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0);
    let steer = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
    let mg = !!(k.Space || k.KeyJ || this.mouse.l), missile = !!(k.KeyE || k.KeyK || this.mouse.r);
    let special = !!(k.KeyQ || k.KeyI), turbo = !!(k.ShiftLeft || k.ShiftRight), hb = !!(k.ControlLeft || k.ControlRight || k.KeyL);
    let look = !!k.KeyC;
    // gamepad
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p || !p.connected) continue;
      const B = i => (p.buttons[i] ? p.buttons[i].value > 0.4 || p.buttons[i].pressed : false);
      const V = i => (p.buttons[i] ? p.buttons[i].value : 0);
      const edge = i => B(i) && !this.padPrev[i];
      const sx = dz(p.axes[0] || 0), sy = dz(p.axes[1] || 0);
      const rt = V(7), lt = V(6);
      const any = Math.abs(sx) + Math.abs(sy) + rt + lt > 0.05 || p.buttons.some(b => b.pressed);
      if (any) this.usingPad = true;
      if (rt > 0.05 || lt > 0.05) thr = rt - lt; else if (Math.abs(sy) > 0) thr = -sy;
      if (sx) steer = sx;
      mg ||= B(0); missile ||= B(2); special ||= B(3); hb ||= B(1); turbo ||= B(4); look ||= B(10) || B(11);
      if (edge(9)) { if (g.state === 'play' || g.state === 'countdown') g.togglePause(); else g.primary(); }
      if (edge(0) && (g.state === 'title' || g.state === 'select' || g.state === 'intro' || g.state === 'over' || g.paused)) g.primary();
      if (g.state === 'select') {
        const sx0 = p.axes[0] || 0;
        if (edge(14) || (sx0 < -0.6 && !this.padStickL)) g.cycleDriver(-1);
        if (edge(15) || (sx0 > 0.6 && !this.padStickR)) g.cycleDriver(1);
        this.padStickL = sx0 < -0.6; this.padStickR = sx0 > 0.6;
        if (edge(1)) g.backToTitle();
      }
      if (edge(8)) { if (g.state === 'over' || g.paused) g.restart(); else g.resetPlayer(); }
      if (edge(5) || edge(13)) g.player?.cycleSpecial();
      if (edge(12)) g.toggleMap();
      if (g.state === 'title' && (edge(14) || edge(15))) g.cycleDiff(edge(14) ? -1 : 1);
      for (let i = 0; i < p.buttons.length; i++) this.padPrev[i] = B(i);
      break;
    }
    // touch
    const t = this.touch?.state;
    if (t) {
      if (t.active) { steer = t.x; thr = t.y; }
      mg ||= t.fire; missile ||= t.missile; special ||= t.special; turbo ||= t.turbo; hb ||= t.brake;
    }
    a.throttle = Math.max(-1, Math.min(1, thr)); a.steer = Math.max(-1, Math.min(1, steer));
    missile ||= this.latch.missile; special ||= this.latch.special; this.latch.missile = this.latch.special = false;
    a.mg = mg; a.missile = missile; a.special = special; a.turbo = turbo; a.handbrake = hb; a.lookBack = look;
    return a;
  }
  rumble(strength, ms = 120) {
    if (!this.usingPad) return;
    for (const p of navigator.getGamepads ? navigator.getGamepads() : []) {
      if (p?.vibrationActuator?.playEffect) p.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.6 }).catch(() => {});
    }
    if (this.touch && navigator.vibrate && strength > 0.5) navigator.vibrate(30);
  }
}
