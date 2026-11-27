import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from './textures.js?v=5';

export const STATS = {
  player: { hp: 180, accel: 30, max: 34, turboMax: 50, grip: 7.5, turn: 2.5, mgDmg: 4.2, mgRate: 0.07, mass: 1.2, radius: 1.5, missileDmg: 40, missileRate: 0.55 },
  police: { hp: 95, accel: 27, max: 31, turboMax: 42, grip: 6.5, turn: 2.3, mgDmg: 1.25, mgRate: 0.1, mass: 1.0, radius: 1.45, missileDmg: 20, missileRate: 1 },
  truck: { hp: 185, accel: 20, max: 27, turboMax: 35, grip: 6, turn: 1.9, mgDmg: 1.5, mgRate: 0.12, mass: 2.0, radius: 1.8, missileDmg: 22, missileRate: 1 },
  boss: { hp: 420, accel: 22, max: 29, turboMax: 38, grip: 6.5, turn: 1.7, mgDmg: 2.0, mgRate: 0.08, mass: 3.4, radius: 2.6, missileDmg: 26, missileRate: 0.6 },
};

const NEUTRAL = { throttle: 0, steer: 0, mg: false, missile: false, special: false, turbo: false, handbrake: false };
const wrap = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const UP = new THREE.Vector3(0, 1, 0);
let glowTex;
const _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _w = new THREE.Vector3(), _ax = new THREE.Vector3();

function mesh(geo, mat, x, y, z, parent) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
}
function gunParts(parent, muzzles, xs, y, z, black) {
  const barrel = new THREE.CylinderGeometry(0.05, 0.05, 0.8, 8); barrel.rotateX(Math.PI / 2);
  for (const sx of xs) {
    mesh(new RoundedBoxGeometry(0.26, 0.24, 0.66, 2, 0.05), black, sx, y, z, parent);
    mesh(barrel, black, sx, y + 0.02, z + 0.6, parent);
    muzzles.push(new THREE.Vector3(sx, y + 0.02, z + 1.02));
  }
}

// Prepare a GLTF scene: clone, scale to length, centre on ground facing +z, clone materials & geometry (for dents).
function prepModel(tpl, length, tint, flipCheck) {
  const m = tpl.clone(true);
  m.traverse(o => { if (o.isMesh) { o.geometry = o.geometry.clone(); o.material = o.material.clone(); } });
  const root = new THREE.Group(); root.add(m);
  let box = new THREE.Box3().setFromObject(m);
  const size = box.getSize(new THREE.Vector3());
  m.scale.multiplyScalar(length / size.z);
  if (flipCheck && flipCheck(m)) m.rotation.y = Math.PI;
  root.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(m);
  const c = box.getCenter(new THREE.Vector3());
  m.position.x -= c.x; m.position.y -= box.min.y; m.position.z -= c.z;
  root.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(m);
  const mats = [], dentMeshes = [];
  m.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    if (tint && o.material.color) o.material.color.multiply(new THREE.Color(...tint));
    mats.push(o.material);
  });
  return { root, model: m, box, mats, dentMeshes };
}

// Player: CarConcept roadster (CC-BY 4.0, Eric Chadwick / DGG) with bolted-on weapons.
export function buildPlayerModel(tpl, trim = 'scythe') {
  if (!tpl) return buildProceduralPlayer();
  const flip = m => {
    m.updateMatrixWorld(true);
    let fz = 0, rz = 0;
    m.traverse(o => { if (/^WheelFront/.test(o.name)) fz += o.getWorldPosition(_w).z; if (/^WheelRear/.test(o.name)) rz += o.getWorldPosition(_w).z; });
    return fz < rz;
  };
  const P = prepModel(tpl, 4.7, null, flip);
  const g = P.root, box = P.box;
  for (let i = 0; i < P.mats.length; i++) {
    const mt = P.mats[i];
    if (/glass/i.test(mt.name)) {
      const ng = new THREE.MeshPhysicalMaterial({ color: 0x0c1016, metalness: 0.3, roughness: 0.04, transparent: true, opacity: 0.55, clearcoat: 1 });
      g.traverse(o => { if (o.isMesh && o.material === mt) o.material = ng; }); P.mats[i] = ng;
    } else if (/headlight/i.test(mt.name)) { mt.emissive = new THREE.Color(1, 1, 0.92); mt.emissiveIntensity = 3; }
    else if (/brakelight|signal/i.test(mt.name)) { mt.emissive = new THREE.Color(1, 0.05, 0.03); mt.emissiveIntensity = 2.5; }
    if (mt.transmission) mt.transmission = 0;
  }
  g.traverse(o => { if (o.isMesh && /paint/i.test(o.material.name)) P.dentMeshes.push(o); });
  // wheel pivots (spin about car X, steer about car Y)
  const wheels = [];
  const wheelNodes = [];
  g.traverse(o => { if (/^Wheel(Front|Rear)(L|R)$/.test(o.name)) wheelNodes.push(o); });
  for (const wn of wheelNodes) {
    const wp = g.worldToLocal(wn.getWorldPosition(new THREE.Vector3()));
    const pivot = new THREE.Group(); pivot.position.copy(wp); g.add(pivot);
    const spin = new THREE.Group(); pivot.add(spin);
    spin.attach(wn);
    wheels.push({ pivot, spin, front: /Front/.test(wn.name), r: 0.38 });
  }
  const H = box.max.y, Z1 = box.max.z, Z0 = box.min.z;
  const black = new THREE.MeshStandardMaterial({ color: 0x16171b, metalness: 0.8, roughness: 0.35 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xe0e0e0, metalness: 1, roughness: 0.12 });
  const glowO = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.1, 0.2) });
  const muzzles = [];
  gunParts(g, muzzles, [-0.62, 0.62], H * 0.72, Z1 - 1.75, black);
  // rear-deck missile pod
  mesh(new RoundedBoxGeometry(0.95, 0.34, 0.85, 2, 0.06), black, 0, H * 0.82, Z0 + 1.05, g);
  const tube = new THREE.CylinderGeometry(0.1, 0.1, 0.04, 12); tube.rotateX(Math.PI / 2);
  for (const sx of [-0.23, 0.23]) for (const sy of [-0.07, 0.07]) mesh(tube, glowO, sx, H * 0.82 + sy, Z0 + 1.48, g).castShadow = false;
  // ram spikes
  const spike = new THREE.ConeGeometry(0.08, 0.5, 8); spike.rotateX(Math.PI / 2);
  for (let i = -2; i <= 2; i++) mesh(spike, chrome, i * 0.36, 0.42, Z1 + 0.12, g);
  const extra = [black, chrome]; if (trim) addTrim(g, trim, box, extra); const detail = mergeStatic(g);
  return {
    group: g, wheels, muzzles, missileMuzzle: new THREE.Vector3(0, H * 0.82, Z0 + 1.6), flameMuzzle: new THREE.Vector3(0, 0.55, Z1 + 0.3), detail,
    mats: P.mats.concat(extra), dentMeshes: P.dentMeshes, halfW: 1.15, halfH: H / 2, halfL: (Z1 - Z0) / 2, height: H,
  };
}

function buildProceduralPlayer() {
  const g = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({ color: 0x9c1014, metalness: 0.55, roughness: 0.32, clearcoat: 1 });
  const black = new THREE.MeshStandardMaterial({ color: 0x17181c, metalness: 0.75, roughness: 0.38 });
  const body = mesh(new RoundedBoxGeometry(2.1, 0.62, 4.6, 3, 0.2), paint, 0, 0.68, 0, g);
  mesh(new RoundedBoxGeometry(1.7, 0.56, 2.0, 3, 0.18), black, 0, 1.2, -0.35, g);
  const muzzles = []; gunParts(g, muzzles, [-0.72, 0.72], 1.08, 1.3, black);
  return { group: g, wheels: [], muzzles, missileMuzzle: new THREE.Vector3(0, 1.6, 0.2), flameMuzzle: new THREE.Vector3(0, 0.6, 2.6), mats: [paint, black], dentMeshes: [body], halfW: 1.05, halfH: 0.75, halfL: 2.3, height: 1.5 };
}

export function buildEnemyModel(gltfScene, kind, tint, len) {
  const P = prepModel(gltfScene, len || (kind === 'truck' ? 6.0 : 4.7), tint);
  const root = P.root, box = P.box;
  P.mats.forEach(m => (m.envMapIntensity = 1.2));
  root.traverse(o => { if (o.isMesh) P.dentMeshes.push(o); });
  const H = box.max.y - box.min.y, L = box.max.z - box.min.z, W = box.max.x - box.min.x;
  const black = new THREE.MeshStandardMaterial({ color: 0x1b1c20, metalness: 0.8, roughness: 0.35 });
  const turret = new THREE.Group();
  turret.position.set(0, kind === 'truck' ? H - 0.02 : H * 0.84, kind === 'truck' ? -0.4 : -0.75);
  root.add(turret);
  mesh(new THREE.CylinderGeometry(0.38, 0.45, 0.22, 14), black, 0, 0.11, 0, turret);
  mesh(new RoundedBoxGeometry(0.7, 0.3, 0.6, 2, 0.06), black, 0, 0.34, 0.05, turret);
  const barrel = new THREE.CylinderGeometry(0.05, 0.05, 0.85, 8); barrel.rotateX(Math.PI / 2);
  const muzzles = [];
  for (const sx of [-0.18, 0.18]) { mesh(barrel, black, sx, 0.36, 0.7, turret); muzzles.push(new THREE.Vector3(sx, turret.position.y + 0.36, turret.position.z + 1.15)); }
  const flashers = [];
  if (kind === 'police') {
    for (const [sx, col] of [[-0.32, [0.4, 0.8, 6]], [0.32, [6, 0.4, 0.4]]]) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex ||= T.softDot(), color: new THREE.Color(...col), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      s.position.set(sx, H - 0.08, 0.05); s.scale.setScalar(0.9); root.add(s); flashers.push(s);
    }
  }
  return {
    group: root, wheels: [], muzzles, missileMuzzle: new THREE.Vector3(0, turret.position.y + 0.4, turret.position.z + 0.6),
    flameMuzzle: new THREE.Vector3(0, 0.7, L / 2 + 0.3), mats: P.mats.concat([black]), dentMeshes: P.dentMeshes, flashers,
    halfW: W / 2, halfH: H / 2, halfL: L / 2, height: H,
  };
}


