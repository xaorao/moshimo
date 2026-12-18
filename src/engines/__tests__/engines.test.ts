import { describe, expect, it } from "vitest";
import { runMechanics, projectileRange, projectilePeak, projectileFlightTime } from "../mechanics";
import { runStockFlow } from "../stockflow";
import { runGame } from "../games";
import { runDecision, solveDecision } from "../decision";
import { monteCarlo } from "../montecarlo";
import { EngineError, valueAt } from "../types";

describe("mechanics", () => {
  it("matches the closed form without drag", () => {
    for (const [v, a, g] of [[20, 45, 9.81], [15, 30, 9.81], [30, 70, 1.62], [10, 10, 24.79]]) {
      const r = runMechanics({ id: "lab", duration: 60, gravity: g, drag: "none", bodies: [{ name: "ball", mass: 1, radius: 0.1, x: 0, y: 0, speed: v, angle: a }] });
      const range = Number(r.meta["ball.range"]);
      expect(range).toBeCloseTo((v * v * Math.sin((2 * a * Math.PI) / 180)) / g, 4);
      expect(Number(r.meta["ball.peak"])).toBeCloseTo(((v * Math.sin((a * Math.PI) / 180)) ** 2) / (2 * g), 3);
      expect(Number(r.meta["ball.flightTime"])).toBeCloseTo((2 * v * Math.sin((a * Math.PI) / 180)) / g, 4);
      expect(projectileRange(v, a, g)).toBeCloseTo(range, 4);
      expect(projectilePeak(v, a, g)).toBeCloseTo(Number(r.meta["ball.peak"]), 3);
      expect(projectileFlightTime(v, a, g)).toBeCloseTo(Number(r.meta["ball.flightTime"]), 4);
    }
  });

  it("a dropped stone hits with speed √(2gh) and the run ends at impact", () => {
    const r = runMechanics({ id: "well", duration: 30, gravity: 9.81, drag: "none", bodies: [{ name: "stone", mass: 0.2, radius: 0.03, x: 0, y: 50 }] });
    expect(Number(r.meta["stone.flightTime"])).toBeCloseTo(Math.sqrt((2 * 50) / 9.81), 4);
    expect(Number(r.meta["stone.impactSpeed"])).toBeCloseTo(Math.sqrt(2 * 9.81 * 50), 3);
    expect(r.series["stone.speed"].at(-1)!).toBeCloseTo(Math.sqrt(2 * 9.81 * 50), 3);
  });

  it("launch height lengthens the range exactly", () => {
    const r = runMechanics({ id: "lab", duration: 60, gravity: 9.81, drag: "none", bodies: [{ name: "b", mass: 1, radius: 0.1, x: 0, y: 5, speed: 12, angle: 30 }] });
    const vx = 12 * Math.cos(Math.PI / 6);
    const vy = 12 * Math.sin(Math.PI / 6);
    const tf = (vy + Math.sqrt(vy * vy + 2 * 9.81 * 5)) / 9.81;
    expect(Number(r.meta["b.range"])).toBeCloseTo(vx * tf, 3);
  });

  it("quadratic drag reaches the analytic terminal velocity", () => {
    const m = 0.145;
    const rad = 0.0366;
    const cd = 0.47;
    const rho = 1.225;
    const vt = Math.sqrt((2 * m * 9.81) / (rho * cd * Math.PI * rad * rad));
    const r = runMechanics({ id: "fall", duration: 60, gravity: 9.81, drag: "quadratic", ground: false, stopOnLanding: false, bodies: [{ name: "ball", mass: m, radius: rad, x: 0, y: 0 }] });
    const s = r.series["ball.speed"];
    expect(s[s.length - 1]).toBeCloseTo(vt, 2);
  });

  it("drag shortens the range", () => {
    const base = { id: "lab", duration: 60, gravity: 9.81, bodies: [{ name: "b", mass: 0.145, radius: 0.0366, x: 0, y: 0, speed: 40, angle: 40 }] };
    const free = Number(runMechanics({ ...base, drag: "none" }).meta["b.range"]);
    const dragged = Number(runMechanics({ ...base, drag: "quadratic" }).meta["b.range"]);
    expect(dragged).toBeLessThan(free * 0.9);
  });

  it("a headwind shortens the range and a tailwind lengthens it; no effect without drag", () => {
    const base = { id: "lab", duration: 60, gravity: 9.81, drag: "quadratic" as const, bodies: [{ name: "b", mass: 0.145, radius: 0.0366, x: 0, y: 0, speed: 30, angle: 40 }] };
    const calm = Number(runMechanics(base).meta["b.range"]);
    const head = Number(runMechanics({ ...base, wind: -8 }).meta["b.range"]);
    const tail = Number(runMechanics({ ...base, wind: 8 }).meta["b.range"]);
    expect(head).toBeLessThan(calm);
    expect(tail).toBeGreaterThan(calm);
    const noAir = Number(runMechanics({ ...base, drag: "none", wind: -8 }).meta["b.range"]);
    expect(noAir).toBeCloseTo((30 * 30 * Math.sin((80 * Math.PI) / 180)) / 9.81, 4);
  });

  it("a spring oscillates with period 2π√(m/k)", () => {
    const k = 20;
    const m = 2;
    const r = runMechanics({ id: "s", duration: 10, gravity: 0, ground: false, stopOnLanding: false, dt: 0.001, springs: [{ a: "anchor", b: "mass", k, rest: 1 }], bodies: [{ name: "anchor", mass: 1, radius: 0.1, x: 0, y: 0, fixed: true }, { name: "mass", mass: m, radius: 0.1, x: 1.5, y: 0 }] });
    const T = 2 * Math.PI * Math.sqrt(m / k);
    expect(valueAt(r, "mass.x", T)).toBeCloseTo(1.5, 2);
    expect(valueAt(r, "mass.x", T / 2)).toBeCloseTo(0.5, 2);
  });

  it("rejects bad input with a named error", () => {
    expect(() => runMechanics({ id: "x", duration: 1, gravity: 9.8, bodies: [] })).toThrow(EngineError);
    expect(() => runMechanics({ id: "x", duration: 1, gravity: -1, bodies: [{ name: "a", mass: 1, radius: 1, x: 0, y: 0 }] })).toThrow(/Gravity/);
  });
});

