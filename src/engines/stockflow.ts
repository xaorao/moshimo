import { Model, type Primitive, type Results } from "simulation";
import { EngineError, type Override, type RunEvent, type RunResult, type TimeUnit } from "./types";
import { withSeed } from "./rng";

export interface StockSpec {
  name: string;
  initial: number | string;
  units?: string;
  nonNegative?: boolean;
  delay?: number;
}

export interface FlowSpec {
  name: string;
  from: string | null;
  to: string | null;
  rate: number | string;
  units?: string;
  nonNegative?: boolean;
}

export interface VariableSpec {
  name: string;
  value: number | string;
  units?: string;
}

export interface TableSpec {
  name: string;
  points: [number, number][];
  input?: string;
}

export interface EventSpec {
  name: string;
  trigger: "at" | "every" | "when" | "chance";
  value: number | string;
  action: string;
}

export interface StateSpec {
  name: string;
  start: boolean | number | string;
}

export interface TransitionSpec {
  from: string;
  to: string;
  trigger: "chance" | "after" | "when";
  value: number | string;
}

export interface AgentsSpec {
  name: string;
  count: number;
  states: StateSpec[];
  transitions: TransitionSpec[];
  network?: "none" | "random";
  contactChance?: number;
}

export interface StockFlowSpec {
  id: string;
  timeUnit: TimeUnit;
  length: number;
  step?: number;
  start?: number;
  algorithm?: "RK4" | "Euler";
  seed?: number;
  stocks: StockSpec[];
  flows: FlowSpec[];
  variables: VariableSpec[];
  tables?: TableSpec[];
  events?: EventSpec[];
  agents?: AgentsSpec[];
  overrides?: Record<string, Override>;
}

const REF = /\[([^\]]+)\]/g;

function refsOf(formula: number | string): string[] {
  if (typeof formula !== "string") return [];
  const out: string[] = [];
  for (const m of formula.matchAll(REF)) out.push(m[1].trim());
  return out;
}

function asFormula(v: number | string): string | number {
  if (typeof v === "number") return v;
  const t = v.trim();
  if (t === "") return 0;
  return t;
}

