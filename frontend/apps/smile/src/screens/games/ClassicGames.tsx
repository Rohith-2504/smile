import { useEffect, useMemo, useRef, useState } from "react";
import { useMave } from "../../character/MaveProvider";
import { api, TAB_SESSION, type LibraryEntry } from "../../lib/api";
import { Drawer } from "../../ui/Chrome";
import { CollectionBrowser } from "../../ui/CollectionBrowser";
import { useLibraryDeck } from "./useLibraryDeck";

// ---------------- 1. Mystery Envelope (120 notes backed by /api/library/mystery_envelope) ----------------
const ENVELOPES = [
  { id: "conf", label: "Highly confidential", color: "var(--rose-wash)" },
  { id: "dont", label: "Do not open", color: "var(--peach-wash)" },
  { id: "bored", label: "For bored people only", color: "var(--lavender-wash)" },
  { id: "secret", label: "Madam's secret file", color: "var(--cream)" },
  { id: "risk", label: "Open at your own risk", color: "var(--rose-wash)" },
];

const FALLBACK_ENVELOPE = {
  title: "Breaking Warm News",
  category: "warm_dare",
  body: "You don't have to earn a calm five minutes. Take one slow sip of water right now.",
  anim: "wave",
};

export function MysteryEnvelopeGame() {
  const { controller } = useMave();
  const deck = useLibraryDeck("mystery_envelope", undefined, 16);
  const [opened, setOpened] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<{ kind: string; title: string; text: string } | null>(null);
  const [browseOpen, setBrowseOpen] = useState(false);

  const revealItem = (id: string, picked: LibraryEntry | null) => {
    setOpened(id);
    if (picked) {
      setOutcome({ kind: picked.category.replace(/_/g, " "), title: picked.title, text: picked.body });
      const clip = picked.mood === "playful" ? "laugh" : picked.mood === "caring" ? "wave" : "celebrate";
      controller?.playAnimation(clip, { forMs: 5000 });
    } else {
      setOutcome({ kind: FALLBACK_ENVELOPE.category, title: FALLBACK_ENVELOPE.title, text: FALLBACK_ENVELOPE.body });
      controller?.playAnimation(FALLBACK_ENVELOPE.anim, { forMs: 4000 });
    }
    void api.activity(TAB_SESSION, "mystery_envelope", "complete");
  };

  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <p className="muted small" style={{ margin: 0 }}>Pick a sealed envelope — draws from 120 unique notes.</p>
        <button type="button" className="btn ghost sm" onClick={() => setBrowseOpen(true)}>
          Browse Archive
        </button>
      </div>
      <div className="chips" style={{ gap: 10 }}>
        {ENVELOPES.map((e) => (
          <button
            key={e.id}
            type="button"
            className={opened === e.id ? "btn primary" : "btn"}
            style={{ background: opened === e.id ? undefined : e.color, transition: "transform 0.2s ease" }}
            onClick={() => revealItem(e.id, deck.drawNext())}
          >
            ✉️ {e.label}
          </button>
        ))}
      </div>
      {outcome && (
        <div className="callout fade-in" style={{ marginTop: 10 }}>
          <p className="eyebrow">{outcome.kind} · {outcome.title}</p>
          <p className="serif" style={{ fontSize: "1.1em", margin: "6px 0" }}>{outcome.text}</p>
          <button type="button" className="btn small ghost" onClick={() => { setOpened(null); setOutcome(null); }}>
            Pick another envelope
          </button>
        </div>
      )}
      <Drawer open={browseOpen} title="Mystery Envelope Archive (120)" onClose={() => setBrowseOpen(false)}>
        <CollectionBrowser
          collection="mystery_envelope"
          actionLabel="Open Now"
          onAction={(item) => {
            setBrowseOpen(false);
            revealItem("conf", item);
          }}
        />
      </Drawer>
    </div>
  );
}

