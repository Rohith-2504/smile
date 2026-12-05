import type { MorphWeights } from "@smile/character-engine";

/**
 * The Mini Bunny's 21 expressions (matching the owner's reference sheet), as blended channels:
 *  - eye / brow / nose shapes (real morph targets made in bunnyMorphs.ts),
 *  - mouth shape channels (the mouth drawn in bunnyFace.ts),
 *  - cheek blush, effect icons (hearts, notes, zzz …), heart eyes and the held heart,
 *  - body-language poses and rhythms (bunnyPose.ts).
 * Everything blends smoothly through the engine's ExpressionController, so changing mood is a soft morph, not a cut.
 */

const both = (k: string, v: number): MorphWeights => ({ [`${k}_L`]: v, [`${k}_R`]: v });
const x = (...parts: MorphWeights[]): MorphWeights => Object.assign({}, ...parts);

export const BUNNY_EXPRESSION_IDS = [
  "neutral", "friendly", "happy", "gentle_smile", "relaxed", "caring", "singing",
  "excited", "laughing", "mischievous", "playful_teasing", "curious", "listening", "thinking",
  "surprised", "sleepy", "sad", "disappointed", "angry", "calm", "in_love",
] as const;
export type BunnyExpressionId = (typeof BUNNY_EXPRESSION_IDS)[number];

export const BUNNY_EXPRESSION_LABELS: Record<BunnyExpressionId, string> = {
  neutral: "Neutral", friendly: "Friendly", happy: "Happy", gentle_smile: "Gentle Smile", relaxed: "Relaxed",
  caring: "Caring", singing: "Singing", excited: "Excited", laughing: "Laughing", mischievous: "Mischievous",
  playful_teasing: "Playful Teasing", curious: "Curious", listening: "Listening", thinking: "Thinking",
  surprised: "Surprised", sleepy: "Sleepy", sad: "Sad", disappointed: "Disappointed", angry: "Angry",
  calm: "Calm / Content", in_love: "In Love / Adoring",
};

