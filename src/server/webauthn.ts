import crypto from "node:crypto";
import { docs } from "./docs";
import { cookies } from "next/headers";
import { sign, unsign } from "./session";

const CHALLENGE = "moshimo_challenge";

export function rp(req: Request): { rpID: string; origin: string } | null {
  const pinned = process.env.MOSHIMO_ORIGIN;
  if (pinned) {
    const u = new URL(pinned);
    return { rpID: process.env.MOSHIMO_RP_ID ?? u.hostname, origin: u.origin };
  }
  if (process.env.NODE_ENV === "production") {
    console.error("MOSHIMO_ORIGIN must be set in production; passkey sign-in is disabled until it is.");
    return null;
  }
  const url = new URL(req.url);
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? url.host;
  const proto = req.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  const hostname = host.split(":")[0];
  return { rpID: hostname, origin: `${proto}://${host}` };
}

export async function rememberChallenge(challenge: string, purpose: "register" | "login", extra: Record<string, unknown> = {}) {
  const jar = await cookies();
  jar.set(CHALLENGE, sign({ c: challenge, purpose, ...extra, exp: Date.now() + 5 * 60 * 1000 }), { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/api/auth", maxAge: 300 });
}

export async function takeChallenge<T extends { c: string }>(purpose: "register" | "login"): Promise<T | null> {
  const jar = await cookies();
  const v = unsign<T & { purpose?: string }>(jar.get(CHALLENGE)?.value);
  jar.delete({ name: CHALLENGE, path: "/api/auth" });
  if (!v || v.purpose !== purpose) return null;
  return (await spendChallenge(v.c)) ? v : null;
}

async function spendChallenge(challenge: string): Promise<boolean> {
  const id = crypto.createHash("sha256").update(challenge).digest("hex").slice(0, 40);
  let fresh = false;
  await docs().update<{ id: string; at: string }>("usedchallenges", id, (cur) => {
    fresh = !cur;
    return cur ? null : { id, at: new Date().toISOString() };
  });
  if (fresh && Math.random() < 0.02) void sweepChallenges();
  return fresh;
}

async function sweepChallenges() {
  const cutoff = Date.now() - 10 * 60 * 1000;
  for (const d of await docs().list<{ id: string; at: string }>("usedchallenges")) if (Date.parse(d.at) < cutoff) await docs().del("usedchallenges", d.id);
}
