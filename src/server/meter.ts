import fs from "node:fs";
import path from "node:path";
import type { LanguageModelV4CallOptions, LanguageModelV4Middleware, LanguageModelV4StreamPart, LanguageModelV4Usage } from "@ai-sdk/provider";

interface Price {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

const PRICES: Record<string, Price> = {
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
};

const CEILING: Price = Object.values(PRICES).reduce((a, p) => ({
  input: Math.max(a.input, p.input),
  output: Math.max(a.output, p.output),
  cacheRead: Math.max(a.cacheRead, p.cacheRead),
  cacheWrite: Math.max(a.cacheWrite, p.cacheWrite),
}));

const DEFAULT_MAX_OUTPUT = 8000;
const CHARS_PER_TOKEN = 3;

export class BudgetExceeded extends Error {
  constructor(spent: number, cap: number) {
    super(`The server's AI budget is used up ($${spent.toFixed(2)} of $${cap.toFixed(2)}). Add your own key in Settings to keep going.`);
    this.name = "BudgetExceeded";
  }
}

function ledgerDir(): string {
  const dir = process.env.MOSHIMO_SPEND_DIR ?? path.join(process.cwd(), ".data");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

class Ledger {
  private file = "";
  private offset = 0;
  private sum = 0;
  private tail = "";
  constructor(private name: string) {}

  private path() {
    return path.join(ledgerDir(), this.name);
  }

  total(): number {
    const file = this.path();
    if (this.file !== file) Object.assign(this, { file, offset: 0, sum: 0, tail: "" });
    let size: number;
    try {
      size = fs.statSync(file).size;
    } catch {
      return this.sum;
    }
    if (size < this.offset) Object.assign(this, { offset: 0, sum: 0, tail: "" });
    if (size === this.offset) return this.sum;
    const fd = fs.openSync(file, "r");
    try {
      const buf = Buffer.alloc(size - this.offset);
      fs.readSync(fd, buf, 0, buf.length, this.offset);
      this.offset = size;
      const lines = (this.tail + buf.toString("utf8")).split("\n");
      this.tail = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          this.sum += Number(JSON.parse(line).usd) || 0;
        } catch {
          continue;
        }
      }
    } finally {
      fs.closeSync(fd);
    }
    return this.sum;
  }

