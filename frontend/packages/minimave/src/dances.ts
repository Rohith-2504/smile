/**
 * Motion-capture dances retargeted onto Mini Mave at load (PoseRig.retarget).
 *
 * Each entry points at GLBs made by character/scripts/convert_mocap.py (skeleton + animation only) in
 * public/assets/character/matt/mocap/. A missing file is skipped, so an entry can be registered before its
 * asset arrives. Only legitimately licensed motion belongs here — record the source and licence.
 */
export interface MocapDance {
  id: string;
  label: string;
  /** animated skeleton (GLB) */
  file: string;
  /** rest/T-pose of the same skeleton (GLB), when the animation's first frame is not the rest pose */
  rest?: string;
  /** seconds to use from the source (defaults: whole clip) */
  start?: number;
  end?: number;
  /** remove horizontal travel (default true) */
  inPlace?: boolean;
  credit: string;
  /** set true once the converted GLBs are in public/assets/character/matt/mocap/ (no requests otherwise) */
  enabled: boolean;
}

export const MOCAP_DANCES: MocapDance[] = [
  {
    id: "dance_shy_mocap",
    label: "Shy dancing (motion capture)",
    file: "mocap/shy_dancing_1.glb",
    rest: "mocap/shy_dancing_1_tpose.glb",
    credit: "“dance: Shy Dancing 1” by MocapDancer (A&M Mocap), free on Fab — Fab Standard License; not for AI training/generation.",
    enabled: false, // waiting for the owner's Fab download (needs their Epic sign-in + EULA)
  },
];
