export type StreamEvent =
  | { t: "d"; v: string }
  | { t: "status"; v: string }
  | { t: "think"; v: string }
  | { t: "ground"; facts: { need: string; label: string; value: number; unit?: string; source: string; runId: string; cost?: number; conversion?: string }[]; attempts: { need: string; outcome: string }[] }
  | { t: "repair"; round: number; issues: string }
  | { t: "p"; v: string }
  | { t: "done"; program: string; report: unknown }
  | { t: "error"; message: string }
  | { t: "refuse"; fit: string; message: string; suggestions: string[] };

export class ModelRefused extends Error {
  constructor() {
    super("The model declined this request.");
    this.name = "ModelRefused";
  }
}

export function budgetResponse(err: unknown): Response | null {
  if (err instanceof Error && err.name === "BudgetExceeded") return Response.json({ error: err.message, budget: true }, { status: 503 });
  return null;
}

export function friendlyError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (err instanceof Error && err.name === "BudgetExceeded") return raw;
  if (err instanceof Error && err.name === "ModelRefused") return "Moshimo will not build that. Try a question about how something works, a decision, or a what-if.";
  if (/credit|spend limit|billing|quota|insufficient/i.test(raw)) return "Moshimo's AI service has run out of credit. That is on our side, not your question. Please try again later.";
  if (/rate.?limit|429|overloaded|529/i.test(raw)) return "The AI service is busy right now. Try again in a minute.";
  if (/api key|authentication|401|403|unauthori/i.test(raw)) return "Moshimo's AI service is not set up correctly. That is on our side.";
  if (/timeout|timed out|ETIMEDOUT|ECONNRESET|fetch failed|network/i.test(raw)) return "The AI service did not answer in time. Try again in a moment.";
  return "Something went wrong on our side while building the world. Try again in a moment.";
}

export function ndjsonResponse(run: (send: (e: StreamEvent) => void, signal: AbortSignal) => Promise<void>, signal: AbortSignal): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: StreamEvent) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
        } catch {
          return;
        }
      };
      try {
        await run(send, signal);
      } catch (err) {
        if (!signal.aborted) {
          console.error("stream failed", err);
          send({ t: "error", message: friendlyError(err) });
        }
      } finally {
        try {
          controller.close();
        } catch {
          return;
        }
      }
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
}

export function stripFences(text: string): string {
  return text
    .split("\n")
    .filter((l) => !/^\s*```/.test(l))
    .join("\n")
    .trim();
}
