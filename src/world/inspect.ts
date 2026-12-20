import { prettyName } from "@/lib/state";

export const ENGINE_COMPONENTS = ["Model", "Motion", "Agents", "Game", "Decision", "Conversation", "Sandbox"] as const;

export interface Statement {
  name: string;
  value: string;
}

export function statementsOf(program: string): Statement[] {
  const out: Statement[] = [];
  for (const line of program.split("\n")) {
    const i = line.indexOf("=");
    if (i <= 0) continue;
    const name = line.slice(0, i).trim();
    if (/^\$?[A-Za-z_][A-Za-z0-9_]*$/.test(name)) out.push({ name, value: line.slice(i + 1).trim() });
  }
  return out;
}

export interface ProgramStats {
  statements: number;
  lines: number;
  components: { name: string; count: number }[];
  engines: number;
  controls: number;
  state: number;
  sourced: number;
  estimated: number;
  derived: number;
}

const CONTROLS = new Set(["Slider", "Toggle", "Choice"]);

export function programStats(program: string): ProgramStats {
  const stmts = statementsOf(program);
  const counts = new Map<string, number>();
  for (const s of stmts) {
    for (const m of stripStrings(s.value).matchAll(/(?<![@\w$])([A-Z][A-Za-z]*)\(/g)) counts.set(m[1], (counts.get(m[1]) ?? 0) + 1);
  }
  const tally = (re: RegExp) => (program.match(re) ?? []).length;
  const get = (n: string) => counts.get(n) ?? 0;
  return {
    statements: stmts.length,
    lines: program.split("\n").filter((l) => l.trim()).length,
    components: [...counts.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    engines: ENGINE_COMPONENTS.reduce((n, c) => n + get(c), 0),
    controls: [...CONTROLS].reduce((n, c) => n + get(c), 0),
    state: stmts.filter((s) => s.name.startsWith("$")).length,
    sourced: tally(/\bSourced\(/g),
    estimated: tally(/\bEstimated\(/g),
    derived: tally(/\bDerived\(/g),
  };
}

const NUM = /-?\d+(?:\.\d+)?/g;
const LITERAL = /^(?:-?\d+(?:\.\d+)?|"(?:[^"\\]|\\.)*"|true|false)$/;

function labelOf(s: Statement): string {
  const str = /^[A-Z][A-Za-z]*\(\s*"((?:[^"\\]|\\.)*)"/.exec(s.value);
  if (str && str[1].length <= 64) return str[1];
  const n = prettyName(s.name);
  return n.charAt(0).toUpperCase() + n.slice(1);
}

function show(v: string): string {
  if (/^"/.test(v)) return v.slice(1, -1);
  const n = Number(v);
  if (Number.isFinite(n) && /^-?\d/.test(v)) return n.toLocaleString("en-IN", { maximumFractionDigits: 4 });
  return v;
}

function stripStrings(v: string): string {
  return v.replace(/"(?:[^"\\]|\\.)*"/g, '""');
}

const STR = /"((?:[^"\\]|\\.)*)"/g;

function stringsOf(v: string): string[] {
  return [...v.matchAll(STR)].map((m) => m[1]);
}

function wiringOnly(a: string, b: string): boolean {
  const bare = (v: string) => stripStrings(v).replace(/(?<![\w$@])[a-z_][\w]*(?!\s*\()/g, "").replace(/[\s,]/g, "");
  return bare(a) === bare(b) && stringsOf(a).join("\u0000") === stringsOf(b).join("\u0000");
}

function clip(s: string, n = 70): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

const MODEL_PARTS = new Set(["Variable", "Stock", "Flow", "Lookup", "Event", "Body", "Spring", "Player", "Option", "Criterion", "AgentState", "Move"]);
const VIEW_PARTS: Record<string, string> = { Readout: "readout", Chart: "chart", Status: "verdict", Ranking: "ranking", Spread: "spread", Causes: "cause map", Ledger: "ledger" };
const CONTROL_PARTS = new Set(["Slider", "Toggle", "Choice"]);
const EXPLAIN_PARTS = new Set(["RealityCheck", "Explain", "Assumption", "Source", "Challenge"]);

function kindOf(s: Statement): string {
  return /^([A-Z][A-Za-z]*)\(/.exec(s.value)?.[1] ?? "";
}

function noteOf(v: string): string | null {
  const m = /\b(?:Derived|Estimated|Sourced)\(\s*"((?:[^"\\]|\\.)*)"/.exec(v);
  return m ? m[1] : null;
}

function controlFor(program: Statement[], state: string): { kind: string; label: string } | null {
  const esc = state.replace(/\$/g, "\\$");
  const re = new RegExp(`(Slider|Toggle|Choice)\\(\\s*"((?:[^"\\\\]|\\\\.)*)"\\s*,\\s*${esc}(?![\\w])`);
  for (const s of program) {
    const m = re.exec(s.value);
    if (m) return { kind: m[1], label: m[2] };
  }
  return null;
}

