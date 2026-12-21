import { numbersIn } from "./sources";
import { reserveData } from "./meter";
import { z } from "zod";
import { generateJson } from "./json";

const API = "https://api.monid.ai";
const MAX_COST_PER_RUN = Number(process.env.MONID_MAX_COST_PER_RUN ?? 0.05);
const MAX_RUNS_PER_WORLD = Number(process.env.MONID_MAX_RUNS_PER_WORLD ?? 3);

export interface GroundFact {
  need: string;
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
  offset: number;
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
        query: z.string().describe("The KIND of data endpoint to search for, generic and without place names or dates, e.g. 'current weather and daily forecast for a city', 'salary insights for a job title in a city', 'currency exchange rate'"),
        details: z.string().describe("The specifics to pass to that endpoint: place, job title, currency pair, dates"),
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
  displayDescription?: string;
  score?: number;
  price?: { type?: string; amount?: { value?: number }; flatFee?: { value?: number } };
}

export function affordable(card: Card, maxUsd: number): boolean {
  const p = card.price;
  if (!p) return true;
  const base = (p.flatFee?.value ?? 0) + (p.type === "PER_CALL" ? (p.amount?.value ?? 0) : 0);
  return base <= maxUsd;
}

interface Inspect {
  providerName?: string;
  endpoint: string;
  description?: string;
  notes?: string[];
  docUrl?: string;
  input?: unknown;
  price?: unknown;
}

export interface Run {
  runId?: string;
  status?: string;
  output?: unknown;
  cost?: { value?: number; currency?: string };
  providerResponse?: { httpStatus?: number; error?: unknown };
  reason?: string;
  code?: string;
  message?: string;
  errorCode?: string;
}

const NEVER_CHARGED = new Set([400, 401, 402, 403, 404, 408, 409, 410, 422, 429, 502]);

export function chargedUsd(httpStatus: number, run: Run | null): number | null {
  const v = run?.cost?.value;
  if (typeof v === "number" && Number.isFinite(v) && v >= 0) return v;
  if (run?.status === "BLOCKED" || run?.status === "TIMED_OUT") return 0;
  if (NEVER_CHARGED.has(httpStatus)) return 0;
  return null;
}

export function providerError(e: unknown): string {
  const seen = new Set<unknown>();
  let cur: unknown = e;
  while (cur && typeof cur === "object" && !seen.has(cur)) {
    seen.add(cur);
    const o = cur as Record<string, unknown>;
    if (typeof o.message === "string") return o.message.slice(0, 160);
    cur = o.error;
  }
  return typeof cur === "string" ? cur.slice(0, 160) : "";
}

async function waitForRun(runId: string, signal: AbortSignal): Promise<Run | null> {
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline && !signal.aborted) {
    await new Promise((r) => setTimeout(r, 1500));
    const { data } = await monid<Run>(`/v1/runs/${encodeURIComponent(runId)}`, { method: "GET" }, signal);
    if (data.status && !["READY", "RUNNING", "STOPPING"].includes(data.status)) return data;
  }
  return null;
}

type Need = { label: string; query: string; details: string; unit: string };

