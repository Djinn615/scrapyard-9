import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from './textures.js?v=16';

// v8.0 map: 340 x 340 m dark realistic war-torn city (Twisted Metal Black / 2012 vibe)
// Real elevation (sunken Crater Pit -3.2m, Scrapyard slag berms, raised curbed sidewalks,
// elevated collapsed highway overpass, 3-level brutalist parking deck, concrete underpass tunnel)
// + 15 custom Blender PBR architectural & urban combat meshes (zero cartoon toy blocks / neon clutter).
export const HALF = 170;
const CELL = 16, GN = Math.ceil((HALF * 2) / CELL) + 2;
const CHUNK = 160;
const NAV = 6, NN = Math.ceil((HALF * 2) / NAV);

export const ZONES = [
  { name: 'DOWNTOWN',       x0: -168, x1: -24,  z0: 24,   z1: 168,  col: '#9bb4cc', lx: -96,  lz: 96 },
  { name: 'SCRAPYARD',      x0: 24,   x1: 168,  z0: 24,   z1: 168,  col: '#d99a4a', lx: 98,   lz: 98 },
  { name: 'FREEWAY',        x0: 24,   x1: 168,  z0: -168, z1: -24,  col: '#d96b4a', lx: 98,   lz: -96 },
  { name: 'PARKING GARAGE', x0: -168, x1: -24,  z0: -168, z1: -24,  col: '#a8b2c4', lx: -95,  lz: -102 },
  { name: 'TUNNEL',         x0: -136, x1: -56,  z0: -16,  z1: 16,   col: '#c4b08a', lx: -96,  lz: 0 },
  { name: 'THE PIT',        x0: -38,  x1: 38,   z0: -38,  z1: 38,   col: '#ff7a3a', lx: 0,    lz: 0 },
];

export const ZONE_MOODS = {
  DOWNTOWN:         { fog: 0x161c24, hemiSky: 0x62748c, hemiGround: 0x221f1c, fogMul: 1.02 },
  SCRAPYARD:        { fog: 0x211b17, hemiSky: 0x766c62, hemiGround: 0x2a2018, fogMul: 1.08 },
  FREEWAY:          { fog: 0x1a1e26, hemiSky: 0x68788e, hemiGround: 0x221e1c, fogMul: 0.96 },
  'PARKING GARAGE': { fog: 0x12151a, hemiSky: 0x546070, hemiGround: 0x1d1c1a, fogMul: 1.28 },
  TUNNEL:           { fog: 0x111316, hemiSky: 0x4e5864, hemiGround: 0x1b1815, fogMul: 1.42 },
  'THE PIT':        { fog: 0x221814, hemiSky: 0x726862, hemiGround: 0x2d1e16, fogMul: 0.94 },
  STREETS:          { fog: 0x181d25, hemiSky: 0x66788e, hemiGround: 0x221e1b, fogMul: 1.0 },
};

