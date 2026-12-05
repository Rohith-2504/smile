import { useEffect, useMemo, useState } from "react";
import { SONGS, type OutfitStyleSpec } from "@smile/character-engine";
import { useMave } from "../character/MaveProvider";
import { useExperience } from "../lib/experience";
import { useSite } from "../lib/site";
import { reactToPart, Stage } from "../character/Stage";
import { bunnyBrain } from "../character/bunnyBrain";
import { BUNNY_EXPRESSIONS, BUNNY_LABELS, type BunnyExpression } from "../lib/bunnyMoods";
import { api, type CatalogItem, type CharacterConfig } from "../lib/api";
import { track } from "../lib/analytics";
import { setPrefs, usePrefs } from "../lib/prefs";
import { MAVE_TABS, navigate, type MaveTab } from "../lib/router";
import { useAsync } from "../ui/Chrome";
import { CollectionBrowser } from "../ui/CollectionBrowser";
import { Icon } from "../ui/Icon";
import { PillTabs } from "../ui/Primitives";
import { ChatPanel } from "./ChatPanel";

const TAB_LABEL: Record<MaveTab, string> = { chat: "Chat", wardrobe: "Wardrobe", expressions: "Expressions", animations: "Animations", activities: "Activities", bike: "Bike" };
const TAB_ICON: Record<MaveTab, string> = { chat: "chat", wardrobe: "shirt", expressions: "smile", animations: "sparkles", activities: "music", bike: "bike" };
const STATUS: Record<CatalogItem["status"], string> = { ready: "", simple: "simple model", planned: "coming later" };
const GROUPS: [string, string][] = [
  ["gesture", "Gestures"],
  ["dance", "Dances"],
  ["sing", "Singing"],
  ["activity", "Activities"],
  ["core", "Everyday"],
];
const EXPRESSION_LABEL: Record<string, string> = {
  neutral: "Neutral", friendly: "Friendly", happy: "Happy", laughing: "Laughing", mischievous: "Mischievous", caring: "Caring", thoughtful: "Thoughtful",
  thinking: "Thinking", confused: "Confused", surprised: "Surprised", shocked: "Shocked", annoyed: "Annoyed", sleepy: "Sleepy", yawning: "Yawning",
  relaxed: "Relaxed", shy: "Shy", excited: "Excited", curious: "Curious", listening: "Listening", speaking: "Speaking", cool: "Cool", singing: "Singing",
};

const niceLabel = (id: string) => id.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

