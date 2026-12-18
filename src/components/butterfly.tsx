"use client";

import { useEffect, useMemo, useState } from "react";
import { engineJobs, evaluateProgram, parseProgram } from "@/world/validate";
import { runInWorker } from "@/engines/client";
import { resolveRef, type EngineState, type Moment } from "@/world/runtime";
import { formatValue } from "@/world/views/format";
import { isNode } from "@/world/specs";
import { prettyName } from "@/lib/state";

interface Target {
  ref: string;
  label: string;
  at: Moment;
  unit?: string;
}

interface Bar {
  name: string;
  low: number | null;
  high: number | null;
  base: number;
  lowInput: number;
  highInput: number;
}

function targetsOf(program: string): Target[] {
  const parsed = parseProgram(program);
  const out: Target[] = [];
  const seen = new Set<string>();
  const walk = (n: unknown) => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (!isNode(n)) return;
    if ((n.typeName === "Readout" || n.typeName === "Status") && typeof n.props.ref === "string") {
      const at = (n.props.at as Moment) ?? "end";
      const key = `${n.props.ref}@${String(at)}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push({ ref: n.props.ref, label: String(n.props.label ?? n.props.ref), at: at === "now" ? "end" : at, unit: typeof n.props.unit === "string" ? n.props.unit : undefined });
      }
    }
    Object.values(n.props).forEach(walk);
  };
  walk(parsed.root);
  return out;
}

async function runWith(program: string, overrides: Record<string, unknown>): Promise<Record<string, EngineState>> {
  const parsed = parseProgram(program);
  const ev = evaluateProgram(parsed, overrides);
  const out: Record<string, EngineState> = {};
  if (!ev.root) return out;
  for (const { id, job } of engineJobs(ev.root)) {
    if (!job) continue;
    const r = await runInWorker(job);
    out[id] = r.ok ? { status: "ready", result: r.result, ms: r.ms } : { status: "error", error: r.error };
  }
  return out;
}

export function controlLabels(program: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (n: unknown) => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (!isNode(n)) return;
    if (["Slider", "Toggle", "Choice"].includes(n.typeName)) {
      const v = n.props.value as { k?: string; n?: string } | undefined;
      if (v && v.k === "StateRef" && v.n && typeof n.props.label === "string") out[v.n] = n.props.label;
    }
    Object.values(n.props).forEach(walk);
  };
  walk(parseProgram(program).root);
  return out;
}

export function Butterfly({ program, state }: { program: string; state: Record<string, unknown> }) {
  const targets = useMemo(() => targetsOf(program), [program]);
  const labels = useMemo(() => controlLabels(program), [program]);
  const [targetIdx, setTargetIdx] = useState(0);
  const [traced, setTraced] = useState<{ want: string; bars: Bar[] } | null>(null);
  const target = targets[targetIdx];
  const numericVars = useMemo(() => {
    const decl = parseProgram(program).stateDeclarations ?? {};
    return Object.keys(decl).filter((k) => typeof (state[k] ?? decl[k]) === "number");
  }, [program, state]);
  const stateKey = JSON.stringify(state);
  const want = `${targetIdx}|${stateKey}|${program}`;
  const bars = traced?.bars ?? null;
  const busy = !!target && traced?.want !== want;

  useEffect(() => {
    if (!target) return;
    let live = true;
    (async () => {
      const decl = parseProgram(program).stateDeclarations ?? {};
      const current: Record<string, unknown> = { ...decl, ...state };
      const baseEngines = await runWith(program, current);
      const base = resolveRef(baseEngines, target.ref, 1, target.at).value;
      if (base === null) {
        if (live) setTraced({ want, bars: [] });
        return;
      }
      const out: Bar[] = [];
      for (const name of numericVars) {
        const v = Number(current[name]);
        const delta = v === 0 ? 1 : Math.abs(v) * 0.2;
        const lowInput = v - delta;
        const highInput = v + delta;
        const lowE = await runWith(program, { ...current, [name]: lowInput });
        const highE = await runWith(program, { ...current, [name]: highInput });
        out.push({ name, base, lowInput, highInput, low: resolveRef(lowE, target.ref, 1, target.at).value, high: resolveRef(highE, target.ref, 1, target.at).value });
        if (!live) return;
      }
      out.sort((a, b) => Math.max(Math.abs((b.low ?? base) - base), Math.abs((b.high ?? base) - base)) - Math.max(Math.abs((a.low ?? base) - base), Math.abs((a.high ?? base) - base)));
      if (live) setTraced({ want, bars: out });
    })();
    return () => {
      live = false;
    };
  }, [program, stateKey, target, numericVars, state, want]);

  if (!targets.length) return <p className="m-small muted">This world has no single number to trace. Add a Readout to see what drives it.</p>;
  const base = bars?.[0]?.base ?? null;
  const span = bars && base !== null ? Math.max(1e-9, ...bars.flatMap((b) => [Math.abs((b.low ?? base) - base), Math.abs((b.high ?? base) - base)])) : 1;
  const fmt = (x: number | null) => {
    const f = formatValue(x, { unit: target?.unit });
    return `${f.text}${f.unit ? " " + f.unit : ""}`;
  };
  return (
    <section className="m-butterfly" aria-label="What matters most">
      <div className="m-butterfly-head">
        <label>
          <span className="label">Trace</span>
          <select value={targetIdx} onChange={(e) => setTargetIdx(Number(e.target.value))}>
            {targets.map((t, i) => (
              <option key={`${t.ref}-${i}`} value={i}>{t.label}</option>
            ))}
          </select>
        </label>
        <span className="m-small muted">Each setting moved 20% down and up, everything else held. {base !== null ? `Now: ${fmt(base)}.` : ""}</span>
      </div>
      {busy && !bars ? <p className="m-small muted">Running {numericVars.length * 2} versions…</p> : null}
      {bars && !bars.length ? <p className="m-small muted">No numeric settings to vary.</p> : null}
      {bars && bars.length && base !== null ? (
        <ul className="m-tornado">
          {bars.map((b) => {
            const lo = (b.low ?? base) - base;
            const hi = (b.high ?? base) - base;
            const w = (d: number) => `${(Math.abs(d) / span) * 50}%`;
            return (
              <li key={b.name}>
                <span className="m-tor-name">{labels[b.name] ?? prettyName(b.name)}</span>
                <span className="m-tor-track" aria-hidden="true">
                  <i className={lo < 0 ? "neg" : "pos"} style={{ width: w(lo), [lo < 0 ? "right" : "left"]: "50%" }} />
                  <i className={hi < 0 ? "neg" : "pos"} style={{ width: w(hi), [hi < 0 ? "right" : "left"]: "50%" }} />
                  <b />
                </span>
                <span className="m-tor-vals m-small">
                  −20% → {fmt(b.low)} · +20% → {fmt(b.high)}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
