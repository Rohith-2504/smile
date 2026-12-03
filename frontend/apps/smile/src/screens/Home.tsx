import { useEffect, useRef, useState } from "react";
import { useMave } from "../character/MaveProvider";
import { useSite, type Feature } from "../lib/site";
import { reactToPart, Stage, type StageEnv } from "../character/Stage";
import { api, TAB_SESSION } from "../lib/api";
import { greeting } from "../lib/content";
import { useExperience } from "../lib/experience";
import { reducedMotion, usePrefs } from "../lib/prefs";
import { useProfile } from "../lib/profile";
import { navigate, onLink } from "../lib/router";
import { prefetchRoute } from "../lib/routes";
import { Drawer, Reveal, useAsync } from "../ui/Chrome";
import { Icon } from "../ui/Icon";
import { ThoughtCard } from "../ui/ThoughtCard";
import { ChatPanel } from "./ChatPanel";

const STUDIO_MOODS = [
  { id: "happy", label: "Goofy", emoji: "😄", expr: "happy" },
  { id: "calm", label: "Caring", emoji: "🥹", expr: "caring" },
  { id: "playful", label: "Mischief", emoji: "😏", expr: "mischievous" },
  { id: "meh", label: "Chill", emoji: "😌", expr: "relaxed" },
  { id: "thinking", label: "Thinking", emoji: "🤔", expr: "thinking" },
  { id: "excited", label: "Excited", emoji: "🤩", expr: "excited" },
  { id: "tired", label: "Sleepy", emoji: "😴", expr: "sleepy" },
  { id: "dramatic", label: "Dramatic", emoji: "😲", expr: "surprised" },
] as const;

const STUDIO_ENVS: { id: StageEnv; label: string; emoji: string; cls: string }[] = [
  { id: "room", label: "Room", emoji: "🛏️", cls: "env-room" },
  { id: "rainy", label: "Rainy", emoji: "🌧️", cls: "env-rainy" },
  { id: "cafe", label: "Cafe", emoji: "☕", cls: "env-cafe" },
  { id: "garden", label: "Garden", emoji: "🌿", cls: "env-garden" },
];

const STUDIO_ACCESSORIES = [
  { id: "acc_watch", label: "Watch", emoji: "⌚" },
  { id: "acc_headphones", label: "Headphones", emoji: "🎧" },
  { id: "acc_earbuds", label: "Earbuds", emoji: "🎵" },
  { id: "acc_scarf", label: "Scarf", emoji: "🧣" },
  { id: "acc_backpack", label: "Backpack", emoji: "🎒" },
] as const;

const EXPLORE: { to: string; title: string; text: string; tone: string; size: string; icon: string; needs: Feature[] }[] = [
  { to: "/play", title: "Play Arcade", text: "Mystery Envelopes, Wheel of Chaos, Detective Mave & 7 more games.", tone: "rose", size: "tall", icon: "sparkles", needs: ["games"] },
  { to: "/moments#questions", title: "Fun questions", text: "If your chai could talk, what would it complain about?", tone: "lavender", size: "wide", icon: "chat", needs: ["moments"] },
  { to: "/thoughts", title: "Little Thoughts", text: "Shayari, Telugu lines, and quotes that stay with you.", tone: "cream", size: "", icon: "book", needs: ["thoughts"] },
  { to: "/music", title: "Music Corner", text: "Original songs, silly jingles & Mini Mave singing.", tone: "peach", size: "", icon: "music", needs: ["music"] },
  { to: "/world", title: "My Little World", text: "Switch cozy rooms, rainy windows, and coffee shops.", tone: "cream", size: "", icon: "flower", needs: ["character"] },
  { to: "/surprises", title: "Surprises & Notes", text: "Blush Meter, Letters, Open When… & hidden flowers.", tone: "lavender", size: "", icon: "gift", needs: ["surprises"] },
];

