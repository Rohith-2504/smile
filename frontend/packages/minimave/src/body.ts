/**
 * Body + wardrobe. One parametric body generator produces the skin and every garment layer
 * (same shapes pushed out by `d`), so clothing always fits the same body and skeleton.
 */
import { SphereGeometry, TorusGeometry, CylinderGeometry, BoxGeometry, type BufferGeometry, type Material, type SkinnedMesh } from "three";
import { JOINT, SIDE, latheProfile, limb, patternTexture, skinnedMesh, toon, v3, type Piece, type Rig } from "./core";
import { SKIN } from "./face";

type Side = 1 | -1;
const SIDES: [Side, "Left" | "Right"][] = [[1, "Left"], [-1, "Right"]];
const J = (n: string) => JOINT[n].pos;

// ------------------------------------------------------------------ torso profiles [radius, y]
const TORSO: { bone: string; parent?: string; prof: [number, number][] }[] = [
  { bone: "Hips", prof: [[0.05, 0.80], [0.105, 0.83], [0.128, 0.87], [0.134, 0.92], [0.128, 0.97], [0.12, 1.01]] },
  { bone: "Spine", parent: "Hips", prof: [[0.12, 0.98], [0.116, 1.03], [0.118, 1.08], [0.124, 1.11]] },
  { bone: "Spine1", parent: "Spine", prof: [[0.122, 1.07], [0.132, 1.14], [0.142, 1.20], [0.146, 1.24]] },
  { bone: "Spine2", parent: "Spine1", prof: [[0.144, 1.21], [0.152, 1.27], [0.150, 1.31], [0.128, 1.345], [0.085, 1.37], [0.05, 1.385]] },
];
const DEPTH = 0.70; // torso front-back squash

interface TorsoOpts {
  d: number;
  yMin?: number;
  yMax?: number;
  openFront?: boolean;
  sz?: number;
}

function torsoPieces(o: TorsoOpts, mat: Material): Piece[] {
  const out: Piece[] = [];
  for (const t of TORSO) {
    let prof = t.prof.map(([r, y]) => [r + o.d, y] as [number, number]);
    if (o.yMin !== undefined) prof = prof.filter(([, y]) => y >= o.yMin! - 0.0001);
    if (o.yMax !== undefined) prof = prof.filter(([, y]) => y <= o.yMax! + 0.0001);
    if (prof.length < 2) continue;
    const phi = o.openFront ? { s: 0.32, l: Math.PI * 2 - 0.64 } : { s: 0, l: Math.PI * 2 };
    const g = latheProfile(prof, 28, phi.s, phi.l);
    g.scale(1, 1, (o.sz ?? DEPTH) + o.d * 0.6);
    out.push({ geo: g, bone: t.bone, parentBone: t.parent, blend: 0.35, a: v3(0, prof[0][1], 0), b: v3(0, prof[prof.length - 1][1], 0), material: mat });
  }
  return out;
}

/** Arm pieces; `reach` 0..1 along the whole arm (0.45 ≈ elbow, 1 = wrist). */
function armPieces(s: Side, P: string, d: number, reach: number, mat: Material, withHands = false): Piece[] {
  const out: Piece[] = [];
  const sh0 = v3(0.045 * s, 1.333, -0.005);
  out.push({ geo: limb(sh0, J(`${P}Arm`), 0.052 + d, 0.056 + d, { capA: true }), bone: `${P}Shoulder`, parentBone: "Spine2", blend: 0.5, material: mat });
  const arm = J(`${P}Arm`), el = J(`${P}ForeArm`), wr = J(`${P}Hand`);
  const upperFrac = Math.min(1, reach / 0.5);
  if (upperFrac > 0) {
    const end = arm.clone().lerp(el, upperFrac);
    out.push({ geo: limb(arm, end, 0.050 + d, (0.050 + (0.040 - 0.050) * upperFrac) + d, { capB: upperFrac >= 1 || d === 0 }), bone: `${P}Arm`, parentBone: `${P}Shoulder`, blend: 0.22, a: arm, b: el, material: mat });
  }
  if (reach > 0.5) {
    const f = Math.min(1, (reach - 0.5) / 0.5);
    const end = el.clone().lerp(wr, f);
    out.push({ geo: limb(el, end, 0.040 + d, 0.040 + (0.029 - 0.040) * f + d, { capB: d === 0 }), bone: `${P}ForeArm`, parentBone: `${P}Arm`, blend: 0.3, a: el, b: wr, material: mat });
  }
  if (withHands) out.push(...handPieces(s, P, mat));
  return out;
}

