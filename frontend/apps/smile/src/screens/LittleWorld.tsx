import { useEffect, useState } from "react";
import type { Mood } from "@smile/character-engine";
import { Stage, reactToPart, type StageEnv } from "../character/Stage";
import { useMave } from "../character/MaveProvider";
import { CollectionBrowser } from "../ui/CollectionBrowser";
import { Icon } from "../ui/Icon";

const WORLDS: { id: StageEnv; name: string; bg: string; desc: string; clip: string; prop: string }[] = [
  { id: "room", name: "Warm Living Room", bg: "linear-gradient(135deg, #fff8f0 0%, #f1e6db 100%)", desc: "Natural daylight, wooden sideboard, zero alarms, total chill.", clip: "wave", prop: "" },
  { id: "cafe", name: "Corner Cafe", bg: "linear-gradient(135deg, #f7ede2 0%, #e4d4c3 100%)", desc: "Warm espresso bar, stoneware textures, and calm booths.", clip: "thumbs_up", prop: "prop_coffee_cup" },
  { id: "garden", name: "Green Garden", bg: "linear-gradient(135deg, #f3f9f2 0%, #d4ead6 100%)", desc: "Soft sunlit grass canopy with unhurried afternoon breeze.", clip: "dance_groove", prop: "" },
  { id: "rainy", name: "Rainy Garden", bg: "linear-gradient(135deg, #eef2f7 0%, #d4dfec 100%)", desc: "Quiet outdoor monsoon drizzle over lush garden paths.", clip: "sing_sway", prop: "" },
];

const VALID_MOODS: Record<string, Mood> = {
  happy: "happy",
  calm: "calm",
  tired: "tired",
  meh: "meh",
  stressed: "stressed",
  low: "low",
  playful: "playful",
  caring: "calm",
  chill: "calm",
  inspired: "happy",
  thoughtful: "calm",
};

export function LittleWorld() {
  const { instance, controller } = useMave();
  const [worldId, setWorldId] = useState<StageEnv>("cafe");
  const [activeThemeName, setActiveThemeName] = useState<string>("Corner Cafe · Fresh Morning Roast");
  const w = WORLDS.find((x) => x.id === worldId) ?? WORLDS[0];

  useEffect(() => {
    window.dispatchEvent(new CustomEvent("smile:set-env", { detail: worldId }));
  }, [worldId]);

  const enterWorld = (next: (typeof WORLDS)[number], themeLabel?: string, moodKey?: string) => {
    setWorldId(next.id);
    setActiveThemeName(themeLabel ?? next.name);
    if (controller) {
      if (moodKey && VALID_MOODS[moodKey]) controller.setMood(VALID_MOODS[moodKey]);
      controller.playAnimation(next.clip, { forMs: 6000 });
    }
    if (instance && next.prop) instance.setProp(next.prop, true);
  };

  return (
    <div className="page world">
      <header className="page-hero">
        <p className="eyebrow">My Little World</p>
        <h1 className="display">Pick a cozy corner for Mini Mave.</h1>
        <p className="lede">Switch among realistic spaces and explore 110+ mood-matched atmosphere themes.</p>
      </header>

      <div className="chips" style={{ marginBottom: 16 }}>
        {WORLDS.map((item) => (
          <button key={item.id} type="button" className={item.id === worldId ? "chip on" : "chip"} onClick={() => enterWorld(item)}>
            {item.name}
          </button>
        ))}
      </div>

      <div
        style={{
          background: w.bg,
          color: "var(--ink)",
          borderRadius: 24,
          padding: 20,
          border: "1px solid var(--line)",
          transition: "background 0.4s ease",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
          <div>
            <strong style={{ fontSize: "1.15em" }}>{activeThemeName}</strong>
            <p style={{ margin: "2px 0 0", opacity: 0.85 }}>{w.desc}</p>
          </div>
          <button
            type="button"
            className="btn small"
            onClick={() => controller?.playAnimation(w.clip, { forMs: 6000 })}
          >
            <Icon name="sparkles" size={16} /> React here
          </button>
        </div>
        <div style={{ height: 460, maxWidth: 680, margin: "0 auto", borderRadius: 20, overflow: "hidden" }}>
          <Stage framing="full" environment={worldId} onPart={(p) => controller && reactToPart(p, instance, (c) => controller.playAnimation(c))} />
        </div>
      </div>

      <section className="band" style={{ marginTop: 28 }}>
        <CollectionBrowser
          collection="environments_themes"
          title="Environment Variations & Themes"
          subtitle="110 curated lighting, time-of-day, and ambience pairings."
          actionLabel="Apply Atmosphere"
          initialLimit={9}
          onAction={(item) => {
            const envKey = (item.meta?.env as StageEnv | undefined) ?? "room";
            const match = WORLDS.find((x) => x.id === envKey) ?? WORLDS[0];
            enterWorld(match, item.title, item.mood || undefined);
          }}
        />
      </section>
    </div>
  );
}
