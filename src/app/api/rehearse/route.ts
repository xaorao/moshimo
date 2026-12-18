import { budgetResponse } from "@/server/stream";
import { rateLimit } from "@/server/limits";
import { z } from "zod";
import { hasModelKey, withAi } from "@/server/models";
import { generateJson } from "@/server/json";

export const maxDuration = 60;

interface Body {
  conversation?: { persona?: string; role?: string; goal?: string; criteria?: { props?: { name?: string; good?: string } }[] };
  turns?: { who: "them" | "you"; text: string }[];
}

export async function POST(req: Request) {
  return withAi(req, () => handle(req));
}

async function handle(req: Request) {
  const limited = rateLimit(req, "ai", 20, 60_000);
  if (limited) return limited;
  const body = (await req.json().catch(() => ({}))) as Body;
  const c = body.conversation;
  const turns = (body.turns ?? []).slice(-40);
  if (!c || !turns.length || turns[turns.length - 1].who !== "you") return Response.json({ error: "Missing the conversation." }, { status: 400 });
  if (turns.some((t) => typeof t.text !== "string" || t.text.length > 4000)) return Response.json({ error: "An answer is too long." }, { status: 400 });
  if (!hasModelKey(req)) return Response.json({ error: "The rehearsal room is not configured on this server." }, { status: 503 });
  if ([c.persona, c.role, c.goal].some((x) => String(x ?? "").length > 2000) || (c.criteria ?? []).length > 8) return Response.json({ error: "This rehearsal is too large." }, { status: 413 });
  const criteria = (c.criteria ?? []).map((x) => ({ name: String(x.props?.name ?? ""), good: String(x.props?.good ?? "") })).filter((x) => x.name);
  try {
    const output = await generateJson({
      kind: "talk",
      signal: req.signal,
      shape: `{"reply": string, "scores": [{"name": string, "score": 1-5 integer, "note": string}], "tip": string}`,
      schema: z.object({
          reply: z.string().describe("Your next line in character: one question or follow-up, as you would say it out loud"),
          scores: z.array(z.object({ name: z.string(), score: z.number().int().min(1).max(5), note: z.string() })).describe("A score from 1 to 5 for the person's last answer on each criterion"),
          tip: z.string().describe("One concrete, kind sentence on how to make that answer stronger"),
        }),
      instructions: `You play a character in a rehearsal so a person can practise. Stay in character in "reply".\nCharacter: ${String(c.persona ?? "")}\nRole: ${String(c.role ?? "")}\nWhat they are practising: ${String(c.goal ?? "")}\nScore their LAST answer only, honestly, on: ${criteria.map((x) => `${x.name} (good: ${x.good})`).join("; ")}. A vague or very short answer scores low. Never claim to be a real person or company.`,
      messages: [{ role: "user" as const, content: "(The rehearsal begins. Open the conversation.)" }, ...turns.map((t) => ({ role: t.who === "them" ? ("assistant" as const) : ("user" as const), content: t.text }))],
    });
    return Response.json(output);
  } catch (err) {
    const budget = budgetResponse(err);
    if (budget) return budget;
    console.error("rehearse failed", err);
    return Response.json({ error: "The character could not answer just now. That is on our side; try your answer again in a moment." }, { status: 502 });
  }
}