function handPieces(s: Side, P: string, mat: Material): Piece[] {
  const out: Piece[] = [];
  const wr = J(`${P}Hand`);
  const palm = new SphereGeometry(1, 16, 12);
  palm.scale(0.019, 0.046, 0.041);
  palm.translate(wr.x + 0.001 * s, wr.y - 0.046, wr.z);
  out.push({ geo: palm, bone: `${P}Hand`, parentBone: `${P}ForeArm`, blend: 0.15, a: wr, b: J(`${P}HandMiddle1`), material: mat });
  for (const f of ["Index", "Middle", "Ring", "Pinky"]) {
    const r = f === "Pinky" ? 0.0074 : 0.0086;
    for (let i = 1; i <= 3; i++) {
      const a = J(`${P}Hand${f}${i}`);
      const next = i < 3 ? J(`${P}Hand${f}${i + 1}`) : a.clone().add(v3(0, -0.016, 0));
      out.push({ geo: limb(a, next, r * (1 - 0.1 * (i - 1)), r * (1 - 0.1 * i), { segments: 8, rings: 2 }), bone: `${P}Hand${f}${i}`, material: mat });
    }
  }
  for (let i = 1; i <= 3; i++) {
    const a = J(`${P}HandThumb${i}`);
    const next = i < 3 ? J(`${P}HandThumb${i + 1}`) : a.clone().add(v3(-0.003 * s, -0.016, 0.012));
    out.push({ geo: limb(a, next, 0.0105 - 0.001 * i, 0.0095 - 0.001 * i, { segments: 8, rings: 2 }), bone: `${P}HandThumb${i}`, material: mat });
  }
  return out;
}

/** Leg pieces from yTop down to yBottom (world heights). */
function legPieces(s: Side, P: string, d: number, yBottom: number, mat: Material, loose = 0): Piece[] {
  const out: Piece[] = [];
  const hip = J(`${P}UpLeg`), knee = J(`${P}Leg`), ankle = J(`${P}Foot`);
  const thighTop = hip.clone().add(v3(0.005 * s, 0.02, 0));
  if (yBottom < knee.y) {
    out.push({ geo: limb(thighTop, knee, 0.088 + d + loose * 0.6, 0.058 + d + loose, { capA: true, capB: d === 0 }), bone: `${P}UpLeg`, parentBone: "Hips", blend: 0.18, a: hip, b: knee, material: mat });
    const f = Math.min(1, (knee.y - yBottom) / (knee.y - ankle.y));
    const end = knee.clone().lerp(ankle, f);
    out.push({ geo: limb(knee, end, 0.057 + d + loose, 0.057 + (0.040 - 0.057) * f + d + loose * 1.1, { capB: d === 0 }), bone: `${P}Leg`, parentBone: `${P}UpLeg`, blend: 0.25, a: knee, b: ankle, material: mat });
  } else {
    const f = (hip.y - yBottom) / (hip.y - knee.y);
    out.push({ geo: limb(thighTop, hip.clone().lerp(knee, f), 0.088 + d + loose, 0.088 + (0.06 - 0.088) * f + d + loose, { capB: false }), bone: `${P}UpLeg`, parentBone: "Hips", blend: 0.18, a: hip, b: knee, material: mat });
  }
  return out;
}

