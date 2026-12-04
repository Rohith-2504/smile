import { useEffect, useRef, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { AnimatePresence, motion } from "motion/react";
import { useMave } from "../character/MaveProvider";
import { track } from "../lib/analytics";
import { reducedMotion, setPrefs, usePrefs } from "../lib/prefs";
import { useSite, type Feature } from "../lib/site";
import { prefetchRoute } from "../lib/routes";
import { navigate, onLink, type Location } from "../lib/router";
import { Icon } from "./Icon";

const NAV: { page: Location["page"]; label: string; to: string; icon: string; feature?: Feature }[] = [
  { page: "home", label: "Home", to: "/", icon: "sun" },
  { page: "play", label: "Play", to: "/play", icon: "sparkles", feature: "games" },
  { page: "mave", label: "Boss", to: "/mave", icon: "smile" },
  { page: "surprises", label: "Surprises", to: "/surprises", icon: "gift", feature: "surprises" },
  { page: "thoughts", label: "Little Thoughts", to: "/thoughts", icon: "book", feature: "thoughts" },
  { page: "music", label: "Music Corner", to: "/music", icon: "music", feature: "music" },
  { page: "world", label: "My Little World", to: "/world", icon: "flower", feature: "character" },
  { page: "book-rohith", label: "Book the Boss", to: "/book-rohith", icon: "mail" },
];

/** Nav entries for the features that are switched on (Maverick shows if chat or his 3D self is available). */
// whether the owner has bookings switched on (/me → Bookings); "Book the Boss" is hidden from the menu when off
let bookingOpen: boolean | null = null;
let bookingCheck: Promise<void> | null = null;
function useBookingOpen(): boolean {
  const [open, setOpen] = useState(bookingOpen ?? false);
  useEffect(() => {
    bookingCheck ??= fetch("/api/bookings/status", { headers: { "ngrok-skip-browser-warning": "1" } })
      .then((r) => (r.ok ? r.json() : { enabled: false }))
      .then((s) => void (bookingOpen = !!s.enabled))
      .catch(() => void (bookingOpen = false));
    void bookingCheck.then(() => setOpen(!!bookingOpen));
  }, []);
  return open;
}

function useNav() {
  const site = useSite();
  const { available } = useMave();
  const bookingsOn = useBookingOpen();
  return NAV.filter((n) =>
    n.page === "mave" ? site.has("chat") || available === "yes" : n.page === "book-rohith" ? bookingsOn : !n.feature || site.has(n.feature),
  );
}

/** Shown when the owner has switched a section off. */
export function Resting() {
  return (
    <div className="page resting">
      <header className="page-hero">
        <p className="eyebrow">Taking a little break</p>
        <h1 className="display">This corner is resting right now.</h1>
        <p className="lede">Come back a bit later — there's still plenty to explore in the meantime.</p>
        <a className="btn primary" href="/" onClick={(e) => onLink(e, "/")}>
          Back to the start
        </a>
      </header>
    </div>
  );
}

export function Logo({ small = false }: { small?: boolean }) {
  return (
    <span className={small ? "logo small" : "logo"}>
      <svg viewBox="0 0 32 32" aria-hidden="true" className="logo-mark">
        {[0, 72, 144, 216, 288].map((a) => (
          <ellipse key={a} cx="16" cy="8.6" rx="5" ry="7.4" transform={`rotate(${a} 16 16)`} />
        ))}
        <circle cx="16" cy="16" r="3.4" className="logo-heart" />
      </svg>
      <span className="logo-word">Smile</span>
    </span>
  );
}

export function TopNav({ loc }: { loc: Location }) {
  const prefs = usePrefs();
  const { instance, snapshot } = useMave();
  const nav = useNav();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  useEffect(() => setOpen(false), [loc.path]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);

  const toggleSound = () => {
    const on = !prefs.sound;
    setPrefs({ sound: on });
    if (!on) instance?.audio.stop();
    track("audio_muted", { muted: !on });
  };
  const playing = snapshot && snapshot.audio.state !== "idle";

  return (
    <header className={scrolled ? "topnav scrolled" : "topnav"}>
      <div className="topnav-inner">
        <a href="/" className="brand" onClick={(e) => onLink(e, "/")} aria-label="Smile — home">
          <Logo />
          <span className="brand-sub">A Little Unexpected Happiness</span>
        </a>
        <nav aria-label="Main" className="nav-links">
          {nav.map((n) => (
            <a
              key={n.page}
              href={n.to}
              className="nav-link"
              aria-current={loc.page === n.page ? "page" : undefined}
              onPointerEnter={() => prefetchRoute(n.to)}
              onFocus={() => prefetchRoute(n.to)}
              onClick={(e) => onLink(e, n.to)}
            >
              <Icon name={n.icon} size={15} /> {n.label}
            </a>
          ))}
        </nav>
        <div className="nav-actions">
          {playing && (
            <button className="icon-btn" onClick={() => instance?.audio.stop()} aria-label="Stop audio">
              <Icon name="stop" size={18} />
            </button>
          )}
          <button className="icon-btn" onClick={toggleSound} aria-pressed={prefs.sound} aria-label={prefs.sound ? "Sound on — turn off" : "Sound off — turn on"}>
            <Icon name={prefs.sound ? "soundOn" : "soundOff"} size={18} />
          </button>
          <a href="/surprises" className="icon-btn hide-sm" aria-label="Surprises & invitations" onClick={(e) => onLink(e, "/surprises")}>
            <Icon name="sparkles" size={18} />
          </a>
          <a href="/settings" className="icon-btn hide-sm" aria-label="Settings & privacy" aria-current={loc.page === "settings" ? "page" : undefined} onClick={(e) => onLink(e, "/settings")}>
            <Icon name="gear" size={18} />
          </a>
          <button className="icon-btn menu-btn" aria-expanded={open} aria-controls="mobile-menu" aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen((o) => !o)}>
            <Icon name={open ? "close" : "menu"} size={20} />
          </button>
        </div>
      </div>
      <AnimatePresence>
        {open && (
          <motion.nav
            id="mobile-menu"
            className="mobile-menu"
            aria-label="Menu"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: reducedMotion(prefs) ? 0 : 0.18 }}
          >
            {[...nav, { page: "settings" as const, label: "Settings & privacy", to: "/settings" }, { page: "about" as const, label: "About Boss", to: "/about" }].map((n) => (
              <a
                key={n.page}
                href={n.to}
                aria-current={loc.page === n.page ? "page" : undefined}
                onPointerEnter={() => prefetchRoute(n.to)}
                onFocus={() => prefetchRoute(n.to)}
                onClick={(e) => onLink(e, n.to)}
              >
                {n.label}
              </a>
            ))}
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}

/** Thumb-friendly primary mobile navigation + expandable More drawer (`<= 768px`). */
export function BottomNav({ loc }: { loc: Location }) {
  const site = useSite();
  const nav = useNav();
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => setMoreOpen(false), [loc.path]);

  const primaryIds: Location["page"][] = ["home", "play", "mave", "thoughts"];
  const primaries = primaryIds
    .map((id) => nav.find((n) => n.page === id))
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const secondary = [
    ...nav.filter((n) => !primaryIds.includes(n.page)),
    ...(site.has("moments") ? [{ page: "moments" as const, label: "Little Moments", to: "/moments", icon: "sun" }] : []),
    { page: "settings" as const, label: "Settings & privacy", to: "/settings", icon: "gear" },
    { page: "about" as const, label: "About Boss", to: "/about", icon: "smile" },
  ];

  const isSecondaryActive = secondary.some((s) => s.page === loc.page);

  return (
    <>
      <nav className="bottom-nav" aria-label="Mobile quick navigation">
        {primaries.map((n) => (
          <a
            key={n.page}
            href={n.to}
            className={loc.page === n.page ? "bnav-item active" : "bnav-item"}
            aria-current={loc.page === n.page ? "page" : undefined}
            onPointerEnter={() => prefetchRoute(n.to)}
            onClick={(e) => onLink(e, n.to)}
          >
            <Icon name={n.icon} size={19} />
            <span>{n.label === "Little Thoughts" ? "Thoughts" : n.label}</span>
          </a>
        ))}
        <button
          type="button"
          className={isSecondaryActive || moreOpen ? "bnav-item active" : "bnav-item"}
          aria-expanded={moreOpen}
          aria-haspopup="dialog"
          onClick={() => setMoreOpen(true)}
        >
          <Icon name="menu" size={19} />
          <span>More</span>
        </button>
      </nav>

      <Drawer open={moreOpen} title="Explore Smile" onClose={() => setMoreOpen(false)}>
        <div className="bnav-drawer-list">
          {secondary.map((s) => (
            <a
              key={s.page}
              href={s.to}
              className={loc.page === s.page ? "bnav-drawer-link active" : "bnav-drawer-link"}
              aria-current={loc.page === s.page ? "page" : undefined}
              onPointerEnter={() => prefetchRoute(s.to)}
              onClick={(e) => {
                setMoreOpen(false);
                onLink(e, s.to);
              }}
            >
              <Icon name={s.icon} size={18} />
              <span>{s.label}</span>
            </a>
          ))}
        </div>
      </Drawer>
    </>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <div className="footer-inner">
        <div>
          <Logo small />
          <p className="footer-note">A little place for a few smiles. No pressure, no expectations.</p>
        </div>
        <nav aria-label="Footer" className="footer-links">
          <a href="/about" onClick={(e) => onLink(e, "/about")}>
            About Boss
          </a>
          <a href="/settings" onClick={(e) => onLink(e, "/settings")}>
            Settings & privacy
          </a>
          <a href="/about#help" onClick={(e) => onLink(e, "/about#help")}>
            If you need help
          </a>
        </nav>
        <p className="footer-fine">
          Boss is an AI character inspired by Rohith Reddy (Mave) — not him, and no one is reading along live. Thoughts are credited to their
          real authors, or marked as original.
        </p>
      </div>
    </footer>
  );
}

