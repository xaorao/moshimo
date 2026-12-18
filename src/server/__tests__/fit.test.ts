import { describe, expect, it, vi } from "vitest";
import { ModelRefused } from "../stream";

vi.mock("../json", () => ({ generateJson: vi.fn() }));

describe("fit check", () => {
  it("a model refusal is treated as unsafe, never as permission to build", async () => {
    const { generateJson } = await import("../json");
    const { classify } = await import("../fit");
    vi.mocked(generateJson).mockRejectedValueOnce(new ModelRefused());
    const fit = await classify("How do I hack my neighbour's wifi?");
    expect(fit.fit).toBe("unsafe");
    expect(fit.suggestions.length).toBeGreaterThan(0);
  });
  it("other failures still surface as errors", async () => {
    const { generateJson } = await import("../json");
    const { classify } = await import("../fit");
    vi.mocked(generateJson).mockRejectedValueOnce(new Error("network"));
    await expect(classify("anything")).rejects.toThrow("network");
  });
});
