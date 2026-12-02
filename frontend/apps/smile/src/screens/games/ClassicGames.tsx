import { useEffect, useMemo, useRef, useState } from "react";
import { useMave } from "../../character/MaveProvider";
import { api, TAB_SESSION } from "../../lib/api";

// ---------------- 1. Mystery Envelope ----------------
const ENVELOPES = [
  { id: "conf", label: "Highly confidential", color: "var(--rose-wash)" },
  { id: "dont", label: "Do not open", color: "var(--peach-wash)" },
  { id: "bored", label: "For bored people only", color: "var(--lavender-wash)" },
  { id: "secret", label: "Madam's secret file", color: "var(--cream)" },
  { id: "risk", label: "Open at your own risk", color: "var(--rose-wash)" },
];
const ENVELOPE_OUTCOMES = [
  { kind: "Funny message", text: "Breaking news: local legend spotted smiling at their screen. Witnesses say it's adorable. 😂", anim: "laugh" },
  { kind: "Compliment", text: "Honestly? Your vibe makes even a random Tuesday feel like a weekend.", anim: "celebrate" },
  { kind: "Silly challenge", text: "30-second mission: drink two sips of water and pretend you're in a dramatic slow-motion movie.", anim: "clap" },
  { kind: "Mini riddle", text: "Riddle: I have keys but no locks, space but no room. You can enter, but can't go outside. (Answer: A keyboard!)", anim: "thinking" },
  { kind: "Short poem", text: "Chai is warm, the sky is wide, / No need to rush the afternoon tide.", anim: "wave" },
  { kind: "Surprise dance", text: "Arrey! You unlocked Mini Mave's emergency goofy dance! 💃", anim: "dance_goofy" },
  { kind: "Thoughtful note", text: "You don't have to earn rest. Take a breath — you're doing fine.", anim: "wave" },
];

export function MysteryEnvelopeGame() {
  const { controller } = useMave();
  const [opened, setOpened] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<(typeof ENVELOPE_OUTCOMES)[number] | null>(null);
  const [used, setUsed] = useState<number[]>([]);

  const pickEnvelope = (id: string) => {
    setOpened(id);
    const pool = ENVELOPE_OUTCOMES.map((_, i) => i).filter((i) => !used.includes(i));
    const idx = (pool.length ? pool : ENVELOPE_OUTCOMES.map((_, i) => i))[Math.floor(Math.random() * (pool.length || ENVELOPE_OUTCOMES.length))];
    setUsed((prev) => (pool.length ? [...prev, idx] : [idx]));
    const res = ENVELOPE_OUTCOMES[idx];
    setOutcome(res);
    controller?.playAnimation(res.anim, { forMs: 5000 });
    void api.activity(TAB_SESSION, "mystery_envelope", "complete");
  };

  return (
    <div className="stack">
      <p className="muted small">Pick an envelope. Each one hides something different.</p>
      <div className="chips" style={{ gap: 10 }}>
        {ENVELOPES.map((e) => (
          <button
            key={e.id}
            type="button"
            className={opened === e.id ? "btn primary" : "btn"}
            style={{ background: opened === e.id ? undefined : e.color, transition: "transform 0.2s ease" }}
            onClick={() => pickEnvelope(e.id)}
          >
            ✉️ {e.label}
          </button>
        ))}
      </div>
      {outcome && (
        <div className="callout fade-in" style={{ marginTop: 10 }}>
          <p className="eyebrow">{outcome.kind}</p>
          <p className="serif" style={{ fontSize: "1.1em", margin: "6px 0" }}>{outcome.text}</p>
          <button type="button" className="btn small ghost" onClick={() => { setOpened(null); setOutcome(null); }}>
            Pick another envelope
          </button>
        </div>
      )}
    </div>
  );
}

// ---------------- 2. Spin the Wheel ----------------
const SLICES = [
  { label: "Movie", color: "#f8c8d8", reaction: "Movie time! Pick something fun and grab popcorn — zero pressure 🍿", anim: "celebrate" },
  { label: "Coffee", color: "#ffe4d6", reaction: "Coffee break! Iced latte or filter coffee — your call ☕", anim: "wave" },
  { label: "Ice cream", color: "#e9ddf8", reaction: "Ice cream run! Cone or cup, classic flavor 🍦", anim: "celebrate" },
  { label: "Chai & snacks", color: "#f1e8dd", reaction: "Chai + crispy snack break! Best combo ever 🫖", anim: "clap" },
  { label: "Long walk", color: "#e9f2e6", reaction: "Evening walk with good music and zero rush 🌿", anim: "wave" },
  { label: "Mave dances!", color: "#fbe8dc", reaction: "Music ekkadaaa? Mini Mave dance break! 💃", anim: "dance_groove" },
  { label: "Random song", color: "#ece6f6", reaction: "Headphones on! Check out a Telugu melody in Music Corner 🎶", anim: "sing_gesture" },
  { label: "Gentle roast", color: "#f6e1e0", reaction: "Avunaa? 😂 Okay, your browser has 47 tabs open and zero regrets!", anim: "laugh" },
];