// ---------------- 2. Spin the Wheel (120 outcomes backed by /api/library/wheel_outcomes) ----------------
const SLICES = [
  { label: "Joy", color: "#f8c8d8", cat: "joy", anim: "celebrate" },
  { label: "Warm Dare", color: "#ffe4d6", cat: "dare", anim: "wave" },
  { label: "Silly Move", color: "#e9ddf8", cat: "silly", anim: "dance_silly" },
  { label: "Tea Break", color: "#f1e8dd", cat: "reflection", anim: "calm" },
  { label: "Kindness", color: "#e9f2e6", cat: "kindness", anim: "clap" },
  { label: "Mave Dance", color: "#fbe8dc", cat: "mave_move", anim: "dance_groove" },
  { label: "Reflect", color: "#ece6f6", cat: "reflection", anim: "head_nod" },
  { label: "Wildcard", color: "#f6e1e0", cat: "silly", anim: "laugh_soft" },
];

export function WheelOfChaosGame() {
  const { controller } = useMave();
  const deck = useLibraryDeck("wheel_outcomes", undefined, 16);
  const [angle, setAngle] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<{ label: string; title: string; reaction: string; color: string } | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);

  const spin = () => {
    if (spinning) return;
    setSpinning(true);
    setResult(null);
    const idx = Math.floor(Math.random() * SLICES.length);
    const sliceAngle = 360 / SLICES.length;
    const target = angle + 1440 + (360 - idx * sliceAngle - sliceAngle / 2);
    setAngle(target);
    const slice = SLICES[idx];
    const picked = deck.drawNext();
    window.setTimeout(() => {
      setSpinning(false);
      const clip = (picked?.meta?.clip as string | undefined) || slice.anim;
      setResult({
        label: slice.label,
        title: picked?.title ?? slice.label,
        reaction: picked?.body ?? "Step back for twenty calm seconds and smile!",
        color: slice.color,
      });
      controller?.playAnimation(clip, { forMs: 6000 });
      void api.activity(TAB_SESSION, "wheel_of_chaos", "complete");
    }, 2600);
  };

  return (
    <div className="stack" style={{ alignItems: "center", textAlign: "center", gap: 14 }}>
      <div className="row" style={{ width: "100%", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ textAlign: "left" }}>
          <h3 className="serif" style={{ margin: "0 0 2px", fontSize: "1.4rem" }}>Spin the Wheel</h3>
          <p className="muted small" style={{ margin: 0 }}>Draws from 120 playful, cozy, and mindful outcomes.</p>
        </div>
        <button type="button" className="btn ghost sm" onClick={() => setArchiveOpen(true)}>
          View 120 Outcomes
        </button>
      </div>
      <div
        style={{
          position: "relative",
          width: "min(320px, 78vw)",
          height: "min(320px, 78vw)",
          margin: "4px auto",
          padding: 8,
          borderRadius: "50%",
          background: "radial-gradient(circle, rgba(248, 200, 216, 0.35) 0%, rgba(233, 221, 248, 0.25) 65%, transparent 75%)",
        }}
      >
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            top: -6,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 4,
            width: 0,
            height: 0,
            borderLeft: "13px solid transparent",
            borderRight: "13px solid transparent",
            borderTop: "22px solid var(--rose-deep)",
            filter: "drop-shadow(0 3px 5px rgba(56,48,46,0.25))",
          }}
        />
        <svg
          viewBox="0 0 220 220"
          style={{
            width: "100%",
            height: "100%",
            transform: `rotate(${angle}deg)`,
            transition: "transform 2.6s cubic-bezier(0.14, 0.86, 0.24, 1)",
            filter: "drop-shadow(0 12px 24px rgba(56, 48, 46, 0.14))",
          }}
        >
          <circle cx="110" cy="110" r="106" fill="var(--lavender-deep)" />
          <circle cx="110" cy="110" r="100" fill="none" stroke="rgba(255,252,248,0.45)" strokeWidth="1.5" />
          {SLICES.map((s, i) => {
            const a0 = (i * 45 - 90) * (Math.PI / 180);
            const a1 = ((i + 1) * 45 - 90) * (Math.PI / 180);
            const x0 = 110 + 98 * Math.cos(a0);
            const y0 = 110 + 98 * Math.sin(a0);
            const x1 = 110 + 98 * Math.cos(a1);
            const y1 = 110 + 98 * Math.sin(a1);
            const mid = ((i + 0.5) * 45 - 90) * (Math.PI / 180);
            const tx = 110 + 62 * Math.cos(mid);
            const ty = 110 + 62 * Math.sin(mid);
            const pegX = 110 + 102 * Math.cos(a0);
            const pegY = 110 + 102 * Math.sin(a0);
            const starX = 110 + 36 * Math.cos(mid);
            const starY = 110 + 36 * Math.sin(mid);
            return (
              <g key={s.label}>
                <path d={`M110,110 L${x0},${y0} A98,98 0 0,1 ${x1},${y1} Z`} fill={s.color} stroke="#fffcf8" strokeWidth="1.8" />
                <circle cx={pegX} cy={pegY} r="2.6" fill="#fffcf8" />
                <circle cx={starX} cy={starY} r="1.8" fill="rgba(56,48,46,0.22)" />
                <text
                  x={tx}
                  y={ty}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize="7.4"
                  fontWeight="700"
                  fill="#38302e"
                  transform={`rotate(${i * 45 + 22.5} ${tx} ${ty})`}
                >
                  {s.label}
                </text>
              </g>
            );
          })}
          <circle cx="110" cy="110" r="24" fill="#fffcf8" />
        </svg>
        <button
          type="button"
          onClick={spin}
          disabled={spinning}
          aria-label="Spin the wheel"
          style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            transform: "translate(-50%, -50%)",
            width: 58,
            height: 58,
            borderRadius: "50%",
            border: "4px solid #fffcf8",
            background: "linear-gradient(145deg, var(--lavender-deep) 0%, #564388 100%)",
            color: "#fffcf8",
            fontWeight: 700,
            fontSize: "1.1rem",
            cursor: spinning ? "default" : "pointer",
            boxShadow: "0 6px 16px rgba(56, 48, 46, 0.28)",
            zIndex: 3,
          }}
        >
          {spinning ? "…" : "↻"}
        </button>
      </div>
      <button type="button" className="btn primary" disabled={spinning} onClick={spin}>
        {spinning ? "Spinning…" : result ? "Spin again!" : "Spin the Wheel!"}
      </button>
      {result && (
        <div
          className="callout fade-in"
          style={{ width: "100%", textAlign: "left", background: result.color, borderColor: "rgba(56, 48, 46, 0.14)" }}
        >
          <span className="eyebrow">{result.label}</span>
          <strong style={{ display: "block", fontSize: "1.05rem" }}>{result.title}</strong>
          <p style={{ margin: "4px 0 0" }}>{result.reaction}</p>
        </div>
      )}
      <Drawer open={archiveOpen} title="Wheel of Chaos Outcomes (120)" onClose={() => setArchiveOpen(false)}>
        <CollectionBrowser collection="wheel_outcomes" />
      </Drawer>
    </div>
  );
}

