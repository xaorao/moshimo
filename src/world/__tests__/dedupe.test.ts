import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { dedupeStatements } from "../dedupe";
import { engineJobs, evaluateProgram, parseProgram, validateProgram } from "../validate";
import { runJob } from "../../engines/run";

const fixture = fs.readFileSync(path.join(__dirname, "fixtures/milk-duplicate.openui"), "utf8");

describe("duplicate statement names", () => {
  it("are reported as errors", () => {
    expect(validateProgram(fixture).issues.some((i) => i.code === "duplicate-id" && i.statementId === "growth")).toBe(true);
  });

  it("an engine part and a display element with one name are split apart, and the engine gets its flow back", () => {
    const { program, renamed } = dedupeStatements(fixture);
    expect(renamed).toEqual(["growth → growth2"]);
    expect(validateProgram(program).issues.filter((i) => i.severity === "error")).toEqual([]);
    const ev = evaluateProgram(parseProgram(program));
    const job = engineJobs(ev.root!).find((j) => j.id === "milk")!.job!;
    const r = runJob(job);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.result.series.Bacteria.at(-1)!).toBeGreaterThan(1e8);
  });

  it("leaves names alone inside strings and ambiguous duplicates for the repair step", () => {
    const p = `a = Variable("a", 1)\na = Variable("b", 2)\nx = Explain("growth", "growth is fast")`;
    const r = dedupeStatements(p);
    expect(r.unresolved).toEqual(["a"]);
    expect(r.program).toBe(p);
  });
});
