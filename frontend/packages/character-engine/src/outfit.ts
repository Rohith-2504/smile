import type { Object3D } from "three";
import type { SceneObjectRegistry } from "./registry";
import type { CharacterManifest } from "./types";

/**
 * Pure visibility resolution for wardrobe nodes. Returns node name → visible.
 * Covers every garment in any outfit, every accessory and every prop named in the manifest.
 * - Garments: visible only if in the selected outfit.
 * - Accessories: explicit user toggles win; otherwise default flag OR included by the outfit.
 * - Props: visible only if in `activeProps` (from the playing clip or a user toggle).
 */
export function resolveVisibility(
  manifest: CharacterManifest,
  outfitId: string,
  accessoryOverrides: Record<string, boolean>,
  activeProps: ReadonlySet<string>,
): Record<string, boolean> {
  const outfit = manifest.outfits.find((o) => o.id === outfitId);
  const vis: Record<string, boolean> = {};
  for (const o of manifest.outfits) for (const g of o.garments) vis[g] = false;
  if (outfit) for (const g of outfit.garments) vis[g] = true;
  const outfitAcc = new Set(outfit?.accessories ?? []);
  for (const a of manifest.accessories) {
    vis[a.id] = accessoryOverrides[a.id] ?? (Boolean(a.default) || outfitAcc.has(a.id));
  }
  for (const id of outfitAcc) if (!(id in vis)) vis[id] = accessoryOverrides[id] ?? true;
  for (const p of manifest.props) vis[p.id] = activeProps.has(p.id);
  for (const p of activeProps) vis[p] = true;
  return vis;
}

/**
 * OutfitController: toggles node visibility only. Never reloads the model, never touches the
 * skeleton, so animation and expression state are preserved across outfit changes.
 */
export class OutfitController {
  private _outfit: string;
  private overrides: Record<string, boolean> = {};
  private clipProps = new Set<string>();
  private userProps = new Set<string>();
  readonly missingNodes = new Set<string>();

  constructor(
    private readonly root: Object3D,
    private readonly manifest: CharacterManifest,
    /** Props/accessories live in the registry (created on first use); garments are model nodes. */
    private readonly registry?: SceneObjectRegistry,
  ) {
    this._outfit = manifest.defaultOutfit;
    this.apply();
  }

  get outfit(): string {
    return this._outfit;
  }

  setOutfit(id: string): void {
    if (!this.manifest.outfits.some((o) => o.id === id)) {
      console.warn(`[character-engine] unknown outfit "${id}"`);
      return;
    }
    this._outfit = id;
    this.apply();
  }

  setAccessory(id: string, visible: boolean): void {
    this.overrides[id] = visible;
    this.apply();
  }

  isAccessoryVisible(id: string): boolean {
    return this.current()[id] ?? false;
  }

  setClipProps(props: readonly string[]): void {
    this.clipProps = new Set(props);
    this.apply();
  }

  setUserProp(id: string, visible: boolean): void {
    if (visible) this.userProps.add(id);
    else this.userProps.delete(id);
    this.apply();
  }

  get userPropIds(): string[] {
    return [...this.userProps];
  }

  current(): Record<string, boolean> {
    return resolveVisibility(this.manifest, this._outfit, this.overrides, new Set([...this.clipProps, ...this.userProps]));
  }

  private apply(): void {
    for (const [name, visible] of Object.entries(this.current())) {
      if (this.registry?.has(name)) {
        this.registry.setVisible(name, visible);
        continue;
      }
      const node = this.root.getObjectByName(name);
      if (!node) {
        if (!this.missingNodes.has(name)) console.warn(`[character-engine] node "${name}" not found in GLB`);
        this.missingNodes.add(name);
        continue;
      }
      node.visible = visible;
    }
  }
}
