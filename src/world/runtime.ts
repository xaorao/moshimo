import { createStore, type StoreApi } from "zustand/vanilla";
import { EngineError, indexAt, valueAt, type Override, type RunEvent, type RunResult } from "@/engines/types";

export type EngineState =
  | { status: "running" }
  | { status: "ready"; result: RunResult; ms: number }
  | { status: "error"; error: { message: string; element?: string; hint?: string } };

export interface Prediction {
  key: string;
  guess: number;
  actual?: number;
  correct?: boolean;
}

export interface InputInfo {
  name: string;
  value: number | string;
  units?: string;
  provenance: { kind: "sourced" | "estimated" | "derived"; text: string; url?: string; fetched?: string } | null;
}

export interface ModelInfo {
  kind: "model" | "motion" | "game" | "decision" | "conversation" | "sandbox";
  inputs: InputInfo[];
  links: { from: string; to: string }[];
  nodes: { name: string; type: string; formula?: string }[];
}

export interface Branch {
  progress: number;
  from: number;
  times: Record<string, number>;
  base: Record<string, unknown>;
}

export interface WorldState {
  engines: Record<string, EngineState>;
  models: Record<string, ModelInfo>;
  overrides: Record<string, Record<string, Override>>;
  jobs: Record<string, unknown>;
  completed: boolean;
  branch: Branch | null;
  ast: Record<string, unknown>;
  setBranch(b: Branch | null): void;
  setAst(id: string, ast: unknown): void;
  setJob(id: string, job: unknown): void;
  setModel(id: string, info: ModelInfo): void;
  setOverride(engine: string, name: string, o: Override | null): void;
  clearOverrides(): void;
  progress: number;
  playing: boolean;
  speed: number;
  loop: boolean;
  predictions: Record<string, Prediction>;
  marks: { progress: number; label: string }[];
  setEngine(id: string, s: EngineState): void;
  dropEngine(id: string): void;
  setProgress(p: number): void;
  play(): void;
  pause(): void;
  toggle(): void;
  setSpeed(s: number): void;
  predict(key: string, guess: number): void;
  settle(key: string, actual: number, correct: boolean): void;
  mark(label: string): void;
}

export type WorldStore = StoreApi<WorldState>;

export function createWorldStore(initial?: Partial<Pick<WorldState, "progress" | "speed" | "overrides">>): WorldStore {
  return createStore<WorldState>((set, get) => ({
    engines: {},
    models: {},
    overrides: initial?.overrides ?? {},
    jobs: {},
    completed: false,
    branch: null,
    ast: {},
    setBranch: (b) => set({ branch: b }),
    setAst: (id, ast) => set((st) => ({ ast: { ...st.ast, [id]: ast } })),
    setJob: (id, job) => set((st) => ({ jobs: { ...st.jobs, [id]: job } })),
    setModel: (id, info) => set((st) => ({ models: { ...st.models, [id]: info } })),
    setOverride: (engine, name, o) =>
      set((st) => {
        const cur = { ...(st.overrides[engine] ?? {}) };
        if (o) cur[name] = o;
        else delete cur[name];
        return { overrides: { ...st.overrides, [engine]: cur } };
      }),
    clearOverrides: () => set({ overrides: {} }),
    progress: initial?.progress ?? 0,
    playing: false,
    speed: initial?.speed ?? 1,
    loop: false,
    predictions: {},
    marks: [],
    setEngine: (id, s) => set((st) => ({ engines: { ...st.engines, [id]: s } })),
    dropEngine: (id) =>
      set((st) => {
        const next = { ...st.engines };
        delete next[id];
        return { engines: next };
      }),
    setProgress: (p) => set((st) => ({ progress: Math.min(1, Math.max(0, p)), completed: st.completed || p >= 1 })),
    play: () => set((st) => ({ playing: true, progress: st.progress >= 1 ? 0 : st.progress })),
    pause: () => set({ playing: false }),
    toggle: () => (get().playing ? get().pause() : get().play()),
    setSpeed: (s) => set({ speed: s }),
    predict: (key, guess) => set((st) => ({ predictions: { ...st.predictions, [key]: { key, guess } } })),
    settle: (key, actual, correct) =>
      set((st) => ({ predictions: { ...st.predictions, [key]: { ...st.predictions[key], actual, correct } } })),
    mark: (label) => set((st) => ({ marks: [...st.marks, { progress: st.progress, label }] })),
  }));
}

