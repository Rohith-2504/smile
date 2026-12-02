import { useEffect, useState } from "react";
import { Stage, reactToPart } from "../character/Stage";
import { useMave } from "../character/MaveProvider";
import { Drawer, Reveal } from "../ui/Chrome";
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
  { id: "envelope", title: "Mystery Envelope", text: "Five sealed files. Pick one and see what's inside.", tone: "rose", icon: "gift" },
  { id: "wheel", title: "Wheel of Chaos", text: "Spin for a roast, dance, song, riddle, or surprise.", tone: "peach", icon: "shuffle" },
  { id: "detective", title: "Detective Mave", text: "Inspect clues and solve Mini Mave's silly mysteries.", tone: "lavender", icon: "sparkles" },
  { id: "quiz", title: "How Well Do You Know Mave?", text: "Quick quiz on Mini Mave's habits and Telugish.", tone: "cream", icon: "smile" },
  { id: "catch", title: "Catch Mini Mave", text: "Tap him before he hops away! 15-second reaction game.", tone: "peach", icon: "sun" },
  { id: "memory", title: "Memory Match", text: "Flip cards and match Mini Mave's favorite symbols.", tone: "lavender", icon: "flower" },
  { id: "courtroom", title: "Mini Mave's Courtroom", text: "Judge Mave hears ridiculous charges. Pick your defense!", tone: "rose", icon: "chat" },
  { id: "mave_exe", title: "Mave.exe Has Stopped", text: "Trigger a harmless fictional Mini Mave crash.", tone: "night", icon: "sparkles" },
  { id: "adventure", title: "One-Minute Adventure", text: "Branching mini-stories with multiple endings.", tone: "cream", icon: "book" },
  { id: "build_day", title: "Build Mini Mave's Day", text: "Pick his mood, food, accessory, and environment.", tone: "peach", icon: "shirt" },
];

export function Play({ hash }: { hash: string }) {
  const { instance, controller } = useMave();
  const [open, setOpen] = useState<GameId | null>(null);

  useEffect(() => {
    if (GAMES.some((g) => g.id === hash)) setOpen(hash as GameId);
  }, [hash]);

  const current = GAMES.find((g) => g.id === open);

  return (
    <div className="page play">
      <header className="page-hero">
        <p className="eyebrow">Play Arcade</p>
        <h1 className="display">Ten little games, zero pressure.</h1>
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
          <Stage framing="upper" onPart={(p) => controller && reactToPart(p, instance, (c) => controller.playAnimation(c))} />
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
