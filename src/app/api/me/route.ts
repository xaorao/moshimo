import { currentUser, isAdmin, publicUser } from "@/server/session";

export async function GET() {
  const u = await currentUser();
  return Response.json({ user: u ? { ...publicUser(u), admin: isAdmin(u) } : null });
}
