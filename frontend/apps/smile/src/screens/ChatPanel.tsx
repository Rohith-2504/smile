import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { z } from "zod";
import { detectIntent } from "@smile/character-engine";
import { useHasCharacter, useMave } from "../character/MaveProvider";
import { answering, react, thinking } from "../character/actions";
import { bunnyBrain } from "../character/bunnyBrain";
import { api, ApiError, streamChat, newSessionId, type Action, type ConversationSummary, type Mode, type PlanProposal, type Thought } from "../lib/api";
import { track } from "../lib/analytics";
import { reducedMotion, setPrefs, usePrefs } from "../lib/prefs";
import { loadProfile, saveName, useProfile } from "../lib/profile";
import { onLink } from "../lib/router";
import { Drawer } from "../ui/Chrome";
import { CollectionBrowser } from "../ui/CollectionBrowser";
import { Icon } from "../ui/Icon";
import { ThoughtCard } from "../ui/ThoughtCard";

const ChatMessageInputSchema = z
  .string()
  .trim()
  .min(1, "Type a message first.")
  .max(2000, "Please keep your message under 2,000 characters.");

interface Bubble {
  id: number;
  role: "user" | "assistant";
  content: string;
  at: number;
  kind?: "support" | "error";
  streaming?: boolean;
  thought?: Thought | null;
  plan?: PlanProposal | null;
  planStatus?: "draft" | "editing" | "sending" | "sent" | "error" | "cancelled";
  planError?: string;
  notify?: { question: string } | null;
  notifyStatus?: "offer" | "sending" | "sent" | "error" | "dismissed";
  notifyMsg?: string;
}

// session context lives in this tab: switching tabs or pages keeps the conversation
const session = { id: newSessionId(), bubbles: [] as Bubble[], nextId: 1, conversationId: null as string | null };
const MODES: { id: "auto" | Mode; label: string; hint: string }[] = [
  { id: "auto", label: "Auto", hint: "He picks from the conversation" },
  { id: "goofy", label: "Goofy", hint: "Jokes, silly questions, songs" },
  { id: "caring", label: "Caring", hint: "Calm, listening, gentle" },
  { id: "mischievous", label: "Mischievous", hint: "Teasing, comebacks, banter" },
  { id: "chill", label: "Chill", hint: "Relaxed, brief, low-pressure" },
];
const STARTERS = ["Hi Boss!", "Tell me something silly", "Give me a little thought for today", "Can you dance?", "Who are you, really?"];
const QUICK_ACTIONS = [
  { label: "Just talk", prompt: "Heyy, let's just chat casually." },
  { label: "Make me laugh", prompt: "Tell me something funny or roast me gently 😂" },
  { label: "Distract me", prompt: "Distract me for a minute — suggest something random!" },
  { label: "I need advice", prompt: "I need a little honest advice." },
  { label: "Just listen", prompt: "I just want to tell someone something without advice mode." },
  { label: "Surprise me", prompt: "Surprise me with something fun!" },
];
const ACTION_CLIPS: Record<Action, string[]> = {
  dance: ["dance_mocap_cool", "dance_mocap_freestyle", "dance_mocap_neutral", "dance_groove", "dance_happy", "dance_goofy", "dance_sway", "dance_shoulder", "dance_cute"],
  sing: ["sing_gesture", "sing_idle", "sing_mic"],
  celebrate: ["mocap_cheer", "celebrate"],
  wave: ["mocap_wave", "greet_wave"],
  think: ["mocap_think", "think_glance"],
};

export function currentMood(): string | null {
  try {
    return sessionStorage.getItem("smile.mood");
  } catch {
    return null;
  }
}

