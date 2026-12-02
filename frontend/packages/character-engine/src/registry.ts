import type { BufferGeometry, Material, Mesh, Object3D, Texture } from "three";

/**
 * Scene-object registry: the only way anything besides the character model enters the scene.
 *
 * - Every prop, accessory or piece of furniture is a registered definition with a factory.
 * - Nothing is created or loaded until it is first shown (explicit user choice, or a clip/moment the
 *   user started); hiding keeps the instance cached; dispose() frees GPU memory.
 * - `audit()` walks the character root and removes (and reports) any node that is neither part of the
 *   character model captured at start-up nor a registered instance — so a stray import, sample asset or
 *   demo object can never silently appear.
 */
export interface SceneObjectDef {
  id: string;
  kind: "prop" | "accessory" | "furniture";
  label: string;
  /** Creates the object and attaches it where it belongs (bone or stage). Returns it, or null if unavailable. */
  create: () => Promise<Object3D | null> | Object3D | null;
}

export type ObjectStatus = "unloaded" | "loading" | "ready" | "failed";

export class SceneObjectRegistry {
  private readonly defs = new Map<string, SceneObjectDef>();
  private readonly instances = new Map<string, Object3D>();
  private readonly pending = new Map<string, Promise<Object3D | null>>();
  private readonly status = new Map<string, ObjectStatus>();
  private readonly wanted = new Map<string, boolean>();
  private readonly coreNodes = new Set<Object3D>();
  private listeners = new Set<() => void>();

  constructor(private readonly root: Object3D, defs: SceneObjectDef[] = []) {
    for (const d of defs) this.defs.set(d.id, d);
    // everything present now is the character model itself
    root.traverse((o) => this.coreNodes.add(o));
  }

  has(id: string): boolean {
    return this.defs.has(id);
  }
  list(): SceneObjectDef[] {
    return [...this.defs.values()];
  }
  statusOf(id: string): ObjectStatus {
    return this.status.get(id) ?? "unloaded";
  }
  isVisible(id: string): boolean {
    return Boolean(this.wanted.get(id)) && this.instances.get(id)?.visible === true;
  }
  /** Ids currently instantiated (loaded at least once). */
  loaded(): string[] {
    return [...this.instances.keys()];
  }
  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Show or hide a registered object. Showing creates/loads it on first use. */
  setVisible(id: string, visible: boolean): void {
    if (!this.defs.has(id)) return;
    this.wanted.set(id, visible);
    const inst = this.instances.get(id);
    if (inst) {
      inst.visible = visible;
      return;
    }
    if (visible) void this.ensure(id);
  }

  private async ensure(id: string): Promise<Object3D | null> {
    const existing = this.instances.get(id);
    if (existing) return existing;
    const inflight = this.pending.get(id);
    if (inflight) return inflight;
    const def = this.defs.get(id)!;
    this.status.set(id, "loading");
    this.emit();
    const p = Promise.resolve()
      .then(() => def.create())
      .then((obj) => {
        this.pending.delete(id);
        if (!obj) {
          this.status.set(id, "failed");
          this.emit();
          return null;
        }
        obj.name = id;
        obj.userData.registryId = id;
        obj.visible = Boolean(this.wanted.get(id));
        this.instances.set(id, obj);
        this.status.set(id, "ready");
        this.emit();
        return obj;
      })
      .catch((e: unknown) => {
        this.pending.delete(id);
        this.status.set(id, "failed");
        console.warn(`[character-engine] scene object "${id}" failed to load`, e);
        this.emit();
        return null;
      });
    this.pending.set(id, p);
    return p;
  }

  /**
   * Remove any node that is not part of the character model and not a registered instance.
   * Returns the names of what was removed (empty = the scene is clean).
   */
  audit(): string[] {
    const allowed = new Set<Object3D>();
    for (const inst of this.instances.values()) inst.traverse((o) => allowed.add(o));
    const strays: Object3D[] = [];
    this.root.traverse((o) => {
      if (this.coreNodes.has(o) || allowed.has(o)) return;
      // children of a stray are removed with it
      if (o.parent && !this.coreNodes.has(o.parent) && !allowed.has(o.parent)) return;
      strays.push(o);
    });
    for (const s of strays) {
      console.warn(`[character-engine] removed unregistered scene object "${s.name || s.type}"`);
      s.removeFromParent();
    }
    return strays.map((s) => s.name || s.type);
  }

  dispose(): void {
    for (const inst of this.instances.values()) {
      inst.removeFromParent();
      inst.traverse((o) => {
        const m = o as Mesh;
        if (!m.isMesh) return;
        (m.geometry as BufferGeometry | undefined)?.dispose();
        for (const mat of ([] as Material[]).concat(m.material ?? [])) {
          for (const v of Object.values(mat)) if ((v as Texture | null)?.isTexture) (v as Texture).dispose();
          mat.dispose();
        }
      });
    }
    this.instances.clear();
    this.status.clear();
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }
}
