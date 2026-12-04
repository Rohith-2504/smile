import { useEffect, useRef, useState } from "react";
import { ENVIRONMENT_STAGING, type OutfitStyleSpec } from "@smile/character-engine";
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
import { Icon, type IconName } from "../ui/Icon";
import { ThoughtCard } from "../ui/ThoughtCard";
import { ChatPanel } from "./ChatPanel";

const STUDIO_MOODS: { id: string; label: string; icon: IconName; expr: string }[] = [
  { id: "happy", label: "Goofy", icon: "smile", expr: "happy" },
  { id: "calm", label: "Caring", icon: "heart", expr: "caring" },
  { id: "playful", label: "Mischief", icon: "zap", expr: "mischievous" },
  { id: "meh", label: "Chill", icon: "coffee", expr: "relaxed" },
  { id: "thinking", label: "Thinking", icon: "compass", expr: "thinking" },
  { id: "excited", label: "Excited", icon: "sparkles", expr: "excited" },
  { id: "tired", label: "Sleepy", icon: "moon", expr: "sleepy" },
  { id: "dramatic", label: "Dramatic", icon: "sun", expr: "surprised" },
];

const STUDIO_ENVS: { id: StageEnv; label: string; icon: IconName; cls: string }[] = [
  { id: "room", label: "Room", icon: "room", cls: "env-room" },
  { id: "rainy", label: "Rainy", icon: "rain", cls: "env-rainy" },
  { id: "cafe", label: "Cafe", icon: "coffee", cls: "env-cafe" },
  { id: "garden", label: "Garden", icon: "garden", cls: "env-garden" },
  { id: "picnic", label: "Picnic", icon: "backpack", cls: "env-garden" },
];

const STUDIO_OUTFIT_STYLES: (OutfitStyleSpec & { label: string; scarf?: boolean })[] = [
  { id: "signature", label: "Signature", shirtTint: "#d8bf98", jeansTint: "#9eb8d6", shoesTint: "#f1eee8", weave: "oxford", pattern: "solid" },
  { id: "smart_casual", label: "Ivory Crisp", shirtTint: "#f5f1e8", jeansTint: "#2d323b", shoesTint: "#f4f2ee", weave: "oxford", pattern: "solid" },
  { id: "everyday_casual", label: "Sage Denim", shirtTint: "#c7d8c6", jeansTint: "#586675", shoesTint: "#f3efe6", weave: "oxford", pattern: "solid" },
  { id: "college", label: "Check Shirt", shirtTint: "#b9736b", jeansTint: "#6482a6", shoesTint: "#f5f2eb", weave: "oxford", pattern: "microcheck" },
  { id: "winter", label: "Winter Scarf", shirtTint: "#6b5040", jeansTint: "#3a4554", shoesTint: "#ede9e0", weave: "knit", pattern: "heather", scarf: true },
  { id: "formal", label: "Formal", shirtTint: "#f7f5f0", jeansTint: "#26282e", shoesTint: "#e9e6df", weave: "oxford", pattern: "solid" },
];

const STUDIO_ACCESSORIES: { id: string; label: string; icon: IconName }[] = [
  { id: "acc_headphones", label: "Headset", icon: "headphones" },
];

const EXPLORE: { to: string; title: string; text: string; tone: string; size: string; icon: string; needs: Feature[] }[] = [
  { to: "/play", title: "Play Arcade", text: "Mystery Envelopes, Wheel of Chaos, Detective Boss & 7 more games.", tone: "rose", size: "tall", icon: "sparkles", needs: ["games"] },
  { to: "/moments#questions", title: "Fun questions", text: "If your chai could talk, what would it complain about?", tone: "lavender", size: "wide", icon: "chat", needs: ["moments"] },
  { to: "/thoughts", title: "Little Thoughts", text: "Shayari, Telugu lines, and quotes that stay with you.", tone: "cream", size: "", icon: "book", needs: ["thoughts"] },
  { to: "/music", title: "Music Corner", text: "Original songs, silly jingles & Boss singing.", tone: "peach", size: "", icon: "music", needs: ["music"] },
  { to: "/world", title: "My Little World", text: "Switch cozy rooms, rainy windows, and coffee shops.", tone: "cream", size: "", icon: "flower", needs: ["character"] },
  { to: "/surprises", title: "Surprises & Notes", text: "Blush Meter, Letters, Open When… & hidden flowers.", tone: "lavender", size: "", icon: "gift", needs: ["surprises"] },
];

