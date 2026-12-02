import { useEffect, useState } from "react";
import { useMave } from "../../character/MaveProvider";
import { api, TAB_SESSION } from "../../lib/api";

// ---------------- 6. Memory Match ----------------
const SYMBOLS = ["😄", "🕶️", "☕", "🎶", "🌸", "💃", "🧢", "✨"];

export function MemoryMatchGame() {
  const { controller } = useMave();
  const [level, setLevel] = useState<4 | 6 | 8>(4);
  const [cards, setCards] = useState<{ id: number; sym: string; matched: boolean }[]>([]);
  const [flipped, setFlipped] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const [secs, setSecs] = useState(0);
  const [won, setWon] = useState(false);

  const reset = (pairs: 4 | 6 | 8 = level) => {
    const deck = [...SYMBOLS.slice(0, pairs), ...SYMBOLS.slice(0, pairs)]
      .sort(() => Math.random() - 0.5)
      .map((sym, id) => ({ id, sym, matched: false }));
    setCards(deck);
    setFlipped([]);
    setMoves(0);
    setSecs(0);
    setWon(false);
  };

  useEffect(() => { reset(level); }, [level]);

  useEffect(() => {
    if (won || !cards.length) return;
    const t = window.setInterval(() => setSecs((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [won, cards.length]);

  const flip = (idx: number) => {
    if (won || flipped.length === 2 || flipped.includes(idx) || cards[idx].matched) return;
    const next = [...flipped, idx];
    setFlipped(next);
    if (next.length === 2) {
      setMoves((m) => m + 1);
      const [a, b] = next;
      if (cards[a].sym === cards[b].sym) {
        const updated = cards.map((c, i) => (i === a || i === b ? { ...c, matched: true } : c));
        setCards(updated);
        setFlipped([]);
        if (updated.every((c) => c.matched)) {
          setWon(true);
          controller?.playAnimation("celebrate", { forMs: 5000 });
          void api.activity(TAB_SESSION, "memory_match", "complete");
        }
      } else {
        window.setTimeout(() => setFlipped([]), 650);
      }
    }
  };

  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <div className="chips">
          {([4, 6, 8] as const).map((lv) => (
            <button key={lv} type="button" className={level === lv ? "chip on" : "chip"} onClick={() => setLevel(lv)}>
              {lv === 4 ? "Easy" : lv === 6 ? "Medium" : "Hard"}
            </button>
          ))}
        </div>
        <span className="muted small">Moves: {moves} · {secs}s</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(56px, 1fr))", gap: 8 }}>
        {cards.map((c, i) => {
          const open = flipped.includes(i) || c.matched;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => flip(i)}
              style={{
                height: 60,
                borderRadius: 12,
                border: "1px solid var(--line)",
                background: c.matched ? "var(--peach-wash)" : open ? "var(--card)" : "var(--lavender-wash)",
                fontSize: "1.4em",
                cursor: "pointer",
                transition: "transform 0.2s ease",
              }}
            >
              {open ? c.sym : "✿"}
            </button>
          );
        })}
      </div>
      {won && (
        <div className="callout fade-in">
          <strong>Matched all {level} pairs in {moves} moves ({secs}s)! 🎉</strong>
          <div style={{ marginTop: 6 }}>
            <button type="button" className="btn small" onClick={() => reset(level)}>Play again</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------- 7. Mini Mave's Courtroom ----------------
const COURT_CASES = [
  {
    charge: "Stealing all the chocolates from the kitchen.",
    defenses: [
      { label: "They were calling my name, Your Honor.", verdict: "NOT GUILTY! Chocolate telepathy is legally recognized in this court. 🍫" },
      { label: "I was testing them for safety.", verdict: "CASE DISMISSED! Thank you for your brave public service. 😂" },
    ],
  },
  {
    charge: "Being suspiciously adorable on a weekday.",
    defenses: [
      { label: "I woke up like this, Judge Mave.", verdict: "SENTENCED to one extra cup of chai immediately! ☕" },
      { label: "Objection! That's hearsay.", verdict: "OVERRULED! The court finds you guilty of bringing good vibes. ✨" },
    ],
  },
  {
    charge: "Taking a 3-hour '15 minute power nap'.",
    defenses: [
      { label: "Time moves differently under a blanket.", verdict: "VALID SCIENCE! Case closed, go get a snack. 🌙" },
      { label: "My alarm betrayed me.", verdict: "GUILTY of trusting an alarm clock. Fine: 1 smile! 😄" },
    ],
  },
  {
    charge: "Ignoring responsibilities to stare at memes.",
    defenses: [
      { label: "It was market research, Your Honor.", verdict: "APPROVED! Meme research is essential work. 😂" },
      { label: "I needed a mental reset.", verdict: "ACQUITTED! Rest is protected under Smile law. ✿" },
    ],
  },
];

export function CourtroomGame() {
  const { controller } = useMave();
  const [idx, setIdx] = useState(0);
  const [verdict, setVerdict] = useState<string | null>(null);
  const c = COURT_CASES[idx];

  return (
    <div className="stack">
      <p className="eyebrow">Judge Mini Mave presiding ⚖️</p>
      <p><strong>Accusation:</strong> {c.charge}</p>
      <div className="stack" style={{ gap: 8 }}>
        {c.defenses.map((d) => (
          <button
            key={d.label}
            type="button"
            className="btn"
            style={{ textAlign: "left" }}
            onClick={() => {
              setVerdict(d.verdict);
              controller?.playAnimation("clap", { forMs: 4000 });
              void api.activity(TAB_SESSION, "courtroom", "complete");
            }}
          >
            “{d.label}”
          </button>
        ))}
      </div>
      {verdict && <p className="callout fade-in"><strong>Verdict:</strong> {verdict}</p>}
      <button type="button" className="btn small ghost" onClick={() => { setIdx((i) => (i + 1) % COURT_CASES.length); setVerdict(null); }}>
        Next courtroom case
      </button>
    </div>
  );
}

// ---------------- 8. Mave.exe Has Stopped Working ----------------
const GLITCHES = [
  "ERROR 404: Madam's logic not found. (Just kidding 😂)",
  "CRITICAL WARNING: Too much cuteness detected in sector 7.",
  "SYSTEM PAUSE: Mini Mave forgot why he walked into this room.",
  "REBOOTING: Needs 1 cup of filter coffee to continue.",
];

export function MaveExeGame() {
  const { controller } = useMave();
  const [crashed, setCrashed] = useState(false);
  const [errIdx, setErrIdx] = useState(0);

  const trigger = () => {
    setCrashed(true);
    setErrIdx((i) => (i + 1) % GLITCHES.length);
    controller?.playAnimation("shrug", { forMs: 3000 });
    void api.activity(TAB_SESSION, "mave_exe", "complete");
  };

  return (
    <div className="stack">
      {!crashed ? (
        <>
          <p className="muted small">A completely fictional, harmless little crash gag.</p>
          <button type="button" className="btn primary" onClick={trigger}>Run Mave.exe</button>
        </>
      ) : (
        <div className="callout fade-in" style={{ background: "#232946", color: "#f8f3ec", borderRadius: 14, padding: 16 }}>
          <p style={{ fontFamily: "monospace", margin: "0 0 8px" }}>:( Mave.exe has stopped working</p>
          <p style={{ fontFamily: "monospace", fontSize: "0.95em", margin: "0 0 12px" }}>{GLITCHES[errIdx]}</p>
          <button
            type="button"
            className="btn small"
            onClick={() => {
              setCrashed(false);
              controller?.playAnimation("wave", { forMs: 3000 });
            }}
          >
            Restart Mini Mave 🔄
          </button>
        </div>
      )}
    </div>
  );
}

// ---------------- 9. One-Minute Adventure ----------------
const STORIES = [
  {
    title: "The Rainy-Day Chai Quest",
    start: "It starts pouring outside. You and Mini Mave have one umbrella and a craving for hot samosas.",
    choices: [
      { label: "Dash to the corner chai stall anyway", ending: "You both arrive soaked, laughing, and get the last two hot samosas. Worth it! ☕" },
      { label: "Stay inside and build a blanket fort", ending: "Blanket fort + rain on the window + zero chores. Best afternoon ever. 🌧️" },
    ],
  },
  {
    title: "The Mystery of the Locked Rooftop",
    start: "You find an old brass key labeled 'For a good day' on the staircase.",
    choices: [
      { label: "Open the rooftop garden door", ending: "Fairy lights, cool breeze, and a tiny note that says 'Glad you came up.' ✨" },
      { label: "Keep the key as a lucky charm", ending: "You pocket the key, and somehow the whole rest of the day feels lighter. 🗝️" },
    ],
  },
];

export function AdventureGame() {
  const { controller } = useMave();
  const [storyIdx, setStoryIdx] = useState(0);
  const [ending, setEnding] = useState<string | null>(null);
  const s = STORIES[storyIdx];

  return (
    <div className="stack">
      <strong>{s.title}</strong>
      <p>{s.start}</p>
      <div className="stack" style={{ gap: 8 }}>
        {s.choices.map((ch) => (
          <button
            key={ch.label}
            type="button"
            className="btn"
            style={{ textAlign: "left" }}
            onClick={() => {
              setEnding(ch.ending);
              controller?.playAnimation("celebrate", { forMs: 4000 });
              void api.activity(TAB_SESSION, "one_minute_adventure", "complete");
            }}
          >
            {ch.label}
          </button>
        ))}
      </div>
      {ending && <p className="callout fade-in">{ending}</p>}
      <button type="button" className="btn small ghost" onClick={() => { setStoryIdx((i) => (i + 1) % STORIES.length); setEnding(null); }}>
        Try another story
      </button>
    </div>
  );
}

// ---------------- 10. Build Mini Mave's Day ----------------
export function BuildDayGame() {
  const { controller, instance } = useMave();
  const [mood, setMood] = useState("Cheerful");
  const [food, setFood] = useState("Biryani & Chai");
  const [env, setEnv] = useState("Coffee shop");
  const [act, setAct] = useState("Dance");
  const [acc, setAcc] = useState("Headphones");
  const [built, setBuilt] = useState(false);

  const applyDay = () => {
    setBuilt(true);
    if (controller) {
      if (acc === "Headphones") controller.setAccessory("acc_headphones", true);
      if (acc === "Wristwatch") controller.setAccessory("acc_watch", true);
      if (acc === "Scarf") controller.setAccessory("acc_scarf", true);
      if (act === "Dance") controller.playAnimation("dance_happy", { forMs: 7000 });
      else if (act === "Sing") controller.playAnimation("sing_gesture", { forMs: 7000 });
      else controller.playAnimation("celebrate", { forMs: 5000 });
    }
    if (instance && env === "Coffee shop") instance.setProp("prop_coffee_cup", true);
    void api.activity(TAB_SESSION, "build_maves_day", "complete");
  };

  return (
    <div className="stack">
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8 }}>
        <label>Mood<select value={mood} onChange={(e) => setMood(e.target.value)}><option>Cheerful</option><option>Cozy</option><option>Goofy</option></select></label>
        <label>Food<select value={food} onChange={(e) => setFood(e.target.value)}><option>Biryani &amp; Chai</option><option>Ice Cream</option><option>Filter Coffee</option></select></label>
        <label>Environment<select value={env} onChange={(e) => setEnv(e.target.value)}><option>Coffee shop</option><option>Rainy window</option><option>Garden</option></select></label>
        <label>Activity<select value={act} onChange={(e) => setAct(e.target.value)}><option>Dance</option><option>Sing</option><option>Relax</option></select></label>
        <label>Accessory<select value={acc} onChange={(e) => setAcc(e.target.value)}><option>Headphones</option><option>Wristwatch</option><option>Scarf</option></select></label>
      </div>
      <button type="button" className="btn primary" onClick={applyDay}>Build Mini Mave's Day</button>
      {built && (
        <div className="callout fade-in">
          <strong>Today's Mini Mave Plan ✨</strong>
          <p style={{ margin: "4px 0 0" }}>
            Feeling {mood.toLowerCase()} in the {env.toLowerCase()}, wearing his {acc.toLowerCase()}, enjoying {food} and ready to {act.toLowerCase()}!
          </p>
        </div>
      )}
    </div>
  );
}
