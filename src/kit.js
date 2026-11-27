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
// desaturate + darken a colormap; optionally return a mask of the window texels for emissive glow
function grime(tex, { mul = 0.6, sat = 0.55, windows = false } = {}) {
  const img = tex.image, cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
  const cx = cv.getContext('2d'); cx.drawImage(img, 0, 0);
  const id = cx.getImageData(0, 0, cv.width, cv.height), a = id.data;
  const mk = windows ? new Uint8ClampedArray(a.length) : null;
  for (let i = 0; i < a.length; i += 4) {
    const r = a[i], g = a[i + 1], b = a[i + 2], l = 0.3 * r + 0.59 * g + 0.11 * b;
    if (mk) { const w = b - r > 55 && g > r && b > 150; mk[i] = mk[i + 1] = mk[i + 2] = w ? 255 : 0; mk[i + 3] = 255; }
    a[i] = (l + (r - l) * sat) * mul; a[i + 1] = (l + (g - l) * sat) * mul; a[i + 2] = (l + (b - l) * sat) * mul * 1.04;
  }
  cx.putImageData(id, 0, 0);
  const mkTex = (c) => { const t = new THREE.CanvasTexture(c); t.flipY = tex.flipY; t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; return t; };
  const map = mkTex(cv); let emis = null;
  if (mk) { const c2 = document.createElement('canvas'); c2.width = cv.width; c2.height = cv.height; c2.getContext('2d').putImageData(new ImageData(mk, cv.width, cv.height), 0, 0); emis = mkTex(c2); }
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
    // materials: buildings get two window-glow variants (warm lit / cold dim), props just grime
    for (const [key, m] of srcMats) {
      const isBld = key === 'commercial' || key === 'industrial';
      const { map, emis } = grime(m.map, { mul: isBld ? 0.62 : 0.72, sat: isBld ? 0.5 : 0.7, windows: isBld, ...(opts[key] || {}) });
      const base = { map, roughness: 0.82, metalness: 0.12 };
      this.mats['k_' + key] = new THREE.MeshStandardMaterial(isBld ? { ...base, emissive: new THREE.Color(1.0, 0.62, 0.32), emissiveMap: emis, emissiveIntensity: 1.1 } : base);
      if (isBld) this.mats['k_' + key + 'B'] = new THREE.MeshStandardMaterial({ ...base, emissive: new THREE.Color(0.35, 0.75, 1.0), emissiveMap: emis, emissiveIntensity: 0.55 });
      if (isBld) this.mats['k_' + key + 'F'] = new THREE.MeshStandardMaterial({ ...base, color: 0x2a2830, emissive: new THREE.Color(1.0, 0.62, 0.35), emissiveMap: emis, emissiveIntensity: 1.0, fog: false });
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
