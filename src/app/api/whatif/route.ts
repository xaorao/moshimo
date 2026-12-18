import { validateProgram } from "@/world/validate";
import { LIMITS, rateLimit, stateTooLarge } from "@/server/limits";
import { mergeStatements } from "@openuidev/lang-core";
import { ndjsonResponse } from "@/server/stream";
import { checkLinks, repairLoop, streamProgram } from "@/server/build";
import { verifySources } from "@/server/sources";
import { WHATIF_INSTRUCTIONS } from "@/server/prompt";
import { hasModelKey, withAi } from "@/server/models";

export const maxDuration = 300;

export async function POST(req: Request) {
  return withAi(req, () => handle(req));
}

async function handle(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { program?: string; request?: string; state?: Record<string, unknown>; at?: string };
  const program = (body.program ?? "").trim();
  const request = (body.request ?? "").trim();
  if (!program || !request) return Response.json({ error: "Missing the world or the question." }, { status: 400 });
  if (program.length > LIMITS.programChars) return Response.json({ error: "This world is too large to change." }, { status: 413 });
  if (stateTooLarge(body.state)) return Response.json({ error: "These settings are too large." }, { status: 413 });
  const limited = rateLimit(req, "ai", 20, 60_000);
  if (limited) return limited;
  if (typeof body.at === "string" && body.at.length > 200) return Response.json({ error: "That moment description is too long." }, { status: 400 });
  if (request.length > 1000) return Response.json({ error: "Keep the what-if under 1,000 characters." }, { status: 400 });
  if (!hasModelKey(req)) return Response.json({ error: "The world builder is not configured on this server." }, { status: 503 });
  return ndjsonResponse(async (send, signal) => {
    const state = body.state && Object.keys(body.state).length ? `\nCurrent settings: ${JSON.stringify(body.state)}` : "";
    const at = body.at ? `\nThey are looking at: ${body.at}` : "";
    const ask = `What if: ${request}${state}${at}\n\n${WHATIF_INSTRUCTIONS}`;
    const patch = await streamProgram(
      [
        { role: "user", content: "Here is the current world." },
        { role: "assistant", content: program },
        { role: "user", content: ask },
      ],
      (d) => send({ t: "p", v: d }),
      signal,
      true,
    );
    const merged = mergeStatements(program, patch);
    send({ t: "status", v: "checking" });
    const { program: fixed, report } = await repairLoop(`What if: ${request}`, merged, send, signal, 2);
    const links = await checkLinks(fixed, program);
    const sources = await verifySources(links.program, { question: request, facts: [], known: program });
    const final = links.dead.length || sources.program !== fixed ? { ...validateProgram(sources.program), deadLinks: links.dead, sourceChecks: sources.checks } : { ...report, sourceChecks: sources.checks };
    send({ t: "done", program: sources.program, report: final });
  }, req.signal);
}