function footPieces(s: Side, P: string, d: number, mat: Material, opts: { h?: number; len?: number; sole?: Material; soleH?: number } = {}): Piece[] {
  const a = J(`${P}Foot`);
  const g = new SphereGeometry(1, 18, 12);
  const len = (opts.len ?? 0.112) + d;
  g.scale(0.047 + d, (opts.h ?? 0.042) + d * 0.6, len);
  g.translate(a.x, 0.045 + d * 0.3, a.z + 0.045);
  const out: Piece[] = [{ geo: g, bone: `${P}Foot`, parentBone: `${P}Leg`, blend: 0.05, material: mat }];
  if (opts.sole) {
    const sole = new SphereGeometry(1, 18, 8);
    sole.scale(0.05 + d, opts.soleH ?? 0.014, len + 0.006);
    sole.translate(a.x, 0.014, a.z + 0.045);
    out.push({ geo: sole, bone: `${P}Foot`, material: opts.sole });
  }
  return out;
}

// ------------------------------------------------------------------ body
export function buildBody(rig: Rig, headPieces: Piece[]): SkinnedMesh {
  const skin = toon(SKIN, { name: "skin" });
  const pieces: Piece[] = [...torsoPieces({ d: 0 }, skin)];
  pieces.push({ geo: limb(v3(0, 1.34, 0.0), v3(0, 1.47, 0.008), 0.047, 0.044, { capA: false }), bone: "Neck", parentBone: "Spine2", blend: 0.35, material: skin });
  for (const [s, P] of SIDES) {
    pieces.push(...armPieces(s, P, 0, 1, skin, true));
    pieces.push(...legPieces(s, P, 0, 0.06, skin));
    pieces.push(...footPieces(s, P, 0, skin));
  }
  pieces.push(...headPieces);
  return skinnedMesh("body", pieces, rig);
}

// ------------------------------------------------------------------ garments
type Sleeve = "none" | "short" | "elbow" | "3q" | "long";
const SLEEVE: Record<Sleeve, number> = { none: 0, short: 0.28, elbow: 0.5, "3q": 0.78, long: 1 };

interface TopSpec {
  sleeve: Sleeve;
  d: number;
  hem?: number;
  open?: boolean;
  collar?: string;
  skirt?: { to: number; flare: number };
  hood?: boolean;
  buttons?: string;
  pocket?: boolean;
  sleeveLoose?: number;
}

function top(rig: Rig, id: string, mat: Material, spec: TopSpec): SkinnedMesh {
  const hem = spec.hem ?? 0.86;
  const pieces: Piece[] = torsoPieces({ d: spec.d, yMin: hem, openFront: spec.open }, mat);
  // hem band below the pelvis profile minimum (extends the shirt over the hips)
  if (hem < 0.87) {
    const g = latheProfile([[0.128 + spec.d, hem], [0.134 + spec.d, 0.92]], 28, spec.open ? 0.32 : 0, spec.open ? Math.PI * 2 - 0.64 : Math.PI * 2);
    g.scale(1, 1, DEPTH + spec.d * 0.6);
    pieces.push({ geo: g, bone: "Hips", material: mat });
  }
  for (const [s, P] of SIDES) pieces.push(...armPieces(s, P, spec.d * 0.8 + (spec.sleeveLoose ?? 0), SLEEVE[spec.sleeve], mat));
  if (spec.collar) {
    const c = new TorusGeometry(0.058 + spec.d * 0.5, 0.011, 8, 28);
    c.rotateX(Math.PI / 2 - 0.25);
    c.scale(1.05, 1, 0.82);
    c.translate(0, 1.372, 0.006);
    pieces.push({ geo: c, bone: "Spine2", material: toon(spec.collar, { name: id + "_collar" }) });
  }
  if (spec.skirt) {
    const { to, flare } = spec.skirt;
    const prof: [number, number][] = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      prof.push([0.150 + spec.d + flare * (1 - t) ** 1.2, to + (0.93 - to) * t]);
    }
    const g = latheProfile(prof, 32, spec.open ? 0.32 : 0, spec.open ? Math.PI * 2 - 0.64 : Math.PI * 2);
    g.scale(1, 1, 0.82);
    pieces.push({ geo: g, bone: "Hips", material: mat });
  }
  if (spec.hood) {
    const h = new TorusGeometry(0.085, 0.032, 10, 20, Math.PI * 1.15);
    h.rotateZ(-Math.PI * 0.075);
    h.rotateX(-0.15);
    h.translate(0, 1.37, -0.06);
    pieces.push({ geo: h, bone: "Spine2", material: mat });
  }
  if (spec.buttons) {
    const bm = toon(spec.buttons, { name: id + "_buttons" });
    for (let y = 1.31; y > Math.max(hem, 0.95); y -= 0.07) {
      const b = new SphereGeometry(0.0052, 8, 6);
      b.scale(1, 1, 0.5);
      const z = 0.098 * (y > 1.2 ? 1.04 : 0.98) + spec.d * 0.75 + 0.003;
      b.translate(0, y, z);
      pieces.push({ geo: b, bone: y > 1.2 ? "Spine2" : y > 1.08 ? "Spine1" : "Spine", material: bm });
    }
  }
  if (spec.pocket) {
    const p = new BoxGeometry(0.05, 0.055, 0.006);
    p.translate(0.07, 1.235, 0.104 + spec.d);
    pieces.push({ geo: p, bone: "Spine1", material: mat });
  }
  return skinnedMesh(id, pieces, rig);
}

