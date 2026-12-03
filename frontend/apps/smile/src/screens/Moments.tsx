import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, TAB_SESSION, type Activities, type Thought } from "../lib/api";
import { useHasCharacter } from "../character/MaveProvider";
import { useSite } from "../lib/site";
import { track } from "../lib/analytics";
import { reducedMotion, usePrefs } from "../lib/prefs";
import { navigate, onLink } from "../lib/router";
import { Drawer, Reveal, useAsync } from "../ui/Chrome";
import { CollectionBrowser } from "../ui/CollectionBrowser";
import { Icon } from "../ui/Icon";
import { ThoughtCard } from "../ui/ThoughtCard";

type Id =
  | "happiness" | "questions" | "challenges" | "compliments" | "moods" | "quiz" | "would_you_rather" | "emoji_riddles" | "petal_catch" | "mave_says"
  | "morning" | "goodnight" | "reminders";

const CARDS: { id: Id; title: string; text: string; tone: string; size?: string; icon: string; section: "everyday" | "games" }[] = [
  { id: "happiness", title: "Random happiness", text: "One tiny, doable happy thing for right now.", tone: "peach", size: "tall", icon: "sun", section: "everyday" },
  { id: "moods", title: "Mood corner", text: "Pick how today feels. Maverick goes along with it — no fixing required.", tone: "lavender", size: "wide", icon: "smile", section: "everyday" },
  { id: "questions", title: "Fun questions", text: "Silly questions with no wrong answers.", tone: "cream", icon: "chat", section: "everyday" },
  { id: "compliments", title: "Unexpected compliments", text: "Nice things, said plainly.", tone: "rose", icon: "heart", section: "everyday" },
  { id: "challenges", title: "Tiny challenges", text: "Thirty-second missions. Optional, always.", tone: "cream", size: "wide", icon: "sparkles", section: "everyday" },
  { id: "morning", title: "Good morning", text: "A soft start to the day.", tone: "peach", icon: "sun", section: "everyday" },
  { id: "goodnight", title: "Goodnight", text: "A slow, quiet goodbye to the day.", tone: "night", icon: "moon", section: "everyday" },
  { id: "reminders", title: "Little reminders", text: "Water, stretch, breathe — and an optional break nudge.", tone: "lavender", icon: "save", section: "everyday" },
  { id: "quiz", title: "Which snack are you?", text: "Five questions, zero science.", tone: "rose", size: "tall", icon: "smile", section: "games" },
  { id: "would_you_rather", title: "Would you rather", text: "Two choices, both slightly ridiculous.", tone: "cream", icon: "shuffle", section: "games" },
  { id: "emoji_riddles", title: "Emoji riddles", text: "Guess the thing from the emojis.", tone: "peach", icon: "sparkles", section: "games" },
  { id: "petal_catch", title: "Catch the petals", text: "Tap the petals before they land. Twenty seconds.", tone: "lavender", size: "wide", icon: "flower", section: "games" },
  { id: "mave_says", title: "Mave says", text: "Watch the flowers light up, then repeat the pattern.", tone: "cream", icon: "flower", section: "games" },
];

const MOOD_TO_THOUGHT: Record<string, string> = { happy: "happy", calm: "calm", tired: "tired", meh: "bored", stressed: "overwhelmed", low: "overwhelmed", playful: "playful" };

