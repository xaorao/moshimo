import { numbersIn } from "./sources";
import { reserveData } from "./meter";
import { z } from "zod";
import { generateJson } from "./json";

const API = "https://api.monid.ai";
const MAX_COST_PER_RUN = Number(process.env.MONID_MAX_COST_PER_RUN ?? 0.05);
const MAX_RUNS_PER_WORLD = Number(process.env.MONID_MAX_RUNS_PER_WORLD ?? 3);

export interface GroundFact {
  label: string;
  value: number;
  unit?: string;
  source: string;
  url?: string;
  fetched: string;
  runId: string;
  cost?: number;
  raw: number;
  factor: number;
  conversion?: string;
}

export interface Grounding {
  facts: GroundFact[];
  attempts: { need: string; outcome: string }[];
}

const cache = new Map<string, { at: number; fact: GroundFact | null; outcome: string }>();
const TTL = 60 * 60 * 1000;

export function monidEnabled(): boolean {
  return !!process.env.MONID_API_KEY;
}

async function monid<T>(path: string, init: { method?: string; body?: unknown }, signal: AbortSignal): Promise<{ status: number; data: T }> {
  const res = await fetch(`${API}${path}`, {
    method: init.method ?? "POST",
    headers: { authorization: `Bearer ${process.env.MONID_API_KEY}`, "content-type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal,
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, data };
}

const needsSchema = z.object({
  needs: z
    .array(
      z.object({
        label: z.string().describe("Short name of the value, e.g. 'Commercial rent, 400 sq ft, Koregaon Park'"),
        query: z.string().describe("Plain-language search for a data endpoint that returns this value"),
        unit: z.string().describe("Unit the world needs, e.g. '₹/month'"),
      }),
    )
    .max(3),
});

interface Card {
  provider: string;
  providerDisplayName?: string;
  endpoint: string;
  displayName?: string;
  score?: number;
}

interface Inspect {
  providerName?: string;
  endpoint: string;
  description?: string;
  docUrl?: string;
  input?: unknown;
  price?: unknown;
}

interface Run {
  runId?: string;
  status?: string;
  output?: unknown;
  price?: { amount?: number } | number;
  reason?: string;
  code?: string;
  message?: string;
  errorCode?: string;
}

async function waitForRun(runId: string, signal: AbortSignal): Promise<Run | null> {
  const deadline = Date.now() + 25000;
  while (Date.now() < deadline && !signal.aborted) {
    await new Promise((r) => setTimeout(r, 1500));
    const { data } = await monid<Run>(`/v1/runs/${encodeURIComponent(runId)}`, { method: "GET" }, signal);
    if (data.status && !["READY", "RUNNING", "PENDING", "QUEUED"].includes(data.status)) return data;
  }
  return null;
}

async function groundOne(need: { label: string; query: string; unit: string }, prompt: string, signal: AbortSignal): Promise<{ fact: GroundFact | null; outcome: string }> {
  const key = `${need.query}|${need.unit}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return { fact: hit.fact, outcome: hit.outcome };
  const done = (fact: GroundFact | null, outcome: string) => {
    cache.set(key, { at: Date.now(), fact, outcome });
    return { fact, outcome };
  };
  const found = await monid<{ items?: Card[] }>("/v1/discover/endpoints", { body: { q: need.query, limit: 3, readonly: true } }, signal);
  if (found.status !== 200 || !found.data.items?.length) return done(null, `No data endpoint found (HTTP ${found.status}).`);
  const card = found.data.items[0];
  const ins = await monid<Inspect>("/v1/inspect", { body: { provider: card.provider, endpoint: card.endpoint } }, signal);
  if (ins.status !== 200) return done(null, `Could not read the endpoint's input (HTTP ${ins.status}).`);
  const plan = await generateJson({
    kind: "fast",
    shape: `{"usable": boolean, "body": object, "queryParams": object, "pathParams": object}`,
    schema: z.object({
      usable: z.boolean(),
      body: z.record(z.string(), z.unknown()),
      queryParams: z.record(z.string(), z.unknown()),
      pathParams: z.record(z.string(), z.unknown()),
    }),
    prompt: `We need this value for a simulation: ${need.label} (${need.unit}). The user's question: ${prompt}\nEndpoint: ${card.provider} ${card.endpoint}\nDescription: ${ins.data.description ?? card.displayName ?? ""}\nInput schema: ${JSON.stringify(ins.data.input).slice(0, 6000)}\nFill the smallest input that returns the value. Request as few results as the schema allows.`,
    signal,
  });
  if (!plan.usable) return done(null, "The best endpoint cannot return this value.");
  const settle = await reserveData(MAX_COST_PER_RUN);
  if (!settle) return done(null, "The data budget for this server is used up.");
  let run: Awaited<ReturnType<typeof monid<Run>>>;
  try {
    run = await monid<Run>("/v1/run", { body: { provider: card.provider, endpoint: card.endpoint, maxCost: MAX_COST_PER_RUN, tag: "moshimo", input: { body: plan.body, queryParams: plan.queryParams, pathParams: plan.pathParams } } }, signal);
  } catch (err) {
    settle(null, `${card.provider} ${card.endpoint} (request failed)`);
    throw err;
  }
  let r: Run | null = run.data;
  if (run.status !== 200 && run.status !== 202) settle(0, `${card.provider} ${card.endpoint} HTTP ${run.status}`);
  if (run.status === 402) return done(null, "Monid wallet is out of credit.");
  if (run.status === 429) return done(null, "Monid rate limit reached.");
  if (run.status === 400 && r?.errorCode === "MAX_COST_EXCEEDED") return done(null, "The data would cost more than the per-run cap.");
  if (r?.status === "BLOCKED") return done(null, `Blocked by a Monid budget control${r.reason ? ": " + r.reason : ""}.`);
  if (run.status === 202 && r?.runId) r = await waitForRun(r.runId, signal);
  const charged = r ? (typeof r.price === "number" ? r.price : r.price?.amount) : undefined;
  settle(typeof charged === "number" && Number.isFinite(charged) ? charged : null, `${card.provider} ${card.endpoint} run ${r?.runId ?? "?"}`);
  if (!r || !r.output) return done(null, `The data run did not finish (HTTP ${run.status}).`);
  const x = await generateJson({
    kind: "fast",
    shape: `{"found": boolean, "raw": number, "factor": number, "conversion": string, "evidence": string}`,
    schema: z.object({ found: z.boolean(), raw: z.number(), factor: z.number(), conversion: z.string(), evidence: z.string() }),
    prompt: `From this data, find ${need.label} in ${need.unit}. raw must be one number copied exactly as it appears in the data. If it needs converting to ${need.unit} (per sq ft to total, USD to INR, monthly to yearly), factor is the multiplier and conversion says what it is and where the rate comes from; otherwise factor = 1 and conversion = "". If the data does not contain it, found = false.\nData: ${JSON.stringify(r.output).slice(0, 12000)}`,
    signal,
  });
  if (!x.found || !Number.isFinite(x.raw) || !Number.isFinite(x.factor) || x.factor <= 0) return done(null, "The data did not contain the value.");
  if (!numbersIn(JSON.stringify(r.output)).some((n) => Math.abs(n - x.raw) <= 1e-9 * Math.max(1, Math.abs(x.raw)))) return done(null, "The extracted number is not in the returned data, so it was not used.");
  const value = x.raw * x.factor;
  const cost = typeof r.price === "number" ? r.price : r.price?.amount;
  return done(
    {
      label: need.label,
      value,
      raw: x.raw,
      factor: x.factor,
      ...(x.factor !== 1 ? { conversion: x.conversion.slice(0, 200) || `× ${x.factor}` } : {}),
      unit: need.unit,
      source: `${ins.data.providerName ?? card.providerDisplayName ?? card.provider} via Monid (${card.endpoint})`,
      url: ins.data.docUrl,
      fetched: `Monid run ${r.runId ?? "?"}, ${new Date().toISOString().slice(0, 10)}`,
      runId: r.runId ?? "",
      cost,
    },
    `Fetched: ${x.evidence.slice(0, 200)}`,
  );
}

export async function groundingFor(prompt: string, answers: { label: string; value: string }[], signal: AbortSignal): Promise<Grounding | null> {
  if (!monidEnabled()) return null;
  const planned = await generateJson({
    kind: "fast",
    schema: needsSchema,
    shape: `{"needs": [{"label": string, "query": string, "unit": string}]}`,
    prompt: `A user asked Moshimo for an interactive simulation: "${prompt}". ${answers.length ? `They added: ${answers.map((a) => `${a.label}: ${a.value}`).join("; ")}.` : ""}\nList up to 3 real-world numbers that would make the simulation's starting values more realistic and that a public data source could provide for their place and situation (local rents, prices, wages, population, weather, ridership). Physics, maths and abstract concepts need none: return an empty list.`,
    signal,
  });
  const needs = planned.needs.slice(0, MAX_RUNS_PER_WORLD);
  const facts: GroundFact[] = [];
  const attempts: Grounding["attempts"] = [];
  for (const need of needs) {
    try {
      const { fact, outcome } = await groundOne(need, prompt, signal);
      attempts.push({ need: need.label, outcome });
      if (fact) facts.push(fact);
    } catch (err) {
      attempts.push({ need: need.label, outcome: err instanceof Error ? err.message : String(err) });
    }
  }
  return { facts, attempts };
}
