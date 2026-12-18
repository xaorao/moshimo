import { describe, expect, it } from "vitest";
import { flagshipBySlug } from "../flagships";
import { evaluateProgram, parseProgram, engineJobs } from "@/world/validate";
import { runJob } from "@/engines/run";

function run(slug: string, overrides: Record<string, unknown> = {}) {
  const ev = evaluateProgram(parseProgram(flagshipBySlug(slug)!.program), overrides);
  const { job } = engineJobs(ev.root!)[0];
  const r = runJob(job!);
  if (!r.ok) throw new Error(r.error.message);
  return r.result;
}

describe("flagship outcomes are plausible", () => {
  it("projectile range equals v² sin 2θ / g", () => {
    const r = run("projectile");
    expect(Number(r.meta["ball.range"])).toBeCloseTo((18 * 18 * Math.sin((80 * Math.PI) / 180)) / 9.81, 3);
  });

  it("café: month-one loss, steady profit near 10–20% of sales, and the levers matter", () => {
    const r = run("coffee-shop");
    const profit = r.series["Profit"];
    const revenue = r.series["Revenue"];
    expect(profit[0]).toBeLessThan(0);
    const margin = profit.at(-1)! / revenue.at(-1)!;
    expect(margin).toBeGreaterThan(0.05);
    expect(margin).toBeLessThan(0.25);
    const cash = r.series["Cash"];
    expect(Math.min(...cash)).toBeLessThan(cash[0]);
    const rich = run("coffee-shop", { $rent: 150000 });
    expect(Math.min(...rich.series["Cash"])).toBeLessThan(0);
  });

  it("city: today's fare is an equilibrium, free fares move trips to transit", () => {
    const today = run("free-transit");
    expect(Math.abs(today.series["Transit trips"].at(-1)! - 350)).toBeLessThan(15);
    const free = run("free-transit", { $fare: 0 });
    expect(free.series["Transit trips"].at(-1)!).toBeGreaterThan(450);
    expect(free.series["Crowding"].at(-1)!).toBeGreaterThan(0.95);
    const more = run("free-transit", { $fare: 0, $trains: 12 });
    expect(more.series["Car trips"].at(-1)!).toBeLessThan(free.series["Car trips"].at(-1)!);
  });

  it("ecosystem: without foxes rabbits approach the meadow capacity", () => {
    const r = run("ecosystem", { $foxes: 0 });
    expect(r.series["Rabbits"].at(-1)!).toBeGreaterThan(1900);
    expect(r.series["Foxes"].every((f) => f === 0)).toBe(true);
  });

  it("dilemma: tit-for-tat vs always-defect over 20 rounds is 19 to 24", () => {
    const r = run("prisoners-dilemma");
    expect(r.series["You.score"].at(-1)).toBe(19);
    expect(r.series["Rival.score"].at(-1)).toBe(24);
  });

  it("job offer: expected value matches the hand calculation", () => {
    const r = run("startup-offer");
    expect(r.series["startup.expected"][0]).toBeCloseTo(0.2 * 4900000 + 0.45 * 900000 + 0.35 * -400000, 6);
    expect(r.series["stay.expected"][0]).toBeCloseTo(0.4 * 900000 + 0.6 * 450000, 6);
  });
});