export function Moments({ hash }: { hash: string }) {
  const acts = useAsync(() => api.activities(), []);
  const site = useSite();
  const [open, setOpen] = useState<Id | null>(null);
  const hour = new Date().getHours();

  useEffect(() => {
    const ids = CARDS.map((c) => c.id) as string[];
    if (ids.includes(hash)) setOpen(hash as Id);
    else if (hash === "games") requestAnimationFrame(() => document.getElementById("games")?.scrollIntoView({ block: "start" }));
  }, [hash]);
  useEffect(() => {
    if (open) void api.activity(TAB_SESSION, open, "start");
  }, [open]);

  const close = useCallback(() => {
    setOpen(null);
    if (window.location.hash) history.replaceState(null, "", "/moments");
  }, []);
  const card = CARDS.find((c) => c.id === open);
  const order = (list: typeof CARDS) =>
    list.slice().sort((a, b) => (a.id === "goodnight" && (hour >= 19 || hour < 4) ? -1 : b.id === "goodnight" && (hour >= 19 || hour < 4) ? 1 : 0));

  return (
    <div className="page moments">
      <header className="page-hero">
        <p className="eyebrow">Little Moments</p>
        <h1 className="display">Small things, for whenever.</h1>
        <p className="lede">No streaks, no scores to keep, nothing to finish. Open whatever looks fun.</p>
      </header>
      {(["everyday", "games"] as const).filter((sec) => sec !== "games" || site.has("games")).map((section) => (
        <section key={section} id={section} className="band" aria-labelledby={`${section}-title`}>
          <h2 id={`${section}-title`} className="section-title small">
            {section === "everyday" ? "Everyday little things" : "Mini games"}
          </h2>
          <div className="mosaic">
            {order(CARDS.filter((c) => c.section === section && (c.id !== "reminders" || site.has("reminders")))).map((c, i) => (
              <Reveal key={c.id} delay={i * 50} className={`tile tone-${c.tone} ${c.size ?? ""}`}>
                <button className="tile-link" onClick={() => setOpen(c.id)} aria-haspopup="dialog">
                  <span className="tile-icon">
                    <Icon name={c.icon} size={22} />
                  </span>
                  <span className="tile-title">{c.title}</span>
                  <span className="tile-text">{c.text}</span>
                  <span className="tile-go" aria-hidden="true">
                    <Icon name="next" size={18} />
                  </span>
                </button>
              </Reveal>
            ))}
          </div>
        </section>
      ))}
      <Drawer open={!!open} title={card?.title ?? ""} onClose={close}>
        {!acts.data ? (
          <p className="muted">{acts.error ?? "Loading…"}</p>
        ) : (
          <>
            {open === "happiness" && <Generator items={acts.data.happiness} again="Another one" id="happiness" />}
            {open === "questions" && (
              <div className="stack">
                <Generator items={acts.data.funQuestions} again="Next question" id="questions" serif />
                <hr style={{ border: 0, borderTop: "1px solid var(--line)" }} />
                <CollectionBrowser collection="conversation_starters" title="More Fun Questions & Starters (165)" initialLimit={6} />
              </div>
            )}
            {open === "compliments" && (
              <div className="stack">
                <Generator items={acts.data.compliments} again="Another" id="compliments" serif />
                <hr style={{ border: 0, borderTop: "1px solid var(--line)" }} />
                <CollectionBrowser collection="compliments" title="120 Sincere Compliments & Notes" initialLimit={6} />
              </div>
            )}
            {open === "moods" && <MoodCorner data={acts.data} />}
            {open === "challenges" && (
              <div className="stack">
                <Challenges data={acts.data} />
                <hr style={{ border: 0, borderTop: "1px solid var(--line)" }} />
                <CollectionBrowser collection="challenges" title="All 120 Mini Mave Challenges" initialLimit={6} />
              </div>
            )}
            {open === "quiz" && <Quiz data={acts.data} />}
            {open === "would_you_rather" && <WouldYouRather pairs={acts.data.wouldYouRather} />}
            {open === "emoji_riddles" && <EmojiRiddles riddles={acts.data.emojiRiddles} />}
            {open === "petal_catch" && <PetalCatch />}
            {open === "mave_says" && <MaveSays />}
            {open === "morning" && <TimeNote lines={acts.data.morning} kind="morning" />}
            {open === "goodnight" && <TimeNote lines={acts.data.goodnight} kind="goodnight" />}
            {open === "reminders" && <Reminders data={acts.data} />}
          </>
        )}
      </Drawer>
    </div>
  );
}

