import { docs } from "@/server/docs";
import { currentUser, isAdmin } from "@/server/session";

interface Metric {
  id: string;
  kind: string;
  at: string;
  outcome: string;
  firstTokenMs: number | null;
  totalMs: number;
  repairs: number;
  [k: string]: unknown;
}

const pct = (xs: number[], q: number) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};

export async function GET() {
  const u = await currentUser();
  if (!isAdmin(u)) return Response.json({ error: "Admins only." }, { status: 403 });
  const ms = (await docs().list<Metric>("metrics", { kind: "generate" }, 5000)).sort((a, b) => b.at.localeCompare(a.at));
  const outcomes: Record<string, number> = {};
  for (const m of ms) outcomes[m.outcome] = (outcomes[m.outcome] ?? 0) + 1;
  const ft = ms.map((m) => m.firstTokenMs).filter((x): x is number => typeof x === "number");
  const tt = ms.filter((m) => m.outcome === "ok").map((m) => m.totalMs);
  const built = ms.filter((m) => m.outcome === "ok" || m.outcome === "invalid");
  return Response.json({
    count: ms.length,
    outcomes,
    validatorPassRate: built.length ? ms.filter((m) => m.outcome === "ok").length / built.length : null,
    firstTokenMs: { p50: pct(ft, 0.5), p90: pct(ft, 0.9) },
    totalMs: { p50: pct(tt, 0.5), p90: pct(tt, 0.9) },
    repairedShare: built.length ? built.filter((m) => m.repairs > 0).length / built.length : null,
  });
}
