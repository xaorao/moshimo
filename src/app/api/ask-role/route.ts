import { budgetResponse } from "@/server/stream";
import { rateLimit } from "@/server/limits";
import { generateText } from "ai";
import { model, hasModelKey, withAi } from "@/server/models";

export const maxDuration = 60;

export async function POST(req: Request) {
  return withAi(req, () => handle(req));
}

async function handle(req: Request) {
  const limited = rateLimit(req, "ai", 20, 60_000);
  if (limited) return limited;
  const b = (await req.json().catch(() => ({}))) as { program?: string; role?: { name?: string; goal?: string; voice?: string }; snapshot?: string; question?: string; history?: { who: "you" | "them"; text: string }[] };
  const q = String(b.question ?? "").trim();
  if (!b.program || !b.role?.name || !q) return Response.json({ error: "Missing the world, the role or the question." }, { status: 400 });
  if (String(b.program).length > 200_000 || [b.role.name, b.role.goal, b.role.voice].some((x) => String(x ?? "").length > 500) || String(b.snapshot ?? "").length > 20_000) return Response.json({ error: "That is too large." }, { status: 413 });
  if (q.length > 1000) return Response.json({ error: "Keep the question under 1,000 characters." }, { status: 400 });
  if (!hasModelKey(req)) return Response.json({ error: "Not configured on this server." }, { status: 503 });
  try {
    const { text } = await generateText({
      model: model("talk"),
      abortSignal: req.signal,
      maxOutputTokens: 500,
      instructions: `You are ${b.role.name} inside a Moshimo simulation. Your goal: ${b.role.goal ?? ""}. You talk ${b.role.voice ?? "plainly"}. Answer the person's question in character, in 2 to 5 sentences, explaining your choices and what you see. Use only numbers given in the engine values; never invent figures. If the model does not cover something, say you cannot know it from here. You are a character in a model, not a real person.`,
      messages: [
        { role: "user", content: `The world:\n${b.program.slice(0, 16000)}\n\nEngine values right now:\n${String(b.snapshot ?? "").slice(0, 5000)}` },
        { role: "assistant", content: "Understood. I'll answer as that character, using only these numbers." },
        ...(b.history ?? []).slice(-8).map((h) => ({ role: h.who === "you" ? ("user" as const) : ("assistant" as const), content: String(h.text).slice(0, 2000) })),
        { role: "user", content: q },
      ],
    });
    return Response.json({ answer: text });
  } catch (err) {
    const budget = budgetResponse(err);
    if (budget) return budget;
    console.error("ask-role failed", err);
    return Response.json({ error: "They could not answer just now. That is on our side; ask again in a moment." }, { status: 502 });
  }
}
