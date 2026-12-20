import { describe, expect, it } from "vitest";
import { changeLines, programStats } from "@/world/inspect";
import { FLAGSHIPS } from "@/worlds/flagships";

const base = `root = World("Cafe", "understand", [m], stage, [g], [r], [], "q")
$rent = 70000
$thing = "Cricket ball"
$air = false
rentS = Slider("Base rent", $rent, 0, 200000, 1000, "₹")
m = Model("m", 24, [cash], [], [])
cash = Stock("Cash", 500000, Estimated("Savings stated by the user"))
r = Readout("Cash", "m.cash", "₹", "now", "number", 0)`;

describe("changeLines", () => {
  it("names a changed literal with old and new values", () => {
    expect(changeLines(base, base.replace("$rent = 70000", "$rent = 84000"))).toEqual(["Base rent: 70,000 → 84,000"]);
  });
  it("names string and boolean literals", () => {
    const after = base.replace('"Cricket ball"', '"Pumpkin"').replace("$air = false", "$air = true");
    expect(changeLines(base, after)).toEqual(["Thing: Cricket ball → Pumpkin", "Air: off → on"]);
  });
  it("uses the component's own label and reports changed numbers", () => {
    const after = base.replace('Slider("Base rent", $rent, 0, 200000', 'Slider("Base rent", $rent, 0, 400000');
    expect(changeLines(base, after)).toEqual(["Base rent: 2,00,000 → 4,00,000"]);
  });
  it("reports added and removed parts", () => {
    const after = base.replace(/\nr = Readout.*$/, "") + '\nshock = Event("Rent doubles", 9)';
    expect(changeLines(base, after)).toEqual(["New event: Rent doubles", "Removed: Cash"]);
  });
  it("says rules rewritten when the shape changes", () => {
    const after = base.replace('Stock("Cash", 500000,', 'Stock("Cash", 500000 - $rent,');
    expect(changeLines(base, after)).toEqual(["Cash: rules rewritten"]);
  });
  it("skips pure wiring changes such as a new item in a list", () => {
    const after = base.replace("[cash], [], []", "[cash, staffLeft], [], []") + '\nstaffLeft = Event("A barista quits", 4)';
    expect(changeLines(base, after)).toEqual(["New event: A barista quits"]);
  });
  it("shows a changed formula and lists value changes first", () => {
    const b = 'rent = Variable("Monthly rent", "[Base rent]", "₹")\n$rent = 70000';
    const a = 'rent = Variable("Monthly rent", "[Base rent] * 2", "₹")\n$rent = 90000';
    expect(changeLines(b, a)).toEqual(["Rent: 70,000 → 90,000", "Monthly rent: now [Base rent] * 2"]);
  });
  it("returns nothing when nothing changed and caps long lists", () => {
    expect(changeLines(base, base)).toEqual([]);
    const many = base + Array.from({ length: 10 }, (_, i) => `\nx${i} = ${i}`).join("");
    const lines = changeLines(base, many, 4);
    expect(lines).toHaveLength(4);
    expect(lines[3]).toBe("and 7 more");
  });
});

describe("programStats", () => {
  it("counts statements, engines, controls and provenance", () => {
    const s = programStats(base);
    expect(s.statements).toBe(8);
    expect(s.state).toBe(3);
    expect(s.engines).toBe(1);
    expect(s.controls).toBe(1);
    expect(s.estimated).toBe(1);
    expect(s.sourced).toBe(0);
    expect(s.components.find((c) => c.name === "Slider")?.count).toBe(1);
  });
  it("counts parts written inline and ignores actions and text", () => {
    const s = programStats(`g = Group("Money", [Slider("Rent (Base)", $rent, 0, 1, 1, ""), Toggle("Rival", $r)])\nt = Suggest("Moon", @Set($g, 1.62))`);
    expect(s.controls).toBe(2);
    expect(s.components.map((c) => c.name).sort()).toEqual(["Group", "Slider", "Suggest", "Toggle"]);
  });
  it("finds at least one engine and one control in every flagship world", () => {
    for (const f of FLAGSHIPS) expect(programStats(f.program).controls, f.slug).toBeGreaterThan(0);
    for (const f of FLAGSHIPS) expect(programStats(f.program).engines, f.slug).toBeGreaterThan(0);
  });
});

describe("changeLines on a real What-if", () => {
  it("describes the rent-and-barista change in plain words", async () => {
    const { readFileSync } = await import("node:fs");
    const dir = new URL("./fixtures/", import.meta.url);
    const before = readFileSync(new URL("coffee-before.lang", dir), "utf8");
    const after = readFileSync(new URL("coffee-rent-quit.lang", dir), "utf8");
    const lines = changeLines(before, after, 20);
    expect(lines).toContain("New control: Rent doubles (on)");
    expect(lines).toContain("New control: A barista quits (on)");
    expect(lines.some((l) => l.startsWith("Staff: Baristas hired minus"))).toBe(true);
    expect(lines).toContain("New chart: Monthly profit");
    expect(lines.filter((l) => /rules rewritten/.test(l))).toEqual([]);
    expect(new Set(lines).size).toBe(lines.length);
  });
});
