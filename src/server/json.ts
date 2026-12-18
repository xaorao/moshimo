import { ModelRefused } from "./stream";
import { generateText, type ModelMessage } from "ai";
import type { z } from "zod";
import { model, type ModelKind } from "./models";

function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : text;
  const start = body.search(/[[{]/);
  if (start < 0) throw new Error("no JSON in the reply");
  const open = body[start];
  const close = open === "{" ? "}" : "]";
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < body.length; i++) {
    const c = body[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === open) depth++;
    else if (c === close) {
      depth--;
      if (depth === 0) return JSON.parse(body.slice(start, i + 1));
    }
  }
  throw new Error("unterminated JSON in the reply");
}

export async function generateJson<T extends z.ZodType>(opts: {
  kind: ModelKind;
  schema: T;
  shape: string;
  instructions?: string;
  prompt?: string;
  messages?: ModelMessage[];
  signal?: AbortSignal;
  maxOutputTokens?: number;
}): Promise<z.infer<T>> {
  const ask = `Reply with only one JSON value and nothing else, matching this shape:\n${opts.shape}`;
  let lastError = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const extra = attempt ? `\nYour previous reply could not be used (${lastError}). Reply with valid JSON only.` : "";
    const { text, finishReason } = await generateText({
      model: model(opts.kind),
      instructions: `${opts.instructions ? opts.instructions + "\n\n" : ""}${ask}${extra}`,
      ...(opts.messages ? { messages: opts.messages } : { prompt: opts.prompt ?? "" }),
      maxOutputTokens: opts.maxOutputTokens ?? 2000,
      abortSignal: opts.signal,
    });
    if (finishReason === "content-filter" && !text.trim()) throw new ModelRefused();
    try {
      const parsed = opts.schema.safeParse(extractJson(text));
      if (parsed.success) return parsed.data;
      lastError = parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }
  throw new Error(`The model's reply could not be read (${lastError}).`);
}
