import { useState } from "react";
import type { Mood } from "@smile/character-engine";
import { Stage, reactToPart, type StageEnv } from "../character/Stage";
import { useMave } from "../character/MaveProvider";
import { useExperience } from "../lib/experience";
import { CollectionBrowser } from "../ui/CollectionBrowser";
import { Icon, type IconName } from "../ui/Icon";

const WORLDS: { id: StageEnv; name: string; icon: IconName; desc: string; clip: string; prop: string }[] = [
  { id: "room", name: "Warm Living Room", icon: "room", desc: "Natural daylight, wooden sideboard, zero alarms, total chill.", clip: "wave", prop: "" },
  { id: "cafe", name: "Corner Cafe", icon: "coffee", desc: "Warm espresso bar, stoneware textures, and calm booths.", clip: "thumbs_up", prop: "prop_coffee_cup" },
  { id: "garden", name: "Green Garden", icon: "garden", desc: "Soft sunlit grass canopy with unhurried afternoon breeze.", clip: "dance_groove", prop: "" },
  { id: "rainy", name: "Rainy Garden", icon: "rain", desc: "Quiet outdoor monsoon drizzle over lush garden paths.", clip: "sing_sway", prop: "" },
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
  const { environment, pendingEnvironment, switchEnvironment } = useExperience();
  const activeEnv = pendingEnvironment ?? environment;
  const [activeThemeName, setActiveThemeName] = useState<string>("Corner Cafe · Fresh Morning Roast");
  const w = WORLDS.find((x) => x.id === environment) ?? WORLDS[0];

  const enterWorld = (next: (typeof WORLDS)[number], themeLabel?: string, moodKey?: string) => {
    switchEnvironment(next.id);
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
        <h1 className="display">Pick a cozy corner for Boss.</h1>
        <p className="lede">Switch among realistic spaces and explore 110+ mood-matched atmosphere themes.</p>
      </header>

      <div className="chips world-selector" role="group" aria-label="Choose environment">
        {WORLDS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={item.id === activeEnv}
            className={item.id === activeEnv ? "chip on" : "chip"}
            onClick={() => enterWorld(item)}
          >
            <Icon name={item.icon} size={15} />
            <span>{item.name}</span>
          </button>
        ))}
      </div>

      <section className={`world-showcase world-theme-${environment}`}>
        <div className="world-showcase-head">
          <div>
            <strong className="world-showcase-title">{activeThemeName}</strong>
            <p className="world-showcase-desc muted">{w.desc}</p>
          </div>
          <button
            type="button"
            className="btn small"
            onClick={() => controller?.playAnimation(w.clip, { forMs: 6000 })}
          >
            <Icon name="sparkles" size={16} /> React here
          </button>
        </div>
        <div className="world-stage-frame">
          <Stage
            framing="full"
            environment={environment}
            onPart={(p) => controller && reactToPart(p, instance, (c) => controller.playAnimation(c))}
          />
        </div>
      </section>

      <section className="band band-spaced">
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
