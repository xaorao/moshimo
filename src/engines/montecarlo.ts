import { runStockFlow, type StockFlowSpec } from "./stockflow";
import type { RunResult } from "./types";

export interface Bands {
  p10: number[];
  p50: number[];
  p90: number[];
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return NaN;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function monteCarlo(spec: StockFlowSpec, runs: number, keys: string[]): { base: RunResult; bands: Record<string, Bands>; finals: Record<string, number[]> } {
  const n = Math.max(2, Math.min(500, Math.round(runs)));
  const results: RunResult[] = [];
  for (let i = 0; i < n; i++) results.push(runStockFlow({ ...spec, seed: (spec.seed ?? 1) * 1009 + i }));
  const base = results[0];
  const bands: Record<string, Bands> = {};
  const finals: Record<string, number[]> = {};
  for (const k of keys) {
    const len = base.series[k]?.length ?? 0;
    const p10: number[] = [];
    const p50: number[] = [];
    const p90: number[] = [];
    for (let t = 0; t < len; t++) {
      const col = results.map((r) => r.series[k][t]).sort((a, b) => a - b);
      p10.push(quantile(col, 0.1));
      p50.push(quantile(col, 0.5));
      p90.push(quantile(col, 0.9));
    }
    bands[k] = { p10, p50, p90 };
    finals[k] = results.map((r) => r.series[k][len - 1]).sort((a, b) => a - b);
  }
  return { base, bands, finals };
}
