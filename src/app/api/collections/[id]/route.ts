import { docs } from "@/server/docs";
import { currentUser } from "@/server/session";
import { clean, type Collection } from "@/server/community";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const c = await docs().get<Collection>("collections", id);
  if (!c) return Response.json({ error: "No collection with that link." }, { status: 404 });
  return Response.json(c);
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const u = await currentUser();
  const c = await docs().get<Collection>("collections", id);
  if (!c) return Response.json({ error: "No collection with that link." }, { status: 404 });
  if (!u || u.id !== c.ownerId) return Response.json({ error: "Only the owner can change this collection." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { add?: string; remove?: string; title?: string };
  const next = await docs().update<Collection>("collections", id, (cur) => {
    if (!cur) return cur;
    const out = { ...cur };
    if (b.add) {
      const w = clean(b.add, 40);
      if (!out.worldIds.includes(w)) out.worldIds = [...out.worldIds, w].slice(0, 200);
    }
    if (b.remove) out.worldIds = out.worldIds.filter((x) => x !== b.remove);
    if (typeof b.title === "string" && clean(b.title, 80).length >= 2) out.title = clean(b.title, 80);
    return out;
  });
  return Response.json(next);
}