describe("bouncing", () => {
  it("first contact, rebound height and rest are reported separately", () => {
    const h = 2;
    const g = 9.81;
    const e = 0.75;
    const r = runMechanics({ id: "b", duration: 20, gravity: g, drag: "none", ground: true, restitution: e, bodies: [{ name: "ball", mass: 0.6, radius: 0.12, x: 0, y: h }] });
    expect(Number(r.meta["ball.impactSpeed"])).toBeCloseTo(Math.sqrt(2 * g * h), 3);
    expect(Number(r.meta["ball.flightTime"])).toBeCloseTo(Math.sqrt((2 * h) / g), 3);
    expect(Number(r.meta["ball.bouncePeak"])).toBeCloseTo(e * e * h, 2);
    expect(Number(r.meta["ball.bounce1Peak"])).toBeCloseTo(e ** 2 * h, 2);
    expect(Number(r.meta["ball.bounce2Peak"])).toBeCloseTo(e ** 4 * h, 2);
    expect(Number(r.meta["ball.bounce3Peak"])).toBeCloseTo(e ** 6 * h, 2);
    expect(Number(r.meta["ball.bounces"])).toBeGreaterThan(3);
    expect(Number(r.meta["ball.stopTime"])).toBeGreaterThan(Number(r.meta["ball.flightTime"]));
    expect(Number(r.meta["ball.finalSpeed"])).toBeLessThan(0.1);
  });
});

