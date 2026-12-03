import { useState } from "react";
import { useMave } from "../character/MaveProvider";
import { track } from "../lib/analytics";
import { Drawer } from "../ui/Chrome";
import { CollectionBrowser } from "../ui/CollectionBrowser";
import { useLibraryDeck } from "./games/useLibraryDeck";

type ExtraId =
  | "compliment_attack"
  | "blush_meter"
  | "smile_detector"
  | "letter"
  | "wish"
  | "wrong_button"
  | "roast"
  | "excuse"
  | "fortune"
  | "open_when"
  | "auction";

const EXTRAS: { id: ExtraId; title: string; blurb: string; group: "blush" | "fun" }[] = [
  { id: "compliment_attack", title: "Compliment Attack", blurb: "Cute, funny, thoughtful & teasing compliments.", group: "blush" },
  { id: "blush_meter", title: "The Blush Meter", blurb: "A silly fictional meter (zero camera, pure game).", group: "blush" },
  { id: "smile_detector", title: "Smile Detector", blurb: "Mini Mave guesses if you're smiling right now.", group: "blush" },
  { id: "letter", title: "A Letter for You", blurb: "Handwritten-style notes in six moods.", group: "blush" },
  { id: "wish", title: "A Little Wish", blurb: "Pick happiness, courage, peace, or adventure.", group: "blush" },
  { id: "wrong_button", title: "The Wrong Button", blurb: "Says one thing. Does something completely else.", group: "fun" },
  { id: "roast", title: "Roast Me Gently", blurb: "Harmless, playful, or dramatic — never mean.", group: "fun" },
  { id: "excuse", title: "Excuse Generator", blurb: "Hilarious fictional excuses for any situation.", group: "fun" },
  { id: "fortune", title: "Fortune Teller", blurb: "Absurd fictional predictions (for laughs only).", group: "fun" },
  { id: "open_when", title: "Open When…", blurb: "Six thoughtful notes for different moments.", group: "fun" },
  { id: "auction", title: "Compliment Auction", blurb: "Mini Mave tries to outdo his last compliment.", group: "fun" },
];

const COMPLIMENTS: Record<string, string[]> = {
  Cute: ["Okay, who gave you permission to be this adorable?", "Madam, your smile deserves its own notification."],
  Funny: ["Konchem normal ga undandi madammm. Too much cuteness 😂", "If good vibes were Wi-Fi, you'd be full bars everywhere."],
  Thoughtful: ["You notice the small things most people rush past. That's rare.", "Your presence makes rooms feel a little calmer."],
  Confidence: ["You've handled 100% of your tough days so far. That's an undefeated record.", "Honestly? You're way more capable than you give yourself credit for."],
  Teasing: ["Acting all casual while clearly being the main character. Classic 😂", "Careful, you're dangerously close to making Mini Mave proud."],
};

const LETTERS: Record<string, string> = {
  Funny: "Dear Madammm,\n\nI just wanted to remind you that snacks taste 40% better when you didn't have to cook them. Go grab one.\n\n— Mini Mave ✿",
  Encouragement: "Heyy,\n\nWhatever is on your plate today, you don't have to finish the whole mountain in one hour. One small step is enough.\n\n— Mini Mave",
  Thoughtful: "Hello friend,\n\nEven quiet days count. You don't always have to be productive to deserve a good evening.\n\n— Mini Mave",
  Compliment: "Dear You,\n\nSomehow you make ordinary conversations feel lighter. Keep being you.\n\n— Mini Mave",
  Poem: "Soft light on the windowpane,\nA cup of chai, a little rain,\nNo rush at all, no race to win,\nJust breathe and let the calm sink in.",
  Surprise: "Plot twist!\n\nThis letter has no agenda other than making you smile for two seconds. Mission accomplished? 😄",
};

const WISHES: Record<string, string> = {
  Happiness: "May something unexpectedly small and wonderful happen to you before tonight. ☀️",
  Courage: "May you take that one step you've been overthinking — gently and bravely. 💪",
  Confidence: "May you walk into your next room remembering how much you actually bring to the table. ✨",
  Friendship: "May you always have people who listen without rushing you. 💛",
  Adventure: "May your next spontaneous plan turn into your favorite story of the year. 🗺️",
  Peace: "May your mind feel as quiet as a rainy Sunday afternoon. 🌿",
};

