/**
 * Mini Mave's scene objects (props, accessories, furniture) as registry definitions.
 * Nothing here is created or downloaded until it is first shown (see SceneObjectRegistry).
 *
 * Placement is computed from the real skeleton's rest pose (PoseRig): hand props sit in the measured
 * hand frame, headphones/earbuds on the measured ears and crown, the laptop/book on the seated lap,
 * the armchair under the seated hips (SEAT) — then everything is attached to its bone so it follows
 * the animation exactly.
 */
import {
  Box3,
  BoxGeometry,
  CylinderGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Raycaster,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type Object3D,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { SceneObjectDef } from "@smile/character-engine";
import type { PoseRig, Side } from "./rig";
import { SN } from "./rig";
import { GUITAR, LAP, SEAT } from "./motion";
import { buildGlasses } from "./identity";

const glbCache = new Map<string, Promise<Object3D>>();
function loadGlb(url: string): Promise<Object3D> {
  let p = glbCache.get(url);
  if (!p) {
    const l = new GLTFLoader();
    l.setMeshoptDecoder(MeshoptDecoder);
    p = new Promise<Object3D>((res, rej) => l.load(url, (g) => res(g.scene), undefined, rej));
    glbCache.set(url, p);
  }
  // each instance gets its own copy (geometry/material shared with the cache)
  return p.then((s) => s.clone(true));
}

const mat = (color: string, roughness = 0.6, metalness = 0) => new MeshStandardMaterial({ color, roughness, metalness });
function shadows(o: Object3D): Object3D {
  o.traverse((c) => {
    if ((c as Mesh).isMesh) {
      c.castShadow = true;
      c.receiveShadow = true;
    }
  });
  return o;
}

/** Bounds of an object in its own (unparented) frame. */
function ownBox(o: Object3D): Box3 {
  o.updateMatrixWorld(true);
  return new Box3().setFromObject(o);
}

/** Attach `obj` to `bone` so that, in the REST pose, it would sit at world matrix `rest`. Works at any time. */
function attachAtRest(rig: PoseRig, boneName: string, obj: Object3D, rest: Matrix4): Object3D {
  const bone = rig.bones[boneName];
  const local = rig.rest[boneName].wm.clone().invert().multiply(rest);
  const wrap = new Group();
  local.decompose(wrap.position, wrap.quaternion, wrap.scale);
  wrap.add(obj);
  bone.add(wrap);
  return wrap;
}

/** A frame (position + axes) as a Matrix4, axes need not be unit/orthogonal for x; y is made orthogonal. */
function frame(pos: Vector3, x: Vector3, y: Vector3): Matrix4 {
  const X = x.clone().normalize();
  const Y = y.clone().addScaledVector(X, -y.dot(X)).normalize();
  const Z = new Vector3().crossVectors(X, Y);
  return new Matrix4().makeBasis(X, Y, Z).setPosition(pos);
}

/** Rest hand frame: X = fingers, Y = palm normal (out of the palm), Z = X × Y; `thumbZ` = sign of the thumb side on Z. */
function handFrame(rig: PoseRig, s: Side, along: number, palm: number, across = 0): { m: Matrix4; thumbZ: number } {
  const n = SN(s);
  const h = rig.hand[n];
  const pos = rig.rest[`${n}Hand`].wp.clone().addScaledVector(h.f0, along).addScaledVector(h.p0, palm).addScaledVector(h.a0, across);
  const z = new Vector3().crossVectors(h.f0, h.p0);
  return { m: frame(pos, h.f0, h.p0), thumbZ: z.dot(h.a0) >= 0 ? 1 : -1 };
}

export function buildObjects(baseUrl: string, scene: Object3D, rig: PoseRig): SceneObjectDef[] {
  const defs: SceneObjectDef[] = [];
  const hipsRest = rig.rest["Hips"].wp;
  const lm = (name: string) => {
    const l = rig.landmarks[name];
    return rig.rest[l.bone].wp.clone().add(l.off);
  };

  // ---- furniture: the owner's armchair, standing on the floor behind him (seated clips sit on it)
  defs.push({
    id: "prop_seat",
    kind: "furniture",
    label: "Armchair",
    create: async () => {
      const chair = await loadGlb(`${baseUrl}armchair.glb`);
      const b = ownBox(chair);
      if (Math.abs(b.min.y) > 0.005) console.warn(`[minimave] armchair.glb not grounded (min y ${b.min.y.toFixed(3)}); grounding it`);
      chair.position.y -= b.min.y;
      const g = new Group();
      g.add(shadows(chair));
      g.position.set(0, 0, SEAT.chairZ);
      scene.add(g);
      // check the cushion against the seated pose (hips joint ≈ 8 cm above the cushion surface)
      g.updateMatrixWorld(true);
      const ray = new Raycaster(new Vector3(0, 2, SEAT.hipsZ + 0.1), new Vector3(0, -1, 0));
      const hit = ray.intersectObject(g, true)[0];
      if (hit && Math.abs(hit.point.y + SEAT.sink - SEAT.hipsY) > 0.025) console.warn(`[minimave] armchair cushion at ${hit.point.y.toFixed(3)} m; seated hips expect ${(SEAT.hipsY - SEAT.sink).toFixed(3)} m`);
      return g;
    },
  });

  // ---- laptop: open on the seated lap, screen facing him (hips-attached, so it rides with the pelvis)
  defs.push({
    id: "prop_laptop",
    kind: "prop",
    label: "Laptop",
    create: async () => {
      const lap = await loadGlb(`${baseUrl}laptop.glb`);
      const b = ownBox(lap);
      lap.position.y -= b.min.y;
      lap.rotation.y = Math.PI; // keyboard toward him, screen on the far side
      const at = hipsRest.clone().add(new Vector3(0, LAP.top, LAP.laptopZ));
      return attachAtRest(rig, "Hips", shadows(lap), new Matrix4().makeTranslation(at.x, at.y, at.z));
    },
  });

  // ---- open book on the lap (reading)
  defs.push({
    id: "prop_book",
    kind: "prop",
    label: "Book",
    create: () => {
      const book = new Group();
      const cover = mat("#8f2430", 0.7), paper = mat("#f3eee2", 0.95);
      for (const side of [-1, 1]) {
        const half = new Group();
        const c = new Mesh(new BoxGeometry(0.145, 0.004, 0.21), cover);
        c.position.set(side * 0.0725, 0.002, 0);
        const pages = new Mesh(new BoxGeometry(0.138, 0.014, 0.2), paper);
        pages.position.set(side * 0.071, 0.011, 0);
        half.add(c, pages);
        half.rotation.z = side * -0.14;
        book.add(half);
      }
      const at = hipsRest.clone().add(new Vector3(0, LAP.top + 0.005, LAP.bookZ));
      const m = new Matrix4().makeRotationX(-0.35).setPosition(at); // tilted up toward his eyes
      return attachAtRest(rig, "Hips", shadows(book), m);
    },
  });

  // ---- headphones (JBL), fitted to the measured ears and crown; one as accessory, one for the music moment
  const headphones = (id: string, label: string, kind: "prop" | "accessory"): SceneObjectDef => ({
    id,
    kind,
    label,
    create: async () => {
      const hp = await loadGlb(`${baseUrl}headphones.glb`);
      const b = ownBox(hp);
      const size = b.getSize(new Vector3());
      const eL = lm("earL"), eR = lm("earR"), crown = lm("crown");
      const earMid = eL.clone().add(eR).multiplyScalar(0.5);
      const cupR = 0.045; // cup radius in the source model (m)
      const sx = (eL.distanceTo(eR) + 0.06) / size.x;
      const sy = (crown.y + 0.035 - (earMid.y - cupR)) / size.y;
      const s = Math.max(sx, sy);
      hp.scale.setScalar(s);
      hp.position.set(-(b.min.x + b.max.x) / 2 * s, -b.min.y * s, -(b.min.z + b.max.z) / 2 * s);
      const at = new Vector3(earMid.x, earMid.y - cupR * s, earMid.z + 0.005);
      return attachAtRest(rig, "Head", shadows(hp), new Matrix4().makeTranslation(at.x, at.y, at.z));
    },
  });
  defs.push(headphones("acc_headphones", "Headphones", "accessory"));
  defs.push(headphones("prop_headphones", "Headphones (music)", "prop"));

  // ---- hand-held props (right hand), authored in the measured hand frame
  defs.push({
    id: "prop_phone",
    kind: "prop",
    label: "Smartphone",
    create: () => {
      const g = new Group();
      const body = new Mesh(new BoxGeometry(0.15, 0.008, 0.071), mat("#1f2128", 0.35, 0.2));
      const screen = new Mesh(new BoxGeometry(0.138, 0.001, 0.063), new MeshStandardMaterial({ color: "#a9c8f5", emissive: "#2d4f86", emissiveIntensity: 0.6, roughness: 0.2 }));
      screen.position.y = 0.0045;
      g.add(body, screen);
      const { m } = handFrame(rig, -1, 0.07, 0.016);
      return attachAtRest(rig, "RightHand", shadows(g), m);
    },
  });
  defs.push({
    id: "prop_coffee_cup",
    kind: "prop",
    label: "Coffee cup",
    create: () => {
      const g = new Group();
      const cup = new Mesh(new CylinderGeometry(0.042, 0.034, 0.11, 28), mat("#f2ead9", 0.5));
      const sleeve = new Mesh(new CylinderGeometry(0.0425, 0.039, 0.038, 28, 1, true), mat("#b9805f", 0.8));
      const lid = new Mesh(new CylinderGeometry(0.044, 0.044, 0.012, 28), mat("#ffffff", 0.4));
      lid.position.y = 0.06;
      g.add(cup, sleeve, lid);
      const { m, thumbZ } = handFrame(rig, -1, 0.055, 0.048);
      // cup axis along the thumb side (Z), so it stands upright when the palm faces inward
      g.rotation.x = thumbZ > 0 ? Math.PI / 2 : -Math.PI / 2;
      return attachAtRest(rig, "RightHand", shadows(g), m);
    },
  });
  defs.push({
    id: "prop_microphone",
    kind: "prop",
    label: "Microphone",
    create: () => {
      const g = new Group();
      const handle = new Mesh(new CylinderGeometry(0.017, 0.013, 0.17, 20), mat("#25252b", 0.4, 0.3));
      const head = new Mesh(new SphereGeometry(0.031, 20, 14), mat("#9fa2a8", 0.35, 0.7));
      head.position.y = 0.105;
      g.add(handle, head);
      const { m, thumbZ } = handFrame(rig, -1, 0.05, 0.03);
      g.rotation.x = thumbZ > 0 ? Math.PI / 2 : -Math.PI / 2; // head on the thumb side
      return attachAtRest(rig, "RightHand", shadows(g), m);
    },
  });
  defs.push({
    id: "prop_map",
    kind: "prop",
    label: "Map",
    create: () => {
      const g = new Group();
      const paper = new Mesh(new BoxGeometry(0.003, 0.26, 0.36), mat("#efe6cf", 0.9));
      g.add(paper);
      const { m } = handFrame(rig, 1, 0.06, 0.02);
      return attachAtRest(rig, "LeftHand", shadows(g), m);
    },
  });

  // ---- acoustic guitar on a strap: body at the right hip, neck up to his left (Spine-attached)
  defs.push({
    id: "prop_guitar",
    kind: "prop",
    label: "Guitar",
    create: () => {
      const g = new Group();
      const wood = mat("#b9773f", 0.55), dark = mat("#3b2416", 0.6), hole = mat("#1a120c", 0.9);
      const lower = new Mesh(new CylinderGeometry(0.17, 0.17, 0.09, 36), wood);
      const upper = new Mesh(new CylinderGeometry(0.13, 0.13, 0.09, 36), wood);
      upper.position.x = 0.18;
      const h = new Mesh(new CylinderGeometry(0.042, 0.042, 0.092, 24), hole);
      h.position.x = 0.1;
      const neck = new Mesh(new BoxGeometry(0.46, 0.03, 0.05), dark);
      neck.position.set(0.52, 0.03, 0);
      const headstock = new Mesh(new BoxGeometry(0.1, 0.025, 0.07), dark);
      headstock.position.set(0.79, 0.03, 0);
      for (const m of [lower, upper, h]) m.rotation.x = 0; // cylinders' axis = local Y = the guitar's face normal
      g.add(lower, upper, h, neck, headstock);
      // local: X along the neck, Y out of the strings (toward the front), Z across
      const spine = rig.rest["Spine"].wp;
      const center = spine.clone().add(new Vector3(...GUITAR.body));
      const along = new Vector3(Math.cos(GUITAR.tilt), Math.sin(GUITAR.tilt), 0); // toward his left and up
      const m = frame(center, along, new Vector3(0, 0, 1));
      return attachAtRest(rig, "Spine", shadows(g), m);
    },
  });

  // ---- accessories
  defs.push({
    id: "acc_watch",
    kind: "accessory",
    label: "Wristwatch",
    create: () => {
      const n = "Left";
      const hand = rig.rest[`${n}Hand`].wp, fa = rig.rest[`${n}ForeArm`].wp;
      const dir = hand.clone().sub(fa).normalize();
      const pos = hand.clone().addScaledVector(dir, -0.035);
      const g = new Group();
      const band = new Mesh(new TorusGeometry(0.034, 0.007, 10, 32), mat("#2b2b2f", 0.6));
      band.scale.set(1, 0.8, 1.6);
      const face = new Mesh(new CylinderGeometry(0.019, 0.019, 0.009, 24), mat("#c9ccd2", 0.3, 0.8));
      face.rotation.x = Math.PI / 2;
      face.position.z = 0.0; // set below: on the back of the wrist
      g.add(band, face);
      // ring axis along the forearm; face on the back of the hand side (−palm)
      const back = rig.hand[n].p0.clone().negate();
      face.position.set(0, 0, 0);
      const m = frame(pos, back, dir); // X = back of wrist, Y = along forearm
      band.rotation.x = Math.PI / 2; // torus axis → local Y (forearm)
      face.rotation.set(0, 0, Math.PI / 2); // cylinder axis → local X (out of the wrist back)
      face.position.x = 0.028;
      const bone = rig.bones["CC_Base_L_ForearmTwist02"] ? "CC_Base_L_ForearmTwist02" : `${n}ForeArm`;
      return attachAtRest(rig, bone, shadows(g), m);
    },
  });
  defs.push({
    id: "acc_earbuds",
    kind: "accessory",
    label: "Earbuds",
    create: () => {
      const g = new Group();
      for (const name of ["earL", "earR"]) {
        const p = lm(name);
        const bud = new Mesh(new SphereGeometry(0.009, 14, 10), mat("#f5f5f5", 0.3));
        bud.position.copy(p).add(new Vector3(Math.sign(p.x) * 0.004, 0, 0.004));
        const stem = new Mesh(new CylinderGeometry(0.0035, 0.003, 0.03, 10), mat("#f5f5f5", 0.3));
        stem.position.copy(bud.position).add(new Vector3(0, -0.017, 0.004));
        g.add(bud, stem);
      }
      // positions are rest-world; attach the whole set to the head
      return attachAtRest(rig, "Head", shadows(g), new Matrix4());
    },
  });
  defs.push({
    id: "acc_glasses",
    kind: "accessory",
    label: "Signature glasses",
    // clear rectangular frames fitted to the measured eyes, nose bridge and ears (part of the signature look)
    create: () => attachAtRest(rig, "Head", buildGlasses(rig), new Matrix4()),
  });
  defs.push({
    id: "acc_scarf",
    kind: "accessory",
    label: "Scarf",
    create: () => {
      const neck = rig.rest["Neck"].wp;
      const chest = lm("chest");
      const g = new Group();
      const wool = mat("#7c3b46", 0.95);
      const loop = new Mesh(new TorusGeometry(0.085, 0.032, 12, 36), wool);
      loop.rotation.x = Math.PI / 2 + 0.25;
      loop.scale.set(1.08, 1, 1);
      loop.position.set(0, neck.y - 0.035, (neck.z + chest.z) / 2 - 0.01);
      const tail = new Mesh(new BoxGeometry(0.07, 0.26, 0.022), wool);
      tail.position.set(0.04, neck.y - 0.17, chest.z + 0.02);
      tail.rotation.z = 0.08;
      g.add(loop, tail);
      return attachAtRest(rig, "Spine2", shadows(g), new Matrix4());
    },
  });
  defs.push({
    id: "acc_backpack",
    kind: "accessory",
    label: "Backpack",
    create: () => {
      const sp2 = rig.rest["Spine2"].wp, chest = lm("chest");
      const back = sp2.z - (chest.z - sp2.z) * 0.95;
      const g = new Group();
      const fabric = mat("#3d5a73", 0.85), strapM = mat("#2c3e50", 0.8);
      const bag = new Mesh(new BoxGeometry(0.3, 0.4, 0.13), fabric);
      bag.position.set(0, sp2.y - 0.1, back - 0.07);
      g.add(bag);
      for (const s of [1, -1] as Side[]) {
        const sh = rig.rest[`${SN(s)}Arm`].wp;
        const strap = new Mesh(new BoxGeometry(0.045, 0.34, 0.012), strapM);
        strap.position.set(s * (Math.abs(sh.x) - 0.06), sh.y - 0.13, chest.z - 0.005);
        strap.rotation.x = -0.08;
        g.add(strap);
      }
      return attachAtRest(rig, "Spine2", shadows(g), new Matrix4());
    },
  });

  return defs;
}

export type { Quaternion };
