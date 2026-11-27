import * as THREE from 'three';
import { HALF, ZONES } from './world.js?v=9';

const $ = id => document.getElementById(id);

export class HUD {
  constructor(game) {
    this.game = game;
    this.el = {
      hud: $('hud'), hp: $('hpFill'), hpGhost: $('hpGhost'), hpText: $('hpText'), turbo: $('turboFill'),
      mg: $('mgCount'), missiles: $('msCount'), msPips: $('msPips'), enemies: $('enemyCount'), timer: $('timer'), score: $('scoreVal'), combo: $('comboVal'), hit: $('hitmark'),
      feed: $('feed'), toast: $('toasts'), vignette: $('vignette'), lock: $('lock'), tags: $('tags'),
      big: $('bigText'), speed: $('speed'), map: $('minimap'), spName: $('spName'), spCount: $('spCount'), zone: $('zoneName'), bigmap: $('bigmap'),
    };
    this.ctx = this.el.map.getContext('2d');
    this.tags = new Map();
    this.ghost = 1; this.hurtA = 0;
    this._v = new THREE.Vector3();
  }
  reset() {
    this.el.feed.innerHTML = ''; this.el.toast.innerHTML = '';
    for (const t of this.tags.values()) t.remove(); this.tags.clear();
    this.ghost = 1; this.hurtA = 0;
  }
  hurt(a) { this.hurtA = Math.min(1, this.hurtA + a / 25); }
  toast(msg, col = '#fff') {
    const d = document.createElement('div'); d.className = 'toast'; d.textContent = msg; d.style.color = col;
    this.el.toast.appendChild(d); setTimeout(() => d.remove(), 1800);
  }
  feed(html) {
    const d = document.createElement('div'); d.className = 'feedItem'; d.innerHTML = html;
    this.el.feed.prepend(d); setTimeout(() => d.classList.add('out'), 4500); setTimeout(() => d.remove(), 5200);
    while (this.el.feed.children.length > 5) this.el.feed.lastChild.remove();
  }
  pop(text) { const e = document.createElement('div'); e.className = 'scorePop'; e.textContent = text; $('hud').appendChild(e); setTimeout(() => e.remove(), 1300); }
  hitMark() { const h = this.el.hit; if (!h) return; h.classList.remove('on'); void h.offsetWidth; h.classList.add('on'); this.game.audio.play('hit', 0.5); }
  big(text, cls = '', ms = 900) {
    const b = this.el.big; b.textContent = text; b.className = 'show ' + cls;
    clearTimeout(this._bt); if (ms) this._bt = setTimeout(() => (b.className = ''), ms);
  }

