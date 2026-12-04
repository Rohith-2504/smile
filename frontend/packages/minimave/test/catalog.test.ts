import { describe, expect, it } from "vitest";
import lib from "../src/library.ts?raw";
import { MOCAP_DANCES } from "../src/dances";
import { mocapName } from "../src/mocap";
import py from "../../../../backend/app/content/clips.py?raw";

describe("backend clip catalogue", () => {
  it("matches the motion library plus enabled mocap clips", () => {
    const libIds = [...lib.matchAll(/add\("([a-z0-9_]+)", "[^"]+", "[a-z_]+"/g)].map((m) => m[1]);
    const mocapIds = MOCAP_DANCES.filter((d) => d.enabled).map((d) => d.id);
    const expectedIds = [...new Set([...libIds, ...mocapIds])].sort();
    const pyIds = [...py.matchAll(/"id": "([a-z0-9_]+)"/g)]
      .map((m) => m[1])
      .filter((id) => id !== "performance")
      .sort();
    expect(expectedIds.length).toBeGreaterThan(35);
    expect(pyIds).toEqual(expectedIds);
  });

  it("maps Mixamo, Unreal, Microsoft Rocketbox Biped, and Quaternius Rigify bones", () => {
    expect(mocapName("mixamorig:LeftArm")).toBe("LeftArm");
    expect(mocapName("upperarm_l")).toBe("LeftArm");
    expect(mocapName("Bip01 Pelvis")).toBe("Hips");
    expect(mocapName("Bip01_L_UpperArm")).toBe("LeftArm");
    expect(mocapName("Bip01 R Finger12")).toBe("RightHandIndex3");
    expect(mocapName("DEF-hips")).toBe("Hips");
    expect(mocapName("DEF-upper_arm.L")).toBe("LeftArm");
    expect(mocapName("DEF-f_middle.02.R")).toBe("RightHandMiddle2");
  });
});
