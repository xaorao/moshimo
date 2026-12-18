"use client";

import { useEffect, useMemo, useRef } from "react";
import { useIsStreaming } from "@openuidev/react-lang";
import { evaluate, type ElementNode } from "@openuidev/lang-core";
import { runInWorker } from "@/engines/client";
import type { EngineJob } from "@/engines/run";
import { decisionSpec, gameSpec, modelSpec, motionSpec, nodes, provenanceOf } from "../specs";
import type { InputInfo, ModelInfo } from "../runtime";
import { useWorld, useWorldStore } from "./context";

type Props = Record<string, unknown>;

function refsIn(formula: unknown): string[] {
  if (typeof formula !== "string") return [];
  return [...formula.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1].trim());
}

function modelInfo(p: Props): ModelInfo {
  const inputs: InputInfo[] = [];
  const links: { from: string; to: string }[] = [];
  const graph: ModelInfo["nodes"] = [];
  for (const el of nodes(p.parts)) {
    const q = el.props;
    const name = String(q.name ?? "");
    if (el.typeName === "Variable" || el.typeName === "Stock") {
      const value = el.typeName === "Variable" ? q.value : q.initial;
      inputs.push({ name, value: (value as number | string) ?? "", units: q.units ? String(q.units) : undefined, provenance: provenanceOf(q.source) });
      graph.push({ name, type: el.typeName.toLowerCase(), formula: typeof value === "string" ? value : undefined });
      for (const r of refsIn(value)) links.push({ from: r, to: name });
    } else if (el.typeName === "Flow") {
      graph.push({ name, type: "flow", formula: typeof q.rate === "string" ? q.rate : undefined });
      for (const r of refsIn(q.rate)) links.push({ from: r, to: name });
      if (q.from) links.push({ from: String(q.from), to: name });
      if (q.to) links.push({ from: name, to: String(q.to) });
    } else if (el.typeName === "Lookup") {
      graph.push({ name, type: "lookup" });
      if (q.input) links.push({ from: String(q.input), to: name });
    } else if (el.typeName === "Event") {
      graph.push({ name, type: "event", formula: String(q.action ?? "") });
      for (const r of refsIn(q.action)) links.push({ from: name, to: r });
    } else if (el.typeName === "Agents") {
      graph.push({ name, type: "agents" });
    }
  }
  return { kind: "model", inputs, links, nodes: graph };
}

function hasStateRef(node: unknown): boolean {
  if (!node || typeof node !== "object") return false;
  if ((node as { k?: string }).k === "StateRef") return true;
  return Object.values(node as Record<string, unknown>).some((v) => (Array.isArray(v) ? v.some(hasStateRef) : hasStateRef(v)));
}

function evalWith(node: unknown, state: Record<string, unknown>): unknown {
  try {
    return evaluate(node as never, { getState: (n: string) => state[n], resolveRef: () => undefined });
  } catch {
    return undefined;
  }
}

function useEngine(id: string, job: EngineJob | null, info: ModelInfo | null) {
  const store = useWorldStore();
  const streaming = useIsStreaming();
  const key = useMemo(() => (job ? JSON.stringify(job) : ""), [job]);
  const infoKey = useMemo(() => (info ? JSON.stringify(info) : ""), [info]);
  const seq = useRef(0);

  useEffect(() => {
    if (!id || !info) return;
    store.getState().setModel(id, info);
  }, [id, infoKey, store, info]);

  const lastStreamRun = useRef(0);
  useEffect(() => {
    if (!id || !job) return;
    const now = Date.now();
    if (streaming && now - lastStreamRun.current < 450) return;
    if (streaming) lastStreamRun.current = now;
    const mine = ++seq.current;
    store.getState().setJob(id, job);
    const prev = store.getState().engines[id];
    if (!streaming && (!prev || prev.status === "error")) store.getState().setEngine(id, { status: "running" });
    const handle = requestAnimationFrame(() => {
      runInWorker(job).then((out) => {
        if (mine !== seq.current) return;
        if (out.ok) store.getState().setEngine(id, { status: "ready", result: out.result, ms: out.ms });
        else if (!streaming) store.getState().setEngine(id, { status: "error", error: out.error });
      });
    });
    return () => cancelAnimationFrame(handle);
  }, [id, key, streaming, store, job]);

  useEffect(() => () => store.getState().dropEngine(id), [id, store]);
}

