import { useMave } from "../character/MaveProvider";
import { onLink } from "../lib/router";

/** Transparent character intro: what Mini Mave is (and isn't), boundaries, data, and help. */
export function About() {
  const { instance } = useMave();
  const credits = ((instance?.manifest as unknown as { credits?: string[] } | undefined)?.credits ?? []) as string[];
  return (
    <div className="page about">
      <header className="page-hero compact">
        <p className="eyebrow">About</p>
        <h1 className="display">Who is Mini Mave?</h1>
        <p className="lede">
          An <b>AI character</b> — an animated companion inspired by a real person, Mave. He is <b>not</b> Mave, and nobody is watching or typing behind him.
          His replies come from software.
        </p>
      </header>
      <div className="about-grid">
        <section className="card">
          <h2>What Smile is for</h2>
          <p>A small, warm place for a few minutes of lightness: chat, play, a thought, a surprise, a song. It isn't therapy, dating, or a productivity tool.</p>
        </section>
        <section className="card">
          <h2>His promises</h2>
          <ul className="plain">
            <li>He'll never pressure you to stay or guilt you for leaving.</li>
            <li>He won't fish for personal details or pretend to know your feelings.</li>
            <li>He's friendly — not romantic, possessive or jealous.</li>
            <li>He's not a doctor, therapist or lawyer; for serious things he'll point you to real help.</li>
            <li>He only remembers what you choose to save.</li>
          </ul>
        </section>
        <section className="card">
          <h2>You're in control</h2>
          <ul className="plain">
            <li>Sound is off until you turn it on; Stop is always one tap away.</li>
            <li>Reduced motion, larger text and higher contrast are in Settings.</li>
            <li>Memory, saved chats and return-visit counts are all opt-in, and can be deleted any time.</li>
          </ul>
          <a className="btn small" href="/settings" onClick={(e) => onLink(e, "/settings")}>
            Open Settings & privacy
          </a>
        </section>
        <section className="card">
          <h2>About the thoughts</h2>
          <p>
            Lines by real poets and writers are short excerpts from public-domain works, credited and checked against a source. Anything without a known
            author is marked “Original · written for Smile” — Smile never puts invented words in a real person's mouth.
          </p>
        </section>
        <section id="help" className="card help">
          <h2>If you need help now</h2>
          <p>
            In India: Tele-MANAS <b>14416</b> (free, 24/7) · Emergency <b>112</b> · Women's helpline <b>181</b> · Children <b>1098</b>. Please reach out —
            you deserve support from a real person.
          </p>
        </section>
        {credits.length > 0 && (
          <section className="card wide">
            <h2>Credits</h2>
            <ul className="plain small muted">
              {credits.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
