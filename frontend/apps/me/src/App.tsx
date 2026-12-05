import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Activity,
  AlertTriangle,
  BookOpen,
  CalendarCheck,
  ChevronDown,
  Compass,
  Cpu,
  Database,
  Flower2,
  Layers,
  LayoutDashboard,
  Lock,
  LogOut,
  Mail,
  MessageSquare,
  Monitor,
  Moon,
  Music,
  Search,
  Settings,
  ShieldCheck,
  Shirt,
  SlidersHorizontal,
  Rabbit,
  Smile,
  Sparkles,
  Sun,
  Tag,
  Users,
  type LucideIcon,
} from "lucide-react";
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
import { BunnyPage } from "./sections/Bunny";
import { BookingSettingsPage, BookingsPage, EmailSettingsPage } from "./sections/Bookings";
import { StepUpProvider } from "./ui";

type Section = { id: string; label: string; icon: LucideIcon; ranged?: boolean; fullBleed?: boolean; render: (days: number) => ReactNode };
type NavGroup = { id: string; label: string; defaultOpen?: boolean; items: Section[] };

const GROUPS: NavGroup[] = [
  {
    id: "workspace",
    label: "Workspace",
    defaultOpen: true,
    items: [
      { id: "overview", label: "Overview", icon: LayoutDashboard, ranged: true, render: (d) => <OverviewPage days={d} /> },
      { id: "conversations", label: "Messages", icon: MessageSquare, fullBleed: true, render: () => <ChatInboxPage /> },
      { id: "bookings", label: "Booking requests", icon: CalendarCheck, render: () => <BookingsPage /> },
      { id: "settings/email", label: "Email (SMTP)", icon: Mail, render: () => <EmailSettingsPage /> },
    ],
  },
  {
    id: "content",
    label: "Content & Boss",
    defaultOpen: true,
    items: [
      { id: "knowledge", label: "Knowledge Base (RAG)", icon: BookOpen, render: () => <KnowledgePage /> },
      { id: "thoughts", label: "Thoughts & shayari", icon: Sparkles, render: () => <ThoughtsPage /> },
      { id: "plans", label: "Plans (Notify Mave)", icon: Compass, render: () => <PlansPage /> },
      { id: "site", label: "Site & character", icon: SlidersHorizontal, render: () => <SitePage /> },
      { id: "bunny", label: "Bunny Character Controls", icon: Rabbit, render: () => <BunnyPage /> },
    ],
  },
  {
    id: "insights",
    label: "Insights",
    defaultOpen: false,
    items: [
      { id: "visitors", label: "Visitors & sessions", icon: Users, ranged: true, render: (d) => <VisitorsPage days={d} /> },
      { id: "names", label: "Visitor names", icon: Tag, render: () => <NamesPage /> },
      { id: "ai-metrics", label: "AI metrics", icon: Cpu, ranged: true, render: (d) => <ConversationsPage days={d} /> },
      { id: "features", label: "Features", icon: Layers, ranged: true, render: (d) => <FeaturesPage days={d} /> },
      { id: "character", label: "Character & animation", icon: Smile, ranged: true, render: (d) => <CharacterPage days={d} /> },
      { id: "wardrobe", label: "Wardrobe", icon: Shirt, ranged: true, render: (d) => <WardrobePage days={d} /> },
      { id: "audio", label: "Audio & music", icon: Music, ranged: true, render: (d) => <AudioPage days={d} /> },
    ],
  },
  {
    id: "trust",
    label: "Settings & Trust",
    defaultOpen: false,
    items: [
      { id: "settings/booking", label: "Booking settings", icon: CalendarCheck, render: () => <BookingSettingsPage /> },
      { id: "consent", label: "Consent & privacy", icon: ShieldCheck, render: () => <ConsentPage /> },
      { id: "memory", label: "Memory", icon: Database, render: () => <MemoryPage /> },
      { id: "security", label: "Security & audit", icon: Lock, render: () => <SecurityPage /> },
      { id: "system", label: "System & API", icon: Activity, render: () => <SystemPage /> },
      { id: "errors", label: "Errors", icon: AlertTriangle, render: () => <ErrorsPage /> },
      { id: "data", label: "Data management", icon: Database, render: () => <DataPage /> },
      { id: "config", label: "Configuration", icon: Settings, render: () => <ConfigPage /> },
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
  const [navQuery, setNavQuery] = useState("");
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => ({
    workspace: true,
    content: true,
    insights: false,
    trust: false,
  }));
  const route = useHash();
  const section = ALL.find((s) => s.id === route) ?? ALL[0];

  useEffect(() => {
    const ownerGroup = GROUPS.find((g) => g.items.some((s) => s.id === section.id));
    if (ownerGroup) {
      setOpenGroups((prev) => (prev[ownerGroup.id] ? prev : { ...prev, [ownerGroup.id]: true }));
    }
  }, [section.id]);

  const filteredGroups = useMemo(() => {
    const q = navQuery.trim().toLowerCase();
    if (!q) return GROUPS;
    return GROUPS.map((g) => ({
      ...g,
      items: g.items.filter((s) => s.label.toLowerCase().includes(q) || s.id.toLowerCase().includes(q)),
    })).filter((g) => g.items.length > 0);
  }, [navQuery]);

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
            <Flower2 size={16} strokeWidth={2} aria-hidden="true" className="brand-mark" /> Smile <span className="brand-sub">owner</span>
          </p>
          <label className="side-search">
            <Search size={14} strokeWidth={1.75} aria-hidden="true" />
            <input
              type="search"
              value={navQuery}
              onChange={(e) => setNavQuery(e.target.value)}
              placeholder="Jump to section…"
              aria-label="Filter dashboard sections"
            />
          </label>
          <nav aria-label="Dashboard sections">
            {filteredGroups.map((g) => {
              const expanded = Boolean(navQuery.trim()) || (openGroups[g.id] ?? Boolean(g.defaultOpen));
              return (
                <div key={g.id} className="nav-group">
                  <button
                    type="button"
                    className="nav-group-btn"
                    aria-expanded={expanded}
                    onClick={() => setOpenGroups((prev) => ({ ...prev, [g.id]: !expanded }))}
                  >
                    <span className="nav-label">{g.label}</span>
                    <ChevronDown size={13} strokeWidth={1.75} className={`nav-chevron ${expanded ? "open" : ""}`} aria-hidden="true" />
                  </button>
                  {expanded && (
                    <ul>
                      {g.items.map((s) => {
                        const NavIcon = s.icon;
                        return (
                          <li key={s.id}>
                            <a href={`#/${s.id}`} aria-current={s.id === section.id ? "page" : undefined}>
                              <NavIcon size={15} strokeWidth={1.75} aria-hidden="true" />
                              <span>{s.label}</span>
                            </a>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              );
            })}
          </nav>
          <div className="side-foot">
            {session && (
              <p className="side-session">
                <span>IP <code>{session.ip}</code></span>
                <span>{session.idleMinutes}m idle timeout</span>
              </p>
            )}
            <div className="side-foot-actions">
              <button type="button" className="btn ghost small" onClick={cycleTheme} aria-label={`Theme: ${theme}. Change theme`}>
                {theme === "dark" ? <Moon size={13} /> : theme === "light" ? <Sun size={13} /> : <Monitor size={13} />}
                <span>{theme === "auto" ? "Auto" : theme === "dark" ? "Dark" : "Light"}</span>
              </button>
              <button type="button" className="btn ghost small" onClick={signOut}>
                <LogOut size={13} />
                <span>Sign out</span>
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
