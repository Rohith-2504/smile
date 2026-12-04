import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { ApiError } from "../lib/api";
import { track } from "../lib/analytics";
import { markAsked, saveName, useProfile, wasAsked } from "../lib/profile";

/** First visit: Maverick asks what to call the visitor. Optional — "Skip" (or Esc) closes it for good. */
export function NamePrompt({ onSaved }: { onSaved?: (name: string) => void }) {
  const profile = useProfile();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // the booking desk asks for a name itself — never ask twice there
    if (!profile.loaded || profile.name || wasAsked() || location.pathname.startsWith("/book-rohith")) return;
    const t = setTimeout(() => setOpen(true), 900); // let the page settle first
    return () => clearTimeout(t);
  }, [profile.loaded, profile.name]);
  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    document.body.classList.add("no-scroll");
    return () => document.body.classList.remove("no-scroll");
  }, [open]);

  if (!open || typeof document === "undefined") return null;

  const skip = () => {
    markAsked();
    setOpen(false);
    track("name_prompt", { action: "skip" });
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const name = await saveName(value);
      setOpen(false);
      track("name_prompt", { action: "saved" });
      onSaved?.(name);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save that — please try again.");
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && skip()}>
      <form
        className="name-card card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="name-title"
        aria-describedby="name-note"
        onSubmit={submit}
        onKeyDown={(e) => e.key === "Escape" && skip()}
      >
        <p className="eyebrow">Hi! I'm Boss ✿</p>
        <h2 id="name-title" className="section-title">
          What should I call you?
        </h2>
        <label className="sr-only" htmlFor="name-input">
          Your name or nickname
        </label>
        <input
          id="name-input"
          ref={input}
          className="input"
          maxLength={40}
          autoComplete="given-name"
          placeholder="Your name or nickname"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-invalid={!!error}
          aria-errormessage={error ? "name-error" : undefined}
        />
        {error && (
          <p id="name-error" className="error small" role="alert">
            {error}
          </p>
        )}
        <div className="row">
          <button className="btn primary" type="submit" disabled={busy || !value.trim()}>
            {busy ? "Saving…" : "Save"}
          </button>
          <button className="btn ghost" type="button" onClick={skip}>
            Skip
          </button>
        </div>
        <p id="name-note" className="muted small">
          Optional. It's saved on Smile's server with a random ID (no account) so I can greet you, and the site owner — who runs Smile — can see the names
          people share. Change or remove yours anytime in Settings.
        </p>
      </form>
    </div>,
    document.body,
  );
}