export const BUNNY_EXPRESSIONS: Record<BunnyExpressionId, MorphWeights> = {
  neutral: x(both("browArch", 0.25), { mouthW: 0.7, mouthSmile: 0.08, earsUp: 0.1 }),
  friendly: x(both("browArch", 0.45), both("browUp", 0.12), { mouthSmile: 0.6, mouthW: 0.45, blushUp: 0.15, headTiltL: 0.35, earsUp: 0.25, oscWag: 0.3 }),
  happy: x({ eyeHappy: 1 }, both("browUp", 0.35), { mouthSmile: 0.9, mouthOpen: 0.55, mouthWide: 0.2, mouthTongue: 0.6, blushUp: 0.45, earsUp: 0.5, oscBob: 0.5, oscWag: 0.6 }),
  gentle_smile: x({ eyeHappy: 0.92 }, both("browArch", 0.5), { mouthSmile: 0.65, mouthW: 0.55, blushUp: 0.35, headTiltR: 0.35, earsUp: 0.15 }),
  relaxed: x(both("eyeRelax", 1), both("browArch", 0.25), { mouthSmile: 0.35, mouthW: 0.45, earsDown: 0.3, headTiltL: 0.25, armsDown: 0.25, oscSway: 0.45, oscBreath: 0.6 }),
  caring: x({ eyeHappy: 0.85 }, both("browSad", 0.25), both("browArch", 0.2), { mouthSmile: 0.6, mouthW: 0.35, blushUp: 0.75, heartProp: 1, armsChest: 1, headTiltL: 0.35, fxHearts: 0.35, earsDown: 0.12 }),
  singing: x(both("eyeRelax", 0.9), both("browUp", 0.4), { mouthOpen: 0.5, mouthRound: 0.55, mouthSmile: 0.3, fxNotes: 1, oscSway: 1, headTiltR: 0.3, headUp: 0.2, blushUp: 0.2, sing: 1 }),
  excited: x(both("eyeWide", 0.55), both("browUp", 0.75), { mouthSmile: 1, mouthOpen: 0.75, mouthWide: 0.3, mouthTongue: 0.5, earsUp: 1, armsUp: 0.65, fxSparkle: 1, oscBounce: 1, blushUp: 0.45, oscWag: 1 }),
  laughing: x(both("eyeLaugh", 1), both("browUp", 0.5), { mouthSmile: 1, mouthOpen: 1, mouthWide: 0.45, mouthTongue: 0.75, blushUp: 0.65, oscShake: 1, pawMouth: 0.45, headTiltR: 0.3, headUp: 0.35, earsUp: 0.3, fxSparkle: 0.35 }),
  // one eye half closed, a sly sideways grin with the tongue poking out
  mischievous: x({ eyeHeavy_R: 0.95, eyeHeavy_L: 0.35, eyeSquint_R: 0.3 }, { browAngry_R: 0.35, browUp_L: 0.45 }, { mouthSmile: 0.7, mouthSkewL: 0.5, mouthTongueOut: 0.8, headTiltL: 0.35, pawMouth: 0.35, earLPerk: 0.6, earRFlop: 0.25 }),
  // a wink and a sideways smile, pointing playfully
  playful_teasing: x({ eyeHappy_R: 1, eyeHeavy_L: 0.25 }, { browUp_L: 0.55, browDown_R: 0.3 }, { mouthSmile: 0.75, mouthSkewR: 0.85, pointFwd: 1, headTiltR: 0.35, blushUp: 0.25, earsUp: 0.3 }),
  curious: x(both("eyeWide", 0.3), { browUp_L: 0.75, browUp_R: 0.2 }, { mouthRound: 0.7, mouthOpen: 0.16, mouthNarrow: 0.3, headTiltL: 1, earsUp: 0.8, earRFlop: 0.35, leanFwd: 0.35, fxQuestion: 1, noseTwitch: 0.5 }),
  listening: x(both("eyeWide", 0.12), both("browUp", 0.3), { mouthW: 0.5, mouthSmile: 0.25, earsUp: 1, headTiltR: 0.5, leanFwd: 0.45, oscNod: 0.55, fxListen: 0.8 }),
  thinking: x({ eyeLookUp: 0.9, eyeLookLeft: 0.55, eyeSquint_L: 0.15 }, { browUp_L: 0.65, browDown_R: 0.25 }, { mouthW: 0.3, mouthSkewL: 0.35, mouthFrown: 0.12, pawChin: 1, headTiltL: 0.4, headUp: 0.2, fxDots: 1 }),
  surprised: x(both("eyeWide", 1), both("browUp", 1), { mouthOpen: 0.65, mouthRound: 1, earsUp: 1, leanBack: 0.55, armsUp: 0.25, fxExclaim: 1 }),
  sleepy: x(both("eyeRelax", 1), both("browSad", 0.2), { mouthOpen: 0.5, mouthRound: 0.65, pawMouth: 1, headTiltR: 0.4, headDown: 0.3, earsDown: 0.65, fxZzz: 1, oscBreath: 1 }),
  sad: x(both("eyeSad", 1), { eyeLookDown: 0.4 }, both("browSad", 1), { mouthFrown: 0.75, mouthNarrow: 0.2, earsDown: 1, headDown: 0.5, slump: 0.6, armsDown: 0.6, fxTear: 1, blushDown: 0.3 }),
  // eyes lowered, one ear flopped over, a little scribble cloud
  disappointed: x(both("eyeHeavy", 1), { eyeLookDown: 0.6 }, both("browSad", 0.6), { mouthFrown: 0.5, mouthWavy: 0.35, earLFlop: 1, earsDown: 0.35, headDown: 0.6, slump: 0.5, armsDown: 0.5, fxSweat: 1 }),
  // cross but cute: puffed pink cheeks, a pout and a tiny cartoon mark, never scary
  angry: x(both("eyeAngry", 0.85), both("browAngry", 1), { mouthFrown: 0.55, mouthNarrow: 0.45, mouthWavy: 0.2, blushUp: 0.6, earsBack: 0.45, fists: 0.85, fxAnger: 1, oscTremble: 0.35, headDown: 0.15 }),
  calm: x(both("eyeRelax", 1), both("browArch", 0.35), { mouthSmile: 0.45, mouthW: 0.55, armsChest: 0.55, blushUp: 0.25, oscBreath: 0.7, fxSparkle: 0.25 }),
  in_love: x({ heartEyes: 1, eyeHide: 1 }, both("browUp", 0.4), { mouthSmile: 1, mouthOpen: 0.45, mouthTongue: 0.4, blushUp: 1, pawsCheeks: 1, fxHearts: 1, headTiltL: 0.2, oscBob: 0.3, oscWag: 0.6 }),
};

/** Faces other parts of the site ask for, mapped onto the bunny's own (so nothing ever falls back to a blank face). */
export const BUNNY_EXPRESSION_ALIASES: Record<string, MorphWeights> = {
  speaking: x(both("browArch", 0.35), { mouthSmile: 0.45, mouthW: 0.3, earsUp: 0.2 }),
  thoughtful: BUNNY_EXPRESSIONS.thinking,
  confused: x(BUNNY_EXPRESSIONS.curious, { fxQuestion: 0, fxSweat: 0.8, mouthWavy: 0.4, mouthRound: 0.2 }),
  shy: x(BUNNY_EXPRESSIONS.gentle_smile, { blushUp: 1, headDown: 0.35, pawsCheeks: 0.45, eyeLookDown: 0.4 }),
  joyful: BUNNY_EXPRESSIONS.happy,
  playful: BUNNY_EXPRESSIONS.playful_teasing,
  content: BUNNY_EXPRESSIONS.calm,
  adoring: BUNNY_EXPRESSIONS.in_love,
  love: BUNNY_EXPRESSIONS.in_love,
  tired: BUNNY_EXPRESSIONS.sleepy,
  cross: BUNNY_EXPRESSIONS.angry,
  wink: BUNNY_EXPRESSIONS.playful_teasing,
};

export const BUNNY_ALL_EXPRESSIONS: Record<string, MorphWeights> = { ...BUNNY_EXPRESSIONS, ...BUNNY_EXPRESSION_ALIASES };

/** Channels that close the eyes on their own (no random blinks on top). */
export const BUNNY_CLOSED_EYES = ["blink_L", "eyeHappy", "eyeHappy_L", "eyeHappy_R", "eyeRelax_L", "eyeRelax_R", "eyeLaugh_L", "eyeLaugh_R", "eyeHide"];
