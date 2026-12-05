import { Suspense, useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { MaveProvider, useMave } from "./character/MaveProvider";
import { bunnyBrain } from "./character/bunnyBrain";
import { listenForBunnyPreview } from "./character/bunnyRemote";
import { PersistentStageHost } from "./character/Stage";
import { syncEnvironmentAudio } from "./lib/ambience";
import { ExperienceProvider, useExperience } from "./lib/experience";
import { MusicProvider, useMusic } from "./lib/musicContext";
import { SiteProvider, useSite, type Feature } from "./lib/site";
import { track } from "./lib/analytics";
import { reducedMotion, usePrefs } from "./lib/prefs";
import { useLocation } from "./lib/router";
import { useSmileStore } from "./lib/store";
import {
  AboutLazy,
  BookBossLazy,
  LittleWorldLazy,
  MiniMaveLazy,
  MomentsLazy,
  MusicCornerLazy,
  PlayLazy,
  SettingsLazy,
  SurprisesLazy,
  ThoughtsLazy,
  warmLikelyRoutes,
} from "./lib/routes";
import { BottomNav, Footer, Resting, TopNav } from "./ui/Chrome";
import { ErrorBoundary } from "./ui/ErrorBoundary";
import { Icon } from "./ui/Icon";
import { MiniPlayer } from "./ui/MiniPlayer";
import { NamePrompt } from "./ui/NamePrompt";
import { loadProfile } from "./lib/profile";
import { Home } from "./screens/Home";

const TITLES: Record<string, string> = {
  home: "Smile ✿ — a little unexpected happiness",
  play: "Play Arcade · Smile ✿",
  mave: "Boss · Smile ✿",
  moments: "Little Moments · Smile ✿",
  thoughts: "Little Thoughts · Smile ✿",
  surprises: "Surprises · Smile ✿",
  music: "Music Corner · Smile ✿",
  world: "My Little World · Smile ✿",
  settings: "Settings & privacy · Smile ✿",
  about: "About Boss · Smile ✿",
  "book-boss": "Book the Boss for a Day · Smile ✿",
};

function RouteFallback() {
  return (
    <div className="page route-loading" aria-busy="true" aria-label="Loading view">
      <div className="lib-skeleton" style={{ height: 120, marginBottom: 16 }} />
      <div className="lib-grid">
        <div className="lib-skeleton" />
        <div className="lib-skeleton" />
        <div className="lib-skeleton" />
      </div>
    </div>
  );
}

function Shell() {
  const loc = useLocation();
  const prefs = usePrefs();
  const { controller, available, instance } = useMave();
  const { environment } = useExperience();
  const { playing: musicPlaying, current: musicTrack } = useMusic();
  const site = useSite();
  const toast = useSmileStore((s) => s.toast);
  const showToast = useSmileStore((s) => s.showToast);
  const dismissToast = useSmileStore((s) => s.dismissToast);

  // Mini Bunny's brain follows the one shared character and the owner's settings (no re-render per frame)
  useEffect(() => {
    bunnyBrain().attach(instance);
  }, [instance]);
  useEffect(() => {
    bunnyBrain().applySettings(site.bunny);
  }, [site.bunny]);
  // the owner's /me preview (another tab of this browser) can drive the bunny here
  const savedBunny = useRef(site.bunny);
  savedBunny.current = site.bunny;
  useEffect(() => listenForBunnyPreview(() => savedBunny.current), []);
  // the bunny follows the real playback state (a sing-along face and beat, not lip-sync)
  const upbeat = !!musicTrack && (musicTrack.category === "Happy & Feel-Good" || /bouncy|festive|sunny/i.test(musicTrack.mood));
  useEffect(() => {
    bunnyBrain().music(musicPlaying && !!musicTrack, upbeat);
  }, [musicPlaying, musicTrack?.id, upbeat, instance, site.bunny.musicReactions]);

  useEffect(() => {
    void loadProfile();
    warmLikelyRoutes();
  }, []);

  // Mute subtle ambient noise whenever user plays music tracks in Music Corner
  useEffect(() => {
    syncEnvironmentAudio(environment, prefs.sound && !musicPlaying);
  }, [environment, prefs.sound, musicPlaying]);

  useEffect(() => {
    track("page_view", { section: loc.page });
    document.title = TITLES[loc.page] ?? "Smile ✿";
  }, [loc.page]);

  useEffect(() => {
    document.documentElement.dataset.text = prefs.textSize;
    document.documentElement.dataset.contrast = prefs.contrast ? "high" : "normal";
    document.documentElement.dataset.motion = reducedMotion(prefs) ? "reduced" : "full";
  }, [prefs]);

  useEffect(() => {
    const on = () => {
      showToast("Time for a little break — stand up, stretch, and sip some water.", "ok");
      controller?.playAnimation("stretch");
    };
    document.addEventListener("smile:break", on);
    return () => document.removeEventListener("smile:break", on);
  }, [controller, showToast]);

  const NEEDS: Partial<Record<string, Feature>> = { moments: "moments", thoughts: "thoughts", surprises: "surprises" };
  const need = NEEDS[loc.page];
  const maveOff = loc.page === "mave" && !site.has("chat") && available === "no";
  const page = (() => {
    if ((need && !site.has(need)) || maveOff) return <Resting />;
    switch (loc.page) {
      case "play":
        return <PlayLazy hash={loc.hash} />;
      case "mave":
        return <MiniMaveLazy tab={loc.tab ?? "chat"} query={loc.query} />;
      case "moments":
        return <MomentsLazy hash={loc.hash} />;
      case "thoughts":
        return <ThoughtsLazy query={loc.query} />;
      case "surprises":
        return <SurprisesLazy />;
      case "music":
        return <MusicCornerLazy />;
      case "world":
        return <LittleWorldLazy />;
      case "settings":
        return <SettingsLazy />;
      case "about":
        return <AboutLazy />;
      case "book-boss":
        return <BookBossLazy />;
      default:
        return <Home />;
    }
  })();

  const isReduced = reducedMotion(prefs);

  return (
    <div className={`app page-${loc.page}`}>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <TopNav loc={loc} />
      <main id="main" tabIndex={-1}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={loc.page}
            className="page-transition-frame"
            initial={isReduced ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={isReduced ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: isReduced ? 0 : 0.2, ease: [0.22, 1, 0.36, 1] }}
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
              <Suspense fallback={<RouteFallback />}>{page}</Suspense>
            </ErrorBoundary>
          </motion.div>
        </AnimatePresence>
      </main>
      {loc.page !== "mave" && loc.page !== "world" && <Footer />}
      <BottomNav loc={loc} />
      <MiniPlayer />
      <NamePrompt
        onSaved={(n) => {
          showToast(`Nice to meet you, ${n}!`, "ok");
          controller?.playAnimation("wave");
        }}
      />
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            className={`toast toast-${toast.tone}`}
            role="status"
            initial={isReduced ? false : { opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={isReduced ? undefined : { opacity: 0, y: 10, scale: 0.96 }}
            transition={{ duration: isReduced ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
          >
            <span>{toast.message}</span>
            <button type="button" className="icon-btn" aria-label="Dismiss" onClick={dismissToast}>
              <Icon name="close" size={16} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function App() {
  return (
    <SiteProvider>
      <MaveProvider>
        <ExperienceProvider>
          <MusicProvider>
            <PersistentStageHost>
              <Shell />
            </PersistentStageHost>
          </MusicProvider>
        </ExperienceProvider>
      </MaveProvider>
    </SiteProvider>
  );
}
