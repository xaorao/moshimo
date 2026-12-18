import { COMPONENT_GROUPS } from "./schema";

const group = (name: string) => new Set(COMPONENT_GROUPS.find((g) => g.name === name)?.components ?? []);
const ENGINES = new Set([...group("Engines"), "Agents", "AgentState"]);
const PARTS = new Set([...group("Model parts"), ...group("Motion parts"), ...group("Game and decision parts")]);

const STATEMENT = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([A-Za-z_][A-Za-z0-9_]*)?/;

interface Def {
  line: number;
  type: string;
}

function rename(line: string, from: string, to: string): string {
  let out = "";
  let quote: string | null = null;
  let i = 0;
  while (i < line.length) {
    const c = line[i];
    if (quote) {
      out += c;
      if (c === "\\") {
        out += line[i + 1] ?? "";
        i += 2;
        continue;
      }
      if (c === quote) quote = null;
      i++;
      continue;
    }
    if (c === '"' || c === "'") {
      quote = c;
      out += c;
      i++;
      continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i;
      while (j < line.length && /[A-Za-z0-9_$]/.test(line[j])) j++;
      const word = line.slice(i, j);
      out += word === from && line[i - 1] !== "." ? to : word;
      i = j;
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

function freshName(base: string, taken: Set<string>): string {
  for (let n = 2; ; n++) {
    const name = `${base}${n}`;
    if (!taken.has(name)) return name;
  }
}

export function dedupeStatements(program: string): { program: string; renamed: string[]; unresolved: string[] } {
  const lines = program.split("\n");
  const defs = new Map<string, Def[]>();
  const typeOfLine: string[] = [];
  lines.forEach((l, i) => {
    const m = l.match(STATEMENT);
    typeOfLine[i] = m?.[2] ?? "";
    if (!m || m[1].startsWith("$")) return;
    const list = defs.get(m[1]) ?? [];
    list.push({ line: i, type: m[2] ?? "" });
    defs.set(m[1], list);
  });
  const taken = new Set(defs.keys());
  const renamed: string[] = [];
  const unresolved: string[] = [];
  for (const [id, list] of defs) {
    if (list.length < 2) continue;
    const parts = list.filter((d) => PARTS.has(d.type));
    const others = list.filter((d) => !PARTS.has(d.type));
    if (parts.length !== 1 || others.length !== 1) {
      unresolved.push(id);
      continue;
    }
    const partName = freshName(id, taken);
    taken.add(partName);
    const part = parts[0];
    lines[part.line] = lines[part.line].replace(STATEMENT, (whole, name: string) => whole.replace(name, partName));
    lines.forEach((l, i) => {
      if (i === part.line || i === others[0].line) return;
      if (ENGINES.has(typeOfLine[i])) lines[i] = rename(l, id, partName);
    });
    renamed.push(`${id} → ${partName}`);
  }
  return { program: lines.join("\n"), renamed, unresolved };
}

const MODEL_PARTS = group("Model parts");

function listEnd(line: string, open: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = open; i < line.length; i++) {
    const c = line[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === "[") depth++;
    else if (c === "]" && --depth === 0) return i;
  }
  return -1;
}

function partsListOf(line: string): { start: number; end: number; ids: string[] } | null {
  const open = line.indexOf("[");
  if (open < 0) return null;
  const end = listEnd(line, open);
  if (end < 0) return null;
  const ids = line.slice(open + 1, end).split(",").map((s) => s.trim()).filter(Boolean);
  return { start: open, end, ids };
}

function stringsIn(line: string): string[] {
  return [...line.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);
}

export function adoptOrphanParts(program: string): { program: string; adopted: string[] } {
  const lines = program.split("\n");
  const defs = new Map<string, { line: number; type: string }>();
  lines.forEach((l, i) => {
    const m = l.match(STATEMENT);
    if (m && !m[1].startsWith("$")) defs.set(m[1], { line: i, type: m[2] ?? "" });
  });
  const models = [...defs.entries()].filter(([, d]) => d.type === "Model").map(([id, d]) => ({ id, line: d.line }));
  if (!models.length) return { program, adopted: [] };
  const referenced = new Set<string>();
  lines.forEach((l) => {
    const body = l.replace(STATEMENT, "").replace(/"((?:[^"\\]|\\.)*)"/g, "");
    for (const w of body.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? []) referenced.add(w);
  });
  const nameOf = (id: string) => stringsIn(lines[defs.get(id)!.line])[0] ?? "";
  const membersOf = (m: { line: number }) => partsListOf(lines[m.line])?.ids ?? [];
  const adopted: string[] = [];
  for (const [id, d] of defs) {
    if (!MODEL_PARTS.has(d.type) || referenced.has(id)) continue;
    const mentions = new Set(stringsIn(lines[d.line]).flatMap((s) => [s, ...[...s.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1])]));
    const home = models.length === 1
      ? models[0]
      : models.find((m) => membersOf(m).some((p) => defs.has(p) && mentions.has(nameOf(p))));
    if (!home) continue;
    const list = partsListOf(lines[home.line]);
    if (!list) continue;
    const line = lines[home.line];
    const inner = line.slice(list.start + 1, list.end).trimEnd();
    lines[home.line] = `${line.slice(0, list.start + 1)}${inner}${inner ? ", " : ""}${id}${line.slice(list.end)}`;
    adopted.push(`${id} → ${home.id}`);
  }
  return { program: lines.join("\n"), adopted };
}
