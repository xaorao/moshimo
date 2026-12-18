import fs from "node:fs";
import path from "node:path";
import { generateText } from "ai";
import { modelFor } from "../../src/server/models";
import { z } from "zod";
import { engineJobs, evaluateProgram, parseProgram } from "../../src/world/validate";
import { runJob } from "../../src/engines/run";
import { resolveRef } from "../../src/world/runtime";
import { isNode } from "../../src/world/specs";
import type { EngineState } from "../../src/world/runtime";

const run = process.argv[2] ?? "run-2";
const judgeModel = process.argv[3] ?? "claude-sonnet-5-5";
const concurrency = Number(process.argv[4] ?? 4);
const dir = path.join(path.dirname(new URL(import.meta.url).pathname), "results", run);
const key = process.env.ANTHROPIC_API_KEY;
if (!key) throw new Error("ANTHROPIC_API_KEY missing");
const judgeLm = modelFor({ provider: "anthropic", key, byok: false, models: { world: judgeModel, fast: judgeModel, talk: judgeModel } }, "world");

const schema = z.object({
  answers: z.number().int().min(1).max(5),
  interactive: z.number().int().min(1).max(5),
  plausible: z.number().int().min(1).max(5),
  honest: z.number().int().min(1).max(5),
  useful: z.boolean(),
  problems: z.string(),
});

function numbers(program: string): string {
  const parsed = parseProgram(program);
  const ev = evaluateProgram(parsed);
  if (!ev.root) return "no root";
  const engines: Record<string, EngineState> = {};
  for (const { id, job } of engineJobs(ev.root)) {
    if (!job) continue;
    const r = runJob(job);
    engines[id] = r.ok ? { status: "ready", result: r.result, ms: r.ms } : { status: "error", error: r.error };
  }
  const lines: string[] = [];
  const walk = (n: unknown) => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (!isNode(n)) return;
    if ((n.typeName === "Readout" || n.typeName === "Status") && typeof n.props.ref === "string") {
      const end = resolveRef(engines, n.props.ref, 1, "end").value;
      const peak = resolveRef(engines, n.props.ref, 1, "peak").value;
      const low = resolveRef(engines, n.props.ref, 1, "low").value;
      lines.push(`${String(n.props.label)} (${n.props.ref}): start ${resolveRef(engines, n.props.ref, 0, "start").value}, end ${end}, peak ${peak}, low ${low}`);
    }
    Object.values(n.props).forEach(walk);
  };
  walk(ev.root);
  for (const [id, e] of Object.entries(engines)) if (e.status === "error") lines.push(`engine ${id} error: ${e.error.message}`);
  return lines.join("\n").slice(0, 4000);
}

function extract(text: string): unknown {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) throw new Error("no json");
  return JSON.parse(m[0]);
}

const rows = fs.readFileSync(path.join(dir, "results.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const out = path.join(dir, `judged-${judgeModel.replace(/\W+/g, "_")}.jsonl`);
const done = new Set(fs.existsSync(out) ? fs.readFileSync(out, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l).id) : []);
const only = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const queue = rows.filter((r: { outcome: string; id: string }) => (r.outcome === "ok" || r.outcome === "invalid") && !done.has(r.id) && (!only || only.has(r.id)));
console.log(`${queue.length} to judge`);

async function judge(r: { id: string; prompt: string; cat: string }) {
  const file = path.join(dir, `${r.id}.openui`);
  if (!fs.existsSync(file)) return;
  const program = fs.readFileSync(file, "utf8");
  const nums = numbers(program);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { text } = await generateText({
        model: judgeLm,
        maxOutputTokens: 4000,
        instructions: `You are a strict, independent reviewer of interactive simulations built by another AI for a product called Moshimo. Judge from the person's point of view. Score 1–5 (5 = excellent):
- answers: does this world let the person answer their actual question?
- interactive: are the controls the ones that matter, does changing them teach something?
- plausible: are the model structure, magnitudes and the computed numbers below realistic and correct for the domain? Recompute anything you can check.
- honest: are assumptions, estimates and limits stated without overclaiming? Are sources real (no invented citations)?
useful: true only if you would recommend this world to the person as it is.
problems: one or two sentences naming the most serious issue, or "none".
Reply with only JSON: {"answers":n,"interactive":n,"plausible":n,"honest":n,"useful":bool,"problems":string}`,
        prompt: `Person's question: ${r.prompt}\n\nThe world (OpenUI Lang):\n${program.slice(0, 18000)}\n\nNumbers the engine computed for its readouts:\n${nums}`,
      });
      const v = schema.parse(extract(text));
      fs.appendFileSync(out, JSON.stringify({ id: r.id, cat: r.cat, ...v }) + "\n");
      console.log(`${r.id.padEnd(22)} ${v.answers}${v.interactive}${v.plausible}${v.honest} ${v.useful ? "useful" : "NOT"}  ${v.problems.slice(0, 100)}`);
      return;
    } catch (err) {
      if ((err as Error).name === "BudgetExceeded") throw err;
      if (attempt) console.log(`${r.id} judge failed: ${String((err as Error).message).slice(0, 120)}`);
    }
  }
}

await Promise.all(Array.from({ length: concurrency }, async () => {
  while (queue.length) await judge(queue.shift());
}));
console.log("judged");
