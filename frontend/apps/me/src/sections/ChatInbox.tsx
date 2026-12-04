import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, ApiError, type InboxConversationDetail, type InboxConversationSummary, type InboxFilter, type InboxMessage } from "../api";
import { fmtWhen } from "../format";

const FILTERS: { id: InboxFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "recent", label: "Recent" },
  { id: "active", label: "Active" },
  { id: "archived", label: "Archived" },
];

const AVATAR_TONES = [
  "avatar-tone-0",
  "avatar-tone-1",
  "avatar-tone-2",
  "avatar-tone-3",
  "avatar-tone-4",
];

function toneFor(key: string): string {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  return AVATAR_TONES[Math.abs(h) % AVATAR_TONES.length];
}

function initialsFor(label: string, consented: boolean): string {
  if (!consented) return "TP";
  const words = label.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase();
  const clean = label.replace(/[^a-zA-Z0-9]/g, "");
  return (clean.slice(0, 2) || "V").toUpperCase();
}

function localDayKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function fmtDateSeparator(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const today = localDayKey(now.toISOString());
  const yesterdayDate = new Date(now);
  yesterdayDate.setDate(now.getDate() - 1);
  const yesterday = localDayKey(yesterdayDate.toISOString());
  const key = localDayKey(iso);
  if (key === today) return "Today";
  if (key === yesterday) return "Yesterday";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function fmtListTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const today = localDayKey(now.toISOString());
  const yesterdayDate = new Date(now);
  yesterdayDate.setDate(now.getDate() - 1);
  const yesterday = localDayKey(yesterdayDate.toISOString());
  const key = localDayKey(iso);
  if (key === today) return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (key === yesterday) return "Yesterday";
  if (d.getFullYear() === now.getFullYear()) return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "2-digit" });
}

function fmtClock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

