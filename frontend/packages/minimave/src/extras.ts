/** Accessories (worn) and props (held/placed). Each is one skinned node, attached to a bone. */
import { BoxGeometry, CylinderGeometry, SphereGeometry, TorusGeometry, type BufferGeometry, type SkinnedMesh } from "three";
import { HEAD_CENTER, JOINT, SIDE, glassy, patternTexture, skinnedMesh, standard, toon, v3, type Piece, type Rig } from "./core";

const J = (n: string) => JOINT[n].pos;
const at = (g: BufferGeometry, x: number, y: number, z: number) => {
  g.translate(x, y, z);
  return g;
};

// hair volume reaches ~0.16–0.17 m from the head centre
const HAIR_R = 0.168;

export function buildAccessories(rig: Rig): SkinnedMesh[] {
  const out: SkinnedMesh[] = [];
  // watch on the left wrist
  {
    const w = J("LeftHand");
    const band = new TorusGeometry(0.032, 0.0065, 8, 24);
    band.rotateX(Math.PI / 2);
    at(band, w.x, w.y + 0.035, w.z);
    const dial = new CylinderGeometry(0.015, 0.015, 0.006, 20);
    dial.rotateZ(Math.PI / 2);
    at(dial, w.x + 0.034, w.y + 0.035, w.z);
    out.push(skinnedMesh("acc_watch", [
      { geo: band, bone: "LeftForeArm", material: toon("#2b2522", { name: "watch_strap" }) },
      { geo: dial, bone: "LeftForeArm", material: standard("#d8dde2", "watch_face", { metalness: 0.6, roughness: 0.25 }) },
    ], rig));
  }
  // scarf: loop + two tails
  {
    const mat = toon("#b2332c", { name: "scarf", side: SIDE, map: patternTexture("#b2332c", "#efe2c8", "#2b2b2b", "plaid", 6) });
    const loop = new TorusGeometry(0.075, 0.03, 10, 28);
    loop.rotateX(Math.PI / 2);
    loop.scale(1.05, 1, 0.85);
    at(loop, 0, 1.385, 0.008);
    const t1 = new BoxGeometry(0.07, 0.36, 0.022);
    t1.rotateZ(0.05);
    at(t1, 0.05, 1.2, 0.12);
    const t2 = new BoxGeometry(0.07, 0.30, 0.022);
    t2.rotateZ(-0.06);
    at(t2, -0.035, 1.23, 0.128);
    out.push(skinnedMesh("acc_scarf", [
      { geo: loop, bone: "Spine2", material: mat },
      { geo: t1, bone: "Spine2", material: mat },
      { geo: t2, bone: "Spine2", material: mat },
    ], rig));
  }
  // backpack
  {
    const mat = toon("#4a5568", { name: "backpack" });
    const strapM = toon("#2d3440", { name: "backpack_strap" });
    const body = new BoxGeometry(0.29, 0.38, 0.13, 2, 2, 2);
    roundBox(body, 0.035);
    at(body, 0, 1.13, -0.19);
    const pocket = new BoxGeometry(0.2, 0.14, 0.05);
    at(pocket, 0, 1.03, -0.265);
    const pieces: Piece[] = [{ geo: body, bone: "Spine2", parentBone: "Spine1", blend: 0, material: mat }, { geo: pocket, bone: "Spine2", material: strapM }];
    for (const s of [1, -1]) {
      const strap = new TorusGeometry(0.11, 0.011, 6, 20, Math.PI * 1.1);
      strap.rotateY(Math.PI / 2);
      strap.rotateX(-0.2);
      at(strap, 0.085 * s, 1.24, -0.02);
      pieces.push({ geo: strap, bone: "Spine2", material: strapM });
    }
    out.push(skinnedMesh("acc_backpack", pieces, rig));
  }
  // headphones (over the hair)
  {
    const band = new TorusGeometry(HAIR_R + 0.008, 0.009, 8, 32, Math.PI);
    at(band, HEAD_CENTER.x, HEAD_CENTER.y - 0.01, HEAD_CENTER.z - 0.005);
    const pieces: Piece[] = [{ geo: band, bone: "Head", material: toon("#ece6f5", { name: "headphones" }) }];
    for (const s of [1, -1]) {
      const cup = new CylinderGeometry(0.045, 0.04, 0.04, 24);
      cup.rotateZ(Math.PI / 2);
      at(cup, s * (HAIR_R - 0.012), HEAD_CENTER.y - 0.025, HEAD_CENTER.z - 0.005);
      pieces.push({ geo: cup, bone: "Head", material: toon("#3b3448", { name: "headphone_cup" }) });
    }
    out.push(skinnedMesh("acc_headphones", pieces, rig));
  }
  // earbuds
  {
    const pieces: Piece[] = [1, -1].map((s) => ({ geo: at(new SphereGeometry(0.009, 12, 8), s * 0.124, 1.545, 0.006), bone: "Head", material: toon("#fafafa", { name: "earbud" }) }));
    out.push(skinnedMesh("acc_earbuds", pieces, rig));
  }
  return out;
}

