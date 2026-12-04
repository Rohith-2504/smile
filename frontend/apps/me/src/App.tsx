import { useEffect, useState, type ReactNode } from "react";
import { api, setUnauthorizedHandler, type SessionInfo } from "./api";
import { Login } from "./Login";
import { AudioPage, CharacterPage, ConversationsPage, FeaturesPage, OverviewPage, VisitorsPage, WardrobePage } from "./sections/Analytics";
import { ChatInboxPage } from "./sections/ChatInbox";
import { ConfigPage } from "./sections/Config";
import { DataPage, SitePage, ThoughtsPage } from "./sections/Content";
import { ConsentPage, ErrorsPage, MemoryPage, SystemPage } from "./sections/Operations";
import { NamesPage } from "./sections/Names";
import { KnowledgePage, PlansPage } from "./sections/PlansKnowledge";
import { SecurityPage } from "./sections/Security";
import { BookingSettingsPage, BookingsPage, EmailSettingsPage } from "./sections/Bookings";
import { StepUpProvider } from "./ui";

type Section = { id: string; label: string; ranged?: boolean; fullBleed?: boolean; render: (days: number) => ReactNode };
const GROUPS: { label: string; items: Section[] }[] = [
  {
    label: "Bookings",
    items: [
      { id: "bookings", label: "Booking requests", render: () => <BookingsPage /> },
      { id: "settings/booking", label: "Booking settings", render: () => <BookingSettingsPage /> },
      { id: "settings/email", label: "Email (SMTP)", render: () => <EmailSettingsPage /> },
    ],
  },
  {
    label: "Analytics",
    items: [
      { id: "overview", label: "Overview", ranged: true, render: (d) => <OverviewPage days={d} /> },
      { id: "conversations", label: "Messages", fullBleed: true, render: () => <ChatInboxPage /> },
      { id: "ai-metrics", label: "AI metrics", ranged: true, render: (d) => <ConversationsPage days={d} /> },
      { id: "visitors", label: "Visitors & sessions", ranged: true, render: (d) => <VisitorsPage days={d} /> },
      { id: "names", label: "Visitor names", render: () => <NamesPage /> },
      { id: "features", label: "Features", ranged: true, render: (d) => <FeaturesPage days={d} /> },
      { id: "character", label: "Character & animation", ranged: true, render: (d) => <CharacterPage days={d} /> },
      { id: "wardrobe", label: "Wardrobe", ranged: true, render: (d) => <WardrobePage days={d} /> },
      { id: "audio", label: "Audio & music", ranged: true, render: (d) => <AudioPage days={d} /> },
    ],
  },
  {
    label: "Content",
    items: [
      { id: "thoughts", label: "Thoughts & shayari", render: () => <ThoughtsPage /> },
      { id: "knowledge", label: "Knowledge Base (RAG)", render: () => <KnowledgePage /> },
      { id: "plans", label: "Plans (Notify Mave)", render: () => <PlansPage /> },
      { id: "site", label: "Site & character", render: () => <SitePage /> },
    ],
  },
  {
    label: "Privacy",
    items: [
      { id: "consent", label: "Consent & privacy", render: () => <ConsentPage /> },
      { id: "memory", label: "Memory", render: () => <MemoryPage /> },
    ],
  },
  {
    label: "Operations",
    items: [
      { id: "system", label: "System & API", render: () => <SystemPage /> },
      { id: "errors", label: "Errors", render: () => <ErrorsPage /> },
    ],
  },
  {
    label: "Admin",
    items: [
      { id: "security", label: "Security & audit", render: () => <SecurityPage /> },
      { id: "data", label: "Data management", render: () => <DataPage /> },
      { id: "config", label: "Configuration", render: () => <ConfigPage /> },
    ],
  },
];
const ALL = GROUPS.flatMap((g) => g.items);

// /me/settings/booking and /me/settings/email open the matching sections (the dashboard uses #/ routes)
{
  const m = location.pathname.match(/^\/me\/(settings\/(?:booking|email)|bookings)\/?$/);
  if (m) history.replaceState(null, "", `/me/#/${m[1]}`);
}
const RANGES = [7, 30, 90];

function store(key: string, value?: string): string | null {
  try {
    if (value === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, value);
  } catch {
    /* private mode */
  }
  return null;
}

