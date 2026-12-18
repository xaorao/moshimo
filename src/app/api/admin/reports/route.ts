import { docs } from "@/server/docs";
import { currentUser, isAdmin } from "@/server/session";
import type { Note, Report } from "@/server/community";
import { worldStore } from "@/server/store";

export async function GET() {
  const u = await currentUser();
  if (!isAdmin(u)) return Response.json({ error: "Admins only." }, { status: 403 });
  const reports = (await docs().list<Report>("reports")).sort((a, b) => b.at.localeCompare(a.at));
  return Response.json({ reports });
}

export async function POST(req: Request) {
  const u = await currentUser();
  if (!isAdmin(u)) return Response.json({ error: "Admins only." }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { id?: string; action?: "hide" | "keep" };
  const r = b.id ? await docs().get<Report>("reports", b.id) : null;
  if (!r) return Response.json({ error: "No such report." }, { status: 404 });
  if (b.action === "hide") {
    if (r.targetKind === "note") {
      await docs().update<Note>("notes", r.targetId, (n) => (n ? { ...n, hidden: true } : null));
    } else {
      const w = await worldStore().get(r.targetId);
      if (w) await docs().put("hiddenworlds", { id: w.id, at: new Date().toISOString() });
    }
    r.status = "hidden";
  } else r.status = "kept";
  await docs().put("reports", r);
  return Response.json(r);
}
