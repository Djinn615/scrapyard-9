import * as THREE from 'three';
// Kenney CC0 model kit (assets/models/kit-city.glb): baked per-model geometries for static batching,
// plus grimy night-time materials derived from each pack's colormap.
const KEEP = ['position', 'normal', 'uv'];
function toFloat(g) {
  const out = new THREE.BufferGeometry();
  for (const k of KEEP) {
    const a = g.attributes[k]; if (!a) continue;
    const n = a.itemSize, arr = new Float32Array(a.count * n);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < n; c++) arr[i * n + c] = a.getComponent(i, c);
    out.setAttribute(k, new THREE.BufferAttribute(arr, n));
  }
  if (g.index) out.setIndex(Array.from(g.index.array));
  return out;
}
// desaturate + darken a colormap with deterministic TM:Black rainwater soot streaks, rust staining & rich window variety
function grime(tex, { mul = 0.6, sat = 0.55, windows = false } = {}) {
  const img = tex.image, cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
  const cx = cv.getContext('2d'); cx.drawImage(img, 0, 0);
  const w = cv.width, h = cv.height;
  const id = cx.getImageData(0, 0, w, h), a = id.data;
  const mk = windows ? new Uint8ClampedArray(a.length) : null;
  const cell = Math.max(4, w >> 6); // coarse pixel grid (8px on 512x512) for deterministic per-window variation
  for (let i = 0; i < a.length; i += 4) {
    const p = i >> 2, px = p % w, py = (p / w) | 0;
    const r = a[i], g = a[i + 1], b = a[i + 2], l = 0.3 * r + 0.59 * g + 0.11 * b;
    let isWin = false;
    if (mk) {
      if (b - r > 55 && g > r && b > 150) {
        isWin = true;
        const gx = (px / cell) | 0, gy = (py / cell) | 0;
        let hv = Math.imul((gx * 374761393 + gy * 668265263) | 0, 1274126177);
        hv = (hv ^ (hv >>> 13)) >>> 0;
        const n1 = (hv & 0xffff) / 65535;
        const n2 = ((hv >>> 16) & 0xffff) / 65535;
        // 15% dark/broken/boarded windows for gritty decay, varied warm/amber/cool/rare crimson lit offices
        if (n1 < 0.15) {
          mk[i] = mk[i + 1] = mk[i + 2] = 0;
        } else {
          const br = n1 < 0.36 ? (0.24 + (n1 - 0.15) * 1.4) : (0.56 + (n1 - 0.36) / 0.64 * 0.44);
          const v = br * 255;
          if (n2 > 0.90) { // rare eerie crimson/neon-pink window accent
            mk[i] = Math.min(255, v * 1.15); mk[i + 1] = Math.min(255, v * 0.32); mk[i + 2] = Math.min(255, v * 0.55);
          } else {
            mk[i] = Math.min(255, v * (0.94 + n2 * 0.14));
            mk[i + 1] = Math.min(255, v * (0.95 + n2 * 0.06));
            mk[i + 2] = Math.min(255, v * (1.06 - n2 * 0.18));
          }
        }
      } else {
        mk[i] = mk[i + 1] = mk[i + 2] = 0;
      }
      mk[i + 3] = 255;
    }
    // Deterministic vertical rainwater soot streaks + horizontal seam-band grime + rust patina on non-window surfaces
    let sHash = Math.imul(((px >> 1) * 1597334677) | 0, 2246822519);
    sHash = ((sHash ^ (sHash >>> 15)) >>> 0) / 4294967295;
    let bHash = Math.imul(((px >> 2) * 3266489917 + (py >> 2) * 668265263) | 0, 1274126177);
    bHash = ((bHash ^ (bHash >>> 13)) >>> 0) / 4294967295;
    const seamPeriod = Math.max(16, h >> 4); // horizontal floor/trim seam band spacing (32px on 512px atlas)
    const seamPos = (py % seamPeriod) / seamPeriod; // 0 right beneath seam -> 1 near next seam
    const seamShadow = (!isWin && windows && seamPos < 0.22) ? (0.74 + 0.26 * (seamPos / 0.22)) : 1.0;
    const streakThresh = windows ? 0.60 : 0.68;
    const streak = (!isWin && sHash > streakThresh)
      ? ((windows ? 0.66 : 0.76) + (windows ? 0.34 : 0.24) * (1 - (sHash - streakThresh) / (1 - streakThresh)) * (0.28 + 0.72 * seamPos))
      : 1.0;
    const grit = isWin ? 1.0 : (0.85 + 0.23 * bHash) * streak * seamShadow;
    const rust = (!isWin && bHash > 0.78 && windows) ? (bHash - 0.78) * 1.75 : 0;
    const cr = (l + (r - l) * sat) * mul * grit;
    const cg = (l + (g - l) * sat) * mul * grit;
    const cb = (l + (b - l) * sat) * mul * 1.03 * grit;
    a[i] = Math.min(255, cr * (1 - rust) + 72 * rust);
    a[i + 1] = Math.min(255, cg * (1 - rust) + 36 * rust);
    a[i + 2] = Math.min(255, cb * (1 - rust) + 22 * rust);
  }
  cx.putImageData(id, 0, 0);
  const mkTex = (c) => { const t = new THREE.CanvasTexture(c); t.flipY = tex.flipY; t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; return t; };
  const map = mkTex(cv); let emis = null;
  if (mk) { const c2 = document.createElement('canvas'); c2.width = w; c2.height = h; c2.getContext('2d').putImageData(new ImageData(mk, w, h), 0, 0); emis = mkTex(c2); }
  return { map, emis };
}
export class Kit {
  constructor(gltfScene, opts = {}) {
    this.models = new Map(); this.byName = new Map(); this.mats = {};
    const srcMats = new Map();
    gltfScene.updateMatrixWorld(true);
    for (const holder of gltfScene.children) {
      const inv = new THREE.Matrix4().copy(holder.matrixWorld).invert(), parts = new Map();
      holder.traverse(o => {
        if (!o.isMesh) return;
        const key = o.material.name.split(':')[0];
        srcMats.set(key, o.material);
        const g = toFloat(o.geometry); g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
        (parts.get(key) || parts.set(key, []).get(key)).push(g);
      });
      const box = new THREE.Box3();
      for (const list of parts.values()) for (const g of list) { g.computeBoundingBox(); box.union(g.boundingBox); }
      const M = { parts, box, size: box.getSize(new THREE.Vector3()) }, short = holder.name.split('__')[1];
      this.models.set(holder.name, M); if (!this.byName.has(short)) this.byName.set(short, M);
    }
    // materials: buildings get warm (''), cool ('B'), fogged skyline ('F'), and sodium-crimson ('R') variants; props just grime
    for (const [key, m] of srcMats) {
      const isBld = key === 'commercial' || key === 'industrial';
      const { map, emis } = grime(m.map, { mul: isBld ? 0.62 : 0.72, sat: isBld ? 0.5 : 0.7, windows: isBld, ...(opts[key] || {}) });
      const base = isBld
        ? { map, roughness: 0.78, metalness: 0.16 }
        : { map, roughness: 0.82, metalness: 0.12 };
      this.mats['k_' + key] = new THREE.MeshStandardMaterial(isBld ? { ...base, emissive: new THREE.Color(1.0, 0.64, 0.34), emissiveMap: emis, emissiveIntensity: 1.15 } : base);
      if (isBld) this.mats['k_' + key + 'B'] = new THREE.MeshStandardMaterial({ ...base, roughness: 0.74, metalness: 0.20, emissive: new THREE.Color(0.38, 0.78, 1.0), emissiveMap: emis, emissiveIntensity: 1.0 });
      if (isBld) this.mats['k_' + key + 'F'] = new THREE.MeshStandardMaterial({ ...base, color: 0x2a2830, emissive: new THREE.Color(1.0, 0.64, 0.36), emissiveMap: emis, emissiveIntensity: 1.05, fog: true });
      if (isBld) this.mats['k_' + key + 'R'] = new THREE.MeshStandardMaterial({ ...base, roughness: 0.80, metalness: 0.15, color: 0xd6c2bc, emissive: new THREE.Color(1.0, 0.16, 0.07), emissiveMap: emis, emissiveIntensity: 1.15 });
    }
  }
  find(name, pack) { return pack ? this.models.get(pack + '__' + name) : this.byName.get(name); }
  has(name, pack) { return !!this.find(name, pack); }
  size(name, pack) { return this.find(name, pack)?.size; }
  sizeOf(pack, name) { return this.find(name, pack)?.size; }
  // geometries of model `name` transformed so its footprint box maps to (w,h,d) centred at (x,y,z) bottom
  place(name, x, y, z, rot, w, h, d, variant = '', pack = null) {
    const M = this.find(name, pack); if (!M) return [];
    const { box, size } = M, out = [];
    const c = box.getCenter(new THREE.Vector3());
    const m4 = new THREE.Matrix4().makeRotationY(rot).setPosition(x, y, z)
      .multiply(new THREE.Matrix4().makeScale(w / size.x, h / size.y, d / size.z))
      .multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z));
    for (const [key, list] of M.parts) for (const g of list) {
      const gg = g.clone().applyMatrix4(m4);
      out.push([gg, 'k_' + key + ((key === 'commercial' || key === 'industrial') ? variant : '')]);
    }
    return out;
  }
}
