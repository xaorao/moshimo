const buckets = new Map<string, number[]>();

export const LIMITS = {
  programChars: 200_000,
  stateChars: 50_000,
  textChars: 4_000,
};

export function clientIp(req: Request): string {
  if (process.env.VERCEL) {
    const platform = req.headers.get("x-vercel-forwarded-for");
    if (platform) return platform.split(",")[0].trim();
  }
  const hops = Number(process.env.MOSHIMO_TRUSTED_PROXIES ?? 0);
  if (hops > 0) {
    const chain = (req.headers.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const ip = chain[chain.length - hops];
    if (ip) return ip;
  }
  return "direct";
}

export function rateLimit(req: Request, scope: string, max: number, windowMs: number): Response | null {
  const key = `${scope}:${clientIp(req)}`;
  const now = Date.now();
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= max) {
    const retry = Math.ceil((windowMs - (now - hits[0])) / 1000);
    return Response.json({ error: `Too many requests. Try again in ${retry} s.` }, { status: 429, headers: { "retry-after": String(retry) } });
  }
  hits.push(now);
  buckets.set(key, hits);
  if (buckets.size > 50_000) {
    for (const [k, v] of buckets) if (!v.some((t) => now - t < windowMs)) buckets.delete(k);
  }
  return null;
}

export function stateTooLarge(state: unknown): boolean {
  try {
    return JSON.stringify(state ?? {}).length > LIMITS.stateChars;
  } catch {
    return true;
  }
}
