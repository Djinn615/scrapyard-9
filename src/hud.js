import * as THREE from 'three';

const $ = id => document.getElementById(id);

export class HUD {
  constructor(game) {
    this.game = game;
    this.el = {
      hud: $('hud'), hp: $('hpFill'), hpGhost: $('hpGhost'), hpText: $('hpText'), turbo: $('turboFill'),
      mg: $('mgCount'), missiles: $('msCount'), msPips: $('msPips'), enemies: $('enemyCount'), timer: $('timer'),
      feed: $('feed'), toast: $('toasts'), vignette: $('vignette'), lock: $('lock'), tags: $('tags'),
      big: $('bigText'), speed: $('speed'), map: $('minimap'), spName: $('spName'), spCount: $('spCount'),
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
    const fl = p.special === 'flame';
    this.el.spName.textContent = fl ? 'FLAMETHROWER' : 'DROP MINES';
    this.el.spCount.textContent = fl ? Math.ceil(p.fuel) + '%' : p.mines;
    this.el.spCount.classList.toggle('low', fl ? p.fuel <= 0 : p.mines <= 0);
    const alive = g.cars.filter(c => !c.isPlayer && c.alive).length;
    this.el.enemies.textContent = alive;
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

  drawMap() {
    const g = this.game, p = g.player, ctx = this.ctx, S = this.el.map.width, R = S / 2, range = 85, k = R / range;
    ctx.clearRect(0, 0, S, S);
    ctx.save();
    ctx.beginPath(); ctx.arc(R, R, R - 2, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = 'rgba(8,12,20,0.72)'; ctx.fillRect(0, 0, S, S);
    ctx.translate(R, R); ctx.rotate(p.heading - Math.PI); ctx.scale(k, k);
    ctx.translate(-p.pos.x, -p.pos.z);
    // arena
    ctx.strokeStyle = 'rgba(80,220,255,0.9)'; ctx.lineWidth = 2 / k; ctx.strokeRect(-95, -95, 190, 190);
    for (const o of g.world.mapShapes) {
      ctx.save(); ctx.translate(o.x, o.z); ctx.rotate(-o.rot);
      ctx.fillStyle = o.ramp ? 'rgba(255,150,40,0.55)' : `rgba(150,160,180,${0.35 + Math.min(0.45, o.h / 20)})`;
      ctx.fillRect(-o.hx, -o.hz, o.hx * 2, o.hz * 2); ctx.restore();
    }
    for (const it of g.pickups.items) {
      if (!it.active) continue;
      ctx.fillStyle = '#' + new THREE.Color(g.pickups.cols[it.type]).getHexString();
      ctx.beginPath(); ctx.arc(it.x, it.z, 2.2, 0, 7); ctx.fill();
    }
    const tri = (c, s) => {
      ctx.save(); ctx.translate(c.pos.x, c.pos.z); ctx.rotate(-c.heading);
      ctx.beginPath(); ctx.moveTo(0, s * 1.4); ctx.lineTo(s, -s); ctx.lineTo(-s, -s); ctx.closePath(); ctx.fill(); ctx.restore();
    };
    for (const c of g.cars) {
      if (c.isPlayer) continue;
      ctx.fillStyle = c.alive ? c.color : 'rgba(120,120,120,0.6)';
      if (c.alive) tri(c, 3.2); else { ctx.fillRect(c.pos.x - 1.5, c.pos.z - 1.5, 3, 3); }
    }
    for (const m of g.weapons.mines) { ctx.fillStyle = m.armed ? '#ff3a5a' : '#884'; ctx.beginPath(); ctx.arc(m.p.x, m.p.z, 1.6, 0, 7); ctx.fill(); }
    for (const m of g.weapons.missiles) { ctx.fillStyle = '#ff9a3a'; ctx.fillRect(m.p.x - 0.8, m.p.z - 0.8, 1.6, 1.6); }
    ctx.fillStyle = '#ffffff'; tri(p, 3.6);
    ctx.restore();
    ctx.strokeStyle = 'rgba(80,220,255,0.6)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(R, R, R - 2, 0, Math.PI * 2); ctx.stroke();
  }
}
