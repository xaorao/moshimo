import { isHidden } from "@/server/visibility";
import { worldStore } from "@/server/store";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (await isHidden(id)) return Response.json({ error: "No world with that link." }, { status: 404 });
  const v = await worldStore().versions(id);
  if (v === null) return Response.json({ error: "No world with that link." }, { status: 404 });
  return Response.json({ versions: v });
}
