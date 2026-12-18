import { isHidden } from "@/server/visibility";
import { LIMITS, rateLimit, stateTooLarge } from "@/server/limits";
import { worldStore } from "@/server/store";
import { validateProgram } from "@/world/validate";
import { currentUser } from "@/server/session";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const r = await worldStore().get(id);
  if (!r || ((await isHidden(id)) && (await currentUser())?.id !== r.ownerId)) return Response.json({ error: "No world with that link." }, { status: 404 });
  const { ownerId: _o, ...rest } = r;
  void _o;
  return Response.json(rest);
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const limited = rateLimit(req, "save", 30, 60_000);
  if (limited) return limited;
  const key = req.headers.get("x-edit-key") ?? "";
  const b = (await req.json().catch(() => ({}))) as { title?: string; program?: string; state?: Record<string, unknown>; published?: boolean };
  if (typeof b.program === "string" && b.program.length > LIMITS.programChars) return Response.json({ error: "This world is too large to save." }, { status: 413 });
  if (b.state !== undefined && stateTooLarge(b.state)) return Response.json({ error: "These settings are too large to save." }, { status: 413 });
  if (b.program !== undefined) {
    const report = validateProgram(String(b.program));
    if (!report.ok) return Response.json({ error: "This version has errors and cannot be saved.", issues: report.issues.filter((i) => i.severity === "error").slice(0, 5) }, { status: 422 });
  }
  const patch: Record<string, unknown> = {};
  if (typeof b.title === "string") patch.title = b.title.slice(0, 140);
  if (typeof b.program === "string") patch.program = b.program;
  if (b.state && typeof b.state === "object") patch.state = b.state;
  if (typeof b.published === "boolean") patch.published = b.published;
  const user = await currentUser();
  const r = await worldStore().update(id, { editKey: key || undefined, userId: user?.id }, patch);
  if (r === null) return Response.json({ error: "No world with that link." }, { status: 404 });
  if (r === "forbidden") return Response.json({ error: "Only the person who saved this world can change it. Remix it to make your own copy." }, { status: 403 });
  const { ownerId: _owner, ...out } = r;
  void _owner;
  return Response.json(out);
}