export function toEngineError(err: unknown): { message: string; element?: string; hint?: string } {
  if (err instanceof EngineError) return { message: err.message, element: err.element, hint: err.hint };
  if (err instanceof Error) return { message: err.message };
  return { message: String(err) };
}

export function splitRef(ref: string): { engine: string; key: string } {
  const i = ref.indexOf(".");
  if (i < 0) return { engine: ref, key: "" };
  return { engine: ref.slice(0, i), key: ref.slice(i + 1) };
}

export function timeAt(result: RunResult, progress: number): number {
  const t0 = result.times[0] ?? 0;
  const t1 = result.times[result.times.length - 1] ?? 0;
  return t0 + (t1 - t0) * progress;
}

export type Moment = "now" | "end" | "peak" | "low" | "start" | number;

export interface Resolved {
  value: number | null;
  unit?: string;
  label?: string;
  time?: number;
  missing?: string;
}

export function resolveRef(engines: Record<string, EngineState>, ref: string, progress: number, at: Moment = "now"): Resolved {
  const { engine, key } = splitRef(ref);
  const st = engines[engine];
  if (!st) return { value: null, missing: `No engine named "${engine}".` };
  if (st.status !== "ready") return { value: null };
  const r = st.result;
  if (key in r.meta && typeof r.meta[key] === "number") {
    const done = progress >= 1 || at !== "now";
    const body = key.split(".")[0];
    const firstContact = /\.(impactSpeed|flightTime)$/.test(key);
    const metaTime = r.meta[`${body}.${firstContact ? "flightTime" : "stopTime"}`] ?? r.meta[`${body}.flightTime`];
    const reached = typeof metaTime === "number" ? timeAt(r, progress) >= metaTime - 1e-9 : done;
    return { value: at === "now" && !reached ? null : (r.meta[key] as number), unit: r.units[key] };
  }
  const s = r.series[key];
  if (!s) {
    const known = Object.keys(r.series).concat(Object.keys(r.meta).filter((k) => typeof r.meta[k] === "number"));
    return { value: null, missing: `"${key}" is not in ${engine}. Known: ${known.slice(0, 12).join(", ")}` };
  }
  const unit = r.units[key];
  const label = r.labels[key];
  if (at === "end") return { value: s[s.length - 1], unit, label, time: r.times[r.times.length - 1] };
  if (at === "start") return { value: s[0], unit, label, time: r.times[0] };
  if (at === "peak" || at === "low") {
    let bi = 0;
    for (let i = 1; i < s.length; i++) if (at === "peak" ? s[i] > s[bi] : s[i] < s[bi]) bi = i;
    return { value: s[bi], unit, label, time: r.times[bi] };
  }
  const t = typeof at === "number" ? at : timeAt(r, progress);
  return { value: valueAt(r, key, t), unit, label, time: t };
}

export function eventsBefore(result: RunResult, progress: number): RunEvent[] {
  const t = timeAt(result, progress);
  return result.events.filter((e) => e.time <= t + 1e-9);
}

export function seriesUpTo(result: RunResult, key: string, progress: number): { t: number[]; v: number[] } {
  const s = result.series[key] ?? [];
  const tNow = timeAt(result, progress);
  const i = indexAt(result.times, tNow);
  return { t: result.times.slice(0, i + 1), v: s.slice(0, i + 1) };
}

export function primaryDuration(engines: Record<string, EngineState>): number {
  for (const st of Object.values(engines)) {
    if (st.status !== "ready") continue;
    const r = st.result;
    if (r.meta.kind === "mechanics") return Math.max(1.5, (r.times.at(-1) ?? 1) * 1.0);
    if (r.meta.kind === "game") return Math.min(12, Math.max(4, r.times.length * 0.25));
    if (r.meta.kind === "decision") return 0;
    return 12;
  }
  return 12;
}

export function statusOf(engines: Record<string, EngineState>, props: Record<string, unknown>, progress: number): "good" | "bad" | "wait" {
  const at = (props.at ?? "now") as Moment;
  const v = resolveRef(engines, String(props.ref ?? ""), progress, at).value;
  const th = props.threshold;
  const t = typeof th === "string" && th.trim() && !Number.isFinite(Number(th)) ? resolveRef(engines, th, progress, at).value : Number(th ?? 0);
  if (v === null || t === null || !Number.isFinite(t)) return "wait";
  const op = String(props.op ?? ">");
  const ok = op === ">" ? v > t : op === ">=" ? v >= t : op === "<" ? v < t : v <= t;
  return ok ? "good" : "bad";
}
