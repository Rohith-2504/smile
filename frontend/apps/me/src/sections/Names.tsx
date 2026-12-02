import { useMemo, useState } from "react";
import { api } from "../api";
import { DataTable, Stat } from "../charts";
import { fmtInt, fmtWhen } from "../format";
import { Card, Loadable, Page, Updated, useData } from "../ui";

/** Names visitors chose to share when Maverick asked (optional for them; they're told the owner can see it). */
export function NamesPage() {
  const s = useData(() => api.names(), []);
  const [query, setQuery] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  return (
    <Page
      title="Visitor names"
      intro="Names visitors chose to share when Maverick asked on their first visit. It's optional, they were told you can see it, and they can change or remove it any time. Remove a name here if it's inappropriate."
      actions={<Updated at={s.at} onRefresh={s.reload} loading={s.loading} />}
    >
      <Loadable state={s}>
        {(d) => (
          <NamesBody
            d={d}
            query={query}
            setQuery={setQuery}
            busy={busy}
            msg={msg}
            onRemove={async (ref, name) => {
              if (!confirm(`Remove the name "${name}"? The visitor keeps everything else.`)) return;
              setBusy(ref);
              try {
                await api.removeName(ref);
                setMsg(`Removed "${name}".`);
                s.reload();
              } catch (e) {
                setMsg((e as Error).message);
              } finally {
                setBusy(null);
              }
            }}
          />
        )}
      </Loadable>
    </Page>
  );
}

function NamesBody({
  d,
  query,
  setQuery,
  busy,
  msg,
  onRemove,
}: {
  d: Awaited<ReturnType<typeof api.names>>;
  query: string;
  setQuery: (q: string) => void;
  busy: string | null;
  msg: string;
  onRemove: (ref: string, name: string) => void;
}) {
  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? d.items.filter((i) => i.name.toLowerCase().includes(q)) : d.items;
  }, [d.items, query]);
  return (
    <>
      <div className="stats">
        <Stat label="Visitors who shared a name" value={d.total} />
        <Stat label="Visitor records without a name" value={d.withoutName} hint="skipped, or only used memory / history" />
      </div>
      <Card
        wide
        title="Names"
        note={d.items.length < d.total ? `Showing the latest ${fmtInt(d.items.length)} of ${fmtInt(d.total)}.` : undefined}
      >
        <label className="field">
          <span>Search</span>
          <input className="input" type="search" placeholder="Search names" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        {msg && (
          <p className="small" role="status">
            {msg}
          </p>
        )}
        {items.length ? (
          <DataTable
            head={["Name", "Shared", "First visit", "Last seen", "Reference", ""]}
            align={["l", "l", "l", "l", "l", "r"]}
            rows={items.map((i) => [
              i.name,
              fmtWhen(i.nameSetAt),
              fmtWhen(i.firstSeen),
              fmtWhen(i.lastSeen),
              <code key="r">{i.reference}</code>,
              <button key="b" className="btn ghost small" disabled={busy === i.reference} onClick={() => onRemove(i.reference, i.name)}>
                Remove
              </button>,
            ])}
          />
        ) : (
          <p className="muted">{d.total ? "No names match your search." : "No one has shared a name yet."}</p>
        )}
      </Card>
    </>
  );
}