export const ACCESSORIES = [
  { id: "acc_glasses", label: "Signature clear glasses", default: true },
  { id: "acc_sunglasses", label: "Sunglasses" },
  { id: "acc_watch", label: "Wristwatch" },
  { id: "acc_scarf", label: "Scarf" },
  { id: "acc_backpack", label: "Backpack" },
  { id: "acc_headphones", label: "Headphones" },
  { id: "acc_earbuds", label: "Earbuds" },
];

function roundBox(g: BufferGeometry, r: number) {
  // soften a box by pulling its vertices toward a superellipse
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  const half = bb.max.clone().sub(bb.min).multiplyScalar(0.5);
  const pos = g.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = (a: number, h: number) => Math.sign(a) * Math.min(Math.abs(a), h - r * (1 - Math.abs(a) / h));
    pos.setXYZ(i, k(x, half.x), k(y, half.y), k(z, half.z));
  }
  g.computeVertexNormals();
}

// ------------------------------------------------------------------ props
export function buildProps(rig: Rig): SkinnedMesh[] {
  const out: SkinnedMesh[] = [];
  const rh = J("RightHand"), lh = J("LeftHand");
  // Hand rest frame: fingers point −Y, palm faces the body (right palm → +X), thumb points +Z.
  {
    const ph = new BoxGeometry(0.009, 0.15, 0.072);
    roundBox(ph, 0.006);
    at(ph, rh.x + 0.024, rh.y - 0.07, rh.z + 0.01);
    const scr = new BoxGeometry(0.001, 0.135, 0.062);
    at(scr, rh.x + 0.0295, rh.y - 0.07, rh.z + 0.01);
    out.push(skinnedMesh("prop_phone", [
      { geo: ph, bone: "RightHand", material: toon("#2a2d34", { name: "phone" }) },
      { geo: scr, bone: "RightHand", material: toon("#a9c8f5", { name: "phone_screen", emissive: "#2a4a7a" }) },
    ], rig));
  }
  {
    const cup = new CylinderGeometry(0.044, 0.036, 0.105, 24);
    cup.rotateX(Math.PI / 2); // axis along the thumb (+Z)
    at(cup, rh.x + 0.045, rh.y - 0.065, rh.z + 0.02);
    const sleeve = new CylinderGeometry(0.0445, 0.041, 0.035, 24, 1, true);
    sleeve.rotateX(Math.PI / 2);
    at(sleeve, rh.x + 0.045, rh.y - 0.065, rh.z + 0.02);
    out.push(skinnedMesh("prop_coffee_cup", [
      { geo: cup, bone: "RightHand", material: toon("#f2ead9", { name: "cup" }) },
      { geo: sleeve, bone: "RightHand", material: toon("#c98b6b", { name: "cup_sleeve", side: SIDE }) },
    ], rig));
  }
  {
    const handle = new CylinderGeometry(0.018, 0.014, 0.16, 16);
    handle.rotateX(Math.PI / 2);
    at(handle, rh.x + 0.028, rh.y - 0.065, rh.z + 0.03);
    const head = at(new SphereGeometry(0.032, 16, 12), rh.x + 0.028, rh.y - 0.065, rh.z + 0.125);
    out.push(skinnedMesh("prop_microphone", [
      { geo: handle, bone: "RightHand", material: toon("#2a2a30", { name: "mic" }) },
      { geo: head, bone: "RightHand", material: standard("#a8aab0", "mic_grill", { metalness: 0.5 }) },
    ], rig));
  }
  {
    const book = new BoxGeometry(0.03, 0.22, 0.16);
    at(book, lh.x - 0.035, lh.y - 0.09, lh.z + 0.04);
    const pages = new BoxGeometry(0.026, 0.21, 0.15);
    at(pages, lh.x - 0.036, lh.y - 0.09, lh.z + 0.046);
    out.push(skinnedMesh("prop_book", [
      { geo: book, bone: "LeftHand", material: toon("#b85c5c", { name: "book_cover" }) },
      { geo: pages, bone: "LeftHand", material: toon("#fbf6ea", { name: "book_pages" }) },
    ], rig));
  }
  {
    const map = new BoxGeometry(0.004, 0.2, 0.28);
    at(map, lh.x - 0.03, lh.y - 0.08, lh.z + 0.1);
    out.push(skinnedMesh("prop_map", [{ geo: map, bone: "LeftHand", material: toon("#f1e9d2", { name: "map", side: SIDE, map: patternTexture("#f1e9d2", "#7fb08a", "#5b8bc7", "dots", 5) }) }], rig));
  }
  {
    // laptop rides with the hips: sits on the lap in the seated laptop clips
    const base = new BoxGeometry(0.32, 0.018, 0.22);
    at(base, 0, 0.995, 0.3);
    const screen = new BoxGeometry(0.32, 0.21, 0.012);
    screen.rotateX(-0.25);
    at(screen, 0, 1.1, 0.19);
    const glow = new BoxGeometry(0.29, 0.18, 0.002);
    glow.rotateX(-0.25);
    at(glow, 0, 1.1, 0.198);
    const logo = at(new SphereGeometry(0.012, 10, 6), 0, 1.11, 0.181);
    out.push(skinnedMesh("prop_laptop", [
      { geo: base, bone: "Hips", material: standard("#c7cad1", "laptop", { metalness: 0.4, roughness: 0.35 }) },
      { geo: screen, bone: "Hips", material: standard("#c7cad1", "laptop_lid", { metalness: 0.4, roughness: 0.35 }) },
      { geo: glow, bone: "Hips", material: toon("#cfe3ff", { name: "screen_glow", emissive: "#5c8ed6" }) },
      { geo: logo, bone: "Hips", material: toon("#f7d6e0", { name: "laptop_logo" }) },
    ], rig));
  }
  {
    // guitar held across the body (body at the right hip, neck up toward the left shoulder)
    const wood = toon("#b9773f", { name: "guitar_wood" });
    const dark = toon("#3b2416", { name: "guitar_dark" });
    const parts: Piece[] = [];
    const lower = new CylinderGeometry(0.17, 0.17, 0.085, 32);
    lower.rotateX(Math.PI / 2);
    const upper = new CylinderGeometry(0.13, 0.13, 0.085, 32);
    upper.rotateX(Math.PI / 2);
    upper.translate(0.17, 0.0, 0);
    const hole = new CylinderGeometry(0.042, 0.042, 0.087, 20);
    hole.rotateX(Math.PI / 2);
    hole.translate(0.1, 0, 0.001);
    const neck = new BoxGeometry(0.46, 0.05, 0.03);
    neck.translate(0.5, 0, 0.02);
    const headstock = new BoxGeometry(0.1, 0.07, 0.025);
    headstock.translate(0.76, 0, 0.02);
    for (const [g, m] of [[lower, wood], [upper, wood], [hole, dark], [neck, dark], [headstock, dark]] as const) {
      g.rotateZ(0.55);
      g.translate(-0.13, 0.98, 0.17);
      parts.push({ geo: g, bone: "Spine", material: m });
    }
    out.push(skinnedMesh("prop_guitar", parts, rig));
  }
  {
    const pillow = new SphereGeometry(1, 24, 16);
    pillow.scale(0.2, 0.14, 0.07);
    at(pillow, 0, 1.17, 0.2);
    out.push(skinnedMesh("prop_pillow", [{ geo: pillow, bone: "Spine2", material: toon("#e9d9ee", { name: "pillow" }) }], rig));
  }
  {
    // floor pouf for seated clips: rides with the hips, so it lands on the floor when he sits
    const pouf = new CylinderGeometry(0.2, 0.21, 0.4, 28);
    at(pouf, 0, 0.64, -0.02);
    const top = new TorusGeometry(0.19, 0.03, 8, 28);
    top.rotateX(Math.PI / 2);
    at(top, 0, 0.84, -0.02);
    out.push(skinnedMesh("prop_seat", [
      { geo: pouf, bone: "Hips", material: toon("#d9c7e8", { name: "pouf" }) },
      { geo: top, bone: "Hips", material: toon("#c4aed9", { name: "pouf_rim" }) },
    ], rig));
  }
  return out;
}

export const PROPS = [
  { id: "prop_seat", label: "Seat" },
  { id: "prop_phone", label: "Smartphone" },
  { id: "prop_laptop", label: "Laptop" },
  { id: "prop_guitar", label: "Guitar" },
  { id: "prop_microphone", label: "Microphone" },
  { id: "prop_coffee_cup", label: "Coffee cup" },
  { id: "prop_book", label: "Book" },
  { id: "prop_pillow", label: "Pillow" },
  { id: "prop_map", label: "Map" },
];