export function MiniMave({ tab, query }: { tab: MaveTab; query: URLSearchParams }) {
  const { instance, controller, snapshot, phase, available } = useMave();
  const { environment } = useExperience();
  const site = useSite();
  const cfg = useAsync(() => api.characterConfig(), []);
  const has3d = available === "yes";
  // tabs that make sense here: chat needs the chat feature; the rest need Maverick's 3D self
  const tabs = MAVE_TABS.filter((t) => (t === "chat" ? site.has("chat") : has3d && (t !== "wardrobe" || site.has("wardrobe"))));
  const tabKey = tabs.join();
  useEffect(() => {
    if (available !== "checking" && tabs.length && !tabs.includes(tab)) navigate(`/mave/${tabs[0]}`, { replace: true, keepScroll: true });
  }, [available, tab, tabKey]); // tabs is derived from these inputs
  const [hideStage, setHideStage] = useState(false);
  const disabled = cfg.data?.disabledClips ?? [];

  // deep links like /mave/animations?play=dance_groove
  useEffect(() => {
    const clip = query.get("play");
    if (clip && phase === "ready" && controller && !disabled.includes(clip)) {
      const t = window.setTimeout(() => controller.playAnimation(clip, { forMs: 12000 }), 400);
      navigate(`/mave/${tab}`, { replace: true, keepScroll: true });
      return () => window.clearTimeout(t);
    }
  }, [query, phase, controller, tab, disabled]);

  const caption = snapshot?.caption && snapshot.audio.state !== "idle" ? snapshot.caption.line : null;
  return (
    <div className={`mave-page tab-${tab} ${hideStage ? "stage-hidden" : ""}`}>
      <div className="mave-stage">
        <Stage framing={tab === "chat" ? "upper" : "full"} environment={environment} caption={caption} className="stage-panel" onPart={(p) => {
          if (!controller) return;
          // the bunny rig handles its own touches (head, ears, nose, cheeks, paws): a touch is a reaction, never a page
          // change. Characters without it keep the old behaviour (outfit → wardrobe, head/hand → a gesture).
          if (bunnyBrain().rig) return;
          if (p === "outfit" && tab !== "wardrobe") navigate("/mave/wardrobe", { keepScroll: true });
          reactToPart(p, instance, (c) => controller.playAnimation(c));
        }} />
        <button className="stage-toggle icon-btn" onClick={() => setHideStage((h) => !h)} aria-pressed={hideStage} aria-label={hideStage ? "Show Boss" : "Hide Boss to make room"}>
          <Icon name={hideStage ? "smile" : "close"} size={16} />
        </button>
      </div>
      <section className="mave-panel" aria-label="Boss controls">
        <div className="tabs" role="tablist" aria-label="Boss">
          {tabs.map((t) => (
            <a
              key={t}
              role="tab"
              href={`/mave/${t}`}
              aria-selected={tab === t}
              className={tab === t ? "tab on" : "tab"}
              onClick={(e) => {
                e.preventDefault();
                navigate(`/mave/${t}`, { keepScroll: true });
              }}
            >
              <Icon name={TAB_ICON[t]} size={17} /> {TAB_LABEL[t]}
            </a>
          ))}
        </div>
        <div className="tab-body" role="tabpanel" aria-label={TAB_LABEL[tab]}>
          {tab === "chat" && <ChatPanel disabledClips={disabled} />}
          {tab === "wardrobe" && <WardrobePanel cfg={cfg.data} />}
          {tab === "expressions" && <ExpressionsPanel />}
          {tab === "animations" && <AnimationsPanel disabled={disabled} />}
          {tab === "activities" && <ActivitiesPanel music={site.has("music")} />}
          {tab === "bike" && <BikePanel cfg={cfg.data} />}
          {!instance && phase !== "ready" && tab !== "chat" && <p className="muted small">Boss is still loading — the controls work once he's here.</p>}
        </div>
      </section>
    </div>
  );
}

const CATEGORY_STYLE_PRESETS: Record<string, OutfitStyleSpec> = {
  signature: { id: "signature", shirtTint: "#d8bf98", jeansTint: "#9eb8d6", shoesTint: "#f1eee8", weave: "oxford", pattern: "solid" },
  everyday_casual: { id: "everyday_casual", shirtTint: "#c7d8c6", jeansTint: "#586675", shoesTint: "#f3efe6", weave: "oxford", pattern: "solid" },
  smart_casual: { id: "smart_casual", shirtTint: "#f5f1e8", jeansTint: "#2d323b", shoesTint: "#f4f2ee", weave: "oxford", pattern: "solid" },
  college: { id: "college", shirtTint: "#b9736b", jeansTint: "#6482a6", shoesTint: "#f5f2eb", weave: "oxford", pattern: "microcheck" },
  office: { id: "office", shirtTint: "#e8eff7", jeansTint: "#2d3b52", shoesTint: "#edeae3", weave: "oxford", pattern: "solid" },
  travel: { id: "travel", shirtTint: "#d6be9c", jeansTint: "#50647c", shoesTint: "#edeae2", weave: "linen", pattern: "heather" },
  winter: { id: "winter", shirtTint: "#6b5040", jeansTint: "#3a4554", shoesTint: "#ede9e0", weave: "knit", pattern: "heather" },
  formal: { id: "formal", shirtTint: "#f7f5f0", jeansTint: "#26282e", shoesTint: "#e9e6df", weave: "oxford", pattern: "solid" },
};

function WardrobePanel({ cfg }: { cfg: CharacterConfig | null }) {
  const { instance, controller, snapshot } = useMave();
  const { outfit: activeStyleId, setOutfitState } = useExperience();
  const [wardrobeNote, setWardrobeNote] = useState<string | null>(null);
  const [, force] = useState(0);
  if (!cfg) return <p className="muted">Loading the wardrobe…</p>;
  const outfit = activeStyleId || snapshot?.outfit || "signature";
  const toggle = (item: CatalogItem) => {
    if (!controller || !instance) return;
    const on = !instance.objects.isVisible(item.id);
    const ok = item.kind === "prop" ? (instance.setProp(item.id, on), true) : controller.setAccessory(item.id, on);
    if (ok && on) controller.playAnimation("look_around");
    force((n) => n + 1);
  };
  const usable = (i: CatalogItem) => i.enabled && i.status !== "planned";
  return (
    <div className="wardrobe">
      <h3 className="panel-title">Wardrobe Categories (14)</h3>
      <p className="muted small">
        Shirt, trouser &amp; sneaker combinations run live on Boss&apos;s real rigged meshes with woven PBR fabrics. Distinct silhouettes (hoodie, kurta, jersey, tee, shorts, coat) honestly wait for dedicated 3D garment GLBs instead of faking primitives.
      </p>
      <ul className="swatches">
        {cfg.outfits.filter((o) => o.enabled || o.status === "planned").map((o) => (
          <li key={o.id}>
            <button
              className={outfit === o.id ? "swatch on" : "swatch"}
              disabled={o.status === "planned" || !instance}
              aria-pressed={outfit === o.id}
              onClick={() => {
                setOutfitState(o.id);
                setWardrobeNote(null);
                const preset = CATEGORY_STYLE_PRESETS[o.id];
                if (preset) instance?.applyOutfitStyle(preset);
                if (controller) {
                  controller.setAccessory("acc_scarf", o.id === "winter");
                  controller.setAccessory("acc_backpack", o.id === "travel" || o.id === "college");
                  controller.playAnimation("look_visitor");
                }
              }}
            >
              <span className="swatch-name">{o.label}</span>
              {o.status === "planned" ? <span className="swatch-tag">needs 3D mesh</span> : o.description ? <span className="swatch-tag">{o.description}</span> : null}
            </button>
          </li>
        ))}
      </ul>
      <h3 className="panel-title">Accessories</h3>
      <ItemToggles items={cfg.accessories.filter((a) => a.id === "acc_headphones")} usable={usable} toggle={toggle} />
      <h3 className="panel-title">Props</h3>
      <p className="muted small">Props appear only when you switch them on — nothing shows up on its own.</p>
      <ItemToggles items={cfg.props.filter((p) => p.id !== "prop_seat")} usable={usable} toggle={toggle} />
      {wardrobeNote && (
        <p className="callout small" style={{ marginTop: 12 }} role="status">
          {wardrobeNote}
        </p>
      )}
      <hr style={{ border: 0, borderTop: "1px solid var(--line)", margin: "18px 0" }} />
      <CollectionBrowser
        collection="outfits"
        title="All 14 Wardrobe Categories · 112 Style Combos"
        subtitle="Tailored combinations apply live PBR cotton, linen, denim & knit weaves onto Boss's real rigged garments; custom-silhouette entries note their required 3D GLB."
        actionLabel="Apply Style"
        initialLimit={8}
        onAction={(item) => {
          const ready = item.meta?.assetReady !== false;
          if (!ready) {
            setWardrobeNote(`${item.title}: ${item.body}`);
            return;
          }
          setWardrobeNote(null);
          const catId = typeof item.meta?.wardrobeCategory === "string" ? item.meta.wardrobeCategory : "signature";
          setOutfitState(catId === "signature_casual" ? "signature" : catId);
          instance?.applyOutfitStyle({
            id: item.id,
            shirtTint: typeof item.meta?.shirtTint === "string" ? item.meta.shirtTint : undefined,
            jeansTint: typeof item.meta?.jeansTint === "string" ? item.meta.jeansTint : undefined,
            shoesTint: typeof item.meta?.shoesTint === "string" ? item.meta.shoesTint : undefined,
            weave: (item.meta?.weave as OutfitStyleSpec["weave"]) ?? "oxford",
            pattern: (item.meta?.pattern as OutfitStyleSpec["pattern"]) ?? "solid",
          });
          const acc = typeof item.meta?.acc === "string" ? item.meta.acc : "";
          controller?.setAccessory("acc_glasses", acc === "glasses" || catId === "signature_casual");
          controller?.setAccessory("acc_scarf", acc === "scarf");
          controller?.setAccessory("acc_backpack", acc === "backpack");
          controller?.setAccessory("acc_watch", acc === "watch");
          controller?.setAccessory("acc_headphones", acc === "headphones");
          controller?.setAccessory("acc_earbuds", acc === "earbuds");
          controller?.playAnimation("look_visitor");
          force((n) => n + 1);
        }}
      />
      <hr style={{ border: 0, borderTop: "1px solid var(--line)", margin: "18px 0" }} />
      <CollectionBrowser
        collection="accessories"
        title="Accessories & Editions (105)"
        subtitle="Curated everyday eyewear, music gear, and desk companions."
        actionLabel="Wear / Equip"
        initialLimit={6}
        onAction={(item) => {
          const accKey = typeof item.meta?.acc === "string" ? item.meta.acc : "";
          const map: Record<string, string> = {
            glasses: "acc_glasses",
            headphones: "acc_headphones",
            watches: "acc_watch",
            coffee: "prop_coffee_cup",
            book: "prop_book",
            guitar: "prop_guitar",
          };
          const node = map[accKey];
          if (node) {
            if (node.startsWith("prop_")) instance?.setProp(node, true);
            else controller?.setAccessory(node, true);
            controller?.playAnimation("look_around");
            force((n) => n + 1);
          }
        }}
      />
    </div>
  );
}

function ItemToggles({ items, usable, toggle }: { items: CatalogItem[]; usable: (i: CatalogItem) => boolean; toggle: (i: CatalogItem) => void }) {
  const { instance } = useMave();
  return (
    <ul className="toggles">
      {items.map((i) => {
        const on = !!instance?.objects.isVisible(i.id);
        return (
          <li key={i.id}>
            <button className={on ? "toggle-pill on" : "toggle-pill"} disabled={!usable(i) || !instance} aria-pressed={on} onClick={() => toggle(i)}>
              {i.label}
              {STATUS[i.status] && <span className="swatch-tag">{STATUS[i.status]}</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function ExpressionsPanel() {
  const { instance, controller, snapshot } = useMave();
  // the bunny's 21 faces, in the order of the owner's reference sheet (only those this model actually has)
  const have = instance?.manifest.expressions ?? {};
  const names: string[] = BUNNY_EXPRESSIONS.filter((n) => n in have);
  const current = snapshot?.expressionOverride;
  return (
    <div>
      <p className="muted small">Pick a face. It stays until you pick another or tap “Back to normal”.</p>
      <div className="grid-buttons">
        {names.map((n) => (
          <button key={n} className={current === n ? "chip on" : "chip"} aria-pressed={current === n} onClick={() => controller?.setExpression(n)}>
            {BUNNY_LABELS[n as BunnyExpression] ?? EXPRESSION_LABEL[n] ?? niceLabel(n)}
          </button>
        ))}
      </div>
      <div className="row">
        <button className="btn small" disabled={!current} onClick={() => controller?.setExpression(null)}>
          Back to normal
        </button>
        <button className="btn small ghost" disabled={!controller} onClick={() => controller?.blink()}>
          Blink
        </button>
      </div>
      <hr style={{ border: 0, borderTop: "1px solid var(--line)", margin: "18px 0" }} />
      <CollectionBrowser
        collection="expressions_moods"
        title="Expressions & Mood Presets (110)"
        subtitle="Preview nuanced mood & facial expression combinations."
        actionLabel="Set Mood"
        initialLimit={6}
        onAction={(item) => {
          const exp = typeof item.meta?.mood === "string" ? item.meta.mood : "happy";
          const clip = typeof item.meta?.clip === "string" ? item.meta.clip : "wave";
          controller?.setExpression(exp in (instance?.manifest.expressions ?? {}) ? exp : "happy", 5000);
          controller?.playAnimation(clip, { forMs: 4000 });
        }}
      />
    </div>
  );
}

function AnimationsPanel({ disabled }: { disabled: string[] }) {
  const { instance, controller, snapshot } = useMave();
  const prefs = usePrefs();
  const [speed, setSpeed] = useState(1);
  const [animVault, setAnimVault] = useState<"character_actions" | "dance_routines">("dance_routines");
  const clips = useMemo(() => (instance?.manifest.clips ?? []).filter((c) => !disabled.includes(c.id) && !c.id.startsWith("idle_") && c.id !== "sit" && c.id !== "sit_down" && c.id !== "stand_up"), [instance, disabled]);
  const playing = snapshot?.clip;
  return (
    <div>
      {GROUPS.map(([g, label]) => {
        const list = clips.filter((c) => (c.group ?? "gesture") === g);
        if (!list.length) return null;
        return (
          <div key={g} className="clip-group">
            <h3 className="panel-title">{label}</h3>
            <div className="grid-buttons">
              {list.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={playing === c.id ? "chip on" : "chip"}
                  aria-pressed={playing === c.id}
                  onClick={() => controller?.playAnimation(c.id, { speed })}
                >
                  {c.label ?? niceLabel(c.id)}
                </button>
              ))}
            </div>
          </div>
        );
      })}
      <div className="row wrap-row">
        <button type="button" className="btn small" onClick={() => controller?.stopAnimation()} disabled={!controller}>
          <Icon name="stop" size={15} /> Stop
        </button>
        <div className="seg" role="group" aria-label="Playback speed">
          {[0.75, 1, 1.25].map((r) => (
            <button
              key={r}
              type="button"
              className={speed === r ? "seg-btn on" : "seg-btn"}
              onClick={() => {
                setSpeed(r);
                controller?.setPlaybackSpeed(r);
              }}
            >
              {r}x
            </button>
          ))}
        </div>
        <label className="toggle small">
          <input type="checkbox" checked={prefs.liveliness === "calm"} onChange={(e) => setPrefs({ liveliness: e.target.checked ? "calm" : "lively" })} />
          Calmer idle (fewer little gestures)
        </label>
      </div>
      <hr className="panel-divider" />
      <div className="stack">
        <PillTabs
          value={animVault}
          onChange={setAnimVault}
          label="Animation vault collections"
          options={[
            { id: "dance_routines" as const, label: "Dance Routines", count: 112 },
            { id: "character_actions" as const, label: "Character Actions", count: 110 },
          ]}
        />
        <CollectionBrowser
          collection={animVault}
          title={animVault === "dance_routines" ? "Curated Dance Routines (112)" : "Character Actions & Choreographies (110)"}
          subtitle={
            animVault === "dance_routines"
              ? "MIT & CC0 skeletal motion-capture dances and beat-matched steps."
              : "Trigger waves, dances, gentle nods, and playful reactions."
          }
          actionLabel={animVault === "dance_routines" ? "Dance Now" : "Play Action"}
          initialLimit={6}
          onAction={(item) => {
            const clip = typeof item.meta?.clip === "string" ? item.meta.clip : "wave";
            const itemSpeed = typeof item.meta?.speed === "number" ? item.meta.speed : speed;
            controller?.playAnimation(clip, { forMs: 8500, speed: itemSpeed });
          }}
        />
      </div>
    </div>
  );
}

const SONG_KIND: Record<string, string> = { silly: "Silly", "cheer-up": "Cheer-up", goodnight: "Goodnight", "good-morning": "Good morning", celebration: "Celebration" };
function ActivitiesPanel({ music }: { music: boolean }) {
  const { instance, controller, snapshot } = useMave();
  const prefs = usePrefs();
  const moments = instance?.manifest.moments ?? [];
  const playing = snapshot?.audio.kind === "song" && snapshot.audio.state !== "idle" ? snapshot.audio.id : null;
  const startSong = (id: string) => {
    if (!instance) return;
    const s = SONGS.find((x) => x.id === id)!;
    if (!prefs.sound) setPrefs({ sound: true }); // a deliberate tap on Play
    instance.audio.setMuted(false);
    void instance.playSong(s);
    track("song_played", { song: id });
  };
  return (
    <div>
      <h3 className="panel-title">Little activities</h3>
      <p className="muted small">He brings out props for these, and puts them away after.</p>
      <div className="grid-buttons">
        {moments.map((m) => (
          <button key={m.id} className={snapshot?.moment === m.id ? "chip on" : "chip"} aria-pressed={snapshot?.moment === m.id} onClick={() => (snapshot?.moment === m.id ? instance?.endMoment() : instance?.startMoment(m.id))}>
            {m.label ?? m.id}
          </button>
        ))}
        {snapshot?.moment && (
          <button className="chip" onClick={() => instance?.endMoment()}>
            Stop activity
          </button>
        )}
      </div>
      {music && (
      <>
      <h3 className="panel-title" id="songs">
        Original songs
      </h3>
      <p className="muted small">Written for Smile. Captions show the lyrics; the singing voice is your browser's, and lip-sync is approximate.</p>
      <ul className="list">
        {SONGS.map((s) => (
          <li key={s.id} className={playing === s.id ? "item on" : "item"}>
            <div>
              <b>{s.title}</b>
              <span className="muted small block">
                {SONG_KIND[s.category] ?? s.category} · {s.bpm} bpm
              </span>
            </div>
            {playing === s.id ? (
              <button className="btn small primary" onClick={() => { track("song_stopped", { song: s.id }); instance?.audio.stop(); }}>
                <Icon name="stop" size={15} /> Stop
              </button>
            ) : (
              <button className="btn small" disabled={!instance} onClick={() => startSong(s.id)}>
                <Icon name="play" size={15} /> Play
              </button>
            )}
          </li>
        ))}
      </ul>
      <label className="field">
        <span>Volume</span>
        <input type="range" min={0} max={1} step={0.05} value={prefs.volume} onChange={(e) => setPrefs({ volume: Number(e.target.value) })} aria-label="Volume" />
      </label>
      </>
      )}
      <hr style={{ border: 0, borderTop: "1px solid var(--line)", margin: "18px 0" }} />
      <CollectionBrowser
        collection="challenges"
        title="Boss Challenges (120)"
        subtitle="Short mindful, creative, and kindness micro-missions."
        actionLabel="Cheer Me On"
        initialLimit={6}
        onAction={() => controller?.playAnimation("clap", { forMs: 4000 })}
      />
    </div>
  );
}

function BikePanel({ cfg }: { cfg: CharacterConfig | null }) {
  const bike = cfg?.bike;
  const helmet = cfg?.accessories.find((a) => a.id === "acc_helmet");
  return (
    <div className="bike-panel">
      <svg viewBox="0 0 220 110" className="bike-art" aria-hidden="true">
        <circle cx="50" cy="78" r="26" />
        <circle cx="172" cy="78" r="26" />
        <path d="M50 78 L92 44 L140 44 L172 78 M92 44 L110 78 L140 44 M128 30 L146 30 M138 30 L140 44" />
      </svg>
      <h3 className="panel-title">The bike isn't here yet</h3>
      <p>{bike?.note ?? "No motorcycle model is in the project right now."}</p>
      <ul className="plain small muted">
        <li>Bike: {bike?.status === "planned" ? "not made yet" : bike?.status}</li>
        <li>Helmet: {helmet?.status === "planned" ? "not made yet" : helmet?.status}</li>
        <li>When a bike model is added, it can appear beside Boss only when you choose it — with indicators, wheels and steering. Riding needs a model built to fit his skeleton.</li>
      </ul>
    </div>
  );
}
