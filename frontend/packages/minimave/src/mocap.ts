/**
 * Motion-capture name mapping onto Mini Mave's contract bone names.
 * Mixamo ("mixamorig:LeftArm") and MotionBuilder/HumanIK ("LeftArm") already use the contract names once
 * namespaces are stripped; Unreal mannequin names ("upperarm_l") are translated.
 */
const UE: Record<string, string> = {
  pelvis: "Hips", spine_01: "Spine", spine_02: "Spine1", spine_03: "Spine2", neck_01: "Neck", head: "Head",
  clavicle_l: "LeftShoulder", upperarm_l: "LeftArm", lowerarm_l: "LeftForeArm", hand_l: "LeftHand",
  clavicle_r: "RightShoulder", upperarm_r: "RightArm", lowerarm_r: "RightForeArm", hand_r: "RightHand",
  thigh_l: "LeftUpLeg", calf_l: "LeftLeg", foot_l: "LeftFoot", ball_l: "LeftToeBase",
  thigh_r: "RightUpLeg", calf_r: "RightLeg", foot_r: "RightFoot", ball_r: "RightToeBase",
};
const UE_FINGER: Record<string, string> = { thumb: "Thumb", index: "Index", middle: "Middle", ring: "Ring", pinky: "Pinky" };
const CONTRACT = /^(Hips|Spine[12]?|Neck|Head|(Left|Right)(Shoulder|Arm|ForeArm|Hand|UpLeg|Leg|Foot|ToeBase|Hand(Thumb|Index|Middle|Ring|Pinky)[123]))$/;

export function mocapName(raw: string): string | null {
  // strip namespaces/prefixes: "mixamorig:LeftArm", "mixamorig1:LeftArm", "Character1_LeftArm", "Root|LeftArm"
  let n = raw.replace(/^.*[:|]/, "").replace(/^(Character\d*_|Bip\d*_|mixamorig\d*_?)/i, "");
  if (CONTRACT.test(n)) return n;
  const lower = n.toLowerCase();
  if (UE[lower]) return UE[lower];
  const f = /^(thumb|index|middle|ring|pinky)_0([123])_(l|r)$/.exec(lower);
  if (f) return `${f[3] === "l" ? "Left" : "Right"}Hand${UE_FINGER[f[1]]}${f[2]}`;
  // MotionBuilder extras: Spine3 → Spine2 (the chest), Neck1 → Neck (only if no direct match exists)
  if (n === "Spine3") return "Spine2";
  return null;
}
