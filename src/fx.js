import * as THREE from 'three';
import * as T from './textures.js?v=15';

const VERT = `
attribute float size; attribute vec4 pcolor; attribute float prot;
varying vec4 vColor; varying float vRot; varying float vDepth;
uniform float scale;
void main(){
  vColor = pcolor; vRot = prot;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDepth = -mv.z;
  gl_PointSize = clamp(size * scale / max(-mv.z, 0.1), 0.0, 512.0);
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = `
uniform sampler2D map; uniform vec3 uFogColor; uniform float uFogDensity; uniform float uAdditive;
varying vec4 vColor; varying float vRot; varying float vDepth;
void main(){
  vec2 uv = gl_PointCoord - 0.5;
  float c = cos(vRot), s = sin(vRot);
  uv = mat2(c, -s, s, c) * uv + 0.5;
  vec4 t = texture2D(map, uv);
  vec3 col = vColor.rgb * t.rgb;
  float alpha = vColor.a * t.a;
  if (alpha < 0.003) discard;
  float f = exp(-vDepth * vDepth * uFogDensity * uFogDensity);
  col = mix(uAdditive > 0.5 ? vec3(0.0) : uFogColor, col, clamp(f, 0.0, 1.0));
  gl_FragColor = vec4(col, alpha);
}`;

class Particles {
  constructor(scene, map, cap, blending) {
    this.cap = cap; this.n = 0;
    this.pos = new Float32Array(cap * 3); this.col = new Float32Array(cap * 4);
    this.size = new Float32Array(cap); this.rot = new Float32Array(cap);
    this.vel = new Float32Array(cap * 3); this.life = new Float32Array(cap); this.max = new Float32Array(cap);
    this.s0 = new Float32Array(cap); this.s1 = new Float32Array(cap);
    this.c0 = new Float32Array(cap * 4); this.c1 = new Float32Array(cap * 4);
    this.drag = new Float32Array(cap); this.grav = new Float32Array(cap); this.rs = new Float32Array(cap);
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.aRot = new THREE.BufferAttribute(this.rot, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos); g.setAttribute('pcolor', this.aCol);
    g.setAttribute('size', this.aSize); g.setAttribute('prot', this.aRot);
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        map: { value: map },
        scale: { value: 500 },
        uFogColor: { value: new THREE.Color(0x382c46) },
        uFogDensity: { value: 0.0032 },
        uAdditive: { value: blending === THREE.AdditiveBlending ? 1.0 : 0.0 },
      },
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = blending === THREE.AdditiveBlending ? 3 : 2;
    scene.add(this.points);
    g.setDrawRange(0, 0);
  }
  spawn(x, y, z, vx, vy, vz, life, s0, s1, c0, c1, drag = 0, grav = 0, rs = 0) {
    if (this.n >= this.cap) return;
    const i = this.n++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = 0; this.max[i] = life; this.s0[i] = s0; this.s1[i] = s1;
    for (let k = 0; k < 4; k++) { this.c0[i * 4 + k] = c0[k]; this.c1[i * 4 + k] = c1[k]; }
    this.drag[i] = drag; this.grav[i] = grav; this.rs[i] = rs; this.rot[i] = Math.random() * 6.28;
  }
  _copy(d, s) {
    const A3 = [this.pos, this.vel], A4 = [this.col, this.c0, this.c1], A1 = [this.size, this.rot, this.life, this.max, this.s0, this.s1, this.drag, this.grav, this.rs];
    for (const a of A3) for (let k = 0; k < 3; k++) a[d * 3 + k] = a[s * 3 + k];
    for (const a of A4) for (let k = 0; k < 4; k++) a[d * 4 + k] = a[s * 4 + k];
    for (const a of A1) a[d] = a[s];
  }
  update(dt) {
    let i = 0;
    while (i < this.n) {
      this.life[i] += dt;
      if (this.life[i] >= this.max[i]) { this._copy(i, --this.n); continue; }
      const t = this.life[i] / this.max[i];
      const dr = Math.exp(-this.drag[i] * dt);
      this.vel[i * 3] *= dr; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * dr - this.grav[i] * dt; this.vel[i * 3 + 2] *= dr;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (this.pos[i * 3 + 1] < 0.05) { this.pos[i * 3 + 1] = 0.05; this.vel[i * 3 + 1] *= -0.3; }
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      for (let k = 0; k < 4; k++) this.col[i * 4 + k] = this.c0[i * 4 + k] + (this.c1[i * 4 + k] - this.c0[i * 4 + k]) * t;
      this.rot[i] += this.rs[i] * dt;
      i++;
    }
    this.points.geometry.setDrawRange(0, this.n);
    for (const a of [this.aPos, this.aCol, this.aSize, this.aRot]) { a.needsUpdate = true; a.clearUpdateRanges?.(); a.addUpdateRange?.(0, this.n * a.itemSize); }
  }
  clear() { this.n = 0; this.points.geometry.setDrawRange(0, 0); }
}

const R = () => Math.random() - 0.5;

export class FX {
  constructor(scene, world) {
    this.scene = scene; this.world = world;
    this.add = new Particles(scene, T.softDot(), 6000, THREE.AdditiveBlending);
    this.smoke = new Particles(scene, T.smokePuff(), 3500, THREE.NormalBlending);
    this.shake = 0; this.q = 1; this.parts = [];
    // flash lights (fixed count avoids shader recompiles)
    this.lights = [];
    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight(0xff8a3a, 0, 30, 1.6);
      scene.add(l); this.lights.push({ l, t: 0, max: 1, i0: 0 });
    }
    // debris chunks
    this.debrisCap = 160;
    const dg = new THREE.BoxGeometry(1, 1, 1);
    this.debris = new THREE.InstancedMesh(dg, new THREE.MeshStandardMaterial({ color: 0x2b2b2e, roughness: 0.5, metalness: 0.8 }), this.debrisCap);
    this.debris.castShadow = true; this.debris.frustumCulled = false; this.debris.count = 0;
    this.debrisData = [];
    scene.add(this.debris);
    // shockwave rings
    this.rings = [];
    const rg = new THREE.RingGeometry(0.85, 1, 48); rg.rotateX(-Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.0, 0.45), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      m.visible = false; m.userData.noShadow = true; scene.add(m); this.rings.push({ m, t: 1, max: 0.5, s: 10 });
    }
    // Reaper SCYTHE spinning blade slash rings
    this.scythes = [];
    const scg = new THREE.RingGeometry(0.55, 1, 36); scg.rotateX(-Math.PI / 2);
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(scg, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.5, 0.65), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      m.visible = false; m.userData.noShadow = true; m.renderOrder = 4; scene.add(m);
      this.scythes.push({ m, t: 1, max: 0.35, s: 10 });
    }
    // scorch decals
    this.decals = []; this.decalIdx = 0;
    const sg = new THREE.PlaneGeometry(1, 1); sg.rotateX(-Math.PI / 2);
    const sm = new THREE.MeshBasicMaterial({ map: T.scorch(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, color: 0x000000 });
    for (let i = 0; i < 24; i++) { const m = new THREE.Mesh(sg, sm); m.visible = false; m.userData.noShadow = true; scene.add(m); this.decals.push(m); }
    // pooled drift skidmarks (single InstancedMesh, zero extra draw calls)
    this.skidCap = 140; this.skidIdx = 0;
    const skg = new THREE.PlaneGeometry(0.42, 1.35); skg.rotateX(-Math.PI / 2);
    const skm = new THREE.MeshBasicMaterial({ color: 0x08080a, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
    this.skids = new THREE.InstancedMesh(skg, skm, this.skidCap);
    this.skids.frustumCulled = false; this.skids.renderOrder = 1; this.skids.userData.noShadow = true;
    this._zM = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.skidCap; i++) this.skids.setMatrixAt(i, this._zM);
    this.skids.instanceMatrix.needsUpdate = true;
    scene.add(this.skids);
    this.emitters = [];
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3();
  }
  setScale(s) { this.add.mat.uniforms.scale.value = s; this.smoke.mat.uniforms.scale.value = s; }
  setFog(color, density) {
    this.add.mat.uniforms.uFogColor.value.copy(color); this.add.mat.uniforms.uFogDensity.value = density;
    this.smoke.mat.uniforms.uFogColor.value.copy(color); this.smoke.mat.uniforms.uFogDensity.value = density;
  }

  flash(pos, intensity, color = 0xff8a3a, dur = 0.35) {
    let best = this.lights[0];
    for (const L of this.lights) if (L.l.intensity < best.l.intensity) best = L;
    best.l.position.copy(pos); best.l.color.set(color); best.i0 = intensity; best.t = 0; best.max = dur; best.l.intensity = intensity;
  }

  explosion(p, scale = 1, camPos = null) {
    const s = scale;
    // core flash
    this.add.spawn(p.x, p.y + 0.5, p.z, 0, 0, 0, 0.16, 5.5 * s, 10 * s, [1.6, 1.1, 0.65, 0.85], [0.8, 0.28, 0.08, 0]);
    for (let i = 0; i < 30 * s * this.q; i++) {
      const v = 12 * s;
      this.add.spawn(p.x + R() * s, p.y + 0.5 + Math.random() * s, p.z + R() * s, R() * v, Math.random() * v * 0.8, R() * v,
        0.4 + Math.random() * 0.45, 2.2 * s, 4.5 * s, [1.25, 0.55, 0.16, 0.7], [0.4, 0.05, 0.01, 0], 3.2, -2, (Math.random() - 0.5) * 3);
    }
    for (let i = 0; i < 40 * s * this.q; i++) {
      const v = 9 * s;
      this.smoke.spawn(p.x + R() * 2 * s, p.y + 1 + Math.random() * 2 * s, p.z + R() * 2 * s, R() * v, 2 + Math.random() * v * 0.6, R() * v,
        1.6 + Math.random() * 1.8, 3 * s, 9 * s, [0.22, 0.2, 0.19, 0.85], [0.08, 0.08, 0.08, 0], 1.6, -1.2, (Math.random() - 0.5));
    }
    for (let i = 0; i < 50 * s * this.q; i++) {
      const v = 26 * s;
      this.add.spawn(p.x, p.y + 0.6, p.z, R() * v, Math.random() * v * 0.9, R() * v, 0.5 + Math.random() * 0.7, 0.35, 0.1,
        [3.5, 2.2, 0.8, 1], [2, 0.4, 0.05, 0], 0.8, 22);
    }
    for (let i = 0; i < 8 * s * this.q; i++) this.spawnDebris(p, 14 * s, 0.25 + Math.random() * 0.5 * s);
    if (this.partTypes && Math.random() < 0.6 * s) this.spawnPart(p, null, 12 * s);
    const ring = this.rings.find(r => r.t >= r.max) || this.rings[0];
    ring.m.position.set(p.x, Math.max(0.15, this.world.floorAt(p.x, p.z, p.y + 0.5) + 0.15), p.z); ring.t = 0; ring.max = 0.45; ring.s = 7 * s; ring.m.visible = true;
    this.flash(new THREE.Vector3(p.x, p.y + 2, p.z), 32 * s, 0xff7a2a, 0.5);
    this.decal(p, 6 * s);
    if (camPos) this.shake = Math.max(this.shake, Math.min(1.2, 30 * s / (camPos.distanceTo(p) + 8)));
  }

  smallBoom(p) { // missile hitting a wall
    const q = Math.max(0.35, this.q);
    this.add.spawn(p.x, p.y, p.z, 0, 0, 0, 0.1, 4, 6, [2.2, 1.5, 0.8, 0.9], [1, 0.3, 0.1, 0]);
    for (let i = 0; i < Math.ceil(18 * q); i++) this.add.spawn(p.x, p.y, p.z, R() * 10, Math.random() * 7, R() * 10, 0.3 + Math.random() * 0.3, 1.6, 3, [1.6, 0.7, 0.2, 0.8], [0.5, 0.05, 0, 0], 3, -1);
    for (let i = 0; i < Math.ceil(12 * q); i++) this.smoke.spawn(p.x, p.y, p.z, R() * 5, 1 + Math.random() * 3, R() * 5, 1.2 + Math.random(), 2, 5, [0.25, 0.24, 0.23, 0.7], [0.1, 0.1, 0.1, 0], 1.5, -1);
    for (let i = 0; i < Math.ceil(14 * q); i++) this.add.spawn(p.x, p.y, p.z, R() * 20, Math.random() * 14, R() * 20, 0.4 + Math.random() * 0.4, 0.3, 0.1, [5, 3, 1, 1], [3, 0.5, 0, 0], 0.5, 20);
    this.flash(p, 25, 0xff8a3a, 0.25);
  }

  sparks(p, n = 6, col = [5, 3.5, 1.4, 1]) {
    const cnt = Math.max(1, Math.round(n * Math.max(0.35, this.q)));
    for (let i = 0; i < cnt; i++) this.add.spawn(p.x, p.y, p.z, R() * 12, Math.random() * 8, R() * 12, 0.15 + Math.random() * 0.25, 0.28, 0.08, col, [3, 0.6, 0.1, 0], 1, 18);
    this.add.spawn(p.x, p.y, p.z, 0, 0, 0, 0.06, 1.2, 0.5, [4, 3, 1.5, 1], [1, 0.5, 0.2, 0]);
  }
  driftSmoke(p, vel) {
    if (this.q < 1 && Math.random() > this.q) return;
    const vx = (vel ? vel.x * 0.15 : 0) + R() * 1.4;
    const vz = (vel ? vel.z * 0.15 : 0) + R() * 1.4;
    this.smoke.spawn(p.x + R() * 0.25, p.y + 0.18, p.z + R() * 0.25, vx, 0.7 + Math.random() * 0.6, vz,
      0.55 + Math.random() * 0.35, 0.55, 2.2, [0.58, 0.6, 0.68, 0.32], [0.35, 0.36, 0.42, 0], 2.2, -0.3, R() * 2);
  }
  skid(x, y, z, heading, alpha = 0.45) {
    if (this.q < 0.5) return;
    const idx = this.skidIdx++ % this.skidCap;
    this._q.setFromEuler(this._e.set(0, heading, 0));
    this._m.compose(this._v.set(x, y + 0.035, z), this._q, this._s.set(1, 1, Math.max(0.6, Math.min(1.5, alpha * 2.2))));
    this.skids.setMatrixAt(idx, this._m);
    this.skids.instanceMatrix.needsUpdate = true;
  }
  scytheRing(pos, radius = 10, color = '#ff2a4a') {
    const r = this.scythes.find(x => x.t >= x.max) || this.scythes[0];
    r.m.position.set(pos.x, pos.y + 0.7, pos.z);
    r.m.material.color.set(color).multiplyScalar(2.4);
    r.m.rotation.y = 0;
    r.t = 0; r.max = 0.36; r.s = radius; r.m.visible = true;
  }
  dust(p) {
    this.smoke.spawn(p.x, p.y, p.z, R() * 2, 1 + Math.random(), R() * 2, 0.7, 0.5, 1.6, [0.5, 0.48, 0.44, 0.5], [0.4, 0.4, 0.38, 0], 2, 0);
    this.sparks(p, 3);
  }
  muzzle(p, dir) {
    this.add.spawn(p.x + dir.x * 0.3, p.y + dir.y * 0.3, p.z + dir.z * 0.3, dir.x * 4, dir.y * 4, dir.z * 4, 0.05, 0.55 + Math.random() * 0.3, 0.3, [2.2, 1.6, 0.7, 1], [1, 0.4, 0.1, 0]);
  }
  trail(p, vel) { // missile trail
    this.add.spawn(p.x, p.y, p.z, R() * 1, R() * 1, R() * 1, 0.12, 0.9, 0.3, [6, 3, 0.8, 1], [2, 0.4, 0.1, 0]);
    this.smoke.spawn(p.x, p.y, p.z, R() * 0.8 - vel.x * 0.05, R() * 0.8 + 0.3, R() * 0.8 - vel.z * 0.05, 0.9 + Math.random() * 0.6, 0.5, 2.2, [0.75, 0.73, 0.7, 0.5], [0.4, 0.4, 0.4, 0], 1.2, -0.6);
  }
  fire(p, strength = 1) {
    if (this.q < 1 && Math.random() > this.q) return;
    this.add.spawn(p.x + R() * 0.6 * strength, p.y, p.z + R() * 0.6 * strength, R() * 0.6, 2.5 + Math.random() * 2, R() * 0.6, 0.45 + Math.random() * 0.35, 1.2 * strength, 0.3, [2.6, 1.1, 0.25, 0.9], [0.8, 0.1, 0, 0], 1, -1, (Math.random() - 0.5) * 2);
    if (Math.random() < 0.5) this.smoke.spawn(p.x, p.y + 1, p.z, R(), 2.5 + Math.random() * 1.5, R(), 1.8 + Math.random(), 1.2 * strength, 4 * strength, [0.12, 0.11, 0.11, 0.55], [0.05, 0.05, 0.05, 0], 0.6, -0.5, R());
  }
  damageSmoke(p, heavy) {
    if (this.q < 1 && Math.random() > this.q) return;
    this.smoke.spawn(p.x + R() * 0.5, p.y, p.z + R() * 0.5, R(), 2 + Math.random(), R(), 1.2 + Math.random() * 0.6, 0.8, 3, heavy ? [0.1, 0.1, 0.1, 0.7] : [0.45, 0.45, 0.45, 0.45], [0.2, 0.2, 0.2, 0], 1, -0.4, R());
  }
  ambientAsh(p, zoneName = '') {
    // HIGH tier only: subtle drifting embers (Scrapyard/Plaza) & moody ash/rain-glint motes (Downtown/Freeway)
    if (this.q < 0.9) return;
    if (zoneName === 'PARKING GARAGE' || zoneName === 'TUNNEL') return;
    const warm = zoneName === 'SCRAPYARD' || zoneName === 'PLAZA';
    const x = p.x + R() * 34, y = p.y + 1.2 + Math.random() * 11, z = p.z + R() * 34;
    if (warm || Math.random() < 0.35) {
      // Drifting ember mote
      this.add.spawn(x, y, z, -1.2 + R() * 1.6, 0.35 + Math.random() * 0.65, -0.8 + R() * 1.6,
        1.8 + Math.random() * 1.4, 0.22, 0.08,
        warm ? [2.8, 1.35, 0.35, 0.85] : [1.8, 0.95, 0.45, 0.65], [1.2, 0.25, 0.05, 0], 0.2, 0.12);
    } else {
      // Subtle falling misty rain-glint / dark ash speck catching neon light
      this.add.spawn(x, y + 3, z, -0.9 + R() * 0.8, -3.2 - Math.random() * 1.8, -0.6 + R() * 0.8,
        1.1 + Math.random() * 0.7, 0.16, 0.10,
        [0.55, 0.78, 1.15, 0.42], [0.35, 0.45, 0.75, 0], 0.1, 0.8);
    }
  }
  pickupBurst(p, col) {
    for (let i = 0; i < 40; i++) { const a = Math.random() * 6.28; this.add.spawn(p.x, p.y, p.z, Math.cos(a) * 8, Math.random() * 6, Math.sin(a) * 8, 0.6, 0.6, 0.1, col, [col[0] * 0.3, col[1] * 0.3, col[2] * 0.3, 0], 2.5, 2); }
  }
  spawnDebris(p, v, size) {
    let d;
    if (this.debrisData.length < this.debrisCap) { d = {}; this.debrisData.push(d); }
    else d = this.debrisData.reduce((a, b) => (a.life < b.life ? a : b));
    d.p = new THREE.Vector3(p.x, p.y + 1, p.z); d.v = new THREE.Vector3(R() * v, 6 + Math.random() * v * 0.8, R() * v);
    d.r = new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6); d.w = new THREE.Vector3(R() * 14, R() * 14, R() * 14);
    d.s = new THREE.Vector3(size, size * (0.3 + Math.random() * 0.5), size * (0.6 + Math.random())); d.life = 6 + Math.random() * 3; d.burn = Math.random() < 0.4;
  }
  setPartTemplates(list) { // [{geometry, material}]
    this.partTypes = list.map(({ geometry, material }) => {
      const im = new THREE.InstancedMesh(geometry, material, 16);
      im.castShadow = true; im.frustumCulled = false; im.count = 0; this.scene.add(im);
      return { im, items: [] };
    });
  }
  spawnPart(p, vel, v) {
    if (!this.partTypes) return;
    const T2 = this.partTypes[(Math.random() * this.partTypes.length) | 0];
    let d;
    if (T2.items.length < 16) { d = {}; T2.items.push(d); } else d = T2.items.reduce((a, b) => (a.life < b.life ? a : b));
    d.p = new THREE.Vector3(p.x, p.y + 0.5, p.z);
    d.v = new THREE.Vector3(R() * v + (vel ? vel.x * 0.5 : 0), 5 + Math.random() * v * 0.7, R() * v + (vel ? vel.z * 0.5 : 0));
    d.r = new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6); d.w = new THREE.Vector3(R() * 12, R() * 12, R() * 12);
    d.life = 14 + Math.random() * 6; d.burn = Math.random() < 0.5;
  }
  decal(p, size) {
    const h = this.world.floorAt(p.x, p.z, p.y + 0.5);
    if (p.y - h > 3) return;
    const m = this.decals[this.decalIdx++ % this.decals.length];
    m.position.set(p.x, h + 0.03, p.z); m.scale.setScalar(size); m.rotation.y = Math.random() * 6; m.visible = true;
  }
  addEmitter(fn) { this.emitters.push(fn); }

  update(dt) {
    this.add.update(dt); this.smoke.update(dt);
    for (const L of this.lights) {
      if (L.l.intensity <= 0) continue;
      L.t += dt; const k = Math.max(0, 1 - L.t / L.max); L.l.intensity = L.i0 * k * k;
    }
    for (const r of this.rings) {
      if (r.t >= r.max) { r.m.visible = false; continue; }
      r.t += dt; const k = r.t / r.max; r.m.scale.setScalar(0.5 + r.s * Math.sqrt(k)); r.m.material.opacity = (1 - k) * 0.45;
    }
    for (const r of this.scythes) {
      if (r.t >= r.max) { r.m.visible = false; continue; }
      r.t += dt; const k = r.t / r.max;
      r.m.scale.setScalar(1.2 + r.s * Math.pow(k, 0.65));
      r.m.rotation.y += dt * 18;
      r.m.material.opacity = (1 - k) * 0.85;
    }
    let n = 0;
    for (const d of this.debrisData) {
      if (d.life <= 0) continue;
      d.life -= dt; d.v.y -= 25 * dt; d.p.addScaledVector(d.v, dt);
      const g = this.world.floorAt(d.p.x, d.p.z, d.p.y + 0.5);
      if (d.p.y < g + d.s.y * 0.5) {
        if (g - d.p.y > 1.5) { d.v.x *= -0.4; d.v.z *= -0.4; d.p.x += d.v.x * dt * 2; d.p.z += d.v.z * dt * 2; }
        d.p.y = g + d.s.y * 0.5; d.v.y *= -0.35; d.v.x *= 0.7; d.v.z *= 0.7; d.w.multiplyScalar(0.7);
      }
      d.r.addScaledVector(d.w, dt);
      if (d.burn && d.life > 3 && Math.random() < 0.3) this.fire(d.p, 0.4);
      const sc = d.life < 1 ? d.life : 1;
      this._q.setFromEuler(this._e.set(d.r.x, d.r.y, d.r.z));
      this._m.compose(d.p, this._q, this._s.copy(d.s).multiplyScalar(sc));
      this.debris.setMatrixAt(n++, this._m);
    }
    this.debris.count = n; this.debris.instanceMatrix.needsUpdate = true;
    if (this.partTypes) for (const T2 of this.partTypes) {
      let k = 0;
      for (const d of T2.items) {
        if (d.life <= 0) continue;
        d.life -= dt; d.v.y -= 25 * dt; d.p.addScaledVector(d.v, dt);
        const g = this.world.floorAt(d.p.x, d.p.z, d.p.y + 0.5);
        if (d.p.y < g + 0.15) {
          if (g - d.p.y > 1.5) { d.v.x *= -0.4; d.v.z *= -0.4; }
          d.p.y = g + 0.15; d.v.y *= -0.3; d.v.x *= 0.6; d.v.z *= 0.6; d.w.multiplyScalar(0.6);
        }
        d.r.addScaledVector(d.w, dt);
        if (d.burn && d.life > 10 && Math.random() < 0.2) this.fire(d.p, 0.35);
        const sc = Math.min(1, d.life) * 1.8;
        this._q.setFromEuler(this._e.set(d.r.x, d.r.y, d.r.z));
        this._m.compose(d.p, this._q, this._s.set(sc, sc, sc));
        T2.im.setMatrixAt(k++, this._m);
      }
      T2.im.count = k; T2.im.instanceMatrix.needsUpdate = true;
    }
    for (const e of this.emitters) e(dt);
    this.shake = Math.max(0, this.shake - dt * 2.2);
  }
  reset() {
    this.add.clear(); this.smoke.clear();
    for (const d of this.debrisData) d.life = 0;
    if (this.partTypes) for (const T2 of this.partTypes) for (const d of T2.items) d.life = 0;
    for (const m of this.decals) m.visible = false;
    for (const r of this.scythes) { r.t = r.max; r.m.visible = false; }
    for (let i = 0; i < this.skidCap; i++) this.skids.setMatrixAt(i, this._zM);
    this.skids.instanceMatrix.needsUpdate = true; this.skidIdx = 0;
    for (const L of this.lights) L.l.intensity = 0;
    this.shake = 0;
  }
}
