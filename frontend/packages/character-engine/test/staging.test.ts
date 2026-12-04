import { describe, expect, it } from "vitest";
import {
  CHARACTER_RADIUS_M,
  ENVIRONMENT_STAGING,
  clearanceToBox,
  resolveEnvironmentPlacement,
  type StageEnvironmentId,
} from "../src/staging";
import { characterForward } from "../src/forward";

const ENVS: StageEnvironmentId[] = ["room", "cafe", "garden", "rainy"];

describe("environment-aware character staging & collision solver", () => {
  it("places the character at a clear, grounded anchor with zero furniture overlap in every environment", () => {
    for (const env of ENVS) {
      const r = resolveEnvironmentPlacement(env);
      expect(r.position[1]).toBe(0);
      expect(r.floorY).toBe(0);
      expect(r.collided).toEqual([]);
      expect(r.minClearance).toBeGreaterThanOrEqual(0.25);
      for (const obs of ENVIRONMENT_STAGING[env].obstacles) {
        expect(clearanceToBox(r.position[0], r.position[2], obs, CHARACTER_RADIUS_M)).toBeGreaterThan(0.2);
      }
    }
  });

  it("pushes a colliding test coordinate cleanly outside furniture obstacles while preserving floor grounding", () => {
    // Coords directly inside the Living Room coffee table (0.23..1.39, -0.70..0.46)
    const r = resolveEnvironmentPlacement("room", [0.45, -0.1]);
    expect(r.collided).toContain("coffee_table");
    expect(r.minClearance).toBeGreaterThanOrEqual(0);
    expect(r.position[1]).toBe(0);
  });

  it("provides curated environment-appropriate poses and valid camera presets for all environments", () => {
    for (const env of ENVS) {
      const spec = ENVIRONMENT_STAGING[env];
      expect(spec.poses.length).toBeGreaterThanOrEqual(5);
      expect(spec.poses.some((p) => p.clip === spec.defaultPose)).toBe(true);
      expect(spec.camera.mobileMargin).toBeGreaterThan(0.1);
      expect(spec.camera.desktopMargin).toBeGreaterThan(0.1);
      const fwd = characterForward(spec.yaw);
      expect(Math.hypot(fwd.x, fwd.y, fwd.z)).toBeCloseTo(1, 5);
    }
  });
});
