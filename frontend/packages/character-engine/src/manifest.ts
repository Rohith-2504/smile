import type { CharacterManifest } from "./types";

export class AssetsNotBuiltError extends Error {
  constructor(public readonly url: string, detail: string) {
    super(`Character assets not built yet (${url}): ${detail}`);
    this.name = "AssetsNotBuiltError";
  }
}

const REQUIRED_ARRAYS = ["outfits", "accessories", "props", "clips", "morphs"] as const;

/** Validates the parts of the manifest the runtime depends on. Throws a descriptive error. */
export function validateManifest(raw: unknown): CharacterManifest {
  if (!raw || typeof raw !== "object") throw new Error("manifest is not an object");
  const m = raw as Record<string, unknown>;
  if (typeof m.glb !== "string" || !m.glb) throw new Error("manifest.glb missing");
  for (const key of REQUIRED_ARRAYS) {
    if (!Array.isArray(m[key])) throw new Error(`manifest.${key} must be an array`);
  }
  if (!m.expressions || typeof m.expressions !== "object") throw new Error("manifest.expressions missing");
  const manifest = raw as CharacterManifest;
  if (!manifest.defaultOutfit && manifest.outfits.length) manifest.defaultOutfit = manifest.outfits[0].id;
  return manifest;
}

export async function fetchManifest(url: string, fetchImpl: typeof fetch = fetch): Promise<CharacterManifest> {
  let res: Response;
  try {
    res = await fetchImpl(url, { headers: { Accept: "application/json" } });
  } catch (e) {
    throw new AssetsNotBuiltError(url, `network error: ${(e as Error).message}`);
  }
  if (!res.ok) throw new AssetsNotBuiltError(url, `HTTP ${res.status}`);
  const text = await res.text();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new AssetsNotBuiltError(url, "response is not JSON (file probably missing)");
  }
  return validateManifest(json);
}

/** Resolves an asset path relative to the manifest URL. */
export function resolveAssetUrl(manifestUrl: string, file: string): string {
  const base = manifestUrl.slice(0, manifestUrl.lastIndexOf("/") + 1);
  return /^(https?:)?\//.test(file) ? file : base + file;
}
