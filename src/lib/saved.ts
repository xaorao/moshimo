import { announceBrowserChange } from "./browser";

export interface SavedWorld {
  id: string;
  title: string;
  mode: string;
  editKey?: string;
  savedAt: string;
}

const KEY = "moshimo:worlds";

export function listSaved(): SavedWorld[] {
  if (typeof window === "undefined") return [];
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]") as SavedWorld[];
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function remember(w: SavedWorld) {
  const all = listSaved().filter((x) => x.id !== w.id);
  all.unshift(w);
  localStorage.setItem(KEY, JSON.stringify(all.slice(0, 200)));
  announceBrowserChange();
}

export function editKeyFor(id: string): string | undefined {
  return listSaved().find((w) => w.id === id)?.editKey;
}

export function forget(id: string) {
  localStorage.setItem(KEY, JSON.stringify(listSaved().filter((w) => w.id !== id)));
  announceBrowserChange();
}

export interface LocalWorld {
  id: string;
  title: string;
  program: string;
  state: Record<string, unknown>;
  at: string;
}

export function keepLocal(w: LocalWorld) {
  try {
    localStorage.setItem(`moshimo:world:${w.id}`, JSON.stringify(w));
  } catch {
    return;
  }
}

export function readLocal(id: string): LocalWorld | null {
  try {
    const v = localStorage.getItem(`moshimo:world:${id}`);
    return v ? (JSON.parse(v) as LocalWorld) : null;
  } catch {
    return null;
  }
}
