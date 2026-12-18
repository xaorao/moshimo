import { flagshipBySlug } from "@/worlds/flagships";
import { rateLimit, stateTooLarge } from "@/server/limits";
import { worldStore } from "@/server/store";
import { isHidden } from "@/server/visibility";
import { programHash, scorePrediction } from "@/server/score";
import { docs, newId } from "@/server/docs";
import { currentUser } from "@/server/session";
import { clean, type Classroom, type Prediction } from "@/server/community";

export async function POST(req: Request) {
  const limited = rateLimit(req, "pred", 60, 60_000);
  if (limited) return limited;
  const u = await currentUser();
  if (!u) return Response.json({ saved: false, reason: "signed-out" });
  const b = (await req.json().catch(() => ({}))) as { worldId?: string; key?: string; guess?: number; state?: Record<string, unknown>; programHash?: string; branched?: boolean };
  const worldId = clean(b.worldId, 60);
  if (!worldId || typeof b.guess !== "number" || !Number.isFinite(b.guess)) return Response.json({ error: "Missing the world or the guess." }, { status: 400 });
  if (stateTooLarge(b.state)) return Response.json({ error: "These settings are too large." }, { status: 413 });
  const classes = (await docs().list<Classroom>("classes")).filter((c) => c.memberIds.includes(u.id) && c.worldIds.includes(worldId));
  if (!classes.length) return Response.json({ saved: false, classes: [] });
  const flagship = flagshipBySlug(worldId);
  const world = flagship ? { program: flagship.program } : await worldStore().get(worldId);
  if (!world || (!flagship && (await isHidden(worldId)))) return Response.json({ error: "This world is not available." }, { status: 404 });
  const key = clean(b.key, 200);
  const sameWorld = typeof b.programHash === "string" && b.programHash === programHash(world.program);
  const scored = sameWorld && !b.branched ? scorePrediction(world.program, b.state && typeof b.state === "object" ? b.state : {}, key, b.guess) : null;
  if (sameWorld && !b.branched && !scored) return Response.json({ error: "That question is not in this world." }, { status: 400 });
  const status = scored ? "checked" : !sameWorld ? "world-changed" : "branched";
  for (const c of classes) {
    const p: Prediction = { id: newId(), classId: c.id, userId: u.id, userName: u.name, worldId, key, question: scored?.question ?? key, guess: b.guess, actual: scored?.actual ?? null, correct: scored?.correct ?? null, status, at: new Date().toISOString() };
    await docs().put("predictions", p);
  }
  return Response.json({ saved: classes.length > 0, classes: classes.map((c) => c.name) });
}
