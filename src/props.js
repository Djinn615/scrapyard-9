import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Destructible props: instanced crates, explosive barrels, lamp posts and traffic cones.
const TYPES = {
  crate: { r: 0.9, h: 1.5, hp: 12, slow: 0.9 },
  barrel: { r: 0.6, h: 1.3, hp: 8, slow: 0.92, explode: true },
  lamp: { r: 0.35, h: 7, hp: 30, slow: 0.8 },
  cone: { r: 0.4, h: 0.8, hp: 1, slow: 0.99 },
};
const CELL = 24;

export class Props {
  constructor(game) {
    this.game = game; const W = game.world, S = game.scene;
    const crateTex = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
      x.fillStyle = '#7a5530'; x.fillRect(0, 0, 128, 128); x.strokeStyle = '#4a3018'; x.lineWidth = 10; x.strokeRect(5, 5, 118, 118);
      x.beginPath(); x.moveTo(8, 8); x.lineTo(120, 120); x.stroke(); for (let i = 0; i < 6; i++) { x.fillStyle = `rgba(0,0,0,${0.05 + i * 0.02})`; x.fillRect(0, i * 22, 128, 2); }
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    })();
    const geo = {
      crate: new RoundedBoxGeometry(1.5, 1.5, 1.5, 2, 0.08).translate(0, 0.75, 0),
      barrel: new THREE.CylinderGeometry(0.55, 0.55, 1.3, 14).translate(0, 0.65, 0),
      lamp: (() => { const a = new THREE.CylinderGeometry(0.12, 0.18, 7, 8).translate(0, 3.5, 0); return a; })(),
      cone: new THREE.ConeGeometry(0.35, 0.8, 10).translate(0, 0.4, 0),
    };
    const mat = {
      crate: new THREE.MeshStandardMaterial({ map: crateTex, roughness: 0.8 }),
      barrel: new THREE.MeshStandardMaterial({ color: 0xc81e1e, roughness: 0.45, metalness: 0.6, emissive: 0x300000 }),
      lamp: new THREE.MeshStandardMaterial({ color: 0x30333a, roughness: 0.5, metalness: 0.8 }),
      cone: new THREE.MeshStandardMaterial({ color: 0xff6a10, roughness: 0.6, emissive: 0x401000 }),
    };
    this.items = []; this.mesh = {}; this.grid = new Map();
    const byType = {};
    for (const s of W.propSpots) (byType[s.type] ||= []).push(s);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
    for (const [type, list] of Object.entries(byType)) {
      const im = new THREE.InstancedMesh(geo[type], mat[type], list.length);
      im.castShadow = type !== 'cone'; im.receiveShadow = true;
      list.forEach((s, i) => {
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.rot || Math.random() * 6);
        m4.compose(new THREE.Vector3(s.x, s.y, s.z), q, one); im.setMatrixAt(i, m4);
        const it = { ...TYPES[type], type, x: s.x, y: s.y, z: s.z, i, im, alive: true, hpNow: TYPES[type].hp, base: m4.clone() };
        this.items.push(it);
        const k = this._k(s.x, s.z); if (!this.grid.has(k)) this.grid.set(k, []); this.grid.get(k).push(it);
      });
      im.computeBoundingSphere(); S.add(im); this.mesh[type] = im;
      if (type === 'lamp') { // lamp heads glow (one instanced quad per lamp)
        const hg = new THREE.BoxGeometry(1.2, 0.15, 0.5).translate(0.5, 7, 0);
        const heads = new THREE.InstancedMesh(hg, new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3.4, 2.4) }), list.length);
        list.forEach((s, i) => { im.getMatrixAt(i, m4); heads.setMatrixAt(i, m4); });
        heads.computeBoundingSphere(); S.add(heads); this.lampHeads = heads;
        // v7: warm light pool on the road under every lamp head (one instanced additive quad, works on every tier)
        const pm = new THREE.MeshBasicMaterial({ map: game.glowTex, color: new THREE.Color(1.0, 0.62, 0.3), transparent: true, opacity: 0.11, blending: THREE.AdditiveBlending, depthWrite: false });
        const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(11, 11).rotateX(-Math.PI / 2), pm, list.length); pools.renderOrder = 1;
        S.add(pools); this.lampPools = pools; this.headOff = new THREE.Vector3(0.5, 7, 0); this.placePools();
      }
    }
    this._v = new THREE.Vector3(); this._z = new THREE.Matrix4().makeScale(0, 0, 0);
  }
  // v8: swap procedural streetlamp for realistic Blender cobra-head luminaire (arch__streetlamp) and other props for Kenney kit
  useKit(K, lite = false, cityArch = null) {
    const C = K?.city;
    const spec = { crate: ['box-large', 'survival', 1.5, null], barrel: ['barrel', 'survival', 1.3, m => { m.color.setRGB(1.6, 0.36, 0.24); m.emissive = new THREE.Color(0.22, 0.02, 0); }],
      cone: ['construction-cone', 'roads', 0.8, null], lamp: ['light-curved', 'roads', 7.8, null] };
    // Upgrade streetlamps to custom realistic Blender cobra-head luminaire if cityArch loaded
    let archLampDone = false;
    if (cityArch && this.mesh.lamp) {
      const src = cityArch.children.find(c => c.name === 'arch__streetlamp');
      if (src) {
        src.updateMatrixWorld(true);
        const geos = [];
        src.traverse(o => {
          if (o.isMesh && o.geometry) {
            const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone());
            g.applyMatrix4(o.matrixWorld);
            for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
            geos.push(g);
          }
        });
        if (geos.length) {
          const im = this.mesh.lamp;
          const geo = mergeGeometries(geos); geo.computeBoundingSphere();
          im.geometry.dispose(); im.geometry = geo;
          im.material = new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.56, metalness: 0.78 });
          im.computeBoundingSphere();
          if (this.lampHeads) {
            this.lampHeads.geometry.dispose();
            this.lampHeads.geometry = new THREE.BoxGeometry(0.42, 0.12, 0.86).translate(0, 8.08, -2.50);
            this.lampHeads.material = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.0, 0.85) });
            this.lampHeads.computeBoundingSphere();
            this.headOff = new THREE.Vector3(0, 8.08, -2.50);
            this.placePools();
          }
          archLampDone = true;
        }
      }
    }
    if (!C) return;
    for (const [type, [name, pack, h, tweak]] of Object.entries(spec)) {
      if (type === 'lamp' && archLampDone) continue;
      if (lite && type === 'barrel') continue;
      const im = this.mesh[type], M = C.find(name, pack); if (!im || !M) continue;
      const s = h / M.size.y, key = [...M.parts.keys()][0];
      const geos = C.place(name, 0, 0, 0, 0, M.size.x * s, h, M.size.z * s, '', pack).map(([g]) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); return n; });
      const geo = mergeGeometries(geos); geo.computeBoundingSphere();
      const mat = C.mats['k_' + key].clone(); if (tweak) tweak(mat);
      im.geometry.dispose(); im.geometry = geo; im.material = mat; im.computeBoundingSphere();
      if (type === 'lamp' && this.lampHeads) {
        const cz = (M.box.min.z + M.box.max.z) / 2, arm = ((-M.box.min.z > M.box.max.z ? M.box.min.z : M.box.max.z) - cz) * s;
        this.lampHeads.geometry.dispose(); this.lampHeads.geometry = new THREE.BoxGeometry(0.45, 0.12, 0.9).translate(0, h - 0.35, arm * 0.85); this.lampHeads.computeBoundingSphere();
        this.headOff = new THREE.Vector3(0, h - 0.35, arm * 0.85); this.placePools();
      }
    }
  }
  placePools() { // pool quad sits on the ground under the lamp head; dead lamps get no pool
    if (!this.lampPools) return; const m = new THREE.Matrix4(), t = new THREE.Matrix4().makeTranslation(this.headOff.x, 0.07, this.headOff.z);
    for (const it of this.items) if (it.type === 'lamp') { this.lampPools.setMatrixAt(it.i, it.alive ? m.multiplyMatrices(it.base, t) : this._z); it.head = new THREE.Vector3().copy(this.headOff).applyMatrix4(it.base); }
    this.lampPools.instanceMatrix.needsUpdate = true; this.lampPools.computeBoundingSphere();
  }
  nearLamps(p, lights, fireSpots = [], tunnelLights = [], clockT = 0) { // park the 2 roaming high-tier lights on the nearest streetlamps, scrapyard fires, or tunnel strips
    const best = [];
    for (const it of this.items) if (it.type === 'lamp' && it.alive && it.head) {
      const d = (it.head.x - p.x) ** 2 + (it.head.z - p.z) ** 2;
      if (d < 3600) best.push([d, it.head.x, it.head.y - 0.4, it.head.z, 0xffc27a, 42, 26]);
    }
    for (let idx = 0; idx < fireSpots.length; idx++) {
      const fp = fireSpots[idx];
      const d = (fp.x - p.x) ** 2 + (fp.z - p.z) ** 2;
      if (d < 3600) best.push([d, fp.x, fp.y + 1.0, fp.z, 0xff7a2a, 46 + Math.sin(clockT * 11 + idx * 2.1) * 10, 24]);
    }
    for (const tl of tunnelLights) {
      const d = (tl[0] - p.x) ** 2 + (tl[2] - p.z) ** 2;
      if (d < 3600) best.push([d, tl[0], tl[1], tl[2], tl[3], 40, 24]);
    }
    best.sort((a, b) => a[0] - b[0]);
    lights.forEach((l, i) => {
      const b = best[i];
      if (b) { l.position.set(b[1], b[2], b[3]); l.color.setHex(b[4]); l.intensity = b[5]; l.distance = b[6]; }
      else { l.position.set(0, -50, 0); l.intensity = 0; }
    });
  }
  _k(x, z) { return Math.floor(x / CELL) + ',' + Math.floor(z / CELL); }
  near(x, z, fn) {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = this.grid.get((i + a) + ',' + (j + b)); if (l) for (const it of l) if (it.alive) fn(it); }
  }
  destroy(it, by, vel) {
    if (!it.alive) return;
    const g = this.game, fx = g.fx; it.alive = false;
    it.im.setMatrixAt(it.i, this._z); it.im.instanceMatrix.needsUpdate = true;
    if (it.type === 'lamp' && this.lampHeads) { this.lampHeads.setMatrixAt(it.i, this._z); this.lampHeads.instanceMatrix.needsUpdate = true; if (this.lampPools) { this.lampPools.setMatrixAt(it.i, this._z); this.lampPools.instanceMatrix.needsUpdate = true; } }
    const p = this._v.set(it.x, it.y + Math.min(1.2, it.h / 2), it.z);
    if (it.type === 'barrel') { this.blast(p.clone(), by); return; }
    if (it.type === 'crate') { for (let k = 0; k < 6; k++) fx.spawnDebris(p, 6, 0.25 + Math.random() * 0.3); fx.dust(p); g.audio.play('crash', g.volAt(p) * 0.5); }
    else if (it.type === 'lamp') { fx.sparks(p.setY(it.y + 6.5), 30); fx.spawnDebris(p, 4, 0.4); g.audio.play('crash', g.volAt(p) * 0.6); }
    else { fx.spawnDebris(p, 5, 0.25); }
  }
  blast(p, by) {
    const g = this.game;
    g.fx.explosion(p, 0.8, g.camera.position); g.audio.play('boom', g.volAt(p) * 0.8);
    for (const c of g.cars) {
      const d = c.center(this._v).distanceTo(p); if (d > 7) continue;
      const k = 1 - d / 7;
      if (c.alive) c.damage(26 * k, by || null, p, 0.2 * k, 'barrel');
      const push = this._v.copy(c.pos).sub(p); push.y = 0; if (push.lengthSq() < 0.01) push.set(1, 0, 0); push.normalize();
      c.vel.addScaledVector(push, 6 * k / c.stats.mass);
      c.launch(7 * k / Math.sqrt(c.stats.mass), 3 * k / c.stats.mass, new THREE.Vector3(push.z, 0, -push.x));
      if (c.isPlayer) g.fx.shake = Math.max(g.fx.shake, 0.6 * k);
    }
    this.blastProps(p, 6, by);
  }
  blastProps(p, R, by) {
    const list = [];
    this.near(p.x, p.z, it => { if (Math.hypot(it.x - p.x, it.z - p.z) < R + it.r && Math.abs(it.y - p.y) < 4) list.push(it); });
    for (const it of list) setTimeout(() => this.destroy(it, by), it.type === 'barrel' ? 120 : 0);
  }
  // bullet / segment hit; returns true if a prop absorbed it
  hitPoint(p, dmg, by) {
    let hit = null;
    this.near(p.x, p.z, it => { if (!hit && Math.hypot(it.x - p.x, it.z - p.z) < it.r + 0.2 && p.y > it.y - 0.2 && p.y < it.y + it.h) hit = it; });
    if (!hit) return false;
    hit.hpNow -= dmg; if (hit.hpNow <= 0) this.destroy(hit, by);
    return true;
  }
  update() {
    for (const c of this.game.cars) {
      const sp = Math.hypot(c.vel.x, c.vel.z);
      this.near(c.pos.x, c.pos.z, it => {
        const dx = c.pos.x - it.x, dz = c.pos.z - it.z, d = Math.hypot(dx, dz), R = c.radius + it.r;
        if (d > R || c.pos.y > it.y + it.h || c.pos.y + 1.5 < it.y) return;
        if (sp > 4 || it.type === 'cone') { this.destroy(it, c, c.vel); c.vel.x *= it.slow; c.vel.z *= it.slow; }
        else { const k = (R - d) / (d || 1); c.pos.x += dx * k; c.pos.z += dz * k; }
      });
    }
  }
  reset() {
    for (const it of this.items) { it.alive = true; it.hpNow = TYPES[it.type].hp; it.im.setMatrixAt(it.i, it.base); it.im.instanceMatrix.needsUpdate = true; if (it.type === 'lamp' && this.lampHeads) { this.lampHeads.setMatrixAt(it.i, it.base); this.lampHeads.instanceMatrix.needsUpdate = true; } }
    this.placePools();
  }
}
