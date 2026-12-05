// `node optimize_bunny.mjs in.glb out.glb` — make the web copy of the bunny small enough to load in a blink.
// Run it on the output of slim_bunny.mjs. It keeps only the blue bunny (the site never shows the pink one),
// turns the 2048 px skin textures into 1024 px WebP (the bunny fills at most half the screen), and
// meshopt-compresses geometry, morph targets and animation keys. three.js needs `loader.setMeshoptDecoder`.
// Then run erase_bunny_mouth.mjs on the result (the site draws its own moving mouth).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, textureCompress } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const [input, output] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(input);
const root = doc.getRoot();

// Drop the pink bunny: its nodes start with "bunny2" / "B2_", its clips with "B2_".
const pink = (name) => name.startsWith('bunny2') || name.startsWith('B2_');
let dropped = 0;
for (const scene of root.listScenes()) {
  for (const node of scene.listChildren()) {
    if (pink(node.getName())) {
      node.traverse((n) => n.dispose());
      dropped++;
    }
  }
}
for (const anim of root.listAnimations()) if (pink(anim.getName())) anim.dispose();

await MeshoptEncoder.ready;
await doc.transform(
  prune(),
  dedup(),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 88 }),
  meshopt({ encoder: MeshoptEncoder, level: 'high' }),
);
await io.write(output, doc);
console.log(`dropped ${dropped} pink nodes, ${root.listAnimations().length} clips kept -> ${output}`);
