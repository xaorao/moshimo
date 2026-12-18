import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { adoptOrphanParts } from "../dedupe";
import { engineJobs, evaluateProgram, parseProgram, validateProgram } from "../validate";
import { runJob } from "../../engines/run";

const load = (n: string) => fs.readFileSync(path.join(__dirname, `fixtures/orphan-${n}.openui`), "utf8");

function series(program: string, engine: string, key: string): number[] {
  const ev = evaluateProgram(parseProgram(program));
  const r = runJob(engineJobs(ev.root!).find((j) => j.id === engine)!.job!);
  if (!r.ok) throw new Error(r.error.message);
  return r.result.series[key];
}

describe("model parts that were defined but never listed", () => {
  it("are attached to the model, so sleep debt actually builds", () => {
    const before = load("health-20");
    const { program, adopted } = adoptOrphanParts(before);
    expect(adopted.sort()).toEqual(["build → sleep", "drain → sleep", "fill → sleep", "repay → sleep"]);
    expect(Math.max(...series(before, "sleep", "Sleep debt").map(Math.abs))).toBe(0);
    expect(Math.max(...series(program, "sleep", "Sleep debt"))).toBeGreaterThan(0);
    expect(validateProgram(program).issues.filter((i) => i.severity === "error")).toEqual([]);
  });

  it("brings grazing back to the wolf, elk and plant cascade", () => {
    const { program, adopted } = adoptOrphanParts(load("ecology-11"));
    expect(adopted).toContain("plantsEaten → park");
    expect(validateProgram(program).issues.filter((i) => i.severity === "error")).toEqual([]);
  });

  it("puts the renter's deposits back into the rent-or-buy comparison", () => {
    const { program, adopted } = adoptOrphanParts(load("decisions-10"));
    expect(adopted.sort()).toEqual(expect.arrayContaining(["ownDeposit → home", "rentDeposit → home"]));
    expect(validateProgram(program).issues.filter((i) => i.severity === "error")).toEqual([]);
  });

  it("does nothing when every part is listed", () => {
    const p = `root = World("T", "understand", [m], Chart("c", ["m.S"]), [], [], [RealityCheck([], [], [], [])])\nm = Model("m", "Months", 10, [S, f], 1)\nS = Stock("S", 0)\nf = Flow("In", null, "S", 1)`;
    expect(adoptOrphanParts(p)).toEqual({ program: p, adopted: [] });
  });
});
