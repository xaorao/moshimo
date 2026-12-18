import { promises as fs } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { withLock } from "./lock";

export interface Doc {
  id: string;
  [k: string]: unknown;
}

export interface DocStore {
  update<T extends Doc>(kind: string, id: string, fn: (cur: T | null) => T | null | Promise<T | null>): Promise<T | null>;
  get<T extends Doc>(kind: string, id: string): Promise<T | null>;
  put<T extends Doc>(kind: string, doc: T): Promise<T>;
  del(kind: string, id: string): Promise<void>;
  list<T extends Doc>(kind: string, where?: Record<string, unknown>, limit?: number): Promise<T[]>;
}

const SAFE = /^[A-Za-z0-9_-]{1,128}$/;

export function newId(bytes = 8): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

class FileDocs implements DocStore {
  constructor(private root: string) {}
  async update<T extends Doc>(kind: string, id: string, fn: (cur: T | null) => T | null | Promise<T | null>): Promise<T | null> {
    return withLock(`doc:${kind}:${id}`, async () => {
      const next = await fn(await this.get<T>(kind, id));
      if (next) await this.put(kind, next);
      return next;
    });
  }

  private file(kind: string, id: string) {
    if (!SAFE.test(kind) || !SAFE.test(id)) throw new Error("bad key");
    return path.join(this.root, kind, `${id}.json`);
  }
  async get<T extends Doc>(kind: string, id: string) {
    try {
      return JSON.parse(await fs.readFile(this.file(kind, id), "utf8")) as T;
    } catch {
      return null;
    }
  }
  async put<T extends Doc>(kind: string, doc: T) {
    const f = this.file(kind, doc.id);
    await fs.mkdir(path.dirname(f), { recursive: true });
    const tmp = `${f}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(doc));
    await fs.rename(tmp, f);
    return doc;
  }
  async del(kind: string, id: string) {
    await fs.rm(this.file(kind, id), { force: true });
  }
  async list<T extends Doc>(kind: string, where: Record<string, unknown> = {}, limit = Number.POSITIVE_INFINITY) {
    if (!SAFE.test(kind)) return [];
    let names: string[] = [];
    try {
      names = (await fs.readdir(path.join(this.root, kind))).filter((n) => n.endsWith(".json"));
    } catch {
      return [];
    }
    const out: T[] = [];
    for (const n of names) {
      const d = await this.get<T>(kind, n.slice(0, -5));
      if (!d) continue;
      if (Object.entries(where).every(([k, v]) => d[k] === v)) out.push(d);
    }
    const stamp = (d: T) => String(d.at ?? d.createdAt ?? "");
    return out.sort((a, b) => stamp(b).localeCompare(stamp(a))).slice(0, limit);
  }
}

class SupabaseDocs implements DocStore {
  constructor(private url: string, private key: string) {}
  async update<T extends Doc>(kind: string, id: string, fn: (cur: T | null) => T | null | Promise<T | null>): Promise<T | null> {
    return withLock(`doc:${kind}:${id}`, async () => {
      const where = `docs?kind=eq.${encodeURIComponent(kind)}&id=eq.${encodeURIComponent(id)}`;
      for (let attempt = 0; attempt < 12; attempt++) {
        const rows = await this.q<{ data: T; version: number }[]>(`${where}&select=data,version`);
        const cur = rows[0] ?? null;
        const next = await fn(cur ? cur.data : null);
        if (!next) return null;
        const now = new Date().toISOString();
        const written = cur
          ? await this.q<unknown[]>(`${where}&version=eq.${cur.version}`, { method: "PATCH", prefer: "return=representation", body: { data: next, version: cur.version + 1, updated_at: now } })
          : await this.q<unknown[]>("docs?on_conflict=kind,id", { method: "POST", prefer: "resolution=ignore-duplicates,return=representation", body: { kind, id, data: next, version: 1, updated_at: now } });
        if (Array.isArray(written) && written.length) return next;
        await new Promise((r) => setTimeout(r, 15 + Math.random() * 40 * (attempt + 1)));
      }
      throw new Error("Storage is busy; the change was not saved. Try again.");
    });
  }

  private async q<T>(p: string, init: { method?: string; body?: unknown; prefer?: string } = {}): Promise<T> {
    const res = await fetch(`${this.url}/rest/v1/${p}`, {
      method: init.method ?? "GET",
      headers: { apikey: this.key, authorization: `Bearer ${this.key}`, "content-type": "application/json", ...(init.prefer ? { prefer: init.prefer } : {}) },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Storage error ${res.status}`);
    const t = await res.text();
    return (t ? JSON.parse(t) : null) as T;
  }
  async get<T extends Doc>(kind: string, id: string): Promise<T | null> {
    const rows = await this.q<{ data: T }[]>(`docs?kind=eq.${encodeURIComponent(kind)}&id=eq.${encodeURIComponent(id)}&select=data`);
    return (rows[0]?.data as T | undefined) ?? null;
  }
  async put<T extends Doc>(kind: string, doc: T) {
    await this.q("docs?on_conflict=kind,id", { method: "POST", prefer: "resolution=merge-duplicates", body: { kind, id: doc.id, data: doc, updated_at: new Date().toISOString() } });
    return doc;
  }
  async del(kind: string, id: string) {
    await this.q(`docs?kind=eq.${encodeURIComponent(kind)}&id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
  }
  async list<T extends Doc>(kind: string, where: Record<string, unknown> = {}, limit = Number.POSITIVE_INFINITY) {
    const filters = Object.entries(where).map(([k, v]) => `&data->>${encodeURIComponent(k)}=eq.${encodeURIComponent(String(v))}`).join("");
    const out: T[] = [];
    const page = 1000;
    while (out.length < limit) {
      const take = Math.min(page, limit - out.length);
      const rows = await this.q<{ data: T }[]>(`docs?kind=eq.${encodeURIComponent(kind)}${filters}&select=data&order=updated_at.desc,id.asc&limit=${take}&offset=${out.length}`);
      out.push(...rows.map((r) => r.data));
      if (rows.length < take) break;
    }
    return out;
  }
}

let store: DocStore | null = null;

export function docs(): DocStore {
  if (store) return store;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  store = url && key ? new SupabaseDocs(url.replace(/\/$/, ""), key) : new FileDocs(path.join(process.env.MOSHIMO_DATA_DIR ? path.dirname(process.env.MOSHIMO_DATA_DIR) : path.join(process.cwd(), ".data"), "docs"));
  return store;
}