function bottom(rig: Rig, id: string, mat: Material, opts: { d: number; to: number; loose?: number; cargo?: boolean; stripe?: string; belt?: string }): SkinnedMesh {
  const pieces: Piece[] = [];
  const prof = TORSO[0].prof.map(([r, y]) => [r + opts.d + (opts.loose ?? 0) * 0.3, y] as [number, number]).filter(([, y]) => y <= 0.99);
  const g = latheProfile(prof, 28);
  g.scale(1, 1, DEPTH + opts.d * 0.6);
  pieces.push({ geo: g, bone: "Hips", material: mat });
  for (const [s, P] of SIDES) {
    pieces.push(...legPieces(s, P, opts.d, opts.to, mat, opts.loose ?? 0));
    if (opts.cargo) {
      const b = new BoxGeometry(0.02, 0.09, 0.075);
      const hip = J(`${P}UpLeg`), knee = J(`${P}Leg`);
      const c = hip.clone().lerp(knee, 0.55);
      b.translate(c.x + (0.075 + opts.d + (opts.loose ?? 0)) * s, c.y, c.z);
      pieces.push({ geo: b, bone: `${P}UpLeg`, material: mat });
    }
    if (opts.stripe) {
      const hip = J(`${P}UpLeg`), ankle = J(`${P}Foot`);
      const st = new BoxGeometry(0.006, hip.y - Math.max(opts.to, ankle.y) - 0.02, 0.014);
      const knee = J(`${P}Leg`);
      // two pieces so the stripe bends with the knee
      const thigh = new BoxGeometry(0.006, hip.y - knee.y, 0.014);
      thigh.translate(hip.x + (0.074 + opts.d) * s, (hip.y + knee.y) / 2, 0);
      const shin = new BoxGeometry(0.006, knee.y - ankle.y - 0.02, 0.012);
      shin.translate(knee.x + (0.052 + opts.d) * s, (knee.y + ankle.y) / 2 + 0.01, 0.004);
      const sm = toon(opts.stripe, { name: id + "_stripe" });
      pieces.push({ geo: thigh, bone: `${P}UpLeg`, material: sm }, { geo: shin, bone: `${P}Leg`, material: sm });
      st.dispose();
    }
  }
  if (opts.belt) {
    const b = new TorusGeometry(0.126 + opts.d, 0.011, 6, 32);
    b.rotateX(Math.PI / 2);
    b.scale(1, DEPTH + 0.05, 1);
    b.translate(0, 0.975, 0.004);
    pieces.push({ geo: b, bone: "Hips", material: toon(opts.belt, { name: id + "_belt" }) });
  }
  return skinnedMesh(id, pieces, rig);
}