function EngineStatus({ id, label }: { id: string; label: string }) {
  const st = useWorld((s) => s.engines[id]);
  if (!st || st.status === "ready") return null;
  if (st.status === "running") return <span className="m-engine-chip">Running {label}…</span>;
  return (
    <div className="m-engine-error" role="alert">
      <strong>{label} could not run.</strong> {st.error.message}
      {st.error.hint ? <span className="muted"> {st.error.hint}</span> : null}
    </div>
  );
}

export function ModelView({ props }: { props: Props }) {
  const id = String(props.id ?? "");
  const overrides = useWorld((s) => s.overrides[id]);
  const branch = useWorld((s) => s.branch);
  const ast = useWorld((s) => s.ast[id]) as ElementNode | undefined;
  const spec = useMemo(() => {
    const base = modelSpec(props, overrides && Object.keys(overrides).length ? overrides : undefined);
    if (!branch || !ast) return base;
    const from = branch.times[id];
    if (from === undefined) return base;
    const ov = { ...(base.overrides ?? {}) };
    for (const part of nodes(ast.props?.parts)) {
      const name = String(part.props.name ?? "");
      if (part.typeName === "Variable" || part.typeName === "Flow") {
        const field = part.typeName === "Variable" ? "value" : "rate";
        if (!hasStateRef(part.props[field])) continue;
        const oldRaw = evalWith(part.props[field], branch.base);
        const target = part.typeName === "Variable" ? base.variables.find((x) => x.name === name) : base.flows.find((x) => x.name === name);
        if (!target || (typeof oldRaw !== "number" && typeof oldRaw !== "string")) continue;
        const current = part.typeName === "Variable" ? (target as { value: number | string }).value : (target as { rate: number | string }).rate;
        if (oldRaw === current) continue;
        ov[name] = { value: current, from };
        if (part.typeName === "Variable") (target as { value: number | string }).value = oldRaw;
        else (target as { rate: number | string }).rate = oldRaw;
      } else if (part.typeName === "Stock" && hasStateRef(part.props.initial)) {
        const oldRaw = evalWith(part.props.initial, branch.base);
        const st = base.stocks.find((x) => x.name === name);
        if (st && (typeof oldRaw === "number" || typeof oldRaw === "string")) st.initial = oldRaw;
      }
    }
    return { ...base, overrides: Object.keys(ov).length ? ov : undefined };
  }, [props, overrides, branch, ast, id]);
  const info = useMemo(() => modelInfo(props), [props]);
  useEngine(id, { kind: "model", spec }, info);
  return <EngineStatus id={id} label={`model “${id}”`} />;
}

