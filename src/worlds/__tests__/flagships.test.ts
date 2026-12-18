import { describe, expect, it } from "vitest";
import { FLAGSHIPS } from "../flagships";
import { validateProgram } from "@/world/validate";

describe("flagship worlds", () => {
  for (const f of FLAGSHIPS) {
    it(`${f.slug} validates with no errors`, () => {
      const r = validateProgram(f.program);
      const errors = r.issues.filter((i) => i.severity === "error");
      if (errors.length || r.issues.length) console.log(f.slug, JSON.stringify(r.issues, null, 1), JSON.stringify(r.engines));
      expect(errors).toEqual([]);
      expect(r.stats.deadControls).toEqual([]);
    });
  }
});
