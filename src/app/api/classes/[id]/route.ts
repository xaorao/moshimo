import { isHidden } from "@/server/visibility";
import { docs } from "@/server/docs";
import { currentUser, type User } from "@/server/session";
import { clean, type Classroom, type Prediction } from "@/server/community";
import { worldStore } from "@/server/store";
import { flagshipBySlug } from "@/worlds/flagships";

async function worldTitle(id: string): Promise<string> {
  const f = flagshipBySlug(id);
  if (f) return f.title;
  if (await isHidden(id)) return "Removed after a report";
  return (await worldStore().get(id))?.title ?? "Missing world";
}

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const u = await currentUser();
  const c = await docs().get<Classroom>("classes", id);
  if (!c) return Response.json({ error: "No class with that link." }, { status: 404 });
  const teacher = !!u && u.id === c.ownerId;
  const member = !!u && c.memberIds.includes(u.id);
  if (!teacher && !member) return Response.json({ error: "Join this class with its code first." }, { status: 403 });
  const worlds = await Promise.all(c.worldIds.map(async (w) => ({ id: w, title: await worldTitle(w), href: flagshipBySlug(w) ? `/f/${w}` : `/w/${w}` })));
  const preds = await docs().list<Prediction>("predictions", { classId: c.id }, 5000);
  const visible = teacher ? preds : preds.filter((p) => p.userId === u!.id);
  const members = teacher ? await Promise.all(c.memberIds.map(async (m) => ({ id: m, name: (await docs().get<User>("users", m))?.name ?? "Student" }))) : [];
  return Response.json({ id: c.id, name: c.name, code: teacher ? c.code : undefined, teacher, worlds, members, predictions: visible });
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const u = await currentUser();
  const c = await docs().get<Classroom>("classes", id);
  if (!c) return Response.json({ error: "No class with that link." }, { status: 404 });
  if (!u || u.id !== c.ownerId) return Response.json({ error: "Only the teacher can change this class." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { addWorld?: string; removeWorld?: string };
  let add: string | null = null;
  if (b.addWorld) {
    const raw = clean(b.addWorld, 300);
    const m = raw.match(/\/(?:w|f|embed)\/([A-Za-z0-9_-]+)/);
    const w = m ? m[1] : raw;
    const exists = flagshipBySlug(w) || (await worldStore().get(w));
    if (!exists) return Response.json({ error: "That world link was not found." }, { status: 404 });
    add = w;
  }
  await docs().update<Classroom>("classes", c.id, (cur) => {
    if (!cur) return cur;
    let ids = cur.worldIds;
    if (add && !ids.includes(add)) ids = [...ids, add].slice(0, 100);
    if (b.removeWorld) ids = ids.filter((x) => x !== b.removeWorld);
    return { ...cur, worldIds: ids };
  });
  return Response.json({ ok: true });
}