const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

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
    // Elevated & key tactical route goals for roaming AI (overpass, garage decks, tunnel roof, pit floor, scrapyard)
    this.routeSpots = [
      [0, -3.2, 0], [66, 7.2, -84], [122, 7.2, -84], [132, 7.2, -124],
      [-94, 5.4, -104], [-102, 10.8, -102], [-96, 6.8, 0], [-116, 5.5, 58], [92, 0.5, 88],
    ].map(([x, y, z]) => ({ x, y, z }))
     .filter(p => this.navNode(p.x, p.z, p.y) >= 0 && Math.abs(this.navPos(this.navNode(p.x, p.z, p.y)).y - p.y) < 2.8);
  }

  // ------------------------------------------------------------------ continuous terrain elevation
  // Smooth analytical heightfield shared identically by physics (floorAt/heightAt/nav) and the 160x160 visual ground mesh.
  terrainY(x, z) {
    let y = 0;
    // 1. Central Sunken Crater Pit (r < 38m bowls smoothly down to -3.2m at r <= 20m)
    const rPit = Math.hypot(x, z);
    if (rPit < 38) {
      y -= 3.2 * sstep(38, 20, rPit);
    }
    // 2. Scrapyard Industrial Slag & Dirt Undulation (NE quadrant open combat lanes, kept flat under crane & foundries)
    if (x > 26 && z > 26 && x < 154 && z < 154) {
      const mEdge = sstep(26, 44, x) * sstep(26, 44, z) * sstep(154, 138, x) * sstep(154, 138, z);
      // Flatten pad around lattice gantry crane (92, 88) & foundries (136,132) & (52,136)
      const fCrane = sstep(12, 24, Math.hypot(x - 92, z - 88));
      const fFound1 = sstep(16, 26, Math.hypot(x - 134, z - 130));
      const fFound2 = sstep(16, 26, Math.hypot(x - 54, z - 134));
      const mask = mEdge * fCrane * fFound1 * fFound2;
      if (mask > 0.001) {
        const wave = (Math.sin(x * 0.075 + 0.6) * Math.cos(z * 0.068 - 0.3) * 0.5 + 0.5) * 1.45
          + (Math.sin((x + z) * 0.052) * 0.5 + 0.5) * 0.55;
        y += wave * mask;
      }
    }
    return y;
  }

  // ------------------------------------------------------------------ queries
  _local(o, x, z) { const dx = x - o.x, dz = z - o.z; return [dx * o.c - dz * o.s, dx * o.s + dz * o.c]; }
  _cell(x, z) {
    const i = Math.floor((x + HALF) / CELL) + 1, j = Math.floor((z + HALF) / CELL) + 1;
    if (i < 0 || j < 0 || i >= GN || j >= GN) return null;
    return this.grid[j * GN + i];
  }
  _span(o, x, z, out) {
    const [lx, lz] = this._local(o, x, z);
    if (Math.abs(lx) > o.hx || Math.abs(lz) > o.hz) return false;
    if (o.ramp) { const t = (lx + o.hx) / (2 * o.hx); out.top = o.lo + (o.hi - o.lo) * t; out.bot = o.th === Infinity ? -10 : out.top - o.th; }
    else { out.top = o.top; out.bot = o.bot; }
    return true;
  }
  inBounds(x, z) { return x > -HALF && x < HALF && z > -HALF && z < HALF; }
  heightAt(x, z, y = Infinity) {
    if (!this.inBounds(x, z)) return 100;
    const cell = this._cell(x, z), sp = this._sp;
    let h = this.terrainY(x, z);
    for (const o of cell) {
      if (o.dead || !this._span(o, x, z, sp)) continue;
      if (sp.bot > h + 0.05 && sp.bot >= y + 1.6) continue;
      if (sp.top > h) h = sp.top;
    }
    return h;
  }
  floorAt(x, z, y) {
    if (!this.inBounds(x, z)) return this.terrainY(x, z);
    const cell = this._cell(x, z), sp = this._sp;
    let h = this.terrainY(x, z);
    for (const o of cell) {
      if (o.dead || !this._span(o, x, z, sp)) continue;
      if (sp.top <= y + 0.9 && sp.top > h) h = sp.top;
    }
    return h;
  }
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
    if (y < this.terrainY(x, z)) return true;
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
  addSolid(x, z, w, d, top, rot = 0, bot = -6, map = true) {
    return this._register({ x, z, hx: w / 2, hz: d / 2, top, bot, rot, c: Math.cos(rot), s: Math.sin(rot) }, map);
  }
  // Gritty concrete/steel ramp (replaces neon-orange glowing ramp lips with weathered hazard chevron trim!)
  addRamp(x, z, length, width, lo, hi, dx, dz, { th = Infinity, mat = 'ramp', lip = true } = {}) {
    const rot = Math.atan2(-dz, dx);
    const o = this._register({ x, z, hx: length / 2, hz: width / 2, lo, hi, th, rot, c: Math.cos(rot), s: Math.sin(rot), ramp: true });
    const hx = length / 2, shape = new THREE.Shape();
    const base = Math.min(lo, hi) - 3.6;
    if (th === Infinity) { shape.moveTo(-hx, base); shape.lineTo(hx, base); shape.lineTo(hx, hi); shape.lineTo(-hx, lo); }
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
      const l = new THREE.BoxGeometry(0.45, 0.10, width * 0.96); l.translate(hx - 0.25, hi + 0.03, 0);
      l.applyMatrix4(new THREE.Matrix4().makeRotationY(rot)); l.translate(x, 0, z);
      this.addGeo(l, 'hazard', false);
      // Low steel side curbs along ramp edges
      for (const sz of [-1, 1]) {
        const curb = new THREE.BoxGeometry(length, 0.34, 0.28);
        const slope = Math.atan2(hi - lo, length);
        curb.rotateZ(slope);
        curb.translate(0, (lo + hi) * 0.5 + 0.12, sz * (width * 0.5 - 0.14));
        curb.applyMatrix4(new THREE.Matrix4().makeRotationY(rot)); curb.translate(x, 0, z);
        this.addGeo(curb, 'rust', false);
      }
    }
    return o;
  }

  // ------------------------------------------------------------------ geometry batching
  addGeo(g, mat, shadow = true) {
    const geo = g.index ? g.toNonIndexed() : g;
    const keep = ['position', 'normal', 'uv'];
    for (const k of Object.keys(geo.attributes)) if (!keep.includes(k)) geo.deleteAttribute(k);
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    geo.clearGroups();
    geo.computeBoundingBox();
    const c = geo.boundingBox.getCenter(new THREE.Vector3());
    const ci = Math.floor((c.x + HALF + 80) / CHUNK), cj = Math.floor((c.z + HALF + 80) / CHUNK);
    const key = `${mat}|${shadow ? 1 : 0}|${ci},${cj}`;
    let b = this.batches.get(key); if (!b) this.batches.set(key, (b = { mat, shadow, geos: [] }));
    b.geos.push(geo);
  }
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
  box(x, y, z, w, h, d, mat, rot = 0, tile = 4, shadow = true, unit = false) {
    const g = this.boxGeo(w, h, d, tile, unit);
    const m4 = new THREE.Matrix4().makeRotationY(rot).setPosition(x, y, z);
    if (typeof mat === 'string') { g.applyMatrix4(m4); this.addGeo(g, mat, shadow); return; }
    const sides = this._faces(g, [0, 1, 4, 5]), top = this._faces(g, [2]);
    sides.applyMatrix4(m4); top.applyMatrix4(m4);
    this.addGeo(sides, mat.side, shadow); this.addGeo(top, mat.top, shadow);
  }
  block(x, z, w, d, h, mat, rot = 0, tile = 4, bot = 0) {
    this.addSolid(x, z, w, d, h, rot, bot);
    this.box(x, bot + (h - bot) / 2, z, w, h - bot, d, mat, rot, tile);
  }
  sidewalk(x, z, w, d) {
    // Raised concrete sidewalk (+0.22m — cars smoothly hop curbs with suspension kick!)
    const h = 0.22;
    this.addSolid(x, z, w, d, h, 0, -0.5, false);
    this.box(x, h / 2 - 0.1, z, w, h + 0.2, d, { side: 'concrete', top: 'sidewalk' }, 0, 4, false);
  }
  deck(x, z, w, d, top, th, mat = { side: 'limestone', top: 'deckTop' }) {
    this.addSolid(x, z, w, d, top, 0, top - th);
    this.box(x, top - th / 2, z, w, th, d, mat, 0, 4);
    const u = this.boxGeo(w, 0.01, d, 6); const f = this._faces(u, [3]); f.translate(x, top - th, z); this.addGeo(f, 'dark', false);
  }
  paint(x, z, w, d, mat = 'paintW', y = null, rot = 0) {
    const yy = y == null ? this.terrainY(x, z) + 0.03 : y;
    const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2);
    if (rot) g.rotateY(rot);
    g.translate(x, yy, z); this.addGeo(g, mat, false);
  }
  crater(x, z, size = 7, y = null) {
    const yy = y == null ? this.terrainY(x, z) + 0.04 : y;
    const g = new THREE.PlaneGeometry(size, size); g.rotateX(-Math.PI / 2);
    g.rotateY((x * 1.37 + z * 0.83) % 6.28); g.translate(x, yy, z);
    this.addGeo(g, 'crater', false);
  }
  beacon(x, y, z, col = 0xff2218, phase = 0, rad = 0.28) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(rad, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(3.2) }));
    m.position.set(x, y, z); m.userData.noShadow = true; this.scene.add(m); this.lodObjs.push(m);
    this.animated.push(t => { const f = (t * 1.4 + phase) % 1; m.visible = f < 0.45; });
  }
  highwaySign(line1, line2, accent, x, y, z, w, h, faceX, faceZ) {
    const rot = Math.atan2(faceX, faceZ);
    const L = Math.hypot(faceX, faceZ) || 1, nx = faceX / L, nz = faceZ / L;
    this.box(x - nx * 0.16, y, z - nz * 0.16, w + 0.35, h + 0.35, 0.22, 'char', rot, 4, false);
    const tex = T.highwayGantryTex(line1, line2, accent);
    const mat = new THREE.MeshStandardMaterial({ map: tex, emissive: new THREE.Color(0xffffff), emissiveMap: tex, emissiveIntensity: 0.28, roughness: 0.72, metalness: 0.22 });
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
  searchlight(x, y, z, col = 0x9ab4d4, phase = 0, height = 160, baseR = 0.7, topR = 13.0, sweep = 0.30) {
    if (!this._beamTex) this._beamTex = T.searchlightBeamTex();
    const piv = new THREE.Group(); piv.position.set(x, y, z);
    const geo = new THREE.CylinderGeometry(topR, baseR, height, 14, 1, true);
    geo.translate(0, height / 2, 0);
    const mat = new THREE.MeshBasicMaterial({ map: this._beamTex, color: col, transparent: true, opacity: 0.11, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const cone = new THREE.Mesh(geo, mat); cone.renderOrder = 3; cone.userData.noShadow = true;
    piv.add(cone); this.scene.add(piv);
    this.animated.push(t => {
      piv.rotation.x = Math.sin(t * 0.22 + phase) * sweep;
      piv.rotation.z = Math.cos(t * 0.17 + phase * 1.6) * sweep;
    });
  }
  // Place custom Blender architecture/landmark asset (batched straight into chunked PBR draw calls!)
  arch(name, x, y, z, rot = 0, sx = 1, sy = sx, sz = sx, { solid = null, shadow = true, liteSkip = false, map = true } = {}) {
    const yy = y === 'g' ? this.terrainY(x, z) : y;
    if (solid) {
      const [sw, sd, sh] = solid;
      this.addSolid(x, z, sw, sd, yy + sh, rot, yy > 0.5 ? yy : -6, map);
      if (shadow) this.proxyCaster(x, yy + sh / 2, z, sw * 0.96, sh, sd * 0.96, rot);
    }
    this.later.push((K, MP, ARCH) => {
      if (!ARCH || (liteSkip && this.lite)) return;
      const src = ARCH.get('arch__' + name); if (!src) return;
      const m4 = new THREE.Matrix4().compose(
        new THREE.Vector3(x, yy, z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot),
        new THREE.Vector3(sx, sy, sz)
      );
      src.updateMatrixWorld(true);
      src.traverse(o => {
        if (!o.isMesh || !o.geometry) return;
        const mName = o.material?.name || 'm_concrete';
        const matKey = this.mat[mName] ? mName : 'm_concrete';
        const g = o.geometry.clone();
        g.applyMatrix4(o.matrixWorld);
        g.applyMatrix4(m4);
        this.addGeo(g, matKey, false);
      });
    });
  }
  // Place animated / special prop from map-props.glb (braziers, crushers, arch_truss, vent_fan, searchlight, hydrant)
  mprop(name, x, y, z, rot = 0, sx = 1, sy = sx, sz = sx, { liteSkip = false, parent = null, solid = null } = {}) {
    const yy = y === 'g' ? this.terrainY(x, z) : y;
    if (solid) this.addSolid(x, z, solid[0], solid[1], yy + solid[2], rot, yy > 0.5 ? yy : -6);
    this.later.push((K, MP) => {
      if (!MP || (liteSkip && this.lite)) return;
      const src = MP.get('prop__' + name); if (!src) return;
      const obj = src.clone(true);
      obj.position.set(x, yy, z); obj.rotation.set(0, rot, 0); obj.scale.set(sx, sy, sz);
      obj.traverse(o => {
        if (o.isMesh) {
          o.castShadow = false; o.receiveShadow = true;
          if (o.material && 'envMapIntensity' in o.material) o.material.envMapIntensity = 0.95;
        }
      });
      if (parent) parent.add(obj);
      else { obj.matrixAutoUpdate = false; obj.updateMatrix(); this.scene.add(obj); this.lodObjs.push(obj); }
    });
  }
  proxyCaster(x, y, z, w, h, d, rot) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.applyMatrix4(new THREE.Matrix4().makeRotationY(rot).setPosition(x, y, z));
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', g.attributes.position); pg.computeBoundingBox();
    (this.proxies ||= []).push(pg);
  }
  pick(x, z, type, y = Infinity) { this.pickupSpots.push({ x, z, type, ylevel: y }); }
  prop(type, x, z, y = Infinity, rot = 0) { this.propSpots.push({ type, x, z, ylevel: y, rot }); }

  finalize() {
    const SC = 60, cast = new Map();
    for (const b of this.batches.values()) {
      if (b.shadow) for (const x of b.geos) {
        const bb = x.boundingBox, k = Math.floor((bb.min.x + bb.max.x) / 2 / SC) + ',' + Math.floor((bb.min.z + bb.max.z) / 2 / SC);
        const pg = new THREE.BufferGeometry(); pg.setAttribute('position', x.attributes.position.clone());
        (cast.get(k) || cast.set(k, []).get(k)).push(pg);
      }
      const g = mergeGeometries(b.geos, false);
      if (!g) continue;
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
  setDrawDistance(d) { this.drawDist = d; }
  cull(cam) {
    const d = this.drawDist || 380;
    for (const m of this.chunks) { const s = m.geometry.boundingSphere; m.visible = s.center.distanceTo(cam) - s.radius < d; }
    for (const m of this.lodObjs) m.visible = m.position.distanceTo(cam) < d;
  }

  // ------------------------------------------------------------------ build
  build() {
    const S = this.scene;
    this.lodObjs = [];
    const rep = (t, n = 1) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(n, n); return t; };
    const TL = new THREE.TextureLoader();
    const ph = (n, srgb = true) => {
      const t = TL.load(`assets/tex/${n}.jpg?v=16`);
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const phm = (n, opts = {}) => new THREE.MeshStandardMaterial({
      map: ph(n + '_diff'),
      normalMap: ph(n + '_nor', false),
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 0.9,
      ...opts,
    });
    const deckT = rep(T.concreteTexture(17, '#4c4e52'));
    const skyDiff = ph('skywin_diff'), skyEmit = ph('skywin_emit');

    // Unified dark realistic PBR material library (shared across world geometry AND city-arch.glb!)
    this.mat = {
      concrete:        phm('concrete', { color: 0x7a7b7e, roughness: 0.90 }),
      limestone:       phm('limestone', { color: 0x8e8e92, roughness: 0.88 }),
      brick:           phm('brick', { color: 0x9e8c84, roughness: 0.90 }),
      sidewalk:        phm('sidewalk', { color: 0x908e88, roughness: 0.88 }),
      dark:            phm('concrete', { color: 0x42444a, roughness: 0.94 }),
      char:            new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.95, metalness: 0.08 }),
      ramp:            phm('concrete', { color: 0x62605d, roughness: 0.84, metalness: 0.12 }),
      roof:            phm('concrete', { color: 0x36383e, roughness: 0.94 }),
      deckTop:         phm('asphalt', { color: 0x6c6e74, roughness: 0.84 }),
      metal:           phm('corrugated', { color: 0x52565e, roughness: 0.56, metalness: 0.72 }),
      rust:            phm('rust', { color: 0x906c58, roughness: 0.82, metalness: 0.46 }),
      rebar:           new THREE.MeshStandardMaterial({ color: 0x4f2c1c, roughness: 0.82, metalness: 0.76 }),
      cable:           new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.74, metalness: 0.55 }),
      hazard:          new THREE.MeshStandardMaterial({ map: T.hazardChevronTex(), roughness: 0.78, metalness: 0.24 }),
      shutter:         new THREE.MeshStandardMaterial({ map: T.shutterTex(), roughness: 0.78, metalness: 0.45 }),
      paintW:          new THREE.MeshStandardMaterial({ color: 0x9c9a92, roughness: 0.86, transparent: true, opacity: 0.62, polygonOffset: true, polygonOffsetFactor: -2 }),
      paintY:          new THREE.MeshStandardMaterial({ color: 0xab8220, roughness: 0.84, transparent: true, opacity: 0.72, polygonOffset: true, polygonOffsetFactor: -2 }),
      crosswalk:       new THREE.MeshStandardMaterial({ map: T.crosswalkTex(), transparent: true, opacity: 0.76, roughness: 0.88, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
      manhole:         new THREE.MeshStandardMaterial({ map: T.manholeTex(), transparent: true, roughness: 0.62, metalness: 0.72, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
      helipad:         new THREE.MeshStandardMaterial({ map: T.helipadTex(), transparent: true, opacity: 0.86, roughness: 0.82, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
      crater:          new THREE.MeshBasicMaterial({ map: T.craterDecal(), transparent: true, opacity: 0.88, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }),
      grate:           new THREE.MeshStandardMaterial({ map: T.grateTexture(), roughness: 0.68, metalness: 0.72, polygonOffset: true, polygonOffsetFactor: -2 }),
      sodiumLight:     new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.55, 0.55) }),
      lamp:            new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 2.2, 1.4) }),
      gFloor:          new THREE.MeshStandardMaterial({ map: deckT, color: 0x7c7a74, roughness: 0.82, emissive: 0x161410, polygonOffset: true, polygonOffsetFactor: -1 }),
      gCeil:           new THREE.MeshStandardMaterial({ color: 0x484a50, roughness: 0.92, emissive: 0x16171c, side: THREE.DoubleSide }),
      gLamp:           new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 1.38, 1.2) }),

      // Semantic PBR mappings for custom Blender city-arch.glb models!
      m_brick:         phm('brick', { color: 0xba9e92, roughness: 0.88 }),
      m_limestone:     phm('limestone', { color: 0x9c9ca0, roughness: 0.88 }),
      m_concrete:      phm('concrete', { color: 0x8a8c90, roughness: 0.90 }),
      m_concrete_dark: phm('concrete', { color: 0x4e5058, roughness: 0.94 }),
      m_roof:          phm('concrete', { color: 0x383a40, roughness: 0.95 }),
      m_rust:          phm('rust', { color: 0x9c745c, roughness: 0.80, metalness: 0.48 }),
      m_steel:         new THREE.MeshStandardMaterial({ color: 0x2c3038, roughness: 0.54, metalness: 0.78 }),
      m_corrugated:    phm('corrugated', { color: 0x62666e, roughness: 0.62, metalness: 0.65 }),
      m_wood_char:     new THREE.MeshStandardMaterial({ color: 0x1e1a18, roughness: 0.94, metalness: 0.06 }),
      m_tire:          new THREE.MeshStandardMaterial({ color: 0x121315, roughness: 0.88, metalness: 0.08 }),
      m_paint_yellow:  new THREE.MeshStandardMaterial({ color: 0xb0801e, roughness: 0.74, metalness: 0.18 }),
      m_glass_dark:    new THREE.MeshStandardMaterial({ color: 0x0b1016, roughness: 0.18, metalness: 0.55 }),
      m_glass_amber:   (() => {
        const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
        const g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, '#5a3210'); g.addColorStop(0.45, '#d48434'); g.addColorStop(1, '#3c200c');
        x.fillStyle = g; x.fillRect(0, 0, 128, 128);
        x.fillStyle = 'rgba(10,8,12,0.48)'; for (let y = 0; y < 52; y += 6) x.fillRect(0, y, 128, 2);
        x.fillStyle = 'rgba(12,14,18,0.82)'; x.fillRect(60, 0, 8, 128); x.fillRect(0, 58, 128, 8); x.strokeStyle = 'rgba(12,14,18,0.9)'; x.lineWidth = 10; x.strokeRect(0, 0, 128, 128);
        const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
        return new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, color: 0x483018, roughness: 0.28, metalness: 0.15, emissive: new THREE.Color(0xff9e44), emissiveIntensity: 0.72 });
      })(),
      m_glass_cold:    (() => {
        const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
        const g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, '#22303c'); g.addColorStop(0.5, '#688ea8'); g.addColorStop(1, '#1a2430');
        x.fillStyle = g; x.fillRect(0, 0, 128, 128);
        x.fillStyle = 'rgba(8,10,14,0.5)'; for (let y = 0; y < 44; y += 6) x.fillRect(0, y, 128, 2);
        x.fillStyle = 'rgba(10,12,16,0.85)'; x.fillRect(60, 0, 8, 128); x.fillRect(0, 58, 128, 8); x.strokeStyle = 'rgba(10,12,16,0.9)'; x.lineWidth = 10; x.strokeRect(0, 0, 128, 128);
        const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
        return new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, color: 0x202c38, roughness: 0.28, metalness: 0.15, emissive: new THREE.Color(0x88b0d0), emissiveIntensity: 0.52 });
      })(),
      m_skywin:        new THREE.MeshStandardMaterial({ map: skyDiff, color: 0xa4aab8, roughness: 0.62, metalness: 0.30, emissive: new THREE.Color(0xffffff), emissiveMap: skyEmit, emissiveIntensity: 0.92 }),
      m_lamp_glow:     new THREE.MeshBasicMaterial({ color: new THREE.Color(2.9, 1.85, 0.75) }),
      m_beacon_red:    new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 0.3, 0.22) }),
    };
    this.cmats = {};

    // Subdivided 160x160 terrain ground mesh displaced by terrainY(x,z) with wet asphalt + Scrapyard/Pit dirt-slag blending!
    const G = HALF * 2 + 24;
    const gTex = ph('asphalt_diff'); gTex.repeat.set(G / 8, G / 8);
    const nrm = ph('asphalt_nor', false); nrm.repeat.set(G / 8, G / 8);
    const dTex = ph('dirt_diff'); dTex.repeat.set(G / 10, G / 10);
    const rough = rep(T.puddleRoughness(72, 0, -10), G / 72);
    const groundMat = new THREE.MeshStandardMaterial({
      map: gTex, color: 0x6a6c72, normalMap: nrm, normalScale: new THREE.Vector2(0.82, 0.82),
      roughness: 1, roughnessMap: rough, metalness: 0.08,
    });
    groundMat.onBeforeCompile = shader => {
      shader.uniforms.uDirtMap = { value: dTex };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWorldPosG;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWorldPosG = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uDirtMap;\nvarying vec3 vWorldPosG;')
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          float wetMask = smoothstep(0.68, 0.36, roughnessFactor);
          // Blend oil-stained dirt/slag in Sunken Pit (r < 36m) and Scrapyard (NE quadrant)
          float rPitG = length(vWorldPosG.xz);
          float pitDirt = smoothstep(37.0, 21.0, rPitG);
          float pitRim = smoothstep(38.5, 31.0, rPitG) * smoothstep(20.0, 29.0, rPitG);
          float scrapDirt = smoothstep(22.0, 46.0, vWorldPosG.x) * smoothstep(22.0, 46.0, vWorldPosG.z)
                          * smoothstep(166.0, 150.0, vWorldPosG.x) * smoothstep(166.0, 150.0, vWorldPosG.z);
          float dirtBlend = clamp(max(pitDirt * 0.90, scrapDirt * 0.86), 0.0, 1.0);
          vec3 dirtSample = texture2D(uDirtMap, vWorldPosG.xz * 0.12).rgb * 1.65;
          // Highlight the fractured concrete/gravel embankment slope around the Sunken Pit rim
          dirtSample = mix(dirtSample, vec3(0.32, 0.30, 0.28), pitRim * 0.42);
          diffuseColor.rgb = mix(diffuseColor.rgb, dirtSample, dirtBlend);
          // Macro asphalt weathering + subtle crack veins + road-center tire wear
          float macroG = 0.84 + 0.24 * (sin(vWorldPosG.x * 0.031 + sin(vWorldPosG.z * 0.024) * 1.6) * 0.5 + 0.5);
          vec2 cp = vWorldPosG.xz * 0.18;
          float w1 = sin(cp.x * 1.7 + sin(cp.y * 2.3) * 1.4);
          float w2 = sin(cp.y * 1.9 + cos(cp.x * 2.1) * 1.3);
          float crack = (1.0 - smoothstep(0.0, 0.055, abs(w1 + w2 * 0.65))) * 0.28;
          float roadWear = (exp(-abs(vWorldPosG.x) * 0.12) + exp(-abs(vWorldPosG.z) * 0.12)) * 0.11;
          diffuseColor.rgb *= macroG * (1.0 - crack - roadWear) * mix(1.0, 0.58, wetMask);
          roughnessFactor = mix(roughnessFactor, clamp(roughnessFactor + 0.14, 0.28, 0.96), dirtBlend * 0.55);`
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
            mapN.xy *= normalScale * mix(1.0, 0.12, smoothstep(0.68, 0.36, roughnessFactor));
            normal = normalize( tbn * mapN );
          #elif defined( USE_BUMPMAP )
            normal = perturbNormalArb( - vViewPosition, normal, dHdxy_fwd(), faceDirection );
          #endif`
        );
    };

    const gGeo = new THREE.PlaneGeometry(G, G, 160, 160);
    gGeo.rotateX(-Math.PI / 2);
    const pos = gGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const gx = pos.getX(i), gz = pos.getZ(i);
      pos.setY(i, this.terrainY(gx, gz));
    }
    gGeo.computeVertexNormals();
    const ground = new THREE.Mesh(gGeo, groundMat);
    ground.receiveShadow = true; S.add(ground);

    const outer = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), new THREE.MeshStandardMaterial({ color: 0x0f1216, roughness: 1 }));
    outer.rotation.x = -Math.PI / 2; outer.position.y = -0.15; S.add(outer);

    this.buildRoads();
    this.buildWalls();
    this.buildPit();
    this.buildDowntown();
    this.buildScrapyard();
    this.buildFreeway();
    this.buildGarage();
    this.buildTunnel();
    this.buildSkyline();
    this.buildOuter();
    this.buildFirePools();

    for (const s of this.pickupSpots) s.y = this.floorAt(s.x, s.z, s.ylevel === Infinity ? 99 : s.ylevel);
    for (const s of this.propSpots) s.y = this.floorAt(s.x, s.z, s.ylevel === Infinity ? 99 : s.ylevel);
  }

  // ------------------------------------------------------------------ Roads, Curbs & Cobra Streetlamps
  buildRoads() {
    const dash = (x0, z0, x1, z1, mat, len = 4, gap = 6) => {
      const L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L;
      for (let t = 0; t < L; t += len + gap) {
        const cx = x0 + ux * (t + len / 2), cz = z0 + uz * (t + len / 2);
        this.paint(cx, cz, Math.abs(ux) > 0.5 ? len : 0.28, Math.abs(ux) > 0.5 ? 0.28 : len, mat);
      }
    };
    // Main Cross-Boulevards (N-S x=0, E-W z=0, width 22m)
    for (const s of [-1, 1]) {
      dash(0, s * 42, 0, s * 162, 'paintY');
      dash(s * 42, 0, s * 162, 0, 'paintY');
      for (const e of [-10.5, 10.5]) {
        this.paint(e, s * 102, 0.22, 120, 'paintW');
        this.paint(s * 102, e, 120, 0.22, 'paintW');
      }
      // Crosswalks framing THE PIT approaches
      this.paint(0, s * 41, 4.2, 20, 'crosswalk', 0.03, Math.PI / 2);
      this.paint(s * 41, 0, 4.2, 20, 'crosswalk', 0.03, 0);
      // Cast-iron manhole covers & storm drain grates
      for (let t = 58; t <= 146; t += 36) {
        this.paint(s * 4.2, s * t, 1.4, 1.4, 'manhole', 0.03);
        this.paint(s * t, -s * 4.2, 1.4, 1.4, 'manhole', 0.03);
      }
    }
    // Raised concrete sidewalks flanking main boulevards outside THE PIT
    for (const sx of [-1, 1]) {
      // Along N-S avenue (z = 42..148 and z = -148..-42)
      this.sidewalk(sx * 13.0, 95, 4.2, 104);
      this.sidewalk(sx * 13.0, -95, 4.2, 104);
      // Along E-W avenue (east side x = 42..148, west side outside tunnel)
      this.sidewalk(95, sx * 13.0, 104, 4.2);
      this.sidewalk(-46, sx * 13.0, 14, 4.2);
      // Cobra-head sodium streetlamps lined realistically along the curbs!
      for (const tz of [54, 88, 124, -54, -88, -124]) {
        // On east curb (sx=1) arm points West (-X -> rot=+PI/2); on west curb (sx=-1) points East (+X -> rot=-PI/2)
        this.prop('lamp', sx * 12.2, tz, 1.0, sx > 0 ? Math.PI / 2 : -Math.PI / 2);
      }
      for (const tx of [56, 94, 132]) {
        this.prop('lamp', tx, sx * 12.2, 1.0, sx > 0 ? 0 : Math.PI);
      }
    }
    // Overhead steel highway truss gantries framing the 4 boulevard gateways into THE PIT
    this.mprop('arch_truss', 0, 0, 46, 0, 1.66, 1.15, 1.0);
    this.highwaySign('DOWNTOWN ←', 'SCRAPYARD →', '#d99a4a', 0, 8.2, 46.7, 10.5, 3.2, 0, 1);
    this.highwaySign('THE PIT ↓', 'ZONE 09', '#ff5a3a', 0, 8.2, 45.3, 10.5, 3.2, 0, -1);

    this.mprop('arch_truss', 0, 0, -46, 0, 1.66, 1.15, 1.0);
    this.highwaySign('THE PIT ↑', 'SCRAPYARD 9', '#d99a4a', 0, 8.2, -46.7, 10.5, 3.2, 0, -1);
    this.highwaySign('FREEWAY →', 'GARAGE ←', '#c4b08a', 0, 8.2, -45.3, 10.5, 3.2, 0, 1);

    this.mprop('arch_truss', 46, 0, 0, Math.PI / 2, 1.66, 1.15, 1.0);
    this.highwaySign('SCRAPYARD ←', 'FREEWAY →', '#d99a4a', 46.7, 8.2, 0, 10.5, 3.2, 1, 0);
    this.highwaySign('THE PIT', 'DANGER AHEAD', '#ff5a3a', 45.3, 8.2, 0, 10.5, 3.2, -1, 0);

    this.mprop('arch_truss', -46, 0, 0, Math.PI / 2, 1.66, 1.15, 1.0);
    this.highwaySign('TUNNEL 9 →', 'DOWNTOWN ←', '#9bb4cc', -46.7, 8.2, 0, 10.5, 3.2, -1, 0);

    // Perimeter ring road markings
    for (const s of [-1, 1]) {
      dash(-152, s * 158, 152, s * 158, 'paintW');
      dash(s * 158, -152, s * 158, 152, 'paintW');
    }
    this.roads.push([0, 0, 22, 340], [0, 0, 340, 22], [-86, 95, 20, 136], [-95, 94, 136, 20]);
  }

  // ------------------------------------------------------------------ Brutalist Concrete Retaining Perimeter Walls (Zero Neon!)
  buildWalls() {
    const H = 8.5, T2 = 4.5, L = HALF * 2 + T2 * 2;
    for (const [x, z, w, d] of [
      [0, HALF + T2 / 2, L, T2], [0, -HALF - T2 / 2, L, T2],
      [HALF + T2 / 2, 0, T2, L], [-HALF - T2 / 2, 0, T2, L],
    ]) {
      this.addSolid(x, z, w, d, H, 0, -4, false);
      this.box(x, H / 2, z, w, H, d, { side: 'limestone', top: 'dark' }, 0, [6, 6]);
      // Heavy concrete pilasters & lower weathered hazard curb stripe (NO cyan/pink neon bars!)
      const ix = x - Math.sign(x) * (T2 / 2 + 0.1), iz = z - Math.sign(z) * (T2 / 2 + 0.1);
      this.box(ix, 1.1, iz, w > d ? w : 0.14, 0.55, w > d ? 0.14 : d, 'hazard', 0, [3.2, 0.55], false);
      for (let t = -HALF + 16; t < HALF; t += 24) {
        if (w > d) this.box(t, H * 0.5, iz, 1.4, H + 0.3, 0.85, 'concrete', 0, 4, false);
        else this.box(ix, H * 0.5, t, 0.85, H + 0.3, 1.4, 'concrete', 0, 4, false);
      }
    }
    // 4 Corner Industrial Floodlight Towers + Sweeping Cold/Amber Searchlights piercing storm clouds
    let si = 0;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = sx * (HALF - 4.5), z = sz * (HALF - 4.5);
      this.block(x, z, 2.0, 2.0, 22, 'metal');
      this.box(x - sx * 1.4, 22, z - sz * 1.4, 4.6, 1.4, 1.2, 'metal', Math.atan2(sx, sz));
      this.box(x - sx * 2.1, 22, z - sz * 2.1, 4.0, 1.0, 0.12, 'lamp', Math.atan2(sx, sz), 4, false);
      this.mprop('searchlight', x, 22.8, z, Math.atan2(-sx, -sz), 1.3);
      this.searchlight(x, 24.0, z, si % 2 === 0 ? 0x9bb8d8 : 0xd8a878, si * 1.7, 195, 0.85, 16, 0.32);
      si++;
    }
  }

  // ------------------------------------------------------------------ Zone 1: THE PIT (Central Sunken Crater Bowl, y = -3.2m)
  buildPit() {
    // Centerpiece Shattered Gothic War-Monument standing in the bottom of the sunken crater!
    this.arch('monument', 0, -3.2, 0, 0.35, 1.0, 1.0, 1.0, { solid: [7.6, 7.6, 12.0] });
    // Four roaring fire braziers perched on the monument's corner pedestals (y = -3.2 + 3.4 = +0.2)
    for (const a of [0.785, 2.356, 3.927, 5.498]) {
      const ca = a + 0.35;
      this.fireSpots.push(new THREE.Vector3(Math.cos(ca) * 4.5, 0.35, Math.sin(ca) * 4.5));
    }
    // 4 Concrete Rim Bastion Pillars around the crater rim (diagonal corners ±27, ±27) crowned with flaming iron braziers!
    for (const [x, z] of [[27, 27], [-27, 27], [27, -27], [-27, -27]]) {
      const gy = this.terrainY(x, z);
      this.block(x, z, 2.8, 2.8, gy + 5.8, 'limestone', 0, 4, gy - 1.5);
      this.box(x, gy + 1.0, z, 2.95, 0.55, 2.95, 'hazard', 0, [2.8, 0.55], false);
      this.mprop('brazier', x, gy + 5.8, z, Math.atan2(x, z), 1.25);
      this.fireSpots.push(new THREE.Vector3(x, gy + 6.9, z));
      this.beacon(x, gy + 7.9, z, 0xff3a18, (x + z) * 0.03, 0.24);
      // Curved Jersey barriers + rubble flanking the rim corners (wide open chutes at N/S/E/W!)
      this.arch('jersey', x * 0.86, 'g', z * 1.04, Math.atan2(x, z) + 1.57, 1.0, 1.0, 1.0, { solid: [3.8, 0.9, 1.2], shadow: false });
      this.arch('rubble', x * 1.12, 'g', z * 0.92, x * 0.2, 0.85, 0.85, 0.85, { liteSkip: true, shadow: false });
    }
    // 4 Outward Stunt Launch Ramps inside the crater bowl for explosive jump-outs!
    this.addRamp(14, 14, 11, 7.5, -3.2, -0.4, 0.707, 0.707);
    this.addRamp(-14, 14, 11, 7.5, -3.2, -0.4, -0.707, 0.707);
    this.addRamp(14, -14, 11, 7.5, -3.2, -0.4, 0.707, -0.707);
    this.addRamp(-14, -14, 11, 7.5, -3.2, -0.4, -0.707, -0.707);

    // Scorched blast craters + burned car husk half-buried in the crater mud
    for (const [cx, cz, sz] of [[11, -2, 8], [-12, 5, 7.5], [3, 13, 7], [-5, -13, 8]]) this.crater(cx, cz, sz);
    this.arch('wreck_sedan', -15, -3.0, -7, 0.65, 1.0, 1.0, 1.0, { solid: [4.5, 1.9, 1.4] });
    this.fireSpots.push(new THREE.Vector3(-15, -1.9, -7));

    // High-stakes pickups inside THE PIT
    this.pick(0, 10, 'super', 5);
    this.pick(0, -10, 'health', 5);
    this.pick(12, 0, 'missile', 5);
    this.pick(-12, 0, 'turbo', 5);
    for (const [bx, bz] of [[9, 6], [-9, -8], [8, -11], [-10, 9]]) this.prop('barrel', bx, bz, 5);
    this.spawns.push({ x: 0, z: -26 }, { x: 26, z: 0 });
  }

  // ------------------------------------------------------------------ Zone 2: DOWNTOWN RUINS (NW Quadrant — 100% Custom Blender Architecture!)
  buildDowntown() {
    // 4 dense war-torn urban city blocks separated by wide 20m curbed avenues (x = -86, z = 94) + alleys!
    // Block 1 (SE Downtown, facing THE PIT): x in [-72, -26], z in [26, 80]
    this.sidewalk(-49, 53, 46, 54);
    this.arch('tenement', -58, 0.22, 62, 0, 1.05, 1.0, 1.05, { solid: [19.5, 15.0, 18.5] });
    this.arch('ruin',     -38, 0.22, 42, Math.PI * 0.5, 1.0, 1.0, 1.0, { solid: [14.5, 18.0, 15.0] });
    this.fireSpots.push(new THREE.Vector3(-34, 1.4, 38)); // smoldering bombed ruin corner facing the Pit!
    this.arch('rubble',   -30, 0.22, 34, 0.4, 1.1, 1.1, 1.1, { shadow: false });
    this.arch('tenement', -38, 0.22, 66, Math.PI, 0.95, 1.12, 0.95, { solid: [17.5, 13.5, 20.5] });

    // Block 2 (SW Downtown, overlooking West Boulevard & Tunnel): x in [-146, -100], z in [26, 80]
    this.sidewalk(-123, 53, 46, 54);
    this.arch('brutalist', -132, 0.22, 64, 0, 1.0, 1.0, 1.0, { solid: [20.5, 16.5, 25.5] });
    this.arch('tenement',  -132, 0.22, 40, -Math.PI * 0.5, 0.95, 0.95, 0.95, { solid: [13.5, 17.5, 17.5] });
    // Driveable collapsed 2-story rooftop terrace (y = 5.5m) with concrete ramp right off the main avenue!
    this.block(-112, 56, 16, 28, 5.5, { side: 'limestone', top: 'deckTop' }, 0, 4);
    this.addRamp(-112, 34, 18, 10, 0, 5.5, 0, 1);
    this.addRamp(-112, 76, 14, 9, 5.5, 7.2, 0, 1, { th: 1.2 }); // stunt jump lip launching north across z=94 street!
    this.pick(-112, 56, 'missile', 10);
    this.pick(-112, 66, 'turbo', 10);

    // Block 3 (NE Downtown): x in [-72, -26], z in [108, 148]
    this.sidewalk(-49, 128, 46, 40);
    this.arch('artdeco',  -56, 0.22, 128, 0, 1.05, 1.0, 1.05, { solid: [19.2, 19.2, 33.0] });
    this.arch('tenement', -36, 0.22, 128, Math.PI * 0.5, 1.0, 1.05, 1.0, { solid: [14.5, 18.5, 19.0] });

    // Block 4 (NW Downtown Urban Plaza Ruin): x in [-146, -100], z in [108, 148]
    this.sidewalk(-123, 128, 46, 40);
    this.arch('ruin',      -134, 0.22, 134, 0, 1.05, 1.05, 1.05, { solid: [19.0, 15.0, 15.5] });
    this.arch('brutalist', -112, 0.22, 134, Math.PI, 0.96, 1.08, 0.96, { solid: [19.5, 15.5, 27.0] });
    // Bombed-out urban street plaza at (-122, 114) with burning wreck & fire barrels
    this.arch('wreck_sedan', -126, 0.22, 114, -0.45, 1.0, 1.0, 1.0, { solid: [4.6, 1.9, 1.4] });
    this.fireSpots.push(new THREE.Vector3(-126, 1.25, 114));

    // Real Downtown Street Details: Crosswalks, Cobra Streetlamps, Sagging Powerlines, Burned City Bus, Jersey Roadblocks!
    this.paint(-86, 82, 4.0, 19, 'crosswalk', 0.03, Math.PI / 2);
    this.paint(-86, 106, 4.0, 19, 'crosswalk', 0.03, Math.PI / 2);
    this.paint(-74, 94, 4.0, 19, 'crosswalk', 0.03, 0);
    this.paint(-98, 94, 4.0, 19, 'crosswalk', 0.03, 0);
    for (const tz of [40, 68, 124]) {
      this.prop('lamp', -74.5, tz, 1.0, Math.PI / 2);
      this.prop('lamp', -97.5, tz, 1.0, -Math.PI / 2);
    }
    for (const tx of [-48, -124]) {
      this.prop('lamp', tx, 82.5, 1.0, Math.PI);
      this.prop('lamp', tx, 105.5, 1.0, 0);
    }
    // Overhead sagging utility wires spanning Downtown streets
    for (const tz of [46, 72, 126]) {
      this.wire(-72, 11.5, tz, -100, 11.0, tz + 3, 1.15);
      this.wire(-72, 10.6, tz + 1, -100, 10.2, tz - 2, 1.35);
    }
    // Iconic Twisted Metal crashed & burned city transit bus angled beside the NW avenue intersection!
    this.arch('wreck_bus', -77, 0.0, 102, 0.42, 1.0, 1.0, 1.0, { solid: [10.8, 2.6, 3.0] });
    this.fireSpots.push(new THREE.Vector3(-73.5, 1.4, 100));
    this.arch('wreck_sedan', -93, 0.0, 76, 1.25, 1.0, 1.0, 1.0, { solid: [4.5, 1.9, 1.4] });
    // Concrete Jersey barrier checkpoints & street hydrants
    for (const [jx, jz, jr] of [[-78, 34, 0.25], [-94, 114, -0.3], [-42, 88, 1.45], [-144, 94, 0.1]]) {
      this.arch('jersey', jx, 0.0, jz, jr, 1.0, 1.0, 1.0, { solid: [3.9, 0.9, 1.2], shadow: false });
    }
    for (const [hx, hz] of [[-74, 52], [-98, 60], [-74, 118], [-98, 134]]) {
      this.mprop('hydrant', hx, 0.22, hz, 0, 1.15, 1.15, 1.15, { liteSkip: true });
    }
    for (const [cx, cz] of [[-86, 66], [-62, 94], [-112, 94], [-86, 132]]) this.crater(cx, cz, 6.5);

    // Pickups & destructibles along Downtown streets
    for (const [x, z, t] of [[-86, 94, 'health'], [-52, 94, 'ammo'], [-124, 94, 'mine'], [-86, 136, 'flame'], [-154, 94, 'turbo']]) this.pick(x, z, t, 1.0);
    for (const [x, z] of [[-80, 56], [-92, 88], [-64, 90], [-118, 98], [-82, 124]]) this.prop('barrel', x, z, 1.0);
    for (const [x, z] of [[-78, 44], [-94, 66], [-44, 98], [-134, 90]]) this.prop('crate', x, z, 1.0);

    // Player spawn + Driver Select Showroom: right on the wet curbed Downtown avenue looking straight down the war-torn street!
    this.spawns.push({ x: -86, z: 46, heading: 0, player: true });
    this.spawns.push({ x: -86, z: 144 }, { x: -154, z: 94 }, { x: -46, z: 94 });
  }

  // ------------------------------------------------------------------ Zone 3: SCRAPYARD FOUNDRY (NE Quadrant — Real Lattice Crane + Rolling Slag Terrain!)
  buildScrapyard() {
    // Centerpiece: Massive realistic cross-braced lattice-truss steel Gantry Crane (NO flat yellow boxes!)
    this.arch('crane', 92, 0.0, 88, 0.12, 1.05, 1.05, 1.05, { shadow: true });
    // Solid collision only on the crane's twin bogie leg bases so players drive freely right underneath the dangling crushed car!
    for (const s of [-1, 1]) {
      const ca = Math.cos(0.12), sa = Math.sin(0.12), lx = s * 13.65;
      this.addSolid(92 + lx * ca, 88 - lx * sa, 2.2, 13.8, 19.5, 0.12, -2);
    }

    // Two heavy brick-and-corrugated steel Foundry Buildings framing the NE industrial yard + roaring smokestack fire!
    this.arch('foundry', 134, 0.0, 132, Math.PI, 1.02, 1.02, 1.02, { solid: [24.5, 18.5, 14.0] });
    this.fireSpots.push(new THREE.Vector3(124.3, 24.4, 125.0)); // roaring furnace smokestack flame!
    this.arch('foundry', 54, 0.0, 134, -Math.PI * 0.5, 0.96, 0.96, 0.96, { solid: [18.0, 23.5, 13.5] });
    this.fireSpots.push(new THREE.Vector3(60.5, 23.0, 124.8));

    // Animated Hydraulic Scrap Crusher Press pounding rhythmically beside the crane!
    const crushX = 56, crushZ = 66, crushY = this.terrainY(crushX, crushZ);
    this.mprop('crusher', crushX, crushY, crushZ, Math.PI * 0.25, 1.15, 1.15, 1.15, { solid: [7.6, 5.4, 9.6] });
    const ramM = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.85, 3.8), this.mat.rust);
    ramM.position.set(crushX, crushY + 5.8, crushZ); ramM.rotation.y = Math.PI * 0.25; ramM.userData.noShadow = true;
    this.scene.add(ramM); this.lodObjs.push(ramM);
    this.animated.push(t => {
      const p = (t * 0.55) % 1;
      const yOff = p < 0.72 ? (p / 0.72) * 3.1 : (1 - Math.pow((p - 0.72) / 0.28, 2)) * 3.1;
      ramM.position.y = crushY + 2.4 + yOff;
    });

    // Dark weathered industrial shipping containers (NO cartoon neon colors — realistic oxidized steel/slate/rust/olive!)
    const contMat = (colHex) => {
      if (!this.cmats[colHex]) {
        const m = this.mat.metal.clone();
        m.color = new THREE.Color(colHex);
        m.roughness = 0.76; m.metalness = 0.52;
        this.cmats[colHex] = m;
      }
      return this.cmats[colHex];
    };
    const cont = (x, z, rot, colHex, stacks = 1) => {
      const gy = this.terrainY(x, z);
      const key = 'cont_' + colHex;
      this.mat[key] = contMat(colHex);
      this.block(x, z, 11.5, 3.0, gy + stacks * 2.8, key, rot, 3, gy - 0.6);
    };
    cont(48, 96, 0.22, 0x3b4852, 2);
    cont(128, 56, -0.35, 0x5c3626, 2);
    cont(140, 86, 1.48, 0x3f4739, 2);
    cont(94, 138, 0.08, 0x4a3d34, 1);
    cont(74, 46, 0.05, 0x353b42, 1);

    // Steel jump ramps, burned-out sedan wrecks, rubble mounds & burning salvage barrels
    this.addRamp(112, 68, 12, 6.5, this.terrainY(112, 68), this.terrainY(112, 68) + 3.2, -0.8, 0.6);
    this.addRamp(76, 114, 12, 6.5, this.terrainY(76, 114), this.terrainY(76, 114) + 3.0, 0.7, -0.7);
    for (const [wx, wz, wr, burn] of [[68, 86, 0.8, true], [118, 102, -0.5, true], [104, 44, 1.9, false], [148, 66, 0.4, true]]) {
      this.arch('wreck_sedan', wx, 'g', wz, wr, 1.0, 1.0, 1.0, { solid: [4.6, 1.9, 1.4] });
      if (burn) this.fireSpots.push(new THREE.Vector3(wx, this.terrainY(wx, wz) + 1.1, wz));
    }
    for (const [rx, rz] of [[82, 60], [116, 84], [142, 108], [66, 112]]) {
      this.arch('rubble', rx, 'g', rz, rx * 0.3, 1.05, 1.05, 1.05, { liteSkip: true, shadow: false });
      this.crater(rx + 4, rz - 3, 7.5);
    }
    for (const [x, z, t] of [[92, 88, 'super'], [64, 52, 'flame'], [122, 74, 'missile'], [104, 122, 'health'], [148, 102, 'ammo'], [78, 148, 'turbo']]) this.pick(x, z, t, 5);
    for (const [x, z] of [[84, 78], [104, 96], [116, 62], [72, 104], [134, 72], [96, 124]]) this.prop('barrel', x, z, 5);
    for (const [x, z] of [[60, 82], [110, 112], [144, 54], [86, 146]]) this.prop('crate', x, z, 5);
    this.spawns.push({ x: 92, z: 54 }, { x: 152, z: 92 }, { x: 96, z: 154 });
  }

  // ------------------------------------------------------------------ Zone 4: COLLAPSED FREEWAY OVERPASS (SE Quadrant)
  buildFreeway() {
    const H = 7.2, TH = 1.35;
    // Elevated reinforced-concrete L-shaped highway overpass with dramatic shattered bridge-out jump gap (x = 84..100)!
    // West span: x = 44 .. 84, z = -84 (width 18m)
    this.deck(64, -84, 40, 18, H, TH);
    // East span + elbow: x = 100 .. 142, z = -84 (width 18m)
    this.deck(121, -84, 42, 18, H, TH);
    // Southbound leg: x = 132, z = -142 .. -93 (width 18m)
    this.deck(132, -117.5, 18, 49, H, TH);

    // Fluted Concrete Highway T-Piers & Steel Under-Deck I-Beams (so driving UNDER the overpass feels massive & gritty!)
    for (const [px, pz, rot] of [[54, -84, 0], [78, -84, 0], [106, -84, 0], [132, -84, 0], [132, -110, Math.PI / 2], [132, -134, Math.PI / 2]]) {
      this.block(px, pz, 2.4, 2.4, H - TH, 'limestone', rot, 4);
      // T-pier concrete crosshead cap supporting the highway deck!
      const cw = rot ? 2.6 : 15.6, cd = rot ? 15.6 : 2.6;
      this.box(px, H - TH - 0.55, pz, cw, 1.1, cd, 'concrete', 0, 4, false);
    }
    // Concrete Jersey highway parapets along elevated edges (ZERO neon strips!)
    for (const sz of [-1, 1]) {
      this.block(64, -84 + sz * 8.5, 39, 0.9, H + 1.05, 'limestone', 0, 4, H);
      this.block(115, -84 + sz * 8.5, 30, 0.9, H + 1.05, 'limestone', 0, 4, H);
    }
    for (const sx of [-1, 1]) {
      this.block(132 + sx * 8.5, -117.5, 0.9, 48, H + 1.05, 'limestone', 0, 4, H);
    }
    // Road lane markings on top of overpass
    for (let x = 48; x <= 78; x += 10) this.paint(x, -84, 4.5, 0.28, 'paintY', H + 0.03);
    for (let x = 104; x <= 134; x += 10) this.paint(x, -84, 4.5, 0.28, 'paintY', H + 0.03);
    for (let z = -136; z <= -96; z += 10) this.paint(132, z, 0.28, 4.5, 'paintY', H + 0.03);

    // Wide concrete highway on-ramps (26m gentle grade for smooth turbo ascents & AI nav)
    this.addRamp(32, -84, 26, 14, 0, H, 1, 0);
    this.addRamp(132, -153, 26, 14, 0, H, 0, 1);

    // Shattered Bridge-Out Gap (x = 84 .. 100): broken launch ramps, jagged concrete chunks, bent rebar rods, overhead steel gantry!
    this.addRamp(81, -84, 8, 15, H, H + 1.5, 1, 0, { th: 1.0 });
    this.addRamp(103, -84, 8, 15, H, H + 1.5, -1, 0, { th: 1.0 });
    for (let i = -6; i <= 6; i += 2.4) {
      this.box(85.4, H + 0.6, -84 + i, 2.2, 0.12, 0.12, 'rebar', 0.12 * i, 2, false);
      this.box(98.6, H + 0.6, -84 + i, 2.2, 0.12, 0.12, 'rebar', -0.10 * i, 2, false);
    }
    this.mprop('arch_truss', 83, H, -84, Math.PI / 2, 1.38, 0.92, 0.9);
    this.highwaySign('EXIT 9 — SCRAPYARD', 'BRIDGE OUT · JUMP AHEAD', '#d96b4a', 82.3, H + 5.8, -84, 11.2, 3.0, -1, 0);
    this.beacon(84.4, H + 1.7, -92, 0xff3018, 0.0, 0.28);
    this.beacon(84.4, H + 1.7, -76, 0xff3018, 0.5, 0.28);
    this.beacon(99.6, H + 1.7, -92, 0xff3018, 0.25, 0.28);
    this.beacon(99.6, H + 1.7, -76, 0xff3018, 0.75, 0.28);

    // Dramatic crash site directly beneath the collapsed bridge span (y = 0): overturned burned city bus + fallen concrete slabs!
    this.arch('wreck_bus', 92, 0, -84, 1.25, 1.0, 1.0, 1.0, { solid: [2.8, 10.6, 3.0] });
    this.fireSpots.push(new THREE.Vector3(92, 2.4, -84));
    this.arch('rubble', 86, 0, -76, 0.5, 1.2, 1.2, 1.2, { shadow: false });
    this.arch('rubble', 98, 0, -92, 1.9, 1.2, 1.2, 1.2, { shadow: false });
    this.crater(92, -84, 11);

    // Surrounding war-torn buildings & cobra streetlamps lighting the Freeway yard
    this.arch('ruin',      64, 0, -138, Math.PI, 1.05, 1.05, 1.05, { solid: [19.0, 15.0, 15.5] });
    this.arch('brutalist', 58, 0, -44,  Math.PI * 0.5, 0.92, 0.85, 0.92, { solid: [15.0, 18.5, 22.0] });
    this.arch('wreck_sedan', 108, 0, -48, -0.8, 1.0, 1.0, 1.0, { solid: [4.6, 1.9, 1.4] });
    this.fireSpots.push(new THREE.Vector3(108, 1.1, -48));
    for (const [lx, lz, lr] of [[72, -62, 0], [116, -62, 0], [82, -112, Math.PI], [110, -134, Math.PI]]) {
      this.prop('lamp', lx, lz, 1.0, lr);
    }
    for (const [jx, jz, jr] of [[78, -56, 0.1], [110, -126, 0.9], [46, -118, -0.4]]) {
      this.arch('jersey', jx, 0, jz, jr, 1.0, 1.0, 1.0, { solid: [3.9, 0.9, 1.2], shadow: false });
    }

    // Pickups & destructibles (on overpass AND underneath!)
    this.pick(66, -84, 'turbo', 12); this.pick(122, -84, 'missile', 12); this.pick(132, -120, 'super', 12);
    this.pick(74, -52, 'health', 1.0); this.pick(102, -116, 'ammo', 1.0); this.pick(46, -124, 'mine', 1.0);
    for (const [x, z, y] of [[60, -80, 10], [116, -88, 10], [84, -108, 1], [108, -64, 1], [62, -114, 1]]) this.prop('barrel', x, z, y);
    this.spawns.push({ x: 86, z: -48 }, { x: 102, z: -146 }, { x: 154, z: -60 });
  }

  // ------------------------------------------------------------------ Zone 5: BRUTALIST PARKING DECK (SW Quadrant)
  buildGarage() {
    const X0 = -134, X1 = -58, Z0 = -132, Z1 = -74, cx = (X0 + X1) / 2, cz = (Z0 + Z1) / 2;
    const L1 = 5.4, L2 = 10.8, TH = 1.0, RX = -76;
    this.deck(cx, cz, X1 - X0, Z1 - Z0, L1, TH);
    this.deck((X0 + RX) / 2, cz, RX - X0, Z1 - Z0, L2, TH);

    // Heavy reinforced concrete interior support columns
    for (const x of [-126, -106, -86, -66]) for (const z of [-124, -104, -84]) {
      this.block(x, z, 1.6, 1.6, x < RX ? L2 - TH : L1 - TH, 'concrete', 0, 4);
    }
    // Exterior brutalist concrete parapet walls with drive-through openings
    const segs = (a, b, gaps) => {
      let s = [[a, b]];
      for (const [g0, g1] of gaps || []) s = s.flatMap(([p, q]) => [[p, Math.min(q, g0)], [Math.max(p, g1), q]]).filter(([p, q]) => q - p > 1);
      return s;
    };
    const wall = (y0, y1, gaps, x0 = X0, x1 = X1) => {
      for (const [a, b] of segs(x0, x1, gaps.n)) this.block((a + b) / 2, Z1, b - a, 1.1, y1, 'limestone', 0, 4, y0);
      for (const [a, b] of segs(x0, x1, gaps.s)) this.block((a + b) / 2, Z0, b - a, 1.1, y1, 'limestone', 0, 4, y0);
      for (const [a, b] of segs(Z0, Z1, gaps.w)) this.block(x0, (a + b) / 2, 1.1, b - a, y1, 'limestone', 0, 4, y0);
      for (const [a, b] of segs(Z0, Z1, gaps.e)) this.block(x1, (a + b) / 2, 1.1, b - a, y1, 'limestone', 0, 4, y0);
    };
    wall(0, 1.35, { n: [[-102, -82]], s: [[-120, -100]], e: [[-114, -92]], w: [[-110, -90]] });
    wall(L1, L1 + 1.15, { e: [[-92, -78]] });
    wall(L2, L2 + 1.15, { e: [[-112, -98]] }, X0, RX);

    // Wide concrete ramps up to L1 and L2 + rooftop launch lip facing East!
    this.addRamp(-44, -85, 28, 12, 0, L1, -1, 0);
    this.addRamp(-76, -106, 28, 11, L1, L2, -1, 0, { th: 1.0 });
    this.addRamp(-80, -105, 8, 9, L2, L2 + 1.8, 1, 0, { th: 0.9 }); // stunt jump off Kill Deck!

    // Gritty lit interior ceilings + warm fluorescent tube banks + yellow stall markings (ZERO purple/pink neon!)
    this.paint(cx, cz, X1 - X0 - 1, Z1 - Z0 - 1, 'gFloor', 0.03);
    this.paint(cx, cz, X1 - X0 - 1, Z1 - Z0 - 1, 'gFloor', L1 + 0.03);
    for (const [y, x0, x1] of [[L1 - TH - 0.03, X0, X1], [L2 - TH - 0.03, X0, RX]]) {
      const g = new THREE.PlaneGeometry(x1 - x0 - 1, Z1 - Z0 - 1); g.rotateX(Math.PI / 2); g.translate((x0 + x1) / 2, y, cz);
      this.addGeo(g, 'gCeil', false);
    }
    for (let x = X0 + 8; x < X1; x += 16) for (let z = Z0 + 10; z < Z1; z += 14) {
      this.box(x, L1 - TH - 0.08, z, 5.5, 0.10, 0.42, 'gLamp', 0, 4, false);
      if (x < RX) this.box(x, L2 - TH - 0.08, z, 5.5, 0.10, 0.42, 'gLamp', 0, 4, false);
    }
    for (const y of [0.05, L1 + 0.05]) {
      for (let sx = X0 + 8; sx <= X1 - 8; sx += 6) {
        this.paint(sx, Z0 + 4.5, 0.22, 5.6, 'paintW', y + 0.015);
        this.paint(sx, Z1 - 4.5, 0.22, 5.6, 'paintW', y + 0.015);
      }
    }

    // Rooftop Helipad ("KILL DECK") + blinking red aviation beacons + concrete stairwell shack + spinning vent fan!
    this.paint(-108, -102, 18, 18, 'helipad', L2 + 0.045);
    for (const [bx, bz, ph] of [[-117, -111, 0], [-99, -111, 0.25], [-117, -93, 0.5], [-99, -93, 0.75]]) {
      this.box(bx, L2 + 0.2, bz, 0.45, 0.4, 0.45, 'char', 0, 2, false);
      this.beacon(bx, L2 + 0.52, bz, 0xff2818, ph, 0.24);
    }
    this.block(-126, -124, 8, 8, L2 + 4.0, { side: 'concrete', top: 'roof' }, 0, 4, L2);
    this.box(-121.92, L2 + 1.6, -124, 0.16, 2.8, 3.2, 'shutter', 0, [1.6, 1.4], false);
    this.mprop('vent_fan', -126, L2 + 4.0, -124, Math.PI / 2, 1.05);

    this.garageLights = [[-110, 3.4, -104], [-74, 3.4, -110], [-108, L1 + 3.0, -98]];

    // Surrounding SW ruins, Jersey barriers & burned wrecks
    this.arch('tenement', -146, 0, -48, Math.PI * 0.5, 0.92, 0.95, 0.92, { solid: [13.5, 17.5, 17.5] });
    this.arch('ruin',     -46, 0, -148, 0, 0.95, 0.95, 0.95, { solid: [17.5, 13.5, 14.5] });
    this.arch('wreck_sedan', -150, 0, -104, 0.35, 1.0, 1.0, 1.0, { solid: [4.5, 1.9, 1.4] });
    this.fireSpots.push(new THREE.Vector3(-150, 1.1, -104));
    for (const [jx, jz, jr] of [[-52, -52, 0.6], [-146, -138, -0.35], [-92, -150, 0.1]]) {
      this.arch('jersey', jx, 0, jz, jr, 1.0, 1.0, 1.0, { solid: [3.9, 0.9, 1.2], shadow: false });
    }

    // Pickups & destructibles across all 3 levels
    this.pick(-108, -102, 'super', 14); this.pick(-92, -88, 'missile', 14);
    this.pick(-108, -106, 'health', L1 + 0.5); this.pick(-76, -86, 'flame', L1 + 0.5);
    this.pick(-100, -96, 'ammo', 0.5); this.pick(-78, -116, 'health', 0.5);
    this.pick(-48, -124, 'turbo', 1.0); this.pick(-152, -142, 'missile', 1.0);
    for (const [x, z, y] of [[-116, -94, 0.5], [-82, -118, 0.5], [-102, -114, L1 + 0.5]]) this.prop('barrel', x, z, y);
    for (let k = 0; k < 8; k++) this.prop(k % 2 ? 'crate' : 'cone', X0 + 10 + (k * 9) % 60, Z0 + 10 + (k * 13) % 42, k < 4 ? 0.5 : L1 + 0.5);
    this.spawns.push({ x: -96, z: -152 }, { x: -154, z: -96 }, { x: -42, z: -116 });
  }

  // ------------------------------------------------------------------ Zone 6: CONCRETE UNDERPASS TUNNEL (West Boulevard)
  buildTunnel() {
    const X0 = -132, X1 = -60, cx = (X0 + X1) / 2, L = X1 - X0, H = 6.8;
    for (const s of [-1, 1]) {
      this.block(cx, s * 13.5, L, 2.2, H, { side: 'limestone', top: 'dark' }, 0, 6);
      this.box(cx, 0.85, s * 12.35, L - 2, 0.55, 0.10, 'hazard', 0, [3.2, 0.55], false);
      this.paint(cx, s * 11.6, L - 2, 1.0, 'grate', 0.03);
    }
    this.deck(cx, 0, L, 29, H, 1.4);
    // Heavy steel structural arch ribs inside bore every 10m
    for (let x = X0 + 8; x <= X1 - 8; x += 10) {
      this.box(x, H - 1.65, 0, 0.85, 0.5, 25.0, 'char', 0, 4, false);
      for (const s of [-1, 1]) this.box(x, (H - 1.4) * 0.5, s * 12.1, 0.85, H - 1.4, 0.5, 'char', 0, 4, false);
    }
    // Warm sodium-amber tunnel wall lights (replaces cyberpunk cyan/pink strips!)
    const glowTex = T.radial('rgba(255,255,255,0.9)', 'rgba(255,255,255,0)');
    const sodPoolM = new THREE.MeshBasicMaterial({ map: glowTex, color: 0xff9a38, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false });
    const poolG = new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2);
    for (let x = X0 + 6; x < X1; x += 12) for (const s of [-1, 1]) {
      this.box(x, 4.6, s * 12.35, 3.2, 0.22, 0.12, 'sodiumLight', 0, 4, false);
      if ((x - X0) % 24 === 6) {
        this.tunnelLights.push([x, 4.2, s * 9.0, 0xff9a38]);
        const pl = new THREE.Mesh(poolG, sodPoolM);
        pl.position.set(x, 0.05, s * 8.2); pl.renderOrder = 1; pl.userData.noShadow = true;
        this.scene.add(pl); this.lodObjs.push(pl);
      }
    }
    // Soot-charred concrete portals, spinning industrial exhaust vent fans & highway signs
    for (const [x, dir] of [[X0, -1], [X1, 1]]) {
      this.box(x + dir * 0.25, H - 0.65, 0, 0.9, 1.35, 29.2, 'char', 0, 4, false);
      this.box(x + dir * 0.12, H - 1.4, 0, 0.45, 0.42, 25.0, 'hazard', 0, [3.2, 0.42], false);
      for (const s of [-1, 1]) {
        this.box(x + dir * 0.28, H * 0.45, s * 12.8, 0.9, H * 0.9, 1.2, 'char', 0, 4, false);
        this.mprop('vent_fan', x + dir * 0.15, H, s * 6.8, dir > 0 ? Math.PI / 2 : -Math.PI / 2, 1.15);
        this.beacon(x + dir * 0.5, H - 0.1, s * 12.4, 0xff2818, s > 0 ? 0.5 : 0.0, 0.28);
        this.arch('jersey', x + dir * 4.0, 0, s * 11.4, dir > 0 ? Math.PI / 2 - s * 0.25 : -Math.PI / 2 + s * 0.25, 0.9, 0.9, 0.9, { shadow: false });
      }
      this.highwaySign('TUNNEL 9', 'LOW CLEARANCE · WATCH FOR MINES', '#d99a4a', x + dir * 0.85, H + 1.5, 0, 9.6, 2.6, dir, 0);
    }
    // Wide ramp onto the tunnel overpass roof from North!
    this.addRamp(-96, 25, 22, 11, 0, H, 0, -1);
    this.pick(-76, 0, 'turbo', 12); this.pick(-116, 0, 'missile', 12);
    this.pick(-96, 4, 'ammo', 0.5); this.pick(-78, -6, 'health', 0.5);
    this.spawns.push({ x: -152, z: 0 });
  }

  // ------------------------------------------------------------------ Dense War-Torn Outer City Block Ring & Realistic Gotham Skyline!
  buildOuter() {
    const r = T.rng(77), O = HALF + 13;
    const westSet = ['tenement', 'brutalist', 'artdeco', 'ruin'];
    const eastSet = ['foundry', 'ruin', 'brutalist', 'tenement'];
    for (let side = 0; side < 4; side++) {
      for (let t = -HALF + 6; t < HALF; t += 24) {
        const off = O + r() * 8;
        const [x, z] = [[t, off], [off, t], [t, -off], [-off, t]][side];
        const rot = [Math.PI, -Math.PI / 2, 0, Math.PI / 2][side];
        const set = x > 0 ? eastSet : westSet;
        const name = set[Math.floor(r() * set.length)];
        const sc = 0.95 + r() * 0.35;
        this.arch(name, x, 0, z, rot, sc, sc * (0.9 + r() * 0.45), sc, { shadow: false, liteSkip: (Math.abs(t) % 48 > 24) });
      }
    }
  }

  buildSkyline() {
    const r = T.rng(21);
    const skies = ['sky_a', 'sky_b', 'sky_c'];
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2 + (r() - 0.5) * 0.08;
      const d = 225 + r() * 145;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      const name = skies[i % 3];
      const sx = 0.9 + r() * 0.85, sy = 0.65 + r() * 1.15;
      this.arch(name, x, 0, z, r() * Math.PI * 2, sx, sy, sx, { shadow: false, liteSkip: i % 3 === 2 });
    }
  }

  buildFirePools() {
    const glowTex = T.radial('rgba(255,255,255,0.9)', 'rgba(255,255,255,0)');
    const firePoolM = new THREE.MeshBasicMaterial({ map: glowTex, color: 0xff6a1a, transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false });
    const firePoolG = new THREE.PlaneGeometry(11, 11).rotateX(-Math.PI / 2);
    for (const fp of this.fireSpots) {
      if (fp.y > 4.0) continue;
      const m = new THREE.Mesh(firePoolG, firePoolM);
      m.position.set(fp.x, this.terrainY(fp.x, fp.z) + 0.06, fp.z); m.renderOrder = 1; m.userData.noShadow = true;
      this.scene.add(m); this.lodObjs.push(m);
    }
  }

  // Batch all queued custom Blender architecture & hero props once loaded!
  dress(K, { lite = false, mapProps = null, cityArch = null } = {}) {
    this.lite = lite;
    if (lite) {
      for (const k of ['concrete', 'limestone', 'brick', 'sidewalk', 'dark', 'ramp', 'roof', 'deckTop', 'metal', 'rust', 'm_brick', 'm_limestone', 'm_concrete', 'm_concrete_dark', 'm_rust', 'm_corrugated']) {
        if (this.mat[k]) { this.mat[k].normalMap = null; this.mat[k].needsUpdate = true; }
      }
    }
    let MP = null, ARCH = null;
    if (mapProps) {
      MP = new Map();
      for (const ch of mapProps.children) if (ch.name.startsWith('prop__')) MP.set(ch.name, ch);
    }
    if (cityArch) {
      ARCH = new Map();
      for (const ch of cityArch.children) if (ch.name.startsWith('arch__')) ARCH.set(ch.name, ch);
    }
    for (const f of this.later) f(K, MP, ARCH);
    this.later = [];
    this.finalize();
  }

  // ------------------------------------------------------------------ 2-layer terrain-aware AI navigation
  buildNav() {
    const N = NN * NN, walk = this.walk = new Uint8Array(N * 2), h0 = this.h0 = new Float32Array(N), h1 = this.h1 = new Float32Array(N);
    const smp = [[0, 0], [2.2, 0], [-2.2, 0], [0, 2.2], [0, -2.2]];
    for (let j = 0; j < NN; j++) for (let i = 0; i < NN; i++) {
      const x = -HALF + (i + 0.5) * NAV, z = -HALF + (j + 0.5) * NAV, k = j * NN + i;
      if (Math.abs(x) > HALF - 4 || Math.abs(z) > HALF - 4) continue;
      const g0 = this.terrainY(x, z);
      h0[k] = g0;
      let ok = true;
      for (const [ox, oz] of smp) {
        const hh = this.heightAt(x + ox, z + oz, g0 + 0.35);
        if (hh > g0 + 0.95) { ok = false; break; }
      }
      walk[k * 2] = ok ? 1 : 0;
      const top = this.heightAt(x, z);
      h1[k] = top;
      if (top > g0 + 0.55 && top < 24) {
        let flat = true;
        for (const [ox, oz] of smp) { const t = this.heightAt(x + ox, z + oz); if (Math.abs(t - top) > 1.15 || t > top + 0.95) { flat = false; break; } }
        walk[k * 2 + 1] = flat ? 1 : 0;
      }
    }
    this.gScore = new Float32Array(N * 2); this.from = new Int32Array(N * 2); this.seen = new Uint32Array(N * 2); this.stamp = 0;
    this.heap = new Int32Array(N * 8); this.heapF = new Float32Array(N * 8);
    this.walkable = [];
    for (let k = 0; k < N; k++) if (walk[k * 2]) this.walkable.push(k * 2);
  }
  navIdx(x, z) { return Math.max(0, Math.min(NN - 1, Math.floor((z + HALF) / NAV))) * NN + Math.max(0, Math.min(NN - 1, Math.floor((x + HALF) / NAV))); }
  navPos(n, out = new THREE.Vector3()) { const k = n >> 1; return out.set(-HALF + (k % NN + 0.5) * NAV, (n & 1) ? this.h1[k] : this.h0[k], -HALF + (Math.floor(k / NN) + 0.5) * NAV); }
  navNode(x, z, y) {
    const k0 = this.navIdx(x, z), i0 = k0 % NN, j0 = Math.floor(k0 / NN);
    const g0 = this.h0[k0];
    const want1 = y > g0 + 1.5;
    for (let rr = 0; rr < 8; rr++) for (let dj = -rr; dj <= rr; dj++) for (let di = -rr; di <= rr; di++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== rr) continue;
      const i = i0 + di, j = j0 + dj; if (i < 0 || j < 0 || i >= NN || j >= NN) continue;
      const k = j * NN + i;
      if (want1 && this.walk[k * 2 + 1] && Math.abs(this.h1[k] - y) < 2.6) return k * 2 + 1;
      if (!want1 && this.walk[k * 2]) return k * 2;
    }
    return -1;
  }
  randomWalkable(rand = Math.random) { return this.navPos(this.walkable[Math.floor(rand() * this.walkable.length)]); }
  findPath(from, to, maxIter = 16000) {
    const s = this.navNode(from.x, from.z, from.y), t = this.navNode(to.x, to.z, to.y ?? 0);
    if (s < 0 || t < 0) return null;
    if (s === t) return [new THREE.Vector3(to.x, to.y ?? this.terrainY(to.x, to.z), to.z)];
    const st = ++this.stamp, g = this.gScore, fr = this.from, seen = this.seen, H = this.heap, HF = this.heapF, walk = this.walk, h0 = this.h0, h1 = this.h1;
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
      const k = u >> 1, L = u & 1, ki = k % NN, kj = Math.floor(k / NN), gk = g[u], hu = L ? h1[k] : h0[k];
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const i = ki + di, j = kj + dj; if (i < 0 || j < 0 || i >= NN || j >= NN) continue;
        const q = j * NN + i;
        for (let M = 0; M < 2; M++) {
          if (!ok(q, M)) continue;
          const hq = M ? h1[q] : h0[q];
          if (Math.abs(hq - hu) > (L === M ? 2.6 : 2.4)) continue;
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