/** A short flower that draws itself once per visit, then fades away. Skipped with reduced motion. */
export function IntroLoader() {
  const prefs = usePrefs();
  const [show, setShow] = useState(() => {
    try {
      return !sessionStorage.getItem("smile.intro") && !reducedMotion(prefs);
    } catch {
      return false;
    }
  });
  useEffect(() => {
    if (!show) return;
    try {
      sessionStorage.setItem("smile.intro", "1");
    } catch {
      /* ignore */
    }
    const t = window.setTimeout(() => setShow(false), 1500);
    return () => window.clearTimeout(t);
  }, [show]);
  return (
    <AnimatePresence>
      {show && (
        <motion.div className="intro" initial={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.45 }} onClick={() => setShow(false)} aria-hidden="true">
          <svg viewBox="0 0 64 64" className="intro-flower">
            {[0, 72, 144, 216, 288].map((a, i) => (
              <g key={a} transform={`rotate(${a} 32 32)`}>
                <motion.ellipse
                  cx="32"
                  cy="17"
                  rx="9.5"
                  ry="14"
                  style={{ transformOrigin: "32px 32px", transformBox: "view-box" }}
                  initial={{ scale: 0.2, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ duration: 0.55, delay: 0.08 * i, ease: "easeOut" }}
                />
              </g>
            ))}
            <motion.circle cx="32" cy="32" r="5.5" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.55, type: "spring", stiffness: 260, damping: 16 }} />
          </svg>
          <motion.p initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6 }}>
            Smile
          </motion.p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Fades content up the first time it scrolls into view (instant with reduced motion). */
