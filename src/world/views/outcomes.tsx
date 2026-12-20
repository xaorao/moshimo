"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { runInWorker } from "@/engines/client";
import type { EngineJob } from "@/engines/run";
import type { Bands } from "@/engines/montecarlo";
import { indexAt } from "@/engines/types";
import { nodes } from "../specs";
import { resolveRef, splitRef, timeAt, type Moment, statusOf } from "../runtime";
import { useWorld } from "./context";
import { formatValue, type FormatKind } from "./format";

type Props = Record<string, unknown>;

const SERIES_COLORS = ["var(--indigo)", "var(--vermilion)", "var(--matcha)", "var(--graphite)", "var(--sumi)"];

function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(320);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => setW(Math.max(160, Math.floor(entries[0].contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

function momentOf(v: unknown): Moment {
  if (typeof v === "number") return v;
  if (v === "end" || v === "peak" || v === "low" || v === "start") return v;
  return "now";
}

function settledEngines(engines: Record<string, { status: string }>): boolean {
  const all = Object.values(engines);
  return all.length > 0 && all.every((e) => e.status !== "running");
}

export function ReadoutView({ props }: { props: Props }) {
  const ref = String(props.ref ?? "");
  const at = momentOf(props.at);
  const progress = useWorld((s) => s.progress);
  const engines = useWorld((s) => s.engines);
  const r = resolveRef(engines, ref, progress, at);
  const unit = props.unit ? String(props.unit) : r.unit;
  const f = formatValue(r.value, { format: props.format as FormatKind | undefined, unit, digits: typeof props.digits === "number" ? props.digits : undefined });
  const st = engines[splitRef(ref).engine];
  const timeless = st?.status === "ready" && st.result.times.length <= 1;
  const atLabel = timeless ? "" : at === "end" ? "at the end" : at === "peak" ? "highest" : at === "low" ? "lowest" : at === "start" ? "at the start" : typeof at === "number" ? `at ${at}` : "";
  return (
    <div className="m-readout" data-ref={ref} title={r.missing ?? ref}>
      <span className="label">{String(props.label ?? ref)}</span>
      <span className="m-readout-value">
        <span className="num" data-testid={`readout-${String(props.label ?? ref)}`}>{f.text}</span>
        {f.unit ? <span className="m-unit">{f.unit}</span> : null}
      </span>
      {atLabel ? <span className="m-readout-at muted">{atLabel}</span> : null}
      {r.missing && settledEngines(engines) ? <span className="m-warn">{r.missing}</span> : null}
    </div>
  );
}

function niceTicks(lo: number, hi: number, count = 4): number[] {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return [];
  if (hi === lo) return [lo];
  const span = hi - lo;
  const step0 = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const err = step0 / mag;
  const step = (err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1) * mag;
  const start = Math.ceil(lo / step) * step;
  const out: number[] = [];
  for (let v = start; v <= hi + step * 1e-9; v += step) out.push(Number(v.toPrecision(12)));
  return out;
}

function tickText(v: number, ticks: number[], unit?: string): string {
  const step = ticks.length > 1 ? Math.abs(ticks[1] - ticks[0]) : Math.abs(v) || 1;
  if (Math.abs(v) >= 1e4 || (unit && unit.length <= 2)) return formatValue(v, { unit }).text;
  const d = Math.max(0, Math.min(4, -Math.floor(Math.log10(step))));
  return trimNum(v, d);
}

function trimNum(v: number, d: number): string {
  return v.toFixed(d).replace(/^-/, "−");
}

export function ChartView({ props }: { props: Props }) {
  const refs = Array.isArray(props.refs) ? props.refs.map(String) : [];
  const kind = String(props.kind ?? "line");
  const progress = useWorld((s) => s.progress);
  const engines = useWorld((s) => s.engines);
  const completed = useWorld((s) => s.completed);
  const [box, width] = useWidth<HTMLDivElement>();
  const height = 168;
  const pad = { l: 46, r: 10, t: 10, b: 22 };
  const lines = refs.map((ref) => {
    const { engine, key } = splitRef(ref);
    const st = engines[engine];
    if (!st || st.status !== "ready") return { ref, t: [] as number[], v: [] as number[], label: key, unit: "" };
    const r = st.result;
    return { ref, t: r.times, v: r.series[key] ?? [], label: r.labels[key] ?? key, unit: r.units[key] ?? "", now: timeAt(r, progress) };
  });
  const all = lines.flatMap((l) => l.v).filter(Number.isFinite);
  const times = lines.find((l) => l.t.length)?.t ?? [];
  if (!times.length || !all.length) {
    return (
      <figure className="m-chart">
        <figcaption className="label">{String(props.title ?? "")}</figcaption>
        <div ref={box} className="m-chart-empty muted">Waiting for the run…</div>
      </figure>
    );
  }
  const dataLo = Math.min(...all);
  const dataHi = Math.max(...all);
  let lo = dataLo > 0 && dataLo < dataHi * 0.25 ? 0 : dataLo;
  let hi = dataHi;
  const mag = Math.max(Math.abs(lo), Math.abs(hi));
  const minSpan = mag * 0.2;
  if (hi - lo < minSpan) {
    const mid = (hi + lo) / 2;
    lo = dataLo >= 0 ? Math.max(0, mid - minSpan / 2) : mid - minSpan / 2;
    hi = lo + minSpan;
  }
  if (hi === lo) {
    hi += Math.abs(hi) * 0.1 || 1;
    lo -= Math.abs(lo) * 0.1 || 1;
  }
  const t0 = times[0];
  const t1 = times[times.length - 1] || 1;
  const x = (t: number) => pad.l + ((t - t0) / (t1 - t0 || 1)) * (width - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * (height - pad.t - pad.b);
  const nowT = t0 + (t1 - t0) * progress;
  const cut = indexAt(times, nowT);
  const unit = props.unit ? String(props.unit) : lines[0]?.unit;
  const path = (t: number[], v: number[], upto: number) => {
    let d = "";
    for (let i = 0; i <= Math.min(upto, v.length - 1); i++) {
      const px = x(t[i]);
      const py = y(v[i]);
      if (kind === "step" && i > 0) d += `H${px.toFixed(1)}V${py.toFixed(1)}`;
      else d += `${i ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`;
    }
    return d;
  };
  const yTicks = niceTicks(lo, hi);
  const xTicks = niceTicks(t0, t1, 5);
  return (
    <figure className="m-chart">
      <figcaption className="m-chart-head">
        <span className="label">{String(props.title ?? "")}</span>
        <span className="m-legend">
          {lines.map((l, i) => (
            <span key={l.ref} className="m-legend-item">
              <i style={{ background: SERIES_COLORS[i % SERIES_COLORS.length] }} />
              {l.label}
            </span>
          ))}
        </span>
      </figcaption>
      <div ref={box} className="m-chart-box">
        <svg width={width} height={height} role="img" aria-label={`${String(props.title ?? "Chart")}: ${lines.map((l) => `${l.label} ${formatValue(l.v[Math.min(cut, l.v.length - 1)], { unit }).text}`).join(", ")}`}>
          {yTicks.map((v) => (
            <g key={`y${v}`}>
              <line x1={pad.l} x2={width - pad.r} y1={y(v)} y2={y(v)} className="m-grid" />
              <text x={pad.l - 6} y={y(v) + 3} textAnchor="end" className="m-tick">{tickText(v, yTicks, unit)}</text>
            </g>
          ))}
          {xTicks.map((t) => (
            <text key={`x${t}`} x={x(t)} y={height - 6} textAnchor="middle" className="m-tick">{formatValue(t, {}).text}</text>
          ))}
          {lines.map((l, i) =>
            completed ? <path key={`g${l.ref}`} d={path(l.t, l.v, l.v.length - 1)} className="m-line-ghost" style={{ stroke: SERIES_COLORS[i % SERIES_COLORS.length] }} /> : null,
          )}
          {kind === "area"
            ? lines.map((l, i) => {
                const d = path(l.t, l.v, cut);
                if (!d) return null;
                const end = Math.min(cut, l.v.length - 1);
                return <path key={`a${l.ref}`} d={`${d}L${x(l.t[end]).toFixed(1)},${y(Math.max(lo, 0)).toFixed(1)}L${x(l.t[0]).toFixed(1)},${y(Math.max(lo, 0)).toFixed(1)}Z`} style={{ fill: SERIES_COLORS[i % SERIES_COLORS.length] }} className="m-area" />;
              })
            : null}
          {lines.map((l, i) => (
            <path key={l.ref} d={path(l.t, l.v, cut)} className="m-line" style={{ stroke: SERIES_COLORS[i % SERIES_COLORS.length] }} />
          ))}
          {lo < 0 && hi > 0 ? <line x1={pad.l} x2={width - pad.r} y1={y(0)} y2={y(0)} className="m-zero" /> : null}
          <line x1={x(nowT)} x2={x(nowT)} y1={pad.t} y2={height - pad.b} className="m-playhead" />
          {lines.map((l, i) => {
            const v = l.v[Math.min(cut, l.v.length - 1)];
            if (!Number.isFinite(v)) return null;
            return <circle key={`d${l.ref}`} cx={x(nowT)} cy={y(v)} r={3.5} style={{ fill: SERIES_COLORS[i % SERIES_COLORS.length] }} />;
          })}
        </svg>
      </div>
    </figure>
  );
}

function wrapLabel(text: string, width: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [""];
  for (const w of words) {
    const cur = lines[lines.length - 1];
    if (!cur) lines[lines.length - 1] = w;
    else if ((cur + " " + w).length <= width) lines[lines.length - 1] = cur + " " + w;
    else lines.push(w);
  }
  if (lines.length > 2) {
    const second = lines.slice(1).join(" ");
    return [lines[0], second.length > width ? second.slice(0, width - 1).trimEnd() + "…" : second];
  }
  return lines.map((l) => (l.length > width ? l.slice(0, width - 1) + "…" : l));
}

export function StatusView({ props }: { props: Props }) {
  const progress = useWorld((s) => s.progress);
  const engines = useWorld((s) => s.engines);
  const state = statusOf(engines, { ...props, at: momentOf(props.at) }, progress);
  return (
    <div className={`m-status ${state}`} role="status">
      <span className="label">{String(props.label ?? "")}</span>
      <span className="m-status-text">
        <i aria-hidden="true">{state === "good" ? "●" : state === "bad" ? "▲" : "○"}</i>
        {state === "good" ? String(props.good ?? "") : state === "bad" ? String(props.bad ?? "") : "Waiting for the run…"}
      </span>
    </div>
  );
}

export function LedgerView({ props }: { props: Props }) {
  const progress = useWorld((s) => s.progress);
  const engines = useWorld((s) => s.engines);
  const rows = nodes(props.rows);
  return (
    <figure className="m-ledger">
      <figcaption className="label">{String(props.title ?? "")}</figcaption>
      <table>
        <tbody>
          {rows.map((row, i) => {
            const r = resolveRef(engines, String(row.props.ref ?? ""), progress);
            const f = formatValue(r.value, { format: row.props.format as FormatKind | undefined, unit: row.props.unit ? String(row.props.unit) : r.unit });
            return (
              <tr key={i}>
                <th scope="row">{String(row.props.label ?? "")}</th>
                <td className={`num${(r.value ?? 0) < 0 ? " neg" : ""}`}>
                  {f.text} {f.unit ? <span className="m-unit">{f.unit}</span> : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </figure>
  );
}

export function SpreadView({ props }: { props: Props }) {
  const ref = String(props.ref ?? "");
  const { engine, key } = splitRef(ref);
  const job = useWorld((s) => s.jobs[engine]) as EngineJob | undefined;
  const runs = Math.max(20, Math.min(400, Number(props.runs ?? 200)));
  const jobKey = job ? JSON.stringify(job) : "";
  const want = `${jobKey}|${key}|${runs}`;
  const [spread, setSpread] = useState<{ want: string; value: { bands: Bands; finals: number[]; times: number[] } | { error: string } } | null>(null);
  const state = spread?.want === want ? spread.value : null;
  useEffect(() => {
    if (!job || job.kind !== "model") return;
    let live = true;
    runInWorker({ kind: "spread", spec: job.spec, runs, keys: [key] }).then((out) => {
      if (!live) return;
      if (out.ok && out.bands && out.finals) setSpread({ want, value: { bands: out.bands[key], finals: out.finals[key], times: out.result.times } });
      else setSpread({ want, value: { error: out.ok ? "No spread returned." : out.error.message } });
    });
    return () => {
      live = false;
    };
  }, [want, key, runs, job]);
  const [box, width] = useWidth<HTMLDivElement>();
  const height = 150;
  const threshold = typeof props.threshold === "number" ? props.threshold : null;
  const unit = props.unit ? String(props.unit) : "";
  const body = useMemo(() => {
    if (!state || "error" in state) return null;
    const { bands, times } = state;
    const all = [...bands.p10, ...bands.p90, ...(threshold !== null ? [threshold] : [])];
    const lo = Math.min(...all);
    const hi = Math.max(...all);
    const pad = { l: 46, r: 10, t: 8, b: 18 };
    const x = (i: number) => pad.l + (i / Math.max(1, times.length - 1)) * (width - pad.l - pad.r);
    const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo || 1)) * (height - pad.t - pad.b);
    const band = bands.p90.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join("") + bands.p10.map((_, j) => { const i = bands.p10.length - 1 - j; return `L${x(i)},${y(bands.p10[i])}`; }).join("") + "Z";
    const mid = bands.p50.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join("");
    return (
      <svg width={width} height={height} role="img" aria-label={`Range of ${key} across ${runs} runs`}>
        {niceTicks(lo, hi).map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={width - pad.r} y1={y(v)} y2={y(v)} className="m-grid" />
            <text x={pad.l - 6} y={y(v) + 3} textAnchor="end" className="m-tick">{formatValue(v, { unit }).text}</text>
          </g>
        ))}
        <path d={band} className="m-band" />
        <path d={mid} className="m-line" style={{ stroke: "var(--indigo)" }} />
        {threshold !== null ? <line x1={pad.l} x2={width - pad.r} y1={y(threshold)} y2={y(threshold)} className="m-threshold" /> : null}
      </svg>
    );
  }, [state, width, threshold, unit, key, runs]);
  let chance: string | null = null;
  if (state && !("error" in state) && threshold !== null) {
    const above = state.finals.filter((v) => v >= threshold).length / state.finals.length;
    chance = `${Math.round(above * 100)}% of ${state.finals.length} runs end at or above ${formatValue(threshold, { unit }).text}${formatValue(threshold, { unit }).unit ? " " + formatValue(threshold, { unit }).unit : ""}.`;
  }
  return (
    <figure className="m-chart">
      <figcaption className="m-chart-head">
        <span className="label">{String(props.title ?? "")}</span>
        <span className="muted m-small">10–90% of {runs} runs</span>
      </figcaption>
      <div ref={box} className="m-chart-box">
        {!job ? <div className="m-chart-empty muted">Waiting for the model…</div> : null}
        {job && job.kind !== "model" ? <div className="m-chart-empty muted">Spread needs a Model engine.</div> : null}
        {job && job.kind === "model" && !state ? <div className="m-chart-empty muted">Running {runs} versions…</div> : null}
        {state && "error" in state ? <div className="m-engine-error">{state.error}</div> : null}
        {body}
      </div>
      {chance ? <p className="m-small">{chance}</p> : null}
    </figure>
  );
}

export function RankingView({ props }: { props: Props }) {
  const st = useWorld((s) => s.engines[String(props.engine ?? "")]);
  if (!st || st.status !== "ready") return <div className="m-chart-empty muted">Waiting for the tournament…</div>;
  const meta = st.result.meta;
  const ranked = Object.keys(meta).filter((k) => k.startsWith("rank.")).sort((a, b) => Number(a.slice(5)) - Number(b.slice(5))).map((k) => String(meta[k]));
  if (!ranked.length) return <div className="m-chart-empty muted">Add a tournament list to the Game to rank strategies.</div>;
  const top = Number(meta[`total.${ranked[0]}`]) || 1;
  return (
    <figure className="m-ranking">
      <figcaption className="label">{String(props.title ?? "Tournament")}</figcaption>
      <ol>
        {ranked.map((s) => {
          const v = Number(meta[`total.${s}`]);
          return (
            <li key={s}>
              <span className="m-rank-name">{s.replace(/-/g, " ")}</span>
              <span className="m-rank-bar"><i style={{ width: `${Math.max(2, (v / top) * 100)}%` }} /></span>
              <span className="num">{Math.round(v)}</span>
            </li>
          );
        })}
      </ol>
    </figure>
  );
}

export function CausesView({ props }: { props: Props }) {
  const info = useWorld((s) => s.models[String(props.engine ?? "")]);
  const [focus, setFocus] = useState<string | null>(null);
  if (!info || info.kind !== "model") return <div className="m-chart-empty muted">Waiting for the model…</div>;
  const names = info.nodes.map((n) => n.name);
  const depth = new Map<string, number>();
  const incoming = new Map<string, string[]>();
  for (const l of info.links) incoming.set(l.to, [...(incoming.get(l.to) ?? []), l.from]);
  const d = (n: string, seen = new Set<string>()): number => {
    if (depth.has(n)) return depth.get(n)!;
    if (seen.has(n)) return 0;
    seen.add(n);
    const ins = (incoming.get(n) ?? []).filter((x) => names.includes(x));
    const v = ins.length ? Math.max(...ins.map((x) => d(x, seen))) + 1 : 0;
    depth.set(n, v);
    return v;
  };
  names.forEach((n) => d(n));
  const cols = new Map<number, string[]>();
  names.forEach((n) => cols.set(depth.get(n)!, [...(cols.get(depth.get(n)!) ?? []), n]));
  const maxCol = Math.max(0, ...cols.keys());
  const rowsMax = Math.max(1, ...[...cols.values()].map((c) => c.length));
  const nodeW = 150;
  const nodeH = 38;
  const colW = nodeW + 46;
  const rowH = nodeH + 14;
  const W = Math.max(320, (maxCol + 1) * colW + 20);
  const H = Math.max(100, rowsMax * rowH + 24);
  const pos = new Map<string, { x: number; y: number }>();
  cols.forEach((list, c) => list.forEach((n, i) => pos.set(n, { x: nodeW / 2 + 10 + c * colW, y: nodeH / 2 + 6 + i * rowH + ((rowsMax - list.length) * rowH) / 2 })));
  const downstream = new Set<string>();
  if (focus) {
    const stack = [focus];
    while (stack.length) {
      const cur = stack.pop()!;
      for (const l of info.links) {
        if (l.from !== cur || downstream.has(l.to)) continue;
        downstream.add(l.to);
        stack.push(l.to);
      }
    }
  }
  return (
    <figure className="m-causes">
      <figcaption className="label">What drives what</figcaption>
      <div className="m-causes-scroll">
        <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="group" aria-label="Cause and effect map">
          <defs>
            <marker id="m-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M0,0 L8,4 L0,8 z" className="m-arrowhead" />
            </marker>
          </defs>
          {info.links.map((l, i) => {
            const a = pos.get(l.from);
            const b = pos.get(l.to);
            if (!a || !b) return null;
            const hot = focus && (l.from === focus || downstream.has(l.from)) && (downstream.has(l.to));
            return <path key={i} d={`M${a.x + nodeW / 2},${a.y} C${(a.x + b.x) / 2},${a.y} ${(a.x + b.x) / 2},${b.y} ${b.x - nodeW / 2},${b.y}`} className={`m-edge${hot ? " hot" : ""}`} markerEnd="url(#m-arrow)" />;
          })}
          {info.nodes.map((n) => {
            const p = pos.get(n.name)!;
            const on = focus === n.name || downstream.has(n.name);
            return (
              <g key={n.name} transform={`translate(${p.x},${p.y})`} className={`m-node ${n.type}${on ? " on" : ""}`} onClick={() => setFocus(focus === n.name ? null : n.name)} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setFocus(focus === n.name ? null : n.name)}>
                <title>{n.formula ? `${n.name} = ${n.formula}` : n.name}</title>
                <rect x={-nodeW / 2} y={-nodeH / 2} width={nodeW} height={nodeH} rx={n.type === "stock" ? 0 : nodeH / 2} />
                {(() => {
                  const lines = wrapLabel(n.name, 22);
                  return (
                    <text textAnchor="middle">
                      {lines.map((line, k) => (
                        <tspan key={k} x={0} y={(k - (lines.length - 1) / 2) * 14 + 4}>{line}</tspan>
                      ))}
                    </text>
                  );
                })()}
              </g>
            );
          })}
        </svg>
      </div>
      <p className="m-small muted">Squares are stocks, rounded boxes are rates and values. Click one to light up everything it affects.</p>
    </figure>
  );
}
