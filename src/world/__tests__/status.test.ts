import { describe, expect, it } from "vitest";
import { validateProgram } from "../validate";

const world = (status: string) => `root = World("Offer", "experiment", [choice], Paths("choice"), [Group("Odds", [Slider("Chance it does well", $p, 0, 0.55, 0.01, "")])], [verdict], [RealityCheck([], [], [], [])])
$p = 0.1
choice = Decision("choice", "₹", [Option("start", "Take the offer?", "choice"), Option("startup", "Join", "chance", "start"), Option("win", "Does well", "outcome", "startup", $p, 6000000), Option("fold", "Folds", "outcome", "startup", 1 - $p, 200000), Option("stay", "Stay", "outcome", "start", null, 900000)])
verdict = ${status}`;

describe("verdicts", () => {
  it("can compare one option with another, and that verdict follows the controls", () => {
    const r = validateProgram(world(`Status("Better than staying?", "choice.startup.expected", ">", "choice.stay.expected", "The startup is worth more on average", "Staying is worth more on average")`));
    expect(r.issues.filter((i) => i.severity === "error")).toEqual([]);
    expect(r.issues.some((i) => i.code === "static-verdict")).toBe(false);
  });

  it("a verdict that compares one option with 0 is flagged because it never changes", () => {
    const r = validateProgram(world(`Status("Worth it?", "choice.startup.expected", ">", 0, "Positive expected value", "Negative expected value")`));
    expect(r.issues.some((i) => i.code === "static-verdict")).toBe(true);
  });

  it("a comparison with a ref that does not exist is an error", () => {
    const r = validateProgram(world(`Status("Better?", "choice.startup.expected", ">", "choice.nothing.expected", "a", "b")`));
    expect(r.issues.some((i) => i.code === "bad-ref")).toBe(true);
  });
});
