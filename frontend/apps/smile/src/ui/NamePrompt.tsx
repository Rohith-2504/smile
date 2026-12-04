import { useEffect, useState, type FormEvent } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { AnimatePresence, motion } from "motion/react";
import { z } from "zod";
import { ApiError } from "../lib/api";
import { track } from "../lib/analytics";
import { reducedMotion, usePrefs } from "../lib/prefs";
import { markAsked, saveName, useProfile, wasAsked } from "../lib/profile";

const nameSchema = z
  .string()
  .trim()
  .min(1, "Please enter a name or nickname.")
  .max(40, "Please keep your name under 40 characters.");

/** First visit: Boss asks what to call the visitor. Optional — "Skip" (or Esc) closes it for good. */
export function NamePrompt({ onSaved }: { onSaved?: (name: string) => void }) {
  const profile = useProfile();
  const prefs = usePrefs();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    // the booking desk asks for a name itself — never ask twice there
    if (!profile.loaded || profile.name || wasAsked() || location.pathname.startsWith("/book-rohith")) return;
    const t = setTimeout(() => setOpen(true), 900);
    return () => clearTimeout(t);
  }, [profile.loaded, profile.name]);

  const skip = () => {
    markAsked();
    setOpen(false);
    track("name_prompt", { action: "skip" });
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const parsed = nameSchema.safeParse(value);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please enter a valid name.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const name = await saveName(parsed.data);
      setOpen(false);
      track("name_prompt", { action: "saved" });
      onSaved?.(name);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save that — please try again.");
    } finally {
      setBusy(false);
    }
  };

  const d = reducedMotion(prefs) ? 0 : 0.22;

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && skip()}>
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild>
              <motion.div
                className="scrim"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: d }}
              />
            </Dialog.Overlay>
            <div className="modal-center-layer">
              <Dialog.Content asChild>
                <motion.form
                  className="name-card card"
                  onSubmit={submit}
                  initial={d === 0 ? false : { opacity: 0, scale: 0.96, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={d === 0 ? undefined : { opacity: 0, scale: 0.96, y: 10 }}
                  transition={{ duration: d, ease: [0.22, 1, 0.36, 1] }}
                >
                  <p className="eyebrow">Hi! I&apos;m Boss</p>
                  <Dialog.Title asChild>
                    <h2 id="name-title" className="section-title">
                      What should I call you?
                    </h2>
                  </Dialog.Title>
                  <label className="sr-only" htmlFor="name-input">
                    Your name or nickname
                  </label>
                  <input
                    id="name-input"
                    className="input"
                    maxLength={40}
                    autoComplete="given-name"
                    placeholder="Your name or nickname"
                    value={value}
                    onChange={(e) => {
                      setValue(e.target.value);
                      if (error) setError("");
                    }}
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
                  <Dialog.Description asChild>
                    <p id="name-note" className="muted small">
                      Optional. It&apos;s saved on Smile&apos;s server with a random ID (no account) so I can greet you, and the site owner — who runs
                      Smile — can see the names people share. Change or remove yours anytime in Settings.
                    </p>
                  </Dialog.Description>
                </motion.form>
              </Dialog.Content>
            </div>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}
