import { describe, expect, it } from "vitest";
import lib from "../src/library.ts?raw";
import py from "../../../../backend/app/content/clips.py?raw";

// The owner dashboard lets the site owner hide animations; its list lives in the backend (backend/app/content/clips.py).
// This keeps that list in step with the clips the character actually has.
describe("backend clip catalogue", () => {
  it("matches the motion library", () => {
    const libIds = [...lib.matchAll(/add\("([a-z0-9_]+)", "[^"]+", "[a-z_]+"/g)].map((m) => m[1]).sort();
    const pyIds = [...py.matchAll(/"id": "([a-z0-9_]+)"/g)].map((m) => m[1]).filter((id) => id !== "performance").sort();
    expect(libIds.length).toBeGreaterThan(50);
    expect(pyIds).toEqual(libIds);
  });
});
