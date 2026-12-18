export type FormatKind = "number" | "money" | "percent" | "duration" | "count";

const MONEY_UNITS = new Set(["₹", "$", "€", "£", "¥", "rs", "inr", "usd", "eur", "gbp", "jpy"]);

const SYMBOL: Record<string, string> = { rs: "₹", inr: "₹", usd: "$", eur: "€", gbp: "£", jpy: "¥" };

export function moneyParts(unit?: string): { sym: string; rest: string } | null {
  if (!unit) return null;
  const m = unit.trim().match(/^(₹|\$|€|£|¥|rs\.?|inr|usd|eur|gbp|jpy)(?![a-z])\s*(?:(\/|per\b)\s*(.*))?$/i);
  if (!m) return null;
  const key = m[1].toLowerCase().replace(/\.$/, "");
  const sym = SYMBOL[key] ?? m[1];
  const per = m[3]?.trim();
  if (m[2] && !per) return null;
  return { sym, rest: per ? `/${per}` : "" };
}

export function isMoneyUnit(unit?: string): boolean {
  return !!unit && (MONEY_UNITS.has(unit.trim().toLowerCase()) || moneyParts(unit) !== null);
}

function indianGrouping(n: number, digits: number): string {
  return n.toLocaleString("en-IN", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

export function compact(n: number, unit?: string): string {
  const abs = Math.abs(n);
  if (unit === "₹") {
    if (abs >= 1e7) return `${(n / 1e7).toFixed(abs >= 1e10 ? 0 : 2)} Cr`;
    if (abs >= 1e5) return `${(n / 1e5).toFixed(2)} L`;
    return indianGrouping(Math.round(n), 0);
  }
  if (abs >= 1e12) return `${(n / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (abs >= 1e4) return `${(n / 1e3).toFixed(1)}k`;
  return trim(n, abs < 1 ? 3 : abs < 100 ? 2 : 0);
}

export function trim(n: number, digits: number): string {
  const s = n.toFixed(digits);
  return digits > 0 ? s.replace(/\.?0+$/, "") || "0" : s;
}

export function formatValue(value: number | null | undefined, opts: { format?: FormatKind; unit?: string; digits?: number } = {}): { text: string; unit: string } {
  if (value === null || value === undefined || !Number.isFinite(value)) return { text: "—", unit: opts.unit ?? "" };
  const unit = opts.unit ?? "";
  const kind = opts.format ?? (isMoneyUnit(unit) ? "money" : "number");
  if (kind === "money") {
    const parts = moneyParts(unit);
    const sym = parts?.sym ?? (unit && unit.length <= 2 ? unit : "");
    const body = compact(value, sym || unit);
    return { text: `${value < 0 ? "−" : ""}${sym}${body.replace(/^-/, "")}${parts?.rest ?? ""}`, unit: parts || sym ? "" : unit };
  }
  if (kind === "percent") return { text: trim(value * (Math.abs(value) <= 1.5 ? 100 : 1), opts.digits ?? 1), unit: "%" };
  if (kind === "count") return { text: Math.round(value).toLocaleString("en-IN"), unit };
  if (kind === "duration") return { text: trim(value, opts.digits ?? 2), unit: unit || "s" };
  if (opts.digits !== undefined) return { text: trim(value, opts.digits).replace(/^-/, "−"), unit };
  return { text: compact(value).replace(/^-/, "−"), unit };
}
