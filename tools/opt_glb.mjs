// Optimize & meshopt-compress a Blender-exported GLB for SCRAPYARD 9.
// Usage: node opt_glb.mjs <in.glb> <out.glb> [--weld] [--simp <ratio>]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, reorder, meshopt, weld, simplify } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import fs from 'fs';

await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;

const args = process.argv.slice(2);
const src = args[0], dst = args[1];
const doWeld = args.includes('--weld');
const simpIdx = args.indexOf('--simp');
const simpRatio = simpIdx >= 0 ? +args[simpIdx + 1] : 0;

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

const doc = await io.read(src);
const ops = [dedup(), prune()];
if (doWeld) ops.push(weld());
if (simpRatio > 0 && simpRatio < 1) {
  ops.push(simplify({ simplifier: MeshoptSimplifier, ratio: simpRatio, error: 0.005, lockBorder: false }));
}
ops.push(reorder({ encoder: MeshoptEncoder }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await doc.transform(...ops);
await io.write(dst, doc);

const inKB = (fs.statSync(src).size / 1024).toFixed(0);
const outKB = (fs.statSync(dst).size / 1024).toFixed(0);
console.log(`opt_glb: ${src} (${inKB} KB) -> ${dst} (${outKB} KB)`);
