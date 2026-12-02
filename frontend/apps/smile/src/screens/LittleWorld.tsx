import { useState } from "react";
import { Stage, reactToPart } from "../character/Stage";
import { useMave } from "../character/MaveProvider";
import { Icon } from "../ui/Icon";

const WORLDS = [
  { id: "bedroom", name: "Cozy Bedroom", bg: "linear-gradient(135deg, #fff8f0 0%, #ffe4d6 100%)", desc: "Soft lamp light, zero alarms, total chill.", clip: "relax", prop: "prop_pillow" },
  { id: "cafe", name: "Coffee Shop", bg: "linear-gradient(135deg, #f7ede2 0%, #e9ddd0 100%)", desc: "Warm espresso aroma and gentle chatter.", clip: "wave", prop: "prop_coffee_cup" },
  { id: "garden", name: "Garden", bg: "linear-gradient(135deg, #f3f9f2 0%, #dcefdc 100%)", desc: "Sunlight through leaves and a calm breeze.", clip: "dance_sway", prop: "" },
  { id: "rain", name: "Rainy Window", bg: "linear-gradient(135deg, #eef2f7 0%, #dce4ef 100%)", desc: "Raindrops on glass and a warm mug.", clip: "think_glance", prop: "prop_coffee_cup" },
  { id: "night", name: "Night Sky", bg: "linear-gradient(135deg, #2b2d42 0%, #3a3550 100%)", dark: true, desc: "Quiet stars and late-night thoughts.", clip: "sing_idle", prop: "" },
  { id: "college", name: "College Corner", bg: "linear-gradient(135deg, #fff6e9 0%, #f1e8dd 100%)", desc: "Notebooks, snacks, and last-minute jokes.", clip: "laugh", prop: "prop_book" },
  { id: "gaming", name: "Gaming Room", bg: "linear-gradient(135deg, #ece6f6 0%, #dcd2f0 100%)", desc: "Headphones on, ready for a quick round.", clip: "celebrate", prop: "prop_laptop" },
] as const;

export function LittleWorld() {
  const { instance, controller } = useMave();
  const [worldId, setWorldId] = useState<string>("cafe");
  const w = WORLDS.find((x) => x.id === worldId) ?? WORLDS[0];

  const enterWorld = (next: (typeof WORLDS)[number]) => {
    setWorldId(next.id);
    if (controller) controller.playAnimation(next.clip, { forMs: 6000 });
    if (instance && next.prop) instance.setProp(next.prop, true);
  };

  return (
    <div className="page world">
      <header className="page-hero">
        <p className="eyebrow">My Little World</p>
        <h1 className="display">Pick a cozy corner for Mini Mave.</h1>
        <p className="lede">Switch the atmosphere, watch how he settles in, and take a breather.</p>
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
          color: "dark" in w && w.dark ? "#f3eefb" : "var(--ink)",
          borderRadius: 24,
          padding: 20,
          border: "1px solid var(--line)",
          transition: "background 0.4s ease",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
          <div>
            <strong style={{ fontSize: "1.15em" }}>{w.name}</strong>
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
        <div style={{ maxWidth: 460, margin: "0 auto" }}>
          <Stage framing="full" onPart={(p) => controller && reactToPart(p, instance, (c) => controller.playAnimation(c))} />
        </div>
      </div>
    </div>
  );
}