export function Reveal({ children, className = "", delay = 0, as: As = "div", id }: { children: ReactNode; className?: string; delay?: number; as?: "div" | "section"; id?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const prefs = usePrefs();
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion(prefs) || typeof IntersectionObserver === "undefined") return setSeen(true);
    const io = new IntersectionObserver(([e]) => e.isIntersecting && (setSeen(true), io.disconnect()), { rootMargin: "0px 0px -8% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [prefs]);
  return (
    <As ref={ref as never} id={id} className={`reveal ${seen ? "in" : ""} ${className}`} style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </As>
  );
}

/** Side drawer (desktop) / bottom sheet (mobile) powered by Radix Dialog (focus trap, Escape, ARIA) + Motion. */
export function Drawer({
  open,
  title,
  onClose,
  closeOnBackdrop = true,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  closeOnBackdrop?: boolean;
  children: ReactNode;
}) {
  const prefs = usePrefs();
  const d = reducedMotion(prefs) ? 0 : 0.22;

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild>
              <motion.div
                className="drawer-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: d }}
              />
            </Dialog.Overlay>
            <div className="drawer-positioner">
              <Dialog.Content
                asChild
                onPointerDownOutside={(e) => {
                  if (!closeOnBackdrop) e.preventDefault();
                }}
              >
                <motion.div
                  className="drawer"
                  initial={d === 0 ? false : { scale: 0.96, y: 12, opacity: 0 }}
                  animate={{ scale: 1, y: 0, opacity: 1 }}
                  exit={d === 0 ? undefined : { scale: 0.96, y: 12, opacity: 0 }}
                  transition={{ duration: d, ease: [0.22, 1, 0.36, 1] }}
                >
                  <div className="drawer-head">
                    <Dialog.Title asChild>
                      <h2>{title}</h2>
                    </Dialog.Title>
                    <Dialog.Close asChild>
                      <button type="button" className="icon-btn" aria-label="Close">
                        <Icon name="close" />
                      </button>
                    </Dialog.Close>
                  </div>
                  <div className="drawer-body">{children}</div>
                </motion.div>
              </Dialog.Content>
            </div>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}

export function useAsync<T>(load: () => Promise<T>, deps: unknown[] = []) {
  const [state, setState] = useState<{ data: T | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: true });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    setState((s) => ({ ...s, loading: true }));
    load()
      .then((data) => live && setState({ data, error: null, loading: false }))
      .catch((e: Error) => live && setState({ data: null, error: e.message || "Something went wrong.", loading: false }));
    return () => {
      live = false;
    };
  }, [...deps, tick]); // load()'s inputs are passed in deps by the caller
  return { ...state, reload: () => setTick((t) => t + 1) };
}

export function go(to: string) {
  return () => navigate(to);
}