export function MotionView({ props }: { props: Props }) {
  const id = String(props.id ?? "");
  const branch = useWorld((s) => s.branch);
  const ast = useWorld((s) => s.ast[id]) as ElementNode | undefined;
  const spec = useMemo(() => {
    const current = motionSpec(props);
    if (!branch || !ast || branch.times[id] === undefined) return current;
    const oldG = hasStateRef(ast.props?.gravity) ? evalWith(ast.props.gravity, branch.base) : current.gravity;
    const oldDrag = hasStateRef(ast.props?.drag) ? evalWith(ast.props.drag, branch.base) : current.drag;
    const bodyAst = nodes(ast.props?.bodies);
    const bodies = current.bodies.map((b, i) => {
      const a = bodyAst[i];
      if (!a) return b;
      const out = { ...b };
      for (const k of ["speed", "angle", "mass", "radius", "x", "y"] as const) {
        if (!hasStateRef(a.props[k])) continue;
        const v = evalWith(a.props[k], branch.base);
        if (typeof v === "number") out[k] = v;
      }
      return out;
    });
    const before = { ...current, bodies, gravity: typeof oldG === "number" ? oldG : current.gravity, drag: (typeof oldDrag === "string" ? oldDrag : current.drag) as typeof current.drag };
    const oldWind = hasStateRef(ast.props?.wind) ? evalWith(ast.props.wind, branch.base) : current.wind;
    return { ...before, wind: typeof oldWind === "number" ? oldWind : current.wind, switchAt: { t: branch.times[id], gravity: current.gravity, drag: current.drag, wind: current.wind } };
  }, [props, branch, ast, id]);
  const info = useMemo<ModelInfo>(
    () => ({
      kind: "motion",
      inputs: [
        { name: "Gravity", value: spec.gravity, units: "m/s²", provenance: null },
        ...spec.bodies.flatMap((b) => [
          { name: `${b.name} speed`, value: b.speed ?? 0, units: "m/s", provenance: null },
          { name: `${b.name} angle`, value: b.angle ?? 0, units: "°", provenance: null },
          { name: `${b.name} mass`, value: b.mass, units: "kg", provenance: null },
        ]),
      ],
      links: [],
      nodes: [],
    }),
    [spec],
  );
  useEngine(id, { kind: "motion", spec }, info);
  return <EngineStatus id={id} label={`motion “${id}”`} />;
}

export function GameView({ props }: { props: Props }) {
  const id = String(props.id ?? "");
  const spec = useMemo(() => gameSpec(props), [props]);
  const info = useMemo<ModelInfo>(() => ({ kind: "game", inputs: [{ name: "Rounds", value: spec.rounds, provenance: null }, { name: "Noise", value: spec.noise ?? 0, provenance: null }], links: [], nodes: [] }), [spec]);
  useEngine(id, { kind: "game", spec }, info);
  return <EngineStatus id={id} label={`game “${id}”`} />;
}

export function DecisionView({ props }: { props: Props }) {
  const id = String(props.id ?? "");
  const spec = useMemo(() => decisionSpec(props), [props]);
  const info = useMemo<ModelInfo>(() => ({ kind: "decision", inputs: spec.nodes.filter((n) => n.value !== undefined || n.probability !== undefined).map((n) => ({ name: n.label, value: n.value ?? n.probability ?? 0, units: n.value !== undefined ? spec.unit : "probability", provenance: null })), links: [], nodes: [] }), [spec]);
  useEngine(id, { kind: "decision", spec }, info);
  return <EngineStatus id={id} label={`decision “${id}”`} />;
}

export function PassiveEngineView({ props, kind }: { props: Props; kind: "conversation" | "sandbox" }) {
  const store = useWorldStore();
  const streaming = useIsStreaming();
  const id = String(props.id ?? "");
  const key = JSON.stringify(props);
  useEffect(() => {
    if (!id || streaming) return;
    store.getState().setModel(id, { kind, inputs: [], links: [], nodes: [] });
    if (kind === "conversation") {
      store.getState().setJob(`${id}:conversation`, props);
      store.getState().setEngine(id, { status: "ready", ms: 0, result: { engine: id, times: [0], timeUnit: "", series: {}, units: {}, labels: {}, events: [], meta: { kind: "conversation" } } });
    } else {
      store.getState().setJob(`${id}:sandbox`, {
        code: String(props.code ?? ""),
        outputs: Array.isArray(props.outputs) ? props.outputs.map(String) : [],
        duration: Number(props.duration ?? 10),
        dt: Number(props.dt ?? 0),
      });
    }
  }, [id, kind, store, key, streaming, props]);
  return null;
}
