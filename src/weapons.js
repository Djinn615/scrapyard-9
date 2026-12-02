import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as T from './textures.js?v=16';

const BULLET_SPEED = 170;

export class Weapons {
  constructor(game) {
    this.game = game; this.bullets = []; this.missiles = [];
    const cap = 400;
    const geo = new THREE.BoxGeometry(0.09, 0.09, 1); geo.translate(0, 0, -0.5);
    this.tracers = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff }), cap);
    this.tracers.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    this.tracers.frustumCulled = false; this.tracers.count = 0;
    game.scene.add(this.tracers);
    this.cap = cap;
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(); this._z = new THREE.Vector3(0, 0, 1);
    this._a = new THREE.Vector3(); this._b = new THREE.Vector3(); this._c = new THREE.Vector3(); this._d = new THREE.Vector3();
    this.colP = new THREE.Color(5, 3.6, 1.2); this.colE = new THREE.Color(5, 0.8, 0.5);
    // missile template
    const tpl = new THREE.Group();
    const bodyG = new THREE.CylinderGeometry(0.1, 0.1, 1.0, 10); bodyG.rotateX(Math.PI / 2);
    const noseG = new THREE.ConeGeometry(0.1, 0.3, 10); noseG.rotateX(Math.PI / 2); noseG.translate(0, 0, 0.65);
    const finG = new THREE.BoxGeometry(0.5, 0.02, 0.22); finG.translate(0, 0, -0.4);
    const white = new THREE.MeshStandardMaterial({ color: 0xd8d8d8, metalness: 0.6, roughness: 0.3 });
    const red = new THREE.MeshStandardMaterial({ color: 0xb01818, metalness: 0.4, roughness: 0.4 });
    tpl.add(new THREE.Mesh(bodyG, white), new THREE.Mesh(noseG, red));
    const f1 = new THREE.Mesh(finG, red), f2 = new THREE.Mesh(finG, red); f2.rotation.z = Math.PI / 2; tpl.add(f1, f2);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.softDot(), color: new THREE.Color(6, 2.5, 0.6), blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.position.z = -0.6; glow.scale.setScalar(1.4); tpl.add(glow);
    this.missileTpl = tpl;
    this.pool = [];
    // mine template
    const mt = new THREE.Group();
    const mBody = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 0.22, 16), new THREE.MeshStandardMaterial({ color: 0x2a2c30, metalness: 0.8, roughness: 0.4 }));
    mBody.position.y = 0.11; mBody.castShadow = true;
    const mTop = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 0.12, 12), new THREE.MeshStandardMaterial({ color: 0x8a1010, metalness: 0.5, roughness: 0.4 }));
    mTop.position.y = 0.27;
    const mLight = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.softDot(), color: new THREE.Color(6, 0.3, 0.2), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    mLight.position.y = 0.42; mLight.scale.setScalar(0.9); mLight.name = 'light';
    mt.add(mBody, mTop, mLight);
    this.mineTpl = mt; this.mines = []; this.minePool = [];
  }

  mine(p, owner, seek = false) {
    const g = this.game;
    if (this.mines.length >= 24) this.detonate(this.mines[0], null);
    const mesh = this.minePool.pop() || this.mineTpl.clone();
    const y = g.world.floorAt(p.x, p.z, p.y + 0.5);
    mesh.position.set(p.x, y, p.z); mesh.visible = true; g.scene.add(mesh);
    const light = mesh.getObjectByName('light'); light.material = light.material.clone(); light.material.color.set(seek ? new THREE.Color(4, 0.4, 6) : new THREE.Color(6, 0.3, 0.2));
    this.mines.push({ p: new THREE.Vector3(p.x, y, p.z), owner, age: 0, armed: false, mesh, light, seek });
    g.audio.play('mine', owner.isPlayer ? 0.8 : g.volAt(p));
  }
  detonate(m, victim) {
    const g = this.game, i = this.mines.indexOf(m);
    if (i >= 0) this.mines.splice(i, 1);
    m.mesh.visible = false; g.scene.remove(m.mesh); this.minePool.push(m.mesh);
    const c = this._a.copy(m.p); c.y += 0.5;
    g.fx.explosion(c, 0.85, g.camera.position); g.props?.blastProps(c, 4, m.owner);
    g.audio.play('boom', g.volAt(c) * 0.8);
    for (const car of g.cars) {
      const d = car.center(this._c).distanceTo(c);
      if (d > 6.5) continue;
      const k = car === victim ? 1 : Math.max(0, 1 - d / 6.5);
      if (car.alive) car.damage((car === victim ? 34 : 24 * k), m.owner, this._b.copy(car.pos).setY(car.pos.y + 0.2), 0.3 * k, m.seek ? 'special' : 'mine');
      const push = this._d.copy(car.pos).sub(c); push.y = 0; if (push.lengthSq() < 0.01) push.set(Math.random() - 0.5, 0, Math.random() - 0.5); push.normalize();
      car.vel.addScaledVector(push, 5 * k / car.stats.mass);
      // big pop from underneath: mines are what flip cars
      const axis = this._b.set(push.z, 0, -push.x);
      car.launch((car === victim ? 12 : 8 * k) / Math.sqrt(car.stats.mass), (car === victim ? 6 : 4 * k) / car.stats.mass, axis);
      if (car.isPlayer) g.fx.shake = Math.max(g.fx.shake, 0.5 + 0.4 * k);
    }
  }
  flame(car, dt) {
    const g = this.game;
    car.fuel = Math.max(0, car.fuel - dt * 20);
    const fm = car.model.flameMuzzle;
    const p = car.body.localToWorld(this._a.copy(fm).setY(fm.y - car.ch));
    const dir = car.muzzleDir(this._b);
    const n = g.fx.q > 0.7 ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const sp = 20 + Math.random() * 8;
      g.fx.add.spawn(p.x, p.y, p.z, dir.x * sp + car.vel.x + (Math.random() - 0.5) * 3, dir.y * sp + (Math.random() - 0.2) * 2.5, dir.z * sp + car.vel.z + (Math.random() - 0.5) * 3,
        0.45 + Math.random() * 0.2, 0.5, 3.2, [2.6, 1.1, 0.25, 0.85], [0.7, 0.1, 0.02, 0], 1.8, -2, (Math.random() - 0.5) * 4);
    }
    if (Math.random() < 0.3) g.fx.smoke.spawn(p.x + dir.x * 10, p.y + 1, p.z + dir.z * 10, dir.x * 5, 2, dir.z * 5, 1.2, 1.5, 4, [0.15, 0.13, 0.12, 0.4], [0.05, 0.05, 0.05, 0], 1, -0.5);
    g.audio.flame(car.isPlayer ? 1 : g.volAt(car.pos) * 0.7);
    for (const c of g.cars) {
      if (c === car || !c.alive) continue;
      const cc = c.center(this._c), to = this._d.copy(cc).sub(p), d = to.length();
      if (d > 14) continue;
      to.divideScalar(d);
      if (to.dot(dir) < 0.92 && d > 3) continue;
      if (!g.world.segmentClear(p, cc, 2)) continue;
      c.damage(30 * dt, car, Math.random() < 0.05 ? cc : null, 0.05, 'flame');
      c.burning = Math.max(c.burning, 2.5); c.burnBy = car;
    }
  }

  // REAPER's SCYTHE: blade ring around the car
  scythe(car) {
    const g = this.game, c0 = car.center(this._a).clone(), R = 10;
    for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2; g.fx.add.spawn(c0.x, c0.y, c0.z, Math.sin(a) * 26, 1, Math.cos(a) * 26, 0.35, 0.6, 1.6, [5, 4.6, 4.2, 1], [1.5, 0.2, 0.2, 0], 2, 0); }
    g.fx.scytheRing?.(c0, R, car.color);
    g.fx.sparks(c0, 30); g.fx.flash(c0, 3, 0xffe0e0, 0.25); g.audio.play('crash', car.isPlayer ? 1 : g.volAt(c0)); g.audio.play('turbo', car.isPlayer ? 0.6 : g.volAt(c0) * 0.5);
    g.props?.blastProps(c0, R * 0.7, car);
    for (const c of g.cars) {
      if (c === car || !c.alive) continue;
      const cc = c.center(this._c), d = cc.distanceTo(c0); if (d > R) continue;
      const k = 1 - d / R * 0.6;
      c.damage(48 * k, car, cc, 0.3, 'special');
      const push = this._d.copy(cc).sub(c0); push.y = 0; if (push.lengthSq() < 1e-4) push.set(1, 0, 0); push.normalize();
      c.vel.addScaledVector(push, 14 * k / c.stats.mass); c.launch(7 * k / Math.sqrt(c.stats.mass), 5 * k / c.stats.mass, this._b.set(push.z, 0, -push.x));
    }
  }
  bullet(p, dir, owner, dmg) {
    if (this.bullets.length >= this.cap) this.bullets.shift();
    const v = dir.clone().multiplyScalar(BULLET_SPEED);
    v.x += owner.vel.x; v.z += owner.vel.z;
    this.bullets.push({ p: p.clone(), v, life: 0.9, owner, dmg, age: 0 });
  }

  mortar(p, owner, target) {
    const mesh = this.missileTpl.clone(); mesh.scale.setScalar(1.8);
    mesh.children[0].material = mesh.children[0].material.clone(); mesh.children[0].material.color.set(0xe9e2cc);
    mesh.visible = true; this.game.scene.add(mesh);
    const f = owner.forward(this._a);
    let tx, tz; if (target) { const d0 = Math.hypot(target.pos.x - p.x, target.pos.z - p.z), T0 = 1.4 + d0 / 60; tx = target.pos.x + target.vel.x * T0 * 0.8; tz = target.pos.z + target.vel.z * T0 * 0.8; } else { tx = p.x + f.x * 45; tz = p.z + f.z * 45; }
    const dx = tx - p.x, dz = tz - p.z, d = Math.max(8, Math.min(110, Math.hypot(dx, dz))), T = 1.4 + d / 60, G = 22;
    const v = new THREE.Vector3(dx / Math.hypot(dx, dz || 1e-3) * d / T, G * T / 2, dz / Math.hypot(dx, dz || 1e-3) * d / T);
    // Glowing ground target ring at predicted impact spot
    this._mortarRingGeo ||= (() => { const g = new THREE.RingGeometry(4.2, 5.2, 32); g.rotateX(-Math.PI / 2); return g; })();
    const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.9, 1.1), transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(this._mortarRingGeo, ringMat);
    const fy = this.game.world.floorAt(tx, tz, 40);
    ring.position.set(tx, fy + 0.08, tz); ring.userData.noShadow = true; ring.renderOrder = 3;
    this.game.scene.add(ring);
    const m = { p: p.clone(), v, dir: v.clone().normalize(), speed: 0, life: T + 3, owner, target, dmg: 70, mesh, ring, age: 0, sup: false, lob: true, G, R: 11 };
    this.missiles.push(m);
  }
  missile(p, dir, owner, target, dmg, sup = false) {
    let mesh = sup ? null : this.pool.pop();
    if (!mesh) mesh = this.missileTpl.clone();
    if (sup) { mesh.scale.setScalar(2.4); mesh.children[3].material = mesh.children[3].material.clone(); mesh.children[3].material.color.setRGB(3, 1.2, 6); }
    mesh.visible = true; this.game.scene.add(mesh);
    const m = { p: p.clone(), dir: dir.clone(), speed: (sup ? 16 : 26) + Math.hypot(owner.vel.x, owner.vel.z), life: sup ? 8 : 4.5, owner, target, dmg, mesh, age: 0, sup };
    mesh.position.copy(m.p); mesh.lookAt(this._a.copy(m.p).add(m.dir));
    this.missiles.push(m);
  }

  // closest point on segment ab to c, returns squared distance and t
  _segDist(a, b, c) {
    const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
    const l2 = abx * abx + aby * aby + abz * abz || 1e-6;
    let t = ((c.x - a.x) * abx + (c.y - a.y) * aby + (c.z - a.z) * abz) / l2;
    t = Math.max(0, Math.min(1, t));
    const dx = a.x + abx * t - c.x, dy = a.y + aby * t - c.y, dz = a.z + abz * t - c.z;
    return [dx * dx + dy * dy + dz * dz, t];
  }

  update(dt) {
    const g = this.game, W = g.world, cars = g.cars;
    let n = 0;
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.life -= dt; b.age += dt;
      const a = this._a.copy(b.p);
      const e = this._b.copy(b.p).addScaledVector(b.v, dt);
      let hitT = 2, hitCar = null;
      for (const c of cars) {
        if (c === b.owner) continue;
        const cc = c.center(this._c);
        const [d2, t] = this._segDist(a, e, cc);
        const r = c.radius + 0.15;
        if (d2 < r * r && t < hitT) { hitT = t; hitCar = c; }
      }
      const steps = 4;
      for (let k = 1; k <= steps; k++) {
        const t = k / steps; if (t >= hitT) break;
        if (W.solidAt(a.x + (e.x - a.x) * t, a.y + (e.y - a.y) * t, a.z + (e.z - a.z) * t)) { hitT = t; hitCar = null; break; }
      }
      if (hitT > 1 && g.props && g.props.hitPoint(e, b.dmg, b.owner)) { hitT = 1; hitCar = null; }
      if (hitT <= 1) {
        const hp = this._d.copy(a).lerp(e, hitT);
        if (hitCar) {
          if (hitCar.alive) hitCar.damage(b.dmg, b.owner, hp, Math.random() < 0.12 ? 0.06 : 0, 'mg');
          g.fx.sparks(hp, 5, b.owner.isPlayer ? [5, 3.5, 1.4, 1] : [5, 1, 0.6, 1]);
          if (b.owner.isPlayer || hitCar.isPlayer) g.audio.play('hit', 0.7);
        } else g.fx.dust(hp);
        this.bullets.splice(i, 1); continue;
      }
      b.p.copy(e);
      if (b.life <= 0) { this.bullets.splice(i, 1); continue; }
      // tracer
      const len = Math.min(4, b.age * BULLET_SPEED);
      this._q.setFromUnitVectors(this._z, this._c.copy(b.v).normalize());
      this._m.compose(b.p, this._q, this._s.set(1, 1, len));
      this.tracers.setMatrixAt(n, this._m);
      this.tracers.setColorAt(n, b.owner.isPlayer ? this.colP : this.colE);
      n++;
    }
    this.tracers.count = n;
    this.tracers.instanceMatrix.needsUpdate = true;
    if (this.tracers.instanceColor) this.tracers.instanceColor.needsUpdate = true;

    for (let i = this.mines.length - 1; i >= 0; i--) {
      const m = this.mines[i];
      m.age += dt;
      if (!m.armed && m.age > 0.8) m.armed = true;
      m.light.material.opacity = m.armed ? (Math.floor(m.age * 4) % 2 ? 1 : 0.2) : 0.4;
      if (m.age > 45) { this.detonate(m, null); continue; }
      if (!m.armed) continue;
      if (m.seek && m.age < 14) { // spider mine: crawl towards the nearest enemy car
        let tc = null, bd = 32;
        for (const c of cars) { if (!c.alive || c === m.owner || c.ghostT > 0) continue; const d = Math.hypot(c.pos.x - m.p.x, c.pos.z - m.p.z); if (d < bd && Math.abs(c.pos.y - m.p.y) < 3) { bd = d; tc = c; } }
        if (tc) { const sp = 8 * dt / bd, nx = m.p.x + (tc.pos.x - m.p.x) * sp, nz = m.p.z + (tc.pos.z - m.p.z) * sp;
          if (W.heightAt(nx, nz, m.p.y) < m.p.y + 0.6) { m.p.x = nx; m.p.z = nz; m.p.y = W.floorAt(nx, nz, m.p.y + 0.5); m.mesh.position.copy(m.p); m.mesh.rotation.y += dt * 9; } }
      }
      for (const c of cars) {
        if (!c.alive || (c === m.owner && m.age < 2.5)) continue;
        if (Math.hypot(c.pos.x - m.p.x, c.pos.z - m.p.z) < c.radius + 0.9 && Math.abs(c.pos.y - m.p.y) < 2) { this.detonate(m, c); break; }
      }
    }
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.life -= dt; m.age += dt;
      if (m.target && (!m.target.alive || m.target.ghostT > 0)) m.target = null;
      if (m.lob) { // ballistic shell: gravity, slight steering towards the target, ignores walls on the way up
        m.v.y -= m.G * dt;
        if (m.target && m.v.y < 0) { // gentle terminal guidance on the way down
          const tl = Math.max(0.3, (m.p.y - m.target.pos.y) / Math.max(4, -m.v.y)), wx = (m.target.pos.x - m.p.x) / tl, wz = (m.target.pos.z - m.p.z) / tl;
          m.v.x += (wx - m.v.x) * Math.min(1, dt * 2.5); m.v.z += (wz - m.v.z) * Math.min(1, dt * 2.5);
          if (m.ring) { m.ring.position.x += (m.target.pos.x - m.ring.position.x) * Math.min(1, dt * 3); m.ring.position.z += (m.target.pos.z - m.ring.position.z) * Math.min(1, dt * 3); }
        }
        if (m.ring) { const pulse = 0.88 + Math.sin(m.age * 16) * 0.14; m.ring.scale.setScalar(pulse); }
        m.p.addScaledVector(m.v, dt); m.dir.copy(m.v).normalize();
        m.mesh.position.copy(m.p); m.mesh.lookAt(this._b.copy(m.p).add(m.dir)); g.fx.trail(this._b.copy(m.p).addScaledVector(m.dir, -1.2), m.dir);
        let hit = null; for (const c of cars) { if (c !== m.owner && c.alive && c.center(this._c).distanceTo(m.p) < c.radius + 1) { hit = c; break; } }
        if (hit || (m.v.y < 0 && (W.solidAt(m.p.x, m.p.y, m.p.z) || m.p.y < W.floorAt(m.p.x, m.p.z, m.p.y + 1) + 0.3)) || m.life <= 0) { this.explode(m, hit); this.missiles.splice(i, 1); }
        continue;
      }
      if (!m.target && m.age > 0.15) m.target = this.findTarget(m.p, m.dir, m.owner, 0.85, 90);
      if (m.target) {
        const want = m.target.center(this._c).addScaledVector(m.target.vel, 0.12).sub(m.p).normalize();
        const ang = Math.acos(Math.max(-1, Math.min(1, want.dot(m.dir))));
        const maxA = (m.age < 0.25 ? 1.2 : m.sup ? 4 : 3.2) * dt;
        if (ang > 1e-4) m.dir.lerp(want, Math.min(1, maxA / ang)).normalize();
      } else m.dir.y -= 0.02 * dt;
      m.speed = Math.min(m.sup ? 50 : 72, m.speed + (m.sup ? 30 : 70) * dt);
      const prev = this._a.copy(m.p);
      m.p.addScaledVector(m.dir, m.speed * dt);
      m.mesh.position.copy(m.p); m.mesh.lookAt(this._b.copy(m.p).add(m.dir));
      g.fx.trail(this._b.copy(m.p).addScaledVector(m.dir, m.sup ? -1.6 : -0.7), m.dir); if (m.sup) g.fx.trail(this._b.copy(m.p).addScaledVector(m.dir, -2.2), m.dir);
      let hit = null, boom = false;
      for (const c of cars) {
        if (c === m.owner && m.age < 0.6) continue;
        const [d2] = this._segDist(prev, m.p, c.center(this._c));
        const r = c.radius + (m.sup ? 1.2 : 0.5);
        if (d2 < r * r) { hit = c; boom = true; break; }
      }
      if (!boom && (W.solidAt(m.p.x, m.p.y, m.p.z) || m.life <= 0)) boom = true;
      if (boom) { this.explode(m, hit); this.missiles.splice(i, 1); }
    }
  }

  findTargetInfo(p, dir, owner, minDot, range) {
    const W = this.game.world;
    const from = this._a.set(p.x, p.y + 1.2, p.z);
    const fdir = this._b.set(dir.x, 0, dir.z).normalize();
    let bestClear = null, bsClear = -Infinity, dotClear = 0;
    let bestBlk = null, bsBlk = -Infinity, dotBlk = 0;
    for (const c of this.game.cars) {
      if (c === owner || !c.alive || c.ghostT > 0) continue;
      const d = this._d.copy(c.pos).sub(p); d.y = 0;
      const dist = d.length(); if (dist > range || dist < 2) continue;
      d.divideScalar(dist);
      const dd = fdir.dot(d);
      if (dd < minDot) continue;
      const score = dd * 2 - dist / range;
      const clear = W.segmentClear(from, c.center(this._c), 2.5);
      if (clear) { if (score > bsClear) { bsClear = score; bestClear = c; dotClear = dd; } }
      else { if (score > bsBlk) { bsBlk = score; bestBlk = c; dotBlk = dd; } }
    }
    if (bestClear) return { target: bestClear, blocked: false, dot: dotClear };
    return { target: bestBlk, blocked: !!bestBlk, dot: dotBlk };
  }
  findTarget(p, dir, owner, minDot, range) {
    return this.findTargetInfo(p, dir, owner, minDot, range).target;
  }

  explode(m, hitCar) {
    const g = this.game;
    m.mesh.visible = false; g.scene.remove(m.mesh); if (!m.sup) this.pool.push(m.mesh);
    if (m.ring) { g.scene.remove(m.ring); m.ring.material.dispose(); m.ring = null; }
    if (m.lob) { g.fx.explosion(m.p, 1.6, g.camera.position); g.audio.play('boom', Math.min(1, g.volAt(m.p) * 1.6)); }
    else if (m.sup) { g.fx.explosion(m.p, 2.0, g.camera.position); g.fx.explosion(this._a.copy(m.p).add(this._b.set(2, 1.5, -2)), 1.2, g.camera.position); g.audio.play('boom', Math.min(1, g.volAt(m.p) * 2)); }
    else if (hitCar) g.fx.explosion(m.p, 0.75, g.camera.position); else g.fx.smallBoom(m.p);
    if (!m.sup) g.audio.play(hitCar ? 'boom' : 'smallboom', g.volAt(m.p) * (hitCar ? 0.7 : 1));
    g.props?.blastProps(m.p, m.R ? m.R * 0.8 : m.sup ? 14 : 4.5, m.owner);
    const R = m.R || (m.sup ? 16 : 7);
    const src = m.lob ? 'special' : 'missile';
    for (const c of g.cars) {
      const cc = c.center(this._c);
      const d = cc.distanceTo(m.p);
      if (d > R && c !== hitCar) continue;
      const k = c === hitCar ? 1 : Math.max(0, 1 - d / R);
      let dmg = c === hitCar ? m.dmg : m.dmg * (m.sup || m.lob ? 0.7 : 0.55) * k;
      if (c === m.owner) dmg *= 0.3;
      if (c.alive) c.damage(dmg, m.owner, m.p, c === hitCar ? 0.28 : 0.12 * k, src);
      const push = this._d.copy(cc).sub(m.p); push.y = 0;
      if (push.lengthSq() < 1e-4) push.copy(m.dir); push.y = 0; push.normalize();
      const sm = m.sup ? 2 : m.lob ? 1.5 : 1;
      const f = (c === hitCar ? 8 : 6 * k) * sm / c.stats.mass;
      c.vel.addScaledVector(push, f);
      c.launch((c === hitCar ? 6 : 4 * k) * sm / c.stats.mass, (c === hitCar ? 3.2 : 2 * k) * sm / c.stats.mass, this._b.set(push.z, 0, -push.x));
      if (c.isPlayer) g.fx.shake = Math.max(g.fx.shake, 0.6 * k + (c === hitCar ? 0.4 : 0));
    }
  }

  reset() {
    this.bullets.length = 0; this.tracers.count = 0;
    for (const m of this.missiles) {
      m.mesh.visible = false; this.game.scene.remove(m.mesh); this.pool.push(m.mesh);
      if (m.ring) { this.game.scene.remove(m.ring); m.ring.material.dispose(); m.ring = null; }
    }
    this.missiles.length = 0;
    for (const m of this.mines) { m.mesh.visible = false; this.game.scene.remove(m.mesh); this.minePool.push(m.mesh); }
    this.mines.length = 0;
  }
}

