import { NextResponse, type NextRequest } from "next/server";

const AI_ROUTES = ["/api/generate", "/api/understand", "/api/whatif", "/api/explain", "/api/rehearse", "/api/roles", "/api/ask-role", "/api/ai/test"];

export function proxy(request: NextRequest) {
  if (process.env.MOSHIMO_READ_ONLY !== "1") return NextResponse.next();
  if (request.method === "GET" || request.method === "HEAD" || request.method === "OPTIONS") return NextResponse.next();
  if (AI_ROUTES.includes(request.nextUrl.pathname)) return NextResponse.next();
  if (request.nextUrl.pathname === "/api/predictions") return NextResponse.json({ kept: false, reason: "This public demo scores your guess in the page but does not keep it." }, { status: 202 });
  return NextResponse.json(
    { error: "This public demo does not keep saved worlds, accounts or classes. Moshimo is open source: clone it from GitHub to run your own copy with saving." },
    { status: 503 },
  );
}

export const config = {
  matcher: "/api/:path*",
};
