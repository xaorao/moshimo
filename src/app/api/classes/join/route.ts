import { rateLimit } from "@/server/limits";
import { docs } from "@/server/docs";
import { currentUser } from "@/server/session";
import type { Classroom } from "@/server/community";

export async function POST(req: Request) {
  const limited = rateLimit(req, "join", 10, 60_000);
  if (limited) return limited;
  const u = await currentUser();
  if (!u) return Response.json({ error: "Sign in to join a class." }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { code?: string };
  const code = String(b.code ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const link = code ? await docs().get<{ id: string; classId: string }>("classcodes", code) : null;
  const c = link ? await docs().get<Classroom>("classes", link.classId) : null;
  if (!c) return Response.json({ error: "No class has that code. Check it with your teacher." }, { status: 404 });
  if (!c.memberIds.includes(u.id) && c.ownerId !== u.id) {
    await docs().update<Classroom>("classes", c.id, (cur) => (cur && !cur.memberIds.includes(u.id) ? { ...cur, memberIds: [...cur.memberIds, u.id] } : cur));
  }
  return Response.json({ id: c.id, name: c.name });
}