async function groundOne(need: Need, prompt: string, signal: AbortSignal): Promise<{ fact: GroundFact | null; outcome: string }> {
  const key = `${need.query}|${need.unit}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return { fact: hit.fact, outcome: hit.outcome };
  const done = (fact: GroundFact | null, outcome: string) => {
    cache.set(key, { at: Date.now(), fact, outcome });
    return { fact, outcome };
  };
  const found = await monid<{ items?: Card[] }>("/v1/discover/endpoints", { body: { q: need.query, limit: 6, readonly: true } }, signal);
  const cards = (found.data.items ?? []).filter((c) => affordable(c, MAX_COST_PER_RUN));
  if (found.status !== 200 || !cards.length) return done(null, found.status === 200 ? "No data source within the cost cap." : `No data endpoint found (HTTP ${found.status}).`);
  const pick = await generateJson({
    kind: "fast",
    shape: `{"index": number}`,
    schema: z.object({ index: z.number().int() }),
    prompt: `Pick the data endpoint most likely to return "${need.label}" (${need.unit}) for: ${need.details}. Return its index, or -1 if none can.\n${cards.map((c, i) => `${i}. ${c.providerDisplayName ?? c.provider} ${c.endpoint}: ${c.displayName ?? ""}. ${(c.displayDescription ?? "").slice(0, 300)}`).join("\n")}`,
    signal,
  });
  const card = cards[pick.index];
  if (!card) return done(null, "No data source can return this value.");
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
    prompt: `We need this value for a simulation: ${need.label} (${need.unit}), for ${need.details}. The user's question: ${prompt}\nEndpoint: ${card.provider} ${card.endpoint}\nDescription: ${ins.data.description ?? card.displayName ?? ""}\nNotes: ${(ins.data.notes ?? []).join(" ").slice(0, 2000)}\nInput schema: ${JSON.stringify(ins.data.input).slice(0, 6000)}\nFill the smallest input that returns the value. Request as few results as the schema allows.`,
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
  if (run.status === 202 && r?.runId) r = await waitForRun(r.runId, signal);
  const charged = chargedUsd(run.status, r);
  settle(charged, `${card.provider} ${card.endpoint} HTTP ${run.status} run ${r?.runId ?? "?"}`);
  if (run.status === 402) return done(null, "Monid wallet is out of credit.");
  if (run.status === 429) return done(null, "Monid rate limit reached.");
  if (run.status === 400 && r?.errorCode === "MAX_COST_EXCEEDED") return done(null, "The data would cost more than the per-run cap.");
  if (r?.status === "BLOCKED") return done(null, `Blocked by a Monid budget control${r.reason ? ": " + r.reason : ""}.`);
  if (r && r.status && r.status !== "COMPLETED") return done(null, `The data run ended as ${r.status}.`);
  if (run.status !== 200 && run.status !== 202) return done(null, `The data provider answered with an error (HTTP ${run.status}).`);
  if (!r) return done(null, "The data run did not finish in time.");
  const providerStatus = r.providerResponse?.httpStatus;
  if (typeof providerStatus === "number" && providerStatus >= 400) return done(null, `The data source had nothing for this (${providerError(r.providerResponse?.error) || `HTTP ${providerStatus}`}).`);
  if (!r.output) return done(null, "The data source returned nothing.");
  const x = await generateJson({
    kind: "fast",
    shape: `{"found": boolean, "what": string, "unit": string, "raw": number, "factor": number, "offset": number, "conversion": string, "evidence": string}`,
    schema: z.object({ found: z.boolean(), what: z.string(), unit: z.string(), raw: z.number(), factor: z.number(), offset: z.number(), conversion: z.string(), evidence: z.string() }),
    prompt: `From this data, find ${need.label} in ${need.unit}, for ${need.details}. raw must be one number copied exactly as it appears in the data. The value used is raw × factor + offset. If it needs converting to ${need.unit} (per sq ft to total, monthly to yearly, °F to °C is factor 0.5556 and offset -17.7778), set factor and offset and say what the conversion is in conversion; otherwise factor = 1, offset = 0 and conversion = "". Never use a rate you were not given. what names exactly what the final number measures, in at most 8 words with the place, e.g. "Cafés listed near Koregaon Park" or "Rain expected in Bengaluru this week"; unit is the final number's own unit, one unit only. If the data does not contain it, found = false.\nData: ${JSON.stringify(r.output).slice(0, 12000)}`,
    signal,
  });
  if (!x.found || !Number.isFinite(x.raw) || !Number.isFinite(x.factor) || x.factor <= 0 || !Number.isFinite(x.offset)) return done(null, "The data did not contain the value.");
  if (!numbersIn(JSON.stringify(r.output)).some((n) => Math.abs(n - x.raw) <= 1e-9 * Math.max(1, Math.abs(x.raw)))) return done(null, "The extracted number is not in the returned data, so it was not used.");
  const converted = x.factor !== 1 || x.offset !== 0;
  const value = Math.round((x.raw * x.factor + x.offset) * 1e6) / 1e6;
  const cost = charged ?? undefined;
  return done(
    {
      need: need.label,
      label: x.what.trim().slice(0, 80) || need.label,
      value,
      raw: x.raw,
      factor: x.factor,
      offset: x.offset,
      ...(converted ? { conversion: x.conversion.slice(0, 200) || `× ${x.factor}${x.offset ? ` + ${x.offset}` : ""}` } : {}),
      unit: x.unit.trim().slice(0, 30) || need.unit,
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
    shape: `{"needs": [{"label": string, "query": string, "details": string, "unit": string}]}`,
    prompt: `A user asked Moshimo for an interactive simulation: "${prompt}". ${answers.length ? `They added: ${answers.map((a) => `${a.label}: ${a.value}`).join("; ")}.` : ""}\nList up to 3 real-world numbers that would make the simulation's starting values more realistic and that a public data API could provide for their place and situation (prices, wages, weather, exchange rates, places nearby, foot traffic). Physics, maths and abstract concepts need none: return an empty list.
query is searched in a catalog of data APIs, so it must name the KIND of API in 3 to 8 generic words, with no place, brand, date or number. Good: "current weather and forecast for a city", "salary for a job title in a location", "currency exchange rate", "restaurants near a location with ratings", "popular times foot traffic for a place". Bad: "Bengaluru 7-day rainfall forecast", "Namma Metro fare chart".
details holds the specifics the API needs: the city, job title, currency pair or place name.`,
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
