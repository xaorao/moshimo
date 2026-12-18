import { rateLimit } from "@/server/limits";
import { docs, newId } from "@/server/docs";
import { currentUser } from "@/server/session";
import { clean, type Collection } from "@/server/community";

export async function GET() {
  const u = await currentUser();
  if (!u) return Response.json({ collections: [] });
  return Response.json({ collections: await docs().list<Collection>("collections", { ownerId: u.id }) });
}

export async function POST(req: Request) {
  const limited = rateLimit(req, "coll", 30, 60_000);
  if (limited) return limited;
  const u = await currentUser();
  if (!u) return Response.json({ error: "Sign in to make collections." }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { title?: string; worldId?: string };
  const title = clean(b.title, 80);
  if (title.length < 2) return Response.json({ error: "Give the collection a name." }, { status: 400 });
  const c: Collection = { id: newId(), ownerId: u.id, title, worldIds: b.worldId ? [clean(b.worldId, 40)] : [], createdAt: new Date().toISOString() };
  await docs().put("collections", c);
  return Response.json(c);
}
