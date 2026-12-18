import { EngineError, type RunResult } from "./types";

export interface DecisionNodeSpec {
  id: string;
  label: string;
  kind: "choice" | "chance" | "outcome";
  parent?: string;
  probability?: number;
  value?: number;
  cost?: number;
  time?: number;
}

export interface DecisionSpec {
  id: string;
  unit: string;
  nodes: DecisionNodeSpec[];
}

export interface SolvedNode extends DecisionNodeSpec {
  expected: number;
  best?: string;
  children: string[];
  worst: number;
  bestCase: number;
}

export function solveDecision(spec: DecisionSpec): Map<string, SolvedNode> {
  const engine = spec.id;
  const byId = new Map<string, DecisionNodeSpec>();
  for (const n of spec.nodes) {
    if (byId.has(n.id)) throw new EngineError(`Two nodes share the id "${n.id}".`, engine, n.id);
    byId.set(n.id, n);
  }
  const children = new Map<string, string[]>();
  const roots: string[] = [];
  for (const n of spec.nodes) {
    if (n.parent) {
      if (!byId.has(n.parent)) throw new EngineError(`Node "${n.id}" has an unknown parent "${n.parent}".`, engine, n.id);
      children.set(n.parent, [...(children.get(n.parent) ?? []), n.id]);
    } else roots.push(n.id);
  }
  if (roots.length !== 1) throw new EngineError(`A decision needs exactly one starting node, found ${roots.length}.`, engine);
  const solved = new Map<string, SolvedNode>();
  const visiting = new Set<string>();
  const solve = (id: string): SolvedNode => {
    if (solved.has(id)) return solved.get(id)!;
    if (visiting.has(id)) throw new EngineError(`Node "${id}" is part of a loop.`, engine, id);
    visiting.add(id);
    const n = byId.get(id)!;
    const kids = children.get(id) ?? [];
    const cost = n.cost ?? 0;
    let expected: number;
    let worst: number;
    let bestCase: number;
    let best: string | undefined;
    if (kids.length === 0) {
      if (n.value === undefined) throw new EngineError(`End node "${n.label}" needs a value.`, engine, id);
      expected = n.value - cost;
      worst = expected;
      bestCase = expected;
    } else if (n.kind === "chance") {
      const sk = kids.map(solve);
      const total = sk.reduce((s, k) => s + (k.probability ?? 0), 0);
      if (Math.abs(total - 1) > 0.001) throw new EngineError(`Chances after "${n.label}" add up to ${(total * 100).toFixed(1)}%, not 100%.`, engine, id);
      expected = sk.reduce((s, k) => s + (k.probability ?? 0) * k.expected, 0) - cost;
      worst = Math.min(...sk.map((k) => k.worst)) - cost;
      bestCase = Math.max(...sk.map((k) => k.bestCase)) - cost;
    } else {
      const sk = kids.map(solve);
      const top = sk.reduce((a, b) => (b.expected > a.expected ? b : a));
      best = top.id;
      expected = top.expected - cost;
      worst = top.worst - cost;
      bestCase = Math.max(...sk.map((k) => k.bestCase)) - cost;
    }
    visiting.delete(id);
    const out: SolvedNode = { ...n, expected, best, children: kids, worst, bestCase };
    solved.set(id, out);
    return out;
  };
  solve(roots[0]);
  for (const n of spec.nodes) if (!solved.has(n.id)) solve(n.id);
  return solved;
}

export function runDecision(spec: DecisionSpec): RunResult {
  const solved = solveDecision(spec);
  const series: Record<string, number[]> = {};
  const labels: Record<string, string> = {};
  const units: Record<string, string> = {};
  const meta: Record<string, number | string | boolean> = { kind: "decision" };
  for (const [id, n] of solved) {
    series[`${id}.expected`] = [n.expected];
    labels[`${id}.expected`] = `Expected value of ${n.label}`;
    units[`${id}.expected`] = spec.unit;
    if (n.best) meta[`${id}.best`] = n.best;
    meta[`${id}.worst`] = n.worst;
    meta[`${id}.bestCase`] = n.bestCase;
  }
  return { engine: spec.id, times: [0], timeUnit: "", series, units, labels, events: [], meta };
}
