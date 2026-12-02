import * as THREE from 'three';
import { HALF, ZONES } from './world.js?v=16';

const $ = id => document.getElementById(id);

export class HUD {
  constructor(game) {
    this.game = game;
    this.el = {
      hud: $('hud'), hp: $('hpFill'), hpGhost: $('hpGhost'), hpText: $('hpText'), turbo: $('turboFill'),
      mg: $('mgCount'), missiles: $('msCount'), msPips: $('msPips'), enemies: $('enemyCount'), timer: $('timer'), score: $('scoreVal'), combo: $('comboVal'), hit: $('hitmark'),
      comboBar: $('comboBar'), comboFill: $('comboFill'), crosshair: $('crosshair'),
      feed: $('feed'), toast: $('toasts'), vignette: $('vignette'), lock: $('lock'), tags: $('tags'),
      big: $('bigText'), speed: $('speed'), map: $('minimap'), spName: $('spName'), spCount: $('spCount'), zone: $('zoneName'), bigmap: $('bigmap'),
      spBar: $('spBar'), spBarFill: $('spBarFill'), spTray: $('spTray'),
      bossBar: $('bossBar'), bossName: $('bossName'), bossPhase: $('bossPhase'), bossFill: $('bossFill'),
      breatherBar: $('breatherBar'), breatherNext: $('breatherNext'), breatherTime: $('breatherTime'),
      dmgArc: $('dmgArc'), missileWarn: $('missileWarn'), edgeArrows: $('edgeArrows'), flipPrompt: $('flipPrompt'),
    };
    this.ctx = this.el.map.getContext('2d');
    this.tags = new Map();
    this.ghost = 1; this.hurtA = 0; this.dmgArcA = 0; this.dmgArcDeg = 0;
    this._spWasReady = false; this._spTrayKey = ''; this._rearHitAt = 0; this._closeHitAt = 0;
    this._arrowPool = [];
    this._v = new THREE.Vector3();
  }
  reset() {
    this.el.feed.innerHTML = ''; this.el.toast.innerHTML = '';
    for (const t of this.tags.values()) t.remove(); this.tags.clear();
    this.ghost = 1; this.hurtA = 0; this.dmgArcA = 0; this.dmgArcDeg = 0;
    this._spWasReady = false; this._spTrayKey = ''; this._rearHitAt = 0; this._closeHitAt = 0;
    this._pips = -1; this._zn = null; this._znInit = false;
    this.el.bossBar?.classList.add('hidden'); this.el.bossBar?.classList.remove('overdrive');
    this.el.breatherBar?.classList.add('hidden');
    this.el.missileWarn?.classList.add('hidden');
    this.el.flipPrompt?.classList.add('hidden');
    this.el.comboBar?.classList.add('hidden');
    if (this.el.comboFill) this.el.comboFill.style.width = '0%';
    if (this.el.dmgArc) this.el.dmgArc.style.opacity = '0';
    this.el.turbo?.classList.remove('drifting');
    this.el.crosshair?.classList.remove('lead');
    this.el.lock?.classList.remove('blocked');
    for (const a of this._arrowPool) a.style.display = 'none';
  }
  hurt(a, fromPos = null) {
    this.hurtA = Math.min(1, this.hurtA + a / 25);
    if (fromPos && this.el.dmgArc) {
      const g = this.game, p = g.player, cam = g.camera;
      if (p && cam) {
        const e = cam.matrixWorld.elements;
        let fx = -e[8], fz = -e[10];
        const fl = Math.hypot(fx, fz);
        if (fl > 1e-4) { fx /= fl; fz /= fl; } else { fx = Math.sin(p.heading); fz = Math.cos(p.heading); }
        let rx = e[0], rz = e[2];
        const rl = Math.hypot(rx, rz);
        if (rl > 1e-4) { rx /= rl; rz /= rl; } else { rx = -fz; rz = fx; }
        const dx = fromPos.x - p.pos.x, dz = fromPos.z - p.pos.z;
        if (dx * dx + dz * dz > 0.01) {
          this.dmgArcDeg = Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz) * 180 / Math.PI;
          this.dmgArcA = 1;
          this.el.dmgArc.style.transform = `rotate(${this.dmgArcDeg.toFixed(1)}deg)`;
          this.el.dmgArc.style.opacity = '1';
        }
      }
    }
  }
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
  hitMark(kind = 'normal') {
    const h = this.el.hit; if (!h) return;
    h.classList.remove('on', 'crit', 'kill');
    void h.offsetWidth;
    if (kind === 'crit' || kind === 'kill') h.classList.add(kind);
    h.classList.add('on');
    this.game.audio.play('hit', kind === 'kill' ? 0.85 : kind === 'crit' ? 0.7 : 0.5);
  }
  rearHit(label = 'BACKSTAB x1.5') {
    this.hitMark('crit');
    const now = performance.now();
    if (now - this._rearHitAt > 1200) { this._rearHitAt = now; this.toast(label, '#c13cff'); }
  }
  closeHit(label = 'POINT BLANK') {
    this.hitMark('crit');
    const now = performance.now();
    if (now - this._closeHitAt > 1200) { this._closeHitAt = now; this.toast(label, '#ff9a3a'); }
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
    this.el.turbo.classList.toggle('drifting', !!p.drifting);
    this.el.mg.textContent = p.mg;
    this.el.mg.classList.toggle('low', p.mg < 40);
    this.el.missiles.textContent = p.missiles;
    const pips = Math.min(14, p.missiles);
    if (this._pips !== pips) { this._pips = pips; this.el.msPips.innerHTML = '<i></i>'.repeat(pips); }
    const sk = p.special;
    this.el.spName.textContent = sk === 'drv' ? p.drv.special.name : sk === 'flame' ? 'FLAMETHROWER' : sk === 'super' ? 'SKYFALL' : 'DROP MINES';
    this.el.spCount.textContent = sk === 'drv' ? (p.spCharge >= 1 ? 'READY' : Math.floor(p.spCharge * 100) + '%') : sk === 'flame' ? Math.ceil(p.fuel) + '%' : sk === 'super' ? p.supers : p.mines;
    this.el.spCount.classList.toggle('low', sk === 'drv' ? p.spCharge < 1 : !p.hasSpecial(sk));
    if (this.el.spBarFill) {
      let spFrac = 0, spAct = false, spRdy = false;
      if (p.ghostT > 0) { spFrac = Math.max(0, Math.min(1, p.ghostT / 5)); spAct = true; }
      else if (p.ritesT > 0) { spFrac = Math.max(0, Math.min(1, p.ritesT / 3)); spAct = true; }
      else { spFrac = Math.max(0, Math.min(1, p.spCharge || 0)); spRdy = spFrac >= 1; }
      this.el.spBarFill.style.width = (spFrac * 100).toFixed(1) + '%';
      this.el.spBarFill.classList.toggle('active', spAct);
      this.el.spBarFill.classList.toggle('ready', spRdy);
    }
    if (g.state === 'play' || g.state === 'countdown') {
      const spReady = (p.spCharge || 0) >= 1;
      if (spReady && !this._spWasReady && g.state === 'play' && p.drv) {
        g.audio.specialReady?.();
        this.toast(`${p.drv.special.name} READY`, p.color || '#ffd84d');
      }
      this._spWasReady = spReady;
    }
    if (this.el.spTray) {
      const drvAct = p.ghostT > 0 || p.ritesT > 0, drvRdy = (p.spCharge || 0) >= 1;
      const drvTxt = drvAct ? 'ACT' : drvRdy ? 'RDY' : Math.floor((p.spCharge || 0) * 100) + '%';
      const mines = p.mines || 0, fuel = Math.ceil(p.fuel || 0), supers = p.supers || 0;
      const key = `${sk}|${p.drv ? 1 : 0}|${drvTxt}|${drvAct ? 1 : 0}|${drvRdy ? 1 : 0}|${mines}|${fuel}|${supers}`;
      if (key !== this._spTrayKey) {
        this._spTrayKey = key;
        const chips = [];
        if (p.drv) chips.push(`<span class="spChip${sk === 'drv' ? ' on' : ''}${drvRdy || drvAct ? ' ready' : ' empty'}">☠ ${drvTxt}</span>`);
        chips.push(`<span class="spChip${sk === 'mine' ? ' on' : ''}${mines > 0 ? ' ready' : ' empty'}">💣 ${mines}</span>`);
        chips.push(`<span class="spChip${sk === 'flame' ? ' on' : ''}${fuel > 0 ? ' ready' : ' empty'}">🔥 ${fuel}%</span>`);
        if (supers > 0) chips.push(`<span class="spChip${sk === 'super' ? ' on' : ''} ready">★ ${supers}</span>`);
        this.el.spTray.innerHTML = chips.join('');
      }
    }
    const z = g.world.zoneAt(p.pos.x, p.pos.z), zn = z ? z.name : 'STREETS';
    if (zn !== this._zn) { this._zn = zn; this.el.zone.textContent = zn; this.el.zone.style.color = z ? z.col : '#cfd8e0'; if (this._znInit) this.toast(zn, z ? z.col : '#cfd8e0'); this._znInit = true; }
    if (g.mapOpen) this.drawBigMap();
    const alive = g.cars.filter(c => !c.isPlayer && c.alive).length;
    this.el.enemies.textContent = g.waves ? `${Math.min(g.wave + 1, g.waves.length)}/${g.waves.length} · ${alive}` : alive;
    if (this.el.score) {
      this.el.score.textContent = g.score || 0;
      this.el.combo.textContent = g.combo > 1 ? `x${g.combo}` : '';
      this.el.combo.style.opacity = g.comboT > 0 ? Math.min(1, g.comboT) : 0;
      if (this.el.comboBar) {
        const cFrac = Math.max(0, Math.min(1, (g.comboT || 0) / (g.comboMaxT || 8)));
        this.el.comboBar.classList.toggle('hidden', (g.combo || 1) <= 1 && (g.comboT || 0) <= 0);
        if (this.el.comboFill) this.el.comboFill.style.width = (cFrac * 100).toFixed(1) + '%';
      }
    }
    const t = Math.max(0, g.time); this.el.timer.textContent = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
    this.el.speed.textContent = Math.round(Math.abs(p.vfCached || 0) * 3.6);
    this.hurtA = Math.max(0, this.hurtA - dt * 1.5);
    const lowPulse = frac < 0.3 && p.alive ? (0.35 + Math.sin(performance.now() / 180) * 0.15) : 0;
    this.el.vignette.style.opacity = Math.max(this.hurtA, lowPulse);
    if (this.dmgArcA > 0) {
      this.dmgArcA = Math.max(0, this.dmgArcA - dt * 1.6);
      if (this.el.dmgArc) this.el.dmgArc.style.opacity = this.dmgArcA.toFixed(3);
    }

    // boss bar, wave breather, missile warning, flip prompt
    if (this.el.bossBar) {
      const showBoss = !!(g.boss?.alive && g.state === 'play');
      this.el.bossBar.classList.toggle('hidden', !showBoss);
      if (showBoss) {
        const b = g.boss, bFrac = Math.max(0, Math.min(1, b.hp / b.stats.hp));
        const od = !!(b.enraged || b.hp < b.stats.hp * 0.5);
        this.el.bossFill.style.width = (bFrac * 100).toFixed(1) + '%';
        this.el.bossBar.classList.toggle('overdrive', od);
        this.el.bossName.textContent = b.name || 'JUGGERNAUT';
        this.el.bossPhase.textContent = od ? 'OVERDRIVE' : 'SUPER-TANK';
      }
    }
    if (this.el.breatherBar) {
      const showBr = g.waveTimer > 0 && g.state === 'play';
      this.el.breatherBar.classList.toggle('hidden', !showBr);
      if (showBr) {
        this.el.breatherNext.textContent = g.nextWaveLabel || 'NEXT WAVE';
        this.el.breatherTime.textContent = Math.ceil(g.waveTimer) + 's';
      }
    }
    if (this.el.missileWarn) {
      let minDist = Infinity;
      if (g.state === 'play' && p.alive && g.weapons?.missiles) {
        for (const m of g.weapons.missiles) {
          if (m.target === p && m.owner !== p) {
            const md = m.p.distanceTo(p.pos);
            if (md < minDist) minDist = md;
          }
        }
      }
      const inc = minDist < Infinity;
      this.el.missileWarn.classList.toggle('hidden', !inc);
      if (inc) {
        const spd = Math.max(0.14, Math.min(0.5, minDist / 110));
        this.el.missileWarn.style.setProperty('--mw-spd', spd.toFixed(2) + 's');
        g.audio.missileWarn?.(minDist);
      }
    }
    if (this.el.flipPrompt) {
      const showFlip = !g.touch && g.state === 'play' && p.alive && (p.mode === 'tumble' || p.stuckT > 1.5);
      this.el.flipPrompt.classList.toggle('hidden', !showFlip);
    }

    // floating tags + lock reticle + crosshair lead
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
    this.el.crosshair?.classList.toggle('lead', !!p.aimLead && g.state === 'play');
    const lt = p.aimTarget;
    if (lt && lt.alive && g.state === 'play') {
      const v = this._v.set(lt.pos.x, lt.pos.y + 1, lt.pos.z).project(cam);
      if (v.z < 1) {
        this.el.lock.style.display = 'block';
        this.el.lock.style.transform = `translate(${(v.x * 0.5 + 0.5) * W}px,${(-v.y * 0.5 + 0.5) * H}px) translate(-50%,-50%) rotate(${performance.now() / 8 % 360}deg)`;
        this.el.lock.style.borderColor = lt.color;
        this.el.lock.classList.toggle('blocked', !!p.aimBlocked);
      } else { this.el.lock.style.display = 'none'; this.el.lock.classList.remove('blocked'); }
    } else { this.el.lock.style.display = 'none'; this.el.lock.classList.remove('blocked'); }

    // off-screen edge arrows (pooled DOM nodes, zero per-frame allocation)
    if (this.el.edgeArrows) {
      let used = 0;
      const placeArrow = (wx, wy, wz, kind, col) => {
        const v = this._v.set(wx, wy, wz).project(cam);
        if (v.z < 1 && Math.abs(v.x) <= 0.96 && Math.abs(v.y) <= 0.96) return;
        let nx = v.x, ny = v.y;
        if (v.z > 1) { nx = -nx; ny = -ny; }
        if (nx * nx + ny * ny < 1e-6) { nx = 0; ny = -1; }
        const sx = nx, sy = -ny;
        const cx = W * 0.5, cy = H * 0.5, mx = g.touch ? 24 : 32, my = g.touch ? 24 : 32;
        const hw = Math.max(20, cx - mx), hh = Math.max(20, cy - my);
        const sc = Math.min(Math.abs(sx) > 1e-4 ? hw / Math.abs(sx) : Infinity, Math.abs(sy) > 1e-4 ? hh / Math.abs(sy) : Infinity);
        const px = cx + sx * sc, py = cy + sy * sc;
        const deg = Math.atan2(sx, -sy) * 180 / Math.PI;
        let el = this._arrowPool[used];
        if (!el) {
          el = document.createElement('div');
          this.el.edgeArrows.appendChild(el);
          this._arrowPool[used] = el;
        }
        el.style.display = 'block';
        el.className = kind === 'boss' ? 'earrow boss' : kind === 'heal' ? 'earrow heal' : 'earrow';
        el.style.setProperty('--ac', col);
        el.style.transform = `translate(${px.toFixed(1)}px,${py.toFixed(1)}px) translate(-50%,-50%) rotate(${deg.toFixed(1)}deg)`;
        used++;
      };
      if (g.state === 'play' && p.alive) {
        if (g.boss?.alive) placeArrow(g.boss.pos.x, g.boss.pos.y + 2, g.boss.pos.z, 'boss', g.boss.color || '#ff2035');
        let e1 = null, d1 = Infinity, e2 = null, d2 = Infinity;
        for (const c of g.cars) {
          if (c.isPlayer || !c.alive || c === g.boss) continue;
          const dd = (c.pos.x - p.pos.x) ** 2 + (c.pos.z - p.pos.z) ** 2;
          if (dd < d1) { e2 = e1; d2 = d1; e1 = c; d1 = dd; }
          else if (dd < d2) { e2 = c; d2 = dd; }
        }
        if (e1) placeArrow(e1.pos.x, e1.pos.y + 1.4, e1.pos.z, 'enemy', e1.color);
        if (e2) placeArrow(e2.pos.x, e2.pos.y + 1.4, e2.pos.z, 'enemy', e2.color);
        if (frac < 0.35 && g.pickups?.items) {
          let hBest = null, hd = Infinity;
          for (const it of g.pickups.items) {
            if (!it.active || it.type !== 'health') continue;
            const dd = (it.x - p.pos.x) ** 2 + (it.z - p.pos.z) ** 2;
            if (dd < hd) { hd = dd; hBest = it; }
          }
          if (hBest) placeArrow(hBest.x, hBest.y + 1.4, hBest.z, 'heal', '#2bff88');
        }
      }
      for (let i = used; i < this._arrowPool.length; i++) this._arrowPool[i].style.display = 'none';
    }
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
    // minimap rim chevrons for off-range alive enemies & boss
    const ang = p.heading - Math.PI, ca = Math.cos(ang), sa = Math.sin(ang), rimR = R - 5;
    for (const c of g.cars) {
      if (c.isPlayer || !c.alive) continue;
      const dx = c.pos.x - p.pos.x, dz = c.pos.z - p.pos.z, dist = Math.hypot(dx, dz);
      if (dist <= range) continue;
      const rx = (dx * ca - dz * sa) / dist, ry = (dx * sa + dz * ca) / dist;
      const px = R + rx * rimR, py = R + ry * rimR, th = Math.atan2(ry, rx);
      ctx.save(); ctx.translate(px, py); ctx.rotate(th);
      if (c.boss) {
        ctx.fillStyle = '#ff2035'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(5, 0); ctx.lineTo(-1.5, 5); ctx.lineTo(-5, 0); ctx.lineTo(-1.5, -5); ctx.closePath();
        ctx.fill(); ctx.stroke();
      } else {
        ctx.fillStyle = c.color || '#ff5a5a'; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(4.5, 0); ctx.lineTo(-3.2, 3.6); ctx.lineTo(-1.6, 0); ctx.lineTo(-3.2, -3.6); ctx.closePath();
        ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    }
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
    for (const Z of ZONES) { ctx.fillStyle = Z.col; ctx.globalAlpha = 0.85; ctx.fillText(Z.name, S / 2 - Z.lx * k, S / 2 - Z.lz * k + (Z.name === 'THE PIT' ? 54 : 0)); }
    ctx.globalAlpha = 1; ctx.font = '600 22px Rajdhani'; ctx.fillStyle = '#cfe8ff'; ctx.textAlign = 'left';
    ctx.fillText('▲ YOU   ■ blue = bridges/decks   ■ orange = ramps   ◆ purple = SKYFALL super weapon   (N / tap to close)', 18, S - 18);
  }
}
