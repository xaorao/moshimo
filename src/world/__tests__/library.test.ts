import { describe, expect, it } from "vitest";
import { createParser, generateSystemPrompt } from "@openuidev/lang-core";
import { serverLibrary } from "../server-library";
import { ALL_SPECS } from "../schema";

describe("world library", () => {
  it("builds a prompt that lists every component", () => {
    const prompt = generateSystemPrompt({ library: serverLibrary.toSpec(), promptOptions: { bindings: true, editMode: true } });
    for (const s of ALL_SPECS) expect(prompt).toContain(`${s.name}(`);
    expect(prompt.length).toBeGreaterThan(2000);
  });

  it("parses a projectile world with no errors", () => {
    const parser = createParser(serverLibrary.toJSONSchema(), "World");
    const program = `root = World("Projectile motion", "understand", [lab], stage, [angleS, speedS], [range], [rc])
$angle = 45
$speed = 20
lab = Motion("lab", 10, 9.81, [Body("ball", 0.145, 0.0366, 0, 0, $speed, $angle, "vermilion")], "none")
stage = Lab("lab", "ball", true)
angleS = Slider("Angle", $angle, 0, 90, 1, "°")
speedS = Slider("Speed", $speed, 1, 50, 0.5, "m/s")
range = Readout("Range", "lab.ball.range", "m", "end")
rc = RealityCheck(["R = v² sin 2θ / g"], [Assumption("No air resistance")], [Source("NCERT Physics Class 11, Chapter 4")], ["Ignores wind and spin"])`;
    const r = parser.parse(program);
    const errs = (r.meta?.errors ?? []).filter((e: { code: string }) => e.code !== "unknown-statement");
    expect(errs).toEqual([]);
    expect(r.root?.typeName).toBe("World");
  });
});
