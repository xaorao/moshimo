import { describe, expect, it } from "vitest";
import { formatValue } from "../views/format";

const show = (v: number, unit: string) => {
  const f = formatValue(v, { unit });
  return `${f.text}${f.unit ? (f.unit.startsWith("/") ? f.unit : ` ${f.unit}`) : ""}`;
};

describe("money formatting is one style", () => {
  it("puts the currency first and keeps the rate after it", () => {
    expect(show(20000, "₹/month")).toBe("₹20,000/month");
    expect(show(1548000, "₹")).toBe("₹15.48 L");
    expect(show(2553900000, "₹/month")).toBe("₹255.39 Cr/month");
    expect(show(1200, "₹ per day")).toBe("₹1,200/day");
    expect(show(-3500000, "₹")).toBe("−₹35.00 L");
    expect(show(12.5, "$/hour")).toBe("$12.5/hour");
    expect(show(5, "Rs")).toBe("₹5");
  });
  it("leaves non-money units alone", () => {
    expect(show(25000, "km")).toBe("25.0k km");
    expect(show(3, "rounds")).toBe("3 rounds");
  });
});