const ROASTS: Record<string, string[]> = {
  Harmless: ["You say '5 more minutes' and genuinely believe it every single time 😂", "Your camera roll is 60% screenshots you'll never look at again."],
  Playful: ["Arrey, you opened this website instead of doing that one task, didn't you? 😏", "You rehearse fake arguments in the shower and still win them."],
  Dramatic: ["BREAKING: Local icon still hasn't drunk enough water today! 💧", "Your sleep schedule is basically an abstract painting at this point 😂"],
};

const EXCUSES: Record<string, string> = {
  "Being late": "A very polite street dog needed me to hear his life story. Couldn't walk away.",
  "Avoiding work": "My brain is currently installing critical updates. Please do not turn off the human.",
  "Forgetting something": "I didn't forget — I just stored it in a secret mental folder and lost the password.",
  "Not replying": "I replied in my head with a full paragraph and assumed telepathy worked.",
  "Sleeping too much": "I was testing gravity on my mattress. For science.",
};

const OPEN_WHEN: { label: string; text: string }[] = [
  { label: "Open when bored", text: "Go to Play → Wheel of Chaos right now, or ask Mini Mave to roast you gently! 😂" },
  { label: "Open when you need a laugh", text: "Remember: somewhere out there, a penguin just tripped on flat ice and pretended it meant to do that." },
  { label: "Open when your day is difficult", text: "You don't have to fix everything tonight. Drink some water, drop your shoulders, and take it one hour at a time." },
  { label: "Open when you need encouragement", text: "Small progress is still progress. You're doing better than your inner critic says." },
  { label: "Open when you cannot sleep", text: "Put the phone face-down after reading this. Deep breath in for 4, hold 4, out for 6. Goodnight 🌙" },
  { label: "Open when you want a surprise", text: "Surprise! You are officially appreciated today. No catches, no fine print. ✿" },
];

export function FunExtras() {
  const { controller } = useMave();
  const [open, setOpen] = useState<ExtraId | null>(null);
  const [secretMsg, setSecretMsg] = useState<string | null>(null);

  return (
    <section className="band" style={{ marginTop: 28 }}>
      <h2 className="section-title small">Blush-worthy &amp; playful moments</h2>
      <div className="chips" style={{ marginBottom: 16 }}>
        {EXTRAS.filter((e) => e.group === "blush").map((e) => (
          <button key={e.id} type="button" className="chip" onClick={() => { setOpen(e.id); track("surprise_activated", { kind: e.id }); }}>
            {e.title}
          </button>
        ))}
      </div>

      <h2 className="section-title small">More fun experiments</h2>
      <div className="chips" style={{ marginBottom: 12 }}>
        {EXTRAS.filter((e) => e.group === "fun").map((e) => (
          <button key={e.id} type="button" className="chip" onClick={() => { setOpen(e.id); track("surprise_activated", { kind: e.id }); }}>
            {e.title}
          </button>
        ))}
        <button
          type="button"
          className="chip"
          style={{ opacity: 0.45 }}
          title="Psst..."
          onClick={() => {
            setSecretMsg("Shhh! You found the secret button! Mini Mave sends you an extra high-five!");
            controller?.playAnimation("celebrate", { forMs: 4000 });
          }}
        >
          ·
        </button>
      </div>
      <div className="stack" style={{ marginTop: 18 }}>
        <CollectionBrowser collection="jokes_prompts" title="Jokes & Silly Prompts" subtitle="Browse 220 puns, chai-time chuckles, and playful prompts." initialLimit={6} />
      </div>
      {secretMsg && <p className="callout fade-in">{secretMsg}</p>}

      <Drawer open={!!open} title={EXTRAS.find((e) => e.id === open)?.title ?? ""} onClose={() => setOpen(null)}>
        {open === "compliment_attack" && <ComplimentAttack />}
        {open === "blush_meter" && <BlushMeter />}
        {open === "smile_detector" && <SmileDetector />}
        {open === "letter" && <LetterForYou />}
        {open === "wish" && <LittleWish />}
        {open === "wrong_button" && <WrongButton />}
        {open === "roast" && <RoastMeGently />}
        {open === "excuse" && <ExcuseGen />}
        {open === "fortune" && <FortuneTeller />}
        {open === "open_when" && <OpenWhen />}
        {open === "auction" && <ComplimentAuction />}
      </Drawer>
    </section>
  );
}

