import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from './textures.js?v=13';

// v3 map: 560 x 560 m city with five zones joined by boulevards (v2 was a 190 x 190 m arena).
export const HALF = 280;                 // inner face of the boundary wall
const CELL = 16, GN = Math.ceil((HALF * 2) / CELL) + 2;
const CHUNK = 200;
const NAV = 7, NN = Math.ceil((HALF * 2) / NAV);

export const ZONES = [
  { name: 'DOWNTOWN', x0: -270, x1: -40, z0: 40, z1: 270, col: '#2ae8ff', lx: -160, lz: 160 },
  { name: 'SCRAPYARD', x0: 40, x1: 270, z0: 40, z1: 270, col: '#ffb02a', lx: 160, lz: 160 },
  { name: 'FREEWAY', x0: 40, x1: 270, z0: -270, z1: -40, col: '#ff3a8a', lx: 160, lz: -200 },
  { name: 'PARKING GARAGE', x0: -270, x1: -40, z0: -270, z1: -40, col: '#b066ff', lx: -160, lz: -215 },
  { name: 'TUNNEL', x0: -210, x1: -100, z0: -20, z1: 20, col: '#9fdcff', lx: -155, lz: 0 },
  { name: 'PLAZA', x0: -48, x1: 48, z0: -48, z1: 48, col: '#ffffff', lx: 0, lz: 0 },
];

export const ZONE_MOODS = {
  DOWNTOWN: { fog: 0x2b314d, hemiSky: 0x6c88dd, hemiGround: 0x2e2a38, fogMul: 1.0 },
  SCRAPYARD: { fog: 0x3f2d2b, hemiSky: 0x997a6e, hemiGround: 0x3f2c22, fogMul: 1.08 },
  FREEWAY: { fog: 0x3d2844, hemiSky: 0x8b74cc, hemiGround: 0x382634, fogMul: 0.94 },
  'PARKING GARAGE': { fog: 0x1e1f2a, hemiSky: 0x5c6888, hemiGround: 0x242228, fogMul: 1.35 },
  TUNNEL: { fog: 0x1a1c28, hemiSky: 0x4c6288, hemiGround: 0x222028, fogMul: 1.45 },
  PLAZA: { fog: 0x352947, hemiSky: 0x7b88d8, hemiGround: 0x342834, fogMul: 0.96 },
  STREETS: { fog: 0x382c46, hemiSky: 0x7888d4, hemiGround: 0x352a30, fogMul: 1.0 },
};

export class World {
  constructor(scene) {
    this.scene = scene;
    this.shapes = []; this.mapShapes = []; this.roads = [];
    this.grid = Array.from({ length: GN * GN }, () => []);
    this.pickupSpots = []; this.fireSpots = []; this.tunnelLights = []; this.animated = []; this.propSpots = []; this.spawns = [];
    this.batches = new Map(); this.chunks = []; this.statics = {};
    this.r = T.rng(909); this.dr = T.rng(4242); this.later = [];
    this.build();
    this.buildNav();
    // elevated route goals for roaming AI (freeway decks, garage levels, rooftops, warehouse & tunnel roofs)
    this.routeSpots = [[120, 8, -150], [215, 8, -150], [160, 8, -200], [-130, 6, -140], [-185, 12, -150], [-72, 9, 127], [-72, 8, 182], [228, 12, 232], [-155, 8, 0], [90, 5.2, 181]]
      .map(([x, y, z]) => ({ x, y, z })).filter(p => this.navNode(p.x, p.z, p.y) >= 0 && Math.abs(this.navPos(this.navNode(p.x, p.z, p.y)).y - p.y) < 2.5);
  }