export function Home() {
  const { instance, controller, phase, available } = useMave();
  const { environment, switchEnvironment, mood, setMoodState, setOutfitState } = useExperience();
  const prefs = usePrefs();
  const site = useSite();
  const { name } = useProfile();
  const has = (f: Feature) => (f === "character" ? available === "yes" && site.has("character") : site.has(f));
  const tiles = EXPLORE.filter((c) => c.needs.every(has));
  const today = useAsync(() => api.thoughtToday(), []);
  const cfg = useAsync(() => api.characterConfig(), []);
  const invs = useAsync(() => api.invitations(TAB_SESSION), []);

  const [surpriseToast, setSurpriseToast] = useState<string | null>(null);
  const [lastSurpriseIdx, setLastSurpriseIdx] = useState(-1);
  const [customSheetOpen, setCustomSheetOpen] = useState(false);
  const [, force] = useState(0);
  const waved = useRef(false);

  useEffect(() => {
    if (phase !== "ready" || !controller || waved.current || reducedMotion(prefs)) return;
    let done = false;
    try {
      done = !!sessionStorage.getItem("smile.waved");
      sessionStorage.setItem("smile.waved", "1");
    } catch {
      /* ignore */
    }
    waved.current = true;
    if (!done) window.setTimeout(() => controller.playAnimation("wave"), 600);
  }, [phase, controller, prefs]);

  const pickMood = (m: (typeof STUDIO_MOODS)[number]) => {
    setMoodState(m.id);
    if (instance && !instance.moment) instance.expression.setPreset(m.expr);
  };

  const toggleAcc = (accId: string) => {
    if (!controller || !instance) return;
    const on = !instance.objects.isVisible(accId);
    controller.setAccessory(accId, on);
    if (on) controller.playAnimation("look_around");
    force((n) => n + 1);
  };

  const SURPRISES = [
    { text: "Arrey! Random dance emergency! 💃", anim: "dance_goofy" },
    { text: "Plot twist: you're doing great today. Really.", anim: "celebrate" },
    { text: "Mystery Envelope is waiting in Play! 💌", route: "/play" },
    { text: "Let's spin the Wheel of Chaos!", route: "/play#wheel" },
    { text: "A tiny flower & hidden note in Surprises ✿", route: "/surprises" },
    { text: "Mini Mave has a song for you in Music Corner 🎶", route: "/music" },
  ];

  const triggerSurprise = () => {
    let idx = Math.floor(Math.random() * SURPRISES.length);
    if (idx === lastSurpriseIdx) idx = (idx + 1) % SURPRISES.length;
    setLastSurpriseIdx(idx);
    const pick = SURPRISES[idx];
    if (pick.anim && controller) controller.playAnimation(pick.anim, { forMs: 7000 });
    if (pick.route) navigate(pick.route);
    else setSurpriseToast(pick.text);
  };

  const activeInv = invs.data?.find((x) => !x.myResponse || x.myResponse === "accepted");
  const envCls = STUDIO_ENVS.find((e) => e.id === environment)?.cls ?? "env-room";

  const customizerContent = (
    <>
      <div>
        <div style={{ fontWeight: 600, fontSize: "0.85rem", marginBottom: 6 }}>😊 Mood</div>
        <div className="mood-grid-8">
          {STUDIO_MOODS.map((m) => (
            <button key={m.id} type="button" className={mood === m.id ? "mood-tile on" : "mood-tile"} onClick={() => pickMood(m)}>
              <span style={{ fontSize: "1.15rem" }}>{m.emoji}</span>
              <span>{m.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
          <span style={{ fontWeight: 600, fontSize: "0.85rem" }}>👕 Outfit</span>
          <a
            href="/mave/wardrobe"
            className="muted"
            style={{ fontSize: "0.78rem" }}
            onPointerEnter={() => prefetchRoute("/mave/wardrobe")}
            onClick={(e) => onLink(e, "/mave/wardrobe")}
          >
            View All ›
          </a>
        </div>
        <div className="chips">
          <button
            type="button"
            className="chip on"
            onClick={() => {
              setOutfitState("signature");
              if (controller?.setOutfit("signature")) controller.playAnimation("turn");
            }}
          >
            Signature Casual
          </button>
        </div>
      </div>

      <div>
        <div style={{ fontWeight: 600, fontSize: "0.85rem", marginBottom: 6 }}>🕶️ Accessories</div>
        <div className="acc-row">
          {STUDIO_ACCESSORIES.map((a) => {
            const on = !!instance?.objects.isVisible(a.id);
            return (
              <button key={a.id} type="button" title={a.label} className={on ? "acc-btn on" : "acc-btn"} onClick={() => toggleAcc(a.id)}>
                {a.emoji}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <div style={{ fontWeight: 600, fontSize: "0.85rem", marginBottom: 6 }}>🖼️ Environment</div>
        <div className="env-row-4">
          {STUDIO_ENVS.map((e) => (
            <button key={e.id} type="button" className={environment === e.id ? "env-tile on" : "env-tile"} onClick={() => switchEnvironment(e.id)}>
              <span style={{ fontSize: "1.15rem" }}>{e.emoji}</span>
              <span>{e.label}</span>
            </button>
          ))}
        </div>
      </div>
    </>
  );

  return (
    <div className="home home-immersive">
      {/* Persistent 3D Stage (fullscreen behind panels on desktop; dedicated clean top portrait hero on mobile) */}
      <div className={`home-stage-bg ${envCls}`}>
        <Stage
          framing="full"
          environment={environment}
          className="stage-hero stage-fullscreen"
          onPart={(p) => controller && reactToPart(p, instance, (c) => controller.playAnimation(c))}
        />
        <div className="mobile-hero-greeting">
          <span className="pill soft">
            {name ? `Hi ${name}! ` : ""}
            {greeting()}
          </span>
        </div>
      </div>

      <div className="home-foreground">
        <section className="studio-wrap" aria-label="Mini Mave Interactive Studio">
          <div className="studio-grid">
            {/* Desktop & Tablet Left Panel: Mood, Outfit, Accessories, Environment */}
            <aside className="studio-panel" aria-label="Customize Mini Mave">
              <div className="studio-header">
                <div className="studio-avatar">😄</div>
                <div>
                  <div style={{ fontWeight: 600 }}>Mini Mave ♡</div>
                  <div className="muted" style={{ fontSize: "0.78rem" }}>
                    <span className="status-dot" />
                    Online · Ready to have fun!
                  </div>
                </div>
              </div>
              {customizerContent}
            </aside>

            {/* Center Open Viewport (Desktop open spacer + dock; Mobile quick controls strip directly under hero) */}
            <div className="studio-center studio-center-open">
              <div className="desktop-greeting" style={{ textAlign: "center", zIndex: 2 }}>
                <span className="pill soft">
                  {name ? `Hi ${name}! ` : ""}
                  {greeting()}
                </span>
              </div>
              <div className="studio-stage-spacer" aria-hidden="true" />
              <div className="mobile-env-strip" role="group" aria-label="Switch scene environment">
                {STUDIO_ENVS.map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    className={environment === e.id ? "chip on" : "chip"}
                    onClick={() => switchEnvironment(e.id)}
                  >
                    {e.emoji} {e.label}
                  </button>
                ))}
                <button type="button" className="chip" onClick={() => setCustomSheetOpen(true)}>
                  🎨 Customize
                </button>
              </div>
              <div className="studio-dock">
                <button
                  type="button"
                  className="dock-pill lavender"
                  onClick={() => document.getElementById("chat-input")?.focus()}
                >
                  💬 Talk to Me
                </button>
                <button
                  type="button"
                  className="dock-pill"
                  onClick={() => controller?.playAnimation("dance_groove", { forMs: 8000 })}
                >
                  💃 Dance
                </button>
                <button
                  type="button"
                  className="dock-pill"
                  onPointerEnter={() => prefetchRoute("/music")}
                  onClick={() => navigate("/music")}
                >
                  🎵 Sing
                </button>
                <button
                  type="button"
                  className="dock-pill"
                  onPointerEnter={() => prefetchRoute("/play")}
                  onClick={() => navigate("/play")}
                >
                  🎮 Games
                </button>
                <button
                  type="button"
                  className="dock-pill"
                  onPointerEnter={() => prefetchRoute("/surprises")}
                  onClick={() => navigate("/surprises")}
                >
                  🎁 Surprises
                </button>
                <button
                  type="button"
                  className="dock-pill blush"
                  onPointerEnter={() => prefetchRoute("/play#wheel")}
                  onClick={() => navigate("/play#wheel")}
                >
                  🎡 Spin the Wheel
                </button>
              </div>
            </div>

            {/* Right / Below Mobile Hero: Live Chat with Mini Mave */}
            <aside className="studio-chat-col" aria-label="Chat with Mini Mave">
              <ChatPanel disabledClips={cfg.data?.disabledClips ?? []} />
            </aside>
          </div>

          {surpriseToast && (
            <p className="callout fade-in" style={{ marginTop: 14 }} role="status">
              {surpriseToast}
            </p>
          )}

          {activeInv && (
            <div className="callout" style={{ marginTop: 14 }}>
              <strong>{activeInv.title}</strong>
              {activeInv.message && <p style={{ margin: "4px 0" }}>{activeInv.message}</p>}
              {activeInv.description && <p className="muted small" style={{ margin: "2px 0 8px" }}>{activeInv.description}</p>}
              <div className="row tight" style={{ gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn small primary"
                  onClick={async () => {
                    await api.respondInvitation(activeInv.id, TAB_SESSION, "accepted");
                    navigate(activeInv.destination || "/surprises");
                  }}
                >
                  Open invitation
                </button>
                <button
                  type="button"
                  className="btn small ghost"
                  onClick={async () => {
                    await api.respondInvitation(activeInv.id, TAB_SESSION, "declined");
                    invs.reload();
                  }}
                >
                  Maybe later
                </button>
              </div>
            </div>
          )}
        </section>

        {site.has("thoughts") && today.data && (
          <Reveal as="section" className="band today">
            <div className="band-head">
              <div>
                <p className="eyebrow">Today's thought</p>
                <h2 className="section-title">One small thing to carry with you.</h2>
              </div>
              <div className="row tight" style={{ gap: 8 }}>
                <button type="button" className="btn small" onClick={triggerSurprise}>
                  <Icon name="sparkles" size={16} /> Surprise me!
                </button>
                <a
                  className="btn ghost"
                  href="/thoughts"
                  onPointerEnter={() => prefetchRoute("/thoughts")}
                  onClick={(e) => onLink(e, "/thoughts")}
                >
                  More thoughts <Icon name="next" size={16} />
                </a>
              </div>
            </div>
            <ThoughtCard t={today.data} />
          </Reveal>
        )}

        {tiles.length > 0 && (
          <Reveal as="section" className="band" id="explore">
            <div className="band-head">
              <div>
                <p className="eyebrow">Explore</p>
                <h2 className="section-title">Pick whatever feels nice right now.</h2>
              </div>
            </div>
            <div className="mosaic">
              {tiles.map((c) => (
                <div key={c.to} className={`tile tone-${c.tone} ${c.size}`}>
                  <a
                    href={c.to}
                    className="tile-link"
                    onPointerEnter={() => prefetchRoute(c.to)}
                    onFocus={() => prefetchRoute(c.to)}
                    onClick={(e) => onLink(e, c.to)}
                  >
                    <span className="tile-icon">
                      <Icon name={c.icon} size={22} />
                    </span>
                    <span className="tile-title">{c.title}</span>
                    <span className="tile-text">{c.text}</span>
                    <span className="tile-go" aria-hidden="true">
                      <Icon name="next" size={18} />
                    </span>
                  </a>
                </div>
              ))}
            </div>
          </Reveal>
        )}
      </div>

      {/* Mobile Customize Bottom Sheet */}
      <Drawer open={customSheetOpen} title="Customize Mini Mave" onClose={() => setCustomSheetOpen(false)}>
        <div className="stack" style={{ gap: 16 }}>
          {customizerContent}
        </div>
      </Drawer>
    </div>
  );
}
