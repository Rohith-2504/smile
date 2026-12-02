import { Group, Mesh, Object3D } from "three";
import { describe, expect, it } from "vitest";
import { SceneObjectRegistry } from "../src/registry";

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("SceneObjectRegistry", () => {
  it("creates nothing until an object is first shown, then caches it", async () => {
    const root = new Group();
    let created = 0;
    const reg = new SceneObjectRegistry(root, [
      { id: "prop_cup", kind: "prop", label: "Cup", create: () => { created++; const m = new Mesh(); root.add(m); return m; } },
    ]);
    expect(created).toBe(0);
    expect(root.children).toHaveLength(0);
    reg.setVisible("prop_cup", true);
    await flush();
    expect(created).toBe(1);
    expect(root.getObjectByName("prop_cup")?.visible).toBe(true);
    reg.setVisible("prop_cup", false);
    reg.setVisible("prop_cup", true);
    await flush();
    expect(created).toBe(1); // cached, not re-created
  });

  it("respects a hide that arrives while the object is still loading", async () => {
    const root = new Group();
    const reg = new SceneObjectRegistry(root, [
      { id: "prop_slow", kind: "prop", label: "Slow", create: () => new Promise<Object3D>((r) => setTimeout(() => { const m = new Mesh(); root.add(m); r(m); }, 5)) },
    ]);
    reg.setVisible("prop_slow", true);
    reg.setVisible("prop_slow", false);
    await new Promise((r) => setTimeout(r, 20));
    expect(root.getObjectByName("prop_slow")?.visible).toBe(false);
  });

  it("audit removes anything that is neither the character nor a registered object", async () => {
    const root = new Group();
    const body = new Mesh();
    body.name = "body";
    root.add(body);
    const reg = new SceneObjectRegistry(root, [
      { id: "prop_cup", kind: "prop", label: "Cup", create: () => { const m = new Mesh(); body.add(m); return m; } },
    ]);
    reg.setVisible("prop_cup", true);
    await flush();
    const stray = new Mesh();
    stray.name = "sample_dog";
    root.add(stray);
    expect(reg.audit()).toEqual(["sample_dog"]);
    expect(root.getObjectByName("sample_dog")).toBeUndefined();
    expect(root.getObjectByName("prop_cup")).toBeDefined();
    expect(root.getObjectByName("body")).toBe(body);
    expect(reg.audit()).toEqual([]);
  });

  it("ignores ids it does not know", () => {
    const reg = new SceneObjectRegistry(new Group(), []);
    expect(() => reg.setVisible("prop_unknown", true)).not.toThrow();
    expect(reg.has("prop_unknown")).toBe(false);
  });
});
