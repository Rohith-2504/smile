import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useMave } from "../character/MaveProvider";
import { useSite, type Feature } from "../lib/site";
import { reactToPart, Stage } from "../character/Stage";
import { api, TAB_SESSION } from "../lib/api";
import { greeting } from "../lib/content";
import { reducedMotion, usePrefs } from "../lib/prefs";
import { useProfile } from "../lib/profile";
import { onLink } from "../lib/router";
import { Reveal, useAsync } from "../ui/Chrome";
import { Icon } from "../ui/Icon";
import { ThoughtCard } from "../ui/ThoughtCard";

const EXPLORE: { to: string; title: string; text: string; tone: string; size: string; icon: string; needs: Feature[] }[] = [
  { to: "/moments#happiness", title: "Random happiness", text: "One tiny happy thing you can do right now.", tone: "peach", size: "tall", icon: "sun", needs: ["moments"] },
  { to: "/moments#questions", title: "Fun questions", text: "If your chai could talk, what would it complain about?", tone: "lavender", size: "wide", icon: "chat", needs: ["moments"] },
  { to: "/thoughts", title: "Little things to remember", text: "Shayari, Telugu lines, and thoughts that stay with you.", tone: "cream", size: "", icon: "save", needs: ["thoughts"] },
  { to: "/moments#games", title: "Mini games", text: "Catch petals, play “Mave says”, guess the emoji.", tone: "rose", size: "", icon: "sparkles", needs: ["moments", "games"] },
  { to: "/mave/wardrobe", title: "Maverick's wardrobe", text: "Accessories, props, and what's coming next.", tone: "cream", size: "", icon: "shirt", needs: ["wardrobe", "character"] },
  { to: "/surprises", title: "A small surprise", text: "Flowers, hidden notes, and a little celebration.", tone: "lavender", size: "", icon: "gift", needs: ["surprises"] },
];

