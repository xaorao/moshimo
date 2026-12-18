import { runStockFlow, type StockFlowSpec } from "./stockflow";
import { runMechanics, type MechanicsSpec } from "./mechanics";
import { runGame, type GameSpec } from "./games";
import { runDecision, type DecisionSpec } from "./decision";
import { monteCarlo, type Bands } from "./montecarlo";
import { EngineError, type RunResult } from "./types";

export type EngineJob =
  | { kind: "model"; spec: StockFlowSpec }
  | { kind: "motion"; spec: MechanicsSpec }
  | { kind: "game"; spec: GameSpec }
  | { kind: "decision"; spec: DecisionSpec }
  | { kind: "spread"; spec: StockFlowSpec; runs: number; keys: string[] };

export type EngineOutput =
  | { ok: true; result: RunResult; bands?: Record<string, Bands>; finals?: Record<string, number[]>; ms: number }
  | { ok: false; error: { message: string; element?: string; hint?: string } };

export function runJob(job: EngineJob): EngineOutput {
  const t0 = performance.now();
  try {
    switch (job.kind) {
      case "model":
        return { ok: true, result: runStockFlow(job.spec), ms: performance.now() - t0 };
      case "motion":
        return { ok: true, result: runMechanics(job.spec), ms: performance.now() - t0 };
      case "game":
        return { ok: true, result: runGame(job.spec), ms: performance.now() - t0 };
      case "decision":
        return { ok: true, result: runDecision(job.spec), ms: performance.now() - t0 };
      case "spread": {
        const r = monteCarlo(job.spec, job.runs, job.keys);
        return { ok: true, result: r.base, bands: r.bands, finals: r.finals, ms: performance.now() - t0 };
      }
    }
  } catch (err) {
    if (err instanceof EngineError) return { ok: false, error: { message: err.message, element: err.element, hint: err.hint } };
    return { ok: false, error: { message: err instanceof Error ? err.message : String(err) } };
  }
}
