// Hidden ?reel=<name> mode: staged highlight moments for trailers / social clips.
// Real game mechanics (normal cars, normal weapons, normal specials); only placement, timing, slow-mo and cameras are scripted.
// Only loaded when the URL has ?reel=..., so normal players never download or see it.
import * as THREE from 'three';
import { driverById, GOONS, BOSS } from './drivers.js?v=13';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = t => t * t * (3 - 2 * t);

class Reel {
  constructor(g, def) {
    this.g = g; this.def = def; this.t = 0; this.fired = new Set(); this.cars = {};
    this.cp = new THREE.Vector3(); this.cl = new THREE.Vector3(); this.cut = true; this.slowUntil = -1; this.kills = [];
  }
  begin() {
    const g = this.g, d = this.def;
    g.driverId = d.driver || 'reaper';
    g.setupMatch();
    if (!d.keepField) { for (const c of g.cars) if (!c.isPlayer) c.dispose(); g.cars = [g.player]; }
    g.player.scripted = !d.autopilot; g.diff = { ...g.diff, boss: d.boss ? g.diff.boss : 0 };
    // staged takes: the hero car shrugs off most damage so the planned moment always plays out (invisible; no UI)
    const P = g.player, dmg0 = P.damage.bind(P); P.damage = (a, ...rest) => dmg0(a * (d.armor ?? 0.25), ...rest);
    d.setup?.(this);
    g.start(); g.state = 'play'; g.countdown = 0; g.lastCount = 0; g.time = 12; // past the AI's opening grace period
    const ok = g.onKill.bind(g);
    g.onKill = (v, k) => { this.kills.push({ t: this.t, v, k }); if (d.slowmoOnKill && (!d.slowmoOnKill.who || d.slowmoOnKill.who(v, k))) this.slowmo(d.slowmoOnKill.scale ?? 0.3, d.slowmoOnKill.dur ?? 1.1, v); ok(v, k); };
    g.camOverride = (cam, dt) => this.camera(cam, dt);
  }
  slowmo(scale, dur, focus = null) { this.g.timeScale = scale; this.slowUntil = this.g.vclock + dur; this.focus = focus; this.focusT = this.t; }
  at(t, fn) { if (this.t >= t && !this.fired.has(t)) { this.fired.add(t); fn(); } }
  update(dt) {
    const g = this.g;
    this.t += dt;
    if (this.slowUntil > 0 && g.vclock >= this.slowUntil) { g.timeScale = 1; this.slowUntil = -1; }
    this.def.update?.(this, this.t, dt);
  }
  camera(cam, dt) {
    const w = this.def.camera?.(this, this.t, dt);
    if (!w) return false;
    const k = this.cut || w.cut ? 1 : 1 - Math.exp(-dt / Math.max(0.001, this.g.timeScale) * (w.k ?? 5));
    this.cp.lerp(w.pos, k); this.cl.lerp(w.look, w.cut || this.cut ? 1 : 1 - Math.exp(-dt / Math.max(0.001, this.g.timeScale) * (w.kl ?? 9)));
    this.cut = false;
    cam.position.copy(this.cp);
    const sh = this.g.fx.shake; if (sh > 0) { cam.position.x += (Math.random() - 0.5) * sh * 0.6; cam.position.y += (Math.random() - 0.5) * sh * 0.6; }
    cam.lookAt(this.cl);
    const fov = w.fov ?? 70;
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * (w.cut ? 1 : Math.min(1, dt * 3)); cam.updateProjectionMatrix(); this.g.fx.setScale(this.g.vh * this.g.pixelRatio / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2))); }
    this.g.vignette.uniforms.aberr.value = this.g.timeScale < 1 ? 0.04 : 0;
    return true;
  }
  // ---- staging helpers
  place(c, x, z, h, speed = 0) {
    const W = this.g.world; c.pos.set(x, W.floorAt(x, z, 1), z); c.heading = h; c.vel.set(Math.sin(h) * speed, 0, Math.cos(h) * speed);
    if (this.g.player === c) this.g.camHeading = h; c.syncVisual(0); return c;
  }
  goon(name, x, z, h, hp) { const e = GOONS.find(o => o.name === name); const c = this.g.spawnEnemy(e, { x, z }); this.place(c, x, z, h); if (hp) this.wound(c, hp); return this.cars[name] = c; }
  rival(id, x, z, h, hp) { const c = this.g.spawnDriver(driverById(id), { x, z }); this.place(c, x, z, h); if (hp) this.wound(c, hp); return this.cars[id] = c; }
  boss(x, z, h, hp) { const c = this.g.spawnEnemy(BOSS, { x, z }, 8.4); c.boss = true; this.g.boss = c; this.g.bossSpawned = true; this.place(c, x, z, h); if (hp) this.wound(c, hp); return this.cars.boss = c; }
  wound(c, hp) { c.hp = hp; c.updateDamageLook?.(); }
  drive(c, throttle, steer = 0, extra = {}) { c.scripted = true; Object.assign(c.input, { throttle, steer, mg: false, missile: false, special: false, turbo: false, handbrake: false }, extra); }
  steerTo(c, x, z, throttle = 1, extra = {}) { const diff = wrap(Math.atan2(x - c.pos.x, z - c.pos.z) - c.heading); this.drive(c, throttle, clamp(-diff * 2.4, -1, 1), extra); return diff; }
  special(c) { c.spCharge = 1; c.special = 'drv'; c.prevSpecial = false; c.input.special = true; }
  free(c) { c.scripted = false; }
  behind(c, dist, hgt, ahead = 6, side = 0) {
    const f = c.forward(new THREE.Vector3()), r = V(f.z, 0, -f.x);
    return { pos: c.pos.clone().addScaledVector(f, -dist).addScaledVector(r, side).setY(c.pos.y + hgt), look: c.pos.clone().addScaledVector(f, ahead).setY(c.pos.y + 1.2) };
  }
  shot(name) { if (this.shotName !== name) { this.shotName = name; this.cut = true; } }
  front(c, dist, hgt, side = 0, lookY = 0.9) { const f = c.forward(new THREE.Vector3()), r = V(f.z, 0, -f.x); return { pos: c.pos.clone().addScaledVector(f, dist).addScaledVector(r, side).setY(c.pos.y + hgt), look: c.pos.clone().setY(c.pos.y + lookY) }; }
  orbit(center, radius, hgt, a, lookY = 1) { return { pos: V(center.x + Math.sin(a) * radius, center.y + hgt, center.z + Math.cos(a) * radius), look: V(center.x, center.y + lookY, center.z) }; }
}

