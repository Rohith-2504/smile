import { useMemo, useState } from "react";
import { api, type Thought } from "../lib/api";
import { useHasCharacter } from "../character/MaveProvider";
import { useSite } from "../lib/site";
import { track } from "../lib/analytics";
import { reducedMotion, usePrefs } from "../lib/prefs";
import { onLink } from "../lib/router";
import { Reveal, useAsync } from "../ui/Chrome";
import { CollectionBrowser } from "../ui/CollectionBrowser";
import { Icon } from "../ui/Icon";
import { ThoughtCard } from "../ui/ThoughtCard";
import { FunExtras } from "./FunExtras";

export function Surprises() {
  const acts = useAsync(() => api.activities(), []);
  const hasChar = useHasCharacter();
  const site = useSite();
  const [vaultTab, setVaultTab] = useState<"surprises" | "challenges" | "poems_shayari">("surprises");
  return (
    <div className="page surprises">
      <header className="page-hero">
        <p className="eyebrow">Surprises</p>
        <h1 className="display">Go on, poke around.</h1>
        <p className="lede">Little things that do something when you tap them. Nothing to win — just a moment.</p>
      </header>
      <div className="surprise-grid">
        <Reveal className="sp sp-flower">
          <Bloom />
        </Reveal>
        <Reveal className="sp sp-note" delay={60}>
          <HiddenNote notes={acts.data?.kindNotes ?? []} />
        </Reveal>
        <Reveal className="sp sp-party" delay={120}>
          <Celebration />
        </Reveal>
        {site.has("thoughts") && (
          <Reveal className="sp sp-thought" delay={60}>
            <RandomThought />
          </Reveal>
        )}
        {hasChar && (
        <Reveal className="sp sp-mave" delay={120}>
          <h2 className="sp-title">Ask Maverick for something</h2>
          <div className="chips">
            {[
              ["Do a silly dance", "dance_goofy"],
              ["Bhangra time", "dance_bhangra_inspired"],
              ["Sing a bit", "sing_gesture"],
              ["Celebrate!", "celebrate"],
              ["Make a heart", "heart"],
            ].map(([label, clip]) => (
              <a key={clip} className="chip" href={`/mave/animations?play=${clip}`} onClick={(e) => { track("surprise_activated", { kind: "dance" }); onLink(e, `/mave/animations?play=${clip}`); }}>
                {label}
              </a>
            ))}
            {site.has("music") && (
              <a className="chip" href="/mave/activities#songs" onClick={(e) => { track("surprise_activated", { kind: "song" }); onLink(e, "/mave/activities#songs"); }}>
                <Icon name="music" size={15} /> An original song
              </a>
            )}
          </div>
        </Reveal>
        )}
        <Reveal className="sp sp-bird" delay={180}>
          <Bird />
        </Reveal>
      </div>
      <FunExtras />
      <section className="band" style={{ marginTop: 28 }}>
        <div className="stack" style={{ gap: 14 }}>
          <div>
            <p className="eyebrow">Expanded Archive</p>
            <h2 className="h2" style={{ margin: "4px 0 0" }}>Surprises, Challenges &amp; Short Verses</h2>
          </div>
          <div className="chips" role="tablist">
            {[
              ["surprises", "Surprises (165)"],
              ["challenges", "Micro-Challenges (120)"],
              ["poems_shayari", "Poems & Shayari (120)"],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={vaultTab === id}
                className={vaultTab === id ? "chip on" : "chip"}
                onClick={() => setVaultTab(id as "surprises" | "challenges" | "poems_shayari")}
              >
                {label}
              </button>
            ))}
          </div>
          <CollectionBrowser collection={vaultTab} initialLimit={9} />
        </div>
      </section>
    </div>
  );
}

function Bloom() {
  const prefs = usePrefs();
  const [open, setOpen] = useState(false);
  const [n, setN] = useState(0);
  const petals = useMemo(() => Array.from({ length: 8 }, (_, i) => i * 45), []);
  return (
    <>
      <h2 className="sp-title">A flower, for you</h2>
      <button
        className={open ? "bloom open" : "bloom"}
        aria-label={open ? "The flower bloomed. Tap to bloom again" : "Tap to make the flower bloom"}
        onClick={() => {
          setOpen(false);
          setN((x) => x + 1);
          requestAnimationFrame(() => requestAnimationFrame(() => setOpen(true)));
          track("surprise_activated", { kind: "flower" });
        }}
      >
        <svg viewBox="0 0 200 200" key={n}>
          <g className="bloom-stem">
            <path d="M100 190 C100 160 96 140 100 112" />
            <path d="M100 160 C84 150 74 152 66 160 C78 166 90 166 100 160" className="leaf" />
          </g>
          {petals.map((a, i) => (
            <g key={a} transform={`rotate(${a} 100 92)`}>
              <ellipse className="bloom-petal" cx="100" cy="60" rx="15" ry="30" style={{ transitionDelay: reducedMotion(prefs) ? "0ms" : `${i * 70}ms` }} />
            </g>
          ))}
          <circle className="bloom-heart" cx="100" cy="92" r="13" />
        </svg>
      </button>
      <p className="muted small center">{open ? "Tap again for another." : "Tap it."}</p>
    </>
  );
}

