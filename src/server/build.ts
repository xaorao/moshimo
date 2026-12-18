import { streamText, type ModelMessage } from "ai";
import { mergeStatements } from "@openuidev/lang-core";
import { model } from "./models";
import { safeFetch } from "./safe-fetch";
import { REPAIR_INSTRUCTIONS, worldSystemPrompt } from "./prompt";
import { ModelRefused, stripFences, type StreamEvent } from "./stream";
import { issuesForModel, validateProgram, type ValidationReport } from "@/world/validate";
import { adoptOrphanParts, dedupeStatements } from "@/world/dedupe";

export function tidy(program: string): string {
  return adoptOrphanParts(dedupeStatements(program).program).program;
}

const cache = { anthropic: { cacheControl: { type: "ephemeral" as const } } };

let systemCache: string | null = null;
let editCache: string | null = null;

export function systemMessage(edit: boolean): { role: "system"; content: string; providerOptions: typeof cache } {
  if (edit) editCache ??= worldSystemPrompt({ editMode: true });
  else systemCache ??= worldSystemPrompt();
  return { role: "system", content: edit ? editCache! : systemCache!, providerOptions: cache };
}

export async function streamProgram(messages: ModelMessage[], onDelta: (d: string) => void, signal: AbortSignal, edit = false, onThinking?: (t: string) => void): Promise<string> {
  let failure: unknown = null;
  const result = streamText({
    model: model("world"),
    instructions: systemMessage(edit),
    messages,
    maxOutputTokens: 8000,
    abortSignal: signal,
    onError: ({ error }) => {
      failure = error;
    },
  });
  let text = "";
  for await (const part of result.fullStream) {
    if (part.type === "text-delta") {
      text += part.text;
      onDelta(part.text);
    } else if (part.type === "reasoning-delta" && part.text && onThinking) onThinking(part.text);
  }
  if (failure && !text) throw failure instanceof Error ? failure : new Error(String(failure));
  if (!text.trim() && (await Promise.resolve(result.finishReason).catch(() => null)) === "content-filter") throw new ModelRefused();
  return stripFences(text);
}

export async function repairLoop(
  userRequest: string,
  program: string,
  send: (e: StreamEvent) => void,
  signal: AbortSignal,
  rounds = 2,
): Promise<{ program: string; report: ValidationReport }> {
  let current = tidy(program);
  let report = validateProgram(current);
  const staticVerdict = (r: ValidationReport) => r.issues.some((i) => i.code === "static-verdict");
  for (let round = 1; round <= rounds && (!report.ok || (round === 1 && staticVerdict(report))); round++) {
    const before = { program: current, report };
    const issues = issuesForModel(report);
    send({ t: "repair", round, issues });
    const patch = await streamProgram(
      [
        { role: "user", content: userRequest },
        { role: "assistant", content: current },
        { role: "user", content: `Problems found:\n${issues}\n\n${REPAIR_INSTRUCTIONS}` },
      ],
      (d) => send({ t: "p", v: d }),
      signal,
      true,
    );
    if (!patch.trim()) break;
    current = tidy(mergeStatements(current, patch));
    report = validateProgram(current);
    if (before.report.ok && !report.ok) {
      current = before.program;
      report = before.report;
      break;
    }
  }
  if (!report.ok) {
    const pruned = dropDanglingListRefs(current, report);
    if (pruned !== current) {
      const after = validateProgram(pruned);
      if (after.ok) return { program: pruned, report: after };
    }
  }
  return { program: current, report };
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function dropDanglingListRefs(program: string, report: ValidationReport): string {
  const errors = report.issues.filter((i) => i.severity === "error");
  if (!errors.length || errors.some((i) => i.code !== "unresolved" || !i.statementId)) return program;
  let out = program;
  for (const name of new Set(errors.map((i) => i.statementId!))) {
    const n = escapeRe(name);
    const all = out.match(new RegExp(`(?<![\\w$])${n}(?![\\w])`, "g"))?.length ?? 0;
    const inList = new RegExp(`(?<=[\\[,])\\s*${n}\\s*(?=[,\\]])`, "g");
    const listed = out.match(inList)?.length ?? 0;
    if (!all || all !== listed) return program;
    out = out.replace(new RegExp(`,\\s*${n}\\s*(?=[,\\]])`, "g"), "").replace(new RegExp(`(?<=\\[)\\s*${n}\\s*,\\s*`, "g"), "").replace(new RegExp(`(?<=\\[)\\s*${n}\\s*(?=\\])`, "g"), "");
  }
  return out;
}

const URL_IN_PROGRAM = /"(https?:\/\/[^"\s]+)"/g;

async function alive(url: string): Promise<boolean> {
  const headers = { "user-agent": "Mozilla/5.0 (compatible; MoshimoLinkCheck/1.0)" };
  for (const method of ["HEAD", "GET"] as const) {
    const res = await safeFetch(url, { method, timeoutMs: 6000, headers });
    if (res && (res.status < 400 || res.status === 403 || res.status === 429)) return true;
  }
  return false;
}

export async function checkLinks(program: string, known = ""): Promise<{ program: string; dead: string[] }> {
  const before = new Set([...known.matchAll(URL_IN_PROGRAM)].map((m) => m[1]));
  const urls = [...new Set([...program.matchAll(URL_IN_PROGRAM)].map((m) => m[1]))].filter((u) => !before.has(u)).slice(0, 12);
  if (!urls.length) return { program, dead: [] };
  const results = await Promise.all(urls.map(async (u) => [u, await alive(u)] as const));
  const dead = results.filter(([, ok]) => !ok).map(([u]) => u);
  let out = program;
  for (const u of dead) out = out.split(`, "${u}"`).join("");
  return { program: out, dead };
}
