import { describe, expect, it } from "vitest";
import { mentions, numbersIn, verifySources } from "../sources";
import { validateProgram } from "../../world/validate";

const world = (lines: string) => `root = World("T", "understand", [m], Chart("c", ["m.S"]), [], [Readout("S", "m.S", "")], [RealityCheck([], [], [], [])])
$e = 0.97
m = Model("m", "Months", 10, [S, v, w, q, r], 1)
${lines}`;

const pages: Record<string, string> = {
  "https://who.example/measles": "Two doses of measles vaccine are about 97% effective at preventing measles.",
  "https://stats.example/rent": "Average rent: ₹1,20,000 per month in 2025.",
  "https://lies.example/": "This page has 12 apples and nothing else.",
  "https://coincidence.example/": "Measles spreads through the air. " + "Other news. ".repeat(30) + "Our office was founded 42 years ago.",
};
const pageText = async (url: string) => pages[url] ?? null;

describe("numbers on a page", () => {
  it("reads Indian and Western grouping and decimals", () => {
    expect(numbersIn("₹1,20,000 and 1,200,000.5 and -3.25")).toEqual([120000, 1200000.5, -3.25]);
  });
  it("accepts a share written as a percentage", () => {
    expect(mentions([97], 0.97)).toBe(true);
    expect(mentions([97], 0.9)).toBe(false);
  });
});

describe("a Sourced value must be found where it claims to come from", () => {
  it("keeps values found on the page, in the question or in fetched data, and downgrades the rest", async () => {
    const program = world(`S = Stock("S", 120000, "₹", Sourced("City rent survey", "https://stats.example/rent"))
v = Variable("Vaccine efficacy", $e, "share", Sourced("WHO measles guidance", "https://who.example/measles"))
w = Variable("Made up", 0.42, "share", Sourced("A real looking page", "https://lies.example/"))
q = Variable("Office", 40, "people", Sourced("Your question: an office of 40 people"))
r = Variable("Book value", 5, "points", Sourced("Axelrod (1984)"))`);
    const { program: out, checks } = await verifySources(program, { question: "My office has 40 people", facts: [], pageText });
    const verdict = Object.fromEntries(checks.map((c) => [c.statementId, c.verdict]));
    expect(verdict).toEqual({ S: "page", v: "page", w: "downgraded", q: "question", r: "downgraded" });
    expect(out).toMatch(/w = Variable\("Made up", 0\.42, "share", Estimated\("From A real looking page; not confirmed automatically \(the number is not on the cited page\)/);
    expect(out).toMatch(/r = Variable\("Book value", 5, "points", Estimated\(/);
    expect(out).toContain(`Sourced("WHO measles guidance", "https://who.example/measles")`);
    expect(validateProgram(out).issues.filter((i) => i.severity === "error")).toEqual([]);
  });

  it("a claim of 'your question' with a number the person never gave is downgraded", async () => {
    const program = world(`S = Stock("S", 1, "", Estimated("x"))
v = Variable("Eff", 0.5, "", Estimated("x"))
w = Variable("W", 1, "", Estimated("x"))
q = Variable("Office", 400, "people", Sourced("Your question"))
r = Variable("R", 1, "", Estimated("x"))`);
    const { checks } = await verifySources(program, { question: "My office has 40 people", facts: [], pageText });
    expect(checks[0].verdict).toBe("downgraded");
  });

  it("fetched data only counts when it was not converted by the model", async () => {
    const program = world(`S = Stock("S", 1, "", Estimated("x"))
v = Variable("Eff", 0.5, "", Estimated("x"))
w = Variable("Rent", 83000, "₹", Sourced("Monid"))
q = Variable("Q", 1, "", Estimated("x"))
r = Variable("R", 1, "", Estimated("x"))`);
    const fact = { need: "Rent", label: "Rent", value: 83000, raw: 1000, factor: 83, offset: 0, conversion: "USD to INR", source: "x", fetched: "run", runId: "run" };
    expect((await verifySources(program, { question: "", facts: [fact], pageText })).checks[0].verdict).toBe("downgraded");
    expect((await verifySources(program, { question: "", facts: [{ ...fact, factor: 1 }], pageText })).checks[0].verdict).toBe("fetched-data");
    expect((await verifySources(program, { question: "", facts: [{ ...fact, factor: 1, offset: -32 }], pageText })).checks[0].verdict).toBe("downgraded");
  });

  it("only rechecks statements that changed", async () => {
    const program = world(`S = Stock("S", 1, "", Estimated("x"))
v = Variable("Eff", 0.5, "", Estimated("x"))
w = Variable("Made up", 0.42, "share", Sourced("A page", "https://lies.example/"))
q = Variable("Q", 1, "", Estimated("x"))
r = Variable("R", 1, "", Estimated("x"))`);
    expect((await verifySources(program, { question: "", facts: [], pageText, known: program })).checks).toEqual([]);
  });

  it("a number that appears on the page next to something unrelated does not count", async () => {
    const program = world(`S = Stock("S", 1, "", Estimated("x"))
v = Variable("Eff", 0.5, "", Estimated("x"))
w = Variable("Vaccine efficacy", 0.42, "share", Sourced("Measles guidance", "https://coincidence.example/"))
q = Variable("Q", 1, "", Estimated("x"))
r = Variable("R", 1, "", Estimated("x"))`);
    const { checks } = await verifySources(program, { question: "", facts: [], pageText });
    expect(checks[0]).toMatchObject({ verdict: "downgraded", reason: "the number appears on the cited page but not next to what it measures" });
  });
});