export function Home() {
  const { instance, controller, phase, available } = useMave();
  const prefs = usePrefs();
  const site = useSite();
  const { name } = useProfile();
  const has = (f: Feature) => (f === "character" ? available === "yes" && site.has("character") : site.has(f));
  const tiles = EXPLORE.filter((c) => c.needs.every(has));
  const today = useAsync(() => api.thoughtToday(), []);
  const acts = useAsync(() => api.activities(), []);
  const [happy, setHappy] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  const waved = useRef(false);

  // he waves hello once per visit, when he's ready (not with reduced motion)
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
    if (!done) window.setTimeout(() => controller.playAnimation("wave"), 700);
  }, [phase, controller, prefs]);

  const nextHappy = () => {
    const list = acts.data?.happiness ?? [];
    if (!list.length) return;
    let n = list[Math.floor(Math.random() * list.length)];
    if (list.length > 1) while (n === happy) n = list[Math.floor(Math.random() * list.length)];
    setHappy(n);
    void api.activity(TAB_SESSION, "happiness", "start");
  };
  const note = acts.data?.kindNotes ? acts.data.kindNotes[new Date().getDate() % acts.data.kindNotes.length] : "You don't have to have it all figured out today.";
  const d = reducedMotion(prefs) ? 0 : 0.35;

  return (
    <div className="home">
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <p className="eyebrow">
            {name ? `Hi ${name}! ` : ""}
            {greeting()}
          </p>
          <h1 id="hero-title" className="display">
            {site.greeting ?? "Heyyy, you made it! ♡"}
          </h1>
          <p className="lede">
            {site.intro ?? "Nothing important to figure out here. Just a little place for a few smiles, random moments, and unexpected happiness."}
          </p>
          <div className="row">
            <a className="btn primary lg" href="#explore" onClick={(e) => { e.preventDefault(); document.getElementById("explore")?.scrollIntoView({ behavior: reducedMotion(prefs) ? "auto" : "smooth" }); }}>
              Let's explore
            </a>
            {(has("chat") || has("character")) && (
              <a className="btn lg" href="/mave" onClick={(e) => onLink(e, "/mave")}>
                Meet Maverick
              </a>
            )}
          </div>
          {has("character") && (
            <p className="hand-note" aria-hidden="true">
              psst — tap him ✿
            </p>
          )}
        </div>
        <div className="hero-stage">
          <div className="hero-backdrop" aria-hidden="true">
            <span className="blob b1" />
            <span className="blob b2" />
          </div>
          <Stage className="stage-hero" onPart={(p) => controller && reactToPart(p, instance, (c) => controller.playAnimation(c))} />
        </div>
      </section>

      <Reveal as="section" className="band meet" id="meet">
        <div className="meet-grid">
          <div>
            <p className="eyebrow">Meet Maverick</p>
            <h2 className="section-title">A small, warm, slightly goofy companion.</h2>
          </div>
          <div className="meet-copy">
            <p>
              He's an AI character inspired by a real person — caring, a little mischievous, fluent in Telugu-English, and very happy to dance badly on
              request. He isn't that person, and nobody is reading along live.
            </p>
            <div className="chips">
              {has("chat") && (
                <a className="chip" href="/mave/chat" onClick={(e) => onLink(e, "/mave/chat")}>
                  <Icon name="chat" size={16} /> Say hi
                </a>
              )}
              {has("character") && (
                <a className="chip" href="/mave/animations?play=dance_groove" onClick={(e) => onLink(e, "/mave/animations?play=dance_groove")}>
                  <Icon name="music" size={16} /> Ask for a dance
                </a>
              )}
              {has("character") && has("wardrobe") && (
                <a className="chip" href="/mave/wardrobe" onClick={(e) => onLink(e, "/mave/wardrobe")}>
                  <Icon name="shirt" size={16} /> Wardrobe
                </a>
              )}
            </div>
          </div>
        </div>
      </Reveal>

      <section className="band explore" id="explore" aria-labelledby="explore-title">
        <Reveal>
          <p className="eyebrow">Little things to explore</p>
          <h2 id="explore-title" className="section-title">
            Pick whatever feels right.
          </h2>
        </Reveal>
        <div className="mosaic">
          {tiles.map((c, i) => (
            <Reveal key={c.to} delay={i * 60} className={`tile tone-${c.tone} ${c.size}`}>
              <a href={c.to} onClick={(e) => onLink(e, c.to)} className="tile-link">
                <span className="tile-icon">
                  <Icon name={c.icon} size={22} />
                </span>
                <span className="tile-title">{c.title}</span>
                <span className="tile-text">{c.text}</span>
                <span className="tile-go" aria-hidden="true">
                  <Icon name="next" size={18} />
                </span>
              </a>
            </Reveal>
          ))}
        </div>
      </section>

      {has("thoughts") && (
      <Reveal as="section" className="band today" id="today">
        <div className="today-grid">
          <div>
            <p className="eyebrow">Today's thought</p>
            <h2 className="section-title">A line to carry around today.</h2>
            <a className="btn" href="/thoughts" onClick={(e) => onLink(e, "/thoughts")}>
              More little things <Icon name="next" size={16} />
            </a>
          </div>
          <div className="paper">{today.data ? <ThoughtCard t={today.data} size="lg" /> : <p className="muted">{today.error ? "Thoughts are resting right now." : "…"}</p>}</div>
        </div>
      </Reveal>
      )}

      {has("moments") && (
      <Reveal as="section" className="band happiness" id="random-happiness">
        <div className="happy-card">
          <p className="eyebrow">Random happiness</p>
          <AnimatePresence mode="wait">
            <motion.p key={happy ?? "start"} className="happy-text" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: d }}>
              {happy ?? "Need a tiny, doable happy thing? Tap the button."}
            </motion.p>
          </AnimatePresence>
          <button className="btn primary" onClick={nextHappy} disabled={!acts.data}>
            <Icon name="shuffle" size={18} /> {happy ? "Another one" : "Give me one"}
          </button>
        </div>
      </Reveal>
      )}

      {has("surprises") && (
      <Reveal as="section" className="band surprise-teaser" id="small-surprise">
        <div className="envelope-wrap">
          <button className={opened ? "envelope open" : "envelope"} onClick={() => setOpened(true)} aria-expanded={opened} aria-label={opened ? "Opened note" : "Open a small surprise"}>
            <span className="env-back" aria-hidden="true" />
            <span className="env-letter">
              <span className="hand">{note}</span>
              <span className="env-sign">— Maverick ✿</span>
            </span>
            <span className="env-front" aria-hidden="true" />
            <span className="env-flap" aria-hidden="true" />
          </button>
          <div className="envelope-copy">
            <p className="eyebrow">A small surprise</p>
            <h2 className="section-title">{opened ? "There. That's for you." : "There's a note in here."}</h2>
            <a className="btn" href="/surprises" onClick={(e) => onLink(e, "/surprises")}>
              More surprises <Icon name="next" size={16} />
            </a>
          </div>
        </div>
      </Reveal>
      )}
    </div>
  );
}