export function WheelOfChaosGame() {
  const { controller } = useMave();
  const [angle, setAngle] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<(typeof SLICES)[number] | null>(null);

  const spin = () => {
    if (spinning) return;
    setSpinning(true);
    setResult(null);
    const idx = Math.floor(Math.random() * SLICES.length);
    const sliceAngle = 360 / SLICES.length;
    const target = angle + 1440 + (360 - idx * sliceAngle - sliceAngle / 2);
    setAngle(target);
    window.setTimeout(() => {
      setSpinning(false);
      const picked = SLICES[idx];
      setResult(picked);
      controller?.playAnimation(picked.anim, { forMs: 6000 });
      void api.activity(TAB_SESSION, "wheel_of_chaos", "complete");
    }, 2600);
  };

  return (
    <div className="stack" style={{ alignItems: "center", textAlign: "center", gap: 16 }}>
      <div>
        <h3 className="serif" style={{ margin: "0 0 4px", fontSize: "1.45rem" }}>Spin the Wheel</h3>
        <p className="muted small" style={{ margin: 0 }}>
          Tap the center or Spin — casual ideas, zero pressure.
        </p>
      </div>
      <div
        style={{
          position: "relative",
          width: "min(336px, 80vw)",
          height: "min(336px, 80vw)",
          margin: "6px auto",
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
                  fontSize="7.6"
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
          style={{
            width: "100%",
            textAlign: "left",
            background: result.color,
            borderColor: "rgba(56, 48, 46, 0.14)",
          }}
        >
          <strong style={{ fontSize: "1.05rem" }}>{result.label}</strong>
          <p style={{ margin: "4px 0 0" }}>{result.reaction}</p>
        </div>
      )}
    </div>
  );
}

// ---------------- 3. Detective Mave ----------------
const CASES = [
  {
    level: "Easy",
    title: "The Vanishing Biryani Box",
    intro: "Someone ate the last spoon of Friday biryani from the fridge. Detective Mave is on the case! 🕵️",
    clues: ["A tiny drop of raita on the remote", "Suspiciously innocent whistling from the couch", "A spoon hidden behind a pillow"],
    suspects: ["The Couch Potato", "The Neighbor's Cat", "Mini Mave Himself"],
    answer: 0,
    wrongJoke: "Arrey! That's a wild theory 😂 Look at the raita on the remote!",
    winText: "CASE CLOSED! The Couch Potato confessed after one look at the remote.",
  },
  {
    level: "Medium",
    title: "The Midnight Chai Heist",
    intro: "All the ginger biscuits disappeared at 11:45 PM. Who is the biscuit bandit?",
    clues: ["Crumbs leading toward the laptop", "A warm mug still on the desk", "Browser history: 'how to stay awake'"],
    suspects: ["The Sleepy Coder", "The Ceiling Fan", "A Time Traveler"],
    answer: 0,
    wrongJoke: "A time traveler for ginger biscuits? 😂 Respectable, but check the laptop crumbs!",
    winText: "BINGO! The Sleepy Coder needed emergency biscuit fuel.",
  },
];

