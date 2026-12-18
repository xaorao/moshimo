import { wrapLanguageModel } from "ai";
import { meterMiddleware } from "./meter";
import { AsyncLocalStorage } from "node:async_hooks";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

export type Provider = "anthropic" | "openai" | "nearai";
export type ModelKind = "world" | "fast" | "talk";

export interface AiConfig {
  provider: Provider;
  key: string;
  models: Record<ModelKind, string>;
  byok: boolean;
}

export const DEFAULT_MODELS: Record<Provider, Record<ModelKind, string>> = {
  anthropic: { world: "claude-sonnet-5-5", fast: "claude-haiku-5-5", talk: "claude-sonnet-5-5" },
  nearai: { world: "anthropic/claude-sonnet-5-5", fast: "anthropic/claude-haiku-5-5", talk: "anthropic/claude-sonnet-5-5" },
  openai: { world: "gpt-5.5", fast: "gpt-5.5", talk: "gpt-5.5" },
};

const store = new AsyncLocalStorage<AiConfig>();

function serverConfig(): AiConfig | null {
  const wanted = (process.env.MOSHIMO_PROVIDER ?? "") as Provider;
  const keys: Record<Provider, string | undefined> = { anthropic: process.env.ANTHROPIC_API_KEY, openai: process.env.OPENAI_API_KEY, nearai: process.env.NEAR_AI_API_KEY };
  const order: Provider[] = wanted && keys[wanted] ? [wanted] : (["anthropic", "nearai", "openai"] as Provider[]).filter((p) => keys[p]);
  const provider = order[0];
  if (!provider) return null;
  const d = DEFAULT_MODELS[provider];
  const env = provider === "nearai" && !process.env.MOSHIMO_WORLD_MODEL?.includes("/") ? null : process.env;
  return {
    provider,
    key: keys[provider]!,
    models: {
      world: env?.MOSHIMO_WORLD_MODEL ?? d.world,
      fast: env?.MOSHIMO_FAST_MODEL ?? d.fast,
      talk: env?.MOSHIMO_TALK_MODEL ?? d.talk,
    },
    byok: false,
  };
}

const VALID_PROVIDERS: Provider[] = ["anthropic", "openai", "nearai"];
const MODEL_ID = /^[A-Za-z0-9._:/\-]{1,100}$/;

export function configFromRequest(req: Request): AiConfig | null {
  const provider = req.headers.get("x-moshimo-provider") as Provider | null;
  const key = req.headers.get("x-moshimo-key");
  if (provider && key && VALID_PROVIDERS.includes(provider) && key.length >= 8 && key.length <= 400) {
    const d = DEFAULT_MODELS[provider];
    const world = req.headers.get("x-moshimo-model");
    const fast = req.headers.get("x-moshimo-fast-model");
    return {
      provider,
      key,
      byok: true,
      models: {
        world: world && MODEL_ID.test(world) ? world : d.world,
        fast: fast && MODEL_ID.test(fast) ? fast : world && MODEL_ID.test(world) ? world : d.fast,
        talk: world && MODEL_ID.test(world) ? world : d.talk,
      },
    };
  }
  return serverConfig();
}

export function withAi<T>(req: Request, fn: () => Promise<T>): Promise<T> {
  const cfg = configFromRequest(req);
  if (!cfg) return fn();
  return store.run(cfg, fn);
}

function current(): AiConfig {
  const cfg = store.getStore() ?? serverConfig();
  if (!cfg) throw new Error("No AI provider is configured: authentication missing.");
  return cfg;
}

function anthropicTuning(kind: ModelKind, id: string): Record<string, unknown> | null {
  if (!/(sonnet|opus|haiku|fable)-5/.test(id)) return null;
  const effort = process.env[`MOSHIMO_${kind.toUpperCase()}_EFFORT`] ?? (kind === "world" ? "medium" : "low");
  const thinking = process.env[`MOSHIMO_${kind.toUpperCase()}_THINKING`] ?? (kind === "world" ? "adaptive" : "between_tools");
  const out: Record<string, unknown> = { effort };
  if (thinking === "between_tools" && /sonnet-5-5/.test(id) && ["low", "medium", "high"].includes(effort)) out.thinking = { type: "between_tools" };
  if (thinking === "adaptive") out.thinking = { type: "adaptive", display: "summarized" };
  return out;
}

function baseModel(cfg: AiConfig, id: string) {
  if (cfg.provider === "anthropic") return createAnthropic({ apiKey: cfg.key })(id);
  if (cfg.provider === "openai") return createOpenAI({ apiKey: cfg.key })(id);
  return createOpenAICompatible({ name: "nearai", baseURL: process.env.NEAR_AI_BASE_URL ?? "https://cloud-api.near.ai/v1", apiKey: cfg.key, supportsStructuredOutputs: true }).chatModel(id);
}

export function modelFor(cfg: AiConfig, kind: ModelKind) {
  const id = cfg.models[kind];
  const tuning = cfg.provider === "anthropic" ? anthropicTuning(kind, id) : null;
  return wrapLanguageModel({ model: baseModel(cfg, id), middleware: meterMiddleware(id, kind, !cfg.byok, tuning) });
}

export function model(kind: ModelKind) {
  return modelFor(current(), kind);
}

export function modelInfo(): { provider: string; world: string; byok: boolean } {
  const cfg = store.getStore() ?? serverConfig();
  return { provider: cfg?.provider ?? "none", world: cfg?.models.world ?? "", byok: cfg?.byok ?? false };
}

export const NO_KEY = "This server has no AI key. Add your own key in Settings to build and change worlds; the built-in worlds work without one.";


export function hasModelKey(req?: Request): boolean {
  if (req && configFromRequest(req)) return true;
  return !!serverConfig();
}

export function supportsPromptCache(): boolean {
  return (store.getStore() ?? serverConfig())?.provider === "anthropic";
}
