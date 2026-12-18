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
  const body = (await req.json().catch(() => ({}))) as { program?: string; question?: string; snapshot?: string };
  const question = (body.question ?? "").trim();
  if (!body.program || !question) return Response.json({ error: "Missing the world or the question." }, { status: 400 });
  if (question.length > 1000 || body.program.length > 200_000 || String(body.snapshot ?? "").length > 20_000) return Response.json({ error: "That is too long to explain." }, { status: 413 });
  if (!hasModelKey(req)) return Response.json({ error: "The explainer is not configured on this server." }, { status: 503 });
  try {
    const { text } = await generateText({
      model: model("talk"),
      abortSignal: req.signal,
      maxOutputTokens: 600,
      instructions: "You explain why a Moshimo simulation behaved as it did. Ground every claim in the model's rules (its formulas and parameters) and in the engine values provided. Quote the numbers you were given; never invent numbers. Point to the moment and the rule that caused it. Use plain words, 3 to 6 sentences. If the model cannot answer the question, say what it would need.",
      prompt: `The world (OpenUI Lang):\n${body.program.slice(0, 20000)}\n\nEngine values right now:\n${(body.snapshot ?? "").slice(0, 6000)}\n\nQuestion: ${question}`,
    });
    return Response.json({ answer: text });
  } catch (err) {
    const budget = budgetResponse(err);
    if (budget) return budget;
    console.error("explain failed", err);
    return Response.json({ error: "The explainer could not answer just now. That is on our side; ask again in a moment." }, { status: 502 });
  }
}