export function DetectiveMaveGame() {
  const { controller } = useMave();
  const [caseIdx, setCaseIdx] = useState(0);
  const [revealed, setRevealed] = useState(1);
  const [tried, setTried] = useState<number[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [solved, setSolved] = useState(false);
  const c = CASES[caseIdx];

  const guess = (idx: number) => {
    if (solved) return;
    if (idx === c.answer) {
      setSolved(true);
      setMsg(c.winText);
      controller?.playAnimation("celebrate", { forMs: 4000 });
      void api.activity(TAB_SESSION, "detective_mave", "complete");
    } else {
      setTried((t) => (t.includes(idx) ? t : [...t, idx]));
      setMsg(c.wrongJoke);
      controller?.playAnimation("thinking", { forMs: 3000 });
    }
  };

  return (
    <div className="detective-panel">
      <div className="detective-head">
        <div>
          <span className="eyebrow">Case #{caseIdx + 1}</span>
          <h3 className="serif" style={{ margin: "2px 0 0", fontSize: "1.2rem" }}>{c.title}</h3>
        </div>
        <div className="row tight" style={{ gap: 6 }}>
          <span className="pill soft">{c.level}</span>
          <span className="pill soft">Clues {revealed}/{c.clues.length}</span>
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
            🔍 Inspect next clue ({revealed}/{c.clues.length})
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
                <span>{isWinner ? "🎉" : isWrong ? "❌" : "🕵️"}</span>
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
        <button
          type="button"
          className="btn small primary"
          onClick={() => {
            setCaseIdx((i) => (i + 1) % CASES.length);
            setRevealed(1);
            setTried([]);
            setMsg(null);
            setSolved(false);
          }}
        >
          Next mystery case →
        </button>
      </div>
    </div>
  );
}

// ---------------- 4. How Well Do You Know Mini Mave? ----------------
const MAVE_QUIZ = [
  { q: "What is Mini Mave's golden rule?", opts: ["No pressure, just smile", "Reply in 2 seconds", "100% serious always"], a: 0 },
  { q: "What does 'entra ippudu?' usually mean from him?", opts: ["Playful surprise or confusion", "A math formula", "Goodnight"], a: 0 },
  { q: "What happens if you say 'I don't want to talk'?", opts: ["He gives you space quietly", "He spams 10 questions", "He gets dramatic"], a: 0 },
  { q: "Which food makes him instantly happy?", opts: ["Biryani & chai", "Plain cardboard", "Cold soup"], a: 0 },
  { q: "Is Mini Mave actually Mave himself?", opts: ["Nope, he's an AI character inspired by Mave", "Yes, Mave is typing live", "He's a toaster"], a: 0 },
];

export function KnowMaveQuizGame() {
  const { controller } = useMave();
  const questions = useMemo(() => [...MAVE_QUIZ].sort(() => Math.random() - 0.5).slice(0, 4), []);
  const [step, setStep] = useState(0);
  const [score, setScore] = useState(0);
  const [done, setDone] = useState(false);

  const answer = (idx: number) => {
    const ok = idx === questions[step].a;
    if (ok) setScore((s) => s + 1);
    if (step + 1 >= questions.length) {
      setDone(true);
      controller?.playAnimation(score + (ok ? 1 : 0) >= 3 ? "celebrate" : "laugh", { forMs: 4000 });
      void api.activity(TAB_SESSION, "know_mini_mave", "complete");
    } else {
      setStep((s) => s + 1);
    }
  };

  if (done) {
    return (
      <div className="stack">
        <p className="serif" style={{ fontSize: "1.2em" }}>Score: {score} / {questions.length}</p>
        <p>{score >= 3 ? "AYYOOO! Certified Mini Mave bestie! 😂" : "Sarle madammm, we'll hang out more and you'll know everything! 😄"}</p>
        <button type="button" className="btn small" onClick={() => { setStep(0); setScore(0); setDone(false); }}>Play again</button>
      </div>
    );
  }
  const cur = questions[step];
  return (
    <div className="stack">
      <p className="muted small">Question {step + 1} of {questions.length}</p>
      <p><strong>{cur.q}</strong></p>
      <div className="stack" style={{ gap: 8 }}>
        {cur.opts.map((o, i) => (
          <button key={o} type="button" className="btn" style={{ textAlign: "left" }} onClick={() => answer(i)}>
            {o}
          </button>
        ))}
      </div>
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
    const speed = Math.max(450, 1100 - score * 45);
    mover.current = window.setInterval(() => {
      setPos({ x: 10 + Math.random() * 75, y: 12 + Math.random() * 70 });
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
              setPos({ x: 10 + Math.random() * 75, y: 12 + Math.random() * 70 });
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
              fontSize: "1.1em",
            }}
          >
            😄 Mave!
          </button>
        ) : (
          <div style={{ display: "grid", placeItems: "center", height: "100%", textAlign: "center", padding: 16 }}>
            <p>{left === 0 ? `Time's up! You caught Mini Mave ${score} times! 🎉` : "Tap Mini Mave before he hops away!"}</p>
            <button type="button" className="btn primary" onClick={start}>
              {left === 0 ? "Play again" : "Start (15s)"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
