import { describe, expect, it } from "vitest";
import { flagshipBySlug } from "../../worlds/flagships";
import { projectileRange } from "../../engines/mechanics";
import { scorePrediction } from "../score";

const lab = flagshipBySlug("projectile")!.program;
const key = "lab.ball.range@end";

describe("class predictions are scored on the server", () => {
  it("computes the real answer from the world and the student's settings", () => {
    const truth = projectileRange(18, 40, 9.81);
    const near = scorePrediction(lab, {}, key, truth * 1.05)!;
    expect(near.actual).toBeCloseTo(truth, 1);
    expect(near.correct).toBe(true);
    expect(scorePrediction(lab, {}, key, truth * 1.5)!.correct).toBe(false);
  });

  it("uses the settings the student had, so changing them afterwards cannot fake a hit", () => {
    const at40 = scorePrediction(lab, {}, key, 30)!.actual;
    const at20 = scorePrediction(lab, { $angle: 20 }, key, 30)!.actual;
    expect(at20).not.toBeCloseTo(at40, 1);
  });

  it("ignores settings the world never declared and refuses unknown questions", () => {
    const base = scorePrediction(lab, {}, key, 30)!.actual;
    expect(scorePrediction(lab, { $notAThing: 1e9, constructor: 1 }, key, 30)!.actual).toBeCloseTo(base, 9);
    expect(scorePrediction(lab, {}, "lab.ball.peak@end", 1)).toBeNull();
  });
});
