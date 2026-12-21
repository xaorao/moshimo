import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const settled: { usd: number | null; note: string }[] = [];
const plans: unknown[] = [];

vi.mock("../meter", () => ({
  reserveData: vi.fn(async () => (usd: number | null, note: string) => {
    settled.push({ usd, note });
  }),
}));
vi.mock("../json", () => ({
  generateJson: vi.fn(async () => plans.shift()),
}));

import { affordable, chargedUsd, groundingFor } from "../ground";

const need = { needs: [{ label: "Average rent", query: "commercial rent", details: "Pune", unit: "₹/month" }] };
const pick = { index: 0 };
const usable = { usable: true, body: { city: "Pune" }, queryParams: {}, pathParams: {} };

function api(run: { status: number; body: unknown }, polled?: unknown) {
  const calls: { url: string; body: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { body?: string }) => {
      calls.push({ url, body: init?.body ? JSON.parse(init.body) : undefined });
      const json = (status: number, data: unknown) => new Response(JSON.stringify(data), { status });
      if (url.endsWith("/v1/discover/endpoints")) return json(200, { items: [{ provider: "acme", endpoint: "/rent" }], total: 1 });
      if (url.endsWith("/v1/inspect")) return json(200, { providerName: "Acme Data", endpoint: "/rent", docUrl: "https://acme.example/docs", input: {} });
      if (url.endsWith("/v1/run")) return json(run.status, run.body);
      if (url.includes("/v1/runs/")) return json(200, polled);
      return json(404, {});
    }),
  );
  return calls;
}

describe("chargedUsd", () => {
  it("reads the charge from cost.value in US dollars", () => {
    expect(chargedUsd(200, { status: "COMPLETED", cost: { value: 0.012, currency: "USD" } })).toBe(0.012);
  });
  it("is zero for responses Monid never charges", () => {
    for (const s of [400, 402, 408, 410, 429, 502]) expect(chargedUsd(s, null)).toBe(0);
    expect(chargedUsd(200, { status: "BLOCKED" })).toBe(0);
  });
  it("is unknown, so the full hold is kept, when a run gives no cost", () => {
    expect(chargedUsd(200, { status: "COMPLETED" })).toBeNull();
    expect(chargedUsd(500, null)).toBeNull();
  });
});

describe("affordable", () => {
  it("skips sources whose fixed price is above the cap", () => {
    expect(affordable({ provider: "a", endpoint: "/x", price: { type: "PER_CALL", amount: { value: 0.03 } } }, 0.05)).toBe(true);
    expect(affordable({ provider: "a", endpoint: "/x", price: { type: "PER_CALL", amount: { value: 0.08 } } }, 0.05)).toBe(false);
    expect(affordable({ provider: "a", endpoint: "/x", price: { type: "PER_RESULT", amount: { value: 0.001 }, flatFee: { value: 0.06 } } }, 0.05)).toBe(false);
    expect(affordable({ provider: "a", endpoint: "/x" }, 0.05)).toBe(true);
  });
});