type ShoeStyle = "sneaker" | "formal" | "boot" | "sandal" | "slide" | "socks" | "mojari";

function shoes(rig: Rig, id: string, mat: Material, style: ShoeStyle, sole: string): SkinnedMesh {
  const soleMat = toon(sole, { name: id + "_sole" });
  const pieces: Piece[] = [];
  for (const [s, P] of SIDES) {
    if (style === "sandal" || style === "slide") {
      const a = J(`${P}Foot`);
      const so = new SphereGeometry(1, 18, 8);
      so.scale(0.052, 0.011, 0.122);
      so.translate(a.x, 0.011, a.z + 0.045);
      pieces.push({ geo: so, bone: `${P}Foot`, material: soleMat });
      const strap = new TorusGeometry(0.046, style === "slide" ? 0.012 : 0.006, 6, 16, Math.PI);
      strap.scale(1, 0.75, 1);
      strap.translate(a.x, 0.02, a.z + (style === "slide" ? 0.06 : 0.035));
      pieces.push({ geo: strap, bone: `${P}Foot`, material: mat });
      continue;
    }
    if (style === "socks") {
      pieces.push(...footPieces(s, P, 0.004, mat, {}));
      const sh = new CylinderGeometry(0.045, 0.043, 0.09, 18, 1, true);
      const a = J(`${P}Foot`);
      sh.translate(a.x, 0.13, a.z);
      pieces.push({ geo: sh, bone: `${P}Leg`, material: mat });
      continue;
    }
    const d = style === "formal" ? 0.008 : style === "mojari" ? 0.007 : 0.014;
    pieces.push(...footPieces(s, P, d, mat, { sole: soleMat, h: style === "formal" ? 0.036 : 0.042, len: style === "mojari" ? 0.125 : 0.114 }));
    if (style === "boot" || style === "sneaker") {
      const a = J(`${P}Foot`);
      const h = style === "boot" ? 0.17 : 0.06;
      const c = new CylinderGeometry(0.05, 0.054, h, 18, 1, false);
      c.translate(a.x, 0.06 + h / 2, a.z - 0.005);
      pieces.push({ geo: c, bone: `${P}Leg`, parentBone: `${P}Foot`, blend: 0, material: mat });
    }
  }
  return skinnedMesh(id, pieces, rig);
}

// ------------------------------------------------------------------ catalogue
export interface OutfitDef {
  id: string;
  label: string;
  family: string;
  garments: string[];
  accessories: string[];
}