// merge the bolted-on parts (guns, pods, trim) that sit directly under the car root into one mesh per material
function mergeStatic(g, keep = new Set()) {
  const by = new Map();
  for (const o of g.children.slice()) {
    if (!o.isMesh || keep.has(o) || o.children.length) continue;
    o.updateMatrix();
    const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrix);
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    const e = by.get(o.material) || { geos: [], shadow: false }; e.geos.push(geo); e.shadow ||= o.castShadow; by.set(o.material, e);
    g.remove(o);
  }
  const out = [];
  for (const [mat, e] of by) { const m = new THREE.Mesh(mergeGeometries(e.geos), mat); m.castShadow = e.shadow; m.receiveShadow = true; g.add(m); out.push(m); }
  return out;
}
// ---- driver trims: attachments that give each driver a distinct silhouette ----
function glowMat(r, g, b) { return new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) }); }
export function addTrim(g, trim, box, extraMats) {
  const H = box.max.y, Z1 = box.max.z, Z0 = box.min.z, X1 = box.max.x, L = Z1 - Z0;
  const black = new THREE.MeshStandardMaterial({ color: 0x141418, metalness: 0.8, roughness: 0.35 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xd8d8d8, metalness: 1, roughness: 0.15 });
  const bone = new THREE.MeshStandardMaterial({ color: 0xe9e2cc, metalness: 0.1, roughness: 0.7 });
  const rusty = new THREE.MeshStandardMaterial({ color: 0x5b3a26, metalness: 0.6, roughness: 0.7 });
  extraMats.push(black, chrome, bone, rusty);
  const det = []; const M = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = mesh(geo, mat, x, y, z, g); m.rotation.set(rx, ry, rz); det.push(m); return m; };
  const G = (mat, ...a) => { const m = M(...[a[0], mat, ...a.slice(1)]); m.castShadow = false; return m; };
  const spike = new THREE.ConeGeometry(0.09, 0.42, 5); spike.rotateX(Math.PI / 2);
  const spikes = (n, y, z, w, mat = chrome) => { for (let i = 0; i < n; i++) M(spike, mat, -w / 2 + (w * i) / (n - 1), y, z + 0.2); };
  const glowBar = (mat, w, x, y, z) => G(mat, new THREE.BoxGeometry(w, 0.05, 0.05), x, y, z);
  if (trim === 'scythe') { // REAPER: two big scythe blades sweeping back off the flanks, skull ornament, red eyes
    const red = glowMat(5, 0.15, 0.2); extraMats.push(red);
    const blade = new THREE.TorusGeometry(1.35, 0.075, 4, 20, Math.PI * 0.62); blade.scale(1, 1, 0.3);
    for (const sx of [-1, 1]) { M(blade, chrome, sx * (X1 + 0.2), 0.75, Z0 + 1.3, 0, sx * Math.PI / 2, Math.PI * 0.12); M(new THREE.CylinderGeometry(0.06, 0.06, 1.0, 6), black, sx * (X1 + 0.12), 0.7, Z0 + 1.1, Math.PI / 2, 0, 0); }
    M(new THREE.SphereGeometry(0.2, 10, 8), bone, 0, H * 0.7, Z1 - 0.55);
    for (const sx of [-0.07, 0.07]) G(red, new THREE.SphereGeometry(0.045, 6, 4), sx, H * 0.72, Z1 - 0.38);
    for (const sx of [-0.55, 0.55]) glowBar(red, 0.5, sx, 0.62, Z1 + 0.04);
    M(new THREE.ConeGeometry(0.12, 0.9, 6), chrome, 0, H + 0.25, Z0 + 1.2, -0.6, 0, 0);
  } else if (trim === 'widow') { // WIDOW: eight jointed spider legs, red hourglass on the roof
    const red = glowMat(5, 0.1, 0.18), purple = glowMat(2.2, 0.4, 4); extraMats.push(red, purple);
    const tri = new THREE.ConeGeometry(0.42, 0.6, 3);
    G(red, tri, 0, H + 0.03, -0.32, Math.PI / 2, 0, 0); G(red, tri, 0, H + 0.03, -0.92, -Math.PI / 2, 0, 0);
    const up = new THREE.CylinderGeometry(0.07, 0.09, 1.2, 6), dn = new THREE.CylinderGeometry(0.05, 0.07, 1.3, 6);
    for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) {
      const z = Z0 + 0.7 + i * (L - 1.4) / 3, rk = (i - 1.5) * 0.25;
      M(up, black, sx * (X1 + 0.32), H * 0.85 + 0.25, z, rk, 0, sx * -1.0);
      M(dn, black, sx * (X1 + 0.78), H * 0.45, z + rk * 0.5, rk * 0.5, 0, sx * 0.45);
      M(new THREE.SphereGeometry(0.07, 6, 4), black, sx * (X1 + 0.66), H * 0.85 + 0.5, z);
    }
    for (const sx of [-1, 1]) G(purple, new THREE.BoxGeometry(0.05, 0.05, L * 0.8), sx * (X1 - 0.02), 0.22, 0);
  } else if (trim === 'hush') { // HUSH: porcelain mask over the grille, stitched mouth, cyan eye slits, roof halo of speakers
    const cyan = glowMat(0.4, 2.6, 3.6); extraMats.push(cyan);
    M(new RoundedBoxGeometry(1.6, 0.6, 0.2, 3, 0.09), bone, 0, 0.62, Z1 + 0.04);
    G(cyan, new THREE.BoxGeometry(0.42, 0.07, 0.05), -0.38, 0.78, Z1 + 0.16); G(cyan, new THREE.BoxGeometry(0.42, 0.07, 0.05), 0.38, 0.78, Z1 + 0.16);
    M(new THREE.BoxGeometry(0.9, 0.035, 0.04), black, 0, 0.5, Z1 + 0.16);
    for (let i = -4; i <= 4; i++) M(new THREE.BoxGeometry(0.03, 0.2, 0.04), black, i * 0.1, 0.5, Z1 + 0.17);
    for (const sx of [-1, 1]) glowBar(cyan, 0.5, sx * 0.45, H * 0.8, Z1 - 0.6);
    for (const sx of [-0.4, 0.4]) { M(new THREE.CylinderGeometry(0.16, 0.2, 0.3, 10), black, sx, H + 0.15, Z0 + 0.9, Math.PI / 2.4, 0, 0); G(cyan, new THREE.CircleGeometry(0.13, 10), sx, H + 0.25, Z0 + 0.78, -Math.PI / 2.4 + Math.PI, 0, 0); }
  } else if (trim === 'mercy') { // MOTHER MERCY: raised gold halo, big cross, candles, chrome cow-catcher
    const gold = glowMat(3.6, 2.4, 0.6), flame = glowMat(5, 2.5, 0.6); extraMats.push(gold, flame);
    M(new THREE.CylinderGeometry(0.04, 0.04, 0.7, 6), chrome, 0, H + 0.35, -0.2);
    G(gold, new THREE.TorusGeometry(0.85, 0.07, 6, 28), 0, H + 0.78, -0.2, Math.PI / 2, 0, 0);
    M(new THREE.BoxGeometry(0.16, 1.1, 0.12), gold, 0, H + 0.55, Z1 - 1.0).castShadow = false;
    M(new THREE.BoxGeometry(0.62, 0.15, 0.12), gold, 0, H + 0.75, Z1 - 1.0).castShadow = false;
    const plow = new THREE.CylinderGeometry(0.0, 1.35, 0.8, 4, 1); plow.rotateX(Math.PI / 2); plow.rotateZ(Math.PI / 4); plow.scale(1, 0.55, 1);
    M(plow, chrome, 0, 0.45, Z1 + 0.3);
    for (const sx of [-0.6, -0.2, 0.2, 0.6]) { M(new THREE.CylinderGeometry(0.06, 0.06, 0.34, 6), bone, sx, H + 0.17, Z0 + 0.55); G(flame, new THREE.SphereGeometry(0.07, 6, 4), sx, H + 0.39, Z0 + 0.55); }
  } else if (trim === 'marrow') { // MARROW: rib cage over the bed, spine, skull ram, mortar tube
    const rib = new THREE.TorusGeometry(0.95, 0.08, 5, 14, Math.PI);
    for (let i = 0; i < 5; i++) M(rib, bone, 0, H * 0.58, Z0 + 0.55 + i * 0.5, 0, 0, 0);
    for (let i = 0; i < 6; i++) M(new THREE.SphereGeometry(0.11, 6, 4), bone, 0, H * 0.58 + 0.95, Z0 + 0.45 + i * 0.42);
    M(new THREE.CylinderGeometry(0.22, 0.26, 1.3, 10), black, 0, H + 0.35, Z0 + 1.0, -0.7, 0, 0);
    M(new THREE.SphereGeometry(0.46, 12, 10), bone, 0, 0.8, Z1 + 0.18);
    M(new THREE.BoxGeometry(0.5, 0.18, 0.3), bone, 0, 0.45, Z1 + 0.28);
    const eye = glowMat(5, 0.7, 0.1); extraMats.push(eye);
    for (const sx of [-0.17, 0.17]) G(eye, new THREE.SphereGeometry(0.09, 6, 4), sx, 0.88, Z1 + 0.56);
  } else if (trim === 'goon') { // generic goons: welded spikes, a rusty plate and a spare tyre on the roof
    spikes(5, 0.55, Z1, 1.3, rusty);
    for (const sx of [-1, 1]) M(new THREE.BoxGeometry(0.06, 0.45, L * 0.55), rusty, sx * (X1 + 0.04), 0.65, 0);
    M(new THREE.TorusGeometry(0.32, 0.13, 6, 12), black, 0, H + 0.1, Z0 + 0.7, Math.PI / 2, 0, 0);
  } else if (trim === 'jugg') { // JUGGERNAUT: spiked dozer blade, armour plates, twin glowing stacks, red eyes
    const red = glowMat(6, 0.2, 0.1), fire = glowMat(5, 1.6, 0.3); extraMats.push(red, fire);
    const W = X1 * 2;
    M(new THREE.BoxGeometry(W + 0.8, 1.2, 0.3), rusty, 0, 0.75, Z1 + 0.35, -0.2, 0, 0);
    for (let i = 0; i < 7; i++) M(new THREE.ConeGeometry(0.14, 0.7, 5).rotateX(Math.PI / 2), chrome, -W / 2 - 0.2 + i * (W + 0.4) / 6, 0.75, Z1 + 0.75);
    for (const sx of [-1, 1]) { M(new THREE.BoxGeometry(0.12, 1.0, L * 0.7), black, sx * (X1 + 0.08), H * 0.45, -0.2); for (let i = 0; i < 4; i++) M(spike, chrome, sx * (X1 + 0.3), H * 0.45, Z0 + 1 + i * (L - 2) / 3, 0, sx * Math.PI / 2, 0); }
    for (const sx of [-0.55, 0.55]) { M(new THREE.CylinderGeometry(0.18, 0.2, 1.6, 10), black, sx, H + 0.8, Z1 - 1.6); G(fire, new THREE.CylinderGeometry(0.15, 0.15, 0.06, 10), sx, H + 1.62, Z1 - 1.6); }
    for (const sx of [-0.5, 0.5]) G(red, new THREE.BoxGeometry(0.4, 0.12, 0.06), sx, H * 0.62, Z1 + 0.04);
  }
  return det;
}