const time = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export function ChatPanel({ disabledClips }: { disabledClips: string[] }) {
  const { instance, controller } = useMave();
  const hasChar = useHasCharacter();
  const starters = hasChar ? STARTERS : STARTERS.map((x) => (x === "Can you dance?" ? "Tell me a joke" : x));
  const prefs = usePrefs();
  const profile = useProfile();
  const [nameDraft, setNameDraft] = useState("");
  const [nameBusy, setNameBusy] = useState(false);
  const [nameError, setNameError] = useState("");
  const [bubbles, setBubbles] = useState<Bubble[]>(session.bubbles);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState<boolean | null>(null);
  const [memoryOn, setMemoryOn] = useState(false);
  const [historyOn, setHistoryOn] = useState(false);
  const [mode, setMode] = useState<Mode | null>(null);
  const [mood, setMood] = useState<string | null>(currentMood);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [showJump, setShowJump] = useState(false);
  const [saved, setSaved] = useState<ConversationSummary[]>([]);
  const [copied, setCopied] = useState<number | null>(null);
  const [speakingId, setSpeakingId] = useState<number | null>(null);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [replySuggestions, setReplySuggestions] = useState<string[]>([]);
  const [archiveToken] = useState<string | null>(() => {
    try {
      return new URLSearchParams(window.location.search).get("archive_key");
    } catch {
      return null;
    }
  });
  const [archiveInfo, setArchiveInfo] = useState<{
    available: boolean;
    sourceLabel?: string;
    dateRange?: string;
    visitorNotice?: string;
    consented?: boolean;
  } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const nearBottomRef = useRef(true);
  const optionsMenuRef = useRef<HTMLDivElement>(null);
  const typingTimer = useRef<number>();
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!optionsOpen) return;
    const onDown = (e: MouseEvent) => {
      if (optionsMenuRef.current && !optionsMenuRef.current.contains(e.target as Node)) {
        setOptionsOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOptionsOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [optionsOpen]);

  useEffect(() => {
    track("chat_opened");
    api.health().then((h) => setOffline(h.offline)).catch(() => setOffline(null));
    api.consent().then((c) => { setMemoryOn(c.memory); setHistoryOn(c.history); }).catch(() => undefined);
    if (archiveToken) {
      api.archiveConsent(archiveToken).then(setArchiveInfo).catch(() => undefined);
    }
    return () => {
      abort.current?.abort();
      controller?.listen(false);
    };
  }, [controller, archiveToken]);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const onResize = () => {
      if (nearBottomRef.current && listRef.current) {
        listRef.current.scrollTo({ top: listRef.current.scrollHeight });
      }
    };
    vv.addEventListener("resize", onResize);
    return () => vv.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    session.bubbles = bubbles;
    const el = listRef.current;
    if (!el) return;
    if (nearBottomRef.current) {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      setShowJump(false);
    } else if (bubbles.length > 0) {
      setShowJump(true);
    }
  }, [bubbles]);

  // Auto-grow composer textarea cleanly
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 116)}px`;
  }, [text]);

  const update = (id: number, patch: Partial<Bubble>) => setBubbles((bs) => bs.map((b) => (b.id === id ? { ...b, ...patch } : b)));

  const act = useCallback(
    (a: Action | null) => {
      if (!a || !controller || instance?.moment) return;
      const options = ACTION_CLIPS[a].filter((c) => !disabledClips.includes(c) && controller.resolveClip(c));
      if (options.length) controller.playAnimation(options[Math.floor(Math.random() * options.length)], { forMs: a === "dance" || a === "sing" ? 9000 : 0 });
    },
    [controller, instance, disabledClips],
  );

  const send = async (content: string, history?: Bubble[]) => {
    if (busy) return;
    const check = ChatMessageInputSchema.safeParse(content);
    if (!check.success) {
      setComposerError(check.error.issues[0]?.message ?? "Please type a valid message.");
      return;
    }
    const msg = check.data;
    setComposerError(null);
    nearBottomRef.current = true;
    const base = (history ?? bubbles).filter((b) => !b.kind);
    const userB: Bubble = { id: session.nextId++, role: "user", content: msg, at: Date.now() };
    const replyB: Bubble = { id: session.nextId++, role: "assistant", content: "", at: Date.now(), streaming: true };
    setBubbles([...(history ?? bubbles), userB, replyB]);
    setText("");
    setBusy(true);
    track("message_sent");

    // conversation moments (laptop/armchair/headphones…) appear only when the topic needs them
    const intent = detectIntent(msg, instance?.manifest.moments ?? []);
    bunnyBrain().sent(msg);
    if (instance && (intent.kind === "moment" || intent.kind === "end")) instance.reactToMessage(msg);
    else thinking(instance);

    const ctrl = new AbortController();
    abort.current = ctrl;
    let reply = "";
    let started = false;
    await streamChat(
      {
        sessionId: session.id,
        messages: [...base, userB].map(({ role, content }) => ({ role, content })),
        useMemory: memoryOn,
        mood,
        mode: prefs.chatMode,
        conversationId: session.conversationId,
        saveHistory: historyOn,
        archiveToken: archiveInfo?.consented ? archiveToken : null,
      },
      {
        onMeta: (m) => {
          setOffline(m.offline);
          setMode(m.mode);
          if (m.conversationId) session.conversationId = m.conversationId;
        },
        onSupport: (s) =>
          setBubbles((bs) => {
            const i = bs.findIndex((b) => b.id === replyB.id);
            const sup: Bubble = { id: session.nextId++, role: "assistant", content: s.text, kind: "support", at: Date.now() };
            return [...bs.slice(0, i), sup, ...bs.slice(i)];
          }),
        onDelta: (t) => {
          if (!started) {
            started = true;
            answering(instance);
          }
          bunnyBrain().delta();
          reply += t;
          update(replyB.id, { content: reply });
        },
        onDone: (d) => {
          update(replyB.id, {
            streaming: false,
            thought: d.thought,
            plan: d.plan ?? null,
            planStatus: d.plan ? "draft" : undefined,
            notify: d.notify ?? null,
            notifyStatus: d.notify ? "offer" : undefined,
          });
          if (d.suggestions?.length) setReplySuggestions(d.suggestions.slice(0, 3));
          const voice = prefs.voiceReplies && prefs.sound;
          // the bunny's face for this reply (validated by the server, never the same twice in a row)
          const brain = bunnyBrain();
          const face = brain.done(d);
          if (d.action && !voice) act(d.action);
          else if (brain.currentSettings.chatReactions) react(instance, d.reaction, voice, face !== null);
          if (!d.action && d.mode && !voice) controller?.setCharacterMode(d.mode === "chill" ? "caring" : d.mode);
          if (voice && instance && reply) {
            setSpeakingId(replyB.id);
            instance.speak(reply);
          }
        },
        onError: (e) => {
          setBubbles((bs) => bs.map((b) => (b.id === replyB.id ? { ...b, content: e.message, kind: "error", streaming: false } : b)));
          if (instance && !instance.moment) bunnyBrain().error();
        },
      },
      ctrl.signal,
    );
    if (ctrl.signal.aborted) update(replyB.id, { streaming: false, content: reply || "(stopped)" });
    setBusy(false);
    abort.current = null;
  };

  const stop = () => {
    abort.current?.abort();
    instance?.audio.stop();
    track("chat_stopped");
  };
  const retry = () => {
    const lastUser = [...bubbles].reverse().find((b) => b.role === "user" && !b.kind);
    if (!lastUser) return;
    track("chat_retried");
    void send(lastUser.content, bubbles.slice(0, bubbles.findIndex((b) => b.id === lastUser.id)));
  };
  const fresh = () => {
    stop();
    setBubbles([]);
    session.id = newSessionId();
    session.conversationId = null;
    track("chat_cleared");
  };
  const copy = async (b: Bubble) => {
    try {
      await navigator.clipboard.writeText(b.content);
      setCopied(b.id);
      window.setTimeout(() => setCopied(null), 1500);
    } catch {
      /* clipboard blocked */
    }
  };
  useEffect(() => {
    void loadProfile();
  }, []);

  const needsName = profile.loaded && !profile.name;

  const submitCompulsoryName = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = nameDraft.trim();
    if (!cleaned || nameBusy) {
      if (!cleaned) setNameError("Please enter your name to start chatting.");
      return;
    }
    setNameBusy(true);
    setNameError("");
    try {
      await saveName(cleaned);
      setNameDraft("");
    } catch (err) {
      setNameError(err instanceof ApiError ? err.message : "Couldn't save your name — please try again.");
    } finally {
      setNameBusy(false);
    }
  };

  const toggleSpeak = (b: Bubble) => {
    if (!b.content) return;
    if (speakingId === b.id) {
      instance?.audio.stop();
      if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    if (!prefs.sound) setPrefs({ sound: true });
    setSpeakingId(b.id);
    if (instance) {
      instance.audio.setMuted(false);
      const ok = instance.speak(b.content);
      if (ok) return;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(b.content);
      u.onend = () => setSpeakingId((cur) => (cur === b.id ? null : cur));
      u.onerror = () => setSpeakingId((cur) => (cur === b.id ? null : cur));
      window.speechSynthesis.speak(u);
    }
  };

  const openHistory = async () => {
    setHistoryOpen(true);
    const r = await api.conversations().catch(() => ({ enabled: false, items: [] }));
    setSaved(r.items);
  };
  const reopen = async (id: string) => {
    const c = await api.conversation(id).catch(() => null);
    if (!c) return;
    stop();
    session.conversationId = c.id;
    setBubbles(c.messages.map((m) => ({ id: session.nextId++, role: m.role, content: m.content, at: Date.parse(m.at) })));
    setHistoryOpen(false);
  };
  const onType = (v: string) => {
    setText(v);
    controller?.listen(true);
    bunnyBrain().typing();
    window.clearTimeout(typingTimer.current);
    typingTimer.current = window.setTimeout(() => controller?.listen(false), 4000);
  };
  const clearMood = () => {
    try {
      sessionStorage.removeItem("smile.mood");
    } catch {
      /* ignore */
    }
    setMood(null);
  };
  const [startersOpen, setStartersOpen] = useState(false);

  const last = bubbles[bubbles.length - 1];
  const contextualQuick =
    mode === "caring"
      ? [QUICK_ACTIONS[3], QUICK_ACTIONS[4], QUICK_ACTIONS[0], QUICK_ACTIONS[5]]
      : mode === "mischievous"
        ? [QUICK_ACTIONS[1], QUICK_ACTIONS[2], QUICK_ACTIONS[5], QUICK_ACTIONS[0]]
        : QUICK_ACTIONS;

  return (
    <div className="chat">
      <div className="chat-header">
        <div className="chat-header-id">
          <div className="studio-avatar" aria-hidden="true">
            <Icon name="smile" size={19} />
          </div>
          <div>
            <div className="chat-header-title">Chat with Boss</div>
            <div className="chat-header-status">
              <span className={`status-dot${offline ? " warn" : ""}`} />
              <span>{offline === null ? "Connecting…" : offline ? "Offline · Fallback" : "Online"}</span>
              {mode && <span className="chat-mode-tag">· {mode}</span>}
            </div>
          </div>
        </div>
        <div className="chat-header-actions" ref={optionsMenuRef}>
          <button type="button" className="icon-btn" onClick={fresh} disabled={!bubbles.length} title="Clear & start new chat" aria-label="Start a new chat">
            <Icon name="edit" size={16} />
          </button>
          <button
            type="button"
            className={`icon-btn${optionsOpen ? " on" : ""}`}
            onClick={() => setOptionsOpen((o) => !o)}
            aria-expanded={optionsOpen}
            aria-haspopup="dialog"
            aria-label="Chat options"
            title="Chat options"
          >
            <Icon name="gear" size={17} />
          </button>
          {optionsOpen && (
            <div className="chat-options-popover" role="dialog" aria-label="Chat options">
              <div className="chat-opt-group">
                <span className="chat-opt-label">Personality</span>
                <div className="chips tight" role="radiogroup" aria-label="Personality mode">
                  {MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      role="radio"
                      aria-checked={prefs.chatMode === m.id}
                      className={prefs.chatMode === m.id ? "chip on" : "chip"}
                      title={m.hint}
                      onClick={() => {
                        setPrefs({ chatMode: m.id });
                        track("mode_selected", { mode: m.id });
                      }}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
              <label className="toggle small">
                <input
                  type="checkbox"
                  checked={prefs.voiceReplies}
                  onChange={(e) => setPrefs({ voiceReplies: e.target.checked, sound: e.target.checked ? true : prefs.sound })}
                />
                Read replies aloud
              </label>
              <div className="chat-opt-links">
                <button
                  type="button"
                  className="btn small ghost"
                  onClick={() => {
                    setOptionsOpen(false);
                    setStartersOpen(true);
                  }}
                >
                  <Icon name="chat" size={14} /> Browse 165 conversation starters
                </button>
                {historyOn && (
                  <button
                    type="button"
                    className="btn small ghost"
                    onClick={() => {
                      setOptionsOpen(false);
                      void openHistory();
                    }}
                  >
                    <Icon name="history" size={14} /> Saved chats
                  </button>
                )}
                {mood && (
                  <button type="button" className="btn small ghost" onClick={clearMood}>
                    Mood: {mood} ×
                  </button>
                )}
                <a
                  href="/settings#chat"
                  className="muted small"
                  onClick={(e) => {
                    setOptionsOpen(false);
                    onLink(e, "/settings#chat");
                  }}
                >
                  {historyOn ? "Saved with consent" : memoryOn ? "Session-only · memory on" : "Session-only (not saved)"} ↗
                </a>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="chat-privacy-bar" role="status" aria-label="Chat storage status">
        <span className="chat-privacy-pill">
          <Icon name={historyOn ? "checks" : "info"} size={13} />
          <span>{historyOn ? "Saved with consent" : memoryOn ? "Session-only · memories active" : "Session-only · not saved"}</span>
        </span>
        <a href="/settings#chat" className="chat-privacy-link" onClick={(e) => onLink(e, "/settings#chat")}>
          Privacy
        </a>
      </div>

      <div
        className="messages"
        ref={listRef}
        aria-live="polite"
        aria-relevant="additions"
        onScroll={() => {
          const el = listRef.current;
          if (!el) return;
          const near = el.scrollHeight - el.scrollTop - el.clientHeight < 84;
          nearBottomRef.current = near;
          if (near) setShowJump(false);
        }}
      >
        {archiveInfo?.available && archiveToken && (
          <div className="callout" style={{ marginBottom: 10 }}>
            <strong>Optional shared context ({archiveInfo.sourceLabel}{archiveInfo.dateRange ? ` · ${archiveInfo.dateRange}` : ""})</strong>
            <p className="muted small" style={{ margin: "4px 0 8px" }}>
              {archiveInfo.visitorNotice}
            </p>
            <div className="row tight" style={{ gap: 8 }}>
              <button
                type="button"
                className={`btn small ${archiveInfo.consented ? "primary" : ""}`}
                onClick={() => api.setArchiveConsent(archiveToken, true).then(setArchiveInfo).catch(() => undefined)}
              >
                {archiveInfo.consented ? "Enabled for me ✓" : "Allow curated context"}
              </button>
              <button
                type="button"
                className="btn small ghost"
                onClick={() => api.setArchiveConsent(archiveToken, false).then(setArchiveInfo).catch(() => undefined)}
              >
                {archiveInfo.consented ? "Withdraw consent" : "Decline · keep public only"}
              </button>
            </div>
          </div>
        )}
        {bubbles.length === 0 && !needsName && (
          <div className="chat-empty">
            <p className="serif">Say hi to Boss</p>
            <p className="muted small">
              {historyOn
                ? "Saved with consent — your history and approved inbox sharing are enabled."
                : memoryOn
                  ? "Session-only chat · Saved memories active."
                  : "Session-only (not saved) — stays in this browser tab only."}
            </p>
            <div className="chips center">
              {starters.slice(0, 4).map((s) => (
                <button key={s} type="button" className="chip" onClick={() => void send(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {needsName && (
          <form className="chat-empty card" onSubmit={submitCompulsoryName} style={{ maxWidth: 360, margin: "18px auto", textAlign: "left" }}>
            <p className="eyebrow">Before we chat</p>
            <p className="serif" style={{ margin: "2px 0 6px" }}>What should I call you?</p>
            <p className="muted small" style={{ margin: "0 0 12px" }}>
              Please share your name or nickname to start chatting with Boss.
            </p>
            <div className="row">
              <label className="sr-only" htmlFor="chat-name-gate">
                Your name or nickname
              </label>
              <input
                id="chat-name-gate"
                className="input grow"
                required
                maxLength={40}
                autoComplete="given-name"
                placeholder="Your name or nickname"
                value={nameDraft}
                onChange={(e) => {
                  setNameDraft(e.target.value);
                  if (nameError) setNameError("");
                }}
              />
              <button className="btn primary small" type="submit" disabled={nameBusy || !nameDraft.trim()}>
                {nameBusy ? "Saving…" : "Continue"}
              </button>
            </div>
            {nameError && (
              <p className="error small" role="alert" style={{ marginTop: 8 }}>
                {nameError}
              </p>
            )}
          </form>
        )}
        {bubbles.length > 0 && (
          <div className="chat-date-divider" aria-hidden="true">
            <span>Today</span>
          </div>
        )}
        {bubbles.map((b) => {
          const intro = b.thought && b.content.includes(b.thought.text) ? b.content.split(b.thought.text)[0].trim() : null;
          const isReduced = reducedMotion(prefs);
          return (
            <motion.div
              key={b.id}
              className={`msg ${b.role} ${b.kind ?? ""}`}
              initial={isReduced ? false : { opacity: 0, y: 8, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: isReduced ? 0 : 0.16, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="msg-body">
                {b.kind === "error" ? (
                  <div className="msg-error-card" role="alert">
                    <div className="msg-error-head">
                      <Icon name="warn" size={15} />
                      <span>{b.content}</span>
                    </div>
                    <div className="row tight">
                      <button type="button" className="btn small soft" onClick={retry} disabled={busy}>
                        <Icon name="retry" size={14} /> Retry
                      </button>
                      <button
                        type="button"
                        className="btn small ghost"
                        onClick={() => setBubbles((bs) => bs.filter((x) => x.id !== b.id))}
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                ) : b.thought ? (
                  <>
                    {intro && <p>{intro}</p>}
                    <ThoughtCard t={b.thought} size="sm" />
                  </>
                ) : (
                  b.content || (b.streaming ? <Typing /> : null)
                )}
                {b.notify && b.notifyStatus !== "dismissed" && (
                  <NotifyCard
                    status={b.notifyStatus ?? "offer"}
                    message={b.notifyMsg}
                    onNo={() => update(b.id, { notifyStatus: "dismissed" })}
                    onNotify={async () => {
                      update(b.id, { notifyStatus: "sending", notifyMsg: undefined });
                      try {
                        const recent = session.bubbles.filter((x) => x.role === "user" && x.content).map((x) => x.content).slice(-4);
                        const r = await api.notifyBoss({ sessionId: session.id, question: b.notify!.question, recent });
                        update(b.id, { notifyStatus: "sent", notifyMsg: r.message });
                      } catch (err) {
                        update(b.id, { notifyStatus: "error", notifyMsg: err instanceof Error ? err.message : "Couldn't send it. Please try again." });
                      }
                    }}
                  />
                )}
                {b.plan && b.planStatus !== "cancelled" && (
                  <PlanCard
                    plan={b.plan}
                    status={b.planStatus ?? "draft"}
                    error={b.planError}
                    onUpdate={(next) => update(b.id, { plan: next })}
                    onEdit={() => update(b.id, { planStatus: b.planStatus === "editing" ? "draft" : "editing" })}
                    onCancel={() => update(b.id, { planStatus: "cancelled" })}
                    onNotify={async (p) => {
                      update(b.id, { planStatus: "sending", planError: undefined });
                      try {
                        await api.createPlan({ sessionId: session.id, ...p, confirmed: true });
                        update(b.id, { planStatus: "sent" });
                      } catch (err) {
                        update(b.id, { planStatus: "error", planError: err instanceof Error ? err.message : "Could not send plan." });
                      }
                    }}
                  />
                )}
              </div>
              <div className="msg-meta ui-num">
                <time dateTime={new Date(b.at).toISOString()}>{time(b.at)}</time>
                {b.role === "user" && (
                  <span className="msg-delivery" aria-label={historyOn ? "Saved" : "Delivered in tab"}>
                    <Icon name={historyOn ? "checks" : "check"} size={12} />
                  </span>
                )}
                {b.role === "assistant" && !b.streaming && b.content && b.kind !== "error" && (
                  <>
                    <button
                      type="button"
                      className={`msg-act${speakingId === b.id ? " on" : ""}`}
                      onClick={() => toggleSpeak(b)}
                      aria-label={speakingId === b.id ? "Stop reading aloud" : "Read reply aloud"}
                      aria-pressed={speakingId === b.id}
                      title={speakingId === b.id ? "Stop voice" : "Read aloud"}
                    >
                      <Icon name={speakingId === b.id ? "stop" : "soundOn"} size={14} />
                    </button>
                    <button type="button" className="msg-act" onClick={() => void copy(b)} aria-label="Copy message" title="Copy">
                      <Icon name={copied === b.id ? "check" : "copy"} size={14} />
                    </button>
                  </>
                )}
              </div>
            </motion.div>
          );
        })}
      </div>

      {showJump && (
        <button
          type="button"
          className="chat-jump-btn"
          onClick={() => {
            nearBottomRef.current = true;
            setShowJump(false);
            listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
          }}
        >
          ↓ Latest messages
        </button>
      )}

      {last?.kind === "error" && !busy && (
        <button type="button" className="btn small retry" onClick={retry}>
          <Icon name="retry" size={15} /> Retry message
        </button>
      )}

      {!busy && !needsName && (
        <div className="chat-suggestions" role="region" aria-label="Suggested prompts">
          {(replySuggestions.length
            ? [
                ...replySuggestions.map((s) => ({ label: s, prompt: s })),
                ...contextualQuick.slice(0, 3),
              ]
            : contextualQuick
          ).map((qa) => (
            <button key={qa.label} type="button" className="chip" onClick={() => void send(qa.prompt)}>
              {qa.label}
            </button>
          ))}
          <button
            type="button"
            className="chip"
            title="Pick from 165 conversation starters"
            onClick={async () => {
              const r = await api.libraryRandom("conversation_starters", { count: 1 }).catch(() => null);
              if (r?.item) void send(r.item.body);
              else setStartersOpen(true);
            }}
          >
            <Icon name="shuffle" size={13} /> Surprise prompt
          </button>
        </div>
      )}

      {composerError && (
        <p className="chat-composer-error" role="alert">
          {composerError}
        </p>
      )}

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          if (needsName) {
            setComposerError("Please enter your name above first.");
            return;
          }
          void send(text);
        }}
      >
        <label className="sr-only" htmlFor="chat-input">
          Message Boss
        </label>
        <textarea
          id="chat-input"
          ref={inputRef}
          value={text}
          disabled={needsName}
          rows={1}
          maxLength={2000}
          placeholder={needsName ? "Enter your name above to start chatting…" : "Message Boss…"}
          onChange={(e) => {
            if (composerError) setComposerError(null);
            onType(e.target.value);
          }}
          onFocus={() => {
            if (nearBottomRef.current && listRef.current) {
              requestAnimationFrame(() => listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" }));
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send(text);
            }
          }}
        />
        <VoiceInput onText={(t) => setText((x) => (x ? x + " " : "") + t)} />
        {busy ? (
          <button type="button" className="icon-btn send" onClick={stop} aria-label="Stop reply">
            <Icon name="stop" size={18} />
          </button>
        ) : (
          <button type="submit" className="icon-btn send" disabled={!text.trim()} aria-label="Send message">
            <Icon name="send" size={18} />
          </button>
        )}
      </form>

      <Drawer open={historyOpen} title="Saved conversations" onClose={() => setHistoryOpen(false)}>
        {saved.length === 0 ? (
          <p className="muted">Nothing saved yet.</p>
        ) : (
          <ul className="list">
            {saved.map((c) => (
              <li key={c.id} className="item">
                <button className="linkish grow" onClick={() => void reopen(c.id)}>
                  <b>{c.title || "Untitled chat"}</b>
                  <span className="muted small block">
                    {new Date(c.updatedAt).toLocaleString()} · {c.messages} messages
                  </span>
                </button>
                <button
                  className="icon-btn"
                  aria-label={`Delete “${c.title}”`}
                  onClick={async () => {
                    await api.deleteConversation(c.id).catch(() => undefined);
                    if (session.conversationId === c.id) session.conversationId = null;
                    setSaved((s) => s.filter((x) => x.id !== c.id));
                  }}
                >
                  <Icon name="trash" size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Drawer>

      <Drawer open={startersOpen} title="Conversation Starters (165)" onClose={() => setStartersOpen(false)}>
        <CollectionBrowser
          collection="conversation_starters"
          subtitle="Tap any starter to send it directly to Boss."
          actionLabel="Ask Boss"
          initialLimit={8}
          onAction={(item) => {
            setStartersOpen(false);
            void send(item.body);
          }}
        />
      </Drawer>
    </div>
  );
}

type SpeechRecognitionCtor = new () => {
  lang: string;
  interimResults: boolean;
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onend: () => void;
  onerror: () => void;
  start: () => void;
  stop: () => void;
};

/** Optional voice input (the browser's own speech-to-text; nothing is stored by Smile). */
function VoiceInput({ onText }: { onText: (t: string) => void }) {
  const w = window as unknown as { SpeechRecognition?: SpeechRecognitionCtor; webkitSpeechRecognition?: SpeechRecognitionCtor };
  const SR = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  const [rec, setRec] = useState(false);
  const ref = useRef<InstanceType<SpeechRecognitionCtor> | null>(null);
  if (!SR) return null;
  const toggle = () => {
    if (rec) return ref.current?.stop();
    const r = new SR();
    r.lang = "en-IN";
    r.interimResults = false;
    r.onresult = (e) => onText(e.results[0][0].transcript);
    r.onend = () => setRec(false);
    r.onerror = () => setRec(false);
    ref.current = r;
    setRec(true);
    track("voice_input_used");
    r.start();
  };
  return (
    <button type="button" className={rec ? "icon-btn rec" : "icon-btn"} onClick={toggle} aria-pressed={rec} aria-label={rec ? "Stop voice input" : "Speak instead of typing"}>
      <Icon name="mic" size={18} />
    </button>
  );
}


/** "Typing…" dots; after a few seconds without words, say so — the AI service is sometimes slow to start. */
function PlanCard({
  plan,
  status,
  error,
  onUpdate,
  onEdit,
  onCancel,
  onNotify,
}: {
  plan: PlanProposal;
  status: "draft" | "editing" | "sending" | "sent" | "error";
  error?: string;
  onUpdate: (p: PlanProposal) => void;
  onEdit: () => void;
  onCancel: () => void;
  onNotify: (p: PlanProposal) => void;
}) {
  return (
    <div style={{ marginTop: 10, padding: 12, borderRadius: 12, border: "1px solid var(--border, rgba(0,0,0,0.12))", background: "rgba(255,255,255,0.55)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <strong>{plan.title}</strong>
        <span className="pill soft">{status === "sent" ? "Sent to Boss ✓" : "Awaiting confirmation"}</span>
      </div>
      {status === "editing" ? (
        <div style={{ display: "grid", gap: 6, marginBottom: 8 }}>
          <input value={plan.title} onChange={(e) => onUpdate({ ...plan, title: e.target.value })} placeholder="Plan title" />
          <input value={plan.activity} onChange={(e) => onUpdate({ ...plan, activity: e.target.value })} placeholder="Activity" />
          <input value={plan.proposedDate ?? ""} onChange={(e) => onUpdate({ ...plan, proposedDate: e.target.value })} placeholder="Proposed date" />
          <input value={plan.proposedTime ?? ""} onChange={(e) => onUpdate({ ...plan, proposedTime: e.target.value })} placeholder="Proposed time" />
          <input value={plan.location ?? ""} onChange={(e) => onUpdate({ ...plan, location: e.target.value })} placeholder="Location (optional)" />
          <input value={plan.notes ?? ""} onChange={(e) => onUpdate({ ...plan, notes: e.target.value })} placeholder="Notes (optional)" />
        </div>
      ) : (
        <div className="small" style={{ display: "grid", gap: 2, marginBottom: 8 }}>
          <div>Activity: {plan.activity}</div>
          {plan.proposedDate && <div>Date: {plan.proposedDate}</div>}
          {plan.proposedTime && <div>Time: {plan.proposedTime}</div>}
          {plan.location && <div>Location: {plan.location}</div>}
          {plan.notes && <div>Notes: {plan.notes}</div>}
        </div>
      )}
      {status !== "sent" && (
        <p className="muted small" style={{ margin: "4px 0 8px" }}>
          This will share the plan details you see here with Boss.
        </p>
      )}
      {error && <p className="small" style={{ color: "crimson", margin: "4px 0 8px" }}>{error}</p>}
      {status !== "sent" && (
        <div className="row tight" style={{ flexWrap: "wrap", gap: 6 }}>
          <button type="button" className="btn small" disabled={status === "sending"} onClick={() => onNotify(plan)}>
            {status === "sending" ? "Sending…" : status === "error" ? "Retry notify Boss" : "Notify Boss about this plan"}
          </button>
          <button type="button" className="btn small ghost" onClick={onEdit}>
            {status === "editing" ? "Done editing" : "Edit plan"}
          </button>
          <button type="button" className="btn small ghost" onClick={onCancel}>
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}

function Typing() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(t);
  }, []);
  return (
    <span className="typing" role="status" aria-label={slow ? "Boss is taking a moment" : "Boss is typing"}>
      <span className="dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      {slow && <span className="muted small">Taking a moment — the AI is busy, hang on…</span>}
    </span>
  );
}

/** "Should I let the Boss know?" — one tap emails the owner (people on the Book the Boss list only; the server checks). */
function NotifyCard({
  status,
  message,
  onNotify,
  onNo,
}: {
  status: "offer" | "sending" | "sent" | "error" | "dismissed";
  message?: string;
  onNotify: () => void;
  onNo: () => void;
}) {
  return (
    <div className="notify-card" role="group" aria-label="Notify Boss">
      {status === "sent" ? (
        <p className="small" role="status" style={{ margin: 0 }}>
          ✓ {message ?? "Sent to Boss."}
        </p>
      ) : (
        <>
          <p className="small" style={{ margin: "0 0 8px" }}>
            💌 Want me to let Boss know? I&apos;ll email your message right away.
          </p>
          {status === "error" && message && (
            <p className="small" role="alert" style={{ color: "crimson", margin: "0 0 8px" }}>
              {message}
            </p>
          )}
          <div className="row tight" style={{ flexWrap: "wrap", gap: 6 }}>
            <button type="button" className="btn small primary" disabled={status === "sending"} onClick={onNotify}>
              {status === "sending" ? "Sending…" : status === "error" ? "Try again" : "Yes, notify Boss"}
            </button>
            <button type="button" className="btn small ghost" disabled={status === "sending"} onClick={onNo}>
              No, it&apos;s fine
            </button>
          </div>
        </>
      )}
    </div>
  );
}
