import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { api, type Thought } from "../lib/api";
import { track } from "../lib/analytics";
import { reducedMotion, setPrefs, usePrefs } from "../lib/prefs";
import { onLink } from "../lib/router";
import { useAsync } from "../ui/Chrome";
import { CollectionBrowser } from "../ui/CollectionBrowser";
import { Icon } from "../ui/Icon";
import { ThoughtCard, thoughtAsText } from "../ui/ThoughtCard";

const FAV = "favourites";

export function Thoughts({ query }: { query: URLSearchParams }) {
  const prefs = usePrefs();
  const cats = useAsync(() => api.thoughtCategories(), []);
  const all = useAsync(() => api.thoughts(), []);
  const today = useAsync(() => api.thoughtToday(), []);
  const [cat, setCat] = useState<string>(() => query.get("category") ?? "all");
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"book" | "grid" | "poems">("book");
  const [gridPage, setGridPage] = useState(1);
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState(1);
  const [shareMsg, setShareMsg] = useState<string | null>(null);
  const shareRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const closeShare = (e: MouseEvent | KeyboardEvent) => {
      const el = shareRef.current;
      if (!el || !el.open) return;
      if (e instanceof KeyboardEvent) {
        if (e.key === "Escape") el.open = false;
      } else if (!el.contains(e.target as Node)) {
        el.open = false;
      }
    };
    window.addEventListener("mousedown", closeShare);
    window.addEventListener("keydown", closeShare);
    return () => {
      window.removeEventListener("mousedown", closeShare);
      window.removeEventListener("keydown", closeShare);
    };
  }, []);

  const list = useMemo<Thought[]>(() => {
    const items = all.data ?? [];
    const base =
      cat === "all"
        ? today.data
          ? [today.data, ...items.filter((x) => x.id !== today.data!.id)]
          : items
        : cat === FAV
          ? items.filter((t) => prefs.favorites.includes(t.id))
          : items.filter((t) => t.category === cat);
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter((t) => `${t.text} ${t.author ?? ""} ${t.work ?? ""} ${t.category}`.toLowerCase().includes(q));
  }, [all.data, today.data, cat, prefs.favorites, search]);
  const current = list.length ? list[((index % list.length) + list.length) % list.length] : null;

  useEffect(() => setIndex(0), [cat]);
  useEffect(() => {
    if (current) track("thought_viewed", { category: current.category });
  }, [current]);

  const move = (step: number) => {
    setDir(step);
    setIndex((i) => i + step);
    setShareMsg(null);
  };
  const random = () => {
    if (list.length < 2) return;
    let n = index;
    while (n % list.length === index % list.length) n = Math.floor(Math.random() * list.length);
    setDir(1);
    setIndex(n);
  };
  const fav = current ? prefs.favorites.includes(current.id) : false;
  const toggleFav = () => {
    if (!current) return;
    setPrefs({ favorites: fav ? prefs.favorites.filter((x) => x !== current.id) : [...prefs.favorites, current.id] });
    track("thought_favorited", { category: current.category, on: !fav });
  };
  const share = async (via: "native" | "copy" | "image") => {
    if (!current) return;
    track("thought_shared", { category: current.category, via });
    if (via === "image") {
      await saveImage(current);
      setShareMsg("Saved as an image.");
      return;
    }
    const text = thoughtAsText(current);
    if (via === "native" && navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch {
        /* cancelled */
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setShareMsg("Copied — paste it anywhere.");
    } catch {
      setShareMsg("Couldn't copy here — select the text instead.");
    }
  };

  const d = reducedMotion(prefs) ? 0 : 0.35;
  const label = (id: string) => cats.data?.find((c) => c.id === id)?.label ?? id;
  return (
    <div className="page thoughts-page">
      <header className="page-hero">
        <p className="eyebrow">Little Thoughts ♡ · {all.data?.length ?? 220}+ entries</p>
        <h1 className="display">Little Thoughts ♡</h1>
        <p className="lede">Poetry, quotes, shayari and quiet reminders from Mini Mave.</p>
      </header>

      <div className="chips" role="tablist" aria-label="Reading mode" style={{ marginBottom: 14 }}>
        <button type="button" role="tab" aria-selected={viewMode === "book"} className={viewMode === "book" ? "chip on" : "chip"} onClick={() => setViewMode("book")}>
          Reading Book
        </button>
        <button type="button" role="tab" aria-selected={viewMode === "grid"} className={viewMode === "grid" ? "chip on" : "chip"} onClick={() => setViewMode("grid")}>
          Browse Archive ({list.length})
        </button>
        <button type="button" role="tab" aria-selected={viewMode === "poems"} className={viewMode === "poems" ? "chip on" : "chip"} onClick={() => setViewMode("poems")}>
          Poems &amp; Shayari (120)
        </button>
      </div>

      {viewMode === "poems" ? (
        <section className="band">
          <CollectionBrowser
            collection="poems_shayari"
            title="Original Short Poems & Shayari"
            subtitle="120 original couplets, haikus, Telugu verses, and short sketches written for Smile."
            initialLimit={12}
          />
        </section>
      ) : (
        <>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
        <nav className="cat-nav" aria-label="Categories" style={{ margin: 0 }}>
          <button className={cat === "all" ? "chip on" : "chip"} aria-pressed={cat === "all"} onClick={() => { setCat("all"); setGridPage(1); }}>
            All ({all.data?.length ?? 0})
          </button>
          {(cats.data ?? []).filter((c) => c.count > 0).map((c) => (
            <button key={c.id} className={cat === c.id ? "chip on" : "chip"} aria-pressed={cat === c.id} onClick={() => { setCat(c.id); setGridPage(1); }} title={c.blurb}>
              {c.label} ({c.count})
            </button>
          ))}
          <button className={cat === FAV ? "chip on" : "chip"} aria-pressed={cat === FAV} onClick={() => { setCat(FAV); setGridPage(1); }}>
            <Icon name="heart" size={14} filled={cat === FAV} /> Saved ({prefs.favorites.length})
          </button>
        </nav>
        <input
          type="search"
          value={search}
          onChange={(e) => { setSearch(e.target.value); setIndex(0); setGridPage(1); }}
          placeholder="Search thoughts…"
          aria-label="Search thoughts"
          style={{ padding: "8px 14px", borderRadius: 999, border: "1px solid var(--line)", background: "var(--card)", minWidth: 200 }}
        />
      </div>

      {viewMode === "grid" && (
        <section className="band" style={{ marginBottom: 24 }}>
          <div className="lib-grid">
            {list.slice((gridPage - 1) * 12, gridPage * 12).map((t) => {
              const idxInList = list.findIndex((x) => x.id === t.id);
              return (
                <div key={t.id} className="lib-card">
                  <div className="lib-card-top">
                    <span className="lib-card-cat">{label(t.category)}</span>
                    <button
                      type="button"
                      className="btn ghost sm"
                      onClick={() => {
                        setIndex(idxInList >= 0 ? idxInList : 0);
                        setViewMode("book");
                      }}
                    >
                      Open in book →
                    </button>
                  </div>
                  <ThoughtCard t={t} size="sm" />
                </div>
              );
            })}
          </div>
          {list.length > 12 && (
            <div className="lib-pagination" style={{ marginTop: 14 }}>
              <span className="lib-page-info muted small">
                Page {gridPage} of {Math.ceil(list.length / 12)} · {list.length} total thoughts
              </span>
              <div className="row gap-xs">
                <button type="button" className="btn ghost sm" disabled={gridPage <= 1} onClick={() => setGridPage((p) => p - 1)}>Previous</button>
                <button type="button" className="btn ghost sm" disabled={gridPage >= Math.ceil(list.length / 12)} onClick={() => setGridPage((p) => p + 1)}>Next</button>
              </div>
            </div>
          )}
        </section>
      )}

      {viewMode === "book" && list.length >= 2 && (
        <div className="thoughts-showcase">
          {list.slice(0, 2).map((t) => (
            <ThoughtCard key={t.id} t={t} size="sm" />
          ))}
          <div className="letter-promo">
            <strong className="serif" style={{ fontSize: "1.15em" }}>A Letter for You ♡</strong>
            <p className="muted small" style={{ margin: 0 }}>A little note from Mini Mave. Open it?</p>
            <a href="/surprises" className="btn small primary" onClick={(e) => onLink(e, "/surprises")}>
              Open Letter →
            </a>
          </div>
        </div>
      )}

      <section className="book" aria-live="polite">
        <div className="book-page">
          {all.error ? (
            <div className="stack" style={{ textAlign: "center", padding: "16px 0" }}>
              <p className="serif" style={{ fontSize: "1.15em", margin: 0 }}>Thoughts are taking a quiet breath right now.</p>
              <p className="muted small">Check back in a moment, or explore Play &amp; Music Corner in the meantime.</p>
              <div className="row tight" style={{ justifyContent: "center", gap: 8 }}>
                <a href="/play" className="btn small" onClick={(e) => onLink(e, "/play")}>Play Arcade</a>
                <a href="/music" className="btn small ghost" onClick={(e) => onLink(e, "/music")}>Music Corner</a>
              </div>
            </div>
          ) : !current ? (
            <div className="stack" style={{ textAlign: "center", padding: "16px 0" }}>
              <p className="muted serif" style={{ margin: 0 }}>
                {cat === FAV
                  ? "Nothing saved yet — tap the heart on any thought you'd like to keep."
                  : search.trim()
                    ? `No thoughts matched "${search.trim()}". Try another word or clear the search.`
                    : "No thoughts published in this category yet."}
              </p>
            </div>
          ) : (
            <AnimatePresence mode="wait" custom={dir}>
              <motion.div
                key={current.id}
                initial={{ opacity: 0, x: 18 * dir }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -18 * dir }}
                transition={{ duration: d, ease: "easeOut" }}
              >
                <p className="book-meta">
                  <span>{label(current.category)}</span>
                  {cat === "all" && today.data?.id === current.id && <span className="tag">Today's thought</span>}
                </p>
                <ThoughtCard t={current} size="lg" />
              </motion.div>
            </AnimatePresence>
          )}
        </div>
        {current && (
          <div className="book-controls">
            <button className="icon-btn lg" onClick={() => move(-1)} aria-label="Previous thought" disabled={list.length < 2}>
              <Icon name="prev" />
            </button>
            <span className="muted small counter">
              {(((index % list.length) + list.length) % list.length) + 1} / {list.length}
            </span>
            <button className="icon-btn lg" onClick={() => move(1)} aria-label="Next thought" disabled={list.length < 2}>
              <Icon name="forward" />
            </button>
            <span className="divider" aria-hidden="true" />
            <button className="btn small" onClick={random} disabled={list.length < 2}>
              <Icon name="shuffle" size={16} /> Give me a random thought
            </button>
            <button className={fav ? "icon-btn on" : "icon-btn"} onClick={toggleFav} aria-pressed={fav} aria-label={fav ? "Remove from saved" : "Save this thought"}>
              <Icon name="heart" size={18} filled={fav} />
            </button>
            <details ref={shareRef} className="share">
              <summary className="icon-btn" aria-label="Share">
                <Icon name="send" size={18} />
              </summary>
              <div className="share-menu">
                {"share" in navigator && <button onClick={() => void share("native")}>Share…</button>}
                <button onClick={() => void share("copy")}>Copy text</button>
                <button onClick={() => void share("image")}>Save as image</button>
              </div>
            </details>
          </div>
        )}
        {shareMsg && (
          <p className="muted small center" role="status">
            {shareMsg}
          </p>
        )}
      </section>
      </>
      )}

      <p className="fine center attribution-note">
        Lines by real poets and writers are short excerpts, checked against a source before they appear here. Anything not by a known author is marked
        “Original · written for Smile”. Meanings are Smile's own plain-language renderings.
      </p>
    </div>
  );
}

