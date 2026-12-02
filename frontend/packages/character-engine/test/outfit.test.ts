import { Group, Object3D } from "three";
import { describe, expect, it } from "vitest";
import { OutfitController, resolveVisibility } from "../src/outfit";
import { validateManifest } from "../src/manifest";
import type { CharacterManifest } from "../src/types";

const manifest: CharacterManifest = validateManifest({
  version: "0.1.0",
  character: "minimave",
  glb: "minimave_v0.glb",
  defaultOutfit: "casual",
  outfits: [
    { id: "casual", label: "Casual", garments: ["gar_jacket_tan", "gar_tee_black", "gar_jeans"] },
    { id: "winter", label: "Winter", garments: ["gar_layered_jacket", "gar_jeans"], accessories: ["acc_scarf"] },
  ],
  accessories: [
    { id: "acc_glasses", label: "Glasses", default: true },
    { id: "acc_scarf", label: "Scarf" },
    { id: "acc_helmet_moto", label: "Helmet" },
  ],
  props: [{ id: "prop_guitar", label: "Guitar" }],
  clips: [],
  morphs: [],
  expressions: { neutral: {} },
});

function scene(): Group {
  const root = new Group();
  for (const n of ["gar_jacket_tan", "gar_tee_black", "gar_jeans", "gar_layered_jacket", "acc_glasses", "acc_scarf", "acc_helmet_moto", "prop_guitar", "body"]) {
    const o = new Object3D();
    o.name = n;
    root.add(o);
  }
  return root;
}

const vis = (root: Group, n: string) => root.getObjectByName(n)!.visible;

describe("resolveVisibility", () => {
  it("shows only the selected outfit's garments", () => {
    const v = resolveVisibility(manifest, "winter", {}, new Set());
    expect(v.gar_layered_jacket).toBe(true);
    expect(v.gar_jeans).toBe(true);
    expect(v.gar_jacket_tan).toBe(false);
    expect(v.acc_scarf).toBe(true);
    expect(v.acc_glasses).toBe(true);
    expect(v.acc_helmet_moto).toBe(false);
    expect(v.prop_guitar).toBe(false);
  });

  it("user accessory overrides win over defaults", () => {
    const v = resolveVisibility(manifest, "winter", { acc_glasses: false, acc_scarf: false }, new Set());
    expect(v.acc_glasses).toBe(false);
    expect(v.acc_scarf).toBe(false);
  });
});

describe("OutfitController", () => {
  it("toggles visibility without touching other nodes", () => {
    const root = scene();
    const body = root.getObjectByName("body")!;
    const ctl = new OutfitController(root, manifest);
    expect(vis(root, "gar_jacket_tan")).toBe(true);
    expect(vis(root, "gar_layered_jacket")).toBe(false);
    ctl.setOutfit("winter");
    expect(vis(root, "gar_jacket_tan")).toBe(false);
    expect(vis(root, "gar_layered_jacket")).toBe(true);
    expect(vis(root, "acc_scarf")).toBe(true);
    expect(body.visible).toBe(true);
    expect(root.getObjectByName("body")).toBe(body); // same object: no reload
  });

  it("ignores unknown outfits and records missing nodes", () => {
    const root = new Group();
    const ctl = new OutfitController(root, manifest);
    ctl.setOutfit("does_not_exist");
    expect(ctl.outfit).toBe("casual");
    expect(ctl.missingNodes.has("gar_jacket_tan")).toBe(true);
  });

  it("shows props for clips and user toggles", () => {
    const root = scene();
    const ctl = new OutfitController(root, manifest);
    ctl.setClipProps(["prop_guitar"]);
    expect(vis(root, "prop_guitar")).toBe(true);
    ctl.setClipProps([]);
    expect(vis(root, "prop_guitar")).toBe(false);
    ctl.setUserProp("prop_guitar", true);
    expect(vis(root, "prop_guitar")).toBe(true);
  });
});

describe("manifest", () => {
  it("rejects invalid manifests", () => {
    expect(() => validateManifest({})).toThrow();
    expect(() => validateManifest({ glb: "x.glb", outfits: [] })).toThrow();
  });
});