  // ------------------------------------------------------------------ queries
  _local(o, x, z) { const dx = x - o.x, dz = z - o.z; return [dx * o.c - dz * o.s, dx * o.s + dz * o.c]; }
  _cell(x, z) {
    const i = Math.floor((x + HALF) / CELL) + 1, j = Math.floor((z + HALF) / CELL) + 1;
    if (i < 0 || j < 0 || i >= GN || j >= GN) return null;
    return this.grid[j * GN + i];
  }
  // top & bottom of shape o at (x,z), or null if outside its footprint
  _span(o, x, z, out) {
    const [lx, lz] = this._local(o, x, z);
    if (Math.abs(lx) > o.hx || Math.abs(lz) > o.hz) return false;
    if (o.ramp) { const t = (lx + o.hx) / (2 * o.hx); out.top = o.lo + (o.hi - o.lo) * t; out.bot = o.th === Infinity ? 0 : out.top - o.th; }
    else { out.top = o.top; out.bot = o.bot; }
    return true;
  }
  inBounds(x, z) { return x > -HALF && x < HALF && z > -HALF && z < HALF; }
  // highest surface that a car at height y would collide with (decks it fits under are ignored)
  heightAt(x, z, y = Infinity) {
    if (!this.inBounds(x, z)) return 100;
    const cell = this._cell(x, z), sp = this._sp; let h = 0;
    for (const o of cell) {
      if (o.dead || !this._span(o, x, z, sp)) continue;
      if (sp.bot > 0.05 && sp.bot >= y + 1.6) continue;
      if (sp.top > h) h = sp.top;
    }
    return h;
  }
  // surface a car at height y stands on (it can step up 0.9 m)
  floorAt(x, z, y) {
    if (!this.inBounds(x, z)) return 0;
    const cell = this._cell(x, z), sp = this._sp; let h = 0;
    for (const o of cell) {
      if (o.dead || !this._span(o, x, z, sp)) continue;
      if (sp.top <= y + 0.9 && sp.top > h) h = sp.top;
    }
    return h;
  }
  // lowest overhead surface above y (deck undersides)
  ceilAt(x, z, y) {
    if (!this.inBounds(x, z)) return Infinity;
    const cell = this._cell(x, z), sp = this._sp; let c = Infinity;
    for (const o of cell) {
      if (o.dead || !this._span(o, x, z, sp)) continue;
      if (sp.bot > y + 0.3 && sp.bot < c) c = sp.bot;
    }
    return c;
  }
  solidAt(x, y, z) {
    if (!this.inBounds(x, z)) return y < 100;
    const cell = this._cell(x, z), sp = this._sp;
    for (const o of cell) { if (!o.dead && this._span(o, x, z, sp) && y >= sp.bot && y < sp.top) return true; }
    return false;
  }
  segmentClear(a, b, step = 1.5) {
    const d = a.distanceTo(b), n = Math.max(1, Math.ceil(d / step));
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (this.solidAt(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t)) return false;
    }
    return true;
  }
  zoneAt(x, z) {
    for (let i = ZONES.length - 1; i >= 0; i--) { const Z = ZONES[i]; if (x >= Z.x0 && x <= Z.x1 && z >= Z.z0 && z <= Z.z1) return Z; }
    return null;
  }

  // ------------------------------------------------------------------ shapes
  _register(o, map = true) {
    o.r = Math.hypot(o.hx, o.hz) + 0.01;
    this.shapes.push(o); if (map) this.mapShapes.push(o);
    const i0 = Math.floor((o.x - o.r + HALF) / CELL) + 1, i1 = Math.floor((o.x + o.r + HALF) / CELL) + 1;
    const j0 = Math.floor((o.z - o.r + HALF) / CELL) + 1, j1 = Math.floor((o.z + o.r + HALF) / CELL) + 1;
    for (let j = Math.max(0, j0); j <= Math.min(GN - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(GN - 1, i1); i++) this.grid[j * GN + i].push(o);
    return o;
  }
  addSolid(x, z, w, d, top, rot = 0, bot = 0, map = true) {
    return this._register({ x, z, hx: w / 2, hz: d / 2, top, bot, rot, c: Math.cos(rot), s: Math.sin(rot) }, map);
  }
  // ramp rising from height lo to hi along world direction (dx,dz); th = slab thickness (Infinity = solid to the ground)
  addRamp(x, z, length, width, lo, hi, dx, dz, { th = Infinity, mat = 'ramp', lip = true } = {}) {
    const rot = Math.atan2(-dz, dx);
    const o = this._register({ x, z, hx: length / 2, hz: width / 2, lo, hi, th, rot, c: Math.cos(rot), s: Math.sin(rot), ramp: true });
    const hx = length / 2, shape = new THREE.Shape();
    if (th === Infinity) { shape.moveTo(-hx, 0); shape.lineTo(hx, 0); shape.lineTo(hx, hi); shape.lineTo(-hx, lo); }
    else { shape.moveTo(-hx, lo - th); shape.lineTo(hx, hi - th); shape.lineTo(hx, hi); shape.lineTo(-hx, lo); }
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
    g.translate(0, 0, -width / 2);
    const pos = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 4, pos.getZ(i) / 4);
    g.computeVertexNormals();
    g.applyMatrix4(new THREE.Matrix4().makeRotationY(rot)); g.translate(x, 0, z);
    this.addGeo(g, mat);
    if (lip) {
      const l = new THREE.BoxGeometry(0.25, 0.12, width * 0.96); l.translate(hx - 0.15, hi + 0.04, 0);
      l.applyMatrix4(new THREE.Matrix4().makeRotationY(rot)); l.translate(x, 0, z);
      this.addGeo(l, 'neonOrange', false);
      const l2 = new THREE.BoxGeometry(0.25, 0.08, width * 0.96); l2.translate(-hx + 0.3, lo + 0.03, 0);
      l2.applyMatrix4(new THREE.Matrix4().makeRotationY(rot)); l2.translate(x, 0, z);
      this.addGeo(l2, 'neonOrange', false);
    }
    return o;
  }

  // ------------------------------------------------------------------ geometry batching
  addGeo(g, mat, shadow = true) {
    const geo = g.index ? g.toNonIndexed() : g;
    const keep = mat === 'cend' ? ['position', 'normal', 'uv', 'color'] : ['position', 'normal', 'uv'];
    for (const k of Object.keys(geo.attributes)) if (!keep.includes(k)) geo.deleteAttribute(k);
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    geo.clearGroups();
    geo.computeBoundingBox();
    const c = geo.boundingBox.getCenter(new THREE.Vector3());
    const ci = Math.floor((c.x + HALF + 60) / CHUNK), cj = Math.floor((c.z + HALF + 60) / CHUNK);
    const key = `${mat}|${shadow ? 1 : 0}|${ci},${cj}`;
    let b = this.batches.get(key); if (!b) this.batches.set(key, (b = { mat, shadow, geos: [] }));
    b.geos.push(geo);
  }
  // box with world-scaled UVs (tile = metres per texture repeat). faces: [+x,-x,+y,-y,+z,-z]
  boxGeo(w, h, d, tile = 4, unit = false) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (!unit) {
      const uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
      const tu = Array.isArray(tile) ? tile[0] : tile, tv = Array.isArray(tile) ? tile[1] : tile;
      for (let i = 0; i < uv.count; i++) { const f = Math.floor(i / 4); uv.setXY(i, uv.getX(i) * dims[f][0] / tu, uv.getY(i) * dims[f][1] / tv); }
    }
    return g.toNonIndexed();
  }
  _faces(g, faces) {
    const out = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) {
      const a = g.attributes[name], n = a.itemSize, arr = new Float32Array(faces.length * 6 * n);
      faces.forEach((f, k) => arr.set(a.array.subarray(f * 6 * n, (f + 1) * 6 * n), k * 6 * n));
      out.setAttribute(name, new THREE.BufferAttribute(arr, n));
    }
    return out;
  }
  // visual box; mat = material key or {side, top}
  box(x, y, z, w, h, d, mat, rot = 0, tile = 4, shadow = true, unit = false) {
    const g = this.boxGeo(w, h, d, tile, unit);
    const m4 = new THREE.Matrix4().makeRotationY(rot).setPosition(x, y, z);
    if (typeof mat === 'string') { g.applyMatrix4(m4); this.addGeo(g, mat, shadow); return; }
    const sides = this._faces(g, [0, 1, 4, 5]), top = this._faces(g, [2]);
    sides.applyMatrix4(m4); top.applyMatrix4(m4);
    this.addGeo(sides, mat.side, shadow); this.addGeo(top, mat.top, shadow);
  }
  // solid block + visual
  block(x, z, w, d, h, mat, rot = 0, tile = 4, bot = 0) {
    this.addSolid(x, z, w, d, h, rot, bot);
    this.box(x, bot + (h - bot) / 2, z, w, h - bot, d, mat, rot, tile);
  }
  deck(x, z, w, d, top, th, mat = { side: 'concrete', top: 'deckTop' }) {
    this.addSolid(x, z, w, d, top, 0, top - th);
    this.box(x, top - th / 2, z, w, th, d, mat, 0, 4);
    // underside
    const u = this.boxGeo(w, 0.01, d, 6); const f = this._faces(u, [3]); f.translate(x, top - th, z); this.addGeo(f, 'dark', false);
  }
  paint(x, z, w, d, mat = 'paintW', y = 0.025, rot = 0) {
    const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2);
    if (rot) g.rotateY(rot);
    g.translate(x, y, z); this.addGeo(g, mat, false);
  }
  crater(x, z, size = 7, y = 0.032) {
    const g = new THREE.PlaneGeometry(size, size); g.rotateX(-Math.PI / 2);
    g.rotateY((x * 1.37 + z * 0.83) % 6.28); g.translate(x, y, z);
    this.addGeo(g, 'crater', false);
  }
  beacon(x, y, z, col = 0xff2218, phase = 0, rad = 0.42) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(rad, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(3.6) }));
    m.position.set(x, y, z); m.userData.noShadow = true; this.scene.add(m); this.lodObjs.push(m);
    this.animated.push(t => { const f = (t * 1.6 + phase) % 1; m.visible = f < 0.48; });
  }
  sign(text, color, x, y, z, w, h, faceX, faceZ, flicker = 0) {
    const mat = new THREE.MeshBasicMaterial({ map: T.skylineSign(text, color), transparent: true, blending: THREE.AdditiveBlending, color: new THREE.Color(1.85, 1.85, 1.85), depthWrite: false });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z); m.lookAt(x + faceX, y, z + faceZ); this.scene.add(m);
    this.lodObjs.push(m);
    if (flicker > 0) {
      const ph = (x * 0.13 + z * 0.17) % 10;
      this.animated.push(t => {
        const s = Math.sin(t * 19.3 + ph) * Math.sin(t * 7.1 + ph * 2.1);
        const dim = s > 0.86 ? (0.35 + (1 - flicker) * 0.45) : 1.0;
        mat.color.setScalar(1.85 * dim);
      });
    }
  }
  highwaySign(line1, line2, accent, x, y, z, w, h, faceX, faceZ) {
    const rot = Math.atan2(faceX, faceZ);
    const L = Math.hypot(faceX, faceZ) || 1, nx = faceX / L, nz = faceZ / L;
    // Steel backing board
    this.box(x - nx * 0.16, y, z - nz * 0.16, w + 0.35, h + 0.35, 0.22, 'char', rot, 4, false);
    const tex = T.highwayGantryTex(line1, line2, accent);
    const mat = new THREE.MeshStandardMaterial({ map: tex, emissive: new THREE.Color(0xffffff), emissiveMap: tex, emissiveIntensity: 0.42, roughness: 0.65, metalness: 0.22 });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z); m.lookAt(x + faceX, y, z + faceZ); m.userData.noShadow = true;
    this.scene.add(m); this.lodObjs.push(m);
  }
  wire(x0, y0, z0, x1, y1, z1, sag = 0.85, r = 0.045, segs = 4) {
    const up = new THREE.Vector3(0, 1, 0), a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), mid = new THREE.Vector3(), q = new THREE.Quaternion();
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs, t1 = (i + 1) / segs;
      a.set(x0 + (x1 - x0) * t0, y0 + (y1 - y0) * t0 - Math.sin(t0 * Math.PI) * sag, z0 + (z1 - z0) * t0);
      b.set(x0 + (x1 - x0) * t1, y0 + (y1 - y0) * t1 - Math.sin(t1 * Math.PI) * sag, z0 + (z1 - z0) * t1);
      d.subVectors(b, a); const len = d.length(); if (len < 0.01) continue;
      mid.addVectors(a, b).multiplyScalar(0.5);
      q.setFromUnitVectors(up, d.normalize());
      const g = new THREE.CylinderGeometry(r, r, len, 4, 1, true);
      g.applyMatrix4(new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)));
      this.addGeo(g, 'cable', false);
    }
  }
  searchlight(x, y, z, col = 0x8cc8ff, phase = 0, height = 165, baseR = 0.75, topR = 13.5, sweep = 0.34) {
    if (!this._beamTex) this._beamTex = T.searchlightBeamTex();
    const piv = new THREE.Group(); piv.position.set(x, y, z);
    const geo = new THREE.CylinderGeometry(topR, baseR, height, 14, 1, true);
    geo.translate(0, height / 2, 0);
    const mat = new THREE.MeshBasicMaterial({ map: this._beamTex, color: col, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const cone = new THREE.Mesh(geo, mat); cone.renderOrder = 3; cone.userData.noShadow = true;
    piv.add(cone); this.scene.add(piv);
    this.animated.push(t => {
      piv.rotation.x = Math.sin(t * 0.28 + phase) * sweep;
      piv.rotation.z = Math.cos(t * 0.21 + phase * 1.7) * sweep;
    });
  }
  mprop(name, x, y, z, rot = 0, sx = 1, sy = sx, sz = sx, { liteSkip = false, parent = null, solid = null } = {}) {
    if (solid) this.addSolid(x, z, solid[0], solid[1], y + solid[2], rot, y > 0.4 ? y : 0);
    this.later.push((K, MP) => {
      if (!MP || (liteSkip && this.lite)) return;
      const src = MP.get('prop__' + name); if (!src) return;
      const obj = src.clone(true);
      obj.position.set(x, y, z); obj.rotation.set(0, rot, 0); obj.scale.set(sx, sy, sz);
      obj.traverse(o => {
        if (o.isMesh) {
          o.castShadow = false; o.receiveShadow = true;
          if (o.material && 'envMapIntensity' in o.material) o.material.envMapIntensity = 1.05;
        }
      });
      if (parent) parent.add(obj);
      else { obj.matrixAutoUpdate = false; obj.updateMatrix(); this.scene.add(obj); this.lodObjs.push(obj); }
    });
  }
  pick(x, z, type, y = Infinity) { this.pickupSpots.push({ x, z, type, ylevel: y }); }
  prop(type, x, z, y = Infinity, rot = 0) { this.propSpots.push({ type, x, z, ylevel: y, rot }); }

  finalize() {
    // shadow casting uses separate position-only meshes in 60 m cells on layer 1 (only the sun's shadow camera sees them):
    // a handful of shadow draws instead of one per material per chunk
    const SC = 60, cast = new Map();
    for (const b of this.batches.values()) {
      if (b.shadow) for (const x of b.geos) {
        const bb = x.boundingBox, k = Math.floor((bb.min.x + bb.max.x) / 2 / SC) + ',' + Math.floor((bb.min.z + bb.max.z) / 2 / SC);
        const pg = new THREE.BufferGeometry(); pg.setAttribute('position', x.attributes.position.clone());
        (cast.get(k) || cast.set(k, []).get(k)).push(pg);
      }
      const g = mergeGeometries(b.geos, false);
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, this.mat[b.mat]);
      m.castShadow = false; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix();
      this.scene.add(m); this.chunks.push(m);
      for (const x of b.geos) x.dispose();
    }
    for (const pg of this.proxies || []) { const bb = pg.boundingBox, k = Math.floor((bb.min.x + bb.max.x) / 2 / SC) + ',' + Math.floor((bb.min.z + bb.max.z) / 2 / SC); (cast.get(k) || cast.set(k, []).get(k)).push(pg); }
    this.proxies = [];
    const cmat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
    this.casters = [];
    for (const list of cast.values()) {
      const g = mergeGeometries(list, false); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, cmat); m.castShadow = true; m.receiveShadow = false; m.layers.set(1); m.matrixAutoUpdate = false; m.updateMatrix();
      this.scene.add(m); this.casters.push(m); for (const x of list) x.dispose();
    }
    this.batches.clear();
  }
  // distance culling for chunks & signs (frustum culling handles the rest)
  setDrawDistance(d) { this.drawDist = d; }
  cull(cam) {
    const d = this.drawDist || 400;
    for (const m of this.chunks) { const s = m.geometry.boundingSphere; m.visible = s.center.distanceTo(cam) - s.radius < d; }
    for (const m of this.lodObjs) m.visible = m.position.distanceTo(cam) < d;
  }

  // ------------------------------------------------------------------ build
  build() {
    const S = this.scene, r = this.r;
    this.lodObjs = [];
    const rep = (t, n = 1) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(n, n); return t; };
    // Poly Haven CC0 surfaces (assets/tex); albedo maps are sRGB, normal maps linear
    const TL = new THREE.TextureLoader(), ph = (n, srgb = true) => { const t = TL.load(`assets/tex/${n}.jpg?v=13`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
    const phm = (n, opts = {}) => new THREE.MeshStandardMaterial({ map: ph(n + '_diff'), normalMap: ph(n + '_nor', false), normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.9, ...opts });
    const deckT = rep(T.concreteTexture(17, '#55575c'));
    const wins = [1, 2, 3].map(i => rep(T.windowsTexture(i)));
    const bld = wins.map((w, i) => new THREE.MeshStandardMaterial({ color: [0x1b1f27, 0x221d1c, 0x1a2024][i], roughness: 0.6, metalness: 0.35, emissive: 0xffffff, emissiveMap: w, emissiveIntensity: 0.95 }));
    this.mat = {
      concrete: phm('painted', { color: 0x767880 }),
      dark: phm('concrete', { color: 0x484a52 }),
      char: new THREE.MeshStandardMaterial({ color: 0x1b1b20, roughness: 0.95, metalness: 0.08 }),
      ramp: phm('rust', { color: 0x928880, roughness: 0.78, metalness: 0.35 }),
      roof: phm('concrete', { color: 0x42444a }),
      walk: phm('concrete', { color: 0x7e7c78 }),
      deckTop: phm('concrete', { color: 0x5c5e64, roughness: 0.82 }),
      barrier: phm('painted', { color: 0x948e82, roughness: 0.88 }),
      metal: phm('corrugated', { color: 0x60646e, roughness: 0.52, metalness: 0.72 }),
      rust: phm('rust', { color: 0xa27c66, roughness: 0.84, metalness: 0.44 }),
      rebar: new THREE.MeshStandardMaterial({ color: 0x5e3422, roughness: 0.82, metalness: 0.74 }),
      cable: new THREE.MeshStandardMaterial({ color: 0x181a20, roughness: 0.72, metalness: 0.58 }),
      yellow: new THREE.MeshStandardMaterial({ color: 0xb28416, roughness: 0.60, metalness: 0.45 }),
      hazard: new THREE.MeshStandardMaterial({ map: T.hazardChevronTex(), roughness: 0.72, metalness: 0.32 }),
      shutter: new THREE.MeshStandardMaterial({ map: T.shutterTex(), roughness: 0.76, metalness: 0.48 }),
      bld0: bld[0], bld1: bld[1], bld2: bld[2],
      paintW: new THREE.MeshStandardMaterial({ color: 0xb4b2ac, roughness: 0.82, transparent: true, opacity: 0.68, polygonOffset: true, polygonOffsetFactor: -2 }),
      paintY: new THREE.MeshStandardMaterial({ color: 0xc2921e, roughness: 0.82, transparent: true, opacity: 0.74, polygonOffset: true, polygonOffsetFactor: -2 }),
      crosswalk: new THREE.MeshStandardMaterial({ map: T.crosswalkTex(), transparent: true, opacity: 0.86, roughness: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
      manhole: new THREE.MeshStandardMaterial({ map: T.manholeTex(), transparent: true, roughness: 0.64, metalness: 0.72, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
      helipad: new THREE.MeshStandardMaterial({ map: T.helipadTex(), transparent: true, opacity: 0.92, roughness: 0.80, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
      emblem: new THREE.MeshStandardMaterial({ map: T.arenaEmblemTex(), transparent: true, opacity: 0.88, roughness: 0.82, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
      crater: new THREE.MeshBasicMaterial({ map: T.craterDecal(), transparent: true, opacity: 0.86, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }),
      grate: new THREE.MeshStandardMaterial({ map: T.grateTexture(), roughness: 0.65, metalness: 0.72, polygonOffset: true, polygonOffsetFactor: -2 }),
      neonCyan: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 2.6, 3.2) }),
      neonPink: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 0.35, 1.8) }),
      neonOrange: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.5, 1.2, 0.2) }),
      neonPurple: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 0.5, 3.4) }),
      neonRed: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 0.28, 0.22) }),
      flameCore: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.8, 1.35, 0.22) }),
      lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.8, 2.2) }),
      // garage interior: slightly self-lit surfaces fake the bounce light from the ceiling strips
      oil: new THREE.MeshStandardMaterial({ color: 0x07080a, roughness: 0.26, metalness: 0.22, transparent: true, opacity: 0.86, polygonOffset: true, polygonOffsetFactor: -2 }),
      gFloor: new THREE.MeshStandardMaterial({ map: deckT, color: 0x9c988e, roughness: 0.78, emissive: 0x1e1c16, polygonOffset: true, polygonOffsetFactor: -1 }),
      gCeil: new THREE.MeshStandardMaterial({ color: 0x62626a, roughness: 0.9, emissive: 0x202028, side: THREE.DoubleSide }),
      gLamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.5, 1.35) }),
    };
    this.cmats = {};

    // ground: rain-slicked cracked asphalt with battle-scarred soot streaks, darkened wet albedo, and flattened puddle normals
    const G = HALF * 2 + 20;
    const gTex = ph('asphalt_diff'); gTex.repeat.set(G / 9, G / 9);
    const nrm = ph('asphalt_nor', false); nrm.repeat.set(G / 9, G / 9);
    const rough = rep(T.puddleRoughness(80, 0, -10), G / 80);
    const groundMat = new THREE.MeshStandardMaterial({ map: gTex, color: 0x66666e, normalMap: nrm, normalScale: new THREE.Vector2(0.72, 0.72), roughness: 1, roughnessMap: rough, metalness: 0.06 });
    groundMat.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWorldPosG;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWorldPosG = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWorldPosG;')
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          float wetMask = smoothstep(0.66, 0.36, roughnessFactor);
          float macroG = 0.85 + 0.24 * (sin(vWorldPosG.x * 0.023 + sin(vWorldPosG.z * 0.017) * 1.6) * 0.5 + 0.5);
          // Subtle domain-warped asphalt crack veins + dark road-center tire/oil grime
          vec2 cp = vWorldPosG.xz * 0.16;
          float w1 = sin(cp.x * 1.7 + sin(cp.y * 2.3) * 1.4);
          float w2 = sin(cp.y * 1.9 + cos(cp.x * 2.1) * 1.3);
          float crack = (1.0 - smoothstep(0.0, 0.055, abs(w1 + w2 * 0.65))) * 0.28;
          float roadWear = (exp(-abs(vWorldPosG.x) * 0.11) + exp(-abs(vWorldPosG.z) * 0.11)) * 0.12;
          diffuseColor.rgb *= macroG * (1.0 - crack - roadWear) * mix(1.0, 0.60, wetMask);`
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#ifdef USE_NORMALMAP_OBJECTSPACE
            normal = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
            #ifdef FLIP_SIDED
              normal = - normal;
            #endif
            #ifdef DOUBLE_SIDED
              normal = normal * faceDirection;
            #endif
            normal = normalize( normalMatrix * normal );
          #elif defined( USE_NORMALMAP_TANGENTSPACE )
            vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
            mapN.xy *= normalScale * mix(1.0, 0.12, smoothstep(0.66, 0.36, roughnessFactor));
            normal = normalize( tbn * mapN );
          #elif defined( USE_BUMPMAP )
            normal = perturbNormalArb( - vViewPosition, normal, dHdxy_fwd(), faceDirection );
          #endif`
        );
    };
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(G, G), groundMat);
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; S.add(ground);
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600), new THREE.MeshStandardMaterial({ color: 0x16171d, roughness: 1 }));
    outer.rotation.x = -Math.PI / 2; outer.position.y = -0.05; S.add(outer);

    this.buildRoads();
    this.buildWalls();
    this.buildPlaza();
    this.buildDowntown();
    this.buildScrapyard();
    this.buildFreeway();
    this.buildGarage();
    this.buildTunnel();
    this.buildSkyline();
    this.buildOuter();
    if (!(typeof location !== 'undefined' && location.search.includes('nov6map'))) this.buildV6(); // hidden A/B flag for metrics

    for (const s of this.pickupSpots) s.y = this.floorAt(s.x, s.z, s.ylevel === Infinity ? 99 : s.ylevel);
    for (const s of this.propSpots) s.y = this.floorAt(s.x, s.z, s.ylevel === Infinity ? 99 : s.ylevel);
  }

  buildRoads() {
    // boulevards (N-S along x=0, E-W along z=0) with dashed yellow centre lines
    const dash = (x0, z0, x1, z1, mat, len = 4, gap = 6) => {
      const L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L;
      for (let t = 0; t < L; t += len + gap) {
        const cx = x0 + ux * (t + len / 2), cz = z0 + uz * (t + len / 2);
        this.paint(cx, cz, Math.abs(ux) > 0.5 ? len : 0.3, Math.abs(ux) > 0.5 ? 0.3 : len, mat);
      }
    };
    for (const s of [-1, 1]) {
      dash(0, s * 50, 0, s * 275, 'paintY'); dash(s * 50, 0, s * 275, 0, 'paintY');
      for (const e of [-13, 13]) { this.paint(e, s * 162, 0.25, 226, 'paintW'); this.paint(s * 162, e, 226, 0.25, 'paintW'); }
      // Weathered crosswalks spanning perpendicular across all 4 boulevard approaches to Plaza
      this.paint(0, s * 47.5, 4.6, 24, 'crosswalk', 0.028, Math.PI / 2);
      this.paint(s * 47.5, 0, 4.6, 24, 'crosswalk', 0.028, 0);
      // City cast-iron manhole covers spaced cleanly along boulevards
      for (let t = 78; t <= 248; t += 44) {
        this.paint(s * 4.5, s * t, 1.45, 1.45, 'manhole', 0.027);
        this.paint(s * t, -s * 4.5, 1.45, 1.45, 'manhole', 0.027);
      }
    }
    // Overhead steel boulevard highway gantries framing all 4 approaches into the Plaza
    this.mprop('arch_truss', 0, 0, 56, 0, 1.94, 1.22, 1.1);
    this.highwaySign('DOWNTOWN ←', 'SCRAPYARD →', '#2ae8ff', 0, 8.6, 56.75, 11.5, 3.6, 0, 1);
    this.highwaySign('THE PIT ↓', 'NO MERCY ZONE', '#ff3a5a', 0, 8.6, 55.25, 11.5, 3.6, 0, -1);

    this.mprop('arch_truss', 0, 0, -56, 0, 1.94, 1.22, 1.1);
    this.highwaySign('SCRAPYARD 9', 'ENTER THE PIT ↑', '#ffb02a', 0, 8.6, -56.75, 11.5, 3.6, 0, -1);
    this.highwaySign('FREEWAY 9 →', 'GARAGE ←', '#ff3a8a', 0, 8.6, -55.25, 11.5, 3.6, 0, 1);

    this.mprop('arch_truss', 56, 0, 0, Math.PI / 2, 1.94, 1.22, 1.1);
    this.highwaySign('SCRAPYARD ←', 'FREEWAY →', '#ffb02a', 56.75, 8.6, 0, 11.5, 3.6, 1, 0);
    this.highwaySign('CENTRAL PLAZA', 'DANGER AHEAD', '#ff3a5a', 55.25, 8.6, 0, 11.5, 3.6, -1, 0);

    this.mprop('arch_truss', -56, 0, 0, Math.PI / 2, 1.94, 1.22, 1.1);
    this.highwaySign('TUNNEL 9 →', 'DOWNTOWN ←', '#9fdcff', -56.75, 8.6, 0, 11.5, 3.6, -1, 0);
    this.highwaySign('PLAZA ARENA', 'KILL OR DIE', '#ff2a8a', -55.25, 8.6, 0, 11.5, 3.6, 1, 0);

    this.roads.push([0, 0, 26, 560], [0, 0, 560, 26]);
    // perimeter ring road markings
    for (const s of [-1, 1]) { dash(-262, s * 268, 262, s * 268, 'paintW'); dash(s * 268, -262, s * 268, 262, 'paintW'); }
  }

  buildWalls() {
    const H = 10, T2 = 4, L = HALF * 2 + T2 * 2;
    for (const [x, z, w, d] of [[0, HALF + T2 / 2, L, T2], [0, -HALF - T2 / 2, L, T2], [HALF + T2 / 2, 0, T2, L], [-HALF - T2 / 2, 0, T2, L]]) {
      this.addSolid(x, z, w, d, H, 0, 0, false);
      this.box(x, H / 2, z, w, H, d, { side: 'concrete', top: 'dark' }, 0, [6, 6]);
      const ix = x - Math.sign(x) * (T2 / 2 + 0.05), iz = z - Math.sign(z) * (T2 / 2 + 0.05);
      this.box(ix, H - 0.8, iz, w > d ? w : 0.3, 0.3, w > d ? 0.3 : d, 'neonCyan', 0, 4, false);
      this.box(ix, 1.2, iz, w > d ? w : 0.3, 0.2, w > d ? 0.3 : d, 'neonPink', 0, 4, false);
      // Distressed industrial yellow/black hazard chevron stripe band along arena perimeter walls
      this.box(ix, 2.15, iz, w > d ? w : 0.14, 0.72, w > d ? 0.14 : d, 'hazard', 0, [4, 0.72], false);
      for (let t = -HALF + 10; t < HALF; t += 20) {
        if (w > d) this.box(t, 5.5, iz, 6, 0.6, 0.12, 'yellow', 0, 4, false); else this.box(ix, 5.5, t, 0.12, 0.6, 6, 'yellow', 0, 4, false);
      }
    }
    const ads = [['SCRAPYARD 9', '#ff2a8a'], ['KRANK OIL', '#ffb02a'], ['NO RULES', '#2ae8ff'], ['JUNK KINGS', '#b066ff'], ['NITRO', '#2ae8ff'], ['WRECK IT', '#ff3a4a'], ['DEAD END', '#ffb02a'], ['LAST LAP', '#2ae8ff']];
    ads.forEach(([t, c], i) => {
      const side = i % 4, off = (i < 4 ? -1 : 1) * (60 + (i % 3) * 40), inner = HALF - 0.1;
      const p = [[off, inner], [inner, off], [off, -inner], [-inner, off]][side];
      this.sign(t, c, p[0], 7, p[1], 24, 6, -p[0], -p[1], i % 2 ? 0.45 : 0);
    });
    // Corner flood-light towers crowned with searchlight cannons & sweeping volumetric night-sky beams!
    let si = 0;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = sx * (HALF - 5), z = sz * (HALF - 5);
      this.block(x, z, 2, 2, 24, 'metal');
      this.box(x - sx * 1.5, 24, z - sz * 1.5, 5, 1.6, 1.4, 'metal', Math.atan2(sx, sz));
      this.box(x - sx * 2.3, 24, z - sz * 2.3, 4.4, 1.2, 0.1, 'lamp', Math.atan2(sx, sz), 4, false);
      this.mprop('searchlight', x, 24.8, z, Math.atan2(-sx, -sz), 1.35);
      this.searchlight(x, 26.2, z, si % 2 === 0 ? 0x8cc8ff : 0xffb878, si * 1.65, 220, 0.9, 18, 0.36);
      si++;
    }
  }

  buildPlaza() {
    const h = 4, P = 13;
    this.block(0, 0, P * 2, P * 2, h, { side: 'concrete', top: 'dark' }, 0, 6);
    for (const [x, z, w, d] of [[0, P, P * 2, 0.3], [0, -P, P * 2, 0.3], [P, 0, 0.3, P * 2], [-P, 0, 0.3, P * 2]]) this.box(x, h + 0.05, z, w, 0.2, d, 'neonPink', 0, 4, false);
    // Hazard chevron skirt around raised battle deck sides
    for (const [x, z, w, d] of [[0, P + 0.06, P * 2, 0.1], [0, -P - 0.06, P * 2, 0.1], [P + 0.06, 0, 0.1, P * 2], [-P - 0.06, 0, 0.1, P * 2]]) this.box(x, h - 0.48, z, w, 0.65, d, 'hazard', 0, [3.2, 0.65], false);
    // Iconic Twisted Metal blood-red & bone-white skull-and-crosshair arena emblem across the central deck!
    this.paint(0, 0, 21.5, 21.5, 'emblem', h + 0.045);
    // Low perimeter iron bollards & rails on E/W edges
    for (const sx of [-1, 1]) {
      for (let zz = -P + 2; zz <= P - 2; zz += 4.2) this.box(sx * (P - 0.35), h + 0.55, zz, 0.22, 1.1, 0.22, 'rebar', 0, 2, false);
      this.box(sx * (P - 0.35), h + 0.95, 0, 0.14, 0.14, P * 1.85, 'rebar', 0, 4, false);
    }
    this.addRamp(0, P + 9, 18, 12, 0, h, 0, -1);
    this.addRamp(0, -P - 9, 18, 12, 0, h, 0, 1);
    // Monumental steel truss arches framing both North & South Plaza entrance ramps
    for (const sz of [-1, 1]) {
      this.mprop('arch_truss', 0, 0, sz * (P + 18.2), 0, 1.18, 1.1, 1.0);
      this.sign(sz > 0 ? 'ENTER THE PIT' : 'SCRAPYARD 9', sz > 0 ? '#ff2a5a' : '#ffb02a', 0, 8.6, sz * (P + 18.9), 13.5, 3.0, 0, sz, 0.55);
      // Angled spiked roadblock barricades flanking ramp shoulders
      for (const sx of [-1, 1]) this.mprop('barricade', sx * 8.4, 0, sz * (P + 16.5), sz > 0 ? sx * 0.22 : Math.PI - sx * 0.22, 1.05, 1.05, 1.05, { liteSkip: true });
    }
    // Central War-Totem obelisk + twin plaza searchlights sweeping the storm clouds
    this.block(0, 0, 3, 3, h + 11, 'metal', Math.PI / 4);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(4.5, 0.18, 8, 64), this.mat.neonCyan);
    ring.position.y = h + 12.5; ring.rotation.x = Math.PI / 2; this.scene.add(ring);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.14, 8, 64), this.mat.neonPink);
    ring2.position.y = h + 13.5; ring2.rotation.x = Math.PI / 2; this.scene.add(ring2);
    this.animated.push(t => { ring.rotation.y = t * 0.7; ring.rotation.x = Math.PI / 2 + Math.sin(t) * 0.25; ring2.rotation.x = Math.PI / 2 + Math.cos(t * 1.3) * 0.3; });
    for (const [sx, ph, col] of [[-1, 0.4, 0x2ae8ff], [1, 2.8, 0xff4a8a]]) {
      this.mprop('searchlight', sx * 10.6, h, 0, sx > 0 ? -Math.PI / 2 : Math.PI / 2, 0.95);
      this.searchlight(sx * 10.6, h + 1.4, 0, col, ph, 150, 0.65, 12, 0.38);
    }
    // 4 Corner Arena Pillars crowned with flaming spiked iron fire-braziers!
    for (const [x, z] of [[26, 26], [-26, 26], [26, -26], [-26, -26]]) {
      this.block(x, z, 2.4, 2.4, 9, 'concrete');
      this.box(x, 8.2, z, 2.6, 0.25, 2.6, 'neonOrange', 0, 4, false);
      this.box(x, 1.4, z, 2.52, 0.7, 2.52, 'hazard', 0, [2.5, 0.7], false);
      this.mprop('brazier', x, 9.0, z, Math.atan2(x, z), 1.18);
      this.fireSpots.push(new THREE.Vector3(x, 10.15, z));
      this.beacon(x, 11.2, z, 0xff3a18, (x + z) * 0.02, 0.28);
    }
    // Scorched battle craters & gritty flickering TM2 neon combat banners facing boulevards
    for (const [cx, cz, cs] of [[22, -8, 8.5], [-21, 14, 9.0], [16, 28, 7.5], [-28, -18, 8.0], [0, 36, 7.0]]) this.crater(cx, cz, cs);
    this.sign('NO MERCY', '#ff2a5a', 0, h + 7.4, P - 1.5, 13, 3.2, 0, 1, 0.65);
    this.sign('KILL BOX', '#ffb02a', 0, h + 7.4, -P + 1.5, 13, 3.2, 0, -1, 0.55);
    this.addRamp(36, 0, 8, 6, 0, 2.2, 1, 0); this.addRamp(-36, 0, 8, 6, 0, 2.2, -1, 0);
    this.pick(8, 8, 'missile', 9); this.pick(-8, -8, 'health', 9);
    this.pick(34, 34, 'ammo'); this.pick(-34, 34, 'mine'); this.pick(34, -34, 'flame'); this.pick(-34, -34, 'turbo');
    for (const [x, z] of [[18, 40], [-18, 40], [40, -18], [-40, 18], [20, -40], [-20, -40]]) this.prop('crate', x, z);
    for (const [x, z] of [[40, 40], [-40, -40], [40, -40], [-40, 40]]) this.prop('barrel', x, z);
    this.spawns.push({ x: 0, z: -56, heading: 0 }, { x: -99.5, z: 58, heading: 0, player: true });
  }

  building(x, z, w, d, h, flat = false) {
    const i = Math.floor(this.r() * 3);
    this.addSolid(x, z, w, d, h);
    this.later.push(K => K && !flat ? this.kitBuilding(K.city, x, z, w, d, h) : this.box(x, h / 2, z, w, h, d, { side: 'bld' + i, top: 'roof' }, 0, [18, 36]));
    if (h > 20 && this.r() < 0.5) this.box(x, h + 0.15, z, w * 0.7, 0.3, 0.3, this.r() < 0.5 ? 'neonCyan' : 'neonPink', 0, 4, false);
    // Tall skyscrapers get blinking red rooftop aviation strobe beacons + rooftop vent/antenna silhouette
    if (!flat && h > 42) {
      this.box(x, h + 2.5, z, 0.35, 5, 0.35, 'rebar', 0, 4, false);
      this.beacon(x, h + 5.2, z, 0xff1e18, (x * 0.03 + z * 0.05) % 1, 0.52);
    }
  }

  buildDowntown() {
    const r = this.r, B = 38;
    const xs = [-72, -127, -182, -237], zs = [72, 127, 182, 237];
    for (const x of xs) for (const z of zs) {
      this.addSolid(x, z, B + 4, B + 4, 0.22, 0, 0, false);
      this.box(x, 0.11, z, B + 4, 0.22, B + 4, { side: 'concrete', top: 'walk' }, 0, 4);
      const key = `${x},${z}`;
      if (key === '-72,72') { // ramp block: rooftop route start
        this.addRamp(x, z, B, B - 6, 0.3, 10, 0, 1, { mat: 'ramp' });
        this.box(x - B / 2 + 1.5, 5.5, z, 3, 11, B, { side: 'bld1', top: 'roof' }, 0, [18, 36]); this.addSolid(x - B / 2 + 1.5, z, 3, B, 11);
        this.box(x + B / 2 - 1.5, 5.5, z, 3, 11, B, { side: 'bld1', top: 'roof' }, 0, [18, 36]); this.addSolid(x + B / 2 - 1.5, z, 3, B, 11);
        // Corrugated steel blast shutters along base of ramp tunnel walls
        this.box(x - B / 2 - 0.08, 1.8, z, 0.14, 3.2, B * 0.78, 'shutter', 0, [4, 3.2], false);
        this.box(x + B / 2 + 0.08, 1.8, z, 0.14, 3.2, B * 0.78, 'shutter', 0, [4, 3.2], false);
        continue;
      }
      if (key === '-72,127') {
        this.building(x, z, B, B, 9, true);
        this.addRamp(x, z + B / 2 - 3, 6, 12, 9, 11.2, 0, 1, { th: 2 });
        this.pick(x + 10, z - 8, 'health');
        // Rooftop stunt-jump truss arch & industrial exhaust fan
        this.mprop('arch_truss', x, 9, z + B / 2 - 1.2, 0, 1.0, 0.95, 0.9);
        this.mprop('vent_fan', x - 13, 9, z - 12, 0, 1.15);
        continue;
      }
      if (key === '-72,182') {
        this.building(x, z, B, B, 8, true);
        this.pick(x, z, 'super'); this.pick(x - 10, z + 10, 'missile');
        this.mprop('vent_fan', x + 13, 8, z - 12, Math.PI, 1.15);
        continue;
      }
      if (key === '-182,127' || key === '-127,237') { // pocket park -> gritty urban battle courtyard!
        this.block(x, z, 6, 6, 1.2, { side: 'concrete', top: 'walk' });
        this.box(x, 0.55, z, 6.12, 0.5, 6.12, 'hazard', 0, [3, 0.5], false);
        // Burning twisted skeletal car wreck mounted dramatically atop the courtyard plinth!
        this.mprop('wreck_hulk', x, 1.2, z, key === '-182,127' ? 0.55 : -0.7, 1.05);
        this.fireSpots.push(new THREE.Vector3(x, 2.35, z));
        // Flaming iron braziers + spiked barricades on courtyard corners
        for (const sx of [-1, 1]) {
          this.mprop('brazier', x + sx * 14, 0.22, z - sx * 14, 0, 0.92, 0.92, 0.92, { liteSkip: true });
          this.mprop('barricade', x + sx * 15, 0.22, z + sx * 12, sx * 0.7, 1.0, 1.0, 1.0, { liteSkip: true });
        }
        for (let k = 0; k < 4; k++) this.prop('crate', x - 12 + r() * 24, z - 12 + r() * 24, 1);
        this.prop('barrel', x + 12, z - 12, 1); this.prop('barrel', x - 12, z + 12, 1);
        this.pick(x + 10, z + 10, key === '-182,127' ? 'missile' : 'health', 1);
        continue;
      }
      const t = r();
      if (t < 0.3) this.building(x, z, B - 4, B - 4, 24 + r() * 40);
      else if (t < 0.65) { // split by an alley
        const along = r() < 0.5, half = (B - 7) / 2;
        for (const s of [-1, 1]) {
          const ox = along ? s * (half / 2 + 3.5) : 0, oz = along ? 0 : s * (half / 2 + 3.5);
          this.building(x + ox, z + oz, along ? half : B - 2, along ? B - 2 : half, 14 + r() * 34);
        }
        if (r() < 0.6) this.pick(x, z, ['ammo', 'turbo', 'mine'][Math.floor(r() * 3)], 1);
      } else { // four towers with cross alleys
        const q = (B - 6) / 2;
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.building(x + sx * (q / 2 + 3), z + sz * (q / 2 + 3), q, q, 12 + r() * 30);
      }
    }
    // street props: lamp posts on corners, cones
    for (const x of xs) for (const z of zs) for (const sx of [-1, 1]) for (const sz of [-1, 1]) if (r() < 0.55) this.prop('lamp', x + sx * 20.5, z + sz * 20.5, 1);
    for (let k = 0; k < 14; k++) this.prop('cone', -60 - r() * 200, 98 + Math.floor(r() * 3) * 55 + (r() - 0.5) * 6);
    // v5: burnt wrecks along the kerbs (a few still burning), dumpsters, traffic lights on corners
    const near = (x, z, R) => this.pickupSpots.some(p => Math.hypot(p.x - x, p.z - z) < R) || this.spawns.some(p => Math.hypot(p.x - x, p.z - z) < R + 4) || [[-99.5, 58], [-154, 100], [-99, 210], [-230, 154]].some(([a, b]) => Math.hypot(x - a, z - b) < 14);
    const cars = ['sedan', 'hatchback-sports', 'taxi', 'police', 'van', 'suv', 'delivery'];
    for (let k = 0, n = 0; k < 80 && n < 18; k++) {
      const x = xs[Math.floor(r() * 4)], z = zs[Math.floor(r() * 4)], sx = r() < 0.5 ? -1 : 1, along = r() < 0.5, t = (r() - 0.5) * 26;
      const px = along ? x + t : x + sx * 23.3, pz = along ? z + sx * 23.3 : z + t;
      if (near(px, pz, 6) || this.heightAt(px, pz) > 0.3) continue;
      n++; const rot = (along ? 0 : Math.PI / 2) + (r() - 0.5) * 0.4;
      this.deco(cars[n % cars.length], 'car', px, pz, rot + Math.PI / 2, 1.9, 1.5, 4.2, { kit: 'cars', fb: 'rust', fire: n % 6 === 3 && Math.hypot(px + 99.5, pz - 58) > 45 });
    }
    for (const x of xs) for (const z of zs) for (const sx of [-1, 1]) {
      if (r() < 0.5) continue;
      const px = x + sx * 19.6, pz = z + (r() - 0.5) * 20;
      if (near(px, pz, 4) || this.heightAt(px, pz) > 0.3) continue;
      this.deco('dumpster', 'roads', px, pz, Math.PI / 2 * sx, 1.5, 1.25, 2.1, { y: 0.22, fb: 'metal' });
    }
    for (const x of xs) for (const z of zs) for (const [sx, sz] of [[1, 1], [-1, -1]]) {
      if (r() < 0.4) continue;
      this.deco('traffic-light', 'roads', x + sx * 20.2, z + sz * 20.2, Math.atan2(sx, sz) + Math.PI, 0.5, 6.2, 1.9, { y: 0.22, solid: true, sw: 0.5, sd: 0.5, fb: null });
    }
    // v7.5 TM:Black & TM2 Downtown street realism: storm grates, manholes, crosswalks, hydrants, overhead powerlines, street-arches & kerb rubble
    const tr = T.rng(7401);
    for (const x of xs) for (const z of zs) {
      // Cast-iron storm drain grates tucked right next to sidewalk kerbs
      this.paint(x + 21.75, z + 14, 1.1, 1.8, 'grate', 0.026);
      this.paint(x - 21.75, z - 14, 1.1, 1.8, 'grate', 0.026);
      this.paint(x + 14, z + 21.75, 1.8, 1.1, 'grate', 0.026);
      // Cast-iron fire hydrants along sidewalk corners (skipped on lite mobile tier)
      if (tr() < 0.65) this.mprop('hydrant', x + 20.1, 0.22, z - 17.5, 0, 1.05, 1.05, 1.05, { liteSkip: true });
      if (tr() < 0.55) this.mprop('hydrant', x - 20.1, 0.22, z + 17.5, Math.PI, 1.05, 1.05, 1.05, { liteSkip: true });
      // Charred concrete rubble chunks along sidewalk edges (low <= 0.25m visual trim, batched)
      for (let c = 0; c < 3; c++) {
        const edge = tr() < 0.5 ? 1 : -1, along = tr() < 0.5, off = (tr() - 0.5) * 32;
        const rx = along ? x + off : x + edge * 20.6, rz = along ? z + edge * 20.6 : z + off;
        this.box(rx, 0.28, rz, 0.45 + tr() * 0.55, 0.22 + tr() * 0.14, 0.4 + tr() * 0.5, tr() < 0.5 ? 'char' : 'concrete', tr() * 3, 2, false);
      }
    }
    // Crosswalks, manhole covers & overhead sagging utility powerlines across Downtown avenues
    const avenuesX = [-99.5, -154.5, -209.5], avenuesZ = [99.5, 154.5, 209.5];
    for (const ax of avenuesX) for (const az of avenuesZ) {
      this.paint(ax, az - 8.5, 3.6, 12.2, 'crosswalk', 0.028, Math.PI / 2);
      this.paint(ax + 8.5, az, 3.6, 12.2, 'crosswalk', 0.028, 0);
      this.paint(ax, az, 1.5, 1.5, 'manhole', 0.027);
      // Overhead sagging powerlines spanning across street canyon between neighboring buildings
      this.wire(ax - 7.5, 10.6, az - 14, ax + 7.5, 10.4, az - 14, 0.85, 0.045);
      this.wire(ax - 7.5, 11.2, az - 13.4, ax + 7.5, 11.0, az - 13.4, 0.72, 0.04);
      this.wire(ax - 14, 10.8, az - 7.5, ax - 14, 10.5, az + 7.5, 0.85, 0.045);
    }
    // Overhead Downtown steel neon street-arches framing key combat avenues!
    for (const [ax, az, rot, label, col] of [
      [-99.5, 127, 0, 'CLUB INFERNO', '#ff2a8a'],
      [-154.5, 127, 0, 'DEAD END BAR', '#ffb02a'],
      [-127, 154.5, Math.PI / 2, 'PAWN & GUNS', '#2ae8ff'],
      [-182, 99.5, Math.PI / 2, 'ARCADE 24H', '#b066ff'],
    ]) {
      this.mprop('arch_truss', ax, 0, az, rot, 1.04, 1.06, 0.95);
      const fx = Math.sin(rot), fz = Math.cos(rot);
      this.sign(label, col, ax + fx * 0.7, 7.6, az + fz * 0.7, 11.2, 2.6, fx, fz, 0.55);
      this.sign(label, col, ax - fx * 0.7, 7.6, az - fz * 0.7, 11.2, 2.6, -fx, -fz, 0.55);
    }
    for (const [cx, cz, cs] of [[-99, 127, 8.0], [-154, 99, 8.5], [-154, 210, 9.0], [-209, 154, 7.5], [-99, 182, 7.0]]) this.crater(cx, cz, cs);
    // street pickups
    for (const [x, z, t] of [[-99, 99, 'ammo'], [-154, 154, 'health'], [-209, 99, 'flame'], [-209, 209, 'missile'], [-154, 262, 'turbo'], [-262, 154, 'mine'], [-99, 262, 'health'], [-262, 60, 'ammo']]) this.pick(x, z, t);
    // gritty TM2 neon street signs on tall buildings (with subtle electrical flicker)
    this.sign('HOTEL', '#ff2a8a', -182, 22, 160.8, 14, 3.5, 0, -1, 0.5);
    this.sign('24/7', '#2ae8ff', -237, 18, 160.8, 12, 3, 0, -1, 0.35);
    this.sign('CASINO', '#ffb02a', -150.8, 20, 72, 14, 3.5, 1, 0, 0.45);
    this.sign('MOTEL', '#ff3a5a', -127, 15, 105.8, 11, 2.8, 0, -1, 0.72);
    this.sign('WRECK OR DIE', '#2ae8ff', -105.8, 14, 127, 14, 3.2, 1, 0, 0.6);
    this.sign('AUTO PARTS', '#ffb02a', -203.2, 13, 182, 13, 3.0, -1, 0, 0.4);
    this.sign('ROOFTOP ↑', '#ffb02a', -72, 3.5, 51.9, 12, 3, 0, -1);
    this.spawns.push({ x: -154, z: 100 }, { x: -99, z: 210 }, { x: -230, z: 154 });
  }

  // ------------------------------------------------------------------ v6: finished rooftops, zone landmarks, cover & jumps
  // facade dressing for the plain flat-roofed blocks: pilasters, floor ledges, a lit storefront band, parapets (solid, so
  // they work as rooftop cover and keep cars on the roof), AC units. open = edges left without a parapet (jump lanes).
  dressFlat(x, z, w, d, h, { open = [], ac = [], neon = 'neonCyan', mat = 'concrete' } = {}) {
    const faces = [['n', 0, d / 2, w, 1], ['s', 0, -d / 2, w, 1], ['e', w / 2, 0, d, 0], ['w', -w / 2, 0, d, 0]];
    for (const [k, ox, oz, len, alongX] of faces) {
      const nx = alongX ? 0 : Math.sign(ox), nz = alongX ? Math.sign(oz) : 0;
      const n = Math.max(2, Math.round(len / 7));
      for (let i = 0; i <= n; i++) { // pilasters
        const t = -len / 2 + (len * i) / n;
        this.box(x + ox + nx * 0.25 + (alongX ? t : 0), h / 2, z + oz + nz * 0.25 + (alongX ? 0 : t), alongX ? 0.9 : 0.5, h, alongX ? 0.5 : 0.9, mat, 0, 4);
      }
      for (let y = 3.6; y < h - 1; y += 3.6) this.box(x + ox + nx * 0.2, y, z + oz + nz * 0.2, alongX ? len + 0.4 : 0.4, 0.25, alongX ? 0.4 : len + 0.4, 'dark', 0, 4, false);
      this.box(x + ox + nx * 0.35, 3.2, z + oz + nz * 0.35, alongX ? len * 0.9 : 0.12, 0.18, alongX ? 0.12 : len * 0.9, neon, 0, 4, false); // storefront strip
      this.box(x + ox + nx * 0.6, 2.8, z + oz + nz * 0.6, alongX ? len * 0.92 : 1.2, 0.2, alongX ? 1.2 : len * 0.92, 'metal', 0, 4, false); // awning
      if (open.includes(k)) { this.box(x + ox - nx * 0.2, h + 0.06, z + oz - nz * 0.2, alongX ? len : 0.4, 0.12, alongX ? 0.4 : len, 'neonOrange', 0, 4, false); continue; }
      const px = x + ox - nx * 0.3, pz = z + oz - nz * 0.3;
      this.addSolid(px, pz, alongX ? len : 0.6, alongX ? 0.6 : len, h + 1.0, 0, h - 0.2);
      this.box(px, h + 0.5, pz, alongX ? len : 0.6, 1.0, alongX ? 0.6 : len, { side: mat, top: 'dark' }, 0, 4);
      this.box(px, h + 1.03, pz, alongX ? len : 0.66, 0.08, alongX ? 0.66 : len, neon, 0, 4, false);
    }
    for (const [ax, az, aw, ad] of ac) { // rooftop AC units / vents = cover
      this.block(x + ax, z + az, aw, ad, h + 1.6, { side: 'metal', top: 'dark' }, 0, 2, h);
      this.box(x + ax, h + 1.65, z + az, aw * 0.6, 0.1, ad * 0.6, 'dark', 0, 4, false);
    }
  }
  // cheap readable landmark pieces
  pylon(x, z, h, neon, rot = 0) { // tall lattice mast with neon bands and a blinking cap: visible from every zone
    this.block(x, z, 1.4, 1.4, h, 'metal', rot);
    for (let y = 6; y < h; y += 6) this.box(x, y, z, 2.2, 0.3, 2.2, neon, rot, 4, false);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.9, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.3, 0.2) }));
    cap.position.set(x, h + 0.9, z); this.scene.add(cap); this.lodObjs.push(cap);
    this.animated.push(t => { cap.visible = (t * 1.3 + x * 0.01) % 1 < 0.6; });
  }
  billboard(x, z, y, w, h, text, col, faceX, faceZ) { // framed billboard on two legs (legs are solid)
    const rot = Math.atan2(faceX, faceZ);
    const px = Math.cos(rot), pz = -Math.sin(rot);
    const by = y + 2.6 + h / 2; // board centre: raised on the legs so cars pass under it
    for (const s of [-1, 1]) this.block(x + px * s * w * 0.35, z + pz * s * w * 0.35, 0.6, 0.6, by + h / 2, 'metal', rot, 4, y);
    this.box(x - faceX * 0.25, by, z - faceZ * 0.25, w + 0.8, h + 0.8, 0.35, 'dark', rot, 4);
    this.sign(text, col, x + faceX * 0.05, by, z + faceZ * 0.05, w, h, faceX, faceZ);
  }
  buildV6() {
    const r = T.rng(6060);
    // --- DOWNTOWN rooftop run: ramp block (-72,72) -> roof A (-72,127, h9) -> kicker -> roof B (-72,182, h8)
    this.dressFlat(-72, 127, 38, 38, 9, { open: ['n', 's'], ac: [[-13, -10, 3, 4], [13, -10, 3, 4], [-13, 6, 3, 3], [13, 6, 3, 3]], neon: 'neonCyan' });
    this.dressFlat(-72, 182, 38, 38, 8, { open: ['s'], ac: [[-12, 12, 4, 3], [12, 12, 4, 3], [-13, -4, 3, 3], [13, -4, 3, 3]], neon: 'neonPink' });
    // roof B: water tower landmark (legs solid, tank above car height) + billboard
    const wx = -84, wz = 194, wy = 8;
    for (const [a, b] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) this.block(wx + a, wz + b, 0.4, 0.4, wy + 5, 'rust', 0, 4, wy);
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 4.2, 16), this.mat.rust); tank.position.set(wx, wy + 7.1, wz); tank.castShadow = true; this.scene.add(tank);
    const tcap = new THREE.Mesh(new THREE.ConeGeometry(2.9, 1.4, 16), this.mat.metal); tcap.position.set(wx, wy + 9.9, wz); this.scene.add(tcap);
    const tband = new THREE.Mesh(new THREE.TorusGeometry(2.65, 0.1, 6, 32), this.mat.neonPink); tband.rotation.x = Math.PI / 2; tband.position.set(wx, wy + 6, wz); this.scene.add(tband);
    this.lodObjs.push(tank, tcap, tband);
    this.billboard(-60, 196, 8, 12, 4.5, 'SCRAPYARD 9', '#ff2a8a', 0, -1);
    this.sign('JUMP →', '#ffb02a', -72, 13, 145.5, 8, 2.2, 0, -1);
    // ramp block walls: same facade language
    for (const sx of [-1, 1]) {
      const px = -72 + sx * 17.5;
      for (let zz = 56; zz <= 88; zz += 8) this.box(px + sx * 1.6, 5.5, zz, 0.5, 11, 0.9, 'concrete', 0, 4);
      this.box(px, 11.05, 72, 3.1, 0.1, 38, 'neonCyan', 0, 4, false);
    }
    // --- SCRAPYARD warehouse (228,232 60x40 h12): corrugated walls, dock doors, roof skylights + cover
    const WX = 228, WZ = 232, WW = 60, WD = 40, WH = 12;
    for (const [ox, oz, len, alongX] of [[0, WD / 2, WW, 1], [0, -WD / 2, WW, 1], [WW / 2, 0, WD, 0], [-WW / 2, 0, WD, 0]]) {
      const nx = alongX ? 0 : Math.sign(ox), nz = alongX ? Math.sign(oz) : 0;
      this.box(WX + ox + nx * 0.15, WH / 2, WZ + oz + nz * 0.15, alongX ? len : 0.3, WH, alongX ? 0.3 : len, 'metal', 0, [3, 4]);
      for (let i = 0; i <= Math.round(len / 10); i++) { const t = -len / 2 + i * len / Math.round(len / 10); this.box(WX + ox + nx * 0.4 + (alongX ? t : 0), WH / 2, WZ + oz + nz * 0.4 + (alongX ? 0 : t), alongX ? 0.6 : 0.4, WH, alongX ? 0.4 : 0.6, 'yellow', 0, 4); }
      if (alongX && oz < 0) continue; // south face carries the ramp
      for (const t of [-0.3, 0, 0.3]) { // roller doors with corrugated blast shutters & hazard frames
        const cx = WX + ox + nx * 0.36 + (alongX ? t * len : 0), cz = WZ + oz + nz * 0.36 + (alongX ? 0 : t * len);
        this.box(cx, 2.6, cz, alongX ? 6 : 0.14, 5.2, alongX ? 0.14 : 6, 'shutter', 0, [3, 2.6]);
        this.box(cx, 5.35, cz, alongX ? 6.6 : 0.16, 0.42, alongX ? 0.16 : 6.6, 'hazard', 0, [2.2, 0.42], false);
        this.box(cx + nx * 0.05, 5.8, cz + nz * 0.05, alongX ? 1.2 : 0.1, 0.25, alongX ? 0.1 : 1.2, 'neonOrange', 0, 4, false);
      }
    }
    for (let i = -2; i <= 2; i++) { // sawtooth skylight strips (thin, drive-over) + roof cover blocks
      this.box(WX + i * 11, WH + 0.06, WZ + 4, 1.4, 0.12, 22, 'lamp', 0, 4, false);
    }
    for (const [ax, az, aw, ad, ah] of [[-20, -8, 3, 6, 2.4], [20, -8, 3, 6, 2.4], [-8, 12, 6, 2.6, 2.6], [8, 12, 6, 2.6, 2.6], [0, 0, 2.6, 2.6, 2.2]]) this.block(WX + ax, WZ + az, aw, ad, WH + ah, { side: 'rust', top: 'dark' }, 0, 3, WH);
    for (const [ax, az] of [[-29.6, 0], [29.6, 0], [0, 19.6]]) { const al = Math.abs(az) > 1; this.addSolid(WX + ax, WZ + az, al ? WW : 0.6, al ? 0.6 : WD, WH + 1, 0, WH - 0.2); this.box(WX + ax, WH + 0.5, WZ + az, al ? WW : 0.6, 1, al ? 0.6 : WD, { side: 'yellow', top: 'dark' }, 0, 4); }
    this.pylon(258, 258, 34, 'neonOrange');
    // --- SCRAPYARD landmark: the CRUSHER (animated hydraulic press over scorched car-crusher pit)
    {
      const cx = 150, cz = 112;
      for (const [a, b] of [[-5, -5.6], [5, -5.6], [-5, 5.6], [5, 5.6]]) {
        this.block(cx + a, cz + b, 1.4, 1.4, 14, 'yellow');
        this.box(cx + a, 1.4, cz + b, 1.52, 0.7, 1.52, 'hazard', 0, [1.5, 0.7], false);
      }
      this.box(cx, 14.6, cz, 12, 1.4, 12.6, 'yellow');
      this.box(cx, 14.6, cz - 6.35, 11.8, 0.85, 0.12, 'hazard', 0, [3, 0.85], false);
      // Animated hydraulic press ram slowly pumping up and down (stays safely above y=7.6m so cars roar underneath!)
      const press = new THREE.Group(); press.position.set(cx, 10.6, cz);
      const head = new THREE.Mesh(new THREE.BoxGeometry(8.2, 3.2, 6.6), this.mat.rust); press.add(head);
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(8.3, 0.55, 6.7), this.mat.hazard); skirt.position.y = -1.35; press.add(skirt);
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 5.2, 10), this.mat.metal); rod.position.y = 3.2; press.add(rod);
      for (const sz of [-3.38, 3.38]) {
        const glow = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.22, 0.1), this.mat.neonOrange); glow.position.set(0, -1.65, sz); press.add(glow);
      }
      this.scene.add(press); this.lodObjs.push(press);
      this.animated.push(t => { const cyc = Math.sin(t * 1.45); press.position.y = 10.2 + cyc * 1.25; });
      // Flaming iron braziers + spiked barricades framing the Crusher pit
      for (const sx of [-1, 1]) {
        this.mprop('brazier', cx + sx * 5.0, 14.9, cz - 5.6, 0, 0.95);
        this.fireSpots.push(new THREE.Vector3(cx + sx * 5.0, 15.9, cz - 5.6));
        this.mprop('barricade', cx + sx * 7.8, 0, cz - 8.2, sx * 0.4, 1.0, 1.0, 1.0, { liteSkip: true });
      }
      this.addRamp(cx - 12, cz, 10, 7, 0, 2.4, 1, 0, { mat: 'rust' }); this.addRamp(cx + 12, cz, 10, 7, 0, 2.4, -1, 0, { mat: 'rust' });
      this.sign('CRUSHER', '#ffb02a', cx, 17, cz - 5.3, 10, 2.6, 0, -1, 0.55);
      this.pick(cx, cz, 'super');
    }
    // --- FREEWAY: toll-plaza cover line on the open ground + a billboard tower
    for (let i = 0; i < 4; i++) { const x = 92 + i * 9; this.block(x, -232, 2.4, 5, 3, { side: 'concrete', top: 'neonPink' }); this.box(x, 3.6, -232, 3.6, 0.3, 7, 'metal'); }
    this.billboard(250, -60, 0, 14, 5, 'FREEWAY 9', '#ff3a8a', -1, 0);
    this.pylon(258, -258, 36, 'neonPink');
    // --- PARKING GARAGE zone: big 'P' pylon at the entrance corner
    this.pylon(-58, -58, 30, 'neonPurple');
    this.sign('P', '#b066ff', -58, 32, -56.4, 4, 4, 0, 1);
    this.pylon(-258, 258, 32, 'neonCyan');
    // --- cover clusters + kicker jumps on wide-open ground (scrapyard / freeway / garage-zone yards; never downtown streets or roads)
    const clear = (x, z, R) => {
      if (Math.abs(x) < 18 || Math.abs(z) < 18 || Math.abs(x) > 250 || Math.abs(z) > 250) return false;
      for (let a = 0; a < 8; a++) for (const rr of [0, R * 0.5, R]) if (this.heightAt(x + Math.cos(a) * rr, z + Math.sin(a) * rr) > 0.05) return false;
      return !this.pickupSpots.some(p => Math.hypot(p.x - x, p.z - z) < 8) && !this.spawns.some(p => Math.hypot(p.x - x, p.z - z) < 14);
    };
    let nc = 0, nj = 0;
    const noCover = typeof location !== 'undefined' && location.search.includes('nocover'); // hidden A/B flag
    for (const Z of (noCover ? [] : ZONES)) {
      if (Z.name === 'DOWNTOWN' || Z.name === 'PLAZA' || Z.name === 'TUNNEL') continue;
      for (let x = Z.x0 + 20; x < Z.x1 - 10; x += 26) for (let z = Z.z0 + 20; z < Z.z1 - 10; z += 26) {
        const jx = x + (r() - 0.5) * 8, jz = z + (r() - 0.5) * 8;
        if (!clear(jx, jz, 13)) continue;
        const rot = r() * Math.PI;
        if (r() < 0.32 && nj < 9) { // low kicker: speed + air, drives fine for AI
          nj++; this.addRamp(jx, jz, 7, 5, 0, 1.8, Math.cos(rot), Math.sin(rot), { mat: 'rust' });
        } else if (nc < 22) { // L of jersey barriers = cover from MG fire
          nc++; const c = Math.cos(rot), s = Math.sin(rot);
          this.block(jx, jz, 6, 0.9, 1.15, { side: 'barrier', top: 'concrete' }, rot, [4, 1.1]);
          this.block(jx + c * 3 - s * 2.4, jz - s * 3 - c * 2.4, 0.9, 4, 1.15, { side: 'barrier', top: 'concrete' }, rot, [4, 1.1]);
          this.box(jx, 1.2, jz, 5.6, 0.06, 0.1, 'neonOrange', rot, 4, false);
        }
      }
    }
    this.v6stats = { cover: nc, kickers: nj };
  }

  container(x, z, rot, stack, col, label) {
    const key = col + label;
    if (!this.cmats[key]) {
      const t = T.containerTexture(col, label, label.length * 13 + col.charCodeAt(2));
      this.mat['cs' + key] = new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, metalness: 0.5 });
      this.cmats[key] = true;
    }
    // all container end caps share one vertex-coloured material (fewer draw calls)
    if (!this.mat.cend) this.mat.cend = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.5 });
    const ec = new THREE.Color(col).multiplyScalar(0.7);
    const L = 12, W = 2.5, H = 2.6;
    this.addSolid(x, z, L, W, H * stack, rot);
    for (let k = 0; k < stack; k++) {
      const g = this.boxGeo(L, H, W, 1, true);
      const m4 = new THREE.Matrix4().makeRotationY(rot + (k % 2 ? 0.02 : 0)).setPosition(x, H / 2 + k * H, z);
      const sides = this._faces(g, [4, 5]), ends = this._faces(g, [0, 1, 2]);
      sides.applyMatrix4(m4); ends.applyMatrix4(m4);
      const n = ends.attributes.position.count, ca = new Float32Array(n * 3);
      for (let v = 0; v < n; v++) { ca[v * 3] = ec.r; ca[v * 3 + 1] = ec.g; ca[v * 3 + 2] = ec.b; }
      ends.setAttribute('color', new THREE.BufferAttribute(ca, 3));
      this.addGeo(sides, 'cs' + key); this.addGeo(ends, 'cend');
    }
  }

  buildScrapyard() {
    const r = this.r;
    const C = [['#a3361f', 'KRAKEN'], ['#1f5fa3', 'ORBITAL'], ['#2b7a3d', 'VERDANT'], ['#c08a1a', 'SOLARIS'], ['#6b2a8a', 'NOVA-X'], ['#2a6d7a', 'TIDEWAY']];
    // container maze
    for (let row = 0; row < 4; row++) for (let i = 0; i < 6; i++) {
      const z = 70 + row * 26, x = 72 + i * 30 + (row % 2) * 12;
      if (r() < 0.25 || x > 250) continue;
      const c = C[Math.floor(r() * C.length)];
      this.container(x, z + (r() - 0.5) * 3, (r() - 0.5) * 0.25 + (r() < 0.25 ? Math.PI / 2 : 0), 1 + Math.floor(r() * 3), c[0], c[1]);
    }
    // container-top stunt line: double row of 2-high containers, ramp up at the west end, gap in the middle
    for (let i = 0; i < 9; i++) {
      if (i === 4) continue;
      const x = 86 + i * 12, c = C[i % C.length];
      this.container(x, 179.75, 0, 2, c[0], c[1]); this.container(x, 182.25, 0, 2, c[0], c[1]);
    }
    this.addRamp(66, 181, 28, 5, 0, 5.2, 1, 0);
    this.pick(110, 181, 'mine'); this.pick(170, 181, 'flame'); this.pick(182, 181, 'missile');
    // junk mounds (jumps)
    for (const [x, z, a] of [[110, 232, 0], [175, 236, 0], [245, 140, Math.PI / 2]]) {
      const dx = Math.cos(a), dz = Math.sin(a);
      this.addRamp(x - dx * 8, z - dz * 8, 16, 10, 0, 3.4, dx, dz, { mat: 'rust', lip: false });
      this.addRamp(x + dx * 8, z + dz * 8, 16, 10, 0, 3.4, -dx, -dz, { mat: 'rust', lip: false });
    }
    // warehouse with a long ramp onto its roof
    this.building(228, 232, 60, 40, 12, true);
    this.addRamp(228, 192, 40, 10, 0, 12, 0, 1);
    this.pick(214, 240, 'health'); this.pick(244, 226, 'missile'); this.pick(228, 248, 'turbo');
    this.sign('JUNK KINGS', '#ffb02a', 228, 8, 211.9, 20, 5, 0, -1);
    // gantry crane with operator cabin, hanging rusted steel chain, swaying electromagnet + dangling crushed wreck hulk!
    for (const [x, z] of [[205, 95], [235, 95], [205, 120], [235, 120]]) {
      this.block(x, z, 1.6, 1.6, 22, 'yellow');
      this.box(x, 1.4, z, 1.72, 0.72, 1.72, 'hazard', 0, [1.7, 0.72], false);
    }
    this.box(220, 22.5, 95, 34, 1.4, 1.6, 'yellow'); this.box(220, 22.5, 120, 34, 1.4, 1.6, 'yellow');
    this.box(220, 23.6, 107.5, 3, 1.8, 26, 'yellow');
    // Detailed corrugated steel crane operator cab perched on the upper gantry beam
    this.mprop('crane_cab', 231, 20.6, 95.8, Math.PI, 1.15);
    this.sign('AUTO SALVAGE', '#ffb02a', 220, 22.5, 94.1, 18, 3.2, 0, -1, 0.55);
    {
      const hookRig = new THREE.Group();
      hookRig.position.set(220, 22.7, 107.5);
      const chMat = this.mat.rebar, magMat = this.mat.rust, rimMat = this.mat.yellow;
      // Twin rusted hoist chains hanging ~9.2m down (dangling car clears ground by ~9m!)
      for (const ox of [-0.55, 0.55]) {
        const ch = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 9.2, 6), chMat);
        ch.position.set(ox, -4.6, 0); hookRig.add(ch);
      }
      // Heavy circular scrapyard electromagnet drum + jagged steel hook prongs + hazard strobe
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.4, 1.1, 14), magMat);
      drum.position.set(0, -9.5, 0); hookRig.add(drum);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(2.45, 2.45, 0.25, 14), rimMat);
      band.position.set(0, -9.5, 0); hookRig.add(band);
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2;
        const prong = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.35, 5), chMat);
        prong.position.set(Math.cos(a) * 1.4, -10.35, Math.sin(a) * 1.4);
        prong.rotation.x = Math.PI; hookRig.add(prong);
      }
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), this.mat.neonOrange);
      beacon.position.set(0, -8.8, 0); hookRig.add(beacon);
      // Crushed skeletal car wreck dangling directly under the electromagnet!
      this.mprop('wreck_hulk', 0, -11.4, 0, 0.45, 1.05, 1.05, 1.05, { parent: hookRig });
      this.scene.add(hookRig); this.lodObjs.push(hookRig);
      this.animated.push(t => { hookRig.rotation.z = Math.sin(t * 0.65) * 0.055; hookRig.rotation.x = Math.cos(t * 0.45) * 0.035; });
    }
    // Iconic 34m Flaming Industrial Blast Furnace / Smokestack ("THE FURNACE") visible across the entire city!
    {
      const fx = 258, fz = 195;
      this.block(fx, fz, 7.6, 7.6, 10, { side: 'rust', top: 'dark' }, 0, 4);
      this.box(fx, 3.2, fz - 3.88, 4.2, 4.6, 0.16, 'shutter', 0, [2, 2.3], false);
      this.box(fx, 6.4, fz - 3.9, 5.4, 1.1, 0.18, 'flameCore', 0, 4, false);
      this.box(fx, 1.2, fz, 7.75, 0.75, 7.75, 'hazard', 0, [3.8, 0.75], false);
      const stackG = new THREE.CylinderGeometry(1.75, 2.75, 24, 12);
      stackG.translate(fx, 22, fz); this.addGeo(stackG, 'rust');
      const crownG = new THREE.CylinderGeometry(2.05, 1.85, 1.4, 12);
      crownG.translate(fx, 34.2, fz); this.addGeo(crownG, 'char', false);
      this.box(fx, 34.9, fz, 2.8, 0.35, 2.8, 'flameCore', 0, 4, false);
      this.fireSpots.push(new THREE.Vector3(fx, 35.1, fz));
      this.beacon(fx, 35.8, fz + 2.1, 0xff2818, 0.3, 0.45);
      this.sign('THE FURNACE', '#ff6a1a', fx - 3.95, 9.2, fz, 10.5, 2.6, -1, 0, 0.5);
    }
    for (const [cx, cz, cs] of [[150, 112, 10.5], [220, 107.5, 9.5], [130, 155, 8.0], [185, 145, 7.5], [105, 115, 7.5]]) this.crater(cx, cz, cs);
    // wreck piles
    for (let k = 0; k < 14; k++) {
      const x = 60 + r() * 200, z = 60 + r() * 200;
      if (this.heightAt(x, z) > 0.1 || (x > 190 && z > 200) || (z > 170 && z < 192)) continue;
      const rot = r() * 3;
      this.addSolid(x, z, 4.2, 2, 1.3, rot);
      const top = r() < 0.5;
      this.later.push(K => {
        if (!K) { this.box(x, 0.65, z, 4.2, 1.3, 2, 'rust', rot); if (top) this.box(x, 1.75, z, 3, 0.9, 1.7, 'rust', rot + 0.3, 4); return; }
        this.kitCar(K.cars, x, 0, z, rot + Math.PI / 2, 2, 1.3, 4.2);
        if (top) this.kitCar(K.cars, x, 1.3, z, rot + 0.3 + Math.PI / 2, 1.7, 0.9, 3);
      });
    }
    // burning barrels + explosive barrels + crates
    for (const [x, z] of [[100, 120], [150, 150], [200, 70], [80, 220], [160, 205], [240, 175]]) {
      if (this.heightAt(x, z) > 0.1) continue;
      this.block(x, z, 1.1, 1.1, 1.3, 'rust'); this.fireSpots.push(new THREE.Vector3(x, 1.4, z));
    }
    for (let k = 0; k < 22; k++) { const x = 55 + r() * 210, z = 55 + r() * 210; if (this.heightAt(x, z) < 0.1) this.prop(r() < 0.45 ? 'barrel' : 'crate', x, z); }
    // ---- street-level clutter (v4): crushed-car stacks, tyre piles, scrap heaps, fences, oil slicks
    const crushCols = ['rust', 'metal', 'yellow', 'rust'];
    const free = (x, z, rad) => this.heightAt(x, z) < 0.1 && this.heightAt(x + rad, z) < 0.1 && this.heightAt(x - rad, z) < 0.1 && this.heightAt(x, z + rad) < 0.1 && this.heightAt(x, z - rad) < 0.1;
    for (let k = 0, n = 0; k < 60 && n < 16; k++) {
      const x = 58 + r() * 205, z = 58 + r() * 205;
      if ((z > 168 && z < 195) || !free(x, z, 3.2)) continue;
      n++; const rot = r() * 3, h = 2 + Math.floor(r() * 3);
      this.addSolid(x, z, 2.6, 2.0, h * 1.05, rot);
      for (let j = 0; j < h; j++) {
        const bx = x + (r() - 0.5) * 0.25, bz = z + (r() - 0.5) * 0.25, br = rot + (r() - 0.5) * 0.15, col = crushCols[(j + n) % 4];
        this.later.push(K => K && !(this.lite && j > 0) ? this.kitCar(K.cars, bx, 0.02 + j * 1.05, bz, br + Math.PI / 2, 1.9, 1.0, 2.5, j > 0) : this.box(bx, 0.52 + j * 1.05, bz, 2.5, 1.0, 1.9, col === 'yellow' ? 'rust' : col, br, 2));
      }
    }
    const tyre = new THREE.CylinderGeometry(0.55, 0.55, 0.34, 12, 1, false);
    for (let k = 0, n = 0; k < 50 && n < 14; k++) {
      const x = 58 + r() * 205, z = 58 + r() * 205;
      if ((z > 168 && z < 195) || !free(x, z, 1.4)) continue;
      n++; const h = 2 + Math.floor(r() * 4);
      this.addSolid(x, z, 1.2, 1.2, h * 0.34, 0);
      for (let j = 0; j < h; j++) { const g = tyre.clone(); g.translate(x + (r() - 0.5) * 0.12, 0.17 + j * 0.34, z + (r() - 0.5) * 0.12); this.addGeo(g, 'dark'); }
    }
    for (let k = 0, n = 0; k < 40 && n < 10; k++) { // low scrap heaps: drive-over bumps of jumbled plates
      const x = 58 + r() * 205, z = 58 + r() * 205;
      if ((z > 168 && z < 195) || !free(x, z, 3)) continue;
      n++;
      for (let j = 0; j < 7; j++) this.box(x + (r() - 0.5) * 4, 0.12 + r() * 0.3, z + (r() - 0.5) * 4, 0.8 + r() * 1.6, 0.12, 0.6 + r() * 1.2, r() < 0.5 ? 'rust' : 'metal', r() * 3, 2, false);
      this.paint(x, z, 7, 6, 'oil', 0.02);
    }
    for (const [x, z] of [[120, 160], [190, 140], [95, 100], [230, 70], [130, 250]]) { if (this.heightAt(x, z) > 0.1) continue; this.block(x, z, 1.1, 1.1, 1.3, 'rust'); this.fireSpots.push(new THREE.Vector3(x, 1.4, z)); }
    for (const [x, z, t] of [[60, 140, 'ammo'], [130, 60, 'health'], [200, 150, 'mine'], [255, 60, 'flame'], [140, 210, 'turbo'], [60, 260, 'missile'], [262, 262, 'health']]) this.pick(x, z, t);
    // v5: spiked junkyard fencing on the inside of the boundary walls
    for (let t = 46; t < 274; t += 4.4) {
      this.later.push(K => { if (!K || this.lite) return; this.kp(K.city, 'fence-fortified', t, 0, HALF - 0.35, 0, 4.4, 4.4, 0.45, '', false, 'survival'); this.kp(K.city, 'fence-fortified', HALF - 0.35, 0, t, Math.PI / 2, 4.4, 4.4, 0.45, '', false, 'survival'); });
    }
    this.spawns.push({ x: 150, z: 160 }, { x: 240, z: 160 }, { x: 100, z: 255 });
  }

  buildFreeway() {
    const TOP = 8, TH = 1.2, W = 18, Z = -150, X = 160;
    const rail = (x, z, w, d) => { this.addSolid(x, z, w, d, TOP + 1.1, 0, TOP); this.box(x, TOP + 0.55, z, w, 1.1, d, { side: 'barrier', top: 'dark' }, 0, [4, 1.1]); };
    // E-W deck
    this.deck(162.5, Z, 175, W, TOP, TH);
    for (const s of [-1, 1]) { rail(113, Z + s * 8.7, 76, 0.6); rail(212, Z + s * 8.7, 76, 0.6); }
    rail(249.7, Z, 0.6, W);
    // N-S deck with a broken gap (jump it)
    this.deck(X, -180, W, 140, TOP, TH);         // z -250 .. -110
    this.deck(X, -78, W, 36, TOP, TH);           // z -96 .. -60
    for (const s of [-1, 1]) { rail(X + s * 8.7, -205, 0.6, 90); rail(X + s * 8.7, -129, 0.6, 38); rail(X + s * 8.7, -78, 0.6, 36); }
    rail(X, -249.7, W, 0.6);
    this.addRamp(X, -112.6, 5.2, 14, TOP, TOP + 1.8, 0, 1, { th: 1.8 });
    this.addRamp(X, -93.4, 5.2, 14, TOP, TOP + 1.8, 0, -1, { th: 1.8 });
    // v7.4 TM:Black broken bridge realism: exposed twisted rusted rebar rods, jagged broken concrete lips & pulsing jump-lip hazard beacons
    const fr = T.rng(7402);
    for (const [gz, dir] of [[-110, 1], [-96, -1]]) {
      // Soot-charred fractured slab face + jagged rebar rods jutting out over the abyss
      this.box(X, TOP - TH * 0.5, gz + dir * 0.12, W * 0.98, TH * 0.92, 0.25, 'char', 0, 4, false);
      for (let rx = -7.8; rx <= 7.8; rx += 1.4) {
        const len = 1.4 + fr() * 2.2;
        const ry = TOP - 0.25 - fr() * 0.72;
        const yaw = (fr() - 0.5) * 0.48;
        const g = new THREE.CylinderGeometry(0.06, 0.055, len, 5);
        g.rotateX(Math.PI / 2 + (fr() - 0.5) * 0.32);
        g.rotateY(yaw);
        g.translate(X + rx, ry, gz + dir * (len * 0.45));
        this.addGeo(g, 'rebar', false);
      }
      // Jagged broken concrete overhang chunks on the underside of the gap edge
      for (let i = -3; i <= 3; i++) {
        this.box(X + i * 2.4 + (fr() - 0.5) * 0.6, TOP - TH - 0.15, gz + dir * (0.2 + fr() * 0.55), 1.2 + fr() * 0.9, 0.45 + fr() * 0.3, 0.9 + fr() * 0.7, 'concrete', (fr() - 0.5) * 0.6, 2, false);
      }
      // Pulsing amber/red hazard warning beacons flanking both jump lips
      for (const s of [-1, 1]) {
        const bx = X + s * 8.65, bz = gz - dir * 0.4;
        this.box(bx, TOP + 1.65, bz, 0.26, 1.3, 0.26, 'rebar', 0, 2, false);
        this.beacon(bx, TOP + 2.45, bz, dir > 0 ? 0xff4a18 : 0xff2238, (s > 0 ? 0.5 : 0) + (dir > 0 ? 0 : 0.25), 0.44);
      }
    }
    for (const [cx, cz, cs] of [[X, -103, 11.0], [128, -150, 8.5], [205, -150, 8.5], [160, -195, 7.5]]) this.crater(cx, cz, cs);
    // v7.5 Freeway hero set-pieces: overhead steel truss arches with battered interstate highway gantries,
    // snapped dangling bridge cables over the broken gap, & collapsed deck rubble + burning wreck underneath!
    this.mprop('arch_truss', X, TOP, -124, 0, 1.28, 1.08, 1.0);
    this.highwaySign('EXIT 9 — SCRAPYARD', 'BRIDGE OUT · JUMP AHEAD ↓', '#ffb02a', X, TOP + 7.5, -123.3, 11.5, 3.6, 0, 1);
    this.highwaySign('FREEWAY 9 NORTH', 'DOWNTOWN / PLAZA →', '#ff3a8a', X, TOP + 7.5, -124.7, 11.5, 3.6, 0, -1);

    this.mprop('arch_truss', 122, TOP, Z, Math.PI / 2, 1.28, 1.08, 1.0);
    this.highwaySign('DOWNTOWN EXIT', 'PLAZA ARENA ↑', '#2ae8ff', 122.7, TOP + 7.5, Z, 11.5, 3.6, 1, 0);
    this.highwaySign('INTERSTATE 9', 'GAP AHEAD — BOOST →', '#ffb02a', 121.3, TOP + 7.5, Z, 11.5, 3.6, -1, 0);

    // Snapped steel suspension cables drooping from the truss gantry down toward the broken gap!
    for (const s of [-1, 1]) {
      this.wire(X + s * 8.4, TOP + 7.6, -124, X + s * 8.4, TOP + 1.2, -110.5, 1.1, 0.055);
      this.wire(X + s * 5.2, TOP + 7.6, -124, X + s * 6.8, TOP - 1.5, -108.5, 1.4, 0.05);
      // Spiked roadblock barricades flanking both shoulders of the broken bridge jump
      this.mprop('barricade', X + s * 7.6, TOP, -115.5, s * 0.25, 0.9, 0.9, 0.9, { liteSkip: true });
      this.mprop('barricade', X + s * 7.6, TOP, -90.5, Math.PI - s * 0.25, 0.9, 0.9, 0.9, { liteSkip: true });
    }
    // Collapsed broken bridge concrete slabs + burning skeletal car wreck on ground off-center beneath the gap
    this.box(X + 6.5, 0.45, -103, 5.2, 0.9, 4.4, 'concrete', 0.35, 3, false);
    this.box(X + 3.2, 0.32, -105.5, 3.8, 0.65, 3.2, 'char', -0.25, 2, false);
    this.mprop('wreck_hulk', X + 6.4, 0.9, -103, 0.8, 1.05);
    this.fireSpots.push(new THREE.Vector3(X + 6.4, 2.05, -103));
    // on-ramps
    this.addRamp(X, -39, 42, 16, 0, TOP, 0, -1);
    this.addRamp(54, Z, 42, 16, 0, TOP, 1, 0);
    // pillars (centre line, so you can drive under on both sides)
    for (let x = 90; x <= 245; x += 25) if (Math.abs(x - X) > 12) this.block(x, Z, 2.2, 2.2, TOP - TH, 'concrete');
    for (let z = -240; z <= -66; z += 25) if (Math.abs(z - Z) > 12 && (z < -116 || z > -92)) this.block(X, z, 2.2, 2.2, TOP - TH, 'concrete');
    // lane dashes + lights on the deck
    for (let x = 80; x < 248; x += 10) this.paint(x, Z, 4, 0.3, 'paintW', TOP + 0.03);
    for (let z = -246; z < -62; z += 10) if (z < -112 || z > -96) this.paint(X, z, 0.3, 4, 'paintW', TOP + 0.03);
    for (let x = 85; x < 248; x += 30) for (const s of [-1, 1]) { this.box(x, TOP + 3.5, Z + s * 8.7, 0.25, 7, 0.25, 'metal'); this.box(x, TOP + 7, Z + s * 7.9, 0.5, 0.2, 1.6, 'lamp', 0, 4, false); }
    this.sign('FREEWAY 9', '#ff3a8a', 100, TOP + 4, Z - 9.05, 16, 4, 0, -1, 0.45);
    this.sign('GAP AHEAD', '#ffb02a', X + 9.05, TOP + 3, -125, 12, 3, 1, 0, 0.65);
    // ground level: barriers, kickers, junk under the bridge
    for (const [x, z, rot] of [[110, -120, 0], [200, -120, 0.3], [110, -190, -0.2], [210, -200, 0.1], [190, -80, 1.57], [90, -230, 0.4], [240, -100, 1.2]]) { this.block(x, z, 6, 1, 1.2, { side: 'concrete', top: 'concrete' }, rot); }
    this.addRamp(120, -60, 8, 6, 0, 2.4, 0, -1); this.addRamp(230, -235, 9, 6, 0, 2.6, -1, 0); this.addRamp(205, -110, 8, 6, 0, 2.2, 1, 0);
    for (let k = 0; k < 16; k++) this.prop('cone', 70 + this.r() * 190, -60 - this.r() * 200);
    for (let k = 0; k < 8; k++) this.prop('barrel', 70 + this.r() * 190, -60 - this.r() * 200);
    for (const [x, z, t, y] of [[245, Z, 'missile', 99], [X, -245, 'health', 99], [X, -78, 'ammo', 99], [120, -150, 'health', 1], [200, -150, 'mine', 1], [X, -200, 'turbo', 99], [80, -100, 'flame'], [240, -262, 'ammo'], [100, -262, 'missile'], [262, -60, 'health']]) this.pick(x, z, t, y ?? Infinity);
    // v5: big highway signs beside the decks and burnt hulks dumped under the bridge
    for (const [x, z, rot] of [[128, Z + 22, Math.PI / 2], [212, Z - 22, -Math.PI / 2], [X - 22, -200, 0], [X + 22, -88, Math.PI]]) this.deco('sign-highway-wide', 'roads', x, z, rot, 1.2, 12.5, 14, { solid: true, sw: 0.5, fb: null });
    for (let k = 0, n = 0; k < 40 && n < 7; k++) {
      const x = 75 + this.r() * 180, z = -65 - this.r() * 190;
      if (this.heightAt(x, z) > 0.05 || this.heightAt(x + 3, z) > 0.05 || this.heightAt(x - 3, z) > 0.05 || this.pickupSpots.some(p => Math.hypot(p.x - x, p.z - z) < 7)) continue;
      n++; this.deco(['van', 'sedan', 'police', 'taxi', 'delivery', 'suv', 'hatchback-sports'][n], 'car', x, z, this.r() * 6, 1.9, 1.45, 4.3, { kit: 'cars', fb: 'rust', fire: n === 2 || n === 5 });
    }
    this.spawns.push({ x: 110, z: -95 }, { x: 225, z: -220 }, { x: 255, z: -40 });
  }

  buildGarage() {
    const X0 = -210, X1 = -110, Z0 = -190, Z1 = -120, cx = (X0 + X1) / 2, cz = (Z0 + Z1) / 2;
    const L1 = 6, L2 = 12, TH = 0.8, RX = -160;
    this.deck(cx, cz, X1 - X0, Z1 - Z0, L1, TH);
    this.deck((X0 + RX) / 2, cz, RX - X0, Z1 - Z0, L2, TH);
    // columns wrapped with distressed yellow/black garage hazard bands for instant realism
    for (let x = X0 + 10; x < X1; x += 16) for (let z = Z0 + 8; z < Z1; z += 16) {
      if (x > -162 && x < -123 && z > -178 && z < -162) continue;  // under the internal ramp
      this.block(x, z, 1.2, 1.2, L1 - TH, 'concrete');
      this.box(x, 1.15, z, 1.28, 0.65, 1.28, 'hazard', 0, [1.28, 0.65], false);
      if (x < RX - 1) {
        this.block(x, z, 1.2, 1.2, L2 - TH, 'concrete', 0, 4, L1);
        this.box(x, L1 + 1.15, z, 1.28, 0.65, 1.28, 'hazard', 0, [1.28, 0.65], false);
      }
    }
    // perimeter walls with gaps: [level bottom, top, gaps per side]
    const wall = (bot, top, gaps, x0 = X0, x1 = X1) => {
      const seg = (a, b, fixed, horiz) => {
        const cuts = (gaps[horiz ? (fixed > cz ? 'n' : 's') : (fixed > cx ? 'e' : 'w')] || []).slice().sort((p, q) => p[0] - q[0]);
        let s = a;
        for (const [g0, g1] of cuts.concat([[b, b]])) {
          if (g0 - s > 0.5) { const m = (s + g0) / 2, l = g0 - s; if (horiz) { this.addSolid(m, fixed, l, 0.5, top, 0, bot); this.box(m, (top + bot) / 2, fixed, l, top - bot, 0.5, { side: 'concrete', top: 'dark' }); } else { this.addSolid(fixed, m, 0.5, l, top, 0, bot); this.box(fixed, (top + bot) / 2, m, 0.5, top - bot, l, { side: 'concrete', top: 'dark' }); } }
          s = g1;
        }
      };
      seg(x0, x1, Z1, true); seg(x0, x1, Z0, true); seg(Z0, Z1, x1, false); seg(Z0, Z1, x0, false);
    };
    wall(0, 1.3, { n: [[-150, -128]], s: [[-185, -165]], e: [[-182, -160]], w: [[-165, -145]] });
    wall(L1, L1 + 1.1, { e: [[-142, -128]] });
    wall(L2, L2 + 1.1, { e: [[-176, -164]] }, X0, RX);
    this.addRamp(-90, -135, 40, 14, 0, L1, -1, 0);
    this.addRamp(-142.5, -170, 35, 12, L1, L2, -1, 0, { th: 1 });
    // brighter interior: pale floors, lit ceilings, long light strips, yellow guide stripes & painted parking stall bays!
    this.paint(cx, cz, X1 - X0 - 1, Z1 - Z0 - 1, 'gFloor', 0.03);
    this.paint(cx, cz, X1 - X0 - 1, Z1 - Z0 - 1, 'gFloor', L1 + 0.03);
    for (const [y, x0, x1] of [[L1 - TH - 0.03, X0, X1], [L2 - TH - 0.03, X0, RX]]) { const g = new THREE.PlaneGeometry(x1 - x0 - 1, Z1 - Z0 - 1); g.rotateX(Math.PI / 2); g.translate((x0 + x1) / 2, y, cz); this.addGeo(g, 'gCeil', false); }
    for (let x = X0 + 8; x < X1; x += 16) for (let z = Z0 + 10; z < Z1; z += 14) { this.box(x, L1 - TH - 0.08, z, 6, 0.1, 0.5, 'gLamp', 0, 4, false); if (x < RX) this.box(x, L2 - TH - 0.08, z, 6, 0.1, 0.5, 'gLamp', 0, 4, false); }
    for (const y of [0.05, L1 + 0.05]) {
      for (const z of [Z0 + 22, Z1 - 22]) this.paint(cx, z, X1 - X0 - 8, 0.5, 'paintY', y + 0.01);
      // White painted parking-stall dividers along North & South walls
      for (let sx = X0 + 8; sx <= X1 - 8; sx += 5.5) {
        this.paint(sx, Z0 + 4.5, 0.22, 6.2, 'paintW', y + 0.015);
        this.paint(sx, Z1 - 4.5, 0.22, 6.2, 'paintW', y + 0.015);
      }
    }
    // v7.5 Rooftop Helipad ("THE KILL DECK") on Level 2 + blinking green perimeter beacons + stairwell penthouse shack!
    this.paint(-185, -155, 19, 19, 'helipad', L2 + 0.045);
    for (const [bx, bz, ph] of [[-195, -165, 0.0], [-175, -165, 0.25], [-195, -145, 0.5], [-175, -145, 0.75]]) {
      this.box(bx, L2 + 0.2, bz, 0.5, 0.4, 0.5, 'char', 0, 2, false);
      this.beacon(bx, L2 + 0.55, bz, 0x38ff88, ph, 0.28);
    }
    // Rooftop elevator/stairwell penthouse shack with rusted blast shutter & industrial exhaust fan
    this.block(-202, -182, 9, 9, L2 + 4.4, { side: 'concrete', top: 'roof' }, 0, 4, L2);
    this.box(-197.42, L2 + 1.8, -182, 0.16, 3.2, 3.6, 'shutter', 0, [1.8, 1.6], false);
    this.box(-202, L2 + 4.5, -182, 9.2, 0.2, 9.2, 'neonPurple', 0, 4, false);
    this.mprop('vent_fan', -202, L2 + 4.4, -182, Math.PI / 2, 1.1);
    for (const [x, z] of [[X0 + 0.3, cz], [X1 - 0.3, cz]]) for (const y of [1.0, L1 + 0.8]) this.box(x, y, z, 0.1, 0.25, Z1 - Z0 - 4, 'neonOrange', 0, 4, false);
    this.garageLights = [[-185, 3.5, -150], [-130, 3.5, -165], [-175, L1 + 3, -145]];
    this.box(X1 + 0.3, L1 + 3, -175, 0.1, 0.4, 20, 'neonPurple', 0, 4, false);
    this.sign('PARKING', '#b066ff', X1 + 0.6, L1 + 2.0, -150, 12, 2.6, 1, 0, 0.35);
    this.sign('KILL DECK 24H', '#ff2a8a', X1 + 0.6, L1 + 5.2, -150, 14, 2.8, 1, 0, 0.55);
    this.sign('ROOF ↑', '#ffb02a', -124.5, L1 + 2.2, -177, 8, 2, 1, 0);
    // stuff inside
    for (let k = 0; k < 10; k++) this.prop(this.r() < 0.5 ? 'crate' : 'cone', X0 + 8 + this.r() * 84, Z0 + 6 + this.r() * 58, k < 5 ? 0.5 : L1 + 0.5);
    this.prop('barrel', -200, -130, 0.5); this.prop('barrel', -120, -185, 0.5); this.prop('barrel', -190, -180, L1 + 0.5);
    this.pick(-185, -155, 'missile', 99); this.pick(-200, -130, 'super', 13);
    this.pick(-130, -150, 'health', L1 + 0.5); this.pick(-190, -170, 'flame', L1 + 0.5);
    this.pick(-170, -135, 'ammo', 0.5); this.pick(-125, -180, 'mine', 0.5); this.pick(-195, -145, 'health', 0.5);
    // open lot around it
    for (const [x, z, t] of [[-80, -240, 'turbo'], [-240, -240, 'health'], [-250, -90, 'missile'], [-100, -80, 'ammo'], [-230, -205, 'mine']]) this.pick(x, z, t);
    for (const [x, z, rot] of [[-80, -200, 0.4], [-240, -110, 1.3], [-70, -100, -0.3], [-215, -235, 0]]) this.block(x, z, 6, 1, 1.2, { side: 'concrete', top: 'concrete' }, rot);
    this.addRamp(-235, -150, 9, 6, 0, 2.6, -1, 0);
    for (let k = 0; k < 6; k++) this.prop('crate', -80 - this.r() * 180, -215 - this.r() * 50);
    this.spawns.push({ x: -95, z: -225 }, { x: -245, z: -70 }, { x: -235, z: -255 });
  }

  buildTunnel() {
    const X0 = -205, X1 = -105, cx = (X0 + X1) / 2, L = X1 - X0;
    for (const s of [-1, 1]) {
      this.block(cx, s * 15, L, 2, 8, { side: 'concrete', top: 'dark' }, 0, 6);
      // Lower tunnel wall hazard warning stripes + wet drainage curb trenches
      this.box(cx, 0.9, s * 13.92, L - 2, 0.65, 0.1, 'hazard', 0, [3.2, 0.65], false);
      this.paint(cx, s * 13.2, L - 2, 1.1, 'grate', 0.026);
    }
    this.deck(cx, 0, L, 32, 8, 1.5);
    // Heavy structural steel/concrete support ribs spaced every 12m inside the tunnel bore!
    for (let x = X0 + 10; x <= X1 - 10; x += 12) {
      this.box(x, 6.25, 0, 0.9, 0.55, 28, 'char', 0, 4, false);
      for (const s of [-1, 1]) this.box(x, 3.25, s * 13.7, 0.9, 6.5, 0.55, 'char', 0, 4, false);
    }
    const glowTex = T.radial('rgba(255,255,255,0.9)', 'rgba(255,255,255,0)');
    const cyanPoolM = new THREE.MeshBasicMaterial({ map: glowTex, color: 0x2ae8ff, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false });
    const orgPoolM = new THREE.MeshBasicMaterial({ map: glowTex, color: 0xff8a2a, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false });
    const poolG = new THREE.PlaneGeometry(14, 14).rotateX(-Math.PI / 2);
    for (let x = X0 + 5; x < X1; x += 10) for (const s of [-1, 1]) {
      this.box(x, 5.2, s * 13.95, 4, 0.25, 0.1, s > 0 ? 'neonCyan' : 'neonOrange', 0, 4, false);
      if ((x - X0) % 20 === 5) {
        this.tunnelLights.push([x, 4.6, s * 10.5, s > 0 ? 0x2ae8ff : 0xff8a2a]);
        const pl = new THREE.Mesh(poolG, s > 0 ? cyanPoolM : orgPoolM);
        pl.position.set(x, 0.05, s * 9.5); pl.renderOrder = 1; pl.userData.noShadow = true;
        this.scene.add(pl); this.lodObjs.push(pl);
      }
    }
    for (const [x, dir] of [[X0, -1], [X1, 1]]) {
      // Soot-charred concrete portal lintel, hazard chevron bar, side pilasters & twin 3D industrial exhaust fan turbines!
      this.box(x + dir * 0.25, 7.25, 0, 0.85, 1.45, 31.6, 'char', 0, 4, false);
      this.box(x + dir * 0.12, 6.45, 0, 0.45, 0.48, 28.4, 'hazard', 0, [3.2, 0.48], false);
      this.box(x, 7.0, 0, 0.6, 0.35, 28, 'neonPink', 0, 4, false);
      for (const s of [-1, 1]) {
        this.box(x + dir * 0.28, 3.6, s * 14.35, 0.9, 7.2, 1.3, 'char', 0, 4, false);
        this.mprop('vent_fan', x + dir * 0.15, 8.0, s * 7.8, dir > 0 ? Math.PI / 2 : -Math.PI / 2, 1.25);
        this.beacon(x + dir * 0.55, 7.9, s * 13.8, 0xff281e, s > 0 ? 0.5 : 0.0, 0.36);
        this.mprop('barricade', x + dir * 3.8, 0, s * 12.2, dir > 0 ? Math.PI / 2 - s * 0.3 : -Math.PI / 2 + s * 0.3, 0.95, 0.95, 0.95, { liteSkip: true });
      }
      this.highwaySign('TUNNEL 9', 'LOW CLEARANCE · WATCH FOR MINES', '#2ae8ff', x + dir * 0.85, 9.6, 0, 10.2, 2.8, dir, 0);
      this.crater(x + dir * 10, dir * 2.5, 8.5);
    }
    this.sign('TUNNEL', '#9fdcff', X1 + 0.72, 7.3, 0, 12, 1.45, 1, 0, 0.4);
    this.sign('TUNNEL', '#9fdcff', X0 - 0.72, 7.3, 0, 12, 1.45, -1, 0, 0.4);
    this.addRamp(-155, 31, 30, 12, 0, 8, 0, -1);
    this.pick(-130, 0, 'turbo', 99); this.pick(-185, 0, 'missile', 99); this.pick(-155, 6, 'ammo', 0.5); this.pick(-120, -8, 'health', 0.5);
    for (let k = 0; k < 6; k++) this.prop('cone', X0 + 6 + this.r() * (L - 12), (this.r() - 0.5) * 20, 0.5);
    this.spawns.push({ x: -235, z: 0 });
    // Warm fire-glow pools on the ground around every ground-level burning barrel & wreck (skip elevated braziers/furnace!)
    const firePoolM = new THREE.MeshBasicMaterial({ map: glowTex, color: 0xff6e20, transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false });
    const firePoolG = new THREE.PlaneGeometry(11, 11).rotateX(-Math.PI / 2);
    for (const fp of this.fireSpots) {
      if (fp.y > 4.0) continue;
      const m = new THREE.Mesh(firePoolG, firePoolM);
      m.position.set(fp.x, Math.max(0.05, fp.y - 1.35), fp.z); m.renderOrder = 1; m.userData.noShadow = true;
      this.scene.add(m); this.lodObjs.push(m);
    }
  }

  buildSkyline() {
    const r = T.rng(21);
    const wins = [T.windowsTexture(4), T.windowsTexture(5), T.windowsTexture(6)];
    for (const w of wins) { w.wrapS = w.wrapT = THREE.RepeatWrapping; }
    for (let k = 0; k < 3; k++) this.mat['sky' + k] = new THREE.MeshStandardMaterial({ color: 0x161822, roughness: 0.85, emissive: 0xffffff, emissiveMap: wins[k], emissiveIntensity: 0.9, fog: true });
    for (let i = 0; i < 90; i++) {
      const a = r() * Math.PI * 2, d = 340 + r() * 160;
      const w = 22 + r() * 34, h = 50 + r() * 150, rot = r() * 3, x = Math.cos(a) * d, z = Math.sin(a) * d;
      this.later.push(K => {
        if (K) { // distant Kenney towers (low-detail versions) with lit windows
          const names = h > 90 ? ['low-detail-building-a', 'low-detail-building-b', 'low-detail-building-c', 'low-detail-building-d', 'low-detail-building-e', 'low-detail-building-f', 'low-detail-building-h'] : ['low-detail-building-g', 'low-detail-building-i', 'low-detail-building-j', 'low-detail-building-k', 'low-detail-building-l', 'low-detail-building-m', 'low-detail-building-wide-a', 'low-detail-building-wide-b'];
          this.kp(K.city, names[i % names.length], x, 0, z, rot, w, h, w, 'F', false); return;
        }
        const g = this.boxGeo(w, h, w, [18, 36]); g.applyMatrix4(new THREE.Matrix4().makeRotationY(rot).setPosition(x, h / 2, z));
        this.addGeo(g, 'sky' + (i % 3), false);
      });
    }
  }
  // backdrop ring outside the boundary wall: industrial yards by the scrapyard/freeway, offices by downtown/garage
  buildOuter() {
    const r = T.rng(77), O = HALF + 6;
    const ind = ['building-a', 'building-b', 'building-c', 'building-d', 'building-e', 'building-f', 'building-g', 'building-h', 'building-i', 'building-j', 'building-k', 'building-l', 'building-m', 'building-n', 'building-o', 'building-p', 'building-q', 'building-r', 'building-s', 'building-t'];
    const tall = ['water-tower', 'chimney-large', 'detail-tank-large'];
    const com = [...'abcdefghijklmn'].map(c => 'low-detail-building-' + c).concat(['low-detail-building-wide-a', 'low-detail-building-wide-b']);
    this.later.push(K => {
      if (!K) return;
      const C = K.city;
      for (let side = 0; side < 4; side++) for (let t = -HALF - 10; t < HALF + 10; t += 30 + r() * 12) {
        const off = O + 8 + r() * 14;
        const [x, z] = [[t, off], [off, t], [t, -off], [-off, t]][side];
        const indZone = x > 0; // east half: scrapyard + freeway
        const rot = [Math.PI, -Math.PI / 2, 0, Math.PI / 2][side];
        if (indZone && this.lite) continue; // phones: skip the detailed industrial backdrop
        if (indZone) {
          const n = r() < 0.18 ? tall[Math.floor(r() * tall.length)] : 'ind:' + ind[Math.floor(r() * ind.length)];
          const name = n.replace('ind:', ''), sz = C.sizeOf('industrial', name) || C.size(name), s = (n.startsWith('ind:') ? 16 : 11) + r() * 8;
          this.kp(C, name, x, 0, z, rot, sz.x * s, sz.y * s * (n.startsWith('ind:') ? 1 : 1.3), sz.z * s, r() < 0.5 ? '' : 'B', false, n.startsWith('ind:') ? 'industrial' : null);
        } else {
          const name = com[Math.floor(r() * com.length)], sz = C.size(name), s = 24 + r() * 14;
          this.kp(C, name, x, 0, z, rot, sz.x * s, sz.y * s, sz.z * s, r() < 0.6 ? '' : 'B', false, 'commercial');
        }
      }
    });
  }
  // static decoration: collision now (so the AI nav grid sees it), Kenney visual later (box fallback)
  deco(name, pack, x, z, rot, w, h, d, { y = 0, solid = true, fb = 'metal', variant = '', fire = false, kit = 'city', sw = w, sd = d } = {}) {
    if (solid) this.addSolid(x, z, sw, sd, y + h, rot, y > 0.5 ? y : 0);
    if (fire) this.fireSpots.push(new THREE.Vector3(x, y + h + 0.1, z));
    this.later.push(K => { if (!K) return fb && this.box(x, y + h / 2, z, w, h, d, fb, rot); this.kp(K[kit], name, x, y, z, rot, w, h, d, variant, false, pack); if (solid) this.proxyCaster(x, y + h / 2, z, sw, h, sd, rot); });
  }
  // cheap box stand-in that only renders into the shadow map
  proxyCaster(x, y, z, w, h, d, rot) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.applyMatrix4(new THREE.Matrix4().makeRotationY(rot).setPosition(x, y, z));
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', g.attributes.position); pg.computeBoundingBox();
    (this.proxies ||= []).push(pg);
  }
  // ---- kit helpers (visuals run in dress(), after the Kenney kit has loaded)
  kp(kit, name, x, y, z, rot, w, h, d, variant = '', shadow = true, pack = null) {
    for (const [g, mat] of kit.place(name, x, y, z, rot, w, h, d, variant, pack)) this.addGeo(g, mat, shadow);
  }
  kitBuilding(k, x, z, w, d, h) {
    const r = this.dr, asp = h / Math.max(w, d);
    // phones (medium/low tier) get Kenney's low-detail versions of the city blocks: about a tenth of the triangles
    const names = this.lite ? [...'abcdefghijklmn'].map(c => 'low-detail-building-' + c).concat(['low-detail-building-wide-a', 'low-detail-building-wide-b'])
      : [...'abcdefghijklmn'].map(c => 'building-' + c).concat([...'abcde'].map(c => 'building-skyscraper-' + c));
    this.kitBld ||= names.filter(n => k.sizeOf('commercial', n)).map(n => { const s = k.sizeOf('commercial', n); return { n, a: s.y / Math.max(s.x, s.z), fp: s.x / s.z }; });
    const sorted = this.kitBld.slice().sort((p, q) => Math.abs(p.a - asp) - Math.abs(q.a - asp));
    const c = sorted[Math.floor(r() * Math.min(4, sorted.length))];
    const swap = (c.fp > 1) !== (w / d > 1) && Math.abs(Math.log(c.fp)) > 0.15;
    const rot = (swap ? Math.PI / 2 : 0) + (r() < 0.5 ? 0 : Math.PI);
    const vr = r(), variant = vr < 0.48 ? '' : (vr < 0.78 ? 'B' : 'R');
    this.kp(k, c.n, x, 0, z, rot, swap ? d : w, h, swap ? w : d, variant, false, 'commercial');
    this.proxyCaster(x, h / 2, z, w, h, d, 0);
  }
  // burnt / crushed Kenney car hulk scaled into a w x h x d box (model axes: x = width, z = length)
  kitCar(k, x, y, z, rot, w, h, d, crushed = false) {
    const cars = ['sedan', 'hatchback-sports', 'taxi', 'police', 'van', 'suv', 'sedan-sports', 'delivery', 'suv-luxury'];
    const n = cars[Math.floor(this.dr() * cars.length)];
    this.kp(k, n, x, y, z, rot, w, crushed ? h : h * 1.05, d, '', false, null);
    this.proxyCaster(x, y + h / 2, z, w * 0.9, h * 0.9, d * 0.9, rot);
  }
  // add the Kenney visuals & custom Blender hero map-props queued during build(), then batch everything
  dress(K, { lite = false, mapProps = null } = {}) {
    this.lite = lite;
    if (lite) for (const k of ['concrete', 'dark', 'ramp', 'roof', 'walk', 'deckTop', 'metal', 'rust', 'barrier']) if (this.mat[k]) { this.mat[k].normalMap = null; this.mat[k].needsUpdate = true; } // phones: albedo-only walls
    if (K) { Object.assign(this.mat, K.city.mats, K.cars.mats); this.mat.k_car = K.cars.mats.k_car; }
    let MP = null;
    if (mapProps) {
      MP = new Map();
      for (const ch of mapProps.children) if (ch.name.startsWith('prop__')) MP.set(ch.name, ch);
    }
    for (const f of this.later) f(K, MP);
    this.later = [];
    this.finalize();
  }

  // ------------------------------------------------------------------ navigation for the AI
  // Two-layer grid: layer 0 = street level (works under bridges/decks), layer 1 = top surfaces (ramps, decks, roofs).
  buildNav() {
    const N = NN * NN, walk = this.walk = new Uint8Array(N * 2), h1 = this.h1 = new Float32Array(N);
    const smp = [[0, 0], [2.4, 0], [-2.4, 0], [0, 2.4], [0, -2.4]];
    for (let j = 0; j < NN; j++) for (let i = 0; i < NN; i++) {
      const x = -HALF + (i + 0.5) * NAV, z = -HALF + (j + 0.5) * NAV, k = j * NN + i;
      if (Math.abs(x) > HALF - 4 || Math.abs(z) > HALF - 4) continue;
      let ok = true;
      for (const [ox, oz] of smp) if (this.heightAt(x + ox, z + oz, 0.3) > 0.9) { ok = false; break; }
      walk[k * 2] = ok ? 1 : 0;
      const top = this.heightAt(x, z);
      h1[k] = top;
      if (top > 0.9 && top < 30) {
        let flat = true;
        for (const [ox, oz] of smp) { const t = this.heightAt(x + ox, z + oz); if (Math.abs(t - top) > 0.9 || t > top + 0.75) { flat = false; break; } }
        walk[k * 2 + 1] = flat ? 1 : 0;
      }
    }
    this.gScore = new Float32Array(N * 2); this.from = new Int32Array(N * 2); this.seen = new Uint32Array(N * 2); this.stamp = 0;
    this.heap = new Int32Array(N * 8); this.heapF = new Float32Array(N * 8);
    this.walkable = [];
    for (let k = 0; k < N; k++) if (walk[k * 2]) this.walkable.push(k * 2);
  }
  navIdx(x, z) { return Math.max(0, Math.min(NN - 1, Math.floor((z + HALF) / NAV))) * NN + Math.max(0, Math.min(NN - 1, Math.floor((x + HALF) / NAV))); }
  navPos(n, out = new THREE.Vector3()) { const k = n >> 1; return out.set(-HALF + (k % NN + 0.5) * NAV, (n & 1) ? this.h1[k] : 0, -HALF + (Math.floor(k / NN) + 0.5) * NAV); }
  navNode(x, z, y) { // node id = cell*2 + layer
    const k0 = this.navIdx(x, z), i0 = k0 % NN, j0 = Math.floor(k0 / NN);
    const want1 = y > 1.2;
    for (let rr = 0; rr < 8; rr++) for (let dj = -rr; dj <= rr; dj++) for (let di = -rr; di <= rr; di++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== rr) continue;
      const i = i0 + di, j = j0 + dj; if (i < 0 || j < 0 || i >= NN || j >= NN) continue;
      const k = j * NN + i;
      if (want1 && this.walk[k * 2 + 1] && Math.abs(this.h1[k] - y) < 2.5) return k * 2 + 1;
      if (!want1 && this.walk[k * 2]) return k * 2;
    }
    return -1;
  }
  randomWalkable(rand = Math.random) { return this.navPos(this.walkable[Math.floor(rand() * this.walkable.length)]); }
  // A*; returns array of Vector3 waypoints (y = surface height) or null
  findPath(from, to, maxIter = 16000) {
    const s = this.navNode(from.x, from.z, from.y), t = this.navNode(to.x, to.z, to.y ?? 0);
    if (s < 0 || t < 0) return null;
    if (s === t) return [new THREE.Vector3(to.x, to.y ?? 0, to.z)];
    const st = ++this.stamp, g = this.gScore, fr = this.from, seen = this.seen, H = this.heap, HF = this.heapF, walk = this.walk, h1 = this.h1;
    const tk = t >> 1, ti = tk % NN, tj = Math.floor(tk / NN);
    const h = n => { const k = n >> 1, dx = Math.abs(k % NN - ti), dz = Math.abs(Math.floor(k / NN) - tj); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    let n = 0;
    const push = (k, f) => { let i = n++; H[i] = k; HF[i] = f; while (i > 0) { const p = (i - 1) >> 1; if (HF[p] <= HF[i]) break; const a = H[p]; H[p] = H[i]; H[i] = a; const b = HF[p]; HF[p] = HF[i]; HF[i] = b; i = p; } };
    const pop = () => { const top = H[0]; n--; H[0] = H[n]; HF[0] = HF[n]; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < n && HF[l] < HF[m]) m = l; if (r < n && HF[r] < HF[m]) m = r; if (m === i) break; const a = H[m]; H[m] = H[i]; H[i] = a; const b = HF[m]; HF[m] = HF[i]; HF[i] = b; i = m; } return top; };
    seen[s] = st; g[s] = 0; fr[s] = -1; push(s, h(s));
    let it = 0, found = false;
    const ok = (k, L) => walk[k * 2 + L] === 1;
    while (n > 0 && it++ < maxIter && n < H.length - 32) {
      const u = pop(); if (u === t) { found = true; break; }
      const k = u >> 1, L = u & 1, ki = k % NN, kj = Math.floor(k / NN), gk = g[u], hu = L ? h1[k] : 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const i = ki + di, j = kj + dj; if (i < 0 || j < 0 || i >= NN || j >= NN) continue;
        const q = j * NN + i;
        for (let M = 0; M < 2; M++) {
          if (!ok(q, M)) continue;
          const hq = M ? h1[q] : 0;
          if (Math.abs(hq - hu) > (L === M ? 2.4 : 1.3)) continue;
          if (di && dj && !((ok(kj * NN + i, M) || ok(kj * NN + i, L)) && (ok(j * NN + ki, M) || ok(j * NN + ki, L)))) continue;
          const v = q * 2 + M, ng = gk + (di && dj ? 1.414 : 1) + (M ? 0.15 : 0);
          if (seen[v] === st && g[v] <= ng) continue;
          seen[v] = st; g[v] = ng; fr[v] = u; push(v, ng + h(v));
        }
      }
    }
    if (!found) return null;
    const path = []; let u = t;
    while (u !== -1 && path.length < 500) { path.push(this.navPos(u)); u = fr[u]; }
    path.reverse(); path[path.length - 1].set(to.x, to.y ?? path[path.length - 1].y, to.z);
    return path;
  }

  update(t) { for (const f of this.animated) f(t); }
}
World.prototype._sp = { top: 0, bot: 0 };
