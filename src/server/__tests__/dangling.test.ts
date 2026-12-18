import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { dropDanglingListRefs } from "../build";
import { validateProgram } from "../../world/validate";

const fixture = path.join(__dirname, "fixtures/kirana-dangling.openui");

describe("dangling list references", () => {
  it("drops a name that is only listed and never defined", () => {
    const report = { ok: false, issues: [{ severity: "error", code: "unresolved", message: "", statementId: "b" }] } as never;
    expect(dropDanglingListRefs("m = M([a, b, c])", report)).toBe("m = M([a, c])");
    expect(dropDanglingListRefs("m = M([b, a])", report)).toBe("m = M([a])");
    expect(dropDanglingListRefs("m = M([a, b])", report)).toBe("m = M([a])");
    expect(dropDanglingListRefs("m = M([b])", report)).toBe("m = M([])");
  });

  it("leaves the program alone when the name is used anywhere else", () => {
    const report = { ok: false, issues: [{ severity: "error", code: "unresolved", message: "", statementId: "b" }] } as never;
    expect(dropDanglingListRefs("m = M([a, b])\nx = Readout(b)", report)).toBe("m = M([a, b])\nx = Readout(b)");
    const mixed = { ok: false, issues: [{ severity: "error", code: "unresolved", message: "", statementId: "b" }, { severity: "error", code: "bad-ref", message: "" }] } as never;
    expect(dropDanglingListRefs("m = M([a, b])", mixed)).toBe("m = M([a, b])");
  });

  it("turns the real failed kirana world into a valid one", () => {
    const program = fs.readFileSync(fixture, "utf8");
    const before = validateProgram(program);
    expect(before.ok).toBe(false);
    const after = validateProgram(dropDanglingListRefs(program, before));
    expect(after.issues.filter((i) => i.severity === "error")).toEqual([]);
  });
});