/** Draws the thought onto a clean 1080×1350 card and downloads it as a PNG. */
async function saveImage(t: Thought) {
  const W = 1080, H = 1350, pad = 110;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  try {
    await Promise.all([document.fonts.load('48px "Cormorant Garamond"'), document.fonts.load('28px "DM Sans"')]);
  } catch {
    /* fall back to system fonts */
  }
  g.fillStyle = "#FFFCF8";
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#F1E8DD";
  g.fillRect(0, H - 150, W, 150);
  g.fillStyle = "#D98C91";
  g.beginPath();
  g.arc(W / 2, 140, 10, 0, Math.PI * 2);
  g.fill();

  const wrap = (text: string, font: string, max: number) => {
    g.font = font;
    const out: string[] = [];
    for (const para of text.split("\n")) {
      let line = "";
      for (const w of para.split(" ")) {
        const test = line ? `${line} ${w}` : w;
        if (g.measureText(test).width > max && line) {
          out.push(line);
          line = w;
        } else line = test;
      }
      out.push(line);
    }
    return out;
  };
  const main = wrap(t.text, '500 54px "Cormorant Garamond", Georgia, serif', W - pad * 2);
  const meaning = t.translation ? wrap(t.translation, 'italic 32px "Cormorant Garamond", Georgia, serif', W - pad * 2) : [];
  const blockH = main.length * 70 + (meaning.length ? 40 + meaning.length * 44 : 0) + 90;
  let y = Math.max(240, (H - 150 - blockH) / 2);
  g.fillStyle = "#38302E";
  g.textAlign = "center";
  g.font = '500 54px "Cormorant Garamond", Georgia, serif';
  for (const l of main) {
    g.fillText(l, W / 2, y);
    y += 70;
  }
  if (meaning.length) {
    y += 20;
    g.fillStyle = "#827671";
    g.font = 'italic 32px "Cormorant Garamond", Georgia, serif';
    for (const l of meaning) {
      g.fillText(l, W / 2, y);
      y += 44;
    }
  }
  y += 50;
  g.fillStyle = "#6f645f";
  g.font = '28px "DM Sans", system-ui, sans-serif';
  g.fillText(`— ${t.credit}`, W / 2, y);
  g.fillStyle = "#38302E";
  g.font = '600 30px "DM Sans", system-ui, sans-serif';
  g.fillText("Smile ✿", W / 2, H - 62);
  const blob: Blob | null = await new Promise((res) => c.toBlob(res, "image/png"));
  if (!blob) return;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "smile-thought.png";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
