import { useCallback, useEffect, useState, type ReactNode } from "react";
import { api, type LibraryEntry, type LibraryPage } from "../lib/api";
import { Icon } from "./Icon";
import { EmptyState, SkeletonCard } from "./Primitives";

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
        <div className="lib-search-wrap">
          <input
            type="search"
            className="lib-search"
            placeholder="Search inside this collection..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label={`Search ${title ?? collection}`}
          />
          {search && (
            <button
              type="button"
              className="lib-search-clear icon-btn"
              onClick={() => setSearch("")}
              aria-label="Clear search"
            >
              <Icon name="close" size={14} />
            </button>
          )}
        </div>
        <button type="button" className="btn ghost small" onClick={shuffleOne}>
          <Icon name="shuffle" size={15} />
          <span>Shuffle Pick</span>
        </button>
      </div>

      {data && data.categories.length > 1 && (
        <div className="lib-cats" role="tablist" aria-label="Filter categories">
          <button
            type="button"
            role="tab"
            aria-selected={category === "all"}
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
              role="tab"
              aria-selected={category === c.id}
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
        <div className="lib-card lib-card-spotlight">
          <div className="lib-card-top">
            <span className="lib-card-cat">Spotlight · {picked.category.replace(/_/g, " ")}</span>
            <button type="button" className="btn ghost small" onClick={() => setPicked(null)}>
              Dismiss
            </button>
          </div>
          <h4 className="lib-card-title">{picked.title}</h4>
          <p className="lib-card-body">{picked.body}</p>
          {renderExtra?.(picked)}
          {onAction && actionLabel && (
            <div className="lib-card-actions">
              <button type="button" className="btn soft small" onClick={() => onAction(picked)}>
                {actionLabel}
              </button>
            </div>
          )}
        </div>
      )}

      {error && (
        <EmptyState icon="warn" message={error} actionLabel="Try again" onAction={() => void load()} />
      )}

      {loading && !data && (
        <div className="lib-grid" aria-busy="true">
          {Array.from({ length: 6 }).map((_, i) => (
            <SkeletonCard key={i} height={140} />
          ))}
        </div>
      )}

      {!loading && !error && data && data.items.length === 0 && (
        <EmptyState
          icon="sparkles"
          message="No entries matched that filter."
          actionLabel="Reset filters"
          onAction={() => {
            setCategory("all");
            setSearch("");
            setPage(1);
          }}
        />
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
                    <button type="button" className="btn soft small" onClick={() => onAction(item)}>
                      {actionLabel}
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>

          <div className="lib-pagination">
            <span className="lib-page-info muted small ui-num">
              Page {data.page} of {data.pages} · Showing {data.items.length} of {data.total}
            </span>
            <div className="row tight">
              <button
                type="button"
                className="btn ghost small"
                disabled={data.page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <Icon name="prev" size={14} /> Previous
              </button>
              <button
                type="button"
                className="btn ghost small"
                disabled={data.page >= data.pages || loading}
                onClick={() => setPage((p) => Math.min(data.pages, p + 1))}
              >
                Next <Icon name="forward" size={14} />
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
