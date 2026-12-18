import { isHidden } from "@/server/visibility";
import { rateLimit } from "@/server/limits";
import { docs, newId } from "@/server/docs";
import { currentUser, isAdmin } from "@/server/session";
import { clean, type Note } from "@/server/community";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const u = await currentUser();
  if (!isAdmin(u) && (await isHidden(id))) return Response.json({ notes: [] });
  const notes = (await docs().list<Note>("notes", { worldId: id }, 1000)).filter((n) => !n.hidden || isAdmin(u)).sort((a, b) => a.progress - b.progress);
  return Response.json({ notes });
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const limited = rateLimit(req, "notes", 20, 60_000);
  if (limited) return limited;
  const { id } = await ctx.params;
  const u = await currentUser();
  if (!u) return Response.json({ error: "Sign in to leave a note." }, { status: 401 });
  if (await isHidden(id)) return Response.json({ error: "This world is not available." }, { status: 404 });
  const b = (await req.json().catch(() => ({}))) as { text?: string; progress?: number; moment?: string };
  const text = clean(b.text, 600);
  if (text.length < 2) return Response.json({ error: "Write a note first." }, { status: 400 });
  const recent = (await docs().list<Note>("notes", { userId: u.id }, 1000)).filter((n) => Date.now() - Date.parse(n.at) < 60000);
  if (recent.length >= 5) return Response.json({ error: "That is a lot of notes in a minute. Wait a moment." }, { status: 429 });
  const note: Note = { id: newId(), worldId: clean(id, 60), userId: u.id, userName: u.name, progress: Math.min(1, Math.max(0, Number(b.progress ?? 0))), moment: clean(b.moment, 40), text, at: new Date().toISOString(), hidden: false };
  await docs().put("notes", note);
  return Response.json(note);
}