  update(dt) {
    const g = this.game, p = g.player; if (!p) return;
    const frac = Math.max(0, p.hp / p.stats.hp);
    this.ghost = Math.max(frac, this.ghost - dt * 0.35);
    this.el.hp.style.width = (frac * 100).toFixed(1) + '%';
    this.el.hpGhost.style.width = (this.ghost * 100).toFixed(1) + '%';
    this.el.hp.style.background = frac > 0.5 ? 'linear-gradient(90deg,#1fd17a,#7dffb8)' : frac > 0.25 ? 'linear-gradient(90deg,#e0a000,#ffd84d)' : 'linear-gradient(90deg,#d01616,#ff6060)';
    this.el.hpText.textContent = Math.ceil(p.hp);
    this.el.turbo.style.width = (p.turbo * 100).toFixed(1) + '%';
    this.el.mg.textContent = p.mg;
    this.el.mg.classList.toggle('low', p.mg < 40);
    this.el.missiles.textContent = p.missiles;
    const pips = Math.min(14, p.missiles);
    if (this._pips !== pips) { this._pips = pips; this.el.msPips.innerHTML = '<i></i>'.repeat(pips); }
    const sk = p.special;
    this.el.spName.textContent = sk === 'drv' ? p.drv.special.name : sk === 'flame' ? 'FLAMETHROWER' : sk === 'super' ? 'SKYFALL' : 'DROP MINES';
    this.el.spCount.textContent = sk === 'drv' ? (p.spCharge >= 1 ? 'READY' : Math.floor(p.spCharge * 100) + '%') : sk === 'flame' ? Math.ceil(p.fuel) + '%' : sk === 'super' ? p.supers : p.mines;
    this.el.spCount.classList.toggle('low', sk === 'drv' ? p.spCharge < 1 : !p.hasSpecial(sk));
    const z = g.world.zoneAt(p.pos.x, p.pos.z), zn = z ? z.name : 'STREETS';
    if (zn !== this._zn) { this._zn = zn; this.el.zone.textContent = zn; this.el.zone.style.color = z ? z.col : '#cfd8e0'; if (this._znInit) this.toast(zn, z ? z.col : '#cfd8e0'); this._znInit = true; }
    if (g.mapOpen) this.drawBigMap();
    const alive = g.cars.filter(c => !c.isPlayer && c.alive).length;
    this.el.enemies.textContent = g.waves ? `${Math.min(g.wave + 1, g.waves.length)}/${g.waves.length} · ${alive}` : alive;
    if (this.el.score) { this.el.score.textContent = g.score || 0; this.el.combo.textContent = g.combo > 1 ? `x${g.combo}` : ''; this.el.combo.style.opacity = g.comboT > 0 ? Math.min(1, g.comboT) : 0; }
    const t = Math.max(0, g.time); this.el.timer.textContent = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
    this.el.speed.textContent = Math.round(Math.abs(p.vfCached || 0) * 3.6);
    this.hurtA = Math.max(0, this.hurtA - dt * 1.5);
    const lowPulse = frac < 0.3 && p.alive ? (0.35 + Math.sin(performance.now() / 180) * 0.15) : 0;
    this.el.vignette.style.opacity = Math.max(this.hurtA, lowPulse);

    // floating tags + lock reticle
    const cam = g.camera, W = g.vw, H = g.vh;
    for (const c of g.cars) {
      if (c.isPlayer) continue;
      let tag = this.tags.get(c);
      if (!tag) {
        tag = document.createElement('div'); tag.className = 'tag';
        tag.innerHTML = `<span class="tname" style="color:${c.color}">${c.name}</span><div class="tbar"><div class="tfill" style="background:${c.color}"></div></div>`;
        this.el.tags.appendChild(tag); this.tags.set(c, tag); tag._fill = tag.querySelector('.tfill');
      }
      const v = this._v.set(c.pos.x, c.pos.y + (c.kind === 'truck' ? 3.6 : 2.8), c.pos.z);
      const d = v.distanceTo(cam.position);
      v.project(cam);
      if (!c.alive || v.z > 1 || d > 140 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) { tag.style.display = 'none'; continue; }
      tag.style.display = 'block';
      const sc = Math.max(0.6, Math.min(1.1, 30 / d));
      tag.style.transform = `translate(${(v.x * 0.5 + 0.5) * W}px,${(-v.y * 0.5 + 0.5) * H}px) translate(-50%,-100%) scale(${sc})`;
      tag._fill.style.width = (100 * c.hp / c.stats.hp) + '%';
      tag.classList.toggle('hit', c.hitFlash > 0.5);
    }
    const lt = p.aimTarget;
    if (lt && lt.alive && g.state === 'play') {
      const v = this._v.set(lt.pos.x, lt.pos.y + 1, lt.pos.z).project(cam);
      if (v.z < 1) {
        this.el.lock.style.display = 'block';
        this.el.lock.style.transform = `translate(${(v.x * 0.5 + 0.5) * W}px,${(-v.y * 0.5 + 0.5) * H}px) translate(-50%,-50%) rotate(${performance.now() / 8 % 360}deg)`;
        this.el.lock.style.borderColor = lt.color;
      } else this.el.lock.style.display = 'none';
    } else this.el.lock.style.display = 'none';
    this.drawMap();
  }

