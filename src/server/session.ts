import crypto from "node:crypto";
import { cookies } from "next/headers";
import { docs } from "./docs";

export interface User {
  id: string;
  name: string;
  createdAt: string;
  credentials: { id: string; publicKey: string; counter: number; transports?: string[] }[];
  [k: string]: unknown;
}

const COOKIE = "moshimo_session";
const MAX_AGE = 60 * 60 * 24 * 60;

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET is not set on this server.");
  return s;
}

export function sign(payload: object): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const mac = crypto.createHmac("sha256", secret()).update(body).digest("base64url");
  return `${body}.${mac}`;
}

export function unsign<T>(token: string | undefined): T | null {
  if (!token) return null;
  const [body, mac] = token.split(".");
  if (!body || !mac) return null;
  const expect = crypto.createHmac("sha256", secret()).update(body).digest("base64url");
  const a = Buffer.from(mac);
  const b = Buffer.from(expect);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString()) as T & { exp?: number };
    if (data.exp && data.exp < Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

export async function setSession(userId: string) {
  const jar = await cookies();
  const sid = crypto.randomBytes(16).toString("base64url");
  await docs().put("sessions", { id: sid, uid: userId, at: new Date().toISOString(), revoked: false });
  jar.set(COOKIE, sign({ uid: userId, sid, exp: Date.now() + MAX_AGE * 1000 }), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: MAX_AGE });
}

export async function clearSession() {
  const jar = await cookies();
  const s = unsign<{ uid: string; sid?: string }>(jar.get(COOKIE)?.value);
  if (s?.sid) await docs().update<{ id: string; uid: string; revoked: boolean }>("sessions", s.sid, (cur) => (cur ? { ...cur, revoked: true } : cur));
  jar.delete(COOKIE);
}

export async function currentUser(): Promise<User | null> {
  const jar = await cookies();
  const s = unsign<{ uid: string; sid?: string }>(jar.get(COOKIE)?.value);
  if (!s?.uid || !s.sid) return null;
  const sess = await docs().get<{ id: string; uid: string; revoked: boolean }>("sessions", s.sid);
  if (!sess || sess.revoked || sess.uid !== s.uid) return null;
  return docs().get<User>("users", s.uid);
}

export function isAdmin(user: User | null): boolean {
  if (!user) return false;
  return (process.env.MOSHIMO_ADMIN_IDS ?? "").split(",").map((x) => x.trim()).filter(Boolean).includes(user.id);
}

export function publicUser(u: User) {
  return { id: u.id, name: u.name, createdAt: u.createdAt };
}
