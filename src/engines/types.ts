export type TimeUnit = "Seconds" | "Minutes" | "Hours" | "Days" | "Weeks" | "Months" | "Years";

export interface RunResult {
  engine: string;
  times: number[];
  timeUnit: string;
  series: Record<string, number[]>;
  units: Record<string, string>;
  labels: Record<string, string>;
  events: RunEvent[];
  meta: Record<string, number | string | boolean>;
}

export interface RunEvent {
  time: number;
  label: string;
  ref?: string;
}

export class EngineError extends Error {
  constructor(
    message: string,
    public readonly engine: string,
    public readonly element?: string,
    public readonly hint?: string,
  ) {
    super(message);
    this.name = "EngineError";
  }
}

export interface Override {
  value: number | string;
  from: number;
}

export function indexAt(times: number[], t: number): number {
  if (times.length === 0) return 0;
  if (t <= times[0]) return 0;
  if (t >= times[times.length - 1]) return times.length - 1;
  let lo = 0;
  let hi = times.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) lo = mid;
    else hi = mid;
  }
  return lo;
}

export function valueAt(result: RunResult, key: string, t: number): number | null {
  const s = result.series[key];
  if (!s || s.length === 0) return null;
  const times = result.times;
  const i = indexAt(times, t);
  if (i >= times.length - 1) return s[s.length - 1];
  const t0 = times[i];
  const t1 = times[i + 1];
  const v0 = s[i];
  const v1 = s[i + 1];
  if (t1 === t0) return v0;
  const f = Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
  return v0 + (v1 - v0) * f;
}
