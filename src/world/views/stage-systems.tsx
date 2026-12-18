"use client";

import { useEffect, useRef } from "react";
import { nodes } from "../specs";
import { resolveRef, splitRef, timeAt } from "../runtime";
import { valueAt, type RunResult } from "@/engines/types";
import { useWorld } from "./context";
import { formatValue } from "./format";
import { useStageScale, wrapText } from "./stage-scale";

type Props = Record<string, unknown>;
const W = 800;
const H = 400;

function useRun(engineId: string): RunResult | null {
  const st = useWorld((s) => s.engines[engineId]);
  return st && st.status === "ready" ? st.result : null;
}

function rangeOf(result: RunResult | null, key: string): { lo: number; hi: number } {
  const s = result?.series[key];
  if (!s || !s.length) return { lo: 0, hi: 1 };
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of s) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return { lo, hi };
}

function share(result: RunResult | null, ref: string | undefined, progress: number): { v: number | null; f: number } {
  if (!result || !ref) return { v: null, f: 0 };
  const { key } = splitRef(ref);
  const v = valueAt(result, key, timeAt(result, progress));
  const { hi } = rangeOf(result, key);
  const top = Math.max(Math.abs(hi), 1e-9);
  return { v, f: v === null ? 0 : Math.max(0, Math.min(1, v / top)) };
}

function Waiting({ label, error }: { label: string; error?: boolean }) {
  const { attach: stageRef, style: stageStyle } = useStageScale<SVGSVGElement>();
  return (
    <div className="m-stage" aria-busy={!error}>
      <svg ref={stageRef} style={stageStyle} viewBox={`0 0 ${W} ${H}`} className="m-stage-svg" role="img" aria-label={label}>
        <text x={W / 2} y={H / 2} textAnchor="middle" className="m-note">{error ? "This world could not run. See the message above." : label}</text>
      </svg>
    </div>
  );
}