function ComplimentAttack() {
  const deck = useLibraryDeck("compliments", undefined, 16);
  const [cat, setCat] = useState("Cute");
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<{ title: string; body: string } | null>(null);
  const [browseOpen, setBrowseOpen] = useState(false);
  const list = COMPLIMENTS[cat];

  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <div className="chips">
          {Object.keys(COMPLIMENTS).map((c) => (
            <button key={c} type="button" className={cat === c && !picked ? "chip on" : "chip"} onClick={() => { setCat(c); setIdx(0); setPicked(null); }}>{c}</button>
          ))}
        </div>
        <button type="button" className="btn ghost sm" onClick={() => setBrowseOpen(true)}>Browse 120</button>
      </div>
      <p className="callout serif" style={{ fontSize: "1.1em" }}>
        {picked ? `${picked.title}: ${picked.body}` : list[idx % list.length]}
      </p>
      <div className="row gap-xs">
        <button type="button" className="btn small" onClick={() => {
          const nxt = deck.drawNext();
          if (nxt) setPicked({ title: nxt.title, body: nxt.body });
          else { setPicked(null); setIdx((i) => i + 1); }
        }}>
          Another compliment
        </button>
      </div>
      <Drawer open={browseOpen} title="Compliments & Kind Words (120)" onClose={() => setBrowseOpen(false)}>
        <CollectionBrowser collection="compliments" />
      </Drawer>
    </div>
  );
}

function BlushMeter() {
  const [score, setScore] = useState<number | null>(null);
  const pick = (v: number) => setScore(Math.min(100, Math.max(12, v + Math.floor(Math.random() * 25))));
  return (
    <div className="stack">
      <p className="muted small">Purely a silly game — no camera or sensors used.</p>
      <p>How would you react if Mini Mave randomly said "Looking extra sharp today, madammm"?</p>
      <div className="chips">
        <button type="button" className="chip" onClick={() => pick(25)}>Eye roll 🙄</button>
        <button type="button" className="chip" onClick={() => pick(55)}>Tiny smile 🙂</button>
        <button type="button" className="chip" onClick={() => pick(75)}>Full laugh 😂</button>
      </div>
      {score !== null && (
        <div className="callout fade-in">
          <strong>Blush level: {score}%</strong>
          <p style={{ margin: "4px 0 0" }}>{score > 80 ? "Madam, system overheating! 😂" : score > 50 ? "Caught a tiny smile there!" : "Cool as ice, okay boss! 😎"}</p>
        </div>
      )}
    </div>
  );
}

function SmileDetector() {
  const [guess, setGuess] = useState<string | null>(null);
  const GUESSES = [
    "Wait wait... I think somebody is smiling. Caught youuu 😂",
    "Hmm... 92% chance of a tiny smirk right now! 😏",
    "Serious face detected... jk, I know you're trying not to laugh 😄",
  ];
  return (
    <div className="stack">
      <p className="muted small">Just Mini Mave guessing for fun (no camera or microphone).</p>
      <button type="button" className="btn primary" onClick={() => setGuess(GUESSES[Math.floor(Math.random() * GUESSES.length)])}>
        Scan my vibe (fictional!)
      </button>
      {guess && <p className="callout fade-in">{guess}</p>}
    </div>
  );
}

function LetterForYou() {
  const [cat, setCat] = useState("Funny");
  const [open, setOpen] = useState(false);
  return (
    <div className="stack">
      <div className="chips">
        {Object.keys(LETTERS).map((c) => (
          <button key={c} type="button" className={cat === c ? "chip on" : "chip"} onClick={() => { setCat(c); setOpen(false); }}>{c}</button>
        ))}
      </div>
      {!open ? (
        <button type="button" className="btn primary" onClick={() => setOpen(true)}>✉️ Open "{cat}" letter</button>
      ) : (
        <div className="callout fade-in" style={{ whiteSpace: "pre-wrap", fontFamily: "var(--hand)", fontSize: "1.25em" }}>
          {LETTERS[cat]}
        </div>
      )}
    </div>
  );
}

