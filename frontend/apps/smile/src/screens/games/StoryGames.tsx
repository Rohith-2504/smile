import { useEffect, useState } from "react";
import { useMave } from "../../character/MaveProvider";
import { api, TAB_SESSION, type LibraryEntry } from "../../lib/api";
import { Drawer } from "../../ui/Chrome";
import { CollectionBrowser } from "../../ui/CollectionBrowser";
import { useLibraryDeck } from "./useLibraryDeck";

// ---------------- 6. Memory Match ----------------
const DECK_SETS = [
  { id: "classic", label: "Smile Mix", syms: ["😄", "🕶️", "☕", "🎶", "🌸", "💃", "🧢", "✨"] },
  { id: "tea", label: "Tea & Cafe", syms: ["🫖", "🥐", "🍪", "🧁", "🍯", "☕", "🕯️", "📖"] },
  { id: "garden", label: "Garden", syms: ["🌿", "🌧️", "🦋", "🌼", "🪴", "🍃", "☀️", "🍓"] },
];

export function MemoryMatchGame() {
  const { controller } = useMave();
  const [themeId, setThemeId] = useState("classic");
  const [level, setLevel] = useState<4 | 6 | 8>(4);
  const [cards, setCards] = useState<{ id: number; sym: string; matched: boolean }[]>([]);
  const [flipped, setFlipped] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const [secs, setSecs] = useState(0);
  const [won, setWon] = useState(false);

  const syms = DECK_SETS.find((d) => d.id === themeId)?.syms ?? DECK_SETS[0].syms;

  const reset = (pairs: 4 | 6 | 8 = level, symbols = syms) => {
    const deck = [...symbols.slice(0, pairs), ...symbols.slice(0, pairs)]
      .sort(() => Math.random() - 0.5)
      .map((sym, id) => ({ id, sym, matched: false }));
    setCards(deck);
    setFlipped([]);
    setMoves(0);
    setSecs(0);
    setWon(false);
  };

  useEffect(() => {
    reset(level, syms);
  }, [level, themeId]);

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
          {DECK_SETS.map((d) => (
            <button key={d.id} type="button" className={themeId === d.id ? "chip on" : "chip"} onClick={() => setThemeId(d.id)}>
              {d.label}
            </button>
          ))}
        </div>
        <div className="chips">
          {([4, 6, 8] as const).map((lv) => (
            <button key={lv} type="button" className={level === lv ? "chip on" : "chip"} onClick={() => setLevel(lv)}>
              {lv === 4 ? "Easy" : lv === 6 ? "Medium" : "Hard"}
            </button>
          ))}
        </div>
      </div>
      <span className="muted small">Moves: {moves} · {secs}s</span>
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
          <strong>Matched all {level} pairs in {moves} moves ({secs}s)!</strong>
          <div style={{ marginTop: 6 }}>
            <button type="button" className="btn small" onClick={() => reset(level, syms)}>Play again</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------- 7. Mini Mave's Courtroom ----------------
const FALLBACK_COURT = {
  title: "Stealing kitchen chocolates",
  charge: "Did you quietly relocate all three kitchen truffles right after midnight?",
  verdictGood: "ACQUITTED — Chocolate appreciation counts as emergency joy.",
  verdictPlayful: "SENTENCED — Pay one shared tea biscuit back by 5 PM!",
};

export function CourtroomGame() {
  const { controller } = useMave();
  const deck = useLibraryDeck("game_variations", "courtroom", 12);
  const [active, setActive] = useState<LibraryEntry | null>(null);
  const [verdict, setVerdict] = useState<string | null>(null);

  const cur = active ?? deck.current;
  const title = cur?.title ?? FALLBACK_COURT.title;
  const charge = cur?.body ?? FALLBACK_COURT.charge;
  const vGood = typeof cur?.meta?.verdictGood === "string" ? cur.meta.verdictGood : FALLBACK_COURT.verdictGood;
  const vPlayful = typeof cur?.meta?.verdictPlayful === "string" ? cur.meta.verdictPlayful : FALLBACK_COURT.verdictPlayful;

  const defenses = [
    { label: "Honest self-care diplomacy, Your Honor.", verdict: vGood },
    { label: "Objection — circumstances looked delicious!", verdict: vPlayful },
  ];

  return (
    <div className="stack">
      <p className="eyebrow">Judge Mini Mave presiding · {title}</p>
      <p><strong>Accusation:</strong> {charge}</p>
      <div className="stack" style={{ gap: 8 }}>
        {defenses.map((d) => (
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
      <button type="button" className="btn small ghost" onClick={() => { setActive(deck.drawNext()); setVerdict(null); }}>
        Next courtroom case →
      </button>
    </div>
  );
}

// ---------------- 8. Mave.exe Has Stopped Working ----------------
export function MaveExeGame() {
  const { controller } = useMave();
  const deck = useLibraryDeck("game_variations", "mave_exe", 12);
  const [crashed, setCrashed] = useState(false);
  const [cur, setCur] = useState<LibraryEntry | null>(null);
  const [patchApplied, setPatchApplied] = useState<string | null>(null);

  const trigger = () => {
    setCrashed(true);
    setPatchApplied(null);
    setCur(deck.drawNext() ?? deck.current);
    controller?.playAnimation("shrug", { forMs: 3000 });
    void api.activity(TAB_SESSION, "mave_exe", "complete");
  };

  const patches = Array.isArray(cur?.meta?.patchOptions)
    ? (cur.meta.patchOptions as string[])
    : ["Deploy Dad-Joke Hotfix", "Reboot Into Dance Mode", "Install Warm Blanket Driver"];

  return (
    <div className="stack">
      {!crashed ? (
        <>
          <p className="muted small">A playful fictional system-glitch comedy desk.</p>
          <button type="button" className="btn primary" onClick={trigger}>Run Mave.exe</button>
        </>
      ) : (
        <div className="callout fade-in" style={{ background: "#232946", color: "#f8f3ec", borderRadius: 14, padding: 16 }}>
          <p style={{ fontFamily: "monospace", margin: "0 0 6px" }}>:( {cur?.title ?? "KERNEL: Chai Level Low"}</p>
          <p style={{ fontFamily: "monospace", fontSize: "0.94em", margin: "0 0 12px" }}>
            {cur?.body ?? "Mini Mave's processor gently requested one lighthearted excuse before returning to work."}
          </p>
          {patchApplied ? (
            <p className="fade-in" style={{ margin: "0 0 10px", color: "#cbe7d0" }}>Patch applied: {patchApplied}</p>
          ) : (
            <div className="chips" style={{ marginBottom: 12 }}>
              {patches.map((p) => (
                <button
                  key={p}
                  type="button"
                  className="chip"
                  onClick={() => {
                    setPatchApplied(p);
                    controller?.playAnimation("dance_bounce", { forMs: 3500 });
                  }}
                >
                  {p}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            className="btn small"
            onClick={() => {
              setCrashed(false);
              setPatchApplied(null);
              controller?.playAnimation("wave", { forMs: 3000 });
            }}
          >
            Reboot Mini Mave
          </button>
        </div>
      )}
    </div>
  );
}

// ---------------- 9. One-Minute Adventure (105 interactive mini-stories backed by /api/library/mini_stories) ----------------
interface StoryChoice {
  label: string;
  outcome?: string;
  ending: string;
}

const FALLBACK_STORY = {
  title: "The Rainy-Day Chai Quest",
  opening: "It starts pouring softly outside. You and Mini Mave have one umbrella and a craving for warm samosas.",
  choices: [
    { label: "Dash to the corner chai stall anyway", outcome: "Cool rain splashes cheerfully past awnings.", ending: "You arrive laughing and catch the last two hot samosas!" },
    { label: "Stay indoors and brew masala tea", outcome: "Cardamom fills the kitchen while drops blur glass.", ending: "Blanket fort + rain percussion + zero chores. Bliss." },
  ] as StoryChoice[],
};

export function AdventureGame() {
  const { controller } = useMave();
  const deck = useLibraryDeck("mini_stories", undefined, 16);
  const [selected, setSelected] = useState<LibraryEntry | null>(null);
  const [picked, setPicked] = useState<StoryChoice | null>(null);
  const [shelfOpen, setShelfOpen] = useState(false);

  const cur = selected ?? deck.current;
  const title = cur?.title ?? FALLBACK_STORY.title;
  const opening = cur?.body ?? FALLBACK_STORY.opening;
  const choices: StoryChoice[] = Array.isArray(cur?.meta?.choices)
    ? (cur.meta.choices as StoryChoice[])
    : FALLBACK_STORY.choices;

  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <span className="eyebrow">{cur?.category?.replace(/_/g, " ") || "Interactive Story"}</span>
        <button type="button" className="btn ghost sm" onClick={() => setShelfOpen(true)}>
          Story Shelf (105)
        </button>
      </div>
      <strong className="serif" style={{ fontSize: "1.15rem" }}>{title}</strong>
      <p style={{ margin: 0 }}>{opening}</p>
      <div className="stack" style={{ gap: 8 }}>
        {choices.map((ch) => (
          <button
            key={ch.label}
            type="button"
            className="btn"
            style={{ textAlign: "left" }}
            onClick={() => {
              setPicked(ch);
              controller?.playAnimation("celebrate", { forMs: 4000 });
              void api.activity(TAB_SESSION, "one_minute_adventure", "complete");
            }}
          >
            {ch.label}
          </button>
        ))}
      </div>
      {picked && (
        <div className="callout fade-in">
          {picked.outcome && <p style={{ margin: "0 0 6px" }}>{picked.outcome}</p>}
          <p style={{ margin: 0 }}><strong>Ending:</strong> {picked.ending}</p>
        </div>
      )}
      <button
        type="button"
        className="btn small ghost"
        onClick={() => {
          setSelected(deck.drawNext());
          setPicked(null);
        }}
      >
        Try another story →
      </button>

      <Drawer open={shelfOpen} title="Interactive Mini-Stories (105)" onClose={() => setShelfOpen(false)}>
        <CollectionBrowser
          collection="mini_stories"
          actionLabel="Open Story"
          onAction={(item) => {
            setShelfOpen(false);
            setSelected(item);
            setPicked(null);
          }}
        />
      </Drawer>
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
      controller.setAccessory("acc_headphones", acc === "Headphones");
      controller.setAccessory("acc_watch", acc === "Wristwatch");
      if (acc === "Coffee Cup") instance?.setProp("prop_coffee_cup", true);
      if (act === "Dance") controller.playAnimation("dance_groove", { forMs: 7000 });
      else if (act === "Sing") controller.playAnimation("sing_sway", { forMs: 7000 });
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
        <label>Environment<select value={env} onChange={(e) => setEnv(e.target.value)}><option>Coffee shop</option><option>Rainy garden</option><option>Garden</option><option>Room</option></select></label>
        <label>Activity<select value={act} onChange={(e) => setAct(e.target.value)}><option>Dance</option><option>Sing</option><option>Relax</option></select></label>
        <label>Accessory<select value={acc} onChange={(e) => setAcc(e.target.value)}><option>Headphones</option><option>Wristwatch</option><option>Coffee Cup</option></select></label>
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
