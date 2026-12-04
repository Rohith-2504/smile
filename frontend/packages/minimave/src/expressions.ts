/** Facial expression presets (morph weights 0..1). Independent of outfit and body animation. */
export const MORPHS = [
  "blink_L", "blink_R", "eyeHappy", "eyeWide", "eyeSquint", "eyeLookLeft", "eyeLookRight", "eyeLookUp", "eyeLookDown",
  "browUp", "browUp_L", "browUp_R", "browDown", "browInnerUp",
  "mouthOpen", "smile", "smileOpen", "frown", "smirk_L", "pout", "mouthWide", "cheekRaise", "jawOpen",
  "viseme_A", "viseme_E", "viseme_I", "viseme_O", "viseme_U", "viseme_MBP", "viseme_FV", "viseme_L",
  "blush",
] as const;

export const EXPRESSIONS: Record<string, Record<string, number>> = {
  neutral: { smile: 0.08, eyeSquint: 0.06 },
  // default companion face: a natural, subtle smile with relaxed eyelids (no wide stare)
  friendly: { smile: 0.34, cheekRaise: 0.14, eyeSquint: 0.10, browUp: 0.03 },
  happy: { smile: 0.8, eyeSquint: 0.25, browUp: 0.2 },
  gentle_smile: { smile: 0.55, eyeSquint: 0.12 },
  big_smile: { smileOpen: 0.85, eyeSquint: 0.35, browUp: 0.25 },
  laughing: { smileOpen: 1, eyeHappy: 0.9, browUp: 0.3 },
  mischievous: { smirk_L: 0.9, browUp_L: 0.8, browDown: 0.2, eyeSquint: 0.35, eyeLookRight: 0.4 },
  caring: { smile: 0.35, browInnerUp: 0.6, eyeSquint: 0.15 },
  thoughtful: { pout: 0.3, browInnerUp: 0.3, eyeLookUp: 0.5, eyeLookLeft: 0.4 },
  thinking: { pout: 0.4, browDown: 0.35, browUp_L: 0.4, eyeLookUp: 0.7, eyeLookLeft: 0.5 },
  confused: { pout: 0.3, browUp_R: 0.8, browDown: 0.3, eyeLookRight: 0.2 },
  surprised: { mouthOpen: 0.55, viseme_O: 0.4, eyeWide: 0.9, browUp: 0.9 },
  shocked: { viseme_A: 0.85, eyeWide: 1, browUp: 1 },
  annoyed: { frown: 0.7, browDown: 0.8, eyeSquint: 0.4 },
  mock_offended: { pout: 0.8, browUp: 0.5, browInnerUp: 0.4, eyeLookRight: 0.8, eyeSquint: 0.2 },
  sleepy: { blink_L: 0.6, blink_R: 0.6, smile: 0.2, browInnerUp: 0.3 },
  yawning: { viseme_O: 0.9, mouthOpen: 0.6, blink_L: 0.85, blink_R: 0.85, browUp: 0.4 },
  relaxed: { smile: 0.4, blink_L: 0.3, blink_R: 0.3 },
  cool_confident: { smirk_L: 0.5, smile: 0.3, eyeSquint: 0.4, browDown: 0.15 },
  sad_concerned: { frown: 0.6, browInnerUp: 0.9, eyeLookDown: 0.3 },
  shy: { smile: 0.45, blush: 1, eyeLookDown: 0.7, eyeLookLeft: 0.3, browInnerUp: 0.3 },
  excited: { smileOpen: 0.9, eyeWide: 0.5, browUp: 0.7, blush: 0.4 },
  curious: { browUp_L: 0.7, eyeWide: 0.3, pout: 0.2, eyeLookLeft: 0.3 },
  listening: { smile: 0.25, browUp: 0.15 },
  speaking: { smile: 0.25 },
  singing: { smile: 0.35, eyeSquint: 0.2, browUp: 0.3 },
  // aliases / additions requested for the character lab
  chill: { smile: 0.4, blink_L: 0.3, blink_R: 0.3, browUp: 0.05 },
  cool: { smirk_L: 0.5, smile: 0.3, eyeSquint: 0.45, browDown: 0.15 },
  worried: { frown: 0.45, browInnerUp: 1, eyeWide: 0.25, pout: 0.2 },
  reassuring: { smile: 0.6, browInnerUp: 0.4, eyeSquint: 0.2, cheekRaise: 0.2 },
  sad: { frown: 0.8, browInnerUp: 0.9, blink_L: 0.25, blink_R: 0.25 },
  playful_teasing: { smirk_L: 0.9, browUp_L: 0.9, eyeSquint: 0.45, pout: 0.15, blush: 0.2 },
};

export const EXPRESSION_LABELS: Record<string, string> = Object.fromEntries(
  Object.keys(EXPRESSIONS).map((k) => [k, k.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase())]),
);
