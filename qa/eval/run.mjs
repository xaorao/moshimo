import fs from "node:fs";
import path from "node:path";

const base = process.env.BASE ?? "http://localhost:3311";
const runName = process.argv[2] ?? `run-${Date.now()}`;
const concurrency = Number(process.argv[3] ?? 4);
const filter = process.argv[4];
const dir = path.join(path.dirname(new URL(import.meta.url).pathname), "results", runName);
fs.mkdirSync(dir, { recursive: true });
const prompts = JSON.parse(fs.readFileSync(new URL("./prompts.json", import.meta.url), "utf8"));
const jobs = Object.entries(prompts).flatMap(([cat, list]) => list.map((p, i) => ({ id: `${cat}-${String(i + 1).padStart(2, "0")}`, cat, prompt: p }))).filter((j) => !filter || j.cat === filter);
const outFile = path.join(dir, "results.jsonl");
const doneIds = new Set(fs.existsSync(outFile) ? fs.readFileSync(outFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l).id) : []);

async function one(job) {
  const t0 = Date.now();
  let first = null;
  let repairs = 0;
  let final = null;
  let refusal = null;
  let error = null;
  try {
    const res = await fetch(`${base}/api/generate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt: job.prompt }) });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        const e = JSON.parse(line);
        if (e.t === "d" && first === null) first = (Date.now() - t0) / 1000;
        if (e.t === "repair") repairs++;
        if (e.t === "done") final = e;
        if (e.t === "refuse") refusal = e;
        if (e.t === "error") error = e.message;
      }
    }
  } catch (err) {
    error = String(err?.message ?? err);
  }
  const total = (Date.now() - t0) / 1000;
  const rec = {
    id: job.id,
    cat: job.cat,
    prompt: job.prompt,
    outcome: refusal ? `refuse:${refusal.fit}` : final ? (final.report?.ok ? "ok" : "invalid") : "error",
    firstToken: first,
    total,
    repairs,
    error,
    refusal: refusal ? refusal.message : null,
    issues: final?.report?.issues?.filter((i) => i.severity === "error").map((i) => `${i.code}: ${i.message}`).slice(0, 5) ?? [],
    warnings: final?.report?.issues?.filter((i) => i.severity === "warning").length ?? 0,
    stats: final?.report?.stats ?? null,
    engines: final?.report?.engines ?? null,
    deadLinks: final?.report?.deadLinks ?? [],
  };
  if (final) fs.writeFileSync(path.join(dir, `${job.id}.openui`), final.program);
  fs.appendFileSync(outFile, JSON.stringify(rec) + "\n");
  console.log(`${rec.id.padEnd(22)} ${rec.outcome.padEnd(24)} first ${first?.toFixed(1) ?? "-"}s total ${total.toFixed(1)}s repairs ${repairs}${error ? " ERR " + error.slice(0, 80) : ""}`);
}

const only = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const limit = Number(process.env.LIMIT ?? Infinity);
const queue = jobs.filter((j) => !doneIds.has(j.id) && (!only || only.has(j.id))).slice(0, limit);
console.log(`${queue.length} to run (${doneIds.size} already done) → ${dir}`);
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (queue.length) await one(queue.shift());
}));
console.log("finished");