describe("groundingFor", () => {
  beforeEach(() => {
    settled.length = 0;
    plans.length = 0;
    process.env.MONID_API_KEY = "test-key";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.MONID_API_KEY;
  });

  it("returns nothing and calls nothing without a key", async () => {
    delete process.env.MONID_API_KEY;
    const calls = api({ status: 200, body: {} });
    expect(await groundingFor("rent in Pune?", [], new AbortController().signal)).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it("keeps a number only when it is in the returned data, and records the real charge once", async () => {
    plans.push({ needs: [{ ...need.needs[0], query: "rent pune A" }] }, pick, usable, { found: true, what: "Median shop rent, Pune", unit: "₹/month", raw: 85000, factor: 1, offset: 0, conversion: "", evidence: "median 85000" });
    const calls = api({ status: 200, body: { runId: "01RUN", status: "COMPLETED", output: { median: 85000 }, cost: { value: 0.004, currency: "USD" }, price: { type: "PER_CALL", amount: { value: 0.004, currency: "USD" } } } });
    const g = await groundingFor("Can my café in Pune survive?", [], new AbortController().signal);
    expect(g?.facts).toHaveLength(1);
    expect(g?.facts[0]).toMatchObject({ need: "Average rent", label: "Median shop rent, Pune", unit: "₹/month", value: 85000, raw: 85000, factor: 1, runId: "01RUN", cost: 0.004, source: "Acme Data via Monid (/rent)" });
    expect(settled).toEqual([{ usd: 0.004, note: expect.stringContaining("01RUN") }]);
    const run = calls.find((c) => c.url.endsWith("/v1/run"))!.body as { maxCost: number; input: unknown; tag: string };
    expect(run.maxCost).toBeGreaterThan(0);
    expect(run.input).toEqual({ body: { city: "Pune" }, queryParams: {}, pathParams: {} });
  });

  it("rejects a number the data does not contain", async () => {
    plans.push({ needs: [{ ...need.needs[0], query: "rent pune B" }] }, pick, usable, { found: true, what: "x", unit: "₹/month", raw: 99999, factor: 1, offset: 0, conversion: "", evidence: "made up" });
    api({ status: 200, body: { runId: "01RUN", status: "COMPLETED", output: { median: 85000 }, cost: { value: 0.004, currency: "USD" } } });
    const g = await groundingFor("Can my café in Pune survive?", [], new AbortController().signal);
    expect(g?.facts).toEqual([]);
    expect(g?.attempts[0].outcome).toMatch(/not in the returned data/);
  });

  it("settles a refused run once, at zero", async () => {
    plans.push({ needs: [{ ...need.needs[0], query: "rent pune C" }] }, pick, usable);
    api({ status: 402, body: { code: "WALLET_INSUFFICIENT_FUNDS", message: "top up" } });
    const g = await groundingFor("Can my café in Pune survive?", [], new AbortController().signal);
    expect(g?.facts).toEqual([]);
    expect(g?.attempts[0].outcome).toBe("Monid wallet is out of credit.");
    expect(settled).toEqual([{ usd: 0, note: expect.any(String) }]);
  });

  it("follows an accepted run until it completes", async () => {
    plans.push({ needs: [{ ...need.needs[0], query: "rent pune D" }] }, pick, usable, { found: true, what: "Shop rent for 400 sq ft, Pune", unit: "₹/month", raw: 120, factor: 400, offset: 0, conversion: "₹ per sq ft × 400 sq ft", evidence: "120 per sq ft" });
    api({ status: 202, body: { runId: "01ASYNC", status: "READY" } }, { runId: "01ASYNC", status: "COMPLETED", output: { perSqFt: 120 }, cost: { value: 0.01, currency: "USD" } });
    const g = await groundingFor("Can my café in Pune survive?", [], new AbortController().signal);
    expect(g?.facts[0]).toMatchObject({ value: 48000, raw: 120, factor: 400, conversion: "₹ per sq ft × 400 sq ft", cost: 0.01 });
    expect(settled).toHaveLength(1);
  }, 10000);

  it("converts with an offset, such as Fahrenheit to Celsius, and keeps the raw number", async () => {
    plans.push({ needs: [{ label: "Temperature", query: "current weather for a city", details: "Bengaluru", unit: "°C" }] }, pick, usable, { found: true, what: "Temperature now in Bengaluru", unit: "°C", raw: 77, factor: 0.5556, offset: -17.7778, conversion: "°F to °C", evidence: "77 F" });
    api({ status: 200, body: { runId: "01W", status: "COMPLETED", output: { temperature: 77 }, cost: { value: 0.05, currency: "USD" } } });
    const g = await groundingFor("Bike or metro in Bengaluru?", [], new AbortController().signal);
    expect(g?.facts[0]).toMatchObject({ raw: 77, factor: 0.5556, offset: -17.7778, conversion: "°F to °C" });
    expect(g?.facts[0].value).toBeCloseTo(25, 1);
  });

  it("gives up when no source can return the value", async () => {
    plans.push({ needs: [{ ...need.needs[0], query: "rent F" }] }, { index: -1 });
    const calls = api({ status: 200, body: {} });
    const g = await groundingFor("Can my café in Pune survive?", [], new AbortController().signal);
    expect(g?.attempts[0].outcome).toBe("No data source can return this value.");
    expect(calls.some((c) => c.url.endsWith("/v1/run"))).toBe(false);
    expect(settled).toEqual([]);
  });

  it("says the source had no data when the provider answered with an error", async () => {
    plans.push({ needs: [{ label: "Barista wage", query: "salary insights for a job title in a city", details: "Barista, Pune", unit: "₹/month" }] }, pick, usable);
    api({ status: 200, body: { runId: "01I", status: "COMPLETED", output: null, cost: { value: 0, currency: "USD" }, providerResponse: { httpStatus: 422, error: { error: { message: "Salary data not found for 'Barista'" } } } } });
    const g = await groundingFor("Can my café in Pune survive?", [], new AbortController().signal);
    expect(g?.facts).toEqual([]);
    expect(g?.attempts[0].outcome).toBe("The data source had nothing for this (Salary data not found for 'Barista').");
    expect(settled).toEqual([{ usd: 0, note: expect.any(String) }]);
  });

  it("does not use a run the provider failed", async () => {
    plans.push({ needs: [{ ...need.needs[0], query: "rent pune E" }] }, pick, usable);
    api({ status: 200, body: { runId: "01F", status: "FAILED", cost: { value: 0, currency: "USD" } } });
    const g = await groundingFor("Can my café in Pune survive?", [], new AbortController().signal);
    expect(g?.facts).toEqual([]);
    expect(g?.attempts[0].outcome).toBe("The data run ended as FAILED.");
    expect(settled).toEqual([{ usd: 0, note: expect.any(String) }]);
  });
});
