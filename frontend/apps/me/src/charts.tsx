/** Small, dependency-free charts. Specs: 2px lines, ≤24px bars with 4px rounded data ends (square at the baseline),
 * 2px surface gaps between stacked segments, 2px surface ring on dots, hairline recessive grid, text in ink tokens
 * (never the series colour), hover/focus tooltips, and a table view for every plotted series. */
import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { delta, fmtCompact, fmtDay, fmtInt, fmtPct, pretty } from "./format";
import type { Day, Pair } from "./types";

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Clean axis: 0 … max in ≤5 round steps (integers never get fractional ticks). */
function axis(maxValue: number, integer = true) {
  const target = Math.max(maxValue, integer ? 4 : 1) / 4;
  const exp = 10 ** Math.floor(Math.log10(target));
  const f = target / exp;
  let step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * exp;
  if (integer) step = Math.max(1, Math.round(step));
  const max = Math.max(step, Math.ceil(maxValue / step) * step);
  const ticks: number[] = [];
  for (let v = 0; v <= max + 1e-9; v += step) ticks.push(v);
  return { max, ticks };
}

function barTopPath(x: number, y: number, w: number, h: number, r: number) {
  if (h <= 0 || w <= 0) return "";
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

function Tip({ x, y, width, children }: { x: number; y: number; width: number; children: ReactNode }) {
  const left = Math.min(Math.max(x, 70), Math.max(70, width - 70));
  return (
    <div className="tip" style={{ left, top: y }} role="status">
      {children}
    </div>
  );
}

export function TableToggle({ on, set }: { on: boolean; set: (v: boolean) => void }) {
  return (
    <button type="button" className="chip" aria-pressed={on} onClick={() => set(!on)}>
      {on ? "Chart" : "Table"}
    </button>
  );
}

// ---------------------------------------------------------------- time series (line + 10% area wash)
export function TimeSeries({ data, label, height = 180, valueLabel = "count" }: { data: Day[]; label: string; height?: number; valueLabel?: string }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const titleId = useId();
  const padL = 34, padR = 44, padT = 14, padB = 24;
  const iw = Math.max(1, w - padL - padR);
  const ih = height - padT - padB;
  const { max, ticks } = useMemo(() => axis(Math.max(0, ...data.map((d) => d.n))), [data]);
  const x = (i: number) => padL + (data.length <= 1 ? iw / 2 : (i * iw) / (data.length - 1));
  const y = (v: number) => padT + ih - (v / max) * ih;
  const line = data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.n).toFixed(1)}`).join("");
  const area = data.length ? `${line}L${x(data.length - 1)},${y(0)}L${x(0)},${y(0)}Z` : "";
  const total = data.reduce((a, d) => a + d.n, 0);
  const last = data[data.length - 1];
  const pick = (clientX: number, el: SVGSVGElement) => {
    const px = clientX - el.getBoundingClientRect().left;
    const i = Math.round(((px - padL) / iw) * (data.length - 1));
    setHover(Math.min(data.length - 1, Math.max(0, i)));
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const cur = hover ?? data.length - 1;
      setHover(Math.min(data.length - 1, Math.max(0, cur + (e.key === "ArrowRight" ? 1 : -1))));
    } else if (e.key === "Escape") setHover(null);
  };
  const xLabels = data.length ? [0, Math.floor((data.length - 1) / 2), data.length - 1].filter((v, i, a) => a.indexOf(v) === i) : [];
  const h = hover != null ? data[hover] : null;

  return (
    <div className="viz">
      <div className="viz-head">
        <span id={titleId} className="viz-title">
          {label}
        </span>
        <TableToggle on={table} set={setTable} />
      </div>
      {table ? (
        <DataTable head={["Day", pretty(valueLabel)]} rows={[...data].reverse().map((d) => [fmtDay(d.day), fmtInt(d.n)])} />
      ) : (
        <div ref={ref} className="viz-plot" style={{ height }}>
          {w > 0 && (
            <svg
              width={w}
              height={height}
              role="img"
              aria-labelledby={titleId}
              aria-describedby={`${titleId}-d`}
              tabIndex={0}
              onMouseMove={(e) => pick(e.clientX, e.currentTarget)}
              onMouseLeave={() => setHover(null)}
              onKeyDown={onKey}
              onBlur={() => setHover(null)}
            >
              <desc id={`${titleId}-d`}>
                {`${fmtInt(total)} in total over ${data.length} days${last ? `; ${fmtInt(last.n)} on the latest day` : ""}. Use left and right arrows to read each day.`}
              </desc>
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={padL} x2={padL + iw} y1={y(t)} y2={y(t)} className={t === 0 ? "baseline" : "grid"} />
                  <text x={padL - 8} y={y(t)} dy="0.32em" textAnchor="end" className="tick">
                    {fmtCompact(t)}
                  </text>
                </g>
              ))}
              {xLabels.map((i) => (
                <text key={i} x={x(i)} y={height - 6} textAnchor={i === 0 ? "start" : i === data.length - 1 ? "end" : "middle"} className="tick">
                  {fmtDay(data[i].day)}
                </text>
              ))}
              <path d={area} className="area s1" />
              <path d={line} className="line s1" />
              {h && hover != null && (
                <>
                  <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + ih} className="crosshair" />
                  <circle cx={x(hover)} cy={y(h.n)} r={4} className="dot s1" />
                </>
              )}
              {last && hover == null && (
                <>
                  <circle cx={x(data.length - 1)} cy={y(last.n)} r={4} className="dot s1" />
                  <text x={x(data.length - 1) + 9} y={y(last.n)} dy="0.32em" className="endlabel">
                    {fmtCompact(last.n)}
                  </text>
                </>
              )}
            </svg>
          )}
          {h && hover != null && (
            <Tip x={x(hover)} y={y(h.n) - 12} width={w}>
              <b>{fmtInt(h.n)}</b> {valueLabel}
              <span>{fmtDay(h.day)}</span>
            </Tip>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- columns (one series, or stacked with a legend)
export interface ColumnSeries {
  label: string;
  cls: string; // css class carrying the fill colour
}
export function Columns({
  title,
  series,
  rows,
  height = 170,
  xLabel,
  every = 0,
}: {
  title: string;
  series: ColumnSeries[];
  rows: { key: string; values: number[] }[];
  height?: number;
  xLabel: (key: string) => string;
  every?: number;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const titleId = useId();
  const padL = 34, padR = 8, padT = 10, padB = 24;
  const iw = Math.max(1, w - padL - padR);
  const ih = height - padT - padB;
  const totals = rows.map((r) => r.values.reduce((a, v) => a + v, 0));
  const { max, ticks } = useMemo(() => axis(Math.max(0, ...totals)), [rows]); // totals derive from rows
  const band = iw / Math.max(1, rows.length);
  const bw = Math.max(2, Math.min(24, band * 0.62));
  const y = (v: number) => padT + ih - (v / max) * ih;
  const GAP = 2;
  const labelEvery = every || Math.max(1, Math.ceil(rows.length / 6));
  const hr = hover != null ? rows[hover] : null;

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const cur = hover ?? rows.length - 1;
      setHover(Math.min(rows.length - 1, Math.max(0, cur + (e.key === "ArrowRight" ? 1 : -1))));
    } else if (e.key === "Escape") setHover(null);
  };

  return (
    <div className="viz">
      <div className="viz-head">
        <span id={titleId} className="viz-title">
          {title}
        </span>
        {series.length > 1 && (
          <span className="legend" aria-hidden={table}>
            {series.map((s) => (
              <span key={s.label} className="legend-item">
                <i className={`swatch ${s.cls}`} />
                {s.label}
              </span>
            ))}
          </span>
        )}
        <TableToggle on={table} set={setTable} />
      </div>
      {table ? (
        <DataTable head={["", ...series.map((s) => s.label)]} rows={[...rows].reverse().map((r) => [xLabel(r.key), ...r.values.map(fmtInt)])} />
      ) : (
        <div ref={ref} className="viz-plot" style={{ height }}>
          {w > 0 && (
            <svg width={w} height={height} role="img" aria-labelledby={titleId} tabIndex={0} onKeyDown={onKey} onBlur={() => setHover(null)} onMouseLeave={() => setHover(null)}>
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={padL} x2={padL + iw} y1={y(t)} y2={y(t)} className={t === 0 ? "baseline" : "grid"} />
                  <text x={padL - 8} y={y(t)} dy="0.32em" textAnchor="end" className="tick">
                    {fmtCompact(t)}
                  </text>
                </g>
              ))}
              {rows.map((r, i) => {
                const cx = padL + band * i + band / 2;
                let base = y(0);
                const topIdx = r.values.reduce((acc, v, k) => (v > 0 ? k : acc), -1);
                return (
                  <g key={r.key} className={hover === i ? "col on" : "col"}>
                    <rect x={padL + band * i} y={padT} width={band} height={ih} className="hit" onMouseEnter={() => setHover(i)} />
                    {r.values.map((v, k) => {
                      if (v <= 0) return null;
                      const top = base - (v / max) * ih;
                      const bottom = k === 0 ? base : base - GAP;
                      const d = k === topIdx ? barTopPath(cx - bw / 2, top, bw, bottom - top, 4) : `M${cx - bw / 2},${bottom}V${top}H${cx + bw / 2}V${bottom}Z`;
                      base = top;
                      return bottom - top > 0.5 ? <path key={k} d={d} className={`bar ${series[k].cls}`} /> : null;
                    })}
                    {i % labelEvery === 0 && (
                      <text x={cx} y={height - 6} textAnchor="middle" className="tick">
                        {xLabel(r.key)}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          )}
          {hr && hover != null && (
            <Tip x={padL + band * hover + band / 2} y={y(totals[hover]) - 12} width={w}>
              <span>{xLabel(hr.key)}</span>
              {series.map((s, k) => (
                <span key={s.label} className="tip-row">
                  {series.length > 1 && <i className={`swatch ${s.cls}`} />}
                  <b>{fmtInt(hr.values[k])}</b> {s.label.toLowerCase()}
                </span>
              ))}
            </Tip>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- horizontal bar list (single series; value at the tip)
export function BarList({
  title,
  rows,
  limit = 8,
  label = pretty,
  empty = "Nothing recorded in this period.",
}: {
  title: string;
  rows: Pair[];
  limit?: number;
  label?: (s: string) => string;
  empty?: string;
}) {
  const shown = useMemo(() => {
    if (rows.length <= limit) return rows;
    const head = rows.slice(0, limit - 1);
    const rest = rows.slice(limit - 1).reduce((a, r) => a + r.n, 0);
    return [...head, { label: `Other (${rows.length - limit + 1})`, n: rest }];
  }, [rows, limit]);
  const max = Math.max(1, ...shown.map((r) => r.n));
  const total = rows.reduce((a, r) => a + r.n, 0);
  return (
    <div className="viz">
      <div className="viz-head">
        <span className="viz-title">{title}</span>
        {total > 0 && <span className="viz-sub">{fmtInt(total)} total</span>}
      </div>
      {shown.length === 0 ? (
        <p className="empty">{empty}</p>
      ) : (
        <ul className="barlist">
          {shown.map((r) => (
            <li key={r.label} title={`${label(r.label)}: ${fmtInt(r.n)} (${fmtPct(r.n / total)})`}>
              <span className="bl-label">{r.label.startsWith("Other (") ? r.label : label(r.label)}</span>
              <span className="bl-track" aria-hidden="true">
                <span className="bl-bar s1" style={{ width: `${(r.n / max) * 100}%` }} />
              </span>
              <span className="bl-value">{fmtInt(r.n)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- funnel (each step as share of the first)
export function Funnel({ title, steps }: { title: string; steps: Pair[] }) {
  const first = steps[0]?.n ?? 0;
  return (
    <div className="viz">
      <div className="viz-head">
        <span className="viz-title">{title}</span>
      </div>
      {first === 0 ? (
        <p className="empty">No sessions in this period.</p>
      ) : (
        <ol className="barlist funnel">
          {steps.map((s, i) => (
            <li key={s.label}>
              <span className="bl-label">{s.label}</span>
              <span className="bl-track" aria-hidden="true">
                <span className="bl-bar s1" style={{ width: `${(s.n / first) * 100}%` }} />
              </span>
              <span className="bl-value">
                {fmtInt(s.n)} <small>{i ? fmtPct(s.n / first) : ""}</small>
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- tall segmented bar (one whole split into parts)
export function SegmentedBar({ title, parts }: { title: string; parts: { label: string; n: number; cls: string }[] }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const total = parts.reduce((a, p) => a + p.n, 0);
  const visible = parts.filter((p) => p.n > 0);
  const usable = Math.max(0, w - 2 * Math.max(0, visible.length - 1));
  return (
    <div className="viz">
      <div className="viz-head">
        <span className="viz-title">{title}</span>
        <span className="viz-sub">{fmtInt(total)} total</span>
      </div>
      {total === 0 ? (
        <p className="empty">No requests yet.</p>
      ) : (
        <>
          <div ref={ref} className="segbar" role="img" aria-label={parts.map((p) => `${p.label}: ${fmtInt(p.n)} (${fmtPct(p.n / total)})`).join(", ")}>
            {visible.map((p) => {
              const px = (p.n / total) * usable;
              const text = fmtPct(p.n / total);
              return (
                <span key={p.label} className={`seg ${p.cls}`} style={{ width: px }} title={`${p.label}: ${fmtInt(p.n)} (${text})`}>
                  {px > text.length * 7.5 + 14 ? text : ""}
                </span>
              );
            })}
          </div>
          <span className="legend">
            {parts.map((p) => (
              <span key={p.label} className="legend-item">
                <i className={`swatch ${p.cls}`} />
                {p.label} <b>{fmtInt(p.n)}</b>
              </span>
            ))}
          </span>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- stat tile
export function Stat({
  label,
  value,
  prev,
  upIsGood = true,
  hint,
  format = fmtCompact,
}: {
  label: string;
  value: number | string | null;
  prev?: number;
  upIsGood?: boolean;
  hint?: string;
  format?: (n: number) => string;
}) {
  const d = typeof value === "number" ? delta(value, prev) : null;
  const good = d != null && d !== 0 && (d > 0) === upIsGood;
  return (
    <div className="stat">
      <span className="stat-label">{label}</span>
      <span className="stat-value">{typeof value === "number" ? format(value) : value ?? "–"}</span>
      {d != null ? (
        <span className={`stat-delta ${d === 0 ? "flat" : good ? "good" : "bad"}`}>
          <span aria-hidden="true">{d === 0 ? "■" : d > 0 ? "▲" : "▼"}</span>{" "}
          {d === 0 ? "no change" : d >= 2 ? `${(d + 1).toFixed(d >= 9 ? 0 : 1)}×` : `${d > 0 ? "+" : ""}${fmtPct(d)}`}
          <span className="stat-hint"> vs previous period</span>
        </span>
      ) : hint ? (
        <span className="stat-hint">{hint}</span>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- table view
export function DataTable({ head, rows, align }: { head: string[]; rows: (string | number | ReactNode)[][]; align?: ("l" | "r")[] }) {
  return (
    <div className="table-wrap">
      <table className="data">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i} className={(align?.[i] ?? (i ? "r" : "l")) === "r" ? "num" : ""}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} className={(align?.[j] ?? (j ? "r" : "l")) === "r" ? "num" : ""}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