function LittleWish() {
  const [pick, setPick] = useState("Happiness");
  return (
    <div className="stack">
      <div className="chips">
        {Object.keys(WISHES).map((w) => (
          <button key={w} type="button" className={pick === w ? "chip on" : "chip"} onClick={() => setPick(w)}>{w}</button>
        ))}
      </div>
      <p className="callout serif" style={{ fontSize: "1.1em" }}>{WISHES[pick]}</p>
    </div>
  );
}

function WrongButton() {
  const { controller } = useMave();
  const [idx, setIdx] = useState(-1);
  const REACTIONS = [
    "Arrey! Adhi enti madammm? 😂 That button was supposed to make coffee!",
    "Oops! You pressed the 'release 1000 imaginary confetti' button instead! 🎉",
    "Why did you press that?! Even Mini Mave doesn't know what it does! 😆",
  ];
  return (
    <div className="stack">
      <button
        type="button"
        className="btn primary"
        onClick={() => {
          setIdx((i) => (i + 1) % REACTIONS.length);
          controller?.playAnimation("laugh", { forMs: 3000 });
        }}
      >
        Definitely Normal Boring Button
      </button>
      {idx >= 0 && <p className="callout fade-in">{REACTIONS[idx]}</p>}
    </div>
  );
}

function RoastMeGently() {
  const [lvl, setLvl] = useState("Harmless");
  const [idx, setIdx] = useState(0);
  const list = ROASTS[lvl];
  return (
    <div className="stack">
      <div className="chips">
        {Object.keys(ROASTS).map((l) => (
          <button key={l} type="button" className={lvl === l ? "chip on" : "chip"} onClick={() => { setLvl(l); setIdx(0); }}>{l}</button>
        ))}
      </div>
      <p className="callout">{list[idx % list.length]}</p>
      <button type="button" className="btn small" onClick={() => setIdx((i) => i + 1)}>Roast again</button>
    </div>
  );
}

function ExcuseGen() {
  const [sit, setSit] = useState("Being late");
  return (
    <div className="stack">
      <div className="chips">
        {Object.keys(EXCUSES).map((s) => (
          <button key={s} type="button" className={sit === s ? "chip on" : "chip"} onClick={() => setSit(s)}>{s}</button>
        ))}
      </div>
      <p className="callout">“{EXCUSES[sit]}”</p>
    </div>
  );
}

function FortuneTeller() {
  const FORTUNES = [
    "Tomorrow, you shall encounter an unexpected snack. Prepare yourself.",
    "A minor inconvenience will mysteriously resolve itself before lunch.",
    "You will laugh at a terrible joke within the next 24 hours.",
  ];
  const [i, setI] = useState(0);
  return (
    <div className="stack">
      <p className="muted small">Purely for entertainment, not a real prediction!</p>
      <p className="callout serif">🔮 {FORTUNES[i % FORTUNES.length]}</p>
      <button type="button" className="btn small" onClick={() => setI((x) => x + 1)}>Another fortune</button>
    </div>
  );
}

function OpenWhen() {
  const [pick, setPick] = useState(0);
  return (
    <div className="stack">
      <div className="chips">
        {OPEN_WHEN.map((o, i) => (
          <button key={o.label} type="button" className={pick === i ? "chip on" : "chip"} onClick={() => setPick(i)}>{o.label}</button>
        ))}
      </div>
      <p className="callout">{OPEN_WHEN[pick].text}</p>
    </div>
  );
}

function ComplimentAuction() {
  const BIDS = [
    "Bid #1: Your vibe is genuinely great.",
    "Bid #2: Actually, you're top 1% effortlessly cool.",
    "Bid #3: SOLD! Official legend of the entire internet today! 🏆",
  ];
  const [bid, setBid] = useState(0);
  return (
    <div className="stack">
      <p className="callout">{BIDS[bid % BIDS.length]}</p>
      <button type="button" className="btn small" onClick={() => setBid((b) => b + 1)}>Raise the bid!</button>
    </div>
  );
}