export function TanksView({ props }: { props: Props }) {
  const engineId = String(props.engine ?? "");
  const result = useRun(engineId);
  const info = useWorld((s) => s.models[engineId]);
  const failed = useWorld((s) => s.engines[engineId]?.status === "error");
  const progress = useWorld((s) => s.progress);
  const { attach: stageRef, k: zoom, style: stageStyle } = useStageScale<SVGSVGElement>();
  if (!result || !info) return <Waiting label="Filling the tanks…" error={failed} />;
  const k = zoom;
  const wanted = Array.isArray(props.stocks) && props.stocks.length ? props.stocks.map((x) => String(x).replace(new RegExp(`^${engineId}\\.`), "")) : null;
  const stocks = (wanted ?? info.nodes.filter((n) => n.type === "stock").map((n) => n.name)).filter((n) => result.series[n]).slice(0, 6);
  const flows = info.nodes.filter((n) => n.type === "flow").map((n) => n.name);
  const t = timeAt(result, progress);
  const gap = W / (stocks.length + 1);
  const tankW = Math.min(118, gap * 0.48);
  const tankH = 190;
  const baseY = 300 - (k - 1) * 30;
  const xOf = (name: string) => gap * (stocks.indexOf(name) + 1);
  return (
    <div className="m-stage">
      <svg ref={stageRef} style={stageStyle} viewBox={`0 0 ${W} ${H}`} className="m-stage-svg" role="img" aria-label={`Stocks at time ${formatValue(t).text} ${result.timeUnit}: ${stocks.map((s) => `${s} ${formatValue(valueAt(result, s, t), { unit: result.units[s] }).text}`).join(", ")}`}>
        {flows.map((f, fi) => {
          const link = info.links;
          const from = link.find((l) => l.to === f && stocks.includes(l.from))?.from;
          const to = link.find((l) => l.from === f && stocks.includes(l.to))?.to;
          if (!from && !to) return null;
          const rate = valueAt(result, f, t) ?? 0;
          const { hi } = rangeOf(result, f);
          const speed = Math.min(1, Math.abs(rate) / Math.max(Math.abs(hi), 1e-9));
          const sameGap = flows.slice(0, fi).filter((g) => {
            const a = link.find((l) => l.to === g && stocks.includes(l.from))?.from;
            const b = link.find((l) => l.from === g && stocks.includes(l.to))?.to;
            return a === from && b === to;
          }).length;
          const y = 150 + sameGap * 58;
          const outer = Math.min(60, gap - tankW / 2 - 10);
          const x1 = from ? xOf(from) + tankW / 2 : xOf(to!) - tankW / 2 - outer;
          const x2 = to ? xOf(to) - tankW / 2 : xOf(from!) + tankW / 2 + outer;
          const mid = (x1 + x2) / 2;
          const room = Math.max(40, x2 - x1 - 4);
          const nameLines = wrapText(f, room, 12 * k);
          const per = result.timeUnit.replace(/s$/, "").toLowerCase();
          return (
            <g key={f} className="m-pipe-g">
              <title>{`${f}: ${formatValue(rate, { unit: result.units[f] }).text} per ${per}`}</title>
              <path d={`M${x1},${y} L${x2},${y}`} className="m-pipe" />
              <path d={`M${x1},${y} L${x2},${y}`} className="m-pipe-flow" style={{ animationDuration: `${speed > 0.01 ? 2.4 - speed * 2 : 0}s`, opacity: speed > 0.01 ? 1 : 0.15 }} />
              {!from ? <circle cx={x1} cy={y} r={7} className="m-cloud" /> : null}
              {!to ? <circle cx={x2} cy={y} r={7} className="m-cloud" /> : null}
              <text x={mid} y={y + 8 + 12 * k} textAnchor="middle" className="m-note-sm">
                {nameLines.map((line, li) => (
                  <tspan key={li} x={mid} dy={li ? "1.2em" : 0}>{line}</tspan>
                ))}
              </text>
              <text x={mid} y={y + 8 + 12 * k + (nameLines.length * 1.2 - 0.1) * 12 * k + 2} textAnchor="middle" className="m-note-sm num">{formatValue(rate, { unit: result.units[f] }).text}/{per}</text>
            </g>
          );
        })}
        {stocks.map((name) => {
          const v = valueAt(result, name, t) ?? 0;
          const { lo, hi } = rangeOf(result, name);
          const top = Math.max(hi, 0) * 1.08 || 1;
          const bottom = Math.min(lo, 0);
          const f = Math.max(0, Math.min(1, (v - bottom) / (top - bottom || 1)));
          const x = xOf(name) - tankW / 2;
          const fv = formatValue(v, { unit: result.units[name] });
          const labelLines = wrapText(name, gap - 12, 13 * k);
          const labelY = baseY + 6 + 13 * k;
          const valueY = labelY + (labelLines.length - 1) * 1.2 * 13 * k + 6 + 14 * k;
          return (
            <g key={name}>
              <rect x={x} y={baseY - tankH} width={tankW} height={tankH} className="m-tank" />
              <rect x={x + 3} y={baseY - 3 - (tankH - 6) * f} width={tankW - 6} height={(tankH - 6) * f} className={`m-tank-fill${v < 0 ? " neg" : ""}`} />
              {[0.25, 0.5, 0.75].map((q) => (
                <line key={q} x1={x} x2={x + 8} y1={baseY - tankH * q} y2={baseY - tankH * q} className="m-ink-thin" />
              ))}
              <text x={xOf(name)} y={labelY} textAnchor="middle" className="m-stage-label">
                {labelLines.map((line, li) => (
                  <tspan key={li} x={xOf(name)} dy={li ? "1.2em" : 0}>{line}</tspan>
                ))}
              </text>
              <text x={xOf(name)} y={valueY} textAnchor="middle" className="m-stage-value">{fv.text}{fv.unit ? ` ${fv.unit}` : ""}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

const STATE_COLORS = ["var(--graphite)", "var(--vermilion)", "var(--matcha)", "var(--indigo)", "var(--sumi)", "var(--sand)"];

function crowdLayout(total: number): { x: number; y: number }[] {
  const n = Math.max(1, total || 1);
  const cols = Math.ceil(Math.sqrt((n * W) / H));
  const rng = (i: number) => {
    const x = Math.sin(i * 12.9898) * 43758.5453;
    return x - Math.floor(x);
  };
  return Array.from({ length: n }, (_, i) => ({
    x: ((i % cols) + 0.5 + (rng(i) - 0.5) * 0.5) * (W / cols),
    y: (Math.floor(i / cols) + 0.5 + (rng(i + 999) - 0.5) * 0.5) * (H / Math.ceil(n / cols)),
  }));
}

export function CrowdView({ props }: { props: Props }) {
  const engineId = String(props.engine ?? "");
  const agents = String(props.agents ?? "");
  const states = Array.isArray(props.states) ? props.states.map(String) : [];
  const result = useRun(engineId);
  const failed = useWorld((s) => s.engines[engineId]?.status === "error");
  const progress = useWorld((s) => s.progress);
  const canvas = useRef<HTMLCanvasElement>(null);
  const t = result ? timeAt(result, progress) : 0;
  const countsKey = states.map((st) => (result ? Math.round(valueAt(result, `${agents}.${st}`, t) ?? 0) : 0)).join(",");
  const counts = countsKey ? countsKey.split(",").map(Number) : [];
  const stateCount = states.length;
  const layoutCache = useRef<{ total: number; points: { x: number; y: number }[] }>({ total: -1, points: [] });
  const assignment = useRef<number[]>([]);
  useEffect(() => {
    const c = canvas.current;
    if (!c || !result) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = W * dpr;
    c.height = H * dpr;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const want = countsKey ? countsKey.split(",").map(Number) : [];
    const total = want.reduce((x, y) => x + y, 0);
    if (layoutCache.current.total !== total) layoutCache.current = { total, points: crowdLayout(total) };
    const layout = layoutCache.current.points;
    const n = layout.length;
    let a = assignment.current;
    if (a.length !== n) a = Array.from({ length: n }, () => 0);
    const have = Array.from({ length: stateCount }, (_, k) => a.filter((x) => x === k).length);
    for (let k = 0; k < stateCount; k++) {
      while (have[k] > want[k]) {
        const idx = a.lastIndexOf(k);
        const target = want.findIndex((w, j) => have[j] < w);
        if (idx < 0 || target < 0) break;
        a[idx] = target;
        have[k]--;
        have[target]++;
      }
    }
    assignment.current = a;
    const css = getComputedStyle(c);
    const colors = STATE_COLORS.map((v) => {
      const name = v.slice(4, -1);
      return css.getPropertyValue(name).trim() || "#777";
    });
    const r = Math.max(2, Math.min(7, Math.sqrt((W * H) / n) * 0.28));
    for (let i = 0; i < n; i++) {
      ctx.beginPath();
      ctx.fillStyle = colors[a[i] % colors.length];
      ctx.arc(layout[i].x, layout[i].y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [countsKey, result, stateCount]);
  if (!result) return <Waiting label="Gathering the crowd…" error={failed} />;
  return (
    <div className="m-stage m-crowd">
      <canvas ref={canvas} className="m-stage-canvas" role="img" aria-label={`${agents} at time ${formatValue(t).text} ${result.timeUnit}: ${states.map((s, k) => `${counts[k]} ${s}`).join(", ")}`} />
      <div className="m-crowd-legend">
        {states.map((s, k) => (
          <span key={s}>
            <i style={{ background: STATE_COLORS[k % STATE_COLORS.length] }} /> {s} <b className="num">{counts[k]}</b>
          </span>
        ))}
      </div>
    </div>
  );
}

function Person({ x, y, s = 1, tone = "var(--sumi)", apron }: { x: number; y: number; s?: number; tone?: string; apron?: boolean }) {
  return (
    <g transform={`translate(${x},${y}) scale(${s})`} className="m-person">
      <circle cx={0} cy={-46} r={8} style={{ fill: "var(--porcelain)", stroke: tone }} />
      <path d="M-10,-34 Q0,-40 10,-34 L12,0 L-12,0 Z" style={{ fill: apron ? "var(--vermilion)" : "var(--porcelain)", stroke: tone }} />
      <line x1={-6} y1={0} x2={-6} y2={16} style={{ stroke: tone }} />
      <line x1={6} y1={0} x2={6} y2={16} style={{ stroke: tone }} />
    </g>
  );
}

export function ShopView({ props }: { props: Props }) {
  const engineId = String(props.engine ?? "");
  const result = useRun(engineId);
  const failed = useWorld((s) => s.engines[engineId]?.status === "error");
  const progress = useWorld((s) => s.progress);
  const engines = useWorld((s) => s.engines);
  const { attach: stageRef, style: stageStyle } = useStageScale<SVGSVGElement>();
  if (!result) return <Waiting label="Opening the shop…" error={failed} />;
  const kind = String(props.kind ?? "cafe");
  const cust = share(result, props.customers ? String(props.customers) : undefined, progress);
  const stock = share(result, props.stock ? String(props.stock) : undefined, progress);
  const staffR = props.staff ? resolveRef(engines, String(props.staff), progress) : null;
  const cash = resolveRef(engines, String(props.cash ?? ""), progress);
  const custN = Math.round(cust.f * 9);
  const staffN = Math.max(1, Math.min(4, Math.round(staffR?.value ?? 1)));
  const jars = props.stock ? Math.round(stock.f * 12) : 9;
  const fc = formatValue(cash.value, { unit: cash.unit });
  const t = timeAt(result, progress);
  const broke = (cash.value ?? 0) < 0;
  const sign = kind === "cafe" ? "CAFÉ" : kind.toUpperCase();
  return (
    <div className="m-stage m-shop">
      <svg ref={stageRef} style={stageStyle} viewBox={`0 0 ${W} ${H}`} className="m-stage-svg" role="img" aria-label={`The ${kind} at ${formatValue(t).text} ${result.timeUnit}: ${custN} customers in view, ${staffN} staff, cash ${fc.text} ${fc.unit}`}>
        <rect x={0} y={330} width={W} height={70} className="m-ground" />
        <line x1={0} x2={W} y1={330} y2={330} className="m-ink" />
        <rect x={150} y={60} width={500} height={270} className="m-wall" />
        <path d="M130,60 L670,60 L650,30 L150,30 Z" className="m-awning" />
        {Array.from({ length: 9 }, (_, i) => (
          <path key={i} d={`M${150 + i * 55.5},30 L${150 + i * 55.5 + 27},30 L${150 + i * 55.5 + 27},60 L${150 + i * 55.5},60 Z`} className={i % 2 ? "m-awning-stripe" : "m-awning-stripe alt"} />
        ))}
        <rect x={355} y={72} width={90} height={26} className="m-sign" />
        <text x={400} y={90} textAnchor="middle" className="m-sign-text">{sign}</text>
        <rect x={180} y={110} width={150} height={6} className="m-shelf" />
        <rect x={180} y={160} width={150} height={6} className="m-shelf" />
        {Array.from({ length: jars }, (_, i) => (
          <rect key={i} x={186 + (i % 6) * 24} y={i < 6 ? 88 : 138} width={16} height={22} rx={2} className="m-jar" />
        ))}
        {kind === "cafe" ? (
          <g transform="translate(470,120)">
            <rect x={0} y={0} width={70} height={64} className="m-machine" />
            <rect x={10} y={10} width={50} height={14} className="m-machine-panel" />
            <rect x={28} y={44} width={14} height={12} className="m-cup" />
          </g>
        ) : null}
        <rect x={170} y={230} width={460} height={20} className="m-counter-top" />
        <rect x={180} y={250} width={440} height={80} className="m-counter" />
        {Array.from({ length: staffN }, (_, i) => (
          <Person key={i} x={260 + i * 70} y={214} s={0.95} apron />
        ))}
        <g transform="translate(540,196)">
          <rect x={0} y={0} width={70} height={34} className="m-register" />
          <rect x={6} y={6} width={58} height={14} className={`m-register-screen${broke ? " neg" : ""}`} />
          <text x={35} y={17} textAnchor="middle" className="m-register-text num">{fc.text}</text>
        </g>
        {Array.from({ length: custN }, (_, i) => (
          <Person key={i} x={i < 5 ? 690 - i * 34 : 100 + (i - 5) * 30} y={i < 5 ? 330 : 330} s={0.9} tone="var(--indigo)" />
        ))}
        <text x={24} y={30} className="m-note-sm">{result.timeUnit.replace(/s$/, "")} {formatValue(t, { digits: 1 }).text}</text>
        {broke ? <text x={W / 2} y={380} textAnchor="middle" className="m-hand neg">out of cash</text> : null}
      </svg>
    </div>
  );
}

export function CityView({ props }: { props: Props }) {
  const engineId = String(props.engine ?? "");
  const result = useRun(engineId);
  const failed = useWorld((s) => s.engines[engineId]?.status === "error");
  const progress = useWorld((s) => s.progress);
  const { attach: stageRef, style: stageStyle } = useStageScale<SVGSVGElement>();
  if (!result) return <Waiting label="Building the city…" error={failed} />;
  const transit = share(result, String(props.transit ?? ""), progress);
  const cars = share(result, String(props.cars ?? ""), progress);
  const people = share(result, props.people ? String(props.people) : undefined, progress);
  const air = share(result, props.air ? String(props.air) : undefined, progress);
  const carN = Math.round(cars.f * 14);
  const carriages = 1 + Math.round(transit.f * 5);
  const walkers = Math.round(people.f * 12);
  const t = timeAt(result, progress);
  const buildings = [60, 120, 95, 160, 80, 140, 110, 175, 90, 130, 70, 150];
  return (
    <div className="m-stage m-city">
      <svg ref={stageRef} style={stageStyle} viewBox={`0 0 ${W} ${H}`} className="m-stage-svg" role="img" aria-label={`The city at ${formatValue(t).text} ${result.timeUnit}: ${carriages}-car trains, ${carN} cars on the road`}>
        {buildings.map((h, i) => (
          <g key={i}>
            <rect x={20 + i * 64} y={200 - h} width={52} height={h} className="m-building" />
            {Array.from({ length: Math.floor(h / 24) }, (_, r) => (
              <rect key={r} x={30 + i * 64} y={208 - h + r * 24} width={32} height={8} className="m-window" />
            ))}
          </g>
        ))}
        <line x1={0} x2={W} y1={214} y2={214} className="m-rail" />
        <line x1={0} x2={W} y1={222} y2={222} className="m-rail" />
        <g transform={`translate(${((progress * 4) % 1) * (W + 240) - 240},0)`} className="m-train">
          {Array.from({ length: carriages }, (_, i) => (
            <g key={i} transform={`translate(${i * -46},0)`}>
              <rect x={0} y={196} width={42} height={18} rx={2} className="m-carriage" />
              <rect x={5} y={200} width={10} height={6} className="m-window" />
              <rect x={22} y={200} width={10} height={6} className="m-window" />
            </g>
          ))}
        </g>
        <rect x={0} y={270} width={W} height={50} className="m-road" />
        <line x1={0} x2={W} y1={295} y2={295} className="m-road-line" />
        {Array.from({ length: carN }, (_, i) => {
          const lane = i % 2;
          const x = (((i * 97 + progress * (lane ? -900 : 900)) % (W + 60)) + W + 60) % (W + 60) - 30;
          const edge = Math.min(x - 4, W - 32 - x);
          const opacity = Math.max(0, Math.min(1, edge / 36));
          return opacity > 0 ? <rect key={i} x={x} y={lane ? 300 : 276} width={28} height={13} rx={3} className="m-car" style={{ opacity }} /> : null;
        })}
        <rect x={0} y={320} width={W} height={80} className="m-ground" />
        {Array.from({ length: walkers }, (_, i) => (
          <Person key={i} x={40 + i * 62} y={372} s={0.55} tone="var(--indigo)" />
        ))}
        {props.air ? (
          <g className="m-haze" style={{ opacity: air.f }}>
            <defs>
              <linearGradient id="m-haze-fade" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" className="m-haze-top" />
                <stop offset="1" className="m-haze-bottom" />
              </linearGradient>
            </defs>
            <rect x={0} y={0} width={W} height={270} fill="url(#m-haze-fade)" />
          </g>
        ) : null}
        <text x={24} y={30} className="m-note-sm">{result.timeUnit.replace(/s$/, "")} {formatValue(t, { digits: 1 }).text}</text>
      </svg>
    </div>
  );
}

function Creature({ kind, x, y }: { kind: string; x: number; y: number }) {
  if (kind === "plant")
    return (
      <g transform={`translate(${x},${y})`} className="m-plant">
        <path d="M0,0 Q-4,-12 -8,-16 M0,0 Q0,-14 0,-20 M0,0 Q4,-12 8,-16" />
      </g>
    );
  if (kind === "predator")
    return (
      <g transform={`translate(${x},${y})`} className="m-predator">
        <path d="M-14,0 Q-12,-12 0,-12 L10,-16 L12,-10 L16,-8 L10,-4 Q8,0 -14,0 Z" />
        <path d="M-14,-6 Q-24,-10 -26,-2" className="m-tail" />
      </g>
    );
  return (
    <g transform={`translate(${x},${y})`} className="m-grazer">
      <ellipse cx={0} cy={-7} rx={10} ry={7} />
      <circle cx={9} cy={-12} r={4} />
      <path d="M10,-16 L9,-24 M12,-15 L13,-23" className="m-ears" />
    </g>
  );
}

export function HabitatView({ props }: { props: Props }) {
  const engineId = String(props.engine ?? "");
  const result = useRun(engineId);
  const failed = useWorld((s) => s.engines[engineId]?.status === "error");
  const progress = useWorld((s) => s.progress);
  const engines = useWorld((s) => s.engines);
  const { attach: stageRef, style: stageStyle } = useStageScale<SVGSVGElement>();
  const species = nodes(props.species).map((sp) => ({ name: String(sp.props.name ?? ""), ref: String(sp.props.ref ?? ""), kind: String(sp.props.kind ?? "grazer") }));
  if (!result) return <Waiting label="Growing the habitat…" error={failed} />;
  const t = timeAt(result, progress);
  const slots = (seed: number, n: number, yMin: number, yMax: number) =>
    Array.from({ length: n }, (_, i) => {
      const a = Math.sin((i + 1) * (seed + 3.17)) * 10000;
      const b = Math.sin((i + 1) * (seed + 7.31)) * 10000;
      return { x: 30 + (a - Math.floor(a)) * (W - 60), y: yMin + (b - Math.floor(b)) * (yMax - yMin) };
    });
  return (
    <div className="m-stage m-habitat">
      <svg ref={stageRef} style={stageStyle} viewBox={`0 0 ${W} ${H}`} className="m-stage-svg" role="img" aria-label={`Habitat at ${formatValue(t).text} ${result.timeUnit}: ${species.map((s) => `${s.name} ${formatValue(resolveRef(engines, s.ref, progress).value, { format: "count" }).text}`).join(", ")}`}>
        <path d="M0,170 Q200,120 400,160 T800,150 L800,400 L0,400 Z" className="m-hill" />
        <path d="M0,230 Q260,200 520,235 T800,225 L800,400 L0,400 Z" className="m-meadow" />
        {species.map((sp, si) => {
          const s = share(result, sp.ref, progress);
          const max = sp.kind === "plant" ? 60 : sp.kind === "predator" ? 8 : 24;
          const n = Math.round(s.f * max);
          const pts = slots(si * 13 + 1, max, sp.kind === "plant" ? 250 : 270, 380);
          return <g key={sp.name}>{pts.slice(0, n).map((p, i) => <Creature key={i} kind={sp.kind} x={p.x} y={p.y} />)}</g>;
        })}
        <text x={20} y={30} className="m-note-sm">
          {species.map((sp, i) => (
            <tspan key={sp.name} x={20} dy={i ? "1.4em" : 0}>
              {sp.name}: <tspan className="num">{formatValue(resolveRef(engines, sp.ref, progress).value, { format: "count" }).text}</tspan>
            </tspan>
          ))}
        </text>
        <text x={W - 24} y={30} textAnchor="end" className="m-note-sm">{result.timeUnit.replace(/s$/, "")} {formatValue(t, { digits: 1 }).text}</text>
      </svg>
    </div>
  );
}