export function Home() {
  const { instance, controller, snapshot, phase, available } = useMave();
  const { environment, pendingEnvironment, switchEnvironment, mood, setMoodState, outfit, setOutfitState } = useExperience();
  const activeEnv = pendingEnvironment ?? environment;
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
    { text: "Arrey! Random dance emergency — Boss kicked into a groove!", anim: "dance_goofy" },
    { text: "Plot twist: you're doing great today. Really.", anim: "celebrate" },
    { text: "Mystery Envelope is waiting in Play!", route: "/play" },
    { text: "Let's spin the Wheel of Chaos!", route: "/play#wheel" },
    { text: "A tiny flower & hidden note in Surprises.", route: "/surprises" },
    { text: "Boss has a song for you in Music Corner.", route: "/music" },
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
      <div className="studio-section">
        <div className="studio-label">
          <Icon name="smile" size={14} />
          <span>Mood</span>
        </div>
        <div className="mood-grid-8">
          {STUDIO_MOODS.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={mood === m.id}
              className={mood === m.id ? "mood-tile on" : "mood-tile"}
              onClick={() => pickMood(m)}
            >
              <Icon name={m.icon} size={17} />
              <span>{m.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="studio-section">
        <div className="studio-label-row">
          <div className="studio-label">
            <Icon name="shirt" size={14} />
            <span>Style</span>
          </div>
          <a
            href="/mave/wardrobe"
            className="muted studio-link-more"
            onPointerEnter={() => prefetchRoute("/mave/wardrobe")}
            onClick={(e) => onLink(e, "/mave/wardrobe")}
          >
            14 Categories <Icon name="forward" size={12} />
          </a>
        </div>
        <div className="chips">
          {STUDIO_OUTFIT_STYLES.map((st) => (
            <button
              key={st.id}
              type="button"
              aria-pressed={outfit === st.id}
              className={outfit === st.id ? "chip on" : "chip"}
              onClick={() => {
                setOutfitState(st.id);
                instance?.applyOutfitStyle(st);
                if (controller) {
                  controller.setAccessory("acc_scarf", Boolean(st.scarf));
                  controller.playAnimation("look_visitor");
                }
                force((n) => n + 1);
              }}
            >
              {st.label}
            </button>
          ))}
        </div>
      </div>

      {(() => {
        const sitPoses = ENVIRONMENT_STAGING[environment].poses.filter((p) => p.clip === "sit");
        if (sitPoses.length === 0) return null;
        return (
          <div className="studio-section">
            <div className="studio-label">
              <Icon name="sparkles" size={14} />
              <span>Pose</span>
            </div>
            <div className="chips">
              {sitPoses.map((pose) => {
                const currentClip = snapshot?.clip ?? instance?.activeIdleClip;
                const activePose =
                  currentClip === pose.clip ||
                  (pose.clip === "sit" && (currentClip === "sit_down" || currentClip === "relax_lean_back"));
                return (
                  <button
                    key={pose.id}
                    type="button"
                    aria-pressed={activePose}
                    className={activePose ? "chip on" : "chip"}
                    onClick={() => {
                      if (!instance || !controller) return;
                      controller.playAnimation(pose.clip, { forMs: 0 });
                      force((n) => n + 1);
                    }}
                  >
                    {pose.label}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })()}

      <div className="studio-section">
        <div className="studio-label">
          <Icon name="glasses" size={14} />
          <span>Accessories</span>
        </div>
        <div className="acc-row">
          {STUDIO_ACCESSORIES.map((a) => {
            const on = !!instance?.objects.isVisible(a.id);
            return (
              <button
                key={a.id}
                type="button"
                title={a.label}
                aria-label={a.label}
                aria-pressed={on}
                className={on ? "acc-btn on" : "acc-btn"}
                onClick={() => toggleAcc(a.id)}
              >
                <Icon name={a.icon} size={17} />
              </button>
            );
          })}
        </div>
      </div>

      <div className="studio-section">
        <div className="studio-label">
          <Icon name="flower" size={14} />
          <span>Environment</span>
        </div>
        <div className="env-row-5">
          {STUDIO_ENVS.map((e) => (
            <button
              key={e.id}
              type="button"
              aria-pressed={activeEnv === e.id}
              className={activeEnv === e.id ? "env-tile on" : "env-tile"}
              onClick={() => switchEnvironment(e.id)}
            >
              <Icon name={e.icon} size={17} />
              <span>{e.label}</span>
            </button>
          ))}
        </div>
      </div>
    </>
  );

  return (
    <div className="home home-immersive">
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
        <section className="studio-wrap" aria-label="Boss Interactive Studio">
          <div className="studio-grid">
            <aside className="studio-panel" aria-label="Customize Boss">
              <div className="studio-header">
                <div className="studio-avatar" aria-hidden="true">
                  <Icon name="smile" size={20} />
                </div>
                <div>
                  <div className="studio-title">Boss</div>
                  <div className="muted studio-sub">
                    <span className="status-dot" />
                    Online · Ready to have fun
                  </div>
                </div>
              </div>
              {customizerContent}
            </aside>

            <div className="studio-center studio-center-open">
              <div className="desktop-greeting">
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
                    aria-pressed={activeEnv === e.id}
                    className={activeEnv === e.id ? "chip on" : "chip"}
                    onClick={() => switchEnvironment(e.id)}
                  >
                    <Icon name={e.icon} size={15} />
                    <span>{e.label}</span>
                  </button>
                ))}
                <button type="button" className="chip" onClick={() => setCustomSheetOpen(true)}>
                  <Icon name="palette" size={15} />
                  <span>Customize</span>
                </button>
              </div>
              <div className="studio-dock">
                <button
                  type="button"
                  className="dock-pill lavender"
                  onClick={() => document.getElementById("chat-input")?.focus()}
                >
                  <Icon name="chat" size={16} /> Talk to Me
                </button>
                <button
                  type="button"
                  className="dock-pill"
                  onClick={() => controller?.playMoodAnimation("dance", mood, { forMs: 8500 })}
                >
                  <Icon name="sparkles" size={16} /> Dance
                </button>
                <button
                  type="button"
                  className="dock-pill"
                  onPointerEnter={() => prefetchRoute("/music")}
                  onClick={() => navigate("/music")}
                >
                  <Icon name="music" size={16} /> Sing
                </button>
                <button
                  type="button"
                  className="dock-pill"
                  onPointerEnter={() => prefetchRoute("/play")}
                  onClick={() => navigate("/play")}
                >
                  <Icon name="game" size={16} /> Games
                </button>
                <button
                  type="button"
                  className="dock-pill"
                  onPointerEnter={() => prefetchRoute("/surprises")}
                  onClick={() => navigate("/surprises")}
                >
                  <Icon name="gift" size={16} /> Surprises
                </button>
                <button
                  type="button"
                  className="dock-pill blush"
                  onPointerEnter={() => prefetchRoute("/play#wheel")}
                  onClick={() => navigate("/play#wheel")}
                >
                  <Icon name="shuffle" size={16} /> Spin the Wheel
                </button>
              </div>
            </div>

            <aside className="studio-chat-col" aria-label="Chat with Boss">
              <ChatPanel disabledClips={cfg.data?.disabledClips ?? []} />
            </aside>
          </div>

          {surpriseToast && (
            <p className="callout fade-in" role="status">
              {surpriseToast}
            </p>
          )}

          {activeInv && (
            <div className="callout">
              <strong>{activeInv.title}</strong>
              {activeInv.message && <p className="callout-msg">{activeInv.message}</p>}
              {activeInv.description && <p className="muted small callout-desc">{activeInv.description}</p>}
              <div className="row tight wrap-row">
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
                <p className="eyebrow">Today&apos;s thought</p>
                <h2 className="section-title">One small thing to carry with you.</h2>
              </div>
              <div className="row tight">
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

      <Drawer open={customSheetOpen} title="Customize Boss" onClose={() => setCustomSheetOpen(false)}>
        <div className="stack">{customizerContent}</div>
      </Drawer>
    </div>
  );
}