const alive = c => c && c.alive;
const REELS = {
  // REAPER: three wounded goons converge head-on, SCYTHE spin throws all three
  reaper: {
    driver: 'reaper', dur: 14,
    slowmoOnKill: { scale: 0.3, dur: 1.4 },
    setup(r) {
      r.place(r.g.player, 0, 40, 0, 14);
      r.goon('BADGE 13', -4.2, 235, Math.PI, 28); r.goon('NIGHTSHADE', 0, 237, Math.PI, 28); r.goon('RED SIREN', 4.2, 235, Math.PI, 28);
    },
    update(r, t) {
      const P = r.g.player, G = ['BADGE 13', 'NIGHTSHADE', 'RED SIREN'].map(n => r.cars[n]);
      if (!r.spun) {
        r.drive(P, 1, 0, { turbo: t > 2.2 });
        for (const c of G) if (alive(c)) r.steerTo(c, P.pos.x + (c.pos.x - P.pos.x) * 0.15, P.pos.z, 1, { mg: t > 1.5, turbo: t > 2 });
        for (const c of G) c.aimTarget = P;
        const near = Math.min(...G.map(c => c.pos.distanceTo(P.pos)));
        if (near < 6.5 || t > 8) { r.spun = t; r.special(P); r.slowmo(0.22, 1.8); }
      } else {
        r.drive(P, 0, 0, { handbrake: true });
        for (const c of G) if (alive(c)) r.drive(c, 0, 0);
      }
    },
    camera(r, t) {
      const P = r.g.player;
      if (!r.spun && t < 1.6) { r.shot('hero'); return { ...r.front(P, 9 - t * 1.5, 0.9, 2.5), k: 20, fov: 60 }; }
      if (!r.spun) { r.shot('chase'); return { ...r.behind(P, 8, 2.4, 14), k: 8, fov: 72 }; }
      r.shot('spin');
      const dt = t - r.spun;
      r.spinH ??= P.heading;
      return { ...r.orbit(P.pos, 15 - Math.min(3, dt * 1.5), 5 + dt * 1.2, r.spinH + Math.PI * 0.8 + dt * 0.9, 0.8), k: 3, fov: 70 };
    },
  },
  // WIDOW: chased by two trucks, drops three spider mines that crawl into them
  widow: {
    driver: 'widow', dur: 11,
    slowmoOnKill: { scale: 0.3, dur: 1.2 },
    setup(r) {
      r.place(r.g.player, 0, 70, 0, 22);
      r.goon('BOXCUTTER', -3, 56, 0, 30); r.goon('RUST BUCKET', 3.5, 50, 0, 30);
      r.cars.BOXCUTTER.vel.set(0, 0, 23); r.cars['RUST BUCKET'].vel.set(0, 0, 23);
    },
    update(r, t) {
      const P = r.g.player, G = [r.cars.BOXCUTTER, r.cars['RUST BUCKET']];
      const done = G.every(c => !alive(c));
      r.doneT ??= done ? t : undefined;
      r.drive(P, r.doneT ? 0 : t < 2.4 ? 0.8 : 0.6, 0, { handbrake: !!r.doneT });
      r.at(2.4, () => r.special(P));
      for (const c of G) if (alive(c)) { r.steerTo(c, P.pos.x + (c === G[0] ? -2.5 : 2.5), P.pos.z, 1, { mg: t > 0.6 }); c.aimTarget = P; }
    },
    camera(r, t) {
      const P = r.g.player, f = P.forward(V(0, 0, 0)), rt = V(f.z, 0, -f.x);
      if (t < 2.2) { r.shot('side'); return { pos: P.pos.clone().addScaledVector(rt, -10).addScaledVector(f, 5).setY(P.pos.y + 2.2), look: P.pos.clone().addScaledVector(f, -7).setY(P.pos.y + 1), k: 12, fov: 64 }; }
      if (r.doneT && t - r.doneT > 0.6) { r.shot('after'); r.wreckAt ||= r.cars.BOXCUTTER.pos.clone().lerp(r.cars['RUST BUCKET'].pos, 0.5); const dt = t - r.doneT; return { ...r.orbit(r.wreckAt, 16, 6 + dt, Math.PI * 0.2 + dt * 0.35, 0.5), k: 2, fov: 68 }; }
      r.shot('rear'); return { pos: P.pos.clone().addScaledVector(f, 11).setY(P.pos.y + 5.2), look: P.pos.clone().addScaledVector(f, -12).setY(P.pos.y), k: 8, kl: 8, fov: 70 };
    },
  },
  // HUSH: a missile locks on, GHOST cloak breaks the lock, she slips past and ambushes from behind
  hush: {
    driver: 'hush', dur: 12,
    slowmoOnKill: { scale: 0.3, dur: 1.3 },
    setup(r) {
      r.place(r.g.player, 0, 40, 0, 16);
      r.goon('BADGE 13', -3, 115, Math.PI, 60); r.goon('BULLDOZER', 4, 123, Math.PI, 55);
    },
    update(r, t) {
      const P = r.g.player, A = r.cars['BADGE 13'], B = r.cars.BULLDOZER, gh = P.ghostT > 0;
      for (const c of [A, B]) if (alive(c)) { c.aimTarget = gh ? null : P; if (!r.amb) r.drive(c, 0.32, 0, { mg: !gh && t < 0.95 }); else r.steerTo(c, P.pos.x, P.pos.z, 0.5, { mg: true }); }
      r.at(0.5, () => { if (alive(A)) A.fireMissile(P); });
      r.at(0.95, () => r.special(P));
      if (!r.amb) {
        const lead = Math.max(A.pos.z, B.pos.z);
        if (t < 0.85) r.drive(P, 0.8, 0);
        else if (P.pos.z < lead + 10 && !r.passed) r.steerTo(P, 13, P.pos.z + 18, 1);
        else { r.passed = true; const wp = V(0, 0, Math.min(A.pos.z, B.pos.z) + 16); const d = r.steerTo(P, wp.x, wp.z, 0.8, { handbrake: false }); if (P.ghostT <= 0.2 && Math.abs(d) < 0.5) r.amb = t; }
      } else {
        const tgt = alive(A) ? A : alive(B) ? B : null;
        if (tgt) { r.steerTo(P, tgt.pos.x, tgt.pos.z, 0.5, { mg: true }); P.aimTarget = tgt; for (const k of [0.1, 0.8, 1.6, 2.4, 3.2]) r.at(r.amb + k, () => P.fireMissile(tgt)); }
        else r.drive(P, 0, 0, { handbrake: true });
      }
    },
    camera(r, t) {
      const P = r.g.player, A = r.cars['BADGE 13'];
      if (t < 0.95) { r.shot('chase'); return { ...r.behind(P, 9, 3, 20), k: 8, fov: 70 }; }
      if (!r.amb) { r.shot('enemy'); const af = A.forward(V(0, 0, 0)); return { pos: A.pos.clone().addScaledVector(af, -7).add(V(-2.5, 3.2, 0)), look: P.pos.clone().setY(P.pos.y + 1), k: 6, kl: 5, fov: 66 }; }
      r.shot('amb'); return { ...r.behind(P, 8.5, 3, 12, 1.5), k: 6, fov: 70 };
    },
  },
  // MOTHER MERCY: LAST RITES flaming charge through a three-car roadblock
  mercy: {
    driver: 'mercy', dur: 11,
    slowmoOnKill: { scale: 0.3, dur: 1.2 },
    setup(r) {
      r.place(r.g.player, 0, 40, 0, 8);
      r.goon('RED SIREN', 0.6, 118, Math.PI * 0.6, 34); r.goon('BOXCUTTER', -0.8, 134, Math.PI * 1.35, 34); r.goon('BADGE 13', 0.8, 150, Math.PI * 0.7, 34);
    },
    update(r, t) {
      const P = r.g.player, G = ['BOXCUTTER', 'RED SIREN', 'BADGE 13'].map(n => r.cars[n]);
      for (const c of G) if (alive(c) && c.mode === 'drive' && !r.hit) { r.drive(c, 0, 0, { mg: t > 0.6, handbrake: true }); c.aimTarget = P; } else if (alive(c)) r.drive(c, 0, 0);
      if (!r.rites && P.pos.z > 88) { r.rites = t; r.special(P); r.slowmo(0.35, 0.9); }
      if (r.rites && !r.hit && Math.min(...G.map(c => c.pos.distanceTo(P.pos))) < 5) r.hit = t;
      const stop = r.hit && t - r.hit > 2.2;
      r.steerTo(P, 0, P.pos.z + 30, stop ? 0 : 1, { turbo: t > 1, handbrake: stop });
    },
    camera(r, t) {
      const P = r.g.player, f = P.forward(V(0, 0, 0)), rt = V(f.z, 0, -f.x);
      if (t < 1.8) { r.shot('hero'); return { ...r.front(P, 11 - t * 2, 0.7, -2, 1.2), k: 20, fov: 58 }; }
      const G = ['BOXCUTTER', 'RED SIREN', 'BADGE 13'].map(n => r.cars[n]);
      if (G.some(alive) || !r.lastK) { if (!G.some(alive)) r.lastK = t; r.shot('side'); return { pos: P.pos.clone().addScaledVector(rt, 10).addScaledVector(f, 6).setY(P.pos.y + 2), look: P.pos.clone().addScaledVector(f, 5).setY(P.pos.y + 1.2), k: 10, fov: 68 }; }
      r.shot('after'); const dt = t - r.lastK; r.oa ??= Math.atan2(r.g.camera.position.x - P.pos.x, r.g.camera.position.z - P.pos.z);
      return { ...r.orbit(P.pos, 14, 4 + dt * 0.8, r.oa + dt * 0.5, 1.2), k: 3, fov: 68 };
    },
  },
  // MARROW: BONE MORTAR lobbed over a container wall onto three campers on the far side
  marrow: {
    driver: 'marrow', dur: 10,
    slowmoOnKill: { scale: 0.3, dur: 1.2 },
    setup(r) {
      r.place(r.g.player, 112, 150, 0, 0);
      r.goon('BADGE 13', 107, 204, 0.4, 17); r.goon('NIGHTSHADE', 112, 205, -0.3, 17); r.goon('RUST BUCKET', 109.5, 209.5, 2.8, 17);
    },
    update(r, t) {
      const P = r.g.player, G = ['BADGE 13', 'NIGHTSHADE', 'RUST BUCKET'].map(n => r.cars[n]);
      for (const c of G) if (alive(c) && c.mode === 'drive') r.drive(c, 0, 0, { handbrake: true });
      r.drive(P, t < 0.9 ? 0.35 : 0, 0, { handbrake: t > 0.9 });
      P.aimTarget = r.cars.NIGHTSHADE;
      r.at(1.3, () => { r.special(P); });
      if (!r.shell) r.shell = r.g.weapons.missiles.find(m => m.lob && m.owner === P) || null;
    },
    camera(r, t) {
      const P = r.g.player, m = r.shell;
      if (t < 1.35 || !m) { r.shot('behind'); return { pos: V(P.pos.x + 3, P.pos.y + 2.6, P.pos.z - 9), look: V(P.pos.x - 1, 2.6, 181), k: 10, fov: 66 }; }
      if (m.age < m.life - 3 - 0.85 && r.g.weapons.missiles.includes(m)) { r.shot('shell'); r.lastShell = m.p.clone(); return { pos: m.p.clone().add(V(9, 2.5, -7)), look: m.p.clone(), k: 7, kl: 30, fov: 66 }; }
      r.shot('impact'); return { pos: V(84, 17, 236), look: V(109, 1, 206), k: 1.2, fov: 62 };
    },
  },
  // JUGGERNAUT: the boss's last stand against REAPER (REAPER on autopilot; boss on its normal AI)
  boss: {
    driver: 'reaper', dur: 16, armor: 0.3,
    slowmoOnKill: { scale: 0.25, dur: 2.0, who: v => v.boss },
    setup(r) {
      r.g.player.scripted = false;
      r.place(r.g.player, 0, 70, 0, 10);
      r.boss(0, 150, Math.PI, 300);
      r.g.player.spCharge = 1;
    },
    camera(r, t) {
      const P = r.g.player, B = r.cars.boss;
      if (t < 2.2) { r.shot('boss'); return { ...r.front(B, 16 - t * 2, 1.0, 3, 2.2), k: 20, fov: 56 }; }
      if (alive(B)) { r.shot('two'); const mid = P.pos.clone().lerp(B.pos, 0.35); const f = B.pos.clone().sub(P.pos).setY(0).normalize(); return { pos: P.pos.clone().addScaledVector(f, -11).setY(P.pos.y + 4.5), look: mid.setY(1.5), k: 5, fov: 72 }; }
      r.shot('dead'); r.deadAt ??= t; const dt = t - r.deadAt;
      return { ...r.orbit(B.pos, 17, 5 + dt * 0.8, (r.deadA ??= Math.atan2(r.g.camera.position.x - B.pos.x, r.g.camera.position.z - B.pos.z)) + dt * 0.45, 1.5), k: 2, fov: 70 };
    },
  },
  // city flyover with the full match already raging below (player on autopilot)
  flyover: {
    driver: 'marrow', dur: 14, keepField: true, autopilot: true, armor: 1,
    setup(r) {
      const pts = [[42, 6, -75], [12, 11, -14], [-70, 13, 30], [-99.5, 12, 70], [-99.5, 15, 150], [-99.5, 40, 215], [-40, 120, 250], [40, 175, 240]];
      const looks = [[0, 5, 0], [-50, 8, 60], [-99.5, 8, 110], [-99.5, 9, 160], [-110, 10, 250], [-80, 5, 120], [0, 0, 40], [20, 0, -40]];
      r.curve = new THREE.CatmullRomCurve3(pts.map(p => V(...p)), false, 'centripetal');
      r.lcurve = new THREE.CatmullRomCurve3(looks.map(p => V(...p)), false, 'centripetal');
    },
    camera(r, t) {
      const u = Math.min(1, t / 14), e = u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u);
      const s = 0.15 * u + 0.85 * e;
      return { pos: r.curve.getPoint(s), look: r.lcurve.getPoint(s), cut: true, fov: 72 };
    },
  },
};

export function makeReel(name, g) { const d = REELS[name]; return d ? new Reel(g, d) : null; }
export const REEL_NAMES = Object.keys(REELS);
