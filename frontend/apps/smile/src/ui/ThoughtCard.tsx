import type { Thought } from "../lib/api";

const LANG: Record<string, string> = { ur: "Urdu", hi: "Hindi", te: "Telugu", "te-en": "Telugu-English", en: "English" };

/** One thought, like a note tucked in a book: script (if any), the line, its meaning, and an honest credit. */
export function ThoughtCard({ t, size = "md", showLanguage = true }: { t: Thought; size?: "sm" | "md" | "lg"; showLanguage?: boolean }) {
  const lines = t.text.split("\n");
  return (
    <figure className={`thought thought-${size}`} lang={t.language === "en" ? "en" : undefined}>
      {t.originalScript && (
        <p className="thought-script" lang={t.language === "te" ? "te" : t.language === "ur" || t.language === "hi" ? "hi" : undefined}>
          {t.originalScript}
        </p>
      )}
      <blockquote className="thought-text">
        {lines.map((l, i) => (
          <span key={i}>
            {l}
            {i < lines.length - 1 && <br />}
          </span>
        ))}
      </blockquote>
      {t.translation && (
        <p className="thought-meaning">
          <span className="thought-label">Meaning</span> {t.translation}
        </p>
      )}
      <figcaption className="thought-credit">
        <span>— {t.credit}</span>
        {showLanguage && t.language !== "en" && <span className="thought-lang">{LANG[t.language] ?? t.language}</span>}
      </figcaption>
    </figure>
  );
}

export function thoughtAsText(t: Thought): string {
  return [t.text, t.translation ? `(${t.translation})` : "", `— ${t.credit}`, "", "via Smile ✿"].filter((x, i) => x || i === 3).join("\n");
}
