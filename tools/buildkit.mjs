// Bundle selected Kenney CC0 models into two GLBs: kit-city.glb (meshopt-compressed) and kit-cars.glb.
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { mergeDocuments, dedup, prune, meshopt, reorder, unpartition, simplify, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import fs from 'fs';
await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const A = '/workspace/assets-v5/', G = p => `${A}${p}/Models/GLB format/`;
const L = (p, names) => names.map(n => [p, n]);
const letters = s => s.split('');
const SIMP = +(process.env.SIMP || 0.5);
const CITY = [
  ...L('city-kit-commercial', letters('abcdefghijklmn').map(c => 'building-' + c)).map(e => [...e, SIMP]),
  ...L('city-kit-commercial', letters('abcde').map(c => 'building-skyscraper-' + c)).map(e => [...e, SIMP]),
  ...L('city-kit-commercial', letters('abcdefghijklmn').map(c => 'low-detail-building-' + c).concat(['low-detail-building-wide-a', 'low-detail-building-wide-b', 'detail-awning-wide'])),
  ...L('city-kit-industrial', ['building-a', 'building-b', 'building-c', 'building-d', 'building-e', 'building-f', 'building-g', 'building-h', 'building-i', 'building-j', 'building-k', 'building-l', 'building-m', 'building-n', 'building-o', 'building-p', 'building-q', 'building-r', 'building-s', 'building-t', 'chimney-large', 'chimney-medium', 'detail-tank', 'detail-tank-large', 'water-tower']),
  ...L('city-kit-roads', ['light-curved', 'light-square-double', 'construction-barrier', 'construction-cone', 'construction-fence', 'construction-light', 'dumpster', 'sign-highway', 'sign-highway-wide', 'traffic-light', 'electricity-pole', 'road-sign-warning', 'road-sign-stop', 'bridge-pillar-wide']),
  ...L('survival-kit', ['barrel', 'barrel-open', 'box-large', 'box', 'fence-fortified', 'fence', 'metal-panel-screws', 'structure-metal-wall', 'resource-planks', 'rock-a', 'rock-c']),
];
const CARS = L('car-kit', ['race-future', 'sedan-sports', 'suv', 'truck', 'police', 'van', 'taxi', 'delivery', 'hatchback-sports', 'garbage-truck', 'sedan', 'suv-luxury', 'firetruck', 'ambulance', 'truck-flat', 'delivery-flat', 'tractor-shovel', 'cone', 'box', 'debris-door', 'debris-bumper', 'debris-plate-a', 'debris-spoiler-a', 'debris-tire', 'debris-drivetrain', 'wheel-truck']);
async function bundle(list, out, compress, simp = 0) {
  const doc = new Document(); doc.createBuffer(); const scene = doc.createScene('kit');
  for (const [p, n, sr] of list) {
    const src = await io.read(G(p) + n + '.glb');
    if (sr) await src.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: sr, error: 0.004, lockBorder: false }));
    const pk = p.replace('city-kit-', '').replace('-kit', '');
    for (const m of src.getRoot().listMaterials()) m.setName(pk + ':' + m.getName());
    const map = mergeDocuments(doc, src);
    const sc = map.get(src.getRoot().listScenes()[0]);
    const holder = doc.createNode(`${p.replace('city-kit-', '').replace('-kit', '')}__${n}`);
    for (const c of sc.listChildren()) { sc.removeChild(c); holder.addChild(c); }
    sc.dispose(); scene.addChild(holder);
  }
  doc.getRoot().setDefaultScene(scene);
  // tag textures with their pack (materials named "colormap" in every pack)
  await doc.transform(unpartition(), dedup(), prune(), ...(simp ? [weld(), simplify({ simplifier: MeshoptSimplifier, ratio: simp, error: 0.25, lockBorder: false })] : []), ...(compress ? [reorder({ encoder: MeshoptEncoder }), meshopt({ encoder: MeshoptEncoder, level: 'medium' })] : []));
  await io.write(out, doc);
  console.log(out, (fs.statSync(out).size / 1024).toFixed(0) + ' KB', 'mats', doc.getRoot().listMaterials().map(m => m.getName()).join(' '), 'tex', doc.getRoot().listTextures().length);
}
const dst = '/workspace/car-combat/game/assets/models/';
await bundle(CITY, dst + 'kit-city.glb', true);
await bundle(CARS, dst + 'kit-cars.glb', false);
await bundle(L('car-kit', ['sedan', 'hatchback-sports', 'taxi', 'police', 'van', 'suv', 'sedan-sports', 'delivery', 'suv-luxury']), dst + 'kit-wrecks.glb', true, 0.05);
