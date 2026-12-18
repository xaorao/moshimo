import { COMPONENT_GROUPS } from "./schema";
import { createParser, createStore, evaluateRoot, type ElementNode, type OpenUIError, type ParseResult } from "@openuidev/lang-core";
import { serverLibrary } from "./server-library";
import { decisionSpec, gameSpec, isNode, modelSpec, motionSpec, nodes } from "./specs";
import { runJob, type EngineJob } from "@/engines/run";
import type { RunResult } from "@/engines/types";
import { resolveRef, statusOf, type EngineState } from "./runtime";

export interface Issue {
  severity: "error" | "warning";
  code: string;
  message: string;
  statementId?: string;
  hint?: string;
}

export interface ValidationReport {
  ok: boolean;
  issues: Issue[];
  engines: Record<string, { ok: boolean; ms?: number; steps?: number; error?: string }>;
  stats: { statements: number; engines: number; controls: number; outcomes: number; deadControls: string[] };
}

const parser = createParser(serverLibrary.toJSONSchema(), "World");

const functionsSchema = serverLibrary.toJSONSchema().functions ?? {};
const runtimeFunctions = Object.fromEntries(
  Object.entries(functionsSchema).flatMap(([name, s]) => {
    const def = serverLibrary.functions?.[name];
    if (!def) return [];
    return [[name, { ...(s as object), fn: def.fn }]];
  }),
);

export function parseProgram(program: string): ParseResult {
  return parser.parse(program);
}

export function evaluateProgram(result: ParseResult, overrides: Record<string, unknown> = {}): { root: ElementNode | null; errors: OpenUIError[] } {
  const store = createStore();
  for (const [k, v] of Object.entries(result.stateDeclarations ?? {})) store.set(k, v, { pristine: true });
  for (const [k, v] of Object.entries(overrides)) store.set(k, v);
  const errors: OpenUIError[] = [];
  const root = evaluateRoot(result, {
    ctx: {
      getState: (name: string) => {
        const v = store.get(name);
        return v && typeof v === "object" && "value" in (v as object) ? (v as { value: unknown }).value : v;
      },
      resolveRef: () => undefined,
      functions: runtimeFunctions as never,
      reportError: (message: string) => errors.push({ source: "runtime", code: "runtime-error", message } as OpenUIError),
    },
    library: serverLibrary,
    store,
    errors,
  });
  return { root, errors };
}

export function engineJobs(root: ElementNode): { id: string; job: EngineJob | null; type: string; props: Record<string, unknown> }[] {
  return nodes(root.props.engines).map((e) => ({ ...engineJob(e), props: e.props }));
}

function engineJob(e: ElementNode): { id: string; job: EngineJob | null; type: string } {
  {
    const id = String(e.props.id ?? "");
    switch (e.typeName) {
      case "Model":
        return { id, type: e.typeName, job: { kind: "model", spec: modelSpec(e.props) } };
      case "Motion":
        return { id, type: e.typeName, job: { kind: "motion", spec: motionSpec(e.props) } };
      case "Game":
        return { id, type: e.typeName, job: { kind: "game", spec: gameSpec(e.props) } };
      case "Decision":
        return { id, type: e.typeName, job: { kind: "decision", spec: decisionSpec(e.props) } };
      default:
        return { id, type: e.typeName, job: null };
    }
  }
}

function runAll(root: ElementNode): Record<string, EngineState> {
  const out: Record<string, EngineState> = {};
  for (const { id, job, type, props } of engineJobs(root)) {
    if (!job) {
      const series: Record<string, number[]> = {};
      if (type === "Sandbox") {
        const code = String(props.code ?? "");
        try {
          new Function(`${code}\n;return { init: typeof init === "function", step: typeof step === "function" };`);
        } catch (err) {
          out[id] = { status: "error", error: { message: `The custom code does not parse: ${err instanceof Error ? err.message : String(err)}`, hint: "Write plain JavaScript defining const init, const step and const draw." } };
          continue;
        }
        if (!/\b(init)\b/.test(code) || !/\b(step)\b/.test(code)) {
          out[id] = { status: "error", error: { message: "The custom code must define init and step.", hint: "const init = (params) => state; const step = (state, params, dt) => state;" } };
          continue;
        }
        for (const o of Array.isArray(props.outputs) ? props.outputs : []) series[String(o)] = [0, 0];
      }
      out[id] = { status: "ready", ms: 0, result: { engine: id, times: type === "Sandbox" ? [0, Number(props.duration ?? 1)] : [0], timeUnit: type === "Sandbox" ? "s" : "", series, units: {}, labels: {}, events: [], meta: { kind: type.toLowerCase(), props: JSON.stringify(props) } } };
      continue;
    }
    const r = runJob(job);
    out[id] = r.ok ? { status: "ready", result: r.result, ms: r.ms } : { status: "error", error: r.error };
  }
  return out;
}

