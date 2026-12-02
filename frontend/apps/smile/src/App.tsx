import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { MaveProvider, useMave } from "./character/MaveProvider";
import { MusicProvider } from "./lib/musicContext";
import { SiteProvider, useSite, type Feature } from "./lib/site";
import { track } from "./lib/analytics";
import { reducedMotion, usePrefs } from "./lib/prefs";
import { useLocation } from "./lib/router";
import { Footer, IntroLoader, Resting, TopNav } from "./ui/Chrome";
import { ErrorBoundary } from "./ui/ErrorBoundary";
import { MiniPlayer } from "./ui/MiniPlayer";
import { NamePrompt } from "./ui/NamePrompt";
import { loadProfile } from "./lib/profile";
import { Home } from "./screens/Home";
import { LittleWorld } from "./screens/LittleWorld";
import { MiniMave } from "./screens/MiniMave";
import { Moments } from "./screens/Moments";
import { MusicCorner } from "./screens/MusicCorner";
import { Play } from "./screens/Play";
import { Thoughts } from "./screens/Thoughts";
import { Surprises } from "./screens/Surprises";
import { Settings } from "./screens/Settings";
import { About } from "./screens/About";

const TITLES: Record<string, string> = {
  home: "Smile ✿ — a little unexpected happiness",
  play: "Play Arcade · Smile ✿",
  mave: "Maverick · Smile ✿",
  moments: "Little Moments · Smile ✿",
  thoughts: "Little Thoughts · Smile ✿",
  surprises: "Surprises · Smile ✿",
  music: "Music Corner · Smile ✿",
  world: "My Little World · Smile ✿",
  settings: "Settings & privacy · Smile ✿",
  about: "About Maverick · Smile ✿",
};

function Shell() {
  const loc = useLocation();
  const prefs = usePrefs();
  const { controller, available } = useMave();
  const site = useSite();
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    void loadProfile();
  }, []);
  useEffect(() => {
    track("page_view", { section: loc.page });
    document.title = TITLES[loc.page] ?? "Smile ✿";
  }, [loc.page]);
  useEffect(() => {
    document.documentElement.dataset.text = prefs.textSize;
    document.documentElement.dataset.contrast = prefs.contrast ? "high" : "normal";
    document.documentElement.dataset.motion = reducedMotion(prefs) ? "reduced" : "full";
  }, [prefs]);
  // the optional break nudge from Little Moments → Little reminders
  useEffect(() => {
    const on = () => {
      setToast("Time for a little break ✿ Stand up, stretch, sip some water.");
      controller?.playAnimation("stretch");
    };
    document.addEventListener("smile:break", on);
    return () => document.removeEventListener("smile:break", on);
  }, [controller]);

  const NEEDS: Partial<Record<string, Feature>> = { moments: "moments", thoughts: "thoughts", surprises: "surprises" };
  const need = NEEDS[loc.page];
  const maveOff = loc.page === "mave" && !site.has("chat") && available === "no";
  const page = (() => {
    if ((need && !site.has(need)) || maveOff) return <Resting />;
    switch (loc.page) {
      case "play":
        return <Play hash={loc.hash} />;
      case "mave":
        return <MiniMave tab={loc.tab ?? "chat"} query={loc.query} />;
      case "moments":
        return <Moments hash={loc.hash} />;
      case "thoughts":
        return <Thoughts query={loc.query} />;
      case "surprises":
        return <Surprises />;
      case "music":
        return <MusicCorner />;
      case "world":
        return <LittleWorld />;
      case "settings":
        return <Settings />;
      case "about":
        return <About />;
      default:
        return <Home />;
    }
  })();

  return (
    <div className={`app page-${loc.page}`}>
      <IntroLoader />
      <a className="skip" href="#main">
        Skip to content
      </a>
      <TopNav loc={loc} />
      <AnimatePresence mode="wait" initial={false}>
        <motion.main
          id="main"
          key={loc.page}
          tabIndex={-1}
          initial={{ opacity: 0, y: reducedMotion(prefs) ? 0 : 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reducedMotion(prefs) ? 0 : 0.25, ease: "easeOut" }}
        >
          <ErrorBoundary
            kind="screen"
            fallback={(retry) => (
              <div className="callout page-error">
                <p>This part of Smile hit a snag. Everything else still works.</p>
                <button className="btn small" onClick={retry}>
                  Try again
                </button>
              </div>
            )}
          >
            {page}
          </ErrorBoundary>
        </motion.main>
      </AnimatePresence>
      {loc.page !== "mave" && <Footer />}
      <MiniPlayer />
      <NamePrompt
        onSaved={(n) => {
          setToast(`Nice to meet you, ${n}! ✿`);
          controller?.playAnimation("wave");
        }}
      />
      {toast && (
        <div className="toast" role="status">
          {toast}
          <button className="icon-btn" aria-label="Dismiss" onClick={() => setToast(null)}>
            ×
          </button>
        </div>
      )}
    </div>
  );
}

export function App() {
  return (
    <SiteProvider>
      <MaveProvider>
        <MusicProvider>
          <Shell />
        </MusicProvider>
      </MaveProvider>
    </SiteProvider>
  );
}
