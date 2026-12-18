import { describe, expect, it } from "vitest";
import { validateProgram } from "@/world/validate";
import { DOUBLE_PENDULUM } from "../sandbox-sample";

describe("sandbox worlds", () => {
  it("a well-formed sandbox validates without running its code on the server", () => {
    const r = validateProgram(DOUBLE_PENDULUM);
    expect(r.issues.filter((i) => i.severity === "error")).toEqual([]);
  });
  it("syntax errors and missing step are caught", () => {
    const broken = DOUBLE_PENDULUM.replace("const init = () =>", "const init = () =>> ");
    expect(validateProgram(broken).issues.some((i) => i.code === "engine-error")).toBe(true);
    const nostep = DOUBLE_PENDULUM.replace(/const step = /, "const stepx = ").replace(/\bstep\b(?!x)/g, "go");
    expect(validateProgram(nostep).ok).toBe(false);
  });
});
