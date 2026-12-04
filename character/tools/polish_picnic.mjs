// Polish the exported picnic scene for the web: `node polish_picnic.mjs in.glb out.glb`
// - colours the grass (it exports with no colour or texture, so it rendered white) with a
//   dark-root → sunlit-tip gradient
// - simplifies the over-dense terrain (≈90% of all triangles) to a light mesh
// - gives the waterfall a streaked foam texture and the pool a calmer water colour
// - caps textures at 1024 px, WebP, and meshopt-compresses geometry
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplifyPrimitive, textureCompress, meshopt } from '@gltf-transform/functions';
import sharp from 'sharp';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const [input, output] = process.argv.slice(2);
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder,
  'meshopt.encoder': MeshoptEncoder,
});
const doc = await io.read(input);
const root = doc.getRoot();
const mat = (name) => root.listMaterials().find((m) => m.getName().trim() === name);
const prims = (m) => root.listMeshes().flatMap((me) => me.listPrimitives()).filter((p) => p.getMaterial() === m);
const tris = () => root.listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + (p.getIndices()?.getCount() ?? 0) / 3, 0);
const before = tris();

// ---- dequantize positions we edit (quantized ints can't take float colours / simplification cleanly)
function floatAttr(prim, semantic) {
  const a = prim.getAttribute(semantic);
  if (!a) return null;
  const n = a.getCount();
  const size = a.getElementSize();
  const out = new Float32Array(n * size);
  const el = [];
  for (let i = 0; i < n; i++) {
    a.getElement(i, el);
    for (let k = 0; k < size; k++) out[i * size + k] = el[k];
  }
  return out;
}

// ---- 1. grass: green gradient by height via vertex colours
const grass = mat('Grass');
if (grass) {
  grass.setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(0.88).setMetallicFactor(0).setDoubleSided(true);
  for (const p of prims(grass)) {
    const pos = floatAttr(p, 'POSITION');
    const n = pos.length / 3;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < n; i++) { lo = Math.min(lo, pos[i * 3 + 1]); hi = Math.max(hi, pos[i * 3 + 1]); }
    const root_ = [0.05, 0.13, 0.02], tip = [0.36, 0.62, 0.12]; // linear-space greens
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const t = hi > lo ? (pos[i * 3 + 1] - lo) / (hi - lo) : 1;
      const s = Math.pow(t, 0.7);
      const jitter = 0.9 + 0.2 * Math.abs(Math.sin(i * 12.9898) * 43758.5453 % 1);
      for (let k = 0; k < 3; k++) col[i * 3 + k] = (root_[k] + (tip[k] - root_[k]) * s) * jitter;
    }
    const acc = doc.createAccessor().setType('VEC3').setArray(col).setBuffer(root.listBuffers()[0]);
    p.setAttribute('COLOR_0', acc);
  }
}

// ---- 2. terrain: weld + simplify (it is a dense displaced plane), keep it a touch greener
const terrain = mat('Terrain');
if (terrain) {
  terrain.setBaseColorFactor([0.78, 0.9, 0.62, 1]).setRoughnessFactor(0.95).setMetallicFactor(0);
  for (const p of prims(terrain)) {
    simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: 0.08, error: 0.004, lockBorder: true });
  }
}

// ---- 3. waterfall foam texture (vertical streaks with soft alpha) + calmer pool
async function streakTexture() {
  const W = 256, H = 512;
  const px = Buffer.alloc(W * H * 4);
  const cols = Array.from({ length: W }, (_, x) => 0.55 + 0.45 * Math.abs(Math.sin(x * 0.37) * Math.sin(x * 0.113 + 1.7)));
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const streak = cols[x] * (0.75 + 0.25 * Math.sin(y * 0.045 + x * 0.9));
      const foamBottom = Math.max(0, (y / H - 0.78) / 0.22); // whiter mist where it hits the pool
      const v = Math.min(1, streak * 0.85 + foamBottom * 0.6);
      const i = (y * W + x) * 4;
      px[i] = Math.round(205 + 50 * v);
      px[i + 1] = Math.round(222 + 33 * v);
      px[i + 2] = Math.round(235 + 20 * v);
      px[i + 3] = Math.round(255 * (0.35 + 0.6 * v));
    }
  }
  return sharp(px, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer();
}
const fall = mat('WaterFall');
if (fall) {
  const tex = doc.createTexture('WaterfallStreaks').setImage(await streakTexture()).setMimeType('image/png');
  fall.setBaseColorTexture(tex).setBaseColorFactor([1, 1, 1, 0.92]).setAlphaMode('BLEND').setRoughnessFactor(0.3)
    .setEmissiveFactor([0.18, 0.2, 0.22]);
  // planar UVs if the sheet has none (projected on its widest two axes)
  for (const p of prims(fall)) {
    if (p.getAttribute('TEXCOORD_0')) continue;
    const pos = floatAttr(p, 'POSITION');
    const n = pos.length / 3;
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], pos[i * 3 + k]); max[k] = Math.max(max[k], pos[i * 3 + k]); }
    const horiz = max[0] - min[0] >= max[2] - min[2] ? 0 : 2;
    const uv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      uv[i * 2] = (pos[i * 3 + horiz] - min[horiz]) / (max[horiz] - min[horiz] || 1);
      uv[i * 2 + 1] = 1 - (pos[i * 3 + 1] - min[1]) / (max[1] - min[1] || 1);
    }
    p.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(uv).setBuffer(root.listBuffers()[0]));
  }
}
const water = mat('Water');
if (water) water.setBaseColorFactor([0.1, 0.17, 0.17, 0.9]).setAlphaMode('BLEND').setRoughnessFactor(0.12).setMetallicFactor(0.35);

await doc.transform(
  dedup(),
  prune({ keepAttributes: true }),
  // detail maps (normal / roughness / displacement) matter less at this viewing distance
  textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 72, resize: [512, 512], slots: /^(?!baseColorTexture).*/ }),
  textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 80, resize: [1024, 1024], slots: /^baseColorTexture$/ }),
  meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
);
await io.write(output, doc);
console.log(`triangles ${Math.round(before)} -> ${Math.round(tris())}`);