// ---------------- 3. Detective Mave (115 cases backed by /api/library/detective_cases) ----------------
interface CaseData {
  id: string;
  level: string;
  title: string;
  intro: string;
  clues: string[];
  suspects: string[];
  answer: number;
  winText: string;
}

const FALLBACK_CASE: CaseData = {
  id: "fallback-1",
  level: "Easy",
  title: "The Vanishing Biryani Box",
  intro: "Someone ate the last spoon of Friday biryani from the fridge. Detective Mave is on the case!",
  clues: ["A tiny drop of raita on the remote", "Suspiciously innocent whistling from the couch", "A spoon hidden behind a pillow"],
  suspects: ["The Couch Potato", "The Neighbor's Cat", "Mini Mave Himself"],
  answer: 0,
  winText: "CASE CLOSED! The Couch Potato confessed after one look at the remote.",
};

function toCase(e: LibraryEntry | null): CaseData {
  if (!e) return FALLBACK_CASE;
  const clues = Array.isArray(e.meta.clues) ? (e.meta.clues as string[]) : FALLBACK_CASE.clues;
  const suspects = Array.isArray(e.meta.suspects) ? (e.meta.suspects as string[]) : FALLBACK_CASE.suspects;
  const answer = typeof e.meta.answer === "number" ? e.meta.answer : 0;
  const solution = typeof e.meta.solution === "string" ? e.meta.solution : FALLBACK_CASE.winText;
  return { id: e.id, level: e.difficulty || "medium", title: e.title, intro: e.body, clues, suspects, answer, winText: solution };
}

