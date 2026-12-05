import { bunnyBrain, type BunnyMoment } from "./bunnyBrain";
import { BUNNY_EXPRESSIONS, normalizeBunnySettings, type BunnySettings } from "../lib/bunnyMoods";

/**
 * Live preview for the owner's /me → "Bunny Character Controls": /me sends commands on a BroadcastChannel and the
 * site open in another tab of the *same browser* acts them out on the real 3D bunny. A BroadcastChannel never leaves
 * the browser and only reaches pages of this same site, so visitors can't be driven from outside; settings sent here
 * are a preview only (saving goes through the owner-authenticated API).
 */
export const BUNNY_PREVIEW_CHANNEL = "smile-bunny-preview";

type Msg =
  | { type: "ping" }
  | { type: "expression"; name: string | null }
  | { type: "clip"; id: string }
  | { type: "touch"; region: string; gesture: string }
  | { type: "moment"; kind: BunnyMoment }
  | { type: "music"; playing: boolean; upbeat?: boolean }
  | { type: "settings"; settings: unknown }
  | { type: "reset" };

const MOMENTS: BunnyMoment[] = ["greet", "win", "lose", "compliment", "surprise", "world", "goodnight"];
const REGIONS = ["head", "ear_left", "ear_right", "nose", "cheek", "eye", "paw_left", "paw_right", "belly", "feet", "tail"];
const GESTURES = ["tap", "double_tap", "long_press", "stroke"];

/** Starts listening; returns a stop function. `saved()` gives the owner's saved settings (for "reset"). */
export function listenForBunnyPreview(saved: () => BunnySettings): () => void {
  if (typeof BroadcastChannel === "undefined") return () => undefined;
  const ch = new BroadcastChannel(BUNNY_PREVIEW_CHANNEL);
  const reply = (status: string) => {
    const inst = bunnyBrain().instance;
    ch.postMessage({
      type: "pong",
      ready: !!inst,
      rig: !!bunnyBrain().rig,
      status,
      expressions: inst ? BUNNY_EXPRESSIONS.filter((n) => n in inst.manifest.expressions) : [],
      clips: inst ? inst.manifest.clips.map((c) => c.id).filter((id) => inst.animation.has(id)) : [],
      state: inst?.sm.state ?? null,
    });
  };
  ch.onmessage = (e: MessageEvent<Msg>) => {
    const m = e.data;
    if (!m || typeof m !== "object" || typeof m.type !== "string") return;
    const brain = bunnyBrain();
    const inst = brain.instance;
    if (m.type === "ping") return reply("ok");
    if (!inst) return reply("The bunny isn't loaded in this tab yet. Open a page that shows it (Home).");
    switch (m.type) {
      case "expression":
        if (m.name === null) brain.show(null, "preview");
        else if (!brain.show(String(m.name), "preview")) return reply(`Unknown face "${m.name}".`);
        break;
      case "clip":
        if (!inst.playClip(String(m.id)).accepted) return reply(`Couldn't play "${m.id}" right now (busy or missing).`);
        break;
      case "touch":
        if (!REGIONS.includes(m.region) || !GESTURES.includes(m.gesture)) return reply("Unknown touch.");
        if (!brain.rig) return reply("This character has no touch reactions.");
        brain.rig.react(m.region as never, m.gesture as never);
        break;
      case "moment":
        if (!MOMENTS.includes(m.kind)) return reply("Unknown moment.");
        brain.moment(m.kind);
        break;
      case "music":
        brain.music(!!m.playing, !!m.upbeat);
        break;
      case "settings":
        brain.applySettings(normalizeBunnySettings(m.settings));
        break;
      case "reset":
        brain.show(null, "preview");
        brain.music(false);
        brain.applySettings(saved());
        break;
      default:
        return;
    }
    reply("ok");
  };
  return () => ch.close();
}
