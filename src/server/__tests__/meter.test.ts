import { describe, expect, it, beforeAll } from "vitest";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { MockLanguageModelV4, convertArrayToReadableStream } from "ai/test";
import { generateText, streamText, wrapLanguageModel } from "ai";

const freshLedger = () => {
  process.env.MOSHIMO_SPEND_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "moshimo-spend-"));
  return path.join(process.env.MOSHIMO_SPEND_DIR, "spend.jsonl");
};

beforeAll(() => {
  freshLedger();
});

const usage = (input: number, read: number, write: number, output: number) => ({
  inputTokens: { total: input + read + write, noCache: input, cacheRead: read, cacheWrite: write },
  outputTokens: { total: output, text: output, reasoning: 0 },
});

describe("spend meter", () => {
  it("prices Sonnet 5.5 from the published rates", async () => {
    const { costOf } = await import("../meter");
    expect(costOf("claude-sonnet-5-5", usage(1_000_000, 0, 0, 0))).toBeCloseTo(2, 9);
    expect(costOf("claude-sonnet-5-5", usage(0, 1_000_000, 0, 0))).toBeCloseTo(0.1, 9);
    expect(costOf("claude-sonnet-5-5", usage(0, 0, 1_000_000, 0))).toBeCloseTo(2.5, 9);
    expect(costOf("claude-sonnet-5-5", usage(0, 0, 0, 1_000_000))).toBeCloseTo(10, 9);
    expect(costOf("claude-sonnet-5-5", usage(29, 15042, 0, 1738))).toBeCloseTo((29 * 2 + 15042 * 0.1 + 1738 * 10) / 1e6, 12);
  });

  it("records server-key calls and refuses once the cap is reached", async () => {
    const { meterMiddleware, spentUsd } = await import("../meter");
    freshLedger();
    process.env.MOSHIMO_SPEND_CAP_USD = "0.15";
    const mock = new MockLanguageModelV4({ doGenerate: async () => ({ content: [{ type: "text", text: "ok" }], finishReason: { unified: "stop", raw: "end_turn" }, usage: usage(0, 0, 0, 3000), warnings: [] }) });
    const model = wrapLanguageModel({ model: mock, middleware: meterMiddleware("claude-sonnet-5-5", "world", true, null) });
    await generateText({ model, prompt: "a", maxOutputTokens: 3000 });
    expect(spentUsd()).toBeCloseTo(0.03, 9);
    await generateText({ model, prompt: "b", maxOutputTokens: 3000 });
    expect(spentUsd()).toBeCloseTo(0.06, 9);
    await generateText({ model, prompt: "c", maxOutputTokens: 3000 });
    await generateText({ model, prompt: "c", maxOutputTokens: 3000 });
    expect(spentUsd()).toBeCloseTo(0.12, 9);
    await expect(generateText({ model, prompt: "d", maxOutputTokens: 3000 })).rejects.toThrow(/budget is used up/);
    const free = wrapLanguageModel({ model: mock, middleware: meterMiddleware("claude-sonnet-5-5", "world", false, null) });
    await expect(generateText({ model: free, prompt: "d" })).resolves.toBeTruthy();
    expect(spentUsd()).toBeCloseTo(0.12, 9);
    delete process.env.MOSHIMO_SPEND_CAP_USD;
  });

  it("passes tuning to the provider without overriding explicit options", async () => {
    const { meterMiddleware } = await import("../meter");
    let seen: unknown = null;
    const mock = new MockLanguageModelV4({ doGenerate: async (opts) => { seen = opts.providerOptions; return { content: [{ type: "text", text: "ok" }], finishReason: { unified: "stop", raw: "end_turn" }, usage: usage(1, 0, 0, 1), warnings: [] }; } });
    const model = wrapLanguageModel({ model: mock, middleware: meterMiddleware("claude-sonnet-5-5", "fast", false, { effort: "low", thinking: { type: "between_tools" } }) });
    await generateText({ model, prompt: "x", providerOptions: { anthropic: { effort: "high" } } });
    expect(seen).toEqual({ anthropic: { effort: "high", thinking: { type: "between_tools" } } });
  });

  it("a damaged ledger line costs only that line", async () => {
    const { spentUsd } = await import("../meter");
    const file = freshLedger();
    fs.writeFileSync(file, '{"usd":10}\n{"usd":5}\n{"usd":3\n');
    expect(spentUsd()).toBe(15);
    fs.appendFileSync(file, '{"usd":1}\n');
    expect(spentUsd()).toBe(16);
  });

  it("sees spend written by another process", async () => {
    const { spentUsd } = await import("../meter");
    const file = freshLedger();
    expect(spentUsd()).toBe(0);
    fs.appendFileSync(file, '{"usd":2.5}\n');
    expect(spentUsd()).toBe(2.5);
  });

  it("parallel calls cannot all slip under the cap", async () => {
    const { meterMiddleware } = await import("../meter");
    freshLedger();
    process.env.MOSHIMO_SPEND_CAP_USD = "0.1";
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const mock = new MockLanguageModelV4({ doGenerate: async () => { await gate; return { content: [{ type: "text", text: "ok" }], finishReason: { unified: "stop", raw: "end_turn" }, usage: usage(0, 0, 0, 10), warnings: [] }; } });
    const model = wrapLanguageModel({ model: mock, middleware: meterMiddleware("claude-sonnet-5-5", "world", true, null) });
    const calls = Array.from({ length: 10 }, () => generateText({ model, prompt: "x", maxOutputTokens: 3000 }).then(() => "ok", (e) => (e as Error).name));
    release();
    const outcomes = await Promise.all(calls);
    expect(outcomes.filter((o) => o === "ok").length).toBe(3);
    expect(outcomes.filter((o) => o === "BudgetExceeded").length).toBe(7);
    delete process.env.MOSHIMO_SPEND_CAP_USD;
  });

  it("an unpriced model is charged at the highest known rate, never free", async () => {
    const { costOf } = await import("../meter");
    expect(costOf("claude-haiku-5-5", usage(0, 0, 0, 1_000_000))).toBeCloseTo(20, 9);
    expect(costOf("gpt-5.5", usage(1_000_000, 0, 0, 0))).toBeCloseTo(4, 9);
  });

  it("an aborted stream is still charged for what was sent", async () => {
    const { meterMiddleware, spentUsd, reservedUsd } = await import("../meter");
    freshLedger();
    const mock = new MockLanguageModelV4({ doStream: async () => ({ stream: new ReadableStream({ start(c) { c.enqueue({ type: "stream-start", warnings: [] }); c.enqueue({ type: "text-start", id: "1" }); c.enqueue({ type: "text-delta", id: "1", delta: "x".repeat(3000) }); } }) }) });
    const model = wrapLanguageModel({ model: mock, middleware: meterMiddleware("claude-sonnet-5-5", "world", true, null) });
    const ctl = new AbortController();
    const r = streamText({ model, prompt: "p".repeat(30000), abortSignal: ctl.signal, onError: () => {} });
    const reader = r.textStream.getReader();
    await reader.read();
    ctl.abort();
    await reader.cancel().catch(() => {});
    await new Promise((res) => setTimeout(res, 50));
    expect(spentUsd()).toBeGreaterThan((10000 * 2.5 + 1000 * 10) / 1e6);
    expect(reservedUsd()).toBeCloseTo(0, 12);
  });

  it("a stream that errors before finish is still charged", async () => {
    const { meterMiddleware, spentUsd, reservedUsd } = await import("../meter");
    freshLedger();
    const mock = new MockLanguageModelV4({ doStream: async () => ({ stream: convertArrayToReadableStream([{ type: "stream-start", warnings: [] }, { type: "text-start", id: "1" }, { type: "text-delta", id: "1", delta: "abc" }, { type: "error", error: new Error("overloaded") }]) }) });
    const model = wrapLanguageModel({ model: mock, middleware: meterMiddleware("claude-sonnet-5-5", "world", true, null) });
    const r = streamText({ model, prompt: "hello", onError: () => {} });
    for await (const part of r.textStream) void part;
    expect(spentUsd()).toBeGreaterThan(0);
    expect(reservedUsd()).toBeCloseTo(0, 12);
  });

  it("data spend has its own hard total and records failed runs at their maximum", async () => {
    const { reserveData, dataSpentUsd } = await import("../meter");
    freshLedger();
    process.env.MONID_MAX_TOTAL_USD = "0.12";
    const a = (await reserveData(0.05))!;
    const b = (await reserveData(0.05))!;
    expect(await reserveData(0.05)).toBeNull();
    a(0.01, "ok");
    b(null, "failed");
    expect(dataSpentUsd()).toBeCloseTo(0.06, 9);
    expect(await reserveData(0.05)).not.toBeNull();
    expect(await reserveData(0.05)).toBeNull();
    delete process.env.MONID_MAX_TOTAL_USD;
  });
});
