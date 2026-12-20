"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTriggerAction } from "@openuidev/react-lang";
import type { ElementNode } from "@openuidev/lang-core";
import type { RunResult } from "@/engines/types";
import { indexAt } from "@/engines/types";
import { timeAt } from "../runtime";
import { useWorld, useWorldStore } from "./context";
import { nodes } from "../specs";
import { trim } from "./format";
import { textWidth, useStageScale } from "./stage-scale";

type Props = Record<string, unknown>;

const W = 800;
const H = 400;
const COLORS: Record<string, string> = { vermilion: "var(--vermilion)", indigo: "var(--indigo)", matcha: "var(--matcha)", sumi: "var(--sumi)" };

interface Trail {
  key: string;
  body: string;
  xs: number[];
  ys: number[];
  label: string;
}

function niceStep(span: number): number {
  const raw = span / 8;
  const mag = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const e = raw / mag;
  return (e >= 5 ? 10 : e >= 2 ? 5 : e >= 1 ? 2 : 1) * mag;
}

export function LabView({ props }: { props: Props }) {
  const engineId = String(props.engine ?? "");
  const st = useWorld((s) => s.engines[engineId]);
  const progress = useWorld((s) => s.progress);
  const playing = useWorld((s) => s.playing);
  const showRuler = props.ruler !== false;
  const target = typeof props.target === "number" && props.target > 0 ? props.target : null;
  const ast = useWorld((s) => s.ast[engineId]) as ElementNode | undefined;
  const store = useWorldStore();
  const trigger = useTriggerAction();
  const [vectors, setVectors] = useState(false);
  const [probe, setProbe] = useState<{ x: number; y: number; t: number; sx: number; sy: number } | null>(null);
  const [aiming, setAiming] = useState(false);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const scale = useStageScale<SVGSVGElement>();
  const attachScale = scale.attach;
  const svgNode = useCallback(
    (node: SVGSVGElement | null) => {
      svgRef.current = node;
      attachScale(node);
    },
    [attachScale],
  );
  const zoom = scale.k;
  const lastSet = useRef(0);
  const launcherName = typeof props.launcher === "string" ? props.launcher : null;
  const bodyAst = nodes(ast?.props?.bodies).find((b) => !launcherName || b.props.name === launcherName) ?? nodes(ast?.props?.bodies)[0];
  const angleRef = bodyAst?.props?.angle as { k?: string; n?: string } | undefined;
  const angleVar = angleRef && angleRef.k === "StateRef" ? angleRef.n ?? null : null;
  const result: RunResult | null = st && st.status === "ready" ? st.result : null;

  const [kept, setKept] = useState<Trail[]>([]);
  const currentRef = useRef<Trail[]>([]);
  useEffect(() => {
    if (!result) return;
    const bodies = Object.keys(result.series).filter((k) => k.endsWith(".x")).map((k) => k.slice(0, -2));
    const trails = bodies.map((b) => ({
      key: `${b}-${result.series[`${b}.x`].at(-1)}-${result.series[`${b}.y`].length}`,
      body: b,
      xs: result.series[`${b}.x`],
      ys: result.series[`${b}.y`],
      label: `${trim(Number(result.meta[`${b}.range`] ?? 0), 1)} m`,
    }));
    const prev = currentRef.current;
    currentRef.current = trails;
    if (prev.length && prev.some((p, i) => p.key !== trails[i]?.key)) setKept((k) => [...prev, ...k].slice(0, 5 * Math.max(1, trails.length)));
  }, [result]);

  if (!result) {
    return (
      <div className="m-stage m-lab" aria-busy="true">
        <svg ref={svgNode} style={scale.style} viewBox={`0 0 ${W} ${H}`} className="m-stage-svg" role="img" aria-label="Laboratory, waiting for the engine">
          <line x1={40} y1={H - 50} x2={W - 30} y2={H - 50} className="m-ink" />
          <text x={W / 2} y={H / 2} textAnchor="middle" className="m-note">{st?.status === "error" ? "The experiment could not run." : "Setting up the laboratory…"}</text>
        </svg>
      </div>
    );
  }

  const bodies = Object.keys(result.series).filter((k) => k.endsWith(".x")).map((k) => k.slice(0, -2));
  const launchX = bodies[0] ? result.series[`${bodies[0]}.x`][0] : 0;
  const allX = [...bodies.flatMap((b) => result.series[`${b}.x`]), ...kept.flatMap((t) => t.xs), 0, ...(target !== null ? [launchX + target] : [])];
  const allY = [...bodies.flatMap((b) => result.series[`${b}.y`]), ...kept.flatMap((t) => t.ys), 0];
  const minX = Math.min(...allX);
  const maxX = Math.max(...allX, minX + 1);
  const maxY = Math.max(...allY, 1);
  const minY = Math.min(0, ...allY);
  const tickPx = 12 * zoom;
  const handPx = 17 * zoom;
  const notePx = 12 * zoom;
  const tickY = 8 + 4 + tickPx;
  const rangeLineY = tickY + 4 + 4 * zoom;
  const rangeTextY = rangeLineY + 2 + handPx;
  const left = 60;
  const right = 40;
  const top = 24 + handPx;
  const bottom = rangeTextY + 8;
  const sx = (W - left - right) / (maxX - minX || 1);
  const sy = (H - top - bottom) / (maxY - minY || 1);
  const s = Math.min(sx, sy);
  const px = (x: number) => left + (x - minX) * s;
  const py = (y: number) => H - bottom - (y - minY) * s;
  const groundY = py(0);
  const t = timeAt(result, progress);
  const i = indexAt(result.times, t);
  const step = niceStep(maxX - minX);
  const ticks: number[] = [];
  for (let v = Math.ceil(minX / step) * step; v <= maxX + 1e-9; v += step) ticks.push(Number(v.toPrecision(10)));

  const pathOf = (xs: number[], ys: number[], upto: number) => {
    let d = "";
    for (let k = 0; k <= Math.min(upto, xs.length - 1); k++) d += `${k ? "L" : "M"}${px(xs[k]).toFixed(1)},${py(ys[k]).toFixed(1)}`;
    return d;
  };

  const toWorld = (clientX: number, clientY: number) => {
    const el = svgRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const vx = ((clientX - r.left) / r.width) * W;
    const vy = ((clientY - r.top) / r.height) * H;
    return { vx, vy, x: (vx - left) / s + minX, y: (H - bottom - vy) / s + minY };
  };
  const firstBody = bodies[0];
  const aimFrom = firstBody ? { x: result.series[`${firstBody}.x`][0], y: result.series[`${firstBody}.y`][0] } : null;
  const setAngle = (deg: number) => {
    if (!angleVar) return;
    const now = performance.now();
    if (now - lastSet.current < 40) return;
    lastSet.current = now;
    const v = Math.round(Math.min(90, Math.max(0, deg)));
    void trigger(`Aim ${v}°`, undefined, { steps: [{ type: "set", target: angleVar, valueAST: { k: "Num", v } }] } as never);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const w = toWorld(e.clientX, e.clientY);
    if (!w) return;
    if (aiming && aimFrom) {
      setAngle((Math.atan2(w.y - aimFrom.y, w.x - aimFrom.x) * 180) / Math.PI);
      return;
    }
    if (!firstBody) return;
    const xs = result.series[`${firstBody}.x`];
    const ys = result.series[`${firstBody}.y`];
    let best = -1;
    let bd = Infinity;
    for (let k = 0; k < xs.length; k++) {
      const d = (px(xs[k]) - w.vx) ** 2 + (py(ys[k]) - w.vy) ** 2;
      if (d < bd) {
        bd = d;
        best = k;
      }
    }
    if (best >= 0 && bd < 26 * 26) setProbe({ x: xs[best], y: ys[best], t: result.times[best], sx: px(xs[best]), sy: py(ys[best]) });
    else setProbe(null);
  };

  return (
    <div className="m-stage m-lab">
      <svg
        ref={svgNode}
        style={scale.style}
        viewBox={`0 0 ${W} ${H}`}
        className={`m-stage-svg${aiming ? " aiming" : ""}`}
        onPointerMove={onPointerMove}
        onPointerLeave={() => setProbe(null)}
        onPointerUp={() => setAiming(false)}
        onPointerCancel={() => setAiming(false)}
        role="img"
        aria-label={`Laboratory at t = ${trim(t, 2)} s. ${bodies.map((b) => `${b} at ${trim(result.series[`${b}.x`][i], 1)} m across, ${trim(Math.max(0, result.series[`${b}.y`][i]), 1)} m high`).join(". ")}`}>
        <defs>
          <pattern id="m-grid-lab" width={20} height={20} patternUnits="userSpaceOnUse">
            <path d="M20 0H0V20" className="m-paper-grid" />
          </pattern>
        </defs>
        <rect x={0} y={0} width={W} height={H} fill="url(#m-grid-lab)" />
        {minY >= 0 ? <rect x={0} y={groundY} width={W} height={H - groundY} className="m-ground" /> : null}
        <line x1={20} x2={W - 10} y1={groundY} y2={groundY} className="m-ink" />
        {showRuler
          ? ticks.map((v) => (
              <g key={v}>
                <line x1={px(v)} x2={px(v)} y1={groundY} y2={groundY + 8} className="m-ink" />
                <text x={px(v)} y={groundY + tickY} textAnchor="middle" className="m-tick-lg">{trim(v, 1)}</text>
              </g>
            ))
          : null}
        {showRuler ? <text x={px(ticks[ticks.length - 1] ?? maxX) + textWidth(trim(ticks[ticks.length - 1] ?? maxX, 1), tickPx, "mono") / 2 + 4 * zoom} y={groundY + tickY} className="m-axis-note">m</text> : null}
        {(() => {
          const shown: number[] = target !== null ? [px(launchX + target)] : [];
          return kept.map((tr, k) => {
            const lx = px(tr.xs[tr.xs.length - 1]);
            const free = shown.every((x) => Math.abs(x - lx) > 70 * zoom);
            if (free) shown.push(lx);
            return (
              <g key={`${tr.key}-${k}`} className="m-trail-old" style={{ opacity: Math.max(0.15, 0.5 - k * 0.08) }}>
                <path d={pathOf(tr.xs, tr.ys, tr.xs.length - 1)} />
                {free ? <text x={lx} y={groundY - 6} textAnchor="middle" className="m-note-sm">{tr.label}</text> : null}
              </g>
            );
          });
        })()}
        {bodies.map((b) => {
          const xs = result.series[`${b}.x`];
          const ys = result.series[`${b}.y`];
          const color = COLORS.vermilion;
          const x0 = xs[0];
          const y0 = ys[0];
          const vx0 = result.series[`${b}.vx`][0];
          const vy0 = result.series[`${b}.vy`][0];
          const ang = Math.atan2(vy0, vx0);
          const peak = Number(result.meta[`${b}.peak`]);
          const peakT = Number(result.meta[`${b}.peakTime`]);
          const landed = result.meta[`${b}.landed`] === true;
          const flight = Number(result.meta[`${b}.stopTime`] ?? result.meta[`${b}.flightTime`]);
          const rangeX = xs[xs.length - 1];
          const peakIdx = indexAt(result.times, peakT);
          return (
            <g key={b}>
              <g
                transform={`translate(${px(x0)},${py(y0)})`}
                className={`m-launcher${angleVar && b === firstBody ? " draggable" : ""}`}
                onPointerDown={(e) => {
                  if (!angleVar || b !== firstBody) return;
                  (e.target as Element).setPointerCapture?.(e.pointerId);
                  store.getState().pause();
                  setAiming(true);
                }}
              >
                {angleVar && b === firstBody ? <circle r={28} className="m-launcher-hit" /> : null}
                <circle r={11} className="m-launcher-base" />
                <rect x={0} y={-5} width={34} height={10} rx={1} transform={`rotate(${(-ang * 180) / Math.PI})`} className="m-launcher-barrel" />
              </g>
              <path d={pathOf(xs, ys, i)} className="m-trail" style={{ stroke: color }} />
              {t >= peakT && peak > y0 + 0.05 ? (
                <g className="m-annot">
                  <line x1={px(xs[peakIdx])} x2={px(xs[peakIdx])} y1={py(peak)} y2={groundY} className="m-dim" />
                  <text x={px(xs[peakIdx]) + 8} y={py(peak) - 8} className="m-hand">peak {trim(peak, 2)} m</text>
                </g>
              ) : null}
              {landed && t >= flight - 1e-6 ? (
                <g className="m-annot">
                  <line x1={px(x0)} x2={px(rangeX)} y1={groundY + rangeLineY} y2={groundY + rangeLineY} className="m-dim" markerStart="url(#m-tick)" />
                  <text x={(px(x0) + px(rangeX)) / 2} y={groundY + rangeTextY} textAnchor="middle" className="m-hand">range {trim(rangeX - x0, 2)} m · {trim(flight, 2)} s</text>
                </g>
              ) : null}
              <circle cx={px(xs[i])} cy={py(Math.max(minY, ys[i]))} r={Math.max(6, Math.min(16, 0.0366 * s * 8))} className="m-ball" style={{ fill: color }} />
              {playing || (landed && t >= flight - 1e-6) ? null : (() => {
                const label = `t = ${trim(result.times[i], 2)} s`;
                const bx = px(xs[i]);
                const flip = bx + 14 + textWidth(label, notePx) > W - 8;
                return (
                  <text x={flip ? bx - 14 : bx + 14} y={Math.max(notePx + 4, py(ys[i]) - 14)} textAnchor={flip ? "end" : "start"} className="m-note-sm">{label}</text>
                );
              })()}
            </g>
          );
        })}
        {target !== null ? (() => {
          const tx = px((aimFrom?.x ?? 0) + target);
          const land = firstBody ? Number(result.meta[`${firstBody}.range`]) : NaN;
          const done = firstBody && result.meta[`${firstBody}.landed`] === true && t >= Number(result.meta[`${firstBody}.stopTime`] ?? result.meta[`${firstBody}.flightTime`]) - 1e-6;
          const miss = Math.abs(land - target);
          const caption = `target ${trim(target, 1)} m`;
          const verdict = done ? (miss <= 1 ? "Hit!" : `${trim(miss, 1)} m ${land < target ? "short" : "long"}`) : null;
          const half = Math.max(textWidth(caption, notePx), verdict ? textWidth(verdict, handPx, "hand") : 0) / 2 + 6;
          const cx = Math.min(W - half - 4, Math.max(half + 4, tx));
          const blockH = notePx + (verdict ? handPx + 4 : 0);
          const xsT = firstBody ? result.series[`${firstBody}.x`] : [];
          const ysT = firstBody ? result.series[`${firstBody}.y`] : [];
          const shown = xsT.map((x, n) => ({ x: px(x), y: py(ysT[n]) })).slice(0, i + 1).filter((q) => q.x >= cx - half && q.x <= cx + half && q.y < groundY - 1);
          const floorBottom = groundY - 10;
          const clearBelow = shown.every((q) => q.y < floorBottom - blockH - 10);
          const bottomY = clearBelow ? floorBottom : Math.max(top - handPx + blockH, Math.min(...shown.map((q) => q.y)) - 12);
          return (
            <g className="m-target">
              <ellipse cx={tx} cy={groundY} rx={22} ry={6} className="m-target-outer" />
              <ellipse cx={tx} cy={groundY} rx={11} ry={3} className="m-target-inner" />
              {clearBelow ? null : <line x1={tx} x2={tx} y1={bottomY + 4} y2={groundY - 6} className="m-dim" />}
              <text x={cx} y={bottomY} textAnchor="middle" className="m-note-sm">{caption}</text>
              {verdict ? <text x={cx} y={bottomY - notePx - 4} textAnchor="middle" className={`m-hand${miss <= 1 ? "" : " neg"}`}>{verdict}</text> : null}
            </g>
          );
        })() : null}
        {vectors && firstBody ? (() => {
          const k = i;
          const bx = px(result.series[`${firstBody}.x`][k]);
          const by = py(Math.max(minY, result.series[`${firstBody}.y`][k]));
          const vx = result.series[`${firstBody}.vx`][k];
          const vy = result.series[`${firstBody}.vy`][k];
          const scale = 3;
          const vys = result.series[`${firstBody}.vy`];
          const vxs = result.series[`${firstBody}.vx`];
          const k2 = Math.min(vys.length - 1, k + 1);
          const k1 = Math.max(0, k2 - 1);
          const dt = result.times[k2] - result.times[k1] || 1;
          const ax = (vxs[k2] - vxs[k1]) / dt;
          const ay = (vys[k2] - vys[k1]) / dt;
          return (
            <g className="m-vectors">
              <defs>
                <marker id="m-vhead" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L8,4 L0,8 z" className="m-vhead" /></marker>
                <marker id="m-ahead" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L8,4 L0,8 z" className="m-ahead" /></marker>
              </defs>
              {Math.hypot(vx, vy) * scale >= 14 ? <line x1={bx} y1={by} x2={bx + vx * scale} y2={by - vy * scale} className="m-vec total" markerEnd="url(#m-vhead)" /> : null}
              {Math.abs(vx) * scale >= 14 ? <line x1={bx} y1={by} x2={bx + vx * scale} y2={by} className="m-vec comp" markerEnd="url(#m-vhead)" /> : null}
              {Math.abs(vy) * scale >= 14 ? <line x1={bx} y1={by} x2={bx} y2={by - vy * scale} className="m-vec comp" markerEnd="url(#m-vhead)" /> : null}
              {Math.hypot(vx, vy) > 0.01 && Math.hypot(ax, ay) > 1e-6 ? (() => {
                const am = Math.hypot(ax, ay);
                const len = Math.min(60, Math.max(32, am * scale));
                const ux = ax / am;
                const uy = ay / am;
                return (
                  <>
                    <line x1={bx} y1={by} x2={bx + ux * len} y2={by - uy * len} className="m-vec accel" markerEnd="url(#m-ahead)" />
                    <text x={bx + ux * len + 8} y={by - uy * len + 4} className="m-note-sm">a {trim(am, 2)} m/s²</text>
                  </>
                );
              })() : null}
              {Math.hypot(vx, vy) * scale >= 14 ? <text x={bx + vx * scale + 6} y={by - vy * scale - 6} className="m-note-sm">v {trim(Math.hypot(vx, vy), 1)} m/s</text> : null}
            </g>
          );
        })() : null}
        {probe ? (
          <g className="m-probe" pointerEvents="none">
            <circle cx={probe.sx} cy={probe.sy} r={6} className="m-probe-dot" />
            {(() => {
              const lines = [`t ${trim(probe.t, 2)} s`, `across ${trim(probe.x, 2)} m`, `height ${trim(Math.max(0, probe.y), 2)} m`];
              const lineH = notePx * 1.25;
              const boxW = Math.max(...lines.map((l) => textWidth(l, notePx))) + 16;
              const boxH = lines.length * lineH + 10;
              const bx = probe.sx + 10 + boxW > W - 4 ? probe.sx - 10 - boxW : probe.sx + 10;
              const by = Math.max(4, probe.sy - boxH - 6);
              return (
                <>
                  <rect x={bx} y={by} width={boxW} height={boxH} className="m-probe-box" />
                  {lines.map((l, n) => (
                    <text key={n} x={bx + 8} y={by + 4 + lineH * (n + 1) - notePx * 0.25} className="m-note-sm">{l}</text>
                  ))}
                </>
              );
            })()}
          </g>
        ) : null}
      </svg>
      <div className="m-stage-bar">
        <span className="m-small muted">{angleVar ? "Drag the launcher to aim. Point at the path to read it." : "Point at the path to read it."}</span>
        <button type="button" className={`btn small ghost${vectors ? " on" : ""}`} aria-pressed={vectors} onClick={() => setVectors((v) => !v)}>Velocity arrows</button>
      </div>
    </div>
  );
}