export class Pickups {
  constructor(game) {
    this.game = game; this.items = [];
    const cols = { health: 0x2bff88, missile: 0xff8a1f, ammo: 0xffd22b, turbo: 0x33c8ff, mine: 0xff3a5a, flame: 0xff6a00, super: 0xc49bff };
    this.cols = cols;
    const mats = {};
    const crateG = new RoundedBoxGeometry(1.4, 1.4, 1.4, 3, 0.18);
    const beamG = new THREE.CylinderGeometry(0.55, 1.05, 5.5, 20, 1, true); beamG.translate(0, 2.75, 0);
    const beamFade = T.searchlightBeamTex();
    const ringG = new THREE.RingGeometry(1.2, 1.6, 40); ringG.rotateX(-Math.PI / 2);
    for (const k of Object.keys(cols)) {
      const icon = T.iconTexture(k);
      mats[k] = {
        crate: new THREE.MeshStandardMaterial({ map: icon, emissiveMap: icon, emissive: 0xffffff, emissiveIntensity: 1.45, roughness: 0.35, metalness: 0.5 }),
        beam: new THREE.MeshBasicMaterial({ map: beamFade, color: new THREE.Color(cols[k]).multiplyScalar(1.3), transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
        ring: new THREE.MeshBasicMaterial({ color: new THREE.Color(cols[k]).multiplyScalar(2.2), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
      };
    }
    // beams + rings for every pickup are two instanced draws in total (phone draw-call budget)
    const N = game.world.pickupSpots.length;
    const inst = (geo, opacity, map = null) => { const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ map, color: 0xffffff, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), N); m.frustumCulled = false; game.scene.add(m); return m; };
    this.beams = inst(beamG, 0.16, beamFade); this.rings = inst(ringG, 0.85);
    this._m4 = new THREE.Matrix4(); this._s3 = new THREE.Vector3(); this._p3 = new THREE.Vector3(); this._q4 = new THREE.Quaternion();
    game.world.pickupSpots.forEach((s, i) => {
      const grp = new THREE.Group(); grp.position.set(s.x, s.y, s.z);
      const crate = new THREE.Mesh(crateG, mats[s.type].crate); crate.castShadow = false; crate.position.y = 1.4;
      grp.add(crate); game.scene.add(grp);
      const c = new THREE.Color(cols[s.type]);
      this.beams.setColorAt(i, c.clone().multiplyScalar(1.25)); this.rings.setColorAt(i, c.clone().multiplyScalar(2.2));
      this.items.push({ ...s, grp, crate, active: true, timer: 0, phase: Math.random() * 6, idx: i });
    });
    this.beams.instanceColor.needsUpdate = this.rings.instanceColor.needsUpdate = true;
  }
  canApply(it, c) {
    const s = c.stats;
    if (it.type === 'health') return c.hp < s.hp;
    if (it.type === 'missile') return c.isPlayer && c.missiles < 14;
    if (it.type === 'ammo') return c.isPlayer && c.mg < 500;
    if (it.type === 'mine') return c.mines < 9;
    if (it.type === 'flame') return c.fuel < 100;
    if (it.type === 'super') return c.supers < 2;
    return c.turbo <= 0.95;
  }
  setInst(it, scale, near) {
    const p = this._p3.set(it.x, it.y, it.z);
    this.beams.setMatrixAt(it.idx, this._m4.compose(p, this._q4, this._s3.setScalar(scale)));
    p.y += 0.06; this.rings.setMatrixAt(it.idx, this._m4.compose(p, this._q4, this._s3.setScalar(near ? scale : 0)));
  }
  update(dt, t) {
    const g = this.game;
    this.beams.instanceMatrix.needsUpdate = this.rings.instanceMatrix.needsUpdate = true;
    for (const it of this.items) {
      if (!it.active) {
        it.timer -= dt; this.setInst(it, 0, false);
        if (it.timer <= 0) { it.active = true; it.grp.position.set(it.x, it.y, it.z); it.grp.visible = true; it.grp.scale.setScalar(0.01); }
        continue;
      }
      if (it.grp.scale.x < 1) it.grp.scale.setScalar(Math.min(1, it.grp.scale.x + dt * 3));
      // distance LOD: the beam shows from far away, crate + ring only up close (saves draw calls on phones)
      const cp = g.camera.position, d2 = (cp.x - it.x) ** 2 + (cp.z - it.z) ** 2, far = g.world.drawDist || 400;
      const near = d2 < 120 * 120; it.grp.visible = near;
      this.setInst(it, d2 < far * far * 0.6 ? it.grp.scale.x : 0, near);
      it.crate.rotation.y = t * 1.5 + it.phase; it.crate.position.y = 1.4 + Math.sin(t * 2.5 + it.phase) * 0.2;
      if (g.state !== 'play') continue;
      // Gentle magnetic visual pull toward player within 6.5 m when eligible
      const P = g.player;
      if (P?.alive && Math.abs(P.pos.y - it.y) < 2.6 && this.canApply(it, P)) {
        const pd = Math.hypot(P.pos.x - it.x, P.pos.z - it.z);
        if (pd < 6.5) {
          const pull = Math.min(1, dt * 10);
          it.grp.position.x += (P.pos.x - it.grp.position.x) * pull;
          it.grp.position.z += (P.pos.z - it.grp.position.z) * pull;
        } else {
          it.grp.position.x += (it.x - it.grp.position.x) * Math.min(1, dt * 6);
          it.grp.position.z += (it.z - it.grp.position.z) * Math.min(1, dt * 6);
        }
      }
      for (const c of g.cars) {
        if (!c.alive) continue;
        if (Math.hypot(c.pos.x - it.x, c.pos.z - it.z) > 3.6 || Math.abs(c.pos.y - it.y) > 2.6) continue;
        if (this.apply(it, c)) break;
      }
    }
  }
  apply(it, c) {
    const g = this.game, s = c.stats;
    let msg = '';
    const shouldSwitch = () => (c.special === 'drv' && c.spCharge < 1) || (c.special !== 'drv' && !c.hasSpecial(c.special));
    if (it.type === 'health') { if (c.hp >= s.hp) return false; const a = Math.min(50, s.hp - c.hp); c.hp += a; msg = `+${Math.round(a)} ARMOR`; }
    else if (it.type === 'missile') { if (!c.isPlayer || c.missiles >= 14) return false; c.missiles = Math.min(14, c.missiles + 4); msg = '+4 HOMING MISSILES'; }
    else if (it.type === 'ammo') { if (!c.isPlayer || c.mg >= 500) return false; c.mg = Math.min(500, c.mg + 150); msg = '+150 MG ROUNDS'; }
    else if (it.type === 'mine') { if (c.mines >= 9) return false; c.mines = Math.min(9, c.mines + 3); if (!c.isPlayer || shouldSwitch()) c.special = 'mine'; msg = '+3 MINES'; }
    else if (it.type === 'flame') { if (c.fuel >= 100) return false; c.fuel = 100; if (!c.isPlayer || shouldSwitch()) c.special = 'flame'; msg = 'FLAMETHROWER'; }
    else if (it.type === 'super') { if (c.supers >= 2) return false; c.supers++; c.special = 'super'; msg = 'SKYFALL SUPER MISSILE!'; }
    else { if (c.turbo > 0.95) return false; c.turbo = 1; msg = 'TURBO REFILLED'; }
    it.active = false; it.grp.visible = false; it.grp.position.set(it.x, it.y, it.z); it.timer = it.type === 'super' ? 75 : 16;
    if (it.type === 'super' && !c.isPlayer) g.hud.feed(`<b style="color:${c.color}">${c.name}</b> grabbed a <b style="color:#c49bff">SKYFALL</b>`);
    const col = new THREE.Color(this.cols[it.type]);
    g.fx.pickupBurst(new THREE.Vector3(it.x, it.y + 1.4, it.z), [col.r * 4, col.g * 4, col.b * 4, 1]);
    if (c.isPlayer) { g.audio.play('pickup'); g.hud.toast(msg, '#' + col.getHexString()); }
    return true;
  }
  reset() { for (const it of this.items) { it.active = true; it.grp.position.set(it.x, it.y, it.z); it.grp.visible = true; it.grp.scale.setScalar(1); it.timer = 0; } }
}
