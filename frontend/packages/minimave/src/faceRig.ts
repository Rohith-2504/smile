/** Assembles the sculpted head: skinned skin mesh (head + neck) plus face parts riding on the Head bone. */
import { BufferAttribute, SkinnedMesh, Vector3, type Mesh, type Object3D } from "three";
import { JOINT, type Rig } from "./core";
import { HC, SurfaceProbe, buildBrows, buildEyes, buildHeadGeometry, buildTeeth, faceMorphs, skinMaterial, withMorphs } from "./head";
import { sstep } from "./sdf";
import { buildBeard, buildGlasses, buildHair } from "./hair2";

export interface FaceBuild {
  head: SkinnedMesh;
  /** Meshes parented to the Head bone (eyes, lids, brows, teeth, later hair/beard/glasses). */
  attached: Mesh[];
  probe: SurfaceProbe;
}

export function buildFace(rig: Rig): FaceBuild {
  const hb = buildHeadGeometry();
  const g = hb.geometry;
  const pos = g.getAttribute("position");
  const n = pos.count;
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  const iHead = rig.index["Head"], iNeck = rig.index["Neck"], iChest = rig.index["Spine2"];
  for (let i = 0; i < n; i++) {
    const y = pos.getY(i);
    const wHead = sstep(1.425, 1.47, y);
    const wChest = 1 - sstep(1.35, 1.395, y);
    const wNeck = Math.max(0, 1 - wHead - wChest);
    si.set([iHead, iNeck, iChest, 0], i * 4);
    sw.set([wHead, wNeck, wChest, 0], i * 4);
  }
  g.setAttribute("skinIndex", new BufferAttribute(si, 4));
  g.setAttribute("skinWeight", new BufferAttribute(sw, 4));
  const morphs = faceMorphs(g);
  const head = withMorphs(new SkinnedMesh(g, skinMaterial()), morphs);
  head.name = "head";
  head.bind(rig.skeleton, rig.root.matrixWorld.clone().identity());
  head.frustumCulled = false;
  head.castShadow = true;

  const probe = new SurfaceProbe(hb.raycastMesh);
  const { eyes, lids } = buildEyes();
  const sunglasses = buildGlasses(probe, true);
  const attached: Mesh[] = [eyes, lids, buildBrows(probe), buildTeeth(), buildHair(hb.field, probe), buildBeard(hb.field, probe), buildGlasses(probe), sunglasses];
  attachToBone(attached, rig, "Head");
  return { head, attached, probe };
}

/** Geometry is authored in world bind space; move it into the bone's local frame and parent it. */
export function attachToBone(meshes: Object3D[], rig: Rig, bone: string) {
  const b = rig.bones[bone];
  const w = JOINT[bone].pos;
  for (const m of meshes) {
    const mm = m as Mesh;
    mm.geometry.translate(-w.x, -w.y, -w.z);
    const ma = mm.geometry.morphAttributes.position;
    if (ma) for (const a of ma) for (let i = 0; i < a.count; i++) a.setXYZ(i, a.getX(i) - w.x, a.getY(i) - w.y, a.getZ(i) - w.z);
    mm.frustumCulled = false;
    b.add(mm);
  }
}

export { HC, Vector3 };
