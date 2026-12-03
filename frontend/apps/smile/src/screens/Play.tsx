import { useEffect, useState } from "react";
import { Stage, reactToPart } from "../character/Stage";
import { useMave } from "../character/MaveProvider";
import { useExperience } from "../lib/experience";
import { Drawer, Reveal } from "../ui/Chrome";
import { CollectionBrowser } from "../ui/CollectionBrowser";
import { Icon } from "../ui/Icon";
import {
  CatchMaveGame,
  DetectiveMaveGame,
  KnowMaveQuizGame,
  MysteryEnvelopeGame,
  WheelOfChaosGame,
} from "./games/ClassicGames";
import {
  AdventureGame,
  BuildDayGame,
  CourtroomGame,
  MaveExeGame,
  MemoryMatchGame,
} from "./games/StoryGames";

type GameId =
  | "envelope"
  | "wheel"
  | "detective"
  | "quiz"
  | "catch"
  | "memory"
  | "courtroom"
  | "mave_exe"
  | "adventure"
  | "build_day";

const GAMES: { id: GameId; title: string; text: string; tone: string; icon: string }[] = [
  { id: "envelope", title: "Mystery Envelope", text: "Five sealed doors opening 120 hidden notes, dares, and warm prompts.", tone: "rose", icon: "gift" },
  { id: "wheel", title: "Wheel of Chaos", text: "120 spins spanning joyful moves, chai breaks, and mini dares.", tone: "peach", icon: "shuffle" },
  { id: "detective", title: "Detective Mave", text: "Inspect three clues across 115 mysteries and spot the culprit.", tone: "lavender", icon: "sparkles" },
  { id: "quiz", title: "Mini Mave Quiz Arcade", text: "115 light riddles, everyday wonders, wordplay, and Telugu picks.", tone: "cream", icon: "smile" },
  { id: "catch", title: "Catch Mini Mave", text: "Tap him before he hops away! 15-second reaction game.", tone: "peach", icon: "sun" },
  { id: "memory", title: "Memory Match", text: "Flip cards across Smile, Tea & Cafe, and Garden decks.", tone: "lavender", icon: "flower" },
  { id: "courtroom", title: "Mini Mave's Courtroom", text: "Judge Mave hears ridiculous charges. Pick your defense!", tone: "rose", icon: "chat" },
  { id: "mave_exe", title: "Mave.exe Has Stopped", text: "Trigger playful crash gags and pick absurd hotfix patches.", tone: "night", icon: "sparkles" },
  { id: "adventure", title: "One-Minute Adventure", text: "105 branching mini-stories across cafes, trains, and twilight.", tone: "cream", icon: "book" },
  { id: "build_day", title: "Build Mini Mave's Day", text: "Style his mood, snack, accessory, and environment in live 3D.", tone: "peach", icon: "shirt" },
];

const ARCHIVES = [
  { id: "mini_stories", label: "Mini-Stories (105)" },
  { id: "quizzes", label: "Quizzes (115)" },
  { id: "detective_cases", label: "Detective Cases (115)" },
  { id: "mystery_envelope", label: "Envelopes (120)" },
  { id: "wheel_outcomes", label: "Wheel Outcomes (120)" },
  { id: "game_variations", label: "Game Variations (115)" },
] as const;

export function Play({ hash }: { hash: string }) {
  const { instance, controller } = useMave();
  const { environment } = useExperience();
  const [open, setOpen] = useState<GameId | null>(null);
  const [archiveCol, setArchiveCol] = useState<string>("mini_stories");

  useEffect(() => {
    if (GAMES.some((g) => g.id === hash)) setOpen(hash as GameId);
  }, [hash]);

  const current = GAMES.find((g) => g.id === open);

  return (
    <div className="page play">
      <header className="page-hero">
        <p className="eyebrow">Play Arcade</p>
        <h1 className="display">Ten little games, hundreds of scenarios.</h1>
        <p className="lede">No streaks to protect, no leaderboards to stress over. Pick whatever looks fun.</p>
      </header>

      <div className="mosaic">
        {GAMES.map((g, i) => (
          <Reveal key={g.id} delay={i * 35} className={`tile tone-${g.tone}`}>
            <button type="button" className="tile-link" onClick={() => setOpen(g.id)} aria-haspopup="dialog">
              <span className="tile-icon">
                <Icon name={g.icon} size={22} />
              </span>
              <span className="tile-title">{g.title}</span>
              <span className="tile-text">{g.text}</span>
              <span className="tile-go" aria-hidden="true">
                <Icon name="next" size={18} />
              </span>
            </button>
          </Reveal>
        ))}
      </div>

      <section className="band" style={{ marginTop: 28 }}>
        <div style={{ maxWidth: 420, margin: "0 auto" }}>
          <Stage framing="upper" environment={environment} onPart={(p) => controller && reactToPart(p, instance, (c) => controller.playAnimation(c))} />
        </div>
      </section>

      <section className="band" style={{ marginTop: 28 }}>
        <div className="stack" style={{ gap: 14 }}>
          <div>
            <p className="eyebrow">Explore Arcade Vault</p>
            <h2 className="h2" style={{ margin: "4px 0 0" }}>Browse Full Game Collections</h2>
          </div>
          <div className="chips" role="tablist" aria-label="Arcade collections">
            {ARCHIVES.map((a) => (
              <button
                key={a.id}
                type="button"
                role="tab"
                aria-selected={archiveCol === a.id}
                className={archiveCol === a.id ? "chip on" : "chip"}
                onClick={() => setArchiveCol(a.id)}
              >
                {a.label}
              </button>
            ))}
          </div>
          <CollectionBrowser collection={archiveCol} initialLimit={9} />
        </div>
      </section>

      <Drawer open={!!open} title={current?.title ?? ""} onClose={() => setOpen(null)}>
        {open === "envelope" && <MysteryEnvelopeGame />}
        {open === "wheel" && <WheelOfChaosGame />}
        {open === "detective" && <DetectiveMaveGame />}
        {open === "quiz" && <KnowMaveQuizGame />}
        {open === "catch" && <CatchMaveGame />}
        {open === "memory" && <MemoryMatchGame />}
        {open === "courtroom" && <CourtroomGame />}
        {open === "mave_exe" && <MaveExeGame />}
        {open === "adventure" && <AdventureGame />}
        {open === "build_day" && <BuildDayGame />}
      </Drawer>
    </div>
  );
}