function valueWord(v: string): string {
  if (v === "true") return "on";
  if (v === "false") return "off";
  return show(v);
}

function describe(old: Statement, s: Statement, all: Statement[]): string | null {
  const label = (s.name.startsWith("$") ? controlFor(all, s.name)?.label : null) ?? labelOf(s);
  const kind = kindOf(s);
  if (LITERAL.test(old.value) && LITERAL.test(s.value)) return `${label}: ${valueWord(old.value)} → ${valueWord(s.value)}`;
  if (wiringOnly(old.value, s.value)) return null;
  if (kind === "World" || kind === "Group") return null;
  if (EXPLAIN_PARTS.has(kind)) return kind === "RealityCheck" ? "Reality Check updated" : kind === "Challenge" ? "New prediction question" : `Explanation rewritten: ${label}`;
  if ((ENGINE_COMPONENTS as readonly string[]).includes(kind)) return "Engine settings updated";
  const oldShape = stripStrings(old.value).replace(NUM, "#");
  const newShape = stripStrings(s.value).replace(NUM, "#");
  const os = stringsOf(old.value);
  const ns = stringsOf(s.value);
  if (oldShape === newShape && os.join("\u0000") === ns.join("\u0000")) {
    const on = stripStrings(old.value).match(NUM) ?? [];
    const nn = stripStrings(s.value).match(NUM) ?? [];
    const pairs = on.map((x, i) => [x, nn[i]] as const).filter(([x, y]) => x !== y);
    if (pairs.length && pairs.length <= 2) return `${label}: ${pairs.map(([x, y]) => `${show(x)} → ${show(y)}`).join(", ")}`;
  }
  const note = noteOf(s.value);
  if (note && note !== noteOf(old.value)) return `${label}: ${clip(note)}`;
  const formula = ns.find((x) => /\[[^\]]+\]/.test(x) && !os.includes(x) && x.length < 90);
  if (formula) return `${label}: now ${clip(formula)}`;
  if (VIEW_PARTS[kind]) return `${label}: ${VIEW_PARTS[kind]} updated`;
  return `${label}: rules rewritten`;
}

function describeNew(s: Statement, all: Statement[]): { line: string; rank: number } | null {
  if (s.name.startsWith("$")) {
    const c = controlFor(all, s.name);
    if (c) return { line: `New control: ${c.label}${c.kind === "Toggle" ? ` (${valueWord(s.value)})` : c.kind === "Choice" ? ` (${show(s.value)})` : ` (${show(s.value)})`}`, rank: 1 };
    return null;
  }
  const kind = kindOf(s);
  const label = labelOf(s);
  if (CONTROL_PARTS.has(kind) || kind === "Group" || kind === "World") return null;
  if (kind === "Event") return { line: `New event: ${label}`, rank: 2 };
  if (MODEL_PARTS.has(kind)) {
    const note = noteOf(s.value);
    return { line: `New in the model: ${label}${note ? ` (${clip(note, 50)})` : ""}`, rank: 2 };
  }
  if (VIEW_PARTS[kind]) return { line: `New ${VIEW_PARTS[kind]}: ${label}`, rank: 3 };
  if (kind === "Suggest") return { line: `New thing to try: ${label}`, rank: 4 };
  if (EXPLAIN_PARTS.has(kind)) return { line: kind === "RealityCheck" ? "Reality Check updated" : `New note: ${label}`, rank: 4 };
  return { line: `New: ${label}`, rank: 3 };
}

export function changeLines(before: string, after: string, limit = 6): string[] {
  const a = new Map(statementsOf(before).map((s) => [s.name, s]));
  const b = statementsOf(after);
  const bNames = new Set(b.map((s) => s.name));
  const ranked: { line: string; rank: number }[] = [];
  for (const s of b) {
    const old = a.get(s.name);
    if (!old) {
      const d = describeNew(s, b);
      if (d) ranked.push(d);
      continue;
    }
    if (old.value === s.value) continue;
    const line = describe(old, s, b);
    if (!line) continue;
    ranked.push({ line, rank: s.name.startsWith("$") || / → /.test(line) ? 0 : /^(Reality Check|Explanation|Engine settings)/.test(line) ? 5 : 2 });
  }
  for (const name of a.keys()) if (!bNames.has(name)) ranked.push({ line: `Removed: ${labelOf(a.get(name)!)}`, rank: 4 });
  const lines = [...new Set(ranked.sort((x, y) => x.rank - y.rank).map((r) => r.line))];
  if (lines.length > limit) return [...lines.slice(0, limit - 1), `and ${lines.length - limit + 1} more`];
  return lines;
}