  // static top-down map, rendered once (2 px per metre)
  staticMap() {
    if (this._static) return this._static;
    const W = this.game.world, PX = 2, N = HALF * 2 * PX, c = document.createElement('canvas'); c.width = c.height = N;
    const x = c.getContext('2d');
    x.fillStyle = '#1a1e26'; x.fillRect(0, 0, N, N);
    x.setTransform(PX, 0, 0, PX, N / 2, N / 2);
    x.fillStyle = '#2b313c'; for (const [cx, cz, w, d] of W.roads) x.fillRect(cx - w / 2, cz - d / 2, w, d);
    x.strokeStyle = '#2b313c'; x.lineWidth = 16; x.strokeRect(-HALF + 9, -HALF + 9, HALF * 2 - 18, HALF * 2 - 18);
    const shapes = W.mapShapes.slice().sort((a, b) => (a.ramp ? a.hi : a.top) - (b.ramp ? b.hi : b.top));
    for (const o of shapes) {
      const top = o.ramp ? o.hi : o.top;
      x.save(); x.translate(o.x, o.z); x.rotate(-o.rot);
      if (o.ramp) x.fillStyle = 'rgba(255,150,40,0.75)';
      else if (o.bot > 0.5) x.fillStyle = top - o.bot < 1.5 && Math.min(o.hx, o.hz) < 1 ? 'rgba(220,230,255,0.8)' : 'rgba(70,120,190,0.8)';
      else if (top < 0.5) x.fillStyle = '#353b46';
      else { const l = Math.min(1, top / 40); x.fillStyle = `rgb(${90 + l * 90},${96 + l * 90},${110 + l * 90})`; }
      x.fillRect(-o.hx, -o.hz, o.hx * 2, o.hz * 2); x.restore();
    }
    x.strokeStyle = 'rgba(80,220,255,0.95)'; x.lineWidth = 3; x.strokeRect(-HALF, -HALF, HALF * 2, HALF * 2);
    return (this._static = c);
  }
  drawDots(ctx, s, k) {
    const g = this.game;
    for (const it of g.pickups.items) {
      if (!it.active) continue;
      ctx.fillStyle = '#' + new THREE.Color(g.pickups.cols[it.type]).getHexString();
      const r = (it.type === 'super' ? 4 : 2.4) * s;
      ctx.beginPath(); ctx.arc(it.x, it.z, r, 0, 7); ctx.fill();
      if (it.y > 2) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1 / k; ctx.stroke(); }
    }
    const tri = (c, sz) => {
      ctx.save(); ctx.translate(c.pos.x, c.pos.z); ctx.rotate(-c.heading);
      ctx.beginPath(); ctx.moveTo(0, sz * 1.4); ctx.lineTo(sz, -sz); ctx.lineTo(-sz, -sz); ctx.closePath(); ctx.fill(); ctx.restore();
    };
    for (const c of g.cars) {
      if (c.isPlayer) continue;
      ctx.fillStyle = c.alive ? c.color : 'rgba(120,120,120,0.6)';
      if (c.alive) tri(c, (c.boss ? 6 : 3.4) * s); else ctx.fillRect(c.pos.x - 1.5 * s, c.pos.z - 1.5 * s, 3 * s, 3 * s);
    }
    for (const m of g.weapons.mines) { ctx.fillStyle = m.armed ? '#ff3a5a' : '#884'; ctx.beginPath(); ctx.arc(m.p.x, m.p.z, 1.6 * s, 0, 7); ctx.fill(); }
    for (const m of g.weapons.missiles) { ctx.fillStyle = m.sup ? '#d9b8ff' : '#ff9a3a'; ctx.fillRect(m.p.x - 0.8 * s, m.p.z - 0.8 * s, 1.6 * s, 1.6 * s); }
    ctx.fillStyle = '#ffffff'; tri(g.player, 3.8 * s);
  }
  drawMap() {
    const g = this.game, p = g.player, ctx = this.ctx, S = this.el.map.width, R = S / 2, range = 115, k = R / range;
    const st = this.staticMap();
    ctx.clearRect(0, 0, S, S);
    ctx.save();
    ctx.beginPath(); ctx.arc(R, R, R - 2, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = 'rgba(8,12,20,0.8)'; ctx.fillRect(0, 0, S, S);
    ctx.translate(R, R); ctx.rotate(p.heading - Math.PI); ctx.scale(k, k);
    ctx.translate(-p.pos.x, -p.pos.z);
    ctx.globalAlpha = 0.85; ctx.drawImage(st, -HALF, -HALF, HALF * 2, HALF * 2); ctx.globalAlpha = 1;
    this.drawDots(ctx, 1, k);
    ctx.restore();
    ctx.strokeStyle = 'rgba(80,220,255,0.6)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(R, R, R - 2, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(160,220,255,0.8)'; ctx.font = '600 13px Rajdhani'; ctx.textAlign = 'center'; ctx.fillText('MAP', R, S - 8);
  }
  drawBigMap() {
    const g = this.game, cv = this.el.bigmap, ctx = cv.getContext('2d'), S = cv.width, k = S / (HALF * 2 + 16);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = 'rgba(6,9,15,0.92)'; ctx.fillRect(0, 0, S, S);
    ctx.setTransform(-k, 0, 0, -k, S / 2, S / 2);   // north (+z) up, same handedness as the minimap at heading 0
    ctx.drawImage(this.staticMap(), -HALF, -HALF, HALF * 2, HALF * 2);
    this.drawDots(ctx, 1.9, k);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.textAlign = 'center'; ctx.font = '700 30px "Russo One"';
    for (const Z of ZONES) { ctx.fillStyle = Z.col; ctx.globalAlpha = 0.85; ctx.fillText(Z.name, S / 2 - Z.lx * k, S / 2 - Z.lz * k + (Z.name === 'PLAZA' ? 64 : 0)); }
    ctx.globalAlpha = 1; ctx.font = '600 22px Rajdhani'; ctx.fillStyle = '#cfe8ff'; ctx.textAlign = 'left';
    ctx.fillText('▲ YOU   ■ blue = bridges/decks   ■ orange = ramps   ◆ purple = SKYFALL super weapon   (N / tap to close)', 18, S - 18);
  }
}
