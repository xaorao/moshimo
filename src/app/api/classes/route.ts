import { docs, newId } from "@/server/docs";
import { currentUser } from "@/server/session";
import { clean, newClassCode, type Classroom } from "@/server/community";

export async function GET() {
  const u = await currentUser();
  if (!u) return Response.json({ teaching: [], learning: [] });
  const all = await docs().list<Classroom>("classes");
  return Response.json({ teaching: all.filter((c) => c.ownerId === u.id), learning: all.filter((c) => c.memberIds.includes(u.id)).map(({ code: _c, memberIds: _m, ...rest }) => (void _c, void _m, rest)) });
}

export async function POST(req: Request) {
  const u = await currentUser();
  if (!u) return Response.json({ error: "Sign in to create a class." }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { name?: string };
  const name = clean(b.name, 80);
  if (name.length < 2) return Response.json({ error: "Give the class a name." }, { status: 400 });
  const code = await newClassCode();
  const c: Classroom = { id: newId(), ownerId: u.id, name, code, worldIds: [], memberIds: [], createdAt: new Date().toISOString() };
  await docs().put("classes", c);
  await docs().put("classcodes", { id: code, classId: c.id });
  return Response.json(c);
}