export const OUTFITS: OutfitDef[] = [
  { id: "signature_casual", label: "Signature casual", family: "A", garments: ["gar_jacket_bomber_tan", "gar_tee_black", "gar_jeans_lightblue", "gar_sneakers_white"], accessories: [] },
  { id: "streetwear_hoodie", label: "Streetwear hoodie", family: "B", garments: ["gar_hoodie_black", "gar_cargo_cream", "gar_sneakers_white"], accessories: [] },
  { id: "streetwear_oversized", label: "Streetwear oversized", family: "B", garments: ["gar_tee_oversized_grey", "gar_pants_relaxed_charcoal", "gar_sneakers_white"], accessories: [] },
  { id: "sporty_jersey", label: "Sporty jersey", family: "C", garments: ["gar_jersey_sport", "gar_trackpants_black", "gar_trainers_grey"], accessories: [] },
  { id: "sporty_tee", label: "Sporty tee & joggers", family: "C", garments: ["gar_tee_sport_blue", "gar_joggers_grey", "gar_trainers_grey"], accessories: ["acc_watch"] },
  { id: "ethnic_cream", label: "Ethnic: cream patterned kurta", family: "D", garments: ["gar_kurta_cream_pattern", "gar_pyjama_cream", "gar_sandals_brown"], accessories: [] },
  { id: "ethnic_red", label: "Ethnic: muted red kurta", family: "D", garments: ["gar_kurta_red_earthy", "gar_pyjama_cream", "gar_sandals_brown"], accessories: [] },
  { id: "ethnic_plain", label: "Ethnic: plain kurta", family: "D", garments: ["gar_kurta_plain_sand", "gar_pyjama_cream", "gar_sandals_brown"], accessories: [] },
  { id: "festive", label: "Festive kurta", family: "E", garments: ["gar_kurta_festive", "gar_pyjama_cream", "gar_mojari_gold"], accessories: ["acc_watch"] },
  { id: "formal_black", label: "Formal black shirt", family: "F", garments: ["gar_shirt_black_formal", "gar_trousers_black", "gar_shoes_formal_black"], accessories: ["acc_watch"] },
  { id: "smart_casual", label: "Smart casual", family: "F", garments: ["gar_shirt_smart_blue", "gar_chinos_beige", "gar_shoes_formal_brown"], accessories: ["acc_watch"] },
  { id: "formal_suit", label: "Formal suit", family: "F", garments: ["gar_suit_jacket_charcoal", "gar_shirt_white", "gar_trousers_charcoal", "gar_shoes_formal_black"], accessories: ["acc_watch"] },
  { id: "wedding_traditional", label: "Wedding: traditional formal", family: "F", garments: ["gar_sherwani_ivory", "gar_pyjama_cream", "gar_mojari_gold"], accessories: [] },
  { id: "winter", label: "Winter layers", family: "G", garments: ["gar_jacket_puffer_olive", "gar_sweater_maroon", "gar_trousers_warm_brown", "gar_boots_brown"], accessories: ["acc_scarf"] },
  { id: "home_tee", label: "Relaxed home: tee", family: "H", garments: ["gar_tee_home_lavender", "gar_pants_lounge_grey", "gar_socks_white"], accessories: [] },
  { id: "home_sweatshirt", label: "Relaxed home: sweatshirt", family: "H", garments: ["gar_sweatshirt_grey", "gar_pants_lounge_grey", "gar_slides_grey"], accessories: [] },
  { id: "travel", label: "Travel", family: "I", garments: ["gar_overshirt_olive", "gar_tee_white", "gar_cargo_olive", "gar_sneakers_white"], accessories: ["acc_backpack"] },
  { id: "college_sweatshirt", label: "College sweatshirt", family: "J", garments: ["gar_sweatshirt_navy", "gar_jeans_lightblue", "gar_sneakers_white"], accessories: [] },
  { id: "college_tee", label: "College tee", family: "J", garments: ["gar_tee_campus_maroon", "gar_jeans_lightblue", "gar_sneakers_white"], accessories: [] },
  { id: "beach", label: "Beach / vacation", family: "K", garments: ["gar_shirt_beach_floral", "gar_shorts_khaki", "gar_sandals_brown"], accessories: [] },
  { id: "traditional_simple", label: "Traditional simple", family: "L", garments: ["gar_kurta_plain_white", "gar_pyjama_cream", "gar_sandals_brown"], accessories: [] },
];