function useHash(): string {
  const read = () => location.hash.replace(/^#\/?/, "") || "overview";
  const [h, setH] = useState(read);
  useEffect(() => {
    const on = () => setH(read());
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return h;
}

type Theme = "auto" | "light" | "dark";
function applyTheme(t: Theme) {
  if (t === "auto") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
}

export function App() {
  const [auth, setAuth] = useState<"checking" | "out" | "in">("checking");
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [days, setDays] = useState(() => (RANGES.includes(Number(store("me.days"))) ? Number(store("me.days")) : 30));
  const [theme, setTheme] = useState<Theme>(() => (store("me.theme") as Theme) || "auto");
  const route = useHash();
  const section = ALL.find((s) => s.id === route) ?? ALL[0];

  useEffect(() => applyTheme(theme), [theme]);
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setAuth("out");
      setSession(null);
      setNotice("You were signed out (30 minutes without activity, or the session was ended). Please sign in again.");
    });
    api
      .boot()
      .then(async (b) => {
        if (b.authenticated) {
          const s = await api.session();
          setSession(s);
          setAuth("in");
        } else {
          setAuth("out");
        }
      })
      .catch(() => setAuth("out"));
  }, []);
  useEffect(() => {
    document.title = auth === "in" ? `${section.label} · Smile owner` : "Smile owner";
  }, [auth, section]);

  if (auth === "checking") return <div className="boot" aria-busy="true" />;
  if (auth === "out")
    return (
      <Login
        notice={notice}
        onSignedIn={(r) => {
          setNotice(null);
          setBanner(
            r.method === "recovery_code"
              ? `You signed in with a recovery code — ${r.recoveryCodesLeft} left. If your phone is lost, make a new set under Security.`
              : r.method === "totp" && r.recoveryCodesLeft <= 3
                ? `Only ${r.recoveryCodesLeft} recovery codes left — make a new set under Security.`
                : null,
          );
          api.session().then(setSession).catch(() => {});
          setAuth("in");
        }}
      />
    );

  const signOut = async () => {
    await api.logout().catch(() => {});
    setSession(null);
    setNotice("Signed out.");
    setAuth("out");
  };
  const cycleTheme = () => {
    const next: Theme = theme === "auto" ? "light" : theme === "light" ? "dark" : "auto";
    setTheme(next);
    store("me.theme", next);
  };

  return (
    <StepUpProvider>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <div className="shell">
        <aside className="side">
          <p className="brand">
            <span aria-hidden="true">✿</span> Smile <span className="brand-sub">owner</span>
          </p>
          <nav aria-label="Dashboard sections">
            {GROUPS.map((g) => (
              <div key={g.label} className="nav-group">
                <p className="nav-label">{g.label}</p>
                <ul>
                  {g.items.map((s) => (
                    <li key={s.id}>
                      <a href={`#/${s.id}`} aria-current={s.id === section.id ? "page" : undefined}>
                        {s.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
          <div className="side-foot">
            {session && (
              <p className="muted small">
                Signed in from <code>{session.ip}</code>. Signs out after {session.idleMinutes} min without activity.
              </p>
            )}
            <div className="row">
              <button type="button" className="btn ghost small" onClick={cycleTheme} aria-label={`Theme: ${theme}. Change theme`}>
                Theme: {theme}
              </button>
              <button type="button" className="btn small" onClick={signOut}>
                Sign out
              </button>
            </div>
          </div>
        </aside>
        <main id="main" className={section.fullBleed ? "main main-inbox" : "main"} tabIndex={-1}>
          {(section.ranged || banner) && (
            <div className="toolbar">
              {banner && (
                <p className="notice warn" role="status">
                  {banner}{" "}
                  <button type="button" className="linkish" onClick={() => setBanner(null)}>
                    Dismiss
                  </button>
                </p>
              )}
              {section.ranged && (
                <div className="range" role="group" aria-label="Time range">
                  {RANGES.map((r) => (
                    <button
                      key={r}
                      type="button"
                      className="chip"
                      aria-pressed={days === r}
                      onClick={() => {
                        setDays(r);
                        store("me.days", String(r));
                      }}
                    >
                      Last {r} days
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {section.render(days)}
        </main>
      </div>
    </StepUpProvider>
  );
}