function renderHighlighted(text: string, query: string): ReactNode {
  const q = query.trim();
  if (!q) return text;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(${escaped})`, "gi");
  const parts = text.split(re);
  if (parts.length <= 1) return text;
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <mark key={idx} className="msg-mark">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

function LockIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="11" width="16" height="10" rx="2.5" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

function SearchIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

function BackIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m15 18-6-6 6-6" />
    </svg>
  );
}

function CopyIcon({ copied }: { copied: boolean }) {
  if (copied) {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M20 6 9 17l-5-5" />
      </svg>
    );
  }
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

export function ChatInboxPage() {
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [listQuery, setListQuery] = useState("");
  const [debouncedListQuery, setDebouncedListQuery] = useState("");

  const [items, setItems] = useState<InboxConversationSummary[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [listTick, setListTick] = useState(0);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<"list" | "chat">("list");

  const [detail, setDetail] = useState<InboxConversationDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [olderLoading, setOlderLoading] = useState(false);
  const [detailTick, setDetailTick] = useState(0);

  const [searchOpen, setSearchOpen] = useState(false);
  const [chatQuery, setChatQuery] = useState("");
  const [debouncedChatQuery, setDebouncedChatQuery] = useState("");

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [showJumpLatest, setShowJumpLatest] = useState(false);

  const threadRef = useRef<HTMLDivElement>(null);
  const scrollRestoreRef = useRef<{ prevHeight: number; prevTop: number } | null>(null);
  const scrollToBottomRef = useRef(false);
  const initialDesktopPickDoneRef = useRef(false);

  // Debounce list search
  useEffect(() => {
    const t = setTimeout(() => setDebouncedListQuery(listQuery), 180);
    return () => clearTimeout(t);
  }, [listQuery]);

  // Debounce in-chat search
  useEffect(() => {
    const t = setTimeout(() => setDebouncedChatQuery(chatQuery), 200);
    return () => clearTimeout(t);
  }, [chatQuery]);

  // Load conversation list
  useEffect(() => {
    const ctrl = new AbortController();
    setListLoading(true);
    setListError(null);
    api
      .conversationLogs({ filter, q: debouncedListQuery, signal: ctrl.signal })
      .then((rows) => {
        if (ctrl.signal.aborted) return;
        setItems(rows);
        setListLoading(false);
        if (!initialDesktopPickDoneRef.current) {
          initialDesktopPickDoneRef.current = true;
          const isDesktop = typeof window !== "undefined" && window.innerWidth > 860;
          if (isDesktop && rows.length > 0) {
            setSelectedId((cur) => cur ?? rows[0].id);
          }
        }
      })
      .catch((e) => {
        if (ctrl.signal.aborted || isAbortError(e)) return;
        setListError(e instanceof ApiError ? e.message : "Could not load conversations.");
        setListLoading(false);
      });
    return () => ctrl.abort();
  }, [filter, debouncedListQuery, listTick]);

  // Reset per-thread UI state when switching conversations
  useEffect(() => {
    setConfirmDelete(false);
    setActionMsg(null);
    setSearchOpen(false);
    setChatQuery("");
    setDebouncedChatQuery("");
    setShowJumpLatest(false);
  }, [selectedId]);

  // Load selected conversation thread (fresh or filtered by search)
  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      setDetailError(null);
      setDetailLoading(false);
      return;
    }
    const ctrl = new AbortController();
    setDetailLoading(true);
    setDetailError(null);
    scrollToBottomRef.current = !debouncedChatQuery.trim();
    api
      .conversationLog(selectedId, {
        limit: 50,
        q: debouncedChatQuery,
        markRead: !debouncedChatQuery.trim(),
        signal: ctrl.signal,
      })
      .then((data) => {
        if (ctrl.signal.aborted) return;
        setDetail(data);
        setDetailLoading(false);
        setItems((prev) =>
          prev.map((row) =>
            row.id === data.id
              ? { ...row, unread: data.unread, lastReadAt: data.lastReadAt, status: data.status, archived: data.archived }
              : row,
          ),
        );
      })
      .catch((e) => {
        if (ctrl.signal.aborted || isAbortError(e)) return;
        if (e instanceof ApiError && e.status === 404) {
          setDetail(null);
          setDetailError("This conversation was removed or is no longer available.");
        } else {
          setDetailError(e instanceof ApiError ? e.message : "Could not load messages.");
        }
        setDetailLoading(false);
      });
    return () => ctrl.abort();
  }, [selectedId, debouncedChatQuery, detailTick]);

  // Preserve exact visual position when prepending older messages; jump to bottom on initial thread open
  useLayoutEffect(() => {
    const el = threadRef.current;
    if (!el) return;
    if (scrollRestoreRef.current) {
      const { prevHeight, prevTop } = scrollRestoreRef.current;
      const diff = el.scrollHeight - prevHeight;
      el.scrollTop = prevTop + Math.max(0, diff);
      scrollRestoreRef.current = null;
      return;
    }
    if (scrollToBottomRef.current) {
      el.scrollTop = el.scrollHeight;
      scrollToBottomRef.current = false;
    }
  }, [detail?.messages]);

  const loadOlder = useCallback(async () => {
    if (!detail || !detail.hasMore || !detail.oldestId || olderLoading) return;
    const el = threadRef.current;
    if (el) {
      scrollRestoreRef.current = { prevHeight: el.scrollHeight, prevTop: el.scrollTop };
    }
    setOlderLoading(true);
    try {
      const older = await api.conversationLog(detail.id, {
        limit: 50,
        beforeId: detail.oldestId,
        q: debouncedChatQuery,
        markRead: false,
      });
      setDetail((cur) => {
        if (!cur || cur.id !== older.id) return cur;
        const seen = new Set(cur.messages.map((m) => m.id));
        const merged = [...older.messages.filter((m) => !seen.has(m.id)), ...cur.messages];
        return {
          ...cur,
          messages: merged,
          hasMore: older.hasMore,
          oldestId: older.oldestId ?? merged[0]?.id ?? null,
        };
      });
    } catch (e) {
      scrollRestoreRef.current = null;
      setActionMsg(e instanceof ApiError ? e.message : "Could not load older messages.");
    } finally {
      setOlderLoading(false);
    }
  }, [detail, debouncedChatQuery, olderLoading]);

  const handleSelect = (id: string) => {
    setSelectedId(id);
    setMobilePane("chat");
  };

  const handleToggleArchive = async () => {
    if (!detail || actionBusy) return;
    const nextArchived = !detail.archived;
    setActionBusy(true);
    setActionMsg(null);
    try {
      const res = await api.archiveConversationLog(detail.id, nextArchived);
      setDetail((cur) => (cur ? { ...cur, archived: res.archived, status: res.status } : cur));
      setItems((prev) =>
        prev.map((row) => (row.id === res.id ? { ...row, archived: res.archived, status: res.status } : row)),
      );
      setActionMsg(res.archived ? "Moved to Archived." : "Returned to Active conversations.");
      if ((filter === "active" && res.archived) || (filter === "archived" && !res.archived)) {
        setListTick((n) => n + 1);
      }
    } catch (e) {
      setActionMsg(e instanceof ApiError ? e.message : "Could not update conversation.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!detail || actionBusy) return;
    setActionBusy(true);
    setActionMsg(null);
    try {
      const deletedId = detail.id;
      await api.deleteConversationLog(deletedId);
      const remaining = items.filter((i) => i.id !== deletedId);
      setItems(remaining);
      setConfirmDelete(false);
      setDetail(null);
      if (typeof window !== "undefined" && window.innerWidth <= 860) {
        setSelectedId(null);
        setMobilePane("list");
      } else {
        setSelectedId(remaining[0]?.id ?? null);
      }
    } catch (e) {
      setActionMsg(e instanceof ApiError ? e.message : "Could not delete conversation.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleCopy = async (m: InboxMessage) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(m.content);
      } else {
        const ta = document.createElement("textarea");
        ta.value = m.content;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopiedId(m.id);
      setTimeout(() => setCopiedId((cur) => (cur === m.id ? null : cur)), 1500);
    } catch {
      setActionMsg("Could not copy message to clipboard.");
    }
  };

  const onThreadScroll = () => {
    const el = threadRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowJumpLatest(distanceFromBottom > 160);
  };

  const scrollToLatest = () => {
    const el = threadRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  };

  const unreadCount = useMemo(() => items.filter((i) => i.unread && !i.archived).length, [items]);
  const activeSummary = useMemo(() => items.find((i) => i.id === selectedId) ?? null, [items, selectedId]);

  const headerName = detail?.visitorLabel ?? activeSummary?.visitorLabel ?? "Conversation";
  const headerConsented = detail?.historyAvailable ?? activeSummary?.historyAvailable ?? false;
  const headerRef = detail?.visitorRef ?? activeSummary?.visitorRef ?? "";

  return (
    <section className={`inbox-shell ${mobilePane === "chat" ? "mobile-chat-open" : "mobile-list-open"}`} aria-label="Messages inbox">
      {/* ------------------------------------------------ Left panel: Conversation list */}
      <aside className="inbox-list-pane" aria-label="Conversation list">
        <div className="inbox-list-head">
          <div className="inbox-list-title-row">
            <div>
              <h1>Messages</h1>
              <p className="inbox-subtitle">
                {items.length} thread{items.length === 1 ? "" : "s"}
                {unreadCount > 0 ? ` · ${unreadCount} unread` : ""}
              </p>
            </div>
            <button
              type="button"
              className="btn ghost small"
              onClick={() => {
                setListTick((n) => n + 1);
                if (selectedId) setDetailTick((n) => n + 1);
              }}
              aria-label="Refresh conversations"
            >
              {listLoading ? "Syncing..." : "Refresh"}
            </button>
          </div>

          <div className="inbox-search-box">
            <SearchIcon size={15} />
            <input
              type="search"
              value={listQuery}
              onChange={(e) => setListQuery(e.target.value)}
              placeholder="Search name or visitor ID..."
              aria-label="Search conversations"
            />
            {listQuery && (
              <button type="button" className="inbox-clear-btn" onClick={() => setListQuery("")} aria-label="Clear search">
                ×
              </button>
            )}
          </div>

          <div className="inbox-filters" role="tablist" aria-label="Filter conversations">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={filter === f.id}
                className={`inbox-filter-pill ${filter === f.id ? "active" : ""}`}
                onClick={() => setFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="inbox-list-scroll" role="listbox" aria-label="Conversations">
          {listLoading && items.length === 0 ? (
            <div className="inbox-skeleton-list" aria-busy="true">
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="inbox-skeleton-row">
                  <div className="inbox-skel-avatar" />
                  <div className="inbox-skel-lines">
                    <div className="inbox-skel-line short" />
                    <div className="inbox-skel-line long" />
                  </div>
                </div>
              ))}
            </div>
          ) : listError ? (
            <div className="inbox-list-empty">
              <p className="notice bad">{listError}</p>
              <button type="button" className="btn small" onClick={() => setListTick((n) => n + 1)}>
                Retry
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="inbox-list-empty">
              <p className="inbox-empty-title">No conversations found</p>
              <p className="muted small">
                {listQuery
                  ? `Nothing matches "${listQuery}".`
                  : filter === "unread"
                    ? "Everything is caught up."
                    : filter === "archived"
                      ? "No archived conversations."
                      : "Conversations appear here once visitors chat with Boss."}
              </p>
            </div>
          ) : (
            items.map((item) => {
              const selected = item.id === selectedId;
              const initials = initialsFor(item.visitorLabel, item.historyAvailable);
              const tone = item.historyAvailable ? toneFor(item.visitorRef || item.id) : "avatar-tone-private";
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  className={`inbox-row ${selected ? "selected" : ""} ${item.unread ? "unread" : ""}`}
                  onClick={() => handleSelect(item.id)}
                >
                  <div className={`inbox-avatar ${tone}`} aria-hidden="true">
                    {item.historyAvailable ? initials : <LockIcon size={16} />}
                  </div>
                  <div className="inbox-row-body">
                    <div className="inbox-row-top">
                      <span className="inbox-row-name">
                        {item.visitorLabel}
                        {!item.consentGranted && <span className="inbox-mini-tag">Temporary</span>}
                        {item.archived && <span className="inbox-mini-tag">Archived</span>}
                      </span>
                      <span className="inbox-row-time">{fmtListTime(item.lastMessageAt || item.updatedAt)}</span>
                    </div>
                    <div className="inbox-row-bottom">
                      {item.historyAvailable ? (
                        <span className="inbox-row-preview">
                          {item.lastMessageRole === "assistant" && <strong>Boss: </strong>}
                          {item.lastMessagePreview || item.title || "Saved conversation"}
                        </span>
                      ) : (
                        <span className="inbox-row-preview private">History unavailable · temporary session</span>
                      )}
                      {item.unread && <span className="inbox-unread-dot" aria-label="Unread messages" />}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* ------------------------------------------------ Right panel: Active thread */}
      <section className="inbox-thread-pane" aria-label="Conversation view">
        {!selectedId ? (
          <div className="inbox-placeholder">
            <div className="inbox-placeholder-card">
              <span className="inbox-flower" aria-hidden="true">✿</span>
              <h2>Boss Inbox</h2>
              <p className="muted">
                Select any conversation on the left to read visitor chats — both saved and temporary sessions appear here.
              </p>
            </div>
          </div>
        ) : (
          <>
            <header className="inbox-thread-head">
              <div className="inbox-head-left">
                <button
                  type="button"
                  className="inbox-back-btn"
                  onClick={() => setMobilePane("list")}
                  aria-label="Back to conversations"
                >
                  <BackIcon />
                  <span>Chats</span>
                </button>
                <div
                  className={`inbox-avatar sm ${headerConsented ? toneFor(headerRef || selectedId) : "avatar-tone-private"}`}
                  aria-hidden="true"
                >
                  {headerConsented ? initialsFor(headerName, true) : <LockIcon size={15} />}
                </div>
                <div className="inbox-head-meta">
                  <div className="inbox-head-name-row">
                    <h2>{headerName}</h2>
                    {headerRef && headerRef !== headerName && <span className="inbox-ref-badge">{headerRef}</span>}
                    {detail && !detail.consentGranted && <span className="inbox-ref-badge">Temporary</span>}
                    {detail?.archived && <span className="inbox-ref-badge">Archived</span>}
                  </div>
                  <p className="inbox-head-sub">
                    {headerConsented ? (
                      <>
                        {detail?.consentGranted ? "Saved chat" : "Temporary chat"}
                        {detail?.totalMessages ? ` · ${detail.totalMessages} messages` : ""}
                        {detail?.provider ? ` · ${detail.provider}` : ""}
                      </>
                    ) : (
                      <>
                        Older session (no stored messages)
                        {detail?.turnCount ? ` · ${detail.turnCount} turn${detail.turnCount === 1 ? "" : "s"}` : ""}
                        {detail?.provider ? ` · ${detail.provider}` : ""}
                      </>
                    )}
                  </p>
                </div>
              </div>

              <div className="inbox-head-actions">
                {headerConsented && (
                  <button
                    type="button"
                    className={`btn ghost small ${searchOpen ? "is-on" : ""}`}
                    onClick={() => {
                      setSearchOpen((v) => !v);
                      if (searchOpen) setChatQuery("");
                    }}
                    aria-pressed={searchOpen}
                    title="Search inside conversation"
                  >
                    <SearchIcon size={14} /> Search
                  </button>
                )}
                {detail && (
                  <>
                    <button
                      type="button"
                      className="btn ghost small"
                      disabled={actionBusy}
                      onClick={handleToggleArchive}
                    >
                      {detail.archived ? "Unarchive" : "Archive"}
                    </button>
                    <button
                      type="button"
                      className="btn ghost small danger-text"
                      disabled={actionBusy}
                      onClick={() => setConfirmDelete((v) => !v)}
                    >
                      Delete
                    </button>
                  </>
                )}
              </div>
            </header>

            {searchOpen && headerConsented && (
              <div className="inbox-inchat-search">
                <SearchIcon size={14} />
                <input
                  type="search"
                  value={chatQuery}
                  onChange={(e) => setChatQuery(e.target.value)}
                  placeholder="Find text inside this conversation..."
                  aria-label="Search within conversation"
                  autoFocus
                />
                {chatQuery && (
                  <button type="button" className="btn ghost small" onClick={() => setChatQuery("")}>
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  className="btn ghost small"
                  onClick={() => {
                    setSearchOpen(false);
                    setChatQuery("");
                  }}
                >
                  Done
                </button>
              </div>
            )}

            {confirmDelete && detail && (
              <div className="inbox-confirm-bar" role="alert">
                <span>Remove this conversation entry from /me? This deletes stored inbox messages permanently.</span>
                <div className="row">
                  <button type="button" className="btn small" onClick={() => setConfirmDelete(false)} disabled={actionBusy}>
                    Cancel
                  </button>
                  <button type="button" className="btn primary small danger-btn" onClick={handleDelete} disabled={actionBusy}>
                    {actionBusy ? "Deleting..." : "Delete permanently"}
                  </button>
                </div>
              </div>
            )}

            {actionMsg && (
              <div className="inbox-toast" role="status">
                <span>{actionMsg}</span>
                <button type="button" className="linkish" onClick={() => setActionMsg(null)}>
                  Dismiss
                </button>
              </div>
            )}

            <div className="inbox-canvas" ref={threadRef} onScroll={onThreadScroll}>
              {detailLoading && !detail ? (
                <div className="inbox-thread-loading" aria-busy="true">
                  <div className="inbox-bubble-skel left" />
                  <div className="inbox-bubble-skel right" />
                  <div className="inbox-bubble-skel left short" />
                  <div className="inbox-bubble-skel right short" />
                </div>
              ) : detailError ? (
                <div className="inbox-thread-state">
                  <div className="inbox-state-card">
                    <p className="notice bad">{detailError}</p>
                    <button type="button" className="btn small" onClick={() => setDetailTick((n) => n + 1)}>
                      Retry
                    </button>
                  </div>
                </div>
              ) : detail && !detail.historyAvailable ? (
                <div className="inbox-thread-state">
                  <div className="inbox-privacy-card">
                    <div className="inbox-privacy-icon" aria-hidden="true">
                      <LockIcon size={22} />
                    </div>
                    <h3>Message history is unavailable</h3>
                    <p className="muted">
                      {detail.unavailableReason ||
                        "This visitor used a temporary session or did not consent to saving conversation history."}
                    </p>
                    <dl className="inbox-op-meta">
                      <div>
                        <dt>Session</dt>
                        <dd>{detail.visitorRef}</dd>
                      </div>
                      <div>
                        <dt>Turns</dt>
                        <dd>{detail.turnCount}</dd>
                      </div>
                      <div>
                        <dt>Engine</dt>
                        <dd>{detail.provider || "–"}</dd>
                      </div>
                      <div>
                        <dt>Last activity</dt>
                        <dd>{fmtWhen(detail.updatedAt)}</dd>
                      </div>
                    </dl>
                  </div>
                </div>
              ) : detail && detail.messages.length === 0 ? (
                <div className="inbox-thread-state">
                  <div className="inbox-state-card">
                    <p className="muted">
                      {debouncedChatQuery
                        ? `No messages matched "${debouncedChatQuery}".`
                        : "No stored messages in this conversation."}
                    </p>
                    {debouncedChatQuery && (
                      <button type="button" className="btn small" onClick={() => setChatQuery("")}>
                        Reset search
                      </button>
                    )}
                  </div>
                </div>
              ) : detail ? (
                <div className="inbox-messages">
                  {detail.hasMore && (
                    <div className="inbox-load-older">
                      <button type="button" className="btn small" onClick={loadOlder} disabled={olderLoading}>
                        {olderLoading ? "Loading earlier messages..." : "Load older messages"}
                      </button>
                    </div>
                  )}

                  {detail.messages.map((m, idx) => {
                    const prev = idx > 0 ? detail.messages[idx - 1] : null;
                    const showDate = !prev || localDayKey(prev.at) !== localDayKey(m.at);
                    const isVisitor = m.role === "user";
                    const senderLabel = isVisitor ? detail.visitorName || detail.visitorRef : "Boss";
                    return (
                      <div key={m.id} className="inbox-msg-group">
                        {showDate && (
                          <div className="inbox-date-sep" aria-label={fmtDateSeparator(m.at)}>
                            <span>{fmtDateSeparator(m.at)}</span>
                          </div>
                        )}
                        <div className={`inbox-msg-row ${isVisitor ? "incoming" : "outgoing"}`}>
                          <div className={`inbox-bubble ${isVisitor ? "incoming" : "outgoing"}`}>
                            <div className="inbox-bubble-top">
                              <span className="inbox-sender">
                                {senderLabel}
                                {!isVisitor && m.mode ? <span className="inbox-mode-tag">{m.mode}</span> : null}
                              </span>
                              <button
                                type="button"
                                className="inbox-copy-btn"
                                onClick={() => handleCopy(m)}
                                aria-label="Copy message"
                                title={copiedId === m.id ? "Copied" : "Copy message"}
                              >
                                <CopyIcon copied={copiedId === m.id} />
                                <span>{copiedId === m.id ? "Copied" : "Copy"}</span>
                              </button>
                            </div>
                            <div className="inbox-bubble-text">{renderHighlighted(m.content, debouncedChatQuery)}</div>
                            <div className="inbox-bubble-foot">
                              <time dateTime={m.at}>{fmtClock(m.at)}</time>
                              {!isVisitor && (
                                <span className="inbox-status-check" title="Reply delivered to visitor">
                                  ✓✓
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : null}

              {showJumpLatest && headerConsented && (
                <div className="inbox-jump-wrap">
                  <button type="button" className="inbox-jump-btn" onClick={scrollToLatest}>
                    ↓ Latest
                  </button>
                </div>
              )}
            </div>

            <footer className="inbox-thread-foot">
              <span>
                {headerConsented
                  ? `Read-only owner archive · Started ${fmtWhen(detail?.createdAt ?? activeSummary?.createdAt)}`
                  : "Privacy boundary enforced · Private temporary chat contents are never stored"}
              </span>
            </footer>
          </>
        )}
      </section>
    </section>
  );
}
