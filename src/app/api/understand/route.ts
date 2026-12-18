import { rateLimit } from "@/server/limits";
import { z } from "zod";
import { hasModelKey, withAi } from "@/server/models";
import { generateJson } from "@/server/json";

export const maxDuration = 60;

const schema = z.object({
  mode: z.enum(["understand", "experiment", "rehearse"]),
  title: z.string().describe("A short title for the world, 2–6 words"),
  questions: z
    .array(
      z.object({
        id: z.string(),
        label: z.string().describe("The question in a few plain words"),
        kind: z.enum(["number", "text", "choice"]),
        options: z.array(z.string()).describe("Options for a choice question, else empty"),
        suggested: z.string().describe("A sensible default answer the person can accept"),
        why: z.string().describe("One short line on how the answer changes the world"),
      }),
    )
    .max(4),
});

export async function POST(req: Request) {
  return withAi(req, () => handle(req));
}

async function handle(req: Request) {
  const limited = rateLimit(req, "ai", 20, 60_000);
  if (limited) return limited;
  const body = (await req.json().catch(() => ({}))) as { prompt?: string };
  const prompt = (body.prompt ?? "").trim();
  if (!prompt) return Response.json({ error: "Tell Moshimo what you would like to try." }, { status: 400 });
  if (!hasModelKey(req)) return Response.json({ error: "The world builder is not configured on this server." }, { status: 503 });
  try {
    const output = await generateJson({
      kind: "fast",
      schema,
      shape: `{"mode": "understand" | "experiment" | "rehearse", "title": string, "questions": [{"id": string, "label": string, "kind": "number" | "text" | "choice", "options": string[], "suggested": string, "why": string}]}`,
      signal: req.signal,
      prompt: `Moshimo builds an interactive simulation from a person's question. Before building, decide whether any missing fact would change the model a lot (their budget, city, level, timeframe, the role they are rehearsing for). Ask at most 4 short questions, only those whose answer changes the numbers or rules. Each has a sensible suggested answer. If the question is already specific enough, or is a concept to learn (physics, maths, science, history), ask nothing.\n\nTheir question: """${prompt.slice(0, 4000)}"""`,
    });
    return Response.json(output);
  } catch (err) {
    console.error("understand failed", err);
    return Response.json({ mode: null, title: null, questions: [], degraded: true });
  }
}
