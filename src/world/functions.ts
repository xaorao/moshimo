import { defineFunction } from "@openuidev/lang-core";
import { z } from "zod/v4";
import { projectileFlightTime, projectilePeak, projectileRange } from "@/engines/mechanics";

const finite = (x: number) => (Number.isFinite(x) ? x : null);

export const RangeFn = defineFunction({
  name: "Range",
  description: "Horizontal range in m of a projectile with no air resistance: speed m/s, angle degrees, gravity m/s², optional launch height m.",
  params: z.object({ speed: z.number(), angle: z.number(), gravity: z.number(), height: z.number().optional() }),
  returns: z.number().nullable(),
  fn: ({ speed, angle, gravity, height }) => finite(projectileRange(speed, angle, gravity, height ?? 0)),
});

export const PeakFn = defineFunction({
  name: "Peak",
  description: "Highest point in m of a projectile with no air resistance.",
  params: z.object({ speed: z.number(), angle: z.number(), gravity: z.number(), height: z.number().optional() }),
  returns: z.number().nullable(),
  fn: ({ speed, angle, gravity, height }) => finite(projectilePeak(speed, angle, gravity, height ?? 0)),
});

export const FlightTimeFn = defineFunction({
  name: "FlightTime",
  description: "Time in s a projectile with no air resistance stays in the air.",
  params: z.object({ speed: z.number(), angle: z.number(), gravity: z.number(), height: z.number().optional() }),
  returns: z.number().nullable(),
  fn: ({ speed, angle, gravity, height }) => finite(projectileFlightTime(speed, angle, gravity, height ?? 0)),
});

export const BreakEvenFn = defineFunction({
  name: "BreakEven",
  description: "Units to sell per period to cover fixed costs: fixed cost, price per unit, variable cost per unit. Null when price does not exceed the variable cost.",
  params: z.object({ fixed: z.number(), price: z.number(), unitCost: z.number() }),
  returns: z.number().nullable(),
  fn: ({ fixed, price, unitCost }) => (price > unitCost ? Math.ceil(fixed / (price - unitCost)) : null),
});

export const RunwayFn = defineFunction({
  name: "Runway",
  description: "How many periods cash lasts at a steady burn per period. Null when burn is zero or negative (cash never runs out).",
  params: z.object({ cash: z.number(), burn: z.number() }),
  returns: z.number().nullable(),
  fn: ({ cash, burn }) => (burn > 0 ? cash / burn : null),
});

export const CompoundFn = defineFunction({
  name: "Compound",
  description: "Value after compounding: principal, rate per period (0.08 = 8%), number of periods.",
  params: z.object({ principal: z.number(), rate: z.number(), periods: z.number() }),
  returns: z.number().nullable(),
  fn: ({ principal, rate, periods }) => finite(principal * Math.pow(1 + rate, periods)),
});

export const PercentFn = defineFunction({
  name: "Percent",
  description: "part / total as a percentage number, rounded to digits (default 0). Null when total is 0.",
  params: z.object({ part: z.number(), total: z.number(), digits: z.number().optional() }),
  returns: z.number().nullable(),
  fn: ({ part, total, digits }) => {
    if (total === 0) return null;
    const f = Math.pow(10, digits ?? 0);
    return Math.round((part / total) * 100 * f) / f;
  },
});

export const WORLD_FUNCTIONS = [RangeFn, PeakFn, FlightTimeFn, BreakEvenFn, RunwayFn, CompoundFn, PercentFn];