function walk(node: unknown, visit: (n: ElementNode) => void) {
  if (Array.isArray(node)) {
    node.forEach((n) => walk(n, visit));
    return;
  }
  if (!isNode(node)) return;
  visit(node);
  for (const v of Object.values(node.props)) walk(v, visit);
}

function fingerprint(r: RunResult): string {
  const parts: string[] = [];
  for (const [k, s] of Object.entries(r.series)) {
    const sample = [s[0], s[Math.floor(s.length / 2)], s[s.length - 1]].map((v) => (typeof v === "number" ? v.toPrecision(8) : "x"));
    parts.push(`${k}:${sample.join(",")}`);
  }
  for (const [k, v] of Object.entries(r.meta)) {
    if (typeof v === "number") parts.push(`${k}=${v.toPrecision(8)}`);
    else parts.push(`${k}=${String(v)}`);
  }
  return parts.join("|");
}

const OUTCOME_REFS: Record<string, string[]> = {
  Readout: ["ref"],
  Status: ["ref"],
  Row: ["ref"],
  Spread: ["ref"],
  Challenge: ["ref"],
  Species: ["ref"],
  Shop: ["customers", "cash", "stock", "staff"],
  City: ["transit", "cars", "people", "air"],
};

const MODEL_PART_TYPES = new Set(COMPONENT_GROUPS.find((g) => g.name === "Model parts")?.components ?? []);

