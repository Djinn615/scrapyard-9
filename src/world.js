import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as T from './textures.js';

export const HALF = 95;          // inner wall face
const GROUND = 196;
const PLAZA = 13;                // plaza half-size

export class World {
  constructor(scene) {
    this.scene = scene;
    this.solids = [];
    this.ramps = [];
    this.pickupSpots = [];
    this.fireSpots = [];
    this.animated = [];
    this.mapShapes = [];
    this.build();
  }

  // ---------- queries ----------
  _local(o, x, z) {
    const dx = x - o.x, dz = z - o.z;
    return [dx * o.c - dz * o.s, dx * o.s + dz * o.c];
  }
  heightAt(x, z) {
    if (x > HALF || x < -HALF || z > HALF || z < -HALF) return 100;
    let h = 0;
    for (const o of this.solids) {
      if (Math.abs(x - o.x) > o.r || Math.abs(z - o.z) > o.r) continue;
      const [lx, lz] = this._local(o, x, z);
      if (Math.abs(lx) <= o.hx && Math.abs(lz) <= o.hz && o.h > h) h = o.h;
    }
    for (const o of this.ramps) {
      if (Math.abs(x - o.x) > o.r || Math.abs(z - o.z) > o.r) continue;
      const [lx, lz] = this._local(o, x, z);
      if (Math.abs(lx) <= o.hx && Math.abs(lz) <= o.hz) {
        const rh = o.h * (lx + o.hx) / (2 * o.hx);
        if (rh > h) h = rh;
      }
    }
    return h;
  }
  // true if a point in 3D is inside geometry
  solidAt(x, y, z) { return y < this.heightAt(x, z); }
  // line of sight between two points (sampled)
  segmentClear(a, b, step = 1.5) {
    const d = a.distanceTo(b), n = Math.max(1, Math.ceil(d / step));
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (this.solidAt(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t)) return false;
    }
    return true;
  }

  // ---------- construction helpers ----------
  addSolid(x, z, w, d, h, rot = 0) {
    const o = { x, z, hx: w / 2, hz: d / 2, h, rot, c: Math.cos(rot), s: Math.sin(rot) };
    o.r = Math.hypot(o.hx, o.hz) + 0.01;
    this.solids.push(o);
    this.mapShapes.push(o);
    return o;
  }
  // ramp rising along world direction (dx,dz)
  addRamp(x, z, length, width, h, dx, dz) {
    const rot = Math.atan2(-dz, dx);
    const o = { x, z, hx: length / 2, hz: width / 2, h, rot, c: Math.cos(rot), s: Math.sin(rot), ramp: true };
    o.r = Math.hypot(o.hx, o.hz) + 0.01;
    this.ramps.push(o);
    this.mapShapes.push(o);
    const shape = new THREE.Shape();
    shape.moveTo(-o.hx, 0); shape.lineTo(o.hx, 0); shape.lineTo(o.hx, h); shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
    g.translate(0, 0, -width / 2);
    // planar UVs on the slope
    const pos = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 4, pos.getZ(i) / 4);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, this.mat.ramp);
    m.position.set(x, 0, z); m.rotation.y = rot;
    m.castShadow = m.receiveShadow = true;
    this.scene.add(m);
    // glowing chevrons on the lip edge
    const lip = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.12, width * 0.96), this.mat.neonOrange);
    lip.position.set(o.hx - 0.15, h + 0.04, 0);
    m.add(lip);
    return o;
  }
  box(x, y, z, w, h, d, mat, rot = 0, rounded = 0) {
    const g = rounded ? new RoundedBoxGeometry(w, h, d, 2, rounded) : new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z); m.rotation.y = rot;
    m.castShadow = m.receiveShadow = true;
    this.scene.add(m);
    return m;
  }

  build() {
    const S = this.scene;
    const concrete = T.concreteTexture(11, '#7a7b7e');
    concrete.wrapS = concrete.wrapT = THREE.RepeatWrapping;
    const darkConcrete = T.concreteTexture(12, '#4d4f54');
    darkConcrete.wrapS = darkConcrete.wrapT = THREE.RepeatWrapping;
    const rampTex = T.concreteTexture(14, '#5c5852');
    rampTex.wrapS = rampTex.wrapT = THREE.RepeatWrapping;
    this.mat = {
      concrete: new THREE.MeshStandardMaterial({ map: concrete, roughness: 0.92 }),
      dark: new THREE.MeshStandardMaterial({ map: darkConcrete, roughness: 0.9 }),
      ramp: new THREE.MeshStandardMaterial({ map: rampTex, roughness: 0.8, metalness: 0.15 }),
      metal: new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.45, metalness: 0.85 }),
      neonCyan: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 2.6, 3.2) }),
      neonPink: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 0.35, 1.8) }),
      neonOrange: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.5, 1.2, 0.2) }),
      lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3.6, 3) }),
    };

    // ground
    const gTex = T.groundTexture(GROUND, HALF, PLAZA);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(GROUND, GROUND),
      new THREE.MeshStandardMaterial({ map: gTex, normalMap: T.asphaltNormal(), normalScale: new THREE.Vector2(0.6, 0.6), roughness: 1.0, roughnessMap: T.puddleRoughness(GROUND, HALF, PLAZA), metalness: 0.0 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
    S.add(ground);
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.MeshStandardMaterial({ color: 0x1b1c20, roughness: 1 }));
    outer.rotation.x = -Math.PI / 2; outer.position.y = -0.05; S.add(outer);

    this.buildWalls();
    this.buildPlaza();
    this.buildYard();
    this.buildSkyline();

    // pickups: [x,z,type]
    const P = [
      [9, 9, 'missile'], [-9, -9, 'health'], [9, -9, 'flame'], [-9, 9, 'mine'],
      [46, 0, 'health'], [-46, 0, 'missile'], [0, 42, 'ammo'], [0, -42, 'health'],
      [74, 74, 'missile'], [-74, -74, 'mine'], [74, -74, 'health'], [-74, 74, 'ammo'],
      [30, -30, 'turbo'], [-30, 30, 'health'], [-20, -66, 'mine'], [22, 62, 'flame'],
      [60, 10, 'mine'], [-60, -8, 'flame'], [-14, -30, 'ammo'], [14, 30, 'turbo'],
    ];
    for (const [x, z, type] of P) this.pickupSpots.push({ x, z, y: this.heightAt(x, z), type });
  }

  buildWalls() {
    const H = 7, T2 = 3;
    const wallTex = this.mat.concrete.map.clone(); wallTex.needsUpdate = true;
    wallTex.repeat.set(30, 1.2);
    const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.9 });
    const L = HALF * 2 + T2 * 2;
    const defs = [[0, HALF + T2 / 2, L, T2], [0, -HALF - T2 / 2, L, T2], [HALF + T2 / 2, 0, T2, L], [-HALF - T2 / 2, 0, T2, L]];
    for (const [x, z, w, d] of defs) {
      this.box(x, H / 2, z, w, H, d, wallMat);
      // neon strip on the inner top edge
      const strip = new THREE.Mesh(new THREE.BoxGeometry(w > d ? w : 0.3, 0.25, w > d ? 0.3 : d), this.mat.neonCyan);
      strip.position.set(x - Math.sign(x) * (T2 / 2), H - 0.6, z - Math.sign(z) * (T2 / 2));
      this.scene.add(strip);
      const strip2 = strip.clone(); strip2.material = this.mat.neonPink; strip2.position.y = 1.2; this.scene.add(strip2);
    }
    // neon billboards on the inner wall faces
    const ads = [['SCRAPYARD 9', '#ff2a8a'], ['KRANK OIL', '#ffb02a'], ['NO RULES', '#2ae8ff'], ['JUNK KINGS', '#b066ff'], ['NITRO', '#2ae8ff'], ['WRECK IT', '#ff3a4a']];
    ads.forEach(([t, c], i) => {
      const side = i % 4, off = (Math.floor(i / 4) ? 1 : -1) * 38 + (side % 2 ? 20 : 0);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(16, 4), new THREE.MeshBasicMaterial({ map: T.skylineSign(t, c), transparent: true, blending: THREE.AdditiveBlending, color: new THREE.Color(1.8, 1.8, 1.8), depthWrite: false, fog: true }));
      const inner = HALF - 0.05;
      if (side === 0) m.position.set(off, 4.2, inner); else if (side === 1) m.position.set(inner, 4.2, off); else if (side === 2) m.position.set(off, 4.2, -inner); else m.position.set(-inner, 4.2, off);
      m.lookAt(0, 4.2, 0); this.scene.add(m);
    });
    // corner flood-light towers
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = sx * (HALF - 4), z = sz * (HALF - 4);
      this.addSolid(x, z, 2, 2, 20);
      this.box(x, 10, z, 1.6, 20, 1.6, this.mat.metal);
      const head = this.box(x - sx * 1.2, 20, z - sz * 1.2, 4, 1.5, 1, this.mat.metal, Math.atan2(sx, sz));
      const lamp = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.1), this.mat.lamp);
      lamp.position.set(0, 0, -0.51); lamp.rotation.y = Math.PI; head.add(lamp);
      head.lookAt(0, 0, 0);
    }
  }

  buildPlaza() {
    const h = 4;
    this.addSolid(0, 0, PLAZA * 2, PLAZA * 2, h);
    const top = this.mat.dark.clone(); top.map = this.mat.dark.map.clone(); top.map.repeat.set(4, 4); top.map.needsUpdate = true;
    const side = this.mat.concrete.clone(); side.map = this.mat.concrete.map.clone(); side.map.repeat.set(5, 1); side.map.needsUpdate = true;
    const plaza = new THREE.Mesh(new THREE.BoxGeometry(PLAZA * 2, h, PLAZA * 2), [side, side, top, top, side, side]);
    plaza.position.y = h / 2; plaza.castShadow = plaza.receiveShadow = true; this.scene.add(plaza);
    // neon trim around the plaza top
    for (const [x, z, w, d] of [[0, PLAZA, PLAZA * 2, 0.3], [0, -PLAZA, PLAZA * 2, 0.3], [PLAZA, 0, 0.3, PLAZA * 2], [-PLAZA, 0, 0.3, PLAZA * 2]]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(w, 0.2, d), this.mat.neonPink);
      s.position.set(x, h + 0.05, z); this.scene.add(s);
    }
    // long ramps up north & south
    this.addRamp(0, PLAZA + 9, 18, 12, h, 0, -1);
    this.addRamp(0, -PLAZA - 9, 18, 12, h, 0, 1);
    // centre pylon with spinning neon ring
    this.addSolid(0, 0, 3, 3, h + 11);
    this.box(0, h + 5.5, 0, 3, 11, 3, this.mat.metal, Math.PI / 4, 0.3);
    for (let i = 0; i < 4; i++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.15, 10, 0.15), i % 2 ? this.mat.neonCyan : this.mat.neonPink);
      const a = i * Math.PI / 2;
      s.position.set(Math.cos(a) * 2.13, h + 5.5, Math.sin(a) * 2.13); this.scene.add(s);
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(4.5, 0.18, 8, 64), this.mat.neonCyan);
    ring.position.y = h + 12.5; ring.rotation.x = Math.PI / 2; this.scene.add(ring);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.14, 8, 64), this.mat.neonPink);
    ring2.position.y = h + 13.5; ring2.rotation.x = Math.PI / 2; this.scene.add(ring2);
    this.animated.push(t => { ring.rotation.y = t * 0.7; ring.rotation.x = Math.PI / 2 + Math.sin(t) * 0.25; ring2.rotation.x = Math.PI / 2 + Math.cos(t * 1.3) * 0.3; });
    // pillars around plaza
    for (const [x, z] of [[24, 24], [-24, 24], [24, -24], [-24, -24]]) {
      this.addSolid(x, z, 2.4, 2.4, 9);
      this.box(x, 4.5, z, 2.4, 9, 2.4, this.mat.concrete, 0, 0.15);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.25, 2.6), this.mat.neonOrange);
      cap.position.set(x, 8.2, z); this.scene.add(cap);
    }
  }

  buildYard() {
    // shipping containers [x,z,rot,stack,color,label]
    const C = [
      [56, 38, 0, 2, '#a3361f', 'KRAKEN'], [52, 44.5, 0.08, 1, '#1f5fa3', 'ORBITAL'],
      [-56, 44, Math.PI / 2, 1, '#2b7a3d', 'VERDANT'], [-62, 46, Math.PI / 2, 2, '#c08a1a', 'SOLARIS'],
      [42, -56, 0.3, 1, '#6b2a8a', 'NOVA-X'], [-46, -52, -0.4, 2, '#a3361f', 'KRAKEN'],
      [72, -8, Math.PI / 2, 1, '#2a6d7a', 'TIDEWAY'], [-72, 10, Math.PI / 2, 1, '#8a8a8a', 'GREYLINE'],
      [22, 74, 0, 1, '#c08a1a', 'SOLARIS'], [-24, -76, 0, 1, '#1f5fa3', 'ORBITAL'],
      [-36, 62, 0.6, 1, '#6b2a8a', 'NOVA-X'], [64, 70, -0.5, 2, '#2b7a3d', 'VERDANT'],
    ];
    const texCache = {};
    const L = 12, W = 2.5, H = 2.6;
    for (const [x, z, rot, stack, col, label] of C) {
      const key = col + label;
      if (!texCache[key]) {
        const t = T.containerTexture(col, label, label.length * 13 + col.charCodeAt(2));
        const side = new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, metalness: 0.5 });
        const end = new THREE.MeshStandardMaterial({ color: new THREE.Color(col).multiplyScalar(0.7), roughness: 0.6, metalness: 0.5 });
        texCache[key] = [end, end, end, end, side, side];
        // fix: sides along X so faces +z/-z show the label
        texCache[key] = [end, end, end, end, side, side];
      }
      this.addSolid(x, z, L, W, H * stack, rot);
      for (let k = 0; k < stack; k++) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(L, H, W), texCache[key]);
        m.position.set(x, H / 2 + k * H, z); m.rotation.y = rot + (k ? 0.03 : 0);
        m.castShadow = m.receiveShadow = true; this.scene.add(m);
      }
    }
    // kicker ramps in the open lanes
    this.addRamp(32, 0, 8, 6, 2.2, 1, 0);
    this.addRamp(-32, 0, 8, 6, 2.2, -1, 0);
    this.addRamp(0, 58, 8, 6, 2.2, 0, -1);
    this.addRamp(0, -58, 8, 6, 2.2, 0, 1);
    this.addRamp(55, -28, 9, 6, 2.6, 0.7, -0.7);
    this.addRamp(-55, 28, 9, 6, 2.6, -0.7, 0.7);
    // ramp onto stacked container (stunt line)
    this.addRamp(41, 38, 18, 2.6, 5.2, 1, 0);
    // jersey barriers
    const barr = [[20, 45, 0.2], [-18, 48, -0.3], [62, 22, 1.3], [-60, -20, 1.1], [20, -46, -0.25], [-75, 40, 0], [78, 40, 0], [40, 80, 1.57], [-55, -78, 0.4]];
    const bMat = new THREE.MeshStandardMaterial({ color: 0x9a9890, roughness: 0.85 });
    const bStripe = new THREE.MeshStandardMaterial({ color: 0xc92020, roughness: 0.6 });
    for (const [x, z, r] of barr) {
      this.addSolid(x, z, 6, 1, 1.2, r);
      const m = this.box(x, 0.6, z, 6, 1.2, 1, bMat, r, 0.2);
      const s = new THREE.Mesh(new THREE.BoxGeometry(5.9, 0.18, 1.02), bStripe); s.position.y = 0.25; m.add(s);
    }
    // burning barrels
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0x5a2a14, roughness: 0.7, metalness: 0.6 });
    for (const [x, z] of [[40, 22], [-40, -22], [26, -66], [-30, 66], [80, -50], [-82, 52]]) {
      this.addSolid(x, z, 1.1, 1.1, 1.3);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1.3, 16), barrelMat);
      m.position.set(x, 0.65, z); m.castShadow = true; this.scene.add(m);
      this.fireSpots.push(new THREE.Vector3(x, 1.4, z));
    }
  }

  buildSkyline() {
    const r = T.rng(21);
    const wins = [T.windowsTexture(1), T.windowsTexture(2), T.windowsTexture(3)];
    const mats = wins.map(w => new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 0.8, emissive: 0xffffff, emissiveMap: w, emissiveIntensity: 0.9 }));
    for (let i = 0; i < 70; i++) {
      const a = r() * Math.PI * 2, d = 230 + r() * 160;
      const w = 18 + r() * 30, h = 40 + r() * 130, dd = 18 + r() * 30;
      const m = mats[i % 3].clone();
      m.emissiveMap = wins[i % 3].clone(); m.emissiveMap.needsUpdate = true;
      m.emissiveMap.wrapS = m.emissiveMap.wrapT = THREE.RepeatWrapping;
      m.emissiveMap.repeat.set(w / 18, h / 36);
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, dd), m);
      b.position.set(Math.cos(a) * d, h / 2, Math.sin(a) * d); b.rotation.y = r() * 3;
      this.scene.add(b);
    }
    const signs = [['SCRAPYARD 9', '#ff2a8a'], ['NITRO', '#2ae8ff'], ['GARAGE 24H', '#ffb02a']];
    signs.forEach(([t, c], i) => {
      const a = i * 2.1 + 0.6, d = 215;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(48, 12), new THREE.MeshBasicMaterial({ map: T.skylineSign(t, c), transparent: true, blending: THREE.AdditiveBlending, color: new THREE.Color(2.2, 2.2, 2.2), depthWrite: false }));
      m.position.set(Math.cos(a) * d, 40 + i * 8, Math.sin(a) * d); m.lookAt(0, 30, 0);
      this.scene.add(m);
    });
  }

  update(t) { for (const f of this.animated) f(t); }
}
