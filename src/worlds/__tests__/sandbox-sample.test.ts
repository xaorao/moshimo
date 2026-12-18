import { describe, expect, it } from "vitest";
import { validateProgram } from "../../world/validate";
import { DOUBLE_PENDULUM } from "../sandbox-sample";

describe("double pendulum sample", () => {
  it("is a valid world", () => {
    expect(validateProgram(DOUBLE_PENDULUM).issues.filter((i) => i.severity === "error")).toEqual([]);
  });

  it("conserves energy over 20 simulated seconds", () => {
    const code = DOUBLE_PENDULUM.match(/Sandbox\("dp", "((?:[^"\\]|\\.)*)"/)![1].replace(/\\n/g, "\n");
    const { init, step } = new Function(`${code}\n;return { init, step };`)() as { init: () => Record<string, number>; step: (s: Record<string, number>, p: unknown, dt: number) => Record<string, number> };
    let s = step(init(), {}, 0);
    const e0 = s.energy;
    let worst = 0;
    for (let i = 0; i < 2000; i++) {
      s = step(s, {}, 0.01);
      worst = Math.max(worst, Math.abs(s.energy - e0));
    }
    expect(worst / Math.abs(e0)).toBeLessThan(1e-4);
  });
});
