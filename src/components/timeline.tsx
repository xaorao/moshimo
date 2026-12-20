"use client";

import { useEffect } from "react";
import { useStore } from "zustand";
import { primaryDuration, timeAt, type WorldStore } from "@/world/runtime";
import type { RunResult } from "@/engines/types";
import { trim } from "@/world/views/format";

const SPEEDS = [0.25, 0.5, 1, 2, 4];

function mainResult(engines: ReturnType<WorldStore["getState"]>["engines"]): RunResult | null {
  for (const st of Object.values(engines)) if (st.status === "ready" && st.result.times.length > 1) return st.result;
  return null;
}

function unitLabel(u: string): string {
  if (!u) return "";
  if (u === "s") return "s";
  if (u === "rounds") return "round";
  return u.replace(/s$/, "").toLowerCase();
}

export function Timeline({ store, compact }: { store: WorldStore; compact?: boolean }) {
  const progress = useStore(store, (s) => s.progress);
  const playing = useStore(store, (s) => s.playing);
  const speed = useStore(store, (s) => s.speed);
  const engines = useStore(store, (s) => s.engines);
  const branch = useStore(store, (s) => s.branch);
  const marks = useStore(store, (s) => s.marks);
  const result = mainResult(engines);
  const duration = primaryDuration(engines);
  const disabled = !result || duration <= 0;

  useEffect(() => {
    if (compact) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const isScrub = el?.getAttribute("aria-label") === "Time";
      if (el && !isScrub && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable || el.getAttribute("role") === "slider" || el.tagName === "BUTTON")) return;
      if (isScrub && e.key !== " " && e.code !== "Space") return;
      const st = store.getState();
      if (e.code === "Space") {
        e.preventDefault();
        st.toggle();
      } else if (e.key === "ArrowRight") {
        st.pause();
        st.setProgress(st.progress + 0.02);
      } else if (e.key === "ArrowLeft") {
        st.pause();
        st.setProgress(st.progress - 0.02);
      } else if (e.key === "]") {
        st.setSpeed(SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(st.speed) + 1)] ?? 1);
      } else if (e.key === "[") {
        st.setSpeed(SPEEDS[Math.max(0, SPEEDS.indexOf(st.speed) - 1)] ?? 1);
      } else if (e.key === "Home") {
        st.setProgress(0);
      } else if (e.key === "End") {
        st.setProgress(1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [store, compact]);

  const states = Object.values(engines);
  const settled = states.length > 0 && states.every((e) => e.status !== "running");
  if (result && result.times.length <= 1) return null;
  if (!result && (settled || states.length === 0)) return null;
  const t = result ? timeAt(result, progress) : 0;
  const t1 = result ? result.times[result.times.length - 1] : 0;
  const unit = result ? unitLabel(result.timeUnit) : "";
  const events = result?.events ?? [];
  const t0 = result?.times[0] ?? 0;
  return (
    <div className={`m-timeline${compact ? " compact" : ""}`} role="group" aria-label="Timeline">
      <button
        type="button"
        className="btn icon-btn"
        onClick={() => store.getState().toggle()}
        disabled={disabled}
        aria-label={playing ? "Pause" : progress >= 1 ? "Replay" : "Play"}
        title={playing ? "Pause (space)" : "Play (space)"}
      >
        {playing ? (
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><rect x="2" y="1" width="3.5" height="12" fill="currentColor" /><rect x="8.5" y="1" width="3.5" height="12" fill="currentColor" /></svg>
        ) : progress >= 1 ? (
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M7 2a5 5 0 1 1-4.6 3" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M1 1.5v4h4" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
        ) : (
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 1.5v11l9-5.5z" fill="currentColor" /></svg>
        )}
      </button>
      {!compact ? (
        <button type="button" className="btn icon-btn ghost" onClick={() => { store.getState().pause(); store.getState().setProgress(0); }} disabled={disabled} aria-label="Back to the start" title="Back to the start (Home)">
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><rect x="1.5" y="2" width="1.8" height="10" fill="currentColor" /><path d="M12 2v10L4.5 7z" fill="currentColor" /></svg>
        </button>
      ) : null}
      <div className="m-scrub">
        <input
          type="range"
          min={0}
          max={1000}
          step={1}
          value={Math.round(progress * 1000)}
          disabled={disabled}
          aria-label="Time"
          aria-valuetext={`${trim(t, 2)} ${unit}`}
          onChange={(e) => {
            store.getState().pause();
            store.getState().setProgress(Number(e.target.value) / 1000);
          }}
        />
        <div className="m-scrub-marks" aria-hidden="true">
          {events.map((ev, i) => (
            <span key={i} className="m-scrub-event" style={{ left: `${((ev.time - t0) / (t1 - t0 || 1)) * 100}%` }} title={`${ev.label} · ${trim(ev.time, 2)} ${unit}`} />
          ))}
          {Object.values(
            marks.reduce<Record<string, { progress: number; label: string; count: number }>>((acc, m) => {
              const k = (Math.round(m.progress * 200) / 200).toFixed(3);
              const cur = acc[k];
              acc[k] = cur ? { ...cur, count: cur.count + 1 } : { progress: m.progress, label: m.label, count: 1 };
              return acc;
            }, {}),
          ).map((m, i) => (
            <button
              type="button"
              key={`n${i}`}
              className="m-scrub-note"
              style={{ left: `${m.progress * 100}%` }}
              title={m.count > 1 ? `${m.label} (+${m.count - 1} more)` : m.label}
              aria-label={`Jump to ${m.count > 1 ? `${m.count} notes` : "note"}: ${m.label}`}
              onClick={() => {
                store.getState().pause();
                store.getState().setProgress(m.progress);
              }}
            />
          ))}
          {branch ? <span className="m-scrub-branch" style={{ left: `${((branch.from - t0) / (t1 - t0 || 1)) * 100}%` }} title={`Branch from ${trim(branch.from, 2)} ${unit}`} /> : null}
        </div>
      </div>
      <span className="m-time num" aria-live="off">
        {unit === "s" ? `${trim(t, 2)} s` : `${unit} ${trim(t, 1)}`}
        <span className="muted"> / {trim(t1, unit === "s" ? 2 : 0)}</span>
      </span>
      {!compact ? (
        <label className="m-speed">
          <span className="sr-only">Speed</span>
          <select value={speed} onChange={(e) => store.getState().setSpeed(Number(e.target.value))} aria-label="Speed">
            {SPEEDS.map((s) => (
              <option key={s} value={s}>{s}×</option>
            ))}
          </select>
        </label>
      ) : null}
    </div>
  );
}