function shuffle<T>(xs: T[]): T[] {
  const a = xs.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** One at a time, no repeats until everything has been seen. */
function Generator({ items, again, id, serif = false }: { items: string[]; again: string; id: string; serif?: boolean }) {
  const deck = useMemo(() => shuffle(items), [items]);
  const [i, setI] = useState(0);
  return (
    <div className="generator">
      <p key={i} className={serif ? "gen-text serif fade-in" : "gen-text fade-in"} aria-live="polite">
        {deck[i % deck.length]}
      </p>
      <div className="row">
        <button
          className="btn primary"
          onClick={() => {
            setI((n) => n + 1);
            if ((i + 1) % deck.length === 0) void api.activity(TAB_SESSION, id, "complete");
          }}
        >
          <Icon name="shuffle" size={17} /> {again}
        </button>
        <span className="muted small">
          {(i % deck.length) + 1} of {deck.length}
        </span>
      </div>
    </div>
  );
}

function MoodCorner({ data }: { data: Activities }) {
  const hasChar = useHasCharacter();
  const [pick, setPick] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem("smile.mood");
    } catch {
      return null;
    }
  });
  const [thought, setThought] = useState<Thought | null>(null);
  const mood = data.moods.find((m) => m.id === pick);
  const choose = (id: string) => {
    setPick(id);
    setThought(null);
    try {
      sessionStorage.setItem("smile.mood", id);
    } catch {
      /* ignore */
    }
    track("mood_selected", { mood: id });
  };
  return (
    <div>
      <p className="muted small">Totally optional. It only lasts for this visit, and Maverick won't read more into it than you said.</p>
      <div className="mood-grid">
        {data.moods.map((m) => (
          <button key={m.id} className={pick === m.id ? "mood on" : "mood"} aria-pressed={pick === m.id} onClick={() => choose(m.id)}>
            <span className="mood-emoji" aria-hidden="true">
              {m.emoji}
            </span>
            {m.label}
          </button>
        ))}
      </div>
      {mood && (
        <div className="mood-reply fade-in">
          <p className="serif">{mood.reply}</p>
          <div className="row">
            <a className="btn primary small" href="/mave/chat" onClick={(e) => onLink(e, "/mave/chat")}>
              Talk to Maverick
            </a>
            <button className="btn small" onClick={() => api.thoughtRandom({ mood: MOOD_TO_THOUGHT[mood.id] }).then(setThought).catch(() => undefined)}>
              A little thought for this
            </button>
            {mood.clip && hasChar && (
              <a className="btn small ghost" href={`/mave/animations?play=${mood.clip}`} onClick={(e) => onLink(e, `/mave/animations?play=${mood.clip}`)}>
                Show me
              </a>
            )}
          </div>
          {thought && (
            <div className="paper small-paper">
              <ThoughtCard t={thought} size="sm" />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Challenges({ data }: { data: Activities }) {
  const hasChar = useHasCharacter();
  const [done, setDone] = useState<string[]>([]);
  return (
    <ul className="challenge-list">
      {data.challenges.map((c) => (
        <li key={c.id} className={done.includes(c.id) ? "done" : ""}>
          <div>
            <b>{c.title}</b>
            <p>{c.text}</p>
          </div>
          <div className="row tight">
            {c.clip && hasChar && (
              <a className="btn small ghost" href={`/mave/animations?play=${c.clip}`} onClick={(e) => onLink(e, `/mave/animations?play=${c.clip}`)}>
                With Mave
              </a>
            )}
            <button
              className={done.includes(c.id) ? "btn small primary" : "btn small"}
              aria-pressed={done.includes(c.id)}
              onClick={() => {
                if (!done.includes(c.id)) {
                  track("challenge_done", { challenge: c.id });
                  void api.activity(TAB_SESSION, "challenges", "complete", c.id);
                }
                setDone((d) => (d.includes(c.id) ? d.filter((x) => x !== c.id) : [...d, c.id]));
              }}
            >
              <Icon name="check" size={15} /> {done.includes(c.id) ? "Done!" : "Did it"}
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Quiz({ data }: { data: Activities }) {
  const hasChar = useHasCharacter();
  const [step, setStep] = useState(0);
  const [scores, setScores] = useState<Record<string, number>>({});
  const done = step >= data.quiz.length;
  const result = done ? Object.entries(scores).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "chai" : null;
  useEffect(() => {
    if (step === 0) track("quiz_started");
  }, [step]);
  useEffect(() => {
    if (result) {
      track("quiz_completed", { result });
      void api.activity(TAB_SESSION, "quiz", "complete", result);
    }
  }, [result]);
  if (result) {
    const r = data.quizResults[result];
    return (
      <div className="quiz-result fade-in">
        <p className="display small">{r.title}</p>
        <p>{r.text}</p>
        <p className="muted small">Just for fun — not a personality test.</p>
        <div className="row">
          <button className="btn" onClick={() => { setStep(0); setScores({}); }}>
            Play again
          </button>
          {hasChar && (
            <a className="btn ghost" href="/mave/animations?play=celebrate" onClick={(e) => onLink(e, "/mave/animations?play=celebrate")}>
              Celebrate with Mave
            </a>
          )}
        </div>
      </div>
    );
  }
  const q = data.quiz[step];
  return (
    <div className="quiz">
      <p className="muted small">
        Question {step + 1} of {data.quiz.length}
      </p>
      <p className="quiz-q serif">{q.q}</p>
      <div className="stack">
        {q.options.map((o) => (
          <button
            key={o.text}
            className="option"
            onClick={() => {
              setScores((s) => ({ ...s, [o.score]: (s[o.score] ?? 0) + 1 }));
              setStep((n) => n + 1);
            }}
          >
            {o.text}
          </button>
        ))}
      </div>
    </div>
  );
}

const WYR_REPLIES = ["Strong choice. Respect.", "Interesting… very interesting 😏", "Ha! I knew you'd pick that.", "Bold. I like it.", "Same, honestly."];
function WouldYouRather({ pairs }: { pairs: [string, string][] }) {
  const deck = useMemo(() => shuffle(pairs), [pairs]);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const pair = deck[i % deck.length];
  return (
    <div className="wyr">
      <p className="muted small">Would you rather…</p>
      <div className="wyr-grid">
        {pair.map((p, k) => (
          <button key={p} className={picked === k ? "option on" : "option"} onClick={() => setPicked(k)} aria-pressed={picked === k}>
            {p}
          </button>
        ))}
      </div>
      {picked !== null && <p className="serif fade-in">{WYR_REPLIES[(i + picked) % WYR_REPLIES.length]}</p>}
      <button
        className="btn primary"
        onClick={() => {
          setI((n) => n + 1);
          setPicked(null);
          track("game_played", { game: "would_you_rather", score: i + 1 });
        }}
      >
        Next one
      </button>
    </div>
  );
}

function EmojiRiddles({ riddles }: { riddles: Activities["emojiRiddles"] }) {
  const deck = useMemo(() => shuffle(riddles), [riddles]);
  const [i, setI] = useState(0);
  const [guess, setGuess] = useState("");
  const [state, setState] = useState<"ask" | "hint" | "right" | "reveal">("ask");
  const [score, setScore] = useState(0);
  const r = deck[i % deck.length];
  const check = () => {
    const g = guess.trim().toLowerCase();
    const words = r.answer.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
    if (g && (r.answer.toLowerCase().includes(g) && g.length > 3 || words.some((w) => g.includes(w)))) {
      setState("right");
      setScore((s) => s + 1);
    } else setState(state === "ask" ? "hint" : "reveal");
  };
  return (
    <div className="riddle">
      <p className="riddle-emoji" aria-label={`Emoji clue ${i + 1}`}>
        {r.emoji}
      </p>
      {state === "right" || state === "reveal" ? (
        <p className="serif fade-in">
          {state === "right" ? "Correct! 🎉 " : "It was: "}
          <b>{r.answer}</b>
        </p>
      ) : (
        <form className="row" onSubmit={(e) => { e.preventDefault(); check(); }}>
          <label className="sr-only" htmlFor="riddle-guess">Your guess</label>
          <input id="riddle-guess" className="input" value={guess} onChange={(e) => setGuess(e.target.value)} placeholder="Your guess" autoComplete="off" />
          <button className="btn primary" type="submit">Guess</button>
        </form>
      )}
      {state === "hint" && <p className="muted">Not quite — hint: {r.hint}</p>}
      <div className="row">
        {(state === "ask" || state === "hint") && (
          <button className="btn ghost small" onClick={() => setState("reveal")}>
            Show answer
          </button>
        )}
        {(state === "right" || state === "reveal") && (
          <button
            className="btn small"
            onClick={() => {
              setI((n) => n + 1);
              setGuess("");
              setState("ask");
              track("game_played", { game: "emoji_riddles", score });
            }}
          >
            Next riddle
          </button>
        )}
        <span className="muted small">Score: {score}</span>
      </div>
    </div>
  );
}

interface Petal {
  id: number;
  x: number;
  dur: number;
  hue: number;
}
function PetalCatch() {
  const prefs = usePrefs();
  const calm = reducedMotion(prefs);
  const [phase, setPhase] = useState<"ready" | "play" | "over">("ready");
  const [petals, setPetals] = useState<Petal[]>([]);
  const [score, setScore] = useState(0);
  const [left, setLeft] = useState(20);
  const nextId = useRef(1);
  useEffect(() => {
    if (phase !== "play") return;
    const spawn = window.setInterval(() => {
      setPetals((ps) => [...ps.slice(-14), { id: nextId.current++, x: 6 + Math.random() * 82, dur: (calm ? 6 : 3.2) + Math.random() * 1.6, hue: Math.random() }]);
    }, calm ? 1100 : 650);
    const clock = window.setInterval(() => setLeft((s) => s - 1), 1000);
    return () => {
      window.clearInterval(spawn);
      window.clearInterval(clock);
    };
  }, [phase, calm]);
  useEffect(() => {
    if (phase === "play" && left <= 0) {
      setPhase("over");
      setPetals([]);
      track("game_played", { game: "petal_catch", score });
      void api.activity(TAB_SESSION, "petal_catch", "complete", String(score));
    }
  }, [left, phase, score]);
  return (
    <div className="petal-game">
      <div className="row">
        <span className="pill">Caught: {score}</span>
        <span className="pill soft">{phase === "play" ? `${left}s left` : phase === "over" ? "Time's up!" : "20 seconds"}</span>
      </div>
      <div className="petal-field" aria-label="Petal field">
        {phase !== "play" && (
          <div className="petal-overlay">
            {phase === "over" && <p className="serif">{score >= 15 ? "Petal master! 🌸" : score >= 8 ? "Nice catching!" : "The petals won this round 😄"}</p>}
            <button className="btn primary" onClick={() => { setScore(0); setLeft(20); setPetals([]); setPhase("play"); }}>
              {phase === "over" ? "Play again" : "Start"}
            </button>
          </div>
        )}
        {petals.map((p) => (
          <button
            key={p.id}
            className={`petal h${Math.floor(p.hue * 3)}`}
            style={{ left: `${p.x}%`, animationDuration: `${p.dur}s` }}
            aria-label="Catch petal"
            onAnimationEnd={() => setPetals((ps) => ps.filter((x) => x.id !== p.id))}
            onPointerDown={() => {
              setScore((s) => s + 1);
              setPetals((ps) => ps.filter((x) => x.id !== p.id));
            }}
          />
        ))}
      </div>
    </div>
  );
}

const SAYS_COLORS = ["rose", "peach", "lavender", "sage"] as const;
function MaveSays() {
  const prefs = usePrefs();
  const [seq, setSeq] = useState<number[]>([]);
  const [lit, setLit] = useState<number | null>(null);
  const [pos, setPos] = useState(0);
  const [phase, setPhase] = useState<"idle" | "show" | "input" | "over">("idle");
  const [best, setBest] = useState(0);
  const speed = reducedMotion(prefs) ? 900 : 600;
  const play = useCallback(
    (s: number[]) => {
      setPhase("show");
      s.forEach((n, i) => {
        window.setTimeout(() => setLit(n), i * speed + 300);
        window.setTimeout(() => setLit(null), i * speed + 300 + speed * 0.6);
      });
      window.setTimeout(() => { setPhase("input"); setPos(0); }, s.length * speed + 350);
    },
    [speed],
  );
  const start = () => {
    const s = [Math.floor(Math.random() * 4)];
    setSeq(s);
    play(s);
  };
  const press = (n: number) => {
    if (phase !== "input") return;
    setLit(n);
    window.setTimeout(() => setLit(null), 180);
    if (seq[pos] !== n) {
      setPhase("over");
      setBest((b) => Math.max(b, seq.length - 1));
      track("game_played", { game: "mave_says", score: seq.length - 1 });
      return;
    }
    if (pos + 1 === seq.length) {
      const s = [...seq, Math.floor(Math.random() * 4)];
      setSeq(s);
      window.setTimeout(() => play(s), 500);
    } else setPos(pos + 1);
  };
  return (
    <div className="says">
      <p className="muted small" aria-live="polite">
        {phase === "show" ? "Watch…" : phase === "input" ? `Your turn — ${pos + 1} of ${seq.length}` : phase === "over" ? `Oops! You remembered ${seq.length - 1}.` : "Mave lights up the flowers. Repeat the pattern."}
      </p>
      <div className="says-grid">
        {SAYS_COLORS.map((c, i) => (
          <button key={c} className={`says-flower ${c} ${lit === i ? "lit" : ""}`} onClick={() => press(i)} disabled={phase !== "input"} aria-label={`${c} flower`}>
            ✿
          </button>
        ))}
      </div>
      <div className="row">
        {(phase === "idle" || phase === "over") && (
          <button className="btn primary" onClick={start}>
            {phase === "over" ? "Try again" : "Start"}
          </button>
        )}
        {best > 0 && <span className="muted small">Best: {best}</span>}
      </div>
    </div>
  );
}

function TimeNote({ lines, kind }: { lines: string[]; kind: "morning" | "goodnight" }) {
  const site = useSite();
  const hasChar = useHasCharacter();
  const song = kind === "goodnight" && hasChar && site.has("music");
  const [i, setI] = useState(() => Math.floor(Math.random() * lines.length));
  return (
    <div className={`time-note ${kind}`}>
      <p className="serif big fade-in" key={i}>
        {lines[i % lines.length]}
      </p>
      {kind === "goodnight" && (
        <div className="breathe" aria-label="Breathe slowly with the circle">
          <span className="breathe-dot" />
          <span className="muted small">Breathe in as it grows, out as it shrinks. Three times is plenty.</span>
        </div>
      )}
      <div className="row">
        <button className="btn small" onClick={() => setI((n) => n + 1)}>
          Another
        </button>
        {(song || site.has("thoughts")) && (
          <a className="btn small ghost" href={song ? "/mave/activities#songs" : "/thoughts"} onClick={(e) => onLink(e, song ? "/mave/activities#songs" : "/thoughts")}>
            {song ? "A goodnight song" : "A thought for the day"}
          </a>
        )}
      </div>
    </div>
  );
}

let breakTimer: number | undefined;
let breakDue: number | null = null;
function Reminders({ data }: { data: Activities }) {
  const [due, setDue] = useState<number | null>(breakDue);
  const [done, setDone] = useState<string[]>([]);
  const [, tick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => tick((n) => n + 1), 15_000);
    return () => window.clearInterval(id);
  }, []);
  const setBreak = (minutes: number) => {
    window.clearTimeout(breakTimer);
    breakDue = Date.now() + minutes * 60_000;
    breakTimer = window.setTimeout(() => {
      breakDue = null;
      setDue(null);
      document.dispatchEvent(new CustomEvent("smile:break"));
    }, minutes * 60_000);
    setDue(breakDue);
    track("reminder_set", { minutes });
  };
  return (
    <div>
      <ul className="reminder-list">
        {data.reminders.map((r) => (
          <li key={r.id}>
            <button className={done.includes(r.id) ? "option on" : "option"} aria-pressed={done.includes(r.id)} onClick={() => setDone((d) => (d.includes(r.id) ? d.filter((x) => x !== r.id) : [...d, r.id]))}>
              <span aria-hidden="true">{r.emoji}</span> {r.text}
            </button>
          </li>
        ))}
      </ul>
      <h3 className="panel-title">Break nudge</h3>
      <p className="muted small">A gentle reminder while this tab is open. No notifications, nothing in the background.</p>
      {due ? (
        <div className="row">
          <span className="pill">In about {Math.max(1, Math.round((due - Date.now()) / 60_000))} min</span>
          <button className="btn small ghost" onClick={() => { window.clearTimeout(breakTimer); breakDue = null; setDue(null); }}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="row">
          {[20, 30, 45, 60].map((m) => (
            <button key={m} className="chip" onClick={() => setBreak(m)}>
              {m} min
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function goMoments(id: string) {
  navigate(`/moments#${id}`);
}