export function DetectiveMaveGame() {
  const { controller } = useMave();
  const deck = useLibraryDeck("detective_cases", undefined, 16);
  const [active, setActive] = useState<CaseData | null>(null);
  const [revealed, setRevealed] = useState(1);
  const [tried, setTried] = useState<number[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [solved, setSolved] = useState(false);
  const [score, setScore] = useState(0);
  const [archiveOpen, setArchiveOpen] = useState(false);

  const c = active ?? toCase(deck.current);

  const loadCase = (entry: LibraryEntry | null) => {
    setActive(toCase(entry));
    setRevealed(1);
    setTried([]);
    setMsg(null);
    setSolved(false);
  };

  const guess = (idx: number) => {
    if (solved) return;
    if (idx === c.answer) {
      setSolved(true);
      setScore((s) => s + 1);
      setMsg(c.winText);
      controller?.playAnimation("celebrate", { forMs: 4000 });
      void api.activity(TAB_SESSION, "detective_mave", "complete");
    } else {
      setTried((t) => (t.includes(idx) ? t : [...t, idx]));
      setMsg("Interesting hunch — inspect the remaining clues before locking in the suspect!");
      controller?.playAnimation("think_chin", { forMs: 3000 });
    }
  };

  return (
    <div className="detective-panel">
      <div className="detective-head">
        <div>
          <span className="eyebrow">Detective Desk · Solved: {score}</span>
          <h3 className="serif" style={{ margin: "2px 0 0", fontSize: "1.2rem" }}>{c.title}</h3>
        </div>
        <div className="row tight" style={{ gap: 6 }}>
          <span className="pill soft">{c.level}</span>
          <span className="pill soft">Clues {revealed}/{c.clues.length}</span>
          <button type="button" className="btn ghost sm" onClick={() => setArchiveOpen(true)}>
            All 115 Cases
          </button>
        </div>
      </div>

      <p style={{ margin: 0, color: "var(--ink-2)" }}>{c.intro}</p>

      <div className="detective-clues">
        {c.clues.slice(0, revealed).map((cl, i) => (
          <div key={i} className="detective-clue-card fade-in">
            <span className="clue-badge">Clue {i + 1}</span>
            <span>{cl}</span>
          </div>
        ))}
        {revealed < c.clues.length && (
          <button type="button" className="btn small ghost" onClick={() => setRevealed((r) => r + 1)}>
            Inspect next clue ({revealed}/{c.clues.length})
          </button>
        )}
      </div>

      <div>
        <p className="eyebrow" style={{ marginBottom: 8 }}>Who did it?</p>
        <div className="detective-suspects">
          {c.suspects.map((s, i) => {
            const isWinner = solved && i === c.answer;
            const isWrong = tried.includes(i);
            return (
              <button
                key={s}
                type="button"
                className={`suspect-btn ${isWinner ? "won" : isWrong ? "wrong" : ""}`}
                disabled={solved || isWrong}
                onClick={() => guess(i)}
              >
                <span>{isWinner ? "🎉" : isWrong ? "✕" : "🕵️"}</span>
                <span>{s}</span>
              </button>
            );
          })}
        </div>
      </div>

      {msg && (
        <div className={`detective-result fade-in ${solved ? "ok" : "hint"}`} role="status">
          {msg}
        </div>
      )}

      <div className="row tight" style={{ justifyContent: "space-between", paddingTop: 4 }}>
        <button type="button" className="btn small primary" onClick={() => loadCase(deck.drawNext())}>
          Next mystery case →
        </button>
      </div>

      <Drawer open={archiveOpen} title="Detective Mave Case Files (115)" onClose={() => setArchiveOpen(false)}>
        <CollectionBrowser
          collection="detective_cases"
          actionLabel="Investigate Case"
          onAction={(item) => {
            setArchiveOpen(false);
            loadCase(item);
          }}
        />
      </Drawer>
    </div>
  );
}

// ---------------- 4. Mini Mave Quiz Arcade (115 questions backed by /api/library/quizzes) ----------------
const FALLBACK_QUIZZES = [
  { id: "fq-1", title: "Key With Zero Locks", q: "What has lots of keys you can press effortlessly, yet cannot open a single wooden door?", opts: ["Locksmith belt", "A grand piano", "Crossword", "Desk drawer"], a: 1, fact: "88 piano keys — all melody, zero latches!" },
  { id: "fq-2", title: "Golden Rule", q: "What is Mini Mave's golden rule?", opts: ["No pressure, just smile", "Reply in 2 seconds", "100% serious always", "Zero snacks"], a: 0, fact: "Calm warmth always wins." },
];

export function KnowMaveQuizGame() {
  const { controller } = useMave();
  const [cat, setCat] = useState<string>("all");
  const deck = useLibraryDeck("quizzes", cat === "all" ? undefined : cat, 15);
  const [roundSeed, setRoundSeed] = useState(0);
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [done, setDone] = useState(false);

  const questions = useMemo(() => {
    if (deck.items.length >= 4) {
      const start = (roundSeed * 4) % deck.items.length;
      const slice: LibraryEntry[] = [];
      for (let i = 0; i < 4; i++) slice.push(deck.items[(start + i) % deck.items.length]);
      return slice.map((e) => ({
        id: e.id,
        title: e.title,
        q: e.body,
        opts: (e.meta.options as string[]) ?? FALLBACK_QUIZZES[0].opts,
        a: typeof e.meta.answerIndex === "number" ? e.meta.answerIndex : 0,
        fact: (e.meta.funFact as string) ?? "",
      }));
    }
    return FALLBACK_QUIZZES;
  }, [deck.items, roundSeed]);

  const cur = questions[step] ?? questions[0];

  const selectOpt = (idx: number) => {
    if (picked !== null) return;
    setPicked(idx);
    if (idx === cur.a) {
      setScore((s) => s + 1);
      controller?.playAnimation("thumbs_up", { forMs: 2500 });
    } else {
      controller?.playAnimation("head_nod", { forMs: 2500 });
    }
  };

  const nextStep = () => {
    if (step + 1 >= questions.length) {
      setDone(true);
      controller?.playAnimation(score >= 3 ? "celebrate" : "laugh_soft", { forMs: 4000 });
      void api.activity(TAB_SESSION, "know_mini_mave", "complete");
    } else {
      setStep((s) => s + 1);
      setPicked(null);
    }
  };

  const restart = () => {
    setRoundSeed((r) => r + 1);
    setStep(0);
    setPicked(null);
    setScore(0);
    setDone(false);
    void deck.reload();
  };

  return (
    <div className="stack">
      <div className="chips" aria-label="Quiz topics">
        {[
          ["all", "All (115)"],
          ["riddles", "Riddles"],
          ["everyday_science", "Science"],
          ["wordplay", "Wordplay"],
          ["telugu_culture", "Telugu & Culture"],
          ["cozy_logic", "Logic"],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={cat === id ? "chip on" : "chip"}
            onClick={() => {
              setCat(id);
              setStep(0);
              setPicked(null);
              setScore(0);
              setDone(false);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {done ? (
        <div className="stack callout fade-in">
          <p className="serif" style={{ fontSize: "1.25rem", margin: 0 }}>Score: {score} / {questions.length}</p>
          <p style={{ margin: 0 }}>
            {score >= 3
              ? "Sharp eyes and easy confidence — certified Mini Mave trivia champ!"
              : "Nice warm-up! Spin up another fresh pack from all 115 questions."}
          </p>
          <div>
            <button type="button" className="btn primary small" onClick={restart}>Play New Pack</button>
          </div>
        </div>
      ) : (
        <div className="stack">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span className="muted small">Question {step + 1} of {questions.length} · {cur.title}</span>
            <span className="muted small">Score: {score}</span>
          </div>
          <p style={{ margin: 0 }}><strong>{cur.q}</strong></p>
          <div className="stack" style={{ gap: 8 }}>
            {cur.opts.map((o, i) => {
              const isChosen = picked === i;
              const isRight = picked !== null && i === cur.a;
              return (
                <button
                  key={o}
                  type="button"
                  disabled={picked !== null}
                  className={`btn ${isRight ? "soft" : ""}`}
                  style={{
                    textAlign: "left",
                    borderColor: isRight ? "var(--sage)" : isChosen ? "var(--rose)" : undefined,
                    background: isRight ? "#e9f5eb" : isChosen ? "var(--rose-wash)" : undefined,
                  }}
                  onClick={() => selectOpt(i)}
                >
                  {o}
                </button>
              );
            })}
          </div>
          {picked !== null && (
            <div className="callout fade-in">
              <p style={{ margin: "0 0 8px" }}>
                <strong>{picked === cur.a ? "Spot on!" : "Close one —"}</strong> {cur.fact}
              </p>
              <button type="button" className="btn small primary" onClick={nextStep}>
                {step + 1 >= questions.length ? "Finish Round" : "Next Question →"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------- 5. Catch Mini Mave ----------------
export function CatchMaveGame() {
  const { controller } = useMave();
  const [playing, setPlaying] = useState(false);
  const [score, setScore] = useState(0);
  const [left, setLeft] = useState(15);
  const [pos, setPos] = useState({ x: 40, y: 40 });
  const timer = useRef<number>();
  const mover = useRef<number>();

  useEffect(() => {
    if (!playing) return;
    const speed = Math.max(430, 1080 - score * 42);
    mover.current = window.setInterval(() => {
      setPos({ x: 12 + Math.random() * 76, y: 14 + Math.random() * 72 });
    }, speed);
    return () => window.clearInterval(mover.current);
  }, [playing, score]);

  useEffect(() => {
    if (!playing) return;
    timer.current = window.setInterval(() => {
      setLeft((l) => {
        if (l <= 1) {
          setPlaying(false);
          controller?.playAnimation("celebrate", { forMs: 4000 });
          void api.activity(TAB_SESSION, "catch_mini_mave", "complete");
          return 0;
        }
        return l - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer.current);
  }, [playing, controller]);

  const start = () => {
    setScore(0);
    setLeft(15);
    setPlaying(true);
    setPos({ x: 45, y: 45 });
  };

  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <span>Score: <strong>{score}</strong></span>
        <span>Time: <strong>{left}s</strong></span>
      </div>
      <div
        style={{
          position: "relative",
          height: 220,
          borderRadius: 16,
          background: "var(--peach-wash)",
          border: "1px solid var(--line)",
          overflow: "hidden",
          touchAction: "manipulation",
        }}
      >
        {playing ? (
          <button
            type="button"
            onClick={() => {
              setScore((s) => s + 1);
              setPos({ x: 12 + Math.random() * 76, y: 14 + Math.random() * 72 });
            }}
            style={{
              position: "absolute",
              left: `${pos.x}%`,
              top: `${pos.y}%`,
              transform: "translate(-50%, -50%)",
              padding: "10px 14px",
              borderRadius: 999,
              border: "none",
              background: "var(--card)",
              boxShadow: "var(--shadow)",
              cursor: "pointer",
              fontSize: "1.05rem",
            }}
          >
            😄 Mave!
          </button>
        ) : (
          <div style={{ display: "grid", placeItems: "center", height: "100%", textAlign: "center", padding: 16 }}>
            <p>{left === 0 ? `Time's up! Caught Mini Mave ${score} times!` : "Tap Mini Mave before he hops away!"}</p>
            <button type="button" className="btn primary" onClick={start}>
              {left === 0 ? "Play again" : "Start (15s)"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
