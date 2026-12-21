import { parseProgram } from "../world/validate";
import { isNode } from "../world/specs";
import { safeFetch } from "./safe-fetch";
import type { GroundFact } from "./ground";

export interface SourceCheck {
  statementId: string;
  name: string;
  value: number;
  label: string;
  url?: string;
  verdict: "question" | "fetched-data" | "page" | "downgraded";
  reason?: string;
}

export interface SourceContext {
  question: string;
  files?: { name: string; text: string }[];
  facts: GroundFact[];
  known?: string;
  pageText?: (url: string) => Promise<string | null>;
}

const NUMBER = /-?\d{1,3}(?:,\d{2,3})+(?:\.\d+)?|-?\d+(?:\.\d+)?/g;

export function numbersIn(text: string): number[] {
  return [...text.matchAll(NUMBER)].map((m) => Number(m[0].replace(/,/g, ""))).filter(Number.isFinite);
}

function close(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.max(Math.abs(b) * 0.005, 1e-9);
}

export function mentions(numbers: number[], value: number): boolean {
  const forms = [value, value * 100, value / 100];
  return numbers.some((n) => forms.some((f) => close(n, f)));
}

const STOP = new Set(["about", "from", "with", "that", "this", "their", "there", "which", "average", "typical", "commonly", "cited", "source", "range", "value", "rate", "share", "number", "people", "year", "years", "month", "months", "per", "page", "report", "data", "says", "your", "question", "estimate", "around", "near", "most"]);

export function keywords(...texts: string[]): string[] {
  const words = texts.join(" ").toLowerCase().match(/[\p{L}][\p{L}\p{N}]{3,}/gu) ?? [];
  return [...new Set(words.filter((w) => !STOP.has(w)))];
}

export function mentionedNear(text: string, value: number, words: string[], window = 160): boolean {
  const lower = text.toLowerCase();
  const forms = [value, value * 100, value / 100];
  for (const m of text.matchAll(NUMBER)) {
    const n = Number(m[0].replace(/,/g, ""));
    if (!forms.some((f) => close(n, f))) continue;
    const around = lower.slice(Math.max(0, m.index! - window), m.index! + m[0].length + window);
    if (words.some((w) => around.includes(w))) return true;
  }
  return false;
}

export function plainText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}

async function fetchPageText(url: string): Promise<string | null> {
  const res = await safeFetch(url, { method: "GET", timeoutMs: 8000, maxBytes: 3_000_000, headers: { "user-agent": "Mozilla/5.0 (compatible; MoshimoSourceCheck/1.0)", accept: "text/html,text/plain,application/json" } });
  if (!res || res.status >= 400) return null;
  return plainText(res.body);
}

interface Candidate {
  statementId: string;
  sourceStatement: string | null;
  name: string;
  value: number;
  label: string;
  url?: string;
}

function candidates(program: string): Candidate[] {
  const parsed = parseProgram(program);
  const decls = (parsed.stateDeclarations ?? {}) as Record<string, unknown>;
  const out: Candidate[] = [];
  const walk = (n: unknown) => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (!isNode(n)) return;
    if ((n.typeName === "Variable" || n.typeName === "Stock") && n.statementId) {
      const src = n.props.source;
      if (isNode(src) && src.typeName === "Sourced") {
        const raw = n.typeName === "Variable" ? n.props.value : n.props.initial;
        let value: number | null = typeof raw === "number" ? raw : null;
        if (raw && typeof raw === "object" && (raw as { k?: string }).k === "StateRef") {
          const d = decls[(raw as { n: string }).n];
          if (typeof d === "number") value = d;
        }
        if (value !== null) {
          out.push({
            statementId: n.statementId,
            sourceStatement: src.statementId ?? null,
            name: String(n.props.name ?? n.statementId),
            value,
            label: String(src.props.label ?? ""),
            url: typeof src.props.url === "string" ? src.props.url : undefined,
          });
        }
      }
    }
    Object.values(n.props).forEach(walk);
  };
  walk(parsed.root);
  return out;
}

function callEnd(text: string, open: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === "(") depth++;
    else if (c === ")" && --depth === 0) return i;
  }
  return -1;
}

const quoteText = (s: string) => JSON.stringify(s);

function downgradeIn(program: string, statementId: string, reason: string): string {
  const lines = program.split("\n");
  const at = lines.findIndex((l) => l.startsWith(`${statementId} = `));
  if (at < 0) return program;
  const line = lines[at];
  const start = line.indexOf("Sourced(");
  if (start < 0) return program;
  const end = callEnd(line, start + "Sourced".length);
  if (end < 0) return program;
  lines[at] = line.slice(0, start) + `Estimated(${quoteText(reason)})` + line.slice(end + 1);
  return lines.join("\n");
}

export async function verifySources(program: string, ctx: SourceContext): Promise<{ program: string; checks: SourceCheck[] }> {
  const unchanged = new Set((ctx.known ?? "").split("\n"));
  const lineOf = (id: string) => program.split("\n").find((l) => l.startsWith(`${id} = `)) ?? "";
  const list = candidates(program).filter((c) => !unchanged.has(lineOf(c.statementId)) || (c.sourceStatement !== null && !unchanged.has(lineOf(c.sourceStatement))));
  if (!list.length) return { program, checks: [] };
  const questionNumbers = numbersIn(ctx.question);
  const pages = new Map<string, Promise<string | null>>();
  const page = (url: string) => {
    if (!pages.has(url)) pages.set(url, (ctx.pageText ?? fetchPageText)(url).catch(() => null));
    return pages.get(url)!;
  };
  const checks: SourceCheck[] = await Promise.all(
    list.slice(0, 24).map(async (c): Promise<SourceCheck> => {
      const base = { statementId: c.statementId, name: c.name, value: c.value, label: c.label, url: c.url };
      if (ctx.facts.some((f) => f.factor === 1 && !f.offset && close(c.value, f.value))) return { ...base, verdict: "fetched-data" };
      if (/\b(your|the user'?s?) (question|answer|input)\b/i.test(c.label) && mentions(questionNumbers, c.value)) return { ...base, verdict: "question" };
      const file = (ctx.files ?? []).find((f) => f.name && c.label.toLowerCase().includes(f.name.toLowerCase()));
      if (file && mentions(numbersIn(file.text), c.value)) return { ...base, verdict: "question" };
      if (!c.url) return { ...base, verdict: "downgraded", reason: "no link to check" };
      const text = await page(c.url);
      if (text === null) return { ...base, verdict: "downgraded", reason: "the page could not be opened" };
      if (mentionedNear(text, c.value, keywords(c.name, c.label))) return { ...base, verdict: "page" };
      return { ...base, verdict: "downgraded", reason: mentions(numbersIn(text), c.value) ? "the number appears on the cited page but not next to what it measures" : "the number is not on the cited page" };
    }),
  );
  let out = program;
  const downgradedSources = new Set<string>();
  for (const check of checks) {
    if (check.verdict !== "downgraded") continue;
    const c = list.find((x) => x.statementId === check.statementId)!;
    const reason = `From ${c.label || "a cited source"}; not confirmed automatically (${check.reason}), so treat it as an estimate.`;
    if (c.sourceStatement) {
      if (downgradedSources.has(c.sourceStatement)) continue;
      downgradedSources.add(c.sourceStatement);
      out = downgradeIn(out, c.sourceStatement, reason);
    } else {
      out = downgradeIn(out, c.statementId, reason);
    }
  }
  return { program: out, checks };
}