// Kenney Car Kit body (CC0) dressed as a driver: paint, weapons, trim.
// recolour the saturated (paint) texels of a Kenney colormap to a driver colour; windows, tyres, chrome stay as they are
const paintCache = new Map();
function paintTexture(src, hex) {
  const key = src.uuid + hex; if (paintCache.has(key)) return paintCache.get(key);
  const img = src.image; if (!img || !img.width) return src;
  const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
  const cx = cv.getContext('2d'); cx.drawImage(img, 0, 0);
  const id = cx.getImageData(0, 0, cv.width, cv.height), a = id.data, tc = new THREE.Color(hex);
  for (let i = 0; i < a.length; i += 4) {
    const r = a[i] / 255, g = a[i + 1] / 255, b = a[i + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx - mn < 0.28 || mx < 0.25) continue; // greys, blacks, glass
    const l = 0.35 + 0.65 * mx;
    a[i] = Math.min(255, tc.r * l * 255); a[i + 1] = Math.min(255, tc.g * l * 255); a[i + 2] = Math.min(255, tc.b * l * 255);
  }
  cx.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = src.colorSpace; t.flipY = src.flipY; t.magFilter = src.magFilter; t.minFilter = src.minFilter; t.wrapS = src.wrapS; t.wrapT = src.wrapT;
  paintCache.set(key, t); return t;
}
export function buildDriverModel(tpl, d, len = 4.8, enemy = false) {
  const P = prepModel(tpl, len, null);
  if (d.paintHex) for (const m of P.mats) if (m.map) m.map = paintTexture(m.map, d.paintHex);
  const g = P.root, box = P.box;
  P.mats.forEach(m => { m.envMapIntensity = 1.2; m.metalness = 0.45; m.roughness = 0.42; });
  g.traverse(o => { if (o.isMesh) P.dentMeshes.push(o); });
  const wheels = [], wheelNodes = [];
  g.traverse(o => { if (/^wheel-(front|back)-(left|right)/.test(o.name)) wheelNodes.push(o); });
  for (const wn of wheelNodes) {
    const wp = g.worldToLocal(wn.getWorldPosition(new THREE.Vector3()));
    const pivot = new THREE.Group(); pivot.position.copy(wp); g.add(pivot);
    const spin = new THREE.Group(); pivot.add(spin); spin.attach(wn);
    wheels.push({ pivot, spin, front: /front/.test(wn.name), r: 0.4 });
  }
  const H = box.max.y, Z1 = box.max.z, Z0 = box.min.z, W = box.max.x - box.min.x;
  const black = new THREE.MeshStandardMaterial({ color: 0x16171b, metalness: 0.8, roughness: 0.35 });
  const glowO = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.1, 0.2) });
  const extra = [black];
  const muzzles = [];
  gunParts(g, muzzles, [-W * 0.3, W * 0.3], H * 0.62, Z1 - 1.5, black);
  mesh(new RoundedBoxGeometry(0.9, 0.3, 0.8, 2, 0.06), black, 0, H + 0.12, Z0 + 1.0, g);
  const tube = new THREE.CylinderGeometry(0.1, 0.1, 0.04, 12); tube.rotateX(Math.PI / 2);
  for (const sx of [-0.22, 0.22]) mesh(tube, glowO, sx, H + 0.12, Z0 + 1.42, g).castShadow = false;
  addTrim(g, d.trim, box, extra); const detail = mergeStatic(g);
  return {
    group: g, wheels, muzzles, missileMuzzle: new THREE.Vector3(0, H + 0.15, Z0 + 1.5), flameMuzzle: new THREE.Vector3(0, 0.6, Z1 + 0.3),
    mats: P.mats.concat(extra), dentMeshes: P.dentMeshes, halfW: W / 2 * 0.95, halfH: H / 2, halfL: (Z1 - Z0) / 2, height: H, detail,
  };
}

