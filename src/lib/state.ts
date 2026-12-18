export function bindings(raw: Record<string, unknown> | null | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!raw) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (!k.startsWith("$")) continue;
    out[k] = v && typeof v === "object" && "value" in (v as object) ? (v as { value: unknown }).value : v;
  }
  return out;
}

export function diffBindings(a: Record<string, unknown>, b: Record<string, unknown>): { name: string; from: unknown; to: unknown }[] {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  const out: { name: string; from: unknown; to: unknown }[] = [];
  for (const k of keys) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out.push({ name: k, from: a[k], to: b[k] });
  return out;
}

export function prettyName(name: string): string {
  return name.replace(/^\$/, "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
}

export function prettyValue(v: unknown): string {
  if (typeof v === "number") return Number.isInteger(v) ? v.toLocaleString("en-IN") : String(Math.round(v * 1000) / 1000);
  if (typeof v === "boolean") return v ? "on" : "off";
  return String(v ?? "—");
}
