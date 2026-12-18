import { EngineError, type RunEvent, type RunResult } from "./types";

export interface BodySpec {
  name: string;
  mass: number;
  radius: number;
  x: number;
  y: number;
  speed?: number;
  angle?: number;
  vx?: number;
  vy?: number;
  fixed?: boolean;
  dragCoefficient?: number;
}

export interface MechanicsSpec {
  id: string;
  duration: number;
  dt?: number;
  gravity: number;
  airDensity?: number;
  drag?: "none" | "linear" | "quadratic";
  linearDrag?: number;
  ground?: boolean;
  restitution?: number;
  attraction?: number;
  springs?: { a: string; b: string; k: number; rest: number }[];
  bodies: BodySpec[];
  stopOnLanding?: boolean;
  switchAt?: { t: number; gravity?: number; drag?: "none" | "linear" | "quadratic"; wind?: number };
  wind?: number;
}

interface State {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

function deriv(
  states: State[],
  bodies: BodySpec[],
  base: MechanicsSpec,
  index: Map<string, number>,
  time: number,
): State[] {
  const sw = base.switchAt;
  const spec = sw && time >= sw.t - 1e-9 ? { ...base, gravity: sw.gravity ?? base.gravity, drag: sw.drag ?? base.drag, wind: sw.wind ?? base.wind } : base;
  const wind = spec.wind ?? 0;
  const out: State[] = states.map(() => ({ x: 0, y: 0, vx: 0, vy: 0 }));
  const rho = spec.airDensity ?? 1.225;
  for (let i = 0; i < states.length; i++) {
    const b = bodies[i];
    const s = states[i];
    if (b.fixed) continue;
    let ax = 0;
    let ay = -spec.gravity;
    const rx = s.vx - wind;
    const ry = s.vy;
    const v = Math.hypot(rx, ry);
    if (spec.drag === "quadratic" && v > 0) {
      const area = Math.PI * b.radius * b.radius;
      const cd = b.dragCoefficient ?? 0.47;
      const f = 0.5 * rho * cd * area * v * v;
      ax -= (f / b.mass) * (rx / v);
      ay -= (f / b.mass) * (ry / v);
    } else if (spec.drag === "linear") {
      const k = spec.linearDrag ?? 0.1;
      ax -= (k / b.mass) * rx;
      ay -= (k / b.mass) * ry;
    }
    if (spec.attraction && spec.attraction > 0) {
      for (let j = 0; j < states.length; j++) {
        if (j === i) continue;
        const dx = states[j].x - s.x;
        const dy = states[j].y - s.y;
        const r2 = dx * dx + dy * dy;
        const r = Math.sqrt(r2);
        const minR = bodies[i].radius + bodies[j].radius;
        if (r < 1e-9) continue;
        const eff = Math.max(r2, minR * minR);
        const a = (spec.attraction * bodies[j].mass) / eff;
        ax += (a * dx) / r;
        ay += (a * dy) / r;
      }
    }
    for (const sp of spec.springs ?? []) {
      const ia = index.get(sp.a);
      const ib = index.get(sp.b);
      if (ia === undefined || ib === undefined) continue;
      if (ia !== i && ib !== i) continue;
      const other = ia === i ? ib : ia;
      const dx = states[other].x - s.x;
      const dy = states[other].y - s.y;
      const r = Math.hypot(dx, dy);
      if (r < 1e-9) continue;
      const f = sp.k * (r - sp.rest);
      ax += ((f / b.mass) * dx) / r;
      ay += ((f / b.mass) * dy) / r;
    }
    out[i] = { x: s.vx, y: s.vy, vx: ax, vy: ay };
  }
  return out;
}

function add(states: State[], d: State[], h: number): State[] {
  return states.map((s, i) => ({
    x: s.x + d[i].x * h,
    y: s.y + d[i].y * h,
    vx: s.vx + d[i].vx * h,
    vy: s.vy + d[i].vy * h,
  }));
}

export function runMechanics(spec: MechanicsSpec): RunResult {
  const engine = spec.id;
  if (spec.bodies.length === 0) throw new EngineError("Add at least one body.", engine);
  if (spec.bodies.length > 20) throw new EngineError("Use at most 20 bodies.", engine);
  if ((spec.springs ?? []).length > 40) throw new EngineError("Use at most 40 springs.", engine);
  if (!(spec.duration > 0) || spec.duration > 100000) throw new EngineError("Duration must be between 0 and 100000 s.", engine, "duration");
  if (!Number.isFinite(spec.gravity) || spec.gravity < 0) throw new EngineError("Gravity must be zero or positive.", engine, "gravity");
  if (spec.switchAt && spec.switchAt.gravity !== undefined && (!Number.isFinite(spec.switchAt.gravity) || spec.switchAt.gravity < 0)) throw new EngineError("Gravity must be zero or positive.", engine, "gravity");
  const dt = Math.max(spec.dt && spec.dt > 0 ? spec.dt : Math.min(1 / 240, spec.duration / 2000), spec.duration / 200000);
  if (!Number.isFinite(dt) || dt <= 0) throw new EngineError("The time step must be positive.", engine, "dt");
  const sampleEvery = Math.max(1, Math.round(spec.duration / dt / 1500));
  const index = new Map(spec.bodies.map((b, i) => [b.name, i]));
  for (const b of spec.bodies) {
    if (!(b.mass > 0)) throw new EngineError(`Body "${b.name}" needs a positive mass.`, engine, b.name);
    if (!(b.radius > 0)) throw new EngineError(`Body "${b.name}" needs a positive radius.`, engine, b.name);
  }
  let states: State[] = spec.bodies.map((b) => {
    const rad = ((b.angle ?? 0) * Math.PI) / 180;
    const vx = b.vx ?? (b.speed ?? 0) * Math.cos(rad);
    const vy = b.vy ?? (b.speed ?? 0) * Math.sin(rad);
    return { x: b.x, y: b.y, vx, vy };
  });
  const landed = spec.bodies.map(() => false);
  const landTime: (number | null)[] = spec.bodies.map(() => null);
  const impact: (number | null)[] = spec.bodies.map(() => null);
  const firstTime: (number | null)[] = spec.bodies.map(() => null);
  const firstImpact: (number | null)[] = spec.bodies.map(() => null);
  const bounces = spec.bodies.map(() => 0);
  const bouncePeak: (number | null)[] = spec.bodies.map(() => null);
  const peaksAfter: number[][] = spec.bodies.map(() => []);
  const peak = spec.bodies.map((b) => b.y);
  const peakTime: number[] = spec.bodies.map(() => 0);
  const times: number[] = [];
  const series: Record<string, number[]> = {};
  const units: Record<string, string> = {};
  const labels: Record<string, string> = {};
  for (const b of spec.bodies) {
    for (const [k, u] of [["x", "m"], ["y", "m"], ["vx", "m/s"], ["vy", "m/s"], ["speed", "m/s"], ["height", "m"], ["distance", "m"]] as const) {
      const key = `${b.name}.${k}`;
      series[key] = [];
      units[key] = u;
      labels[key] = `${b.name} ${k}`;
    }
  }
  const events: RunEvent[] = [];
  const record = (t: number) => {
    times.push(t);
    spec.bodies.forEach((b, i) => {
      const s = states[i];
      series[`${b.name}.x`].push(s.x);
      series[`${b.name}.y`].push(s.y);
      series[`${b.name}.vx`].push(s.vx);
      series[`${b.name}.vy`].push(s.vy);
      series[`${b.name}.speed`].push(Math.hypot(s.vx, s.vy));
      series[`${b.name}.height`].push(s.y);
      series[`${b.name}.distance`].push(s.x - b.x);
    });
  };
  let t = 0;
  record(0);
  let n = 0;
  const groundOn = spec.ground !== false;
  const e = Math.min(1, Math.max(0, spec.restitution ?? 0));
  while (t < spec.duration - 1e-12) {
    const sw = spec.switchAt;
    const toSwitch = sw && t < sw.t - 1e-9 ? sw.t - t : Infinity;
    const h = Math.min(dt, spec.duration - t, toSwitch);
    const prev = states;
    const tStart = t;
    const step = (from: State[], hh: number): State[] => {
      const k1 = deriv(from, spec.bodies, spec, index, tStart);
      const k2 = deriv(add(from, k1, hh / 2), spec.bodies, spec, index, tStart);
      const k3 = deriv(add(from, k2, hh / 2), spec.bodies, spec, index, tStart);
      const k4 = deriv(add(from, k3, hh), spec.bodies, spec, index, tStart);
      return from.map((s, i) => {
        if (spec.bodies[i].fixed || landed[i]) return s;
        return {
          x: s.x + (hh / 6) * (k1[i].x + 2 * k2[i].x + 2 * k3[i].x + k4[i].x),
          y: s.y + (hh / 6) * (k1[i].y + 2 * k2[i].y + 2 * k3[i].y + k4[i].y),
          vx: s.vx + (hh / 6) * (k1[i].vx + 2 * k2[i].vx + 2 * k3[i].vx + k4[i].vx),
          vy: s.vy + (hh / 6) * (k1[i].vy + 2 * k2[i].vy + 2 * k3[i].vy + k4[i].vy),
        };
      });
    };
    states = step(prev, h);
    t = h === toSwitch ? sw!.t : t + h;
    states.forEach((s, i) => {
      if (firstTime[i] !== null && !landed[i] && (bouncePeak[i] === null || s.y > bouncePeak[i]!)) bouncePeak[i] = s.y;
      if (bounces[i] > 0 && !landed[i] && bounces[i] <= 5) {
        const k = bounces[i] - 1;
        if (peaksAfter[i][k] === undefined || s.y > peaksAfter[i][k]) peaksAfter[i][k] = s.y;
      }
      if (s.y > peak[i]) {
        peak[i] = s.y;
        peakTime[i] = t;
      }
      if (!groundOn || landed[i] || spec.bodies[i].fixed) return;
      if (s.y < 0 && t > 0) {
        let lo = 0;
        let hi = h;
        let hit = s;
        for (let it = 0; it < 60; it++) {
          const mid = (lo + hi) / 2;
          const trial = step(prev, mid)[i];
          if (trial.y > 0) lo = mid;
          else {
            hi = mid;
            hit = trial;
          }
          if (hi - lo < 1e-13) break;
        }
        const tc = t - h + hi;
        const xc = hit.x;
        if (firstTime[i] === null) {
          firstTime[i] = tc;
          firstImpact[i] = Math.hypot(hit.vx, hit.vy);
        }
        if (e > 0 && Math.abs(hit.vy) > 0.05) {
          states[i] = { x: xc, y: 0, vx: hit.vx, vy: -hit.vy * e };
          bounces[i]++;
          events.push({ time: tc, label: `${spec.bodies[i].name} bounces`, ref: `${spec.bodies[i].name}.x` });
        } else {
          states[i] = { x: xc, y: 0, vx: hit.vx, vy: hit.vy };
          landed[i] = true;
          landTime[i] = tc;
          impact[i] = Math.hypot(hit.vx, hit.vy);
          events.push({ time: tc, label: `${spec.bodies[i].name} lands`, ref: `${spec.bodies[i].name}.x` });
        }
      }
    });
    n++;
    if (n % sampleEvery === 0 || t >= spec.duration - 1e-12) record(t);
    if (spec.stopOnLanding !== false && groundOn && landed.every((l, i) => l || spec.bodies[i].fixed)) {
      if (times[times.length - 1] !== t) record(t);
      break;
    }
    if (!states.every((s) => Number.isFinite(s.x) && Number.isFinite(s.y))) {
      throw new EngineError(`The motion became unstable at t = ${t.toFixed(3)} s.`, engine, undefined, "Lower the spring stiffness or the time step.");
    }
  }
  const meta: Record<string, number | string | boolean> = { kind: "mechanics" };
  spec.bodies.forEach((b, i) => {
    meta[`${b.name}.peak`] = peak[i];
    meta[`${b.name}.peakTime`] = peakTime[i];
    meta[`${b.name}.flightTime`] = firstTime[i] ?? t;
    meta[`${b.name}.stopTime`] = landTime[i] ?? t;
    meta[`${b.name}.range`] = states[i].x - b.x;
    meta[`${b.name}.landed`] = landed[i];
    meta[`${b.name}.bounces`] = bounces[i];
    if (bouncePeak[i] !== null) meta[`${b.name}.bouncePeak`] = Math.max(0, bouncePeak[i]!);
    peaksAfter[i].forEach((h, k) => {
      meta[`${b.name}.bounce${k + 1}Peak`] = Math.max(0, h);
    });
    if (firstImpact[i] !== null) meta[`${b.name}.impactSpeed`] = firstImpact[i]!;
    if (impact[i] !== null) meta[`${b.name}.finalSpeed`] = impact[i]!;
  });
  return { engine, times, timeUnit: "s", series, units, labels, events, meta };
}

export function projectileRange(speed: number, angleDeg: number, g: number, h0 = 0): number {
  const a = (angleDeg * Math.PI) / 180;
  const vx = speed * Math.cos(a);
  const vy = speed * Math.sin(a);
  if (g <= 0) return Infinity;
  const tf = (vy + Math.sqrt(vy * vy + 2 * g * h0)) / g;
  return vx * tf;
}

export function projectilePeak(speed: number, angleDeg: number, g: number, h0 = 0): number {
  const vy = speed * Math.sin((angleDeg * Math.PI) / 180);
  if (g <= 0) return Infinity;
  return h0 + Math.max(0, vy) ** 2 / (2 * g);
}

export function projectileFlightTime(speed: number, angleDeg: number, g: number, h0 = 0): number {
  const vy = speed * Math.sin((angleDeg * Math.PI) / 180);
  if (g <= 0) return Infinity;
  return (vy + Math.sqrt(vy * vy + 2 * g * h0)) / g;
}
