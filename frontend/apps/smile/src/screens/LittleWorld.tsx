import { useEffect, useRef, useState } from "react";
import { reducedMotion, usePrefs } from "../lib/prefs";
import type { Mood } from "@smile/character-engine";
import { Stage, reactToPart, type StageEnv } from "../character/Stage";
import { bunnyBrain } from "../character/bunnyBrain";
import { useMave } from "../character/MaveProvider";
import { useExperience } from "../lib/experience";
import { CollectionBrowser } from "../ui/CollectionBrowser";
import { Icon, type IconName } from "../ui/Icon";

const WORLDS: { id: StageEnv; name: string; short: string; icon: IconName; desc: string; clip: string; prop: string }[] = [
  { id: "room", name: "Warm Living Room", short: "Room", icon: "room", desc: "Natural daylight, warm wood, and an unhurried afternoon.", clip: "wave", prop: "" },
  { id: "cafe", name: "Corner Cafe", short: "Cafe", icon: "coffee", desc: "Soft cafe light, stoneware textures, and a quiet booth.", clip: "thumbs_up", prop: "prop_coffee_cup" },
  { id: "garden", name: "Green Garden", short: "Garden", icon: "garden", desc: "A leafy canopy, sunlit grass, and a little breeze.", clip: "dance_groove", prop: "" },
  { id: "rainy", name: "Rainy Garden", short: "Rain", icon: "rain", desc: "A calm garden under gentle monsoon rain.", clip: "sing_sway", prop: "" },
  { id: "picnic", name: "Picnic Grove", short: "Picnic", icon: "backpack", desc: "A checkered blanket, garden treats, and a waterfall tucked into the trees.", clip: "happy_bounce", prop: "" },
];

// "React here" cycles through these (skipping any clip the loaded character doesn't have)
const REACTIONS = ["happy_jump", "wave_big", "dance_hop", "clap", "spin", "cheer", "ear_wiggle", "dance_shuffle", "excited", "dance_wiggle", "bow", "sway_sing"];
// small things the character does on its own while nobody is interacting
const AMBIENT = ["look_around", "look_visitor", "curious", "ear_wiggle", "head_nod", "scratch_head", "wave", "idle_casual_forward"];

const VALID_MOODS: Record<string, Mood> = {
  happy: "happy", calm: "calm", tired: "tired", meh: "meh", stressed: "stressed", low: "low",
  playful: "playful", caring: "calm", chill: "calm", inspired: "happy", thoughtful: "calm",
};

export function LittleWorld() {
  const { instance, controller } = useMave();
  const { environment, pendingEnvironment, switchEnvironment } = useExperience();
  const activeEnv = pendingEnvironment ?? environment;
  const [themeName, setThemeName] = useState<string | null>(null);
  const world = WORLDS.find((x) => x.id === activeEnv) ?? WORLDS[0];
  const calm = reducedMotion(usePrefs());
  const lastTouch = useRef(Date.now());
  const reactIdx = useRef(0);

  /** Play the next reaction the character actually has; returns false if none exist. */
  const react = () => {
    if (!controller) return;
    lastTouch.current = Date.now();
    const order = [world.clip, ...REACTIONS.filter((c) => c !== world.clip)];
    for (let i = 0; i < order.length; i++) {
      const clip = order[reactIdx.current++ % order.length];
      if (controller.playAnimation(clip, { forMs: 5000 })) return;
    }
  };

  // Ambient life: every 9–15 s of quiet, a small gesture (not with reduced motion, not in a hidden tab).
  useEffect(() => {
    if (!controller || calm) return;
    let timer = 0;
    const tick = () => {
      timer = window.setTimeout(() => {
        if (document.visibilityState === "visible" && Date.now() - lastTouch.current > 8000) {
          // try a few in random order; skip clips this character doesn't have
          const pool = [...AMBIENT].sort(() => Math.random() - 0.5);
          pool.some((clip) => controller.playAnimation(clip, { forMs: 3500 }));
        }
        tick();
      }, 9000 + Math.random() * 6000);
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [controller, calm]);

  const enterWorld = (next: (typeof WORLDS)[number], themeLabel?: string, moodKey?: string) => {
    const previousProp = WORLDS.find((item) => item.id === activeEnv)?.prop;
    switchEnvironment(next.id);
    setThemeName(themeLabel && themeLabel !== next.name ? themeLabel : null);
    if (controller) {
      if (moodKey && VALID_MOODS[moodKey]) controller.setMood(VALID_MOODS[moodKey]);
      if (!controller.playAnimation(next.clip, { forMs: 6000 })) REACTIONS.some((clip) => controller.playAnimation(clip, { forMs: 5000 }));
      lastTouch.current = Date.now();
    }
    bunnyBrain().moment("world");
    if (instance && previousProp && previousProp !== next.prop) instance.setProp(previousProp, false);
    if (instance && next.prop) instance.setProp(next.prop, true);
  };

  return (
    <section className={`world-immersive world-theme-${activeEnv}`} aria-label="Little World environments">
      <div className="world-scene" aria-label={`${world.name} 3D environment`}>
        <Stage
          framing="world"
          environment={activeEnv}
          className="world-full-stage"
          onPart={(part) => {
            lastTouch.current = Date.now();
            if (controller && !bunnyBrain().rig) reactToPart(part, instance, (clip) => controller.playAnimation(clip));
          }}
        />
      </div>

      <header className="world-overlay world-heading">
        <span className="world-kicker"><Icon name="flower" size={14} /> My Little World</span>
        <h1>{themeName ?? world.name}</h1>
        <p>{world.desc}</p>
      </header>

      <nav className="world-overlay world-environments" aria-label="Choose environment">
        {WORLDS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-label={item.name}
            aria-current={item.id === activeEnv ? "page" : undefined}
            aria-pressed={item.id === activeEnv}
            className={item.id === activeEnv ? "world-environment on" : "world-environment"}
            onClick={() => enterWorld(item)}
          >
            <Icon name={item.icon} size={17} />
            <span className="world-environment-long">{item.name}</span>
            <span className="world-environment-short">{item.short}</span>
          </button>
        ))}
      </nav>

      <div className="world-overlay world-actions">
        <details className="world-atmospheres">
          <summary><Icon name="sparkles" size={16} /> Browse atmospheres</summary>
          <div className="world-atmosphere-panel">
            <CollectionBrowser
              collection="environments_themes"
              title="Atmospheres"
              subtitle="Lighting, time of day, and little changes in the air."
              actionLabel="Apply"
              initialLimit={9}
              onAction={(item) => {
                const envKey = (item.meta?.env as StageEnv | undefined) ?? "room";
                const match = WORLDS.find((x) => x.id === envKey) ?? WORLDS[0];
                enterWorld(match, item.title, item.mood || undefined);
              }}
            />
          </div>
        </details>
        <button
          type="button"
          className="world-react"
          onClick={react}
        >
          <Icon name="sparkles" size={17} /> <span>React here</span>
        </button>
      </div>
    </section>
  );
}
