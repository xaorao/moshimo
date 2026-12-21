import { rateLimit } from "@/server/limits";
import { ndjsonResponse } from "@/server/stream";
import { checkLinks, repairLoop, streamProgram } from "@/server/build";
import { verifySources } from "@/server/sources";
import { validateProgram } from "@/world/validate";
import { hasModelKey, withAi, NO_KEY } from "@/server/models";
import { groundingFor } from "@/server/ground";
import { classify, type Fit, DECLINED } from "@/server/fit";
import { docs, newId } from "@/server/docs";
import { modelInfo } from "@/server/models";

export const maxDuration = 300;

interface Body {
  prompt?: string;
  answers?: { label: string; value: string }[];
  attachments?: { name: string; kind?: "text" | "image"; text?: string; dataUrl?: string }[];
}

export async function POST(req: Request) {
  return withAi(req, () => handle(req));
}

async function handle(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Body;
  const prompt = (body.prompt ?? "").trim();
  if (!prompt) return Response.json({ error: "Tell Moshimo what you would like to try." }, { status: 400 });
  if (prompt.length > 4000) return Response.json({ error: "That is longer than Moshimo can read at once. Keep it under 4,000 characters." }, { status: 400 });
  if ((body.attachments?.length ?? 0) > 4) return Response.json({ error: "Attach at most 4 files." }, { status: 400 });
  if ((body.attachments ?? []).some((a) => String(a.text ?? "").length > 40_000 || String(a.dataUrl ?? "").length > 6_000_000)) return Response.json({ error: "An attachment is too large." }, { status: 413 });
  if ((body.answers?.length ?? 0) > 8 || (body.answers ?? []).some((a) => String(a.label).length + String(a.value).length > 600)) return Response.json({ error: "Too many or too long answers." }, { status: 400 });
  const limited = rateLimit(req, "ai", 20, 60_000);
  if (limited) return limited;
  if (!hasModelKey(req)) return Response.json({ error: NO_KEY }, { status: 503 });
  const started = Date.now();
  let firstToken: number | null = null;
  let repairs = 0;
  let outcome = "error";
  const metric = () =>
    docs()
      .put("metrics", { id: newId(), kind: "generate", at: new Date().toISOString(), outcome, firstTokenMs: firstToken, totalMs: Date.now() - started, repairs, promptChars: prompt.length, attachments: body.attachments?.length ?? 0, ...modelInfo() })
      .catch(() => undefined);
  return ndjsonResponse(async (rawSend, outer) => {
    const send: typeof rawSend = (e) => {
      if (e.t === "d" && firstToken === null) firstToken = Date.now() - started;
      if (e.t === "repair") repairs++;
      if (e.t === "done") outcome = (e.report as { ok?: boolean })?.ok ? "ok" : "invalid";
      if (e.t === "refuse") outcome = `refuse:${e.fit}`;
      rawSend(e);
    };
    try {
      await run(send, outer);
    } finally {
      await metric();
    }
  }, req.signal);

  async function run(send: Parameters<Parameters<typeof ndjsonResponse>[0]>[0], outer: AbortSignal) {
    const ctl = new AbortController();
    outer.addEventListener("abort", () => ctl.abort());
    const signal = ctl.signal;
    let refused: Fit | null = null;
    const fitCheck = classify(prompt, signal)
      .then((f) => {
        if (f.fit !== "simulate") {
          refused = f;
          ctl.abort();
        }
        return f;
      })
      .catch(() => null);
    const parts = [`Build a world for: ${prompt}`];
    if (body.answers?.length) parts.push(`What they told us:\n${body.answers.map((a) => `- ${a.label}: ${a.value}`).join("\n")}`);
    const texts = (body.attachments ?? []).filter((a) => a.kind !== "image" && a.text);
    const images = (body.attachments ?? []).filter((a) => a.kind === "image" && typeof a.dataUrl === "string" && a.dataUrl.startsWith("data:image/")).slice(0, 3);
    if (texts.length) parts.push(`Their material (use its real numbers and mark them Sourced with the file name):\n${texts.map((a) => `### ${a.name}\n${String(a.text).slice(0, 12000)}`).join("\n\n")}`);
    if (images.length) parts.push(`They attached ${images.length} image${images.length > 1 ? "s" : ""}: ${images.map((i) => i.name).join(", ")}. Use what they show.`);
    send({ t: "status", v: "grounding" });
    const grounding = await groundingFor(prompt, body.answers ?? [], signal).catch(() => null);
    if (grounding && (grounding.facts.length || grounding.attempts.length)) {
      send({ t: "ground", facts: grounding.facts.map((x) => ({ need: x.need, label: x.label, value: x.value, unit: x.unit, source: x.source, runId: x.runId, cost: x.cost, conversion: x.conversion })), attempts: grounding.attempts });
    }
    if (grounding?.facts.length) {
      parts.push(`Real data fetched for this world. Every value below must drive the model: make it the starting value of a control or the value of a Variable or Stock, never only a sentence in an assumption. Give a direct value Sourced(label, url, fetched) exactly as given; give a converted value Derived(formula) showing the raw number, the conversion and the source. Use the source names exactly as written here:\n${grounding.facts.map((f) => f.conversion ? `- ${f.label}: ${f.value}${f.unit ? " " + f.unit : ""} = ${f.raw} from ${f.source} × ${f.factor}${f.offset ? ` + ${f.offset}` : ""} (${f.conversion}), fetched: ${f.fetched}` : `- ${f.label}: ${f.value}${f.unit ? " " + f.unit : ""} — source: ${f.source}${f.url ? " (" + f.url + ")" : ""}, fetched: ${f.fetched}`).join("\n")}`);
    }
    send({ t: "status", v: "building" });
    const userRequest = parts.join("\n\n");
    const content = images.length
      ? [{ type: "text" as const, text: userRequest }, ...images.map((i) => ({ type: "image" as const, image: String(i.dataUrl) }))]
      : userRequest;
    let program = "";
    try {
      program = await streamProgram([{ role: "user", content }], (d) => send({ t: "d", v: d }), signal, false, (v) => send({ t: "think", v }));
    } catch (err) {
      await fitCheck;
      if (!refused && err instanceof Error && err.name === "ModelRefused") refused = DECLINED;
      if (!refused) throw err;
    }
    await fitCheck;
    if (refused) {
      const r = refused as Fit;
      send({ t: "refuse", fit: r.fit, message: r.message, suggestions: r.suggestions });
      return;
    }
    send({ t: "status", v: "checking" });
    const repaired = await repairLoop(userRequest, program, send, signal);
    const links = await checkLinks(repaired.program);
    const sources = await verifySources(links.program, { question: [prompt, ...(body.answers ?? []).map((a) => `${a.label}: ${a.value}`)].join("\n"), files: texts.map((a) => ({ name: String(a.name ?? ""), text: String(a.text ?? "") })), facts: grounding?.facts ?? [] });
    const changed = links.dead.length || sources.program !== repaired.program;
    const report = changed ? { ...validateProgram(sources.program), deadLinks: links.dead, sourceChecks: sources.checks } : { ...repaired.report, sourceChecks: sources.checks };
    send({ t: "done", program: sources.program, report });
  }
}