export function validateProgram(program: string, budgetMs = 4000): ValidationReport {
  const started = Date.now();
  const issues: Issue[] = [];
  const parsed = parseProgram(program);
  const report: ValidationReport = { ok: false, issues, engines: {}, stats: { statements: parsed.meta.statementCount, engines: 0, controls: 0, outcomes: 0, deadControls: [] } };
  for (const e of parsed.meta.errors ?? []) {
    issues.push({ severity: "error", code: e.code, message: e.message, statementId: e.statementId, hint: (e as { hint?: string }).hint });
  }
  const seen = new Map<string, number>();
  for (const line of program.split("\n")) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=/);
    if (m) seen.set(m[1], (seen.get(m[1]) ?? 0) + 1);
  }
  for (const [id, n] of seen) if (n > 1) issues.push({ severity: "error", code: "duplicate-id", message: `"${id}" is defined ${n} times; only the last one is kept.`, statementId: id, hint: "Give each statement its own name and update the references." });
  for (const u of parsed.meta.unresolved ?? []) issues.push({ severity: "error", code: "unresolved", message: `"${u}" is used but never defined.`, statementId: u, hint: "Define the statement or remove the reference." });
  const typeOf = new Map<string, string>();
  for (const line of program.split("\n")) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([A-Za-z_][A-Za-z0-9_]*)\(/);
    if (m) typeOf.set(m[1], m[2]);
  }
  for (const o of parsed.meta.orphaned ?? []) {
    if (MODEL_PART_TYPES.has(typeOf.get(o) ?? "")) issues.push({ severity: "error", code: "unlisted-part", message: `${typeOf.get(o)} "${o}" is not in any Model's parts list, so it has no effect.`, statementId: o, hint: "Add it to the parts list of the Model it belongs to." });
    else issues.push({ severity: "warning", code: "orphaned", message: `"${o}" is defined but never shown.`, statementId: o });
  }
  if (!parsed.root) {
    issues.push({ severity: "error", code: "no-root", message: "The program has no World root.", hint: "Start with root = World(...)." });
    return report;
  }
  const { root, errors } = evaluateProgram(parsed);
  for (const e of errors) issues.push({ severity: "error", code: e.code, message: e.message, statementId: e.statementId });
  if (!root) {
    issues.push({ severity: "error", code: "no-root", message: "root does not evaluate to a World." });
    return report;
  }
  const engines = runAll(root);
  report.stats.engines = Object.keys(engines).length;
  if (!report.stats.engines) issues.push({ severity: "error", code: "no-engine", message: "The world has no engine, so nothing is computed.", hint: "Add a Model, Motion, Game, Decision, Conversation or Sandbox." });
  for (const [id, st] of Object.entries(engines)) {
    if (st.status === "error") {
      report.engines[id] = { ok: false, error: st.error.message };
      issues.push({ severity: "error", code: "engine-error", message: `Engine "${id}": ${st.error.message}`, statementId: st.error.element ? `${id}.${st.error.element}` : id, hint: st.error.hint });
    } else if (st.status === "ready") {
      report.engines[id] = { ok: true, ms: Math.round(st.ms), steps: st.result.times.length };
    }
  }
  const stageEngineProps: { type: string; engine: string }[] = [];
  let hasReality = false;
  const statuses: ElementNode[] = [];
  walk(root, (n) => {
    if (n.typeName === "RealityCheck") hasReality = true;
    if (["Readout", "Chart", "Status", "Ledger", "Spread", "Ranking", "Causes"].includes(n.typeName)) report.stats.outcomes++;
    if (["Slider", "Toggle", "Choice"].includes(n.typeName)) report.stats.controls++;
    if (["Lab", "Tanks", "Crowd", "Shop", "City", "Habitat", "Tabletop", "Paths", "Room", "Canvas", "Ranking", "Causes"].includes(n.typeName)) {
      stageEngineProps.push({ type: n.typeName, engine: String(n.props.engine ?? "") });
    }
    if (n.typeName === "Status") {
      const th = n.props.threshold;
      if (typeof th === "string" && th.trim() && !Number.isFinite(Number(th))) {
        const r = resolveRef(engines, th, 1, "end");
        if (r.missing) issues.push({ severity: "error", code: "bad-ref", message: `Status "${String(n.props.label ?? "")}" compares with ${th}: ${r.missing}`, statementId: n.statementId ?? n.componentId });
      }
      statuses.push(n);
    }
    const keys = OUTCOME_REFS[n.typeName];
    if (keys) {
      for (const k of keys) {
        const ref = n.props[k];
        if (typeof ref !== "string" || !ref) continue;
        const r = resolveRef(engines, ref, 1, "end");
        if (r.missing) issues.push({ severity: "error", code: "bad-ref", message: `${n.typeName} "${String(n.props.label ?? n.props.name ?? ref)}" reads ${ref}: ${r.missing}`, statementId: n.statementId ?? n.componentId });
      }
    }
    if (n.typeName === "Tanks" && Array.isArray(n.props.stocks)) {
      const eng = String(n.props.engine ?? "");
      for (const st of n.props.stocks) {
        const key = String(st).replace(new RegExp(`^${eng}\\.`), "");
        const r = resolveRef(engines, `${eng}.${key}`, 1, "end");
        if (r.missing) issues.push({ severity: "error", code: "bad-ref", message: `Tanks shows "${String(st)}": ${r.missing}`, statementId: n.statementId ?? n.componentId });
      }
    }
    if (n.typeName === "Chart") {
      for (const ref of Array.isArray(n.props.refs) ? n.props.refs : []) {
        const r = resolveRef(engines, String(ref), 1, "end");
        if (r.missing) issues.push({ severity: "error", code: "bad-ref", message: `Chart "${String(n.props.title ?? "")}" reads ${String(ref)}: ${r.missing}`, statementId: n.statementId ?? n.componentId });
      }
    }
  });
  walk(parsed.root, (n) => {
    if (n.typeName !== "Variable" && n.typeName !== "Stock") return;
    const v = n.typeName === "Variable" ? n.props.value : n.props.initial;
    if (typeof v === "number" && !n.props.source && v !== 0 && v !== 1) {
      issues.push({ severity: "warning", code: "unlabelled-input", message: `${n.typeName} "${String(n.props.name)}" = ${v} has no source.`, statementId: n.statementId ?? n.componentId, hint: "Add Sourced(...), Estimated(...) or Derived(...)." });
    }
  });
  for (const s of stageEngineProps) {
    if (s.engine && !engines[s.engine]) issues.push({ severity: "error", code: "bad-engine", message: `${s.type} shows engine "${s.engine}", which does not exist.`, hint: `Engines: ${Object.keys(engines).join(", ")}` });
  }
  if (!hasReality) issues.push({ severity: "error", code: "no-reality-check", message: "Every world needs a RealityCheck.", hint: "Add RealityCheck(equations, assumptions, sources, limits) to learn." });

  const decls = parsed.stateDeclarations ?? {};
  const verdicts = (eng: Record<string, EngineState>, root: ElementNode) => {
    const out: string[] = [];
    walk(root, (x) => {
      if (x.typeName === "Status") out.push(statusOf(eng, x.props, 1));
    });
    return out;
  };
  const ranges = new Map<string, [number, number]>();
  walk(parsed.root, (x) => {
    const v = x.props.value as { k?: string; n?: string } | undefined;
    if (x.typeName === "Slider" && v && v.k === "StateRef" && typeof v.n === "string" && typeof x.props.min === "number" && typeof x.props.max === "number") ranges.set(v.n, [x.props.min, x.props.max]);
  });
  const baseVerdicts = verdicts(engines, root);
  const flipped = baseVerdicts.map(() => false);
  const base = Object.fromEntries(Object.entries(engines).map(([id, st]) => [id, st.status === "ready" ? fingerprint(st.result) : "error"]));
  let probes = 0;
  for (const [name, value] of Object.entries(decls)) {
    if (probes >= 16 || Date.now() - started > budgetMs) {
      issues.push({ severity: "warning", code: "probe-skipped", message: `Stopped checking controls after ${probes} to stay within the time budget.` });
      break;
    }
    probes++;
    let probe: unknown = value;
    if (typeof value === "number") probe = value === 0 ? 1 : value * 1.37 + 0.5;
    else if (typeof value === "boolean") probe = !value;
    else continue;
    const ev = evaluateProgram(parsed, { [name]: probe });
    if (!ev.root) continue;
    const after = runAll(ev.root);
    verdicts(after, ev.root).forEach((v, i) => {
      if (i < flipped.length && v !== baseVerdicts[i]) flipped[i] = true;
    });
    const range = ranges.get(name);
    if (range && flipped.some((f) => !f) && Date.now() - started < budgetMs) {
      for (const edge of range) {
        if (edge === value) continue;
        const e2 = evaluateProgram(parsed, { [name]: edge });
        if (!e2.root) continue;
        verdicts(runAll(e2.root), e2.root).forEach((v, i) => {
          if (i < flipped.length && v !== baseVerdicts[i]) flipped[i] = true;
        });
      }
    }
    const changed = Object.entries(after).some(([id, st]) => (st.status === "ready" ? fingerprint(st.result) : "error") !== base[id]);
    if (!changed) {
      report.stats.deadControls.push(name);
      issues.push({ severity: "warning", code: "dead-control", message: `Changing ${name} changes no engine output.`, statementId: name, hint: "Pass the $variable into an engine prop or a Variable value." });
    }
  }
  if (probes >= 1) {
    statuses.forEach((st, i) => {
      if (flipped[i] || baseVerdicts[i] === "wait") return;
      issues.push({ severity: "warning", code: "static-verdict", message: `Status "${String(st.props.label ?? "")}" says the same thing whatever the controls are set to.`, statementId: st.statementId ?? st.componentId, hint: "Compare the things the person is choosing between (threshold can be another ref or a $control), or set the threshold where the controls can cross it." });
    });
  }
  report.ok = !issues.some((i) => i.severity === "error");
  return report;
}

export function issuesForModel(report: ValidationReport): string {
  return report.issues
    .filter((i) => i.severity === "error" || i.code === "dead-control" || i.code === "unlabelled-input" || i.code === "static-verdict")
    .map((i) => `- [${i.severity}] ${i.code}${i.statementId ? ` at ${i.statementId}` : ""}: ${i.message}${i.hint ? ` Hint: ${i.hint}` : ""}`)
    .join("\n");
}
