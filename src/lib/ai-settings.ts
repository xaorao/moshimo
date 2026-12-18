export type Provider = "anthropic" | "openai" | "nearai";

export interface AiSettings {
  provider: Provider;
  key: string;
  model?: string;
}

const KEY = "moshimo:ai";

export function readAi(): AiSettings | null {
  if (typeof window === "undefined") return null;
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as AiSettings | null;
    return v && v.provider && v.key ? v : null;
  } catch {
    return null;
  }
}

export function saveAi(s: AiSettings | null) {
  if (s) localStorage.setItem(KEY, JSON.stringify(s));
  else localStorage.removeItem(KEY);
}

export function aiHeaders(): Record<string, string> {
  const s = readAi();
  if (!s) return {};
  return { "x-moshimo-provider": s.provider, "x-moshimo-key": s.key, ...(s.model ? { "x-moshimo-model": s.model } : {}) };
}
