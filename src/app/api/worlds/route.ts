import { hiddenIds } from "@/server/visibility";
import crypto from "node:crypto";
import { clientIp, rateLimit, stateTooLarge } from "@/server/limits";
import { docs } from "@/server/docs";
import { worldStore } from "@/server/store";
import { validateProgram } from "@/world/validate";
import { currentUser } from "@/server/session";

const MAX = 200_000;

export async function POST(req: Request) {
  const limited = rateLimit(req, "save", 30, 60_000);
  if (limited) return limited;
  const b = (await req.json().catch(() => ({}))) as { title?: string; prompt?: string; mode?: string; program?: string; state?: Record<string, unknown>; parentId?: string | null; published?: boolean };
  const program = String(b.program ?? "");
  if (!program.trim()) return Response.json({ error: "Nothing to save." }, { status: 400 });
  if (program.length > MAX) return Response.json({ error: "This world is too large to save." }, { status: 413 });
  if (stateTooLarge(b.state)) return Response.json({ error: "These settings are too large to save." }, { status: 413 });
  const report = validateProgram(program);
  if (!report.ok) return Response.json({ error: "This world has errors and cannot be saved yet.", issues: report.issues.filter((i) => i.severity === "error").slice(0, 5) }, { status: 422 });
  const store = worldStore();
  const user = await currentUser();
  const { record, editKey } = await store.create({
    ownerId: user?.id ?? null,
    title: String(b.title ?? "Untitled world").slice(0, 140),
    prompt: String(b.prompt ?? "").slice(0, 4000),
    mode: ["understand", "experiment", "rehearse"].includes(String(b.mode)) ? String(b.mode) : "understand",
    program,
    state: b.state && typeof b.state === "object" ? b.state : {},
    parentId: b.parentId ? String(b.parentId) : null,
    published: b.published === true,
  });
  if (record.parentId) {
    const parent = await store.get(record.parentId);
    const who = user?.id ?? crypto.createHash("sha256").update(clientIp(req)).digest("hex").slice(0, 16);
    const mark = `${record.parentId}-${who}`.replace(/[^A-Za-z0-9_-]/g, "");
    if (parent && parent.ownerId !== user?.id && !(await docs().get("remixmarks", mark))) {
      await docs().put("remixmarks", { id: mark, at: new Date().toISOString() });
      await store.bump(record.parentId, "remixes");
    }
  }
  return Response.json({ id: record.id, editKey });
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = url.searchParams.get("q") ?? undefined;
  const limit = Math.min(60, Math.max(1, Number(url.searchParams.get("limit") ?? 24)));
  const hidden = await hiddenIds();
  const list = (await worldStore().listPublic(limit + 20, q)).filter((w) => !hidden.has(w.id)).slice(0, limit);
  return Response.json({ worlds: list.map(({ program: _p, state: _s, ...rest }) => (void _p, void _s, rest)) });
}
