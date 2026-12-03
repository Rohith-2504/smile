import { useCallback, useEffect, useState, type ReactNode } from "react";
import { api, type LibraryEntry, type LibraryPage } from "../lib/api";

interface Props {
  collection: string;
  title?: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: (item: LibraryEntry) => void;
  renderExtra?: (item: LibraryEntry) => ReactNode;
  initialLimit?: number;
}

export function CollectionBrowser({
  collection,
  title,
  subtitle,
  actionLabel,
  onAction,
  renderExtra,
  initialLimit = 12,
}: Props) {
  const [category, setCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<LibraryPage | null>(null);
  const [picked, setPicked] = useState<LibraryEntry | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setCategory("all");
    setSearch("");
    setDebouncedQ("");
    setPage(1);
    setPicked(null);
  }, [collection]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQ(search);
      setPage(1);
    }, 220);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.libraryList(collection, {
        category,
        q: debouncedQ,
        page,
        limit: initialLimit,
        signal,
      });
      if (!signal?.aborted) setData(res);
    } catch (e) {
      if (signal?.aborted || (e instanceof Error && e.message === "Request cancelled.")) return;
      setError(e instanceof Error ? e.message : "Could not load this collection.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [collection, category, debouncedQ, page, initialLimit]);

  useEffect(() => {
    const ctrl = new AbortController();
    void load(ctrl.signal);
    return () => ctrl.abort();
  }, [load]);

  async function shuffleOne() {
    try {
      const r = await api.libraryRandom(collection, {
        category,
        count: 1,
        exclude: picked ? [picked.id] : [],
      });
      if (r.item) setPicked(r.item);
    } catch {
      /* ignore transient */
    }
  }

  return (
    <section className="lib-browser" aria-label={title ?? collection}>
      {(title || subtitle) && (
        <div className="lib-meta-row">
          <div>
            {title && <h3 className="h2-sm">{title}</h3>}
            {subtitle && <p className="muted small">{subtitle}</p>}
          </div>
          {data && (
            <span className="lib-count muted small">
              {data.total} {data.total === 1 ? "entry" : "entries"}
            </span>
          )}
        </div>
      )}

      <div className="lib-toolbar">
        <input
          type="search"
          className="lib-search"
          placeholder="Search inside this collection..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label={`Search ${title ?? collection}`}
        />
        <button type="button" className="btn ghost sm" onClick={shuffleOne}>
          Shuffle Pick
        </button>
      </div>

      {data && data.categories.length > 1 && (
        <div className="lib-cats" role="tablist" aria-label="Filter categories">
          <button
            type="button"
            className={`lib-cat-btn ${category === "all" ? "on" : ""}`}
            onClick={() => {
              setCategory("all");
              setPage(1);
            }}
          >
            All ({data.categories.reduce((acc, c) => acc + c.count, 0)})
          </button>
          {data.categories.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`lib-cat-btn ${category === c.id ? "on" : ""}`}
              onClick={() => {
                setCategory(c.id);
                setPage(1);
              }}
            >
              {c.label} ({c.count})
            </button>
          ))}
        </div>
      )}

      {picked && (
        <div className="lib-card" style={{ borderColor: "var(--lavender)", background: "var(--lavender-wash)" }}>
          <div className="lib-card-top">
            <span className="lib-card-cat">Spotlight · {picked.category.replace(/_/g, " ")}</span>
            <button type="button" className="btn ghost sm" onClick={() => setPicked(null)}>
              Dismiss
            </button>
          </div>
          <h4 className="lib-card-title">{picked.title}</h4>
          <p className="lib-card-body">{picked.body}</p>
          {renderExtra?.(picked)}
          {onAction && actionLabel && (
            <div className="lib-card-actions">
              <button type="button" className="btn soft sm" onClick={() => onAction(picked)}>
                {actionLabel}
              </button>
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="lib-empty">
          <p>{error}</p>
          <button type="button" className="btn soft sm" onClick={() => void load()}>
            Try again
          </button>
        </div>
      )}

      {loading && !data && (
        <div className="lib-grid" aria-busy="true">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="lib-skeleton" />
          ))}
        </div>
      )}

      {!loading && !error && data && data.items.length === 0 && (
        <div className="lib-empty">
          <p>No entries matched that filter.</p>
          <button
            type="button"
            className="btn ghost sm"
            onClick={() => {
              setCategory("all");
              setSearch("");
              setPage(1);
            }}
          >
            Reset filters
          </button>
        </div>
      )}

      {data && data.items.length > 0 && (
        <>
          <div className="lib-grid" aria-busy={loading}>
            {data.items.map((item) => (
              <article key={item.id} className="lib-card">
                <div className="lib-card-top">
                  <span className="lib-card-cat">{item.category.replace(/_/g, " ")}</span>
                  {item.mood && <span className="muted small">{item.mood}</span>}
                </div>
                <h4 className="lib-card-title">{item.title}</h4>
                <p className="lib-card-body">{item.body}</p>
                {renderExtra?.(item)}
                {item.tags.length > 0 && (
                  <div className="lib-card-tags">
                    {item.tags.slice(0, 3).map((t) => (
                      <span key={t} className="lib-tag">
                        #{t}
                      </span>
                    ))}
                  </div>
                )}
                {onAction && actionLabel && (
                  <div className="lib-card-actions">
                    <button type="button" className="btn soft sm" onClick={() => onAction(item)}>
                      {actionLabel}
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>

          <div className="lib-pagination">
            <span className="lib-page-info muted small">
              Page {data.page} of {data.pages} · Showing {data.items.length} of {data.total}
            </span>
            <div className="row gap-xs">
              <button
                type="button"
                className="btn ghost sm"
                disabled={data.page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <button
                type="button"
                className="btn ghost sm"
                disabled={data.page >= data.pages || loading}
                onClick={() => setPage((p) => Math.min(data.pages, p + 1))}
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
