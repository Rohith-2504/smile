/**
 * Motion-capture name mapping onto Mini Mave's contract bone names.
 * Supports:
 *  - Mixamo / MotionBuilder / HumanIK (`mixamorig:LeftArm`, `LeftArm`)
 *  - Unreal Engine mannequin (`upperarm_l`, `thigh_r`, `index_01_l`)
 *  - Microsoft Rocketbox / 3ds Max Biped (`Bip01 Pelvis`, `Bip01_L_UpperArm`, `Bip01 L Finger01`)
 *  - Quaternius / Blender Rigify (`DEF-hips`, `DEF-upper_arm.L`, `DEF-f_index.01.L`)
 */
const UE: Record<string, string> = {
  pelvis: "Hips", spine_01: "Spine", spine_02: "Spine1", spine_03: "Spine2", neck_01: "Neck", head: "Head",
  clavicle_l: "LeftShoulder", upperarm_l: "LeftArm", lowerarm_l: "LeftForeArm", hand_l: "LeftHand",
  clavicle_r: "RightShoulder", upperarm_r: "RightArm", lowerarm_r: "RightForeArm", hand_r: "RightHand",
  thigh_l: "LeftUpLeg", calf_l: "LeftLeg", foot_l: "LeftFoot", ball_l: "LeftToeBase",
  thigh_r: "RightUpLeg", calf_r: "RightLeg", foot_r: "RightFoot", ball_r: "RightToeBase",
};
const UE_FINGER: Record<string, string> = { thumb: "Thumb", index: "Index", middle: "Middle", ring: "Ring", pinky: "Pinky" };
const BIP_FINGER: Record<string, string> = { "0": "Thumb", "1": "Index", "2": "Middle", "3": "Ring", "4": "Pinky" };
const BIP_TORSO: Record<string, string> = { Pelvis: "Hips", Spine: "Spine", Spine1: "Spine1", Spine2: "Spine2", Neck: "Neck", Head: "Head" };
const BIP_LIMB: Record<string, string> = {
  Clavicle: "Shoulder",
  UpperArm: "Arm",
  Forearm: "ForeArm",
  Hand: "Hand",
  Thigh: "UpLeg",
  Calf: "Leg",
  Foot: "Foot",
  Toe0: "ToeBase",
};
const RIGIFY_TORSO: Record<string, string> = {
  hips: "Hips",
  spine: "Spine",
  "spine.001": "Spine",
  "spine.002": "Spine1",
  "spine.003": "Spine2",
  neck: "Neck",
  head: "Head",
};
const RIGIFY_LIMB: Record<string, string> = {
  shoulder: "Shoulder",
  upper_arm: "Arm",
  forearm: "ForeArm",
  hand: "Hand",
  thigh: "UpLeg",
  shin: "Leg",
  foot: "Foot",
  toe: "ToeBase",
};
const RIGIFY_FINGER: Record<string, string> = {
  thumb: "Thumb",
  f_index: "Index",
  f_middle: "Middle",
  f_ring: "Ring",
  f_pinky: "Pinky",
};
const CONTRACT = /^(Hips|Spine[12]?|Neck|Head|(Left|Right)(Shoulder|Arm|ForeArm|Hand|UpLeg|Leg|Foot|ToeBase|Hand(Thumb|Index|Middle|Ring|Pinky)[123]))$/;

export function mocapName(raw: string): string | null {
  // Strip namespaces / prefixes first: "mixamorig:LeftArm", "Character1_LeftArm", "Root|LeftArm"
  const n = raw.replace(/^.*[:|]/, "").replace(/^(Character\d*_|Bip\d*_|mixamorig\d*_?)/i, "");
  if (CONTRACT.test(n)) return n;

  // 1. Microsoft Rocketbox / 3ds Max Biped (`Bip01 Pelvis`, `Bip01_L_UpperArm`, `Bip01 L Finger01`)
  const bip = /^Bip\d+[ _](.+)$/.exec(raw.trim());
  if (bip) {
    const rest = bip[1].replace(/_/g, " ").trim();
    if (BIP_TORSO[rest]) return BIP_TORSO[rest];
    const sideMatch = /^([LR])\s+(.+)$/.exec(rest);
    if (sideMatch) {
      const side = sideMatch[1] === "L" ? "Left" : "Right";
      const part = sideMatch[2];
      if (BIP_LIMB[part]) return `${side}${BIP_LIMB[part]}`;
      // Biped finger names: Finger0 / Finger01 / Finger02 (0=Thumb .. 4=Pinky; Nub ignored)
      const f = /^Finger([0-4])([12])?$/.exec(part);
      if (f) {
        const seg = f[2] === "1" ? "2" : f[2] === "2" ? "3" : "1";
        return `${side}Hand${BIP_FINGER[f[1]]}${seg}`;
      }
    }
    return null;
  }

  // 2. Quaternius / Blender Rigify (`DEF-hips`, `DEF-upper_arm.L`, `DEF-f_index.01.L`)
  const def = /^DEF-(.+)$/i.exec(raw.trim());
  if (def) {
    const part = def[1];
    if (RIGIFY_TORSO[part]) return RIGIFY_TORSO[part];
    const limb = /^([a-z_]+)\.([LR])$/.exec(part);
    if (limb && RIGIFY_LIMB[limb[1]]) {
      return `${limb[2] === "L" ? "Left" : "Right"}${RIGIFY_LIMB[limb[1]]}`;
    }
    const rf = /^(thumb|f_index|f_middle|f_ring|f_pinky)\.0([123])\.([LR])$/.exec(part);
    if (rf) {
      return `${rf[3] === "L" ? "Left" : "Right"}Hand${RIGIFY_FINGER[rf[1]]}${rf[2]}`;
    }
    return null;
  }

  // 3. Unreal Mannequin (`upperarm_l`, `thigh_r`, `index_01_l`)
  const lower = n.toLowerCase();
  if (UE[lower]) return UE[lower];
  const f = /^(thumb|index|middle|ring|pinky)_0([123])_(l|r)$/.exec(lower);
  if (f) return `${f[3] === "l" ? "Left" : "Right"}Hand${UE_FINGER[f[1]]}${f[2]}`;
  // MotionBuilder extras: Spine3 → Spine2 (the chest)
  if (n === "Spine3") return "Spine2";
  return null;
}