describe("stock and flow", () => {
  it("exponential growth matches P0·e^(rt)", () => {
    const r = runStockFlow({ id: "pop", timeUnit: "Years", length: 20, step: 0.25, stocks: [{ name: "People", initial: 1000 }], flows: [{ name: "Growth", from: null, to: "People", rate: "[People] * [Rate]" }], variables: [{ name: "Rate", value: 0.05 }] });
    expect(r.series.People.at(-1)!).toBeCloseTo(1000 * Math.exp(1), 0);
  });

  it("a lookup table can read a variable, not only time", () => {
    const r = runStockFlow({ id: "season", timeUnit: "Months", length: 12, step: 1, algorithm: "Euler", stocks: [{ name: "Sales", initial: 0 }], flows: [{ name: "Sold", from: null, to: "Sales", rate: "[Season]" }], variables: [{ name: "Month number", value: "Months()" }], tables: [{ name: "Season", input: "Month number", points: [[0, 1], [10, 2], [12, 2]] }] });
    expect(r.series.Season[0]).toBeCloseTo(1, 9);
    expect(r.series.Season[5]).toBeCloseTo(1.5, 9);
    expect(r.series.Season[11]).toBeCloseTo(2, 9);
  });

  it("constant flows add up exactly", () => {
    const r = runStockFlow({ id: "shop", timeUnit: "Months", length: 12, step: 1, stocks: [{ name: "Cash", initial: 500000 }], flows: [{ name: "Revenue", from: null, to: "Cash", rate: "[Cups] * [Price]" }, { name: "Costs", from: "Cash", to: null, rate: 150000 }], variables: [{ name: "Cups", value: 1500 }, { name: "Price", value: 120 }] });
    expect(r.series.Cash.at(-1)).toBeCloseTo(500000 + 12 * (1500 * 120 - 150000), 6);
    expect(r.times.length).toBe(13);
  });

  it("an override changes a value only from its time", () => {
    const spec = { id: "b", timeUnit: "Months" as const, length: 12, step: 1, algorithm: "Euler" as const, stocks: [{ name: "Cash", initial: 0 }], flows: [{ name: "In", from: null, to: "Cash", rate: "[Price]" }], variables: [{ name: "Price", value: 100 }] };
    const r = runStockFlow({ ...spec, overrides: { Price: { value: 200, from: 6 } } });
    expect(r.series.Price[5]).toBe(100);
    expect(r.series.Price[6]).toBe(200);
    expect(r.series.Cash.at(-1)).toBeCloseTo(6 * 100 + 6 * 200, 6);
  });

  it("a formula override switches from its time", () => {
    const r = runStockFlow({ id: "b", timeUnit: "Months", length: 10, step: 1, algorithm: "Euler", stocks: [{ name: "C", initial: 0 }], flows: [{ name: "In", from: null, to: "C", rate: "[P] * 2" }], variables: [{ name: "P", value: 10 }], overrides: { In: { value: "[P] * 3", from: 5 } } });
    expect(r.series.C.at(-1)).toBeCloseTo(5 * 20 + 5 * 30, 6);
  });

  it("agents are deterministic for a seed and different across seeds", () => {
    const spec = { id: "flu", timeUnit: "Days" as const, length: 30, step: 1, stocks: [], flows: [], variables: [], agents: [{ name: "People", count: 200, states: [{ name: "Healthy", start: true }, { name: "Sick", start: "not [Healthy]" }], transitions: [{ from: "Healthy", to: "Sick", trigger: "chance" as const, value: 0.05 }] }] };
    const a = runStockFlow({ ...spec, seed: 7 });
    const b = runStockFlow({ ...spec, seed: 7 });
    const c = runStockFlow({ ...spec, seed: 8 });
    expect(a.series["People.Sick"]).toEqual(b.series["People.Sick"]);
    expect(a.series["People.Sick"]).not.toEqual(c.series["People.Sick"]);
    const total = a.series["People.Sick"].map((s, i) => s + a.series["People.Healthy"][i]);
    expect(total.every((x) => x === 200)).toBe(true);
    const expected = 200 * (1 - Math.pow(1 - 0.05, 30));
    expect(Math.abs(a.series["People.Sick"].at(-1)! - expected)).toBeLessThan(25);
  });

  it("scheduled events fire at their time", () => {
    const r = runStockFlow({ id: "e", timeUnit: "Months", length: 12, step: 1, algorithm: "Euler", stocks: [{ name: "Cash", initial: 1000 }], flows: [], variables: [], events: [{ name: "Repair", trigger: "at", value: 6, action: "[Cash] <- [Cash] - 400" }] });
    expect(r.series.Cash[5]).toBe(1000);
    expect(r.series.Cash.at(-1)).toBe(600);
    expect(r.events[0]).toMatchObject({ time: 6, label: "Repair" });
  });

  it("events fire under the default solver and small steps", () => {
    for (const step of [1, 0.25]) {
      const r = runStockFlow({ id: "e", timeUnit: "Months", length: 24, step, stocks: [{ name: "Cash", initial: 1000 }], flows: [], variables: [], events: [{ name: "Repair", trigger: "at", value: 15, action: "[Cash] <- [Cash] - 400" }] });
      expect(r.series.Cash.at(-1)).toBe(600);
      expect(r.meta.algorithm).toBe("Euler");
    }
  });

  it("reports unknown names and impossible numbers", () => {
    expect(() => runStockFlow({ id: "x", timeUnit: "Years", length: 2, stocks: [], flows: [], variables: [{ name: "A", value: "[B] * 2" }] })).toThrow(/\[B\]/);
    expect(() => runStockFlow({ id: "x", timeUnit: "Years", length: 2, stocks: [], flows: [], variables: [{ name: "A", value: "1/0" }] })).toThrow(EngineError);
  });
});

