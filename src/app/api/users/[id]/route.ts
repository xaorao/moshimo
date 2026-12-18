import { hiddenIds } from "@/server/visibility";
import { docs } from "@/server/docs";
import { currentUser, publicUser, type User } from "@/server/session";
import { worldStore } from "@/server/store";
import type { Collection } from "@/server/community";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const u = await docs().get<User>("users", id);
  if (!u) return Response.json({ error: "No one with that link." }, { status: 404 });
  const me = await currentUser();
  const self = me?.id === u.id;
  const hidden = await hiddenIds();
  const worlds = (await worldStore().listByOwner(u.id, 200)).filter((w) => self || (w.published && !hidden.has(w.id))).map(({ program: _p, state: _s, ...w }) => (void _p, void _s, w));
  const collections = await docs().list<Collection>("collections", { ownerId: u.id });
  return Response.json({ user: publicUser(u), self, worlds, collections });
}
