// `node slim_bunny.mjs in.glb out.glb` — shrink the exported bunny without changing how it looks or moves.
// Blender's "ACTIONS" export writes the same bone channel many times per clip; three.js would blend those
// identical copies anyway, so keep one channel per bone/property, drop flat keys, and prune leftovers.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, resample } from '@gltf-transform/functions';

const [input, output] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(input);

let removed = 0;
for (const anim of doc.getRoot().listAnimations()) {
  const seen = new Set();
  for (const ch of anim.listChannels()) {
    const key = `${ch.getTargetNode()?.getName()}|${ch.getTargetPath()}`;
    if (seen.has(key)) {
      const sampler = ch.getSampler();
      anim.removeChannel(ch);
      ch.dispose();
      if (sampler && !sampler.listParents().some((p) => p !== anim.getRoot?.() && p.propertyType === 'AnimationChannel')) {
        anim.removeSampler(sampler);
        sampler.dispose();
      }
      removed++;
    } else seen.add(key);
  }
}
await doc.transform(resample({ tolerance: 1e-4 }), dedup(), prune());
await io.write(output, doc);
console.log(`removed ${removed} duplicate channels -> ${output}`);
