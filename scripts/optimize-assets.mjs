// Optimises the Blender exports in assets-src/ into public/assets/models/ (run after tools/blender/*.py).
import { mkdirSync, statSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, prune, quantize, reorder, resample, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
mkdirSync('public/assets/models', { recursive: true });

await Promise.all(['characters', 'kit'].map(async name => {
  const src = `assets-src/${name}.glb`, out = `public/assets/models/${name}.glb`;
  const doc = await io.read(src);
  // Positions stay float: quantising them would give every costume part its own scale and break merging.
  await doc.transform(dedup({ propertyTypes: ['Accessor'] }) /* materials differ only by name, which the game needs */, resample(), weld(), prune({ keepLeaves: true, keepAttributes: true }),
    reorder({ encoder: MeshoptEncoder }), quantize({ pattern: /^(NORMAL|WEIGHTS_0)$/ }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(out, doc);
  console.log(name, statSync(src).size >> 10, 'KB ->', statSync(out).size >> 10, 'KB');
}));