export function buildWardrobe(rig: Rig): SkinnedMesh[] {
  const T = (c: string, name: string) => toon(c, { name, side: SIDE });
  const P = (name: string, base: string, ink: string, ink2: string | null, style: Parameters<typeof patternTexture>[3], cells = 8) =>
    toon(base, { name, side: SIDE, map: patternTexture(base, ink, ink2, style, cells) });
  const KURTA = { sleeve: "long" as Sleeve, d: 0.01, hem: 0.88, buttons: "", skirt: { to: 0.52, flare: 0.05 } };
  const g: SkinnedMesh[] = [
    // shared
    bottom(rig, "gar_jeans_lightblue", T("#8fb3d9", "denim_light"), { d: 0.012, to: 0.1, loose: 0.006 }),
    shoes(rig, "gar_sneakers_white", T("#f4f2ee", "sneaker_white"), "sneaker", "#d8d2c8"),
    bottom(rig, "gar_pyjama_cream", T("#efe6d6", "pyjama_cream"), { d: 0.012, to: 0.1, loose: 0.01 }),
    shoes(rig, "gar_sandals_brown", T("#6b4630", "sandal_brown"), "sandal", "#4a3020"),
    // A
    top(rig, "gar_tee_black", T("#1d1d22", "tee_black"), { sleeve: "short", d: 0.006 }),
    top(rig, "gar_jacket_bomber_tan", T("#c9a982", "bomber_tan"), { sleeve: "long", d: 0.02, hem: 0.88, open: true, collar: "#b5926b", pocket: true }),
    // B
    top(rig, "gar_hoodie_black", T("#232327", "hoodie_black"), { sleeve: "long", d: 0.02, hem: 0.86, hood: true }),
    bottom(rig, "gar_cargo_cream", T("#e6dcc7", "cargo_cream"), { d: 0.014, to: 0.1, loose: 0.012, cargo: true }),
    top(rig, "gar_tee_oversized_grey", T("#8d9097", "tee_grey"), { sleeve: "elbow", d: 0.016, hem: 0.82, sleeveLoose: 0.008 }),
    bottom(rig, "gar_pants_relaxed_charcoal", T("#3b3d45", "charcoal"), { d: 0.014, to: 0.1, loose: 0.014 }),
    // C
    top(rig, "gar_jersey_sport", P("jersey_black", "#1c1f27", "#d4b04c", null, "dots", 10), { sleeve: "short", d: 0.008, collar: "#d4b04c" }),
    bottom(rig, "gar_trackpants_black", T("#1e1f25", "track_black"), { d: 0.011, to: 0.1, loose: 0.006, stripe: "#f2f2f2" }),
    shoes(rig, "gar_trainers_grey", T("#9aa1aa", "trainer_grey"), "sneaker", "#f2f2f2"),
    top(rig, "gar_tee_sport_blue", T("#3567a8", "sport_blue"), { sleeve: "short", d: 0.007 }),
    bottom(rig, "gar_joggers_grey", T("#a6a8ae", "jogger_grey"), { d: 0.013, to: 0.1, loose: 0.01 }),
    // D / E / L kurtas
    top(rig, "gar_kurta_cream_pattern", P("kurta_cream", "#f0e4cf", "#a3412e", "#7a5a2e", "flower", 7), { ...KURTA, buttons: "#a3412e" }),
    top(rig, "gar_kurta_red_earthy", P("kurta_red", "#8e3b2e", "#e8c690", "#4a2a1a", "diamond", 7), { ...KURTA, buttons: "#e8c690" }),
    top(rig, "gar_kurta_plain_sand", T("#d8c3a0", "kurta_sand"), { ...KURTA, buttons: "#8a6c45" }),
    top(rig, "gar_kurta_festive", P("kurta_festive", "#6b1d2a", "#d1a84e", "#f0d48a", "flower", 9), { ...KURTA, buttons: "#d1a84e", collar: "#d1a84e", skirt: { to: 0.48, flare: 0.06 } }),
    shoes(rig, "gar_mojari_gold", T("#b8913f", "mojari_gold"), "mojari", "#5a3a24"),
    top(rig, "gar_kurta_plain_white", T("#f4f1ea", "kurta_white"), { ...KURTA, buttons: "#d9d2c4" }),
    // F
    top(rig, "gar_shirt_black_formal", T("#16161a", "shirt_black"), { sleeve: "long", d: 0.007, buttons: "#3a3a42", collar: "#16161a" }),
    bottom(rig, "gar_trousers_black", T("#1a1a1f", "trouser_black"), { d: 0.011, to: 0.1, loose: 0.004, belt: "#2a2018" }),
    shoes(rig, "gar_shoes_formal_black", T("#141416", "formal_black"), "formal", "#0a0a0a"),
    top(rig, "gar_shirt_smart_blue", T("#9db7d6", "shirt_smart_blue"), { sleeve: "3q", d: 0.007, buttons: "#f0f0f0", collar: "#9db7d6" }),
    bottom(rig, "gar_chinos_beige", T("#c8b28c", "chinos_beige"), { d: 0.011, to: 0.1, loose: 0.004, belt: "#5a3a24" }),
    shoes(rig, "gar_shoes_formal_brown", T("#5c3a22", "formal_brown"), "formal", "#2a1a10"),
    top(rig, "gar_shirt_white", T("#f4f2ee", "shirt_white"), { sleeve: "long", d: 0.006, collar: "#f4f2ee" }),
    top(rig, "gar_suit_jacket_charcoal", T("#2f3139", "suit_charcoal"), { sleeve: "long", d: 0.02, hem: 0.86, open: true, buttons: "#1a1a1f", skirt: { to: 0.80, flare: 0.015 } }),
    bottom(rig, "gar_trousers_charcoal", T("#2f3139", "trouser_charcoal"), { d: 0.011, to: 0.1, loose: 0.004 }),
    top(rig, "gar_sherwani_ivory", P("sherwani_ivory", "#efe8d8", "#c9a75a", null, "diamond", 10), { sleeve: "long", d: 0.016, hem: 0.86, buttons: "#c9a75a", collar: "#c9a75a", skirt: { to: 0.44, flare: 0.06 } }),
    // G
    top(rig, "gar_sweater_maroon", T("#6e2b33", "sweater_maroon"), { sleeve: "long", d: 0.012, collar: "#5e232b" }),
    top(rig, "gar_jacket_puffer_olive", T("#5f6b45", "puffer_olive"), { sleeve: "long", d: 0.034, hem: 0.88, open: true, collar: "#55603e" }),
    bottom(rig, "gar_trousers_warm_brown", T("#5a4636", "warm_brown"), { d: 0.013, to: 0.1, loose: 0.008 }),
    shoes(rig, "gar_boots_brown", T("#5b3b26", "boot_brown"), "boot", "#2a1a10"),
    // H
    top(rig, "gar_tee_home_lavender", T("#b9aed6", "tee_lavender"), { sleeve: "short", d: 0.008 }),
    top(rig, "gar_sweatshirt_grey", T("#a9abb2", "sweat_grey"), { sleeve: "long", d: 0.016, hem: 0.86 }),
    bottom(rig, "gar_pants_lounge_grey", T("#8e9097", "lounge_grey"), { d: 0.014, to: 0.1, loose: 0.012 }),
    shoes(rig, "gar_socks_white", T("#efefef", "socks_white"), "socks", "#efefef"),
    shoes(rig, "gar_slides_grey", T("#5f636b", "slides_grey"), "slide", "#3a3d44"),
    // I
    top(rig, "gar_tee_white", T("#f1efea", "tee_white"), { sleeve: "short", d: 0.006 }),
    top(rig, "gar_overshirt_olive", T("#6d7353", "overshirt_olive"), { sleeve: "long", d: 0.018, hem: 0.86, open: true, collar: "#626848", pocket: true }),
    bottom(rig, "gar_cargo_olive", T("#5d6046", "cargo_olive"), { d: 0.014, to: 0.1, loose: 0.012, cargo: true }),
    // J
    top(rig, "gar_sweatshirt_navy", T("#25304d", "sweat_navy"), { sleeve: "long", d: 0.016, hem: 0.86, collar: "#f0e8d8" }),
    top(rig, "gar_tee_campus_maroon", T("#7a2f3a", "campus_maroon"), { sleeve: "short", d: 0.007, collar: "#f0e8d8" }),
    // K
    top(rig, "gar_shirt_beach_floral", P("beach_floral", "#f6f2ea", "#e0714f", "#3f8a5a", "hibiscus", 5), { sleeve: "short", d: 0.01, hem: 0.84, buttons: "#e0714f", collar: "#f6f2ea", sleeveLoose: 0.008 }),
    bottom(rig, "gar_shorts_khaki", T("#c7b48a", "shorts_khaki"), { d: 0.014, to: 0.58, loose: 0.012 }),
  ];
  return g;
}

export type { BufferGeometry };