function HiddenNote({ notes }: { notes: string[] }) {
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(() => Math.floor(Math.random() * 1000));
  return (
    <>
      <h2 className="sp-title">A hidden note</h2>
      <button
        className={open ? "folded open" : "folded"}
        onClick={() => {
          if (open) setI((x) => x + 1);
          setOpen(true);
          track("surprise_activated", { kind: "note" });
        }}
        aria-label={open ? "Read another note" : "Unfold the note"}
      >
        <span className="folded-paper">
          <span className="hand">{notes.length ? notes[i % notes.length] : "…"}</span>
        </span>
      </button>
      <p className="muted small center">{open ? "Tap for another." : "Unfold it."}</p>
    </>
  );
}

const CONFETTI = ["#D98C91", "#B9A7D8", "#F2B99A", "#e8d39a", "#9cc5a1"];
function Celebration() {
  const prefs = usePrefs();
  const [burst, setBurst] = useState(0);
  const bits = useMemo(
    () => Array.from({ length: reducedMotion(prefs) ? 0 : 36 }, (_, i) => ({ x: (Math.random() - 0.5) * 320, y: -80 - Math.random() * 180, r: Math.random() * 540, c: CONFETTI[i % CONFETTI.length], d: Math.random() * 0.2 })),
    // new pieces for every burst
    [burst, prefs.motion],
  );
  return (
    <>
      <h2 className="sp-title">A tiny celebration</h2>
      <p className="muted small">For finishing something, or for nothing at all.</p>
      <div className="party">
        <button
          className="btn primary lg"
          onClick={() => {
            setBurst((b) => b + 1);
            track("surprise_activated", { kind: "celebrate" });
          }}
        >
          <Icon name="sparkles" size={18} /> Celebrate
        </button>
        {burst > 0 && (
          <div className="confetti" key={burst} aria-hidden="true">
            {bits.map((b, i) => (
              <i key={i} style={{ background: b.c, ["--x" as string]: `${b.x}px`, ["--y" as string]: `${b.y}px`, ["--r" as string]: `${b.r}deg`, animationDelay: `${b.d}s` }} />
            ))}
          </div>
        )}
        {burst > 0 && <p className="serif center fade-in">Yay, you! 🎉</p>}
      </div>
    </>
  );
}

function RandomThought() {
  const [t, setT] = useState<Thought | null>(null);
  const [seen, setSeen] = useState<number[]>([]);
  const next = () =>
    api
      .thoughtRandom({ category: Math.random() < 0.5 ? "little_happiness" : "random", exclude: seen })
      .then((x) => {
        setT(x);
        setSeen((s) => [...s, x.id]);
        track("surprise_activated", { kind: "note" });
      })
      .catch(() => undefined);
  return (
    <>
      <h2 className="sp-title">A random little thought</h2>
      {t ? <ThoughtCard t={t} size="sm" /> : <p className="muted serif">Something small and true, picked at random.</p>}
      <button className="btn small" onClick={() => void next()}>
        <Icon name="shuffle" size={15} /> {t ? "Another" : "Show me"}
      </button>
    </>
  );
}

const CHIRPS = ["chirp!", "hi hi!", "✿", "tweet?", "oh, hello", "*happy hop*"];
function Bird() {
  const [hop, setHop] = useState(0);
  return (
    <>
      <h2 className="sp-title">Someone small lives here</h2>
      <button className="bird-btn" onClick={() => setHop((h) => h + 1)} aria-label="Say hello to the little bird">
        {hop > 0 && (
          <span className="chirp" key={hop}>
            {CHIRPS[hop % CHIRPS.length]}
          </span>
        )}
        <svg viewBox="0 0 120 100" className={hop ? "bird hop" : "bird"} key={`b${hop}`}>
          <ellipse cx="60" cy="62" rx="32" ry="26" fill="#F2B99A" />
          <circle cx="76" cy="44" r="18" fill="#F2B99A" />
          <ellipse cx="52" cy="66" rx="16" ry="11" fill="#e39f7f" className="wing" />
          <circle cx="81" cy="41" r="3" fill="#38302E" className="eye" />
          <path d="M93 46 L104 49 L93 52 Z" fill="#D98C91" />
          <path d="M50 88 L48 96 M64 88 L66 96" stroke="#827671" strokeWidth="3" strokeLinecap="round" />
        </svg>
      </button>
    </>
  );
}