function toNumber(v: unknown): number {
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (v && typeof v === "object") {
    const o = v as { value?: unknown; current?: unknown };
    if (typeof o.value === "number") return o.value;
    if (typeof o.current === "number") return o.current;
  }
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

function overrideFormula(base: number | string, o: Override, unit: TimeUnit): string {
  const old = typeof base === "number" ? String(base) : `(${base})`;
  const next = typeof o.value === "number" ? String(o.value) : `(${o.value})`;
  return `IfThenElse(Time() - TimeStart() < {${o.from} ${unit}}, ${old}, ${next})`;
}

function validName(name: string, engine: string): string {
  const n = name.trim();
  if (!n) throw new EngineError("A primitive has an empty name.", engine);
  if (/[[\]{}]/.test(n)) throw new EngineError(`Name "${n}" may not contain brackets.`, engine, n);
  return n;
}

function prims_limit(spec: StockFlowSpec): number {
  return spec.stocks.length + spec.flows.length + spec.variables.length + (spec.tables?.length ?? 0) + (spec.events?.length ?? 0);
}

export function runStockFlow(spec: StockFlowSpec): RunResult {
  const engine = spec.id;
  if (!(spec.length > 0)) throw new EngineError("Run length must be greater than zero.", engine, "length");
  const step = spec.step && spec.step > 0 ? spec.step : Math.max(spec.length / 200, 1e-6);
  const steps = spec.length / step;
  if (steps > 20000) throw new EngineError(`Too many time steps (${Math.round(steps)}). Use a larger step.`, engine, "step");

  const m = new Model({
    timeStart: spec.start ?? 0,
    timeLength: spec.length,
    timeStep: step,
    algorithm: (spec.events?.length ?? 0) > 0 ? "Euler" : spec.algorithm ?? "RK4",
    timeUnits: spec.timeUnit,
  });

  const prims = new Map<string, Primitive>();
  const formulas = new Map<string, (number | string)[]>();
  const units: Record<string, string> = {};
  const labels: Record<string, string> = {};
  const overrides = spec.overrides ?? {};

  const register = (name: string, p: Primitive, fs: (number | string)[], unit?: string) => {
    if (prims.has(name)) throw new EngineError(`Two primitives are named "${name}".`, engine, name, "Give each stock, flow and variable a unique name.");
    prims.set(name, p);
    formulas.set(name, fs);
    if (unit) units[name] = unit;
    labels[name] = name;
  };

  const withOverride = (name: string, value: number | string): number | string => {
    const o = overrides[name];
    return o ? overrideFormula(value, o, spec.timeUnit) : asFormula(value);
  };

  for (const s of spec.stocks) {
    const name = validName(s.name, engine);
    const p = m.Stock({
      name,
      initial: asFormula(s.initial),
      nonNegative: s.nonNegative ?? false,
      ...(s.delay && s.delay > 0 ? { type: "Conveyor" as const, delay: s.delay } : {}),
    });
    register(name, p, [s.initial], s.units);
  }

  for (const v of spec.variables) {
    const name = validName(v.name, engine);
    const value = withOverride(name, v.value);
    register(name, m.Variable({ name, value }), [value], v.units);
  }

  for (const t of spec.tables ?? []) {
    const name = validName(t.name, engine);
    if (t.points.length < 2) throw new EngineError(`Table "${name}" needs at least two points.`, engine, name);
    const input = t.input ? prims.get(t.input) : undefined;
    if (t.input && !input) throw new EngineError(`Table "${name}" reads "${t.input}", which does not exist.`, engine, name);
    const p = m.Converter({
      name,
      input: input ?? "Time",
      values: t.points.map(([x, y]) => ({ x, y })),
      interpolation: "Linear",
    });
    if (input) m.Link(input, p);
    register(name, p, []);
  }

  for (const f of spec.flows) {
    const name = validName(f.name, engine);
    const from = f.from ? prims.get(f.from) : null;
    const to = f.to ? prims.get(f.to) : null;
    if (f.from && !from) throw new EngineError(`Flow "${name}" starts at "${f.from}", which is not a stock.`, engine, name);
    if (f.to && !to) throw new EngineError(`Flow "${name}" ends at "${f.to}", which is not a stock.`, engine, name);
    const rate = withOverride(name, f.rate);
    const p = m.Flow(from ?? null, to ?? null, { name, rate, nonNegative: f.nonNegative ?? false });
    register(name, p, [rate], f.units);
  }

  const agentCounts: { key: string; prim: Primitive }[] = [];
  if ((spec.agents ?? []).length > 5) throw new EngineError("Use at most 5 agent groups.", engine);
  const agentSteps = (spec.agents ?? []).reduce((acc, a) => acc + Math.max(0, a.count) * steps, 0);
  if (agentSteps > 2_000_000) throw new EngineError(`Too much agent work (${Math.round(agentSteps).toLocaleString("en-IN")} agent-steps). Use fewer agents or a larger step.`, engine, undefined, "Keep agents × steps under 2,000,000.");
  if ((spec.events ?? []).length > 50) throw new EngineError("Use at most 50 events.", engine);
  if (prims_limit(spec) > 400) throw new EngineError("Too many model parts (over 400).", engine);
  for (const a of spec.agents ?? []) {
    const name = validName(a.name, engine);
    if (!(a.count > 0) || a.count > 5000) throw new EngineError(`Agents "${name}" count must be between 1 and 5000.`, engine, name);
    const agent = m.Agent({ name: `${name} Agent` });
    const states = new Map<string, Primitive>();
    for (const st of a.states) {
      const sname = validName(st.name, engine);
      let start: string | boolean;
      if (typeof st.start === "number") start = `Rand() < ${st.start}`;
      else start = st.start;
      const sp = agent.State({ name: sname, startActive: start });
      states.set(sname, sp);
    }
    for (const st of a.states) {
      if (typeof st.start === "string") {
        for (const r of refsOf(st.start)) {
          const other = states.get(r);
          if (other) agent.Link(other, states.get(st.name)!);
        }
      }
    }
    for (const tr of a.transitions) {
      const from = states.get(tr.from);
      const to = states.get(tr.to);
      if (!from || !to) throw new EngineError(`Transition ${tr.from} → ${tr.to} uses an unknown state.`, engine, name);
      const trigger = tr.trigger === "chance" ? "Probability" : tr.trigger === "after" ? "Timeout" : "Condition";
      agent.Transition(from, to, { trigger, value: asFormula(tr.value), repeat: true, recalculate: true });
    }
    const pop = m.Population({
      name,
      populationSize: Math.round(a.count),
      agentBase: agent,
      networkType: a.network === "random" ? "Random" : "None",
    });
    m.Link(agent, pop);
    prims.set(name, pop);
    for (const st of a.states) {
      const key = `${name}.${st.name}`;
      const v = m.Variable({ name: key, value: `[${name}].FindState([${st.name}]).Count()` });
      m.Link(pop, v);
      prims.set(key, v);
      labels[key] = `${st.name} (${name})`;
      units[key] = "agents";
      agentCounts.push({ key, prim: v });
    }
  }

  for (const [name, fs] of formulas) {
    const target = prims.get(name)!;
    for (const f of fs) {
      for (const r of refsOf(f)) {
        if (r === name) continue;
        const src = prims.get(r);
        if (!src) {
          throw new EngineError(
            `"${name}" uses [${r}], which does not exist.`,
            engine,
            name,
            `Known names: ${[...prims.keys()].slice(0, 30).join(", ")}`,
          );
        }
        try {
          m.Link(src, target);
        } catch {
          continue;
        }
      }
    }
  }

  const eventLog: RunEvent[] = [];
  for (const e of spec.events ?? []) {
    const name = validName(e.name, engine);
    const trigger = e.trigger === "chance" ? "Probability" : e.trigger === "when" ? "Condition" : "Timeout";
    const action = m.Action({
      name,
      trigger,
      value: asFormula(e.value),
      action: e.action,
      repeat: e.trigger === "every" || e.trigger === "chance",
      recalculate: true,
    });
    for (const r of [...refsOf(e.action), ...refsOf(e.value)]) {
      const src = prims.get(r);
      if (!src) throw new EngineError(`Event "${name}" uses [${r}], which does not exist.`, engine, name);
      try {
        m.Link(src, action);
      } catch {
        continue;
      }
    }
    if (e.trigger === "at" && typeof e.value === "number") eventLog.push({ time: (spec.start ?? 0) + e.value, label: name });
    if (e.trigger === "every" && typeof e.value === "number") {
      if (!(e.value >= step) || spec.length / e.value > 20000) throw new EngineError(`Event "${name}" repeats too often. Its interval must be at least one time step (${step}).`, engine, name);
      for (let k = 1; k * e.value <= spec.length + 1e-9; k++) eventLog.push({ time: (spec.start ?? 0) + k * e.value, label: name });
    }
  }

  let results: Results;
  try {
    results = withSeed(spec.seed ?? 1, () => m.simulate());
  } catch (err) {
    const e = err as { message?: string; source?: string; primitive?: { name?: string } };
    const msg = e?.message ?? String(err);
    throw new EngineError(msg, engine, e?.primitive?.name, "Check the formula syntax: refer to other items as [Name], use IfThenElse(test, a, b).");
  }

  const times = results.times().map(Number);
  const series: Record<string, number[]> = {};
  for (const [name, p] of prims) {
    if ((spec.agents ?? []).some((a) => a.name === name)) continue;
    const raw = results.series(p);
    series[name] = raw.map(toNumber);
  }
  for (const { key } of agentCounts) {
    if (!series[key]) series[key] = results.series(prims.get(key)!).map(toNumber);
  }

  for (const [name, s] of Object.entries(series)) {
    const bad = s.findIndex((x) => !Number.isFinite(x));
    if (bad >= 0) {
      throw new EngineError(`"${name}" became ${Number.isNaN(s[bad]) ? "undefined (NaN)" : "infinite"} at time ${times[bad]}.`, engine, name, "Guard divisions with IfThenElse or Max(x, small).");
    }
  }

  return {
    engine,
    times,
    timeUnit: spec.timeUnit,
    series,
    units,
    labels,
    events: eventLog.sort((a, b) => a.time - b.time),
    meta: { kind: "stockflow", steps: times.length, algorithm: (spec.events?.length ?? 0) > 0 ? "Euler" : spec.algorithm ?? "RK4" },
  };
}