  append(row: Record<string, unknown>) {
    const fd = fs.openSync(this.path(), "a");
    try {
      fs.writeSync(fd, JSON.stringify(row) + "\n");
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
  }
}

export interface Hold {
  settle(usd: number, detail: Record<string, unknown>): Promise<void>;
}

interface Purse {
  hold(amount: number, cap: number | null, detail: Record<string, unknown>): Promise<Hold | null>;
  total(): Promise<number>;
}

class FilePurse implements Purse {
  reserved = 0;
  readonly ledger: Ledger;
  constructor(name: string) {
    this.ledger = new Ledger(name);
  }
  async hold(amount: number, cap: number | null) {
    if (cap !== null && this.ledger.total() + this.reserved + amount > cap) return null;
    this.reserved += amount;
    let done = false;
    return {
      settle: async (usd: number, detail: Record<string, unknown>) => {
        if (done) return;
        done = true;
        this.reserved = Math.max(0, this.reserved - amount);
        this.ledger.append({ at: new Date().toISOString(), ...detail, usd: Number(usd.toFixed(6)) });
      },
    };
  }
  async total() {
    return this.ledger.total();
  }
}

class PostgresPurse implements Purse {
  constructor(private url: string, private key: string, private name: string) {}
  private async rpc<T>(fn: string, body: Record<string, unknown>): Promise<T> {
    const res = await fetch(`${this.url}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: { apikey: this.key, authorization: `Bearer ${this.key}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Spend ledger error ${res.status}`);
    const t = await res.text();
    return (t ? JSON.parse(t) : null) as T;
  }
  async hold(amount: number, cap: number | null, detail: Record<string, unknown>) {
    const id = await this.rpc<string | null>("spend_hold", { p_ledger: this.name, p_amount: amount, p_cap: cap, p_detail: detail });
    if (!id) return null;
    let done = false;
    return {
      settle: async (usd: number, more: Record<string, unknown>) => {
        if (done) return;
        done = true;
        await this.rpc("spend_settle", { p_id: id, p_usd: Number(usd.toFixed(6)), p_detail: more });
      },
    };
  }
  async total() {
    return Number(await this.rpc<number | string>("spend_total", { p_ledger: this.name })) || 0;
  }
}

const purses = new Map<string, Purse>();
const filePurses = new Map<string, FilePurse>();

function filePurse(file: string): FilePurse {
  if (!filePurses.has(file)) filePurses.set(file, new FilePurse(file));
  return filePurses.get(file)!;
}

function purse(name: "ai" | "data"): Purse {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const id = `${name}:${url ?? "file"}`;
  if (!purses.has(id)) purses.set(id, url && key ? new PostgresPurse(url.replace(/\/$/, ""), key, name) : filePurse(name === "ai" ? "spend.jsonl" : "data-spend.jsonl"));
  return purses.get(id)!;
}

export function spentUsd(): number {
  return filePurse("spend.jsonl").ledger.total();
}

export function reservedUsd(): number {
  return filePurse("spend.jsonl").reserved;
}

export function dataSpentUsd(): number {
  return filePurse("data-spend.jsonl").ledger.total();
}

export async function spendTotals(): Promise<{ ai: number; data: number }> {
  return { ai: await purse("ai").total(), data: await purse("data").total() };
}

export function dataSpendCap(): number {
  const v = Number(process.env.MONID_MAX_TOTAL_USD ?? 1);
  return Number.isFinite(v) && v >= 0 ? v : 1;
}

export async function reserveData(maxUsd: number): Promise<((actualUsd: number | null, note: string) => void) | null> {
  const hold = await purse("data").hold(maxUsd, dataSpendCap(), { kind: "monid" });
  if (!hold) return null;
  return (actualUsd, note) => {
    void hold.settle(actualUsd ?? maxUsd, { kind: "monid", note: note.slice(0, 120), ...(actualUsd === null ? { estimated: true } : {}) }).catch((err) => console.error("data spend not recorded", err));
  };
}

export function spendCap(): number | null {
  const v = Number(process.env.MOSHIMO_SPEND_CAP_USD);
  return Number.isFinite(v) && v > 0 ? v : null;
}

function priceOf(modelId: string): Price {
  return PRICES[modelId.replace(/^anthropic\//, "")] ?? CEILING;
}

export function costOf(modelId: string, u: LanguageModelV4Usage): number {
  const p = priceOf(modelId);
  const read = u.inputTokens.cacheRead ?? 0;
  const write = u.inputTokens.cacheWrite ?? 0;
  const fresh = u.inputTokens.noCache ?? Math.max(0, (u.inputTokens.total ?? 0) - read - write);
  return (fresh * p.input + read * p.cacheRead + write * p.cacheWrite + (u.outputTokens.total ?? 0) * p.output) / 1e6;
}

function inputTokensOf(params: LanguageModelV4CallOptions): number {
  return Math.ceil(JSON.stringify(params.prompt ?? "").length / CHARS_PER_TOKEN) + 64;
}

export function worstCaseUsd(modelId: string, params: LanguageModelV4CallOptions): number {
  const p = priceOf(modelId);
  const input = inputTokensOf(params) * Math.max(p.input, p.cacheWrite);
  const output = (params.maxOutputTokens ?? DEFAULT_MAX_OUTPUT) * p.output;
  return (input + output) / 1e6;
}

function partialUsd(modelId: string, params: LanguageModelV4CallOptions, outChars: number, thought: boolean): number {
  const p = priceOf(modelId);
  const out = Math.ceil(outChars / CHARS_PER_TOKEN) * (thought ? 2 : 1);
  return (inputTokensOf(params) * Math.max(p.input, p.cacheWrite) + out * p.output) / 1e6;
}

function detailOf(modelId: string, kind: string, u: LanguageModelV4Usage | null, estimated: boolean): Record<string, unknown> {
  return {
    model: modelId,
    kind,
    in: u ? (u.inputTokens.noCache ?? u.inputTokens.total ?? 0) : 0,
    cacheRead: u?.inputTokens.cacheRead ?? 0,
    cacheWrite: u?.inputTokens.cacheWrite ?? 0,
    out: u?.outputTokens.total ?? 0,
    reasoning: u?.outputTokens.reasoning ?? 0,
    ...(estimated ? { estimated: true } : {}),
  };
}

function usable(u: LanguageModelV4Usage | undefined): u is LanguageModelV4Usage {
  return !!u && (u.inputTokens.total !== undefined || u.outputTokens.total !== undefined);
}

async function reserve(modelId: string, kind: string, params: LanguageModelV4CallOptions): Promise<(usd: number, u: LanguageModelV4Usage | null, estimated: boolean) => Promise<void>> {
  const amount = worstCaseUsd(modelId, params);
  const cap = spendCap();
  const p = purse("ai");
  const hold = await p.hold(amount, cap, { model: modelId, kind });
  if (!hold) throw new BudgetExceeded(await p.total(), cap ?? 0);
  return (usd, u, estimated) => hold.settle(usd, detailOf(modelId, kind, u, estimated)).catch((err) => console.error("AI spend not recorded", err));
}

export function meterMiddleware(modelId: string, kind: string, metered: boolean, tuning: Record<string, unknown> | null): LanguageModelV4Middleware {
  return {
    specificationVersion: "v4",
    transformParams: async ({ params }) => {
      if (!tuning) return params;
      const current = (params.providerOptions ?? {}) as Record<string, Record<string, unknown>>;
      return { ...params, providerOptions: { ...current, anthropic: { ...tuning, ...(current.anthropic ?? {}) } } } as typeof params;
    },
    wrapGenerate: async ({ doGenerate, params }) => {
      if (!metered) return doGenerate();
      const settle = await reserve(modelId, kind, params);
      try {
        const result = await doGenerate();
        if (usable(result.usage)) await settle(costOf(modelId, result.usage), result.usage, false);
        else await settle(worstCaseUsd(modelId, params), null, true);
        return result;
      } catch (err) {
        await settle(partialUsd(modelId, params, 0, false), null, true);
        throw err;
      }
    },
    wrapStream: async ({ doStream, params }) => {
      if (!metered) return doStream();
      const pay = await reserve(modelId, kind, params);
      let settled = false;
      let outChars = 0;
      let thought = false;
      const settle = (usage: LanguageModelV4Usage | null) => {
        if (settled) return;
        settled = true;
        void (usage ? pay(costOf(modelId, usage), usage, false) : pay(partialUsd(modelId, params, outChars, thought), null, true));
      };
      let opened;
      try {
        opened = await doStream();
      } catch (err) {
        settle(null);
        throw err;
      }
      const { stream, ...rest } = opened;
      const transformer: Transformer<LanguageModelV4StreamPart, LanguageModelV4StreamPart> & { cancel: () => void } = {
        transform(chunk, controller) {
          if (chunk.type === "text-delta" || chunk.type === "tool-input-delta") outChars += chunk.delta.length;
          if (chunk.type === "reasoning-delta") {
            thought = true;
            outChars += chunk.delta.length;
          }
          if (chunk.type === "finish") settle(usable(chunk.usage) ? chunk.usage : null);
          controller.enqueue(chunk);
        },
        flush() {
          settle(null);
        },
        cancel() {
          settle(null);
        },
      };
      const meter = new TransformStream(transformer);
      return { stream: stream.pipeThrough(meter), ...rest };
    },
  };
}