describe("games", () => {
  const pd = { cc: [3, 3] as [number, number], cd: [0, 5] as [number, number], dc: [5, 0] as [number, number], dd: [1, 1] as [number, number] };
  it("tit-for-tat against always-defect", () => {
    const r = runGame({ id: "g", moves: ["Cooperate", "Defect"], payoffs: pd, rounds: 10, players: [{ name: "You", strategy: "tit-for-tat" }, { name: "Rival", strategy: "always-defect" }] });
    expect(r.series["You.score"].at(-1)).toBe(0 + 9 * 1);
    expect(r.series["Rival.score"].at(-1)).toBe(5 + 9 * 1);
  });
  it("tournament ranks nice reciprocators above always-defect over long games", () => {
    const r = runGame({ id: "t", moves: ["Cooperate", "Defect"], payoffs: pd, rounds: 200, players: [{ name: "A", strategy: "tit-for-tat" }, { name: "B", strategy: "tit-for-tat" }], tournament: ["tit-for-tat", "always-defect", "grim", "always-cooperate", "pavlov"] });
    expect(Number(r.meta["total.tit-for-tat"])).toBeGreaterThan(Number(r.meta["total.always-defect"]));
  });
});

describe("decisions", () => {
  it("rolls back expected values", () => {
    const s = solveDecision({ id: "d", unit: "₹", nodes: [
      { id: "start", label: "Open the shop?", kind: "choice" },
      { id: "open", label: "Open", kind: "chance", parent: "start", cost: 500000 },
      { id: "good", label: "Busy street", kind: "outcome", parent: "open", probability: 0.6, value: 1200000 },
      { id: "bad", label: "Quiet street", kind: "outcome", parent: "open", probability: 0.4, value: 200000 },
      { id: "keep", label: "Keep the job", kind: "outcome", parent: "start", value: 300000 },
    ] });
    expect(s.get("open")!.expected).toBeCloseTo(0.6 * 1200000 + 0.4 * 200000 - 500000, 6);
    expect(s.get("start")!.best).toBe("open");
    expect(() => runDecision({ id: "d", unit: "", nodes: [{ id: "a", label: "A", kind: "chance" }, { id: "b", label: "B", kind: "outcome", parent: "a", probability: 0.5, value: 1 }] })).toThrow(/100%/);
  });
});