export class Car {
  constructor(game, o) {
    this.game = game; this.isPlayer = !!o.isPlayer; this.name = o.name; this.color = o.color;
    this.kind = o.kind; this.stats = { ...STATS[o.kind], ...(o.stats || {}) };
    this.model = o.model;
    const M = this.model;
    this.ch = Math.min(0.85, M.halfH);           // centre height above ground when upright
    this.half = new THREE.Vector3(M.halfW * 0.9, this.ch, M.halfL * 0.95);
    this.group = new THREE.Group(); this.body = new THREE.Group();
    this.body.position.y = this.ch; M.group.position.y = -this.ch;
    this.body.add(M.group); this.group.add(this.body);
    this.flat = new THREE.Group(); this.group.add(this.flat);
    game.scene.add(this.group);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 6.4), new THREE.MeshBasicMaterial({ map: game.glowTex, color: new THREE.Color(o.color).multiplyScalar(1.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.rotation.x = -Math.PI / 2; glow.position.y = 0.06; this.flat.add(glow); this.glow = glow;
    this.radius = this.stats.radius;
    this.pos = new THREE.Vector3(o.x, game.world.floorAt(o.x, o.z, o.y ?? 0.5), o.z);
    this.vel = new THREE.Vector3(); this.heading = o.heading || 0;
    this.q = new THREE.Quaternion(); this.omega = new THREE.Vector3();
    this.mode = 'drive'; this.restT = 0; this.rightT = 0; this.flipCount = 0;
    this.hp = this.stats.hp; this.alive = true;
    this.mg = this.isPlayer ? 300 : Infinity; this.missiles = this.isPlayer ? 6 : Infinity; this.turbo = 1;
    this.mines = o.mines || 0; this.fuel = o.fuel || 0; this.supers = o.supers || 0; this.prevMissile = false; this.prevSpecial = false; this.missileQueued = 0; this.special = this.fuel > 0 ? 'flame' : 'mine';
    this.burning = 0; this.burnBy = null; this.flaming = false;
    this.drv = o.driver || null; this.spCharge = this.drv ? (this.isPlayer ? 0.6 : 0.15) : 0; this.ghostT = 0; this.ritesT = 0; if (this.drv) this.special = 'drv';
    this.input = { ...NEUTRAL };
    this.mgCd = 0; this.missileCd = 0; this.mineCd = 0; this.onGround = true; this.pitch = 0; this.roll = 0; this.airTime = 0;
    this.prevTP = 0; this.prevTR = 0; this.pitchRate = 0; this.rollRate = 0;
    this.lastAttacker = null; this.kills = 0; this.deadTime = 0; this.hitFlash = 0; this.muzzleI = 0;
    this.steerVis = 0; this.steerAmt = 0; this.vfCached = 0; this.turboOn = false; this.aimTarget = null; this.susp = 0;
    this.smokeT = 0; this.dentT = 0; this.partsLost = 0;
    this.baseColors = M.mats.map(m => (m.color ? m.color.clone() : null));
    this._v = new THREE.Vector3(); this._d = new THREE.Vector3(); this._u = new THREE.Vector3();
    this.syncVisual(0);
  }
  center(out = new THREE.Vector3()) { return out.set(this.pos.x, this.pos.y + this.ch, this.pos.z); }
  forward(out = new THREE.Vector3()) { return out.set(Math.sin(this.heading), 0, Math.cos(this.heading)); }
  upness() { return this._u.set(0, 1, 0).applyQuaternion(this.q).y; }
  get upright() { return this.mode === 'drive'; }

  // distance from centre down to lowest point of the oriented box
  support() {
    const q = this.q, h = this.half;
    const ax = _w.set(1, 0, 0).applyQuaternion(q).y, ay = _ax.set(0, 1, 0).applyQuaternion(q).y, az = this._d.set(0, 0, 1).applyQuaternion(q).y;
    return h.x * Math.abs(ax) + h.y * Math.abs(ay) + h.z * Math.abs(az);
  }

  damage(amount, attacker, hitPoint = null, dentDepth = 0) {
    if (!this.alive || amount <= 0) return;
    if (this.game.state !== 'play') return;
    if (this.ritesT > 0) return;
    if (!this.isPlayer && attacker && !attacker.isPlayer && attacker !== this) amount *= this.game.diff?.infight ?? 1;
    this.hp -= amount; this.hitFlash = 1;
    if (attacker && attacker !== this) { this.lastAttacker = attacker; this.hitT = this.game.time; }
    if (this.isPlayer) this.game.hud.hurt(amount);
    if (dentDepth > 0 && hitPoint) this.dent(hitPoint, dentDepth);
    this.updateDamageLook();
    if (this.hp <= 0) this.die();
  }
  updateDamageLook() {
    const f = Math.max(0, this.hp / this.stats.hp), k = 0.4 + 0.6 * Math.pow(f, 0.8);
    this.model.mats.forEach((m, i) => { const b = this.baseColors[i]; if (b && m.color) m.color.copy(b).multiplyScalar(k); if (m.roughness !== undefined && this.alive) m.roughness = Math.min(1, (m.userData.r0 ??= m.roughness) + (1 - f) * 0.35); });
    // shed parts at thresholds
    const lost = f < 0.35 ? 2 : f < 0.7 ? 1 : 0;
    while (this.partsLost < lost) {
      this.partsLost++;
      const side = Math.random() < 0.5 ? -1 : 1;
      const p = this.center(this._v).addScaledVector(this._d.set(Math.cos(this.heading), 0, -Math.sin(this.heading)), side * 1.1);
      this.game.fx.spawnPart(p, this.vel, 8);
      this.game.fx.sparks(p, 16);
      this.dent(p, 0.25);
    }
  }
  dent(worldPoint, depth) {
    if (this.dentT > 0) return; this.dentT = 0.15;
    const M = this.model;
    const R = 1.1;
    for (const m of M.dentMeshes) {
      const geo = m.geometry, pos = geo.attributes.position; if (!pos) continue;
      const lp = m.worldToLocal(this._v.copy(worldPoint));
      const s = m.matrixWorld.getMaxScaleOnAxis() || 1, r = R / s, d = depth / s;
      const c = geo.boundingSphere || (geo.computeBoundingSphere(), geo.boundingSphere);
      if (lp.distanceTo(c.center) > c.radius + r) continue;
      let changed = false;
      for (let i = 0; i < pos.count; i++) {
        const dx = pos.getX(i) - lp.x, dy = pos.getY(i) - lp.y, dz = pos.getZ(i) - lp.z;
        const dist2 = dx * dx + dy * dy + dz * dz; if (dist2 > r * r) continue;
        const k = 1 - Math.sqrt(dist2) / r, push = d * k * k;
        const vx = pos.getX(i) - c.center.x, vy = pos.getY(i) - c.center.y, vz = pos.getZ(i) - c.center.z;
        const vl = Math.hypot(vx, vy, vz) || 1;
        pos.setXYZ(i, pos.getX(i) - vx / vl * push, pos.getY(i) - vy / vl * push * 0.6, pos.getZ(i) - vz / vl * push);
        changed = true;
      }
      if (changed) pos.needsUpdate = true;
    }
  }
  die() {
    const g = this.game;
    this.alive = false; this.hp = 0; this.deadTime = 0;
    g.fx.explosion(this.center(), 1.4, g.camera.position);
    g.fx.explosion(this._v.copy(this.pos).add(this._d.set((Math.random() - 0.5) * 3, 1.5, (Math.random() - 0.5) * 3)), 0.7, g.camera.position);
    for (let i = 0; i < 3; i++) g.fx.spawnPart(this.center(this._v), this.vel, 14);
    g.audio.play('boom', g.volAt(this.pos));
    this.launch(12 + Math.random() * 4, 4 + Math.random() * 3);
    this.vel.x *= 0.4; this.vel.z *= 0.4;
    for (const m of this.model.mats) { if (m.color) m.color.multiplyScalar(0.2); if (m.emissive) m.emissive.setScalar(0); m.roughness = 0.95; m.metalness = 0.3; }
    this.model.group.traverse(o => { if (o.isMesh && o.material.isMeshBasicMaterial) o.visible = false; });
    for (const f of this.model.flashers || []) f.visible = false;
    this.glow.visible = false; this.flaming = false;
    this.dentT = 0; this.dent(this.center(this._v).add(this._d.set(0, 0.8, 0)), 0.45);
    if (this.lastAttacker) this.lastAttacker.kills++;
    g.onKill(this, this.lastAttacker);
  }

  // throw the car into the air with spin (explosions, mines, rams)
  launch(vy, spin, axis = null) {
    this.vel.y = Math.max(this.vel.y, 0) + vy;
    if (!axis) axis = _ax.set(Math.random() - 0.5, (Math.random() - 0.5) * 0.4, Math.random() - 0.5);
    if (axis.lengthSq() < 1e-4) axis.set(1, 0, 0);
    axis.normalize();
    this.omega.addScaledVector(axis, spin);
    if (this.mode === 'drive') this.enterAir();
  }
  enterAir() {
    if (this.mode === 'drive') {
      // carry terrain pitch/roll rates into the jump: ramp edges taken at an angle make you tumble
      const fwd = this.forward(this._d), right = this._u.set(-fwd.z, 0, fwd.x);
      this.omega.addScaledVector(right, -this.pitchRate * 0.6 * 0);
      this.omega.addScaledVector(fwd, -this.rollRate * 0.9);
      if (Math.abs(this.roll) > 0.18) this.omega.addScaledVector(fwd, -Math.sign(this.roll) * Math.abs(this.roll) * 6);
    }
    this.mode = 'air'; this.onGround = false; this.airTime = 0;
  }

  blockedAt(x, z, full) {
    const W = this.game.world, lim = this.pos.y + 0.75;
    if (W.heightAt(x, z, this.pos.y) > lim) return true;
    if (!full) return false;
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading), rx = -fz, rz = fx;
    const L = this.half.z * 0.92, Wd = Math.min(0.95, this.half.x);
    for (const [a, b] of [[L, Wd], [L, -Wd], [-L, Wd], [-L, -Wd], [L, 0], [-L, 0]])
      if (W.heightAt(x + fx * a + rx * b, z + fz * a + rz * b, this.pos.y) > lim) return true;
    return false;
  }

  moveXZ(dt) {
    const g = this.game;
    const nx = this.pos.x + this.vel.x * dt, nz = this.pos.z + this.vel.z * dt;
    const full = this.mode === 'drive' && !this.blockedAt(this.pos.x, this.pos.z, true);
    if (!this.blockedAt(nx, nz, full)) { this.pos.x = nx; this.pos.z = nz; return; }
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (!this.blockedAt(nx, this.pos.z, full)) { this.pos.x = nx; this.vel.z *= -0.25; this.vel.x *= 0.8; }
    else if (!this.blockedAt(this.pos.x, nz, full)) { this.pos.z = nz; this.vel.x *= -0.25; this.vel.z *= 0.8; }
    else { this.vel.x *= -0.3; this.vel.z *= -0.3; }
    if (this.mode !== 'drive') this.omega.multiplyScalar(0.7);
    if (hs > 11) {
      const p = this.center(this._v).addScaledVector(this.forward(this._d), 2);
      g.fx.sparks(p, 14);
      g.audio.play('crash', g.volAt(this.pos) * Math.min(1, hs / 30));
      if (hs > 20) this.damage((hs - 20) * 0.5, null, p, 0.12);
      if (this.isPlayer) g.fx.shake = Math.max(g.fx.shake, Math.min(0.6, hs / 50));
    }
  }

  physics(dt) {
    const s = this.stats, g = this.game, W = g.world;
    const inp = this.alive && g.state === 'play' && this.mode === 'drive' ? this.input : NEUTRAL;
    const turboOn = this.alive && (inp.turbo || this.ritesT > 0) && this.turbo > 0.02 && inp.throttle >= 0 && this.mode === 'drive';
    this.turboOn = turboOn;
    if (turboOn) this.turbo = Math.max(0, this.turbo - dt * 0.33); else this.turbo = Math.min(1, this.turbo + dt * 0.055);
    this.steerAmt = 0;
    if (this.mode === 'drive') {
      let fx = Math.sin(this.heading), fz = Math.cos(this.heading), rx = -fz, rz = fx;
      let vf = this.vel.x * fx + this.vel.z * fz, vr = this.vel.x * rx + this.vel.z * rz;
      const maxF = turboOn ? s.turboMax : s.max;
      if (this.alive) {
        const thr = turboOn ? Math.max(inp.throttle, 1) : inp.throttle;
        if (thr > 0) { if (vf < maxF) vf += thr * (s.accel + (turboOn ? 30 : 0)) * dt; }
        else if (thr < 0) { if (vf > 0.5) vf -= 45 * dt * -thr; else if (vf > -13) vf -= 17 * dt * -thr; }
        else vf *= Math.exp(-0.7 * dt);
        if (vf > maxF) vf += (maxF - vf) * Math.min(1, 1.5 * dt);
        vr *= Math.exp(-(inp.handbrake ? 1.1 : s.grip) * dt);
        if (inp.handbrake) vf *= Math.exp(-0.8 * dt);
        const sp = Math.abs(vf);
        this.steerAmt = inp.steer * s.turn * Math.min(1, sp / 6) * (1 - 0.32 * Math.min(1, sp / 45)) * (vf >= 0 ? 1 : -1) * (inp.handbrake ? 1.35 : 1);
        this.heading -= this.steerAmt * dt;
      } else { vf *= Math.exp(-3 * dt); vr *= Math.exp(-3 * dt); }
      fx = Math.sin(this.heading); fz = Math.cos(this.heading); rx = -fz; rz = fx;
      this.vel.x = fx * vf + rx * vr; this.vel.z = fz * vf + rz * vr;
      this.vfCached = vf;
    } else {
      this.vfCached = this.vel.x * Math.sin(this.heading) + this.vel.z * Math.cos(this.heading);
    }
    this.steerVis += ((this.alive && this.mode === 'drive' ? this.input.steer : 0) - this.steerVis) * Math.min(1, dt * 10);

    this.moveXZ(dt);

    if (this.mode === 'drive') {
      const gh = W.floorAt(this.pos.x, this.pos.z, this.pos.y);
      if (gh >= this.pos.y - 0.35) { this.vel.y = Math.min((gh - this.pos.y) / dt, 22); this.pos.y = gh; this.onGround = true; }
      else this.enterAir();
    }
    if (this.mode === 'righting') { this.updateRighting(dt); return; }
    if (this.mode === 'air' || this.mode === 'tumble') {
      this.vel.y -= 32 * dt; this.pos.y += this.vel.y * dt; this.airTime += dt;
      // integrate orientation
      const wl = this.omega.length();
      if (wl > 1e-4) { _q.setFromAxisAngle(_ax.copy(this.omega).divideScalar(wl), wl * dt); this.q.premultiply(_q).normalize(); }
      if (this.alive && this.mode === 'air') { // a little air control
        _q.setFromAxisAngle(UP, -this.input.steer * 1.2 * dt); this.q.premultiply(_q);
      }
      const fw = this._d.set(0, 0, 1).applyQuaternion(this.q);
      if (fw.x * fw.x + fw.z * fw.z > 0.05) this.heading = Math.atan2(fw.x, fw.z);
      const ceil = W.ceilAt(this.pos.x, this.pos.z, this.pos.y);
      if (ceil < Infinity && this.pos.y + this.ch * 2 > ceil && this.vel.y > 0) { this.vel.y *= -0.3; this.pos.y = ceil - this.ch * 2; }
      const gh = W.floorAt(this.pos.x, this.pos.z, this.pos.y);
      const floor = gh + this.support() - this.ch;
      if (this.pos.y <= floor) this.contact(floor, dt);
      else if (this.mode === 'tumble' && this.pos.y > floor + 0.4) this.mode = 'air';
    }
  }

  contact(floor, dt) {
    const g = this.game, impact = -this.vel.y, up = this.upness();
    this.pos.y = floor;
    if (impact > 12) {
      g.fx.dust(this._v.set(this.pos.x, this.pos.y + 0.3, this.pos.z));
      g.audio.play('crash', g.volAt(this.pos) * Math.min(1, impact / 30));
      if (this.isPlayer) g.fx.shake = Math.max(g.fx.shake, Math.min(0.7, impact / 40));
    }
    if (this.alive && up > 0.6 && this.omega.length() < 6) {
      // landed on its wheels
      _e.setFromQuaternion(this.q, 'YXZ');
      this.heading = _e.y; this.pitch = -_e.x; this.roll = _e.z;
      this.omega.set(0, 0, 0); this.vel.y = 0; this.mode = 'drive'; this.onGround = true;
      this.susp = Math.min(0.35, impact * 0.015);
      if (impact > 24) this.damage((impact - 24) * 0.6, null);
      return;
    }
    // roof / side / nose landing: bounce and tumble
    if (this.mode === 'air' && up < 0.6 && this.alive) {
      this.flipCount++;
      if (impact > 8) this.damage(Math.min(14, impact * 0.35), null, this.center(this._v).add(this._d.set(0, this.ch, 0)), 0.18);
      g.fx.sparks(this._v.set(this.pos.x, this.pos.y + 0.4, this.pos.z), 24);
      if (this.isPlayer && this.flipCount === 1) g.hud.toast('FLIPPED! Auto-righting… (R / ⟲ to reset)', '#ffd84d');
    }
    this.mode = 'tumble';
    this.vel.y = impact > 5 ? impact * 0.32 : 0;
    // ground friction converts slide into roll
    this.vel.x *= Math.exp(-2.8 * dt * 4); this.vel.z *= Math.exp(-2.8 * dt * 4);
    this.omega.multiplyScalar(impact > 5 ? 0.62 : Math.exp(-6 * dt));
    // gravity torque: tip towards the nearest resting face
    const upv = this._u.set(0, 1, 0).applyQuaternion(this.q);
    const tip = _ax.crossVectors(upv, UP);
    if (up > 0.15 && up < 0.97) this.omega.addScaledVector(tip, 9 * dt * (this.alive ? 1 : 0.6));
    const sp = Math.hypot(this.vel.x, this.vel.z);
    if (sp < 2 && this.omega.length() < 1.2 && impact < 3) {
      this.omega.multiplyScalar(0.8); this.restT += dt;
      if (this.alive && up > 0.85) { this.restT = 0; _e.setFromQuaternion(this.q, 'YXZ'); this.heading = _e.y; this.pitch = -_e.x; this.roll = _e.z; this.mode = 'drive'; this.omega.set(0, 0, 0); return; }
      if (this.alive && this.restT > 1.8) this.startRighting();
    }
  }

  startRighting() {
    if (!this.alive || this.mode === 'righting') return;
    this.mode = 'righting'; this.rightT = 0; this.restT = 0;
    this.q0 = this.q.clone();
    this.q1 = new THREE.Quaternion().setFromEuler(_e.set(0, this.heading, 0, 'YXZ'));
    this.y0 = this.pos.y; this.vel.set(0, 0, 0); this.omega.set(0, 0, 0);
    this.game.fx.dust(this.center(this._v));
  }
  resetCar() { // player-requested reset (flipped or stuck)
    if (!this.alive || this.mode === 'righting') return;
    if (this.mode === 'drive' && Math.hypot(this.vel.x, this.vel.z) > 3) return;
    this.startRighting();
  }
  updateRighting(dt) {
    this.rightT += dt;
    const t = Math.min(1, this.rightT / 0.75), W = this.game.world;
    const gh = W.floorAt(this.pos.x, this.pos.z, this.y0);
    this.q.slerpQuaternions(this.q0, this.q1, t * t * (3 - 2 * t));
    this.pos.y = Math.max(gh, this.y0) + Math.sin(t * Math.PI) * 1.6;
    if (t >= 1) { this.mode = 'air'; this.vel.y = 0; this.pitch = 0; this.roll = 0; }
  }

  syncVisual(dt) {
    const W = this.game.world;
    this.group.position.copy(this.pos);
    this.flat.rotation.y = this.heading;
    if (this.mode === 'drive') {
      const fx = Math.sin(this.heading), fz = Math.cos(this.heading), rx = -fz, rz = fx;
      let tp = 0, tr = 0;
      const L = 1.8, y0 = this.pos.y, cl = h => Math.min(h, y0 + 1.2);
      const hf = cl(W.floorAt(this.pos.x + fx * L, this.pos.z + fz * L, y0)), hb = cl(W.floorAt(this.pos.x - fx * L, this.pos.z - fz * L, y0));
      const hl = cl(W.floorAt(this.pos.x - rx * 0.95, this.pos.z - rz * 0.95, y0)), hr = cl(W.floorAt(this.pos.x + rx * 0.95, this.pos.z + rz * 0.95, y0));
      tp = Math.atan2(hf - hb, L * 2); tr = Math.atan2(hl - hr, 1.9);
      if (dt > 0) { this.pitchRate = (tp - this.prevTP) / dt; this.rollRate = (tr - this.prevTR) / dt; }
      this.prevTP = tp; this.prevTR = tr;
      tr += -this.steerAmt * Math.abs(this.vfCached || 0) * 0.0035;
      tp += (this.input.throttle > 0 && this.alive ? -0.012 : 0);
      const k = Math.min(1, dt * 12);
      this.pitch += (tp - this.pitch) * k; this.roll += (tr - this.roll) * k;
      this.q.setFromEuler(_e.set(-this.pitch, this.heading, this.roll, 'YXZ'));
    }
    this.body.quaternion.copy(this.q);
    this.susp *= Math.exp(-8 * dt);
    this.body.position.y = this.ch - this.susp + (this.alive && this.mode === 'drive' ? Math.sin(performance.now() * 0.03) * 0.006 * Math.min(1, Math.abs(this.vfCached) / 10) : 0);
    for (const w of this.model.wheels) {
      w.spin.rotation.x += (this.mode === 'drive' ? this.vfCached : this.vfCached * 0.3) * dt / w.r;
      if (w.front) w.pivot.rotation.y = -this.steerVis * 0.45;
    }
    if (this.model.flashers?.length && this.alive) {
      const on = Math.floor(performance.now() / 160) % 2;
      this.model.flashers[0].material.opacity = on ? 1 : 0.15;
      this.model.flashers[1].material.opacity = on ? 0.15 : 1;
    }
    this.glow.position.y = (W.floorAt(this.pos.x, this.pos.z, this.pos.y) - this.pos.y) + 0.06;
    this.glow.material.opacity = this.mode === 'drive' ? 0.75 : Math.max(0, 0.75 - this.airTime * 2);
    this.group.updateMatrixWorld(true);
  }

  // ---------------- weapons ----------------
  muzzleDir(out) { return out.set(0, 0, 1).transformDirection(this.body.matrixWorld); }
  fireMG(aimTarget) {
    const g = this.game, s = this.stats;
    if (this.mgCd > 0) return;
    if (this.mg <= 0) { if (this.isPlayer) g.audio.play('empty'); this.mgCd = 0.2; return; }
    this.mgCd = s.mgRate; if (this.isPlayer) this.mg--;
    const mz = this.model.muzzles[this.muzzleI++ % this.model.muzzles.length];
    const p = this.body.localToWorld(this._v.copy(mz).setY(mz.y - this.ch));
    const dir = this.muzzleDir(this._d);
    if (aimTarget) {
      const tc = aimTarget.center(new THREE.Vector3()).addScaledVector(aimTarget.vel, p.distanceTo(aimTarget.pos) / 170);
      const want = tc.sub(p).normalize();
      if (want.dot(dir) > (this.isPlayer ? 0.975 : (s.aimDot ?? 0.96))) dir.copy(want);
    }
    const spr = this.isPlayer ? 0.018 : (s.spread ?? 0.06);
    dir.x += (Math.random() - 0.5) * spr; dir.y += (Math.random() - 0.5) * spr * 0.5; dir.z += (Math.random() - 0.5) * spr;
    dir.normalize();
    g.weapons.bullet(p, dir, this, s.mgDmg);
    g.fx.muzzle(p, dir);
    g.audio.play('gun', this.isPlayer ? 0.8 : g.volAt(this.pos) * 0.5);
  }
  fireMissile(target) {
    const g = this.game, s = this.stats;
    if (this.missileCd > 0) return false;
    if (this.missiles <= 0) { if (this.isPlayer) g.audio.play('empty'); this.missileCd = 0.3; return false; }
    this.missileCd = s.missileRate; if (this.isPlayer) this.missiles--;
    const mm = this.model.missileMuzzle;
    const p = this.body.localToWorld(this._v.copy(mm).setY(mm.y - this.ch));
    const dir = this.muzzleDir(this._d); dir.y += 0.05; dir.normalize();
    g.weapons.missile(p, dir, this, target, s.missileDmg);
    g.audio.play('missile', this.isPlayer ? 1 : g.volAt(this.pos));
    return true;
  }
  hasSpecial(k) { return k === 'drv' ? !!this.drv : k === 'mine' ? this.mines > 0 : k === 'flame' ? this.fuel > 0 : this.supers > 0; }
  useSpecial(held, pressed = held) {
    const g = this.game;
    if (!this.hasSpecial(this.special)) { const nx = ['super', 'mine', 'flame', 'drv'].find(k => this.hasSpecial(k)); if (nx) this.special = nx; }
    if (this.special === 'drv') {
      if (pressed) { if (this.spCharge >= 1) this.driverSpecial(); else if (this.isPlayer) g.audio.play('empty'); }
    } else if (this.special === 'super') {
      if (pressed && this.supers > 0 && this.missileCd <= 0) {
        this.supers--; this.missileCd = 0.8;
        const mm = this.model.missileMuzzle;
        const p = this.body.localToWorld(this._v.copy(mm).setY(mm.y - this.ch + 0.3));
        const dir = this.muzzleDir(this._d); dir.y += 0.12; dir.normalize();
        g.weapons.missile(p, dir, this, this.aimTarget || g.weapons.findTarget(this.pos, this.forward(), this, 0.5, 160), 115, true);
        g.audio.play('missile', this.isPlayer ? 1 : g.volAt(this.pos)); g.audio.play('turbo', this.isPlayer ? 0.8 : g.volAt(this.pos) * 0.6);
        if (this.isPlayer) g.hud.toast('SKYFALL AWAY!', '#d9b8ff');
      }
    } else if (this.special === 'mine') {
      if (!held || this.mineCd > 0 || this.mines <= 0) { if (held && this.mines <= 0 && this.isPlayer && this.mineCd <= 0) { g.audio.play('empty'); this.mineCd = 0.4; } return; }
      this.mineCd = 0.6; this.mines--;
      const p = this.pos.clone().addScaledVector(this.forward(this._d), -(this.half.z + 0.9));
      g.weapons.mine(p, this);
    } else {
      this.flaming = held && this.fuel > 0 && this.mode === 'drive';
    }
  }
  cycleSpecial() {
    const order = ['drv', 'mine', 'flame', 'super'], i = order.indexOf(this.special);
    for (let k = 1; k <= 4; k++) { const n = order[(i + k) % 4]; if (this.hasSpecial(n)) { this.special = n; return; } }
  }
  driverSpecial() {
    const g = this.game, sp = this.drv.special;
    this.spCharge = 0;
    if (sp.id === 'scythe') g.weapons.scythe(this);
    else if (sp.id === 'widow') { const f = this.forward(this._d), r = this._u.set(f.z, 0, -f.x); for (const k of [-1, 0, 1]) g.weapons.mine(this.pos.clone().addScaledVector(f, -(this.half.z + 1.2)).addScaledVector(r, k * 1.6), this, true); }
    else if (sp.id === 'ghost') { this.ghostT = 5; g.audio.play('turbo', this.isPlayer ? 0.7 : g.volAt(this.pos) * 0.5); for (const m of g.weapons.missiles) if (m.target === this) m.target = null; }
    else if (sp.id === 'rites') { this.ritesT = 3; this.turbo = 1; g.audio.play('turbo', this.isPlayer ? 1 : g.volAt(this.pos)); }
    else if (sp.id === 'mortar') { const mm = this.model.missileMuzzle; g.weapons.mortar(this.body.localToWorld(this._v.copy(mm).setY(mm.y - this.ch + 0.4)), this, this.aimTarget || g.weapons.findTarget(this.pos, this.forward(), this, 0.3, 120)); g.audio.play('missile', this.isPlayer ? 1 : g.volAt(this.pos)); }
    if (this.isPlayer) g.hud.toast(sp.name + '!', this.color);
    else if (g.player && this.pos.distanceTo(g.player.pos) < 90) g.hud.feed(`<b style="color:${this.color}">${this.name}</b> used <b>${sp.name}</b>`);
  }

  update(dt) {
    const g = this.game;
    this.mgCd -= dt; this.missileCd -= dt; this.mineCd -= dt; this.dentT -= dt;
    if (this.drv && this.alive && g.state === 'play') this.spCharge = Math.min(1, this.spCharge + dt * (this.isPlayer ? 1 : (g.diff.spRate ?? 1)) / this.drv.special.recharge);
    if (this.ghostT > 0) { this.ghostT -= dt; this.setGhost(this.ghostT > 0); }
    if (this.ritesT > 0) {
      this.ritesT -= dt; this.turbo = Math.max(this.turbo, 0.5);
      if (Math.random() < 0.8) g.fx.fire(this.center(this._v).add(this._d.set((Math.random() - 0.5) * 2, 0.2, (Math.random() - 0.5) * 3)), 0.9);
    }
    this.hitFlash = Math.max(0, this.hitFlash - dt * 3);
    if (!this.isPlayer && this.alive && g.state === 'play') this.think(dt);
    this.physics(dt);
    this.syncVisual(dt);
    this.flaming = false;
    const pm = this.input.missile, ps = this.input.special;
    if (this.alive && g.state === 'play' && this.mode !== 'righting') {
      if (this.input.mg) this.fireMG(this.aimTarget);
      // player missiles fire once per press (holding MSL no longer empties the pod)
      if (this.isPlayer) {
        // one missile per press; a press during the short cooldown is buffered instead of dropped
        if (this.input.missile && !this.prevMissile) this.missileQueued = this.missileCd < 0.6 ? 0.6 : 0;
        if (this.missileQueued > 0) { this.missileQueued -= dt; if (this.missileCd <= 0) { this.fireMissile(this.aimTarget); this.missileQueued = 0; } }
      } else if (this.input.missile) this.fireMissile(this.aimTarget);
      this.useSpecial(this.input.special, this.input.special && !this.prevSpecial);
      if (this.flaming) g.weapons.flame(this, dt);
    }
    this.prevMissile = pm; this.prevSpecial = ps;
    if (this.burning > 0 && this.alive) {
      this.burning -= dt;
      this.damage(5 * dt, this.burnBy);
      if (Math.random() < 0.5) g.fx.fire(this.center(this._v).add(this._d.set((Math.random() - 0.5) * 1.5, 0.3, (Math.random() - 0.5) * 2)), 0.7);
    }
    // damage states: smoke, sparks, fire
    this.smokeT -= dt;
    if (this.smokeT <= 0) {
      const frac = this.hp / this.stats.hp;
      const p = this._v.set(this.pos.x, this.pos.y + this.ch + 0.4, this.pos.z).addScaledVector(this.forward(this._d), this.half.z * 0.55);
      if (!this.alive) {
        this.smokeT = 0.05;
        if (this.deadTime < 12) g.fx.fire(p, 1.3); else if (Math.random() < 0.4) g.fx.damageSmoke(p, true);
      } else if (frac < 0.25) { this.smokeT = 0.05; g.fx.fire(p, 0.7); g.fx.damageSmoke(p, true); if (Math.random() < 0.15) g.fx.sparks(p, 5); }
      else if (frac < 0.45) { this.smokeT = 0.08; g.fx.damageSmoke(p, true); if (Math.random() < 0.12) g.fx.sparks(p, 4); }
      else if (frac < 0.7) { this.smokeT = 0.12; g.fx.damageSmoke(p, false); }
      else this.smokeT = 0.2;
    }
    if (!this.alive) this.deadTime += dt;
    if (this.turboOn && this.alive) {
      const b = this._v.set(this.pos.x, this.pos.y + 0.45, this.pos.z).addScaledVector(this.forward(this._d), -this.half.z - 0.3);
      g.fx.add.spawn(b.x, b.y, b.z, -this._d.x * 6, 0.5, -this._d.z * 6, 0.18, 0.9, 0.2, [0.5, 1.8, 4, 1], [0.2, 0.4, 2, 0]);
    }
  }

  // ---------------- AI ----------------
  // States: roam (patrol the map), hunt (track & flank a target), retreat (go heal), plus missile dodging.
  think(dt) {
    const g = this.game, W = g.world, s = this.stats, D = g.diff;
    const ai = this.ai ||= { t: Math.random() * 0.2, state: 'roam', target: null, stuck: 0, rev: 0, revSteer: 1, burst: 1, burstOn: true,
      mcd: D.missileCd[0] + Math.random() * D.missileCd[1], los: false, goal: new THREE.Vector3(), hasGoal: false, path: null, pi: 0, pathT: 0,
      side: Math.random() < 0.5 ? -1 : 1, lastSeen: new THREE.Vector3(), lastSeenT: -99, roamT: 0, threat: null, dodgeT: 0, dodgeDir: 1, chaser: null, item: null };
    ai.t -= dt; ai.pathT -= dt; ai.roamT -= dt; ai.dodgeT -= dt;
    const me = this.center(this._w);
    if (ai.t <= 0) {
      ai.t = 0.16 + Math.random() * 0.08;
      // --- perception & target choice
      let best = null, bs = -Infinity, chaser = null, cd = 26;
      const fwd = this.forward(this._d);
      for (const c of g.cars) {
        if (c === this || !c.alive || c.ghostT > 0) continue;
        const dx = c.pos.x - this.pos.x, dz = c.pos.z - this.pos.z, d = Math.hypot(dx, dz);
        if (d < cd && (dx * fwd.x + dz * fwd.z) / (d || 1) < -0.8) { cd = d; chaser = c; }
        const recentHit = c === this.lastAttacker && g.time - (this.hitT || -99) < 6;
        const known = c === ai.target && g.time - ai.lastSeenT < 6;
        if (d > D.sight && !recentHit && !known) continue;
        const seen = d < 40 || recentHit || W.segmentClear(me, c.center(this._v));
        if (!seen && !known) continue;
        let score = -d;
        if (recentHit) score += 70;
        if (c === ai.target) score += 25;
        if (c.isPlayer) { score += D.playerBias; if (c !== ai.target && g.huntersOnPlayer >= D.maxHunters) score -= 400; }
        if (this.boss && c.isPlayer) score += 500;
        if (score > bs) { bs = score; best = c; }
      }
      ai.chaser = chaser;
      ai.target = best;
      ai.los = false;
      if (best) {
        ai.los = W.segmentClear(me, best.center(this._v));
        if (ai.los || best.pos.distanceTo(this.pos) < 40) { ai.lastSeen.copy(best.pos); ai.lastSeenT = g.time; }
      }
      // --- incoming missile?
      ai.threat = null;
      for (const m of g.weapons.missiles) {
        if (m.owner === this || m.target !== this) continue;
        const d = m.p.distanceTo(this.pos);
        if (d < 32 && Math.random() < D.dodge) { ai.threat = m; if (ai.dodgeT <= 0) { ai.dodgeT = 0.8; const rx = -Math.cos(this.heading), rz = Math.sin(this.heading); ai.dodgeDir = (m.dir.x * rx + m.dir.z * rz) > 0 ? -1 : 1; } }
      }
      // --- state machine
      const frac = this.hp / s.hp;
      const healthItems = g.pickups.items.filter(p => p.active && p.type === 'health' && !(ai.bad && ai.bad.get(p) > g.time));
      if (ai.state === 'retreat' && (frac > 0.75 || !healthItems.length)) ai.state = 'roam';
      if (frac < D.retreatAt && healthItems.length && !this.boss) ai.state = 'retreat';
      else if (ai.state !== 'retreat') ai.state = best ? 'hunt' : 'roam';
      // --- goal
      const prevGoal = this._v.copy(ai.goal);
      if (ai.state === 'retreat') {
        let bd = Infinity; for (const p of healthItems) { const d = Math.hypot(p.x - this.pos.x, p.z - this.pos.z) + Math.abs(p.y - this.pos.y) * 8; if (d < bd) { bd = d; ai.goal.set(p.x, p.y, p.z); ai.item = p; } }
      } else if (ai.state === 'hunt') {
        const t = best, d = t.pos.distanceTo(this.pos);
        if (ai.los && d < 75) {
          // flank: aim for a point beside/behind the target instead of straight at it
          const tf = t.forward(this._v), rx = -tf.z, rz = tf.x;
          const fl = d > 24 ? Math.min(18, d * 0.35) * D.flank : 0;
          ai.goal.set(t.pos.x + rx * fl * ai.side - tf.x * fl * 0.5 + t.vel.x * 0.6, t.pos.y, t.pos.z + rz * fl * ai.side - tf.z * fl * 0.5 + t.vel.z * 0.6);
          if (Math.random() < 0.01) ai.side *= -1;
        } else ai.goal.copy(ai.lastSeen);
        // detour for a nearby special / super pickup
        for (const p of g.pickups.items) if (p.active && (p.type === 'super' || (p.type !== 'health' && p.type !== 'ammo' && p.type !== 'turbo' && this.mines + this.fuel <= 0)) && Math.hypot(p.x - this.pos.x, p.z - this.pos.z) < (p.type === 'super' ? 70 : 30) && !(ai.bad && ai.bad.get(p) > g.time)) { ai.goal.set(p.x, p.y, p.z); ai.item = p; break; }
      } else {
        if (!ai.hasGoal || ai.roamT <= 0 || Math.hypot(ai.goal.x - this.pos.x, ai.goal.z - this.pos.z) < 14) {
          ai.roamT = 20 + Math.random() * 15;
          let item = null;
          if (Math.random() < 0.5) { let bd = 140; ai.item = null; for (const p of g.pickups.items) { if (!p.active || p.type === 'ammo' || (ai.bad && ai.bad.get(p) > g.time)) continue; const d = Math.hypot(p.x - this.pos.x, p.z - this.pos.z); if (d < bd && d > 10) { bd = d; item = p; } } }
          const R = W.routeSpots;
          if (!item && R?.length && Math.random() < 0.35) { const r = R[Math.floor(Math.random() * R.length)]; ai.goal.set(r.x, r.y, r.z); ai.item = null; }
          else if (item) { ai.goal.set(item.x, item.y, item.z); ai.item = item; }
          else if (Math.random() < D.hunt && g.player?.alive) ai.goal.set(g.player.pos.x + (Math.random() - 0.5) * 60, g.player.pos.y, g.player.pos.z + (Math.random() - 0.5) * 60); // drift towards the action
          else ai.goal.copy(W.randomWalkable());
          ai.hasGoal = true;
        }
      }
      // --- path planning (A* on the nav grid), replanned periodically or when the goal moves a lot
      const gd = Math.hypot(ai.goal.x - this.pos.x, ai.goal.z - this.pos.z);
      if (ai.pathT <= 0 || prevGoal.distanceTo(ai.goal) > 20 || !ai.path) {
        ai.pathT = 1.0 + Math.random() * 0.6;
        const direct = gd < 50 && Math.abs(ai.goal.y - this.pos.y) < 1.2 && W.segmentClear(me, this._v.set(ai.goal.x, ai.goal.y + 0.9, ai.goal.z));
        let path = direct ? [ai.goal.clone()] : W.findPath(this.pos, ai.goal);
        if (!path) { // unreachable: blacklist the pickup for a while / pick a new roam goal / fall back to street level
          if (ai.item) { (ai.bad ||= new Map()).set(ai.item, g.time + 15); ai.item = null; }
          ai.hasGoal = false; ai.roamT = 0;
          path = W.findPath(this.pos, this._v.set(ai.goal.x, 0, ai.goal.z)) || [ai.goal.clone()];
        }
        ai.path = path; ai.pi = 0;
      }
      // advance & smooth: skip to the furthest visible waypoint (up to 5 ahead)
      const P = ai.path;
      while (ai.pi < P.length - 1 && Math.hypot(P[ai.pi].x - this.pos.x, P[ai.pi].z - this.pos.z) < 7) ai.pi++;
      for (let j = Math.min(P.length - 1, ai.pi + 5); j > ai.pi; j--) {
        if (Math.abs(P[j].y - this.pos.y) < 1.5 && W.segmentClear(me, this._v.set(P[j].x, P[j].y + 0.9, P[j].z), 2)) { ai.pi = j; break; }
      }
    }
    const inp = this.input, t = ai.target;
    inp.mg = inp.missile = inp.turbo = inp.handbrake = inp.special = false;
    this.aimTarget = t;
    if (this.mode !== 'drive') { inp.throttle = 0; inp.steer = 0; return; }
    // --- steering
    const wp = ai.path ? ai.path[Math.min(ai.pi, ai.path.length - 1)] : ai.goal;
    const close = t && ai.state === 'hunt' && ai.los && t.pos.distanceTo(this.pos) < 24;
    const gx = close ? t.pos.x + t.vel.x * 0.4 : wp.x, gz = close ? t.pos.z + t.vel.z * 0.4 : wp.z;
    const dx = gx - this.pos.x, dz = gz - this.pos.z, dist = Math.hypot(dx, dz);
    const diff = wrap(Math.atan2(dx, dz) - this.heading);
    let steer = Math.max(-1, Math.min(1, -diff * 2.2));
    let throttle = Math.abs(diff) > 1.8 && dist < 30 ? 0.55 : 1;
    if (ai.state === 'roam') throttle *= 0.8;
    const sp = Math.abs(this.vfCached || 0), look = 5 + sp * 0.45, lim = this.pos.y + 0.75;
    const probe = (off, d) => W.heightAt(this.pos.x + Math.sin(this.heading + off) * d, this.pos.z + Math.cos(this.heading + off) * d, this.pos.y) > lim;
    const fC = probe(0, look), fL = probe(0.5, look * 0.8), fR = probe(-0.5, look * 0.8);
    if (fC) { steer = fL && !fR ? 1 : !fL && fR ? -1 : (diff > 0 ? -1 : 1); throttle = 0.7; }
    else { if (fL) steer += 0.6; if (fR) steer -= 0.6; }
    for (const m of g.weapons.mines) { if (!m.armed) continue; const mx = m.p.x - this.pos.x, mz = m.p.z - this.pos.z, md = Math.hypot(mx, mz); if (md < 12 && md > 0.1) { const a = wrap(Math.atan2(mx, mz) - this.heading); if (Math.abs(a) < 0.5) steer += a > 0 ? 0.8 : -0.8; } }
    if (ai.dodgeT > 0 && ai.threat) { steer = ai.dodgeDir; throttle = 1; inp.turbo = this.turbo > 0.15; inp.handbrake = ai.dodgeT > 0.55; }
    // side whiskers: keep off walls and container corners
    const wL = probe(1.1, 3.2), wR = probe(-1.1, 3.2);
    if (wL && !wR) steer -= 0.35; else if (wR && !wL) steer += 0.35;
    if (ai.rev > 0) { ai.rev -= dt; throttle = -1; steer = ai.revSteer; }
    else {
      if (sp < 2.2 && throttle > 0) ai.stuck += dt; else ai.stuck = Math.max(0, ai.stuck - dt * 2);
      // progress watchdog: barely moved in the last 6 s (wedged, or circling at a wall) counts as stuck too
      ai.wdT = (ai.wdT ?? 6) - dt;
      if (ai.wdT <= 0) { ai.wdT = 6; const moved = ai.wdP ? Math.hypot(this.pos.x - ai.wdP.x, this.pos.z - ai.wdP.z) : 99; ai.wdP = (ai.wdP || new THREE.Vector3()).copy(this.pos); if (moved < 8 && !(close)) { ai.stuck = 1; ai.unstuckN = (ai.unstuckN || 0) + 1; } }
      if (ai.stuck > 0.9) {
        ai.unstuckN = (ai.unstuckN || 0) + 1; ai.lastStuckT = g.time;
        ai.rev = 0.9 + Math.random() * 0.6; ai.revSteer = (ai.unstuckN % 2 ? 1 : -1) * (steer > 0 ? -1 : 1); ai.stuck = 0; ai.pathT = 0;
        if (ai.unstuckN >= 3) { // give up on this goal: blacklist the pickup and pick somewhere else
          if (ai.item) { (ai.bad ||= new Map()).set(ai.item, g.time + 20); ai.item = null; }
          ai.hasGoal = false; ai.roamT = 0;
        }
        if (ai.unstuckN >= 5) { // still wedged: quietly hop to the nearest open nav cell when the player can't see it
          const pl = g.player, far = !pl || pl.pos.distanceTo(this.pos) > 45 || !W.segmentClear(pl.center(this._v), me);
          if (far) { const n = W.navNode(this.pos.x + (Math.random() - 0.5) * 20, this.pos.z + (Math.random() - 0.5) * 20, this.pos.y); if (n >= 0) { const np = W.navPos(n); this.pos.set(np.x, W.floorAt(np.x, np.z, np.y + 0.5), np.z); this.vel.set(0, 0, 0); } }
          ai.unstuckN = 0; ai.path = null;
        }
      }
      if (g.time - (ai.lastStuckT ?? -99) > 15) ai.unstuckN = 0;
    }
    inp.throttle = throttle; inp.steer = Math.max(-1, Math.min(1, steer));
    if (!inp.turbo) inp.turbo = this.turbo > 0.4 && Math.abs(diff) < 0.2 && dist > 40 && (ai.state !== 'roam');
    if (!t) return;
    // --- combat
    const tdx = t.pos.x - this.pos.x, tdz = t.pos.z - this.pos.z, td = Math.hypot(tdx, tdz);
    const lead = td / 170;
    const aim = Math.abs(wrap(Math.atan2(tdx + t.vel.x * lead, tdz + t.vel.z * lead) - this.heading));
    ai.burst -= dt;
    if (ai.burst <= 0) { ai.burstOn = !ai.burstOn; ai.burst = ai.burstOn ? D.burst[0] + Math.random() * D.burst[1] : D.pause[0] + Math.random() * D.pause[1]; }
    const canShoot = g.time > D.grace && ai.los;
    inp.mg = canShoot && td < D.mgRange && aim < D.aimCone && ai.burstOn;
    ai.mcd -= dt;
    if (ai.mcd <= 0 && canShoot && td < 95 && td > 8 && aim < 0.5 && g.time > D.grace + 3) { inp.missile = true; ai.mcd = (D.missileCd[0] + Math.random() * D.missileCd[1]) * (this.boss ? 0.45 : 1); }
    if (this.drv && this.spCharge >= 1 && g.time > D.grace + 4) {
      const id = this.drv.special.id;
      const use = id === 'scythe' ? td < 8 : id === 'widow' ? !!ai.chaser || (td < 20 && aim > 2) : id === 'ghost' ? (!!ai.threat || this.hp / s.hp < 0.4) :
        id === 'rites' ? (td < 35 && aim < 0.25 && ai.los) : id === 'mortar' ? (td > 25 && td < 100) : false;
      if (use) { this.special = 'drv'; inp.special = true; this.prevSpecial = false; return; }
    }
    if (this.supers > 0 && canShoot && td < 110 && aim < 0.4) { this.special = 'super'; inp.special = true; }
    else if (this.fuel > 0 && td < 13 && aim < 0.35 && ai.los) { this.special = 'flame'; inp.special = true; }
    else if (this.mines > 0 && ai.chaser && g.time > 5) { this.special = 'mine'; inp.special = Math.random() < 0.06; }
  }

  setGhost(on) {
    if (this._ghost === on) return; this._ghost = on;
    for (const m of this.model.mats) { m.transparent = on || !!m.userData.wasT; if (m.userData.op0 === undefined) { m.userData.op0 = m.opacity; m.userData.wasT = m.transparent && !on; } m.opacity = on ? 0.18 : m.userData.op0; m.depthWrite = !on; }
    this.glow.visible = !on && this.alive;
  }
  dispose() { this.game.scene.remove(this.group); }
}
