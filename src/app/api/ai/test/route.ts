import { rateLimit } from "@/server/limits";
import { generateText } from "ai";
import { DEFAULT_MODELS, modelFor, type Provider } from "@/server/models";

const ENDPOINTS: Record<Provider, { url: string; headers: (k: string) => Record<string, string> }> = {
  anthropic: { url: "https://api.anthropic.com/v1/models?limit=100", headers: (k) => ({ "x-api-key": k, "anthropic-version": "2023-06-01" }) },
  openai: { url: "https://api.openai.com/v1/models", headers: (k) => ({ authorization: `Bearer ${k}` }) },
  nearai: { url: `${process.env.NEAR_AI_BASE_URL ?? "https://cloud-api.near.ai/v1"}/models`, headers: (k) => ({ authorization: `Bearer ${k}` }) },
};

const CHAT = /claude|gpt|o\d|gemini|deepseek|kimi|qwen|llama|glm|mistral/i;
const NOT_CHAT = /embed|tts|whisper|transcri|image|dall|realtime|audio|moderation|search|flux|rerank|translate/i;

export async function POST(req: Request) {
  const limited = rateLimit(req, "aitest", 10, 60_000);
  if (limited) return limited;
  const b = (await req.json().catch(() => ({}))) as { provider?: Provider; key?: string; model?: string };
  const provider = b.provider;
  const key = String(b.key ?? "").trim();
  if (!provider || !(provider in ENDPOINTS)) return Response.json({ error: "Choose Anthropic, OpenAI or NEAR AI." }, { status: 400 });
  if (key.length < 8 || key.length > 400) return Response.json({ error: "Paste the full API key." }, { status: 400 });
  const ep = ENDPOINTS[provider];
  let models: string[] = [];
  try {
    const r = await fetch(ep.url, { headers: ep.headers(key), signal: req.signal, cache: "no-store" });
    if (r.status === 401 || r.status === 403) return Response.json({ error: "The provider rejected this key. Check it and try again." }, { status: 400 });
    if (!r.ok) return Response.json({ error: `The provider answered ${r.status}. Try again in a moment.` }, { status: 502 });
    const d = (await r.json()) as { data?: { id: string }[] };
    models = (d.data ?? []).map((m) => m.id).filter((id) => CHAT.test(id) && !NOT_CHAT.test(id)).sort();
  } catch {
    return Response.json({ error: "Could not reach the provider." }, { status: 502 });
  }
  const preferred = b.model && models.includes(b.model) ? b.model : models.includes(DEFAULT_MODELS[provider].world) ? DEFAULT_MODELS[provider].world : models.find((m) => /sonnet|gpt-5|gpt-6/i.test(m)) ?? models[0];
  if (!preferred) return Response.json({ error: "This key has no chat models available." }, { status: 400 });
  try {
    const t0 = Date.now();
    const { text } = await generateText({
      model: modelFor({ provider, key, byok: true, models: { world: preferred, fast: preferred, talk: preferred } }, "world"),
      prompt: "Reply with the single word: ready",
      maxOutputTokens: 16,
      abortSignal: req.signal,
    });
    return Response.json({ ok: true, models, model: preferred, reply: text.trim().slice(0, 40), ms: Date.now() - t0 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const status = (err as { statusCode?: number })?.statusCode;
    if (status === 401 || status === 403 || /unauthori|invalid.*key|api key|authentication|forbidden/i.test(msg)) {
      return Response.json({ error: "The provider rejected this key. Check it and try again." }, { status: 400 });
    }
    const why = /credit|billing|quota|spend/i.test(msg) ? "This key has no credit left." : /not.?found|does not exist|model/i.test(msg) ? `The model ${preferred} is not available to this key. Pick another.` : "The test answer failed. Try again in a moment.";
    return Response.json({ error: why, models, model: preferred }, { status: 400 });
  }
}
