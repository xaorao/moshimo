import { budgetResponse } from "@/server/stream";
import { rateLimit } from "@/server/limits";
import { z } from "zod";
import { generateJson } from "@/server/json";
import { hasModelKey, withAi } from "@/server/models";
import { parseProgram } from "@/world/validate";

export const maxDuration = 60;

const schema = z.object({
  roles: z
    .array(
      z.object({
        name: z.string(),
        goal: z.string(),
        controls: z.array(z.string()),
        watches: z.array(z.string()),
        voice: z.string(),
      }),
    )
    .min(2)
    .max(4),
});

export async function POST(req: Request) {
  return withAi(req, () => handle(req));
}

async function handle(req: Request) {
  const limited = rateLimit(req, "ai", 20, 60_000);
  if (limited) return limited;
  const body = (await req.json().catch(() => ({}))) as { program?: string };
  const program = String(body.program ?? "");
  if (!program.trim()) return Response.json({ error: "Missing the world." }, { status: 400 });
  if (program.length > 200_000) return Response.json({ error: "This world is too large." }, { status: 413 });
  if (!hasModelKey(req)) return Response.json({ error: "Roles are not configured on this server." }, { status: 503 });
  const parsed = parseProgram(program);
  const vars = Object.keys(parsed.stateDeclarations ?? {});
  const refs = [...program.matchAll(/"([a-z][a-z0-9_]*\.[^"]+)"/g)].map((m) => m[1]);
  try {
    const out = await generateJson({
      kind: "fast",
      schema,
      signal: req.signal,
      shape: `{"roles": [{"name": string, "goal": string, "controls": string[], "watches": string[], "voice": string}]}`,
      instructions: "You read a Moshimo world (an interactive simulation in OpenUI Lang) and name the 3 people or parties whose point of view matters most in it, such as the founder, a customer and the landlord in a café. For each: what they want (goal, one sentence), which settings they actually decide (controls: a subset of the $variables listed), which numbers they watch (watches: a subset of the refs listed), and how they talk (voice, a few words). Only use names from the lists given. Never name real private people.",
      prompt: `$variables: ${vars.join(", ")}\nrefs: ${[...new Set(refs)].join(", ")}\n\nWorld:\n${program.slice(0, 16000)}`,
    });
    const roles = out.roles.map((r) => ({ ...r, controls: r.controls.filter((c) => vars.includes(c)), watches: r.watches.filter((w) => refs.includes(w)) }));
    return Response.json({ roles });
  } catch (err) {
    const budget = budgetResponse(err);
    if (budget) return budget;
    console.error("roles failed", err);
    return Response.json({ error: "Could not find the roles in this world just now. That is on our side; try again in a moment." }, { status: 502 });
  }
}
