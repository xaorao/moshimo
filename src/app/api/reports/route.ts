import { rateLimit } from "@/server/limits";
import { docs, newId } from "@/server/docs";
import { currentUser } from "@/server/session";
import { clean, type Report } from "@/server/community";

export async function POST(req: Request) {
  const limited = rateLimit(req, "report", 10, 60_000);
  if (limited) return limited;
  const u = await currentUser();
  const b = (await req.json().catch(() => ({}))) as { targetKind?: string; targetId?: string; worldId?: string; reason?: string };
  if (b.targetKind !== "world" && b.targetKind !== "note") return Response.json({ error: "Unknown report." }, { status: 400 });
  const reason = clean(b.reason, 400);
  if (reason.length < 3) return Response.json({ error: "Say briefly what is wrong." }, { status: 400 });
  const r: Report = { id: newId(), targetKind: b.targetKind, targetId: clean(b.targetId, 60), worldId: clean(b.worldId, 60), reason, userId: u?.id ?? null, at: new Date().toISOString(), status: "open" };
  await docs().put("reports", r);
  return Response.json({ ok: true });
}