describe("monte carlo", () => {
  it("bands are ordered and centred", () => {
    const { bands } = monteCarlo({ id: "mc", timeUnit: "Months", length: 12, step: 1, algorithm: "Euler", stocks: [{ name: "Cash", initial: 0 }], flows: [{ name: "Sales", from: null, to: "Cash", rate: "RandNormal(100, 20)" }], variables: [] }, 200, ["Cash"]);
    const last = bands.Cash.p50.length - 1;
    expect(bands.Cash.p10[last]).toBeLessThan(bands.Cash.p50[last]);
    expect(bands.Cash.p50[last]).toBeLessThan(bands.Cash.p90[last]);
    expect(bands.Cash.p50[last]).toBeGreaterThan(1100);
    expect(bands.Cash.p50[last]).toBeLessThan(1300);
  });
});

describe("time machine branches", () => {
  it("gravity switched mid-flight changes only the rest of the path", () => {
    const base = { id: "lab", duration: 60, gravity: 9.81, drag: "none" as const, bodies: [{ name: "b", mass: 1, radius: 0.1, x: 0, y: 0, speed: 20, angle: 60 }] };
    const plain = runMechanics(base);
    const tSwitch = 1;
    const switched = runMechanics({ ...base, switchAt: { t: tSwitch, gravity: 1.62 } });
    const i = plain.times.findIndex((t) => t >= tSwitch - 1e-9);
    expect(switched.series["b.y"][i - 1]).toBeCloseTo(plain.series["b.y"][i - 1], 9);
    expect(Number(switched.meta["b.range"])).toBeGreaterThan(Number(plain.meta["b.range"]) * 2);
    const vy1 = 20 * Math.sin(Math.PI / 3) - 9.81 * tSwitch;
    const y1 = 20 * Math.sin(Math.PI / 3) * tSwitch - 0.5 * 9.81 * tSwitch * tSwitch;
    const tLand = tSwitch + (vy1 + Math.sqrt(vy1 * vy1 + 2 * 1.62 * y1)) / 1.62;
    expect(Number(switched.meta["b.range"])).toBeCloseTo(20 * Math.cos(Math.PI / 3) * tLand, 3);
  });
});

describe("engines refuse runaway work", () => {
  it("a tiny repeating event is rejected instead of looping", () => {
    expect(() => runStockFlow({ id: "x", timeUnit: "Months", length: 10000, step: 1, stocks: [{ name: "C", initial: 0 }], flows: [], variables: [], events: [{ name: "E", trigger: "every", value: 0.0001, action: "[C] <- [C] + 1" }] })).toThrow(/too often/);
  });
  it("too many agent-steps are rejected", () => {
    expect(() => runStockFlow({ id: "x", timeUnit: "Days", length: 20000, step: 1, stocks: [], flows: [], variables: [], agents: [{ name: "P", count: 5000, states: [{ name: "A", start: true }], transitions: [] }] })).toThrow(/agent work/);
  });
  it("long mechanics runs are bounded in steps and bodies", () => {
    const t0 = performance.now();
    const r = runMechanics({ id: "m", duration: 100000, gravity: 0, ground: false, stopOnLanding: false, bodies: [{ name: "a", mass: 1, radius: 1, x: 0, y: 0, vx: 1 }] });
    expect(performance.now() - t0).toBeLessThan(3000);
    expect(r.series["a.x"].at(-1)!).toBeCloseTo(100000, 0);
    expect(() => runMechanics({ id: "m", duration: 1, gravity: 1, bodies: Array.from({ length: 21 }, (_, i) => ({ name: `b${i}`, mass: 1, radius: 1, x: i, y: 1 })) })).toThrow(/20 bodies/);
  });
});
