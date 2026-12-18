import { promises as fs } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { withLock } from "./lock";

export interface WorldRecord {
  id: string;
  title: string;
  prompt: string;
  mode: string;
  program: string;
  state: Record<string, unknown>;
  parentId: string | null;
  published: boolean;
  createdAt: string;
  updatedAt: string;
  views: number;
  remixes: number;
  ownerId?: string | null;
}

export interface WorldVersion {
  at: string;
  title: string;
  program: string;
  state: Record<string, unknown>;
}

interface Stored extends WorldRecord {
  editKeyHash: string;
  versions?: WorldVersion[];
}

export interface WorldStoreBackend {
  create(input: Omit<WorldRecord, "id" | "createdAt" | "updatedAt" | "views" | "remixes">): Promise<{ record: WorldRecord; editKey: string }>;
  get(id: string): Promise<WorldRecord | null>;
  update(id: string, auth: { editKey?: string; userId?: string }, patch: Partial<Pick<WorldRecord, "title" | "program" | "state" | "published">>): Promise<WorldRecord | "forbidden" | null>;
  listByOwner(ownerId: string, limit: number): Promise<WorldRecord[]>;
  listPublic(limit: number, query?: string): Promise<WorldRecord[]>;
  bump(id: string, field: "views" | "remixes"): Promise<void>;
  versions(id: string): Promise<WorldVersion[] | null>;
}

const hash = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
const strip = ({ editKeyHash: _k, versions: _v, ...r }: Stored): WorldRecord => (void _k, void _v, r);
const newId = () => crypto.randomBytes(6).toString("base64url");

class FileBackend implements WorldStoreBackend {
  constructor(private dir: string) {}
  private file(id: string) {
    if (!/^[A-Za-z0-9_-]{4,32}$/.test(id)) throw new Error("bad id");
    return path.join(this.dir, `${id}.json`);
  }
  private async read(id: string): Promise<Stored | null> {
    try {
      return JSON.parse(await fs.readFile(this.file(id), "utf8")) as Stored;
    } catch {
      return null;
    }
  }
  private async write(r: Stored) {
    await fs.mkdir(this.dir, { recursive: true });
    const tmp = `${this.file(r.id)}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(r));
    await fs.rename(tmp, this.file(r.id));
  }
  async create(input: Parameters<WorldStoreBackend["create"]>[0]) {
    const editKey = crypto.randomBytes(18).toString("base64url");
    const now = new Date().toISOString();
    const r: Stored = { ...input, id: newId(), createdAt: now, updatedAt: now, views: 0, remixes: 0, editKeyHash: hash(editKey) };
    await this.write(r);
    return { record: strip(r), editKey };
  }
  async get(id: string) {
    try {
      const r = await this.read(id);
      return r ? strip(r) : null;
    } catch {
      return null;
    }
  }
  async update(id: string, auth: { editKey?: string; userId?: string }, patch: Parameters<WorldStoreBackend["update"]>[2]) {
    return withLock(`world:${id}`, () => this.updateLocked(id, auth, patch));
  }
  private async updateLocked(id: string, auth: { editKey?: string; userId?: string }, patch: Parameters<WorldStoreBackend["update"]>[2]) {
    const r = await this.read(id);
    if (!r) return null;
    const a = Buffer.from(hash(auth.editKey ?? ""));
    const b = Buffer.from(r.editKeyHash);
    const keyOk = !!auth.editKey && a.length === b.length && crypto.timingSafeEqual(a, b);
    const ownerOk = !!auth.userId && !!r.ownerId && auth.userId === r.ownerId;
    if (!keyOk && !ownerOk) return "forbidden" as const;
    const versions = r.versions ?? [];
    if (patch.program !== undefined && patch.program !== r.program) {
      versions.unshift({ at: r.updatedAt, title: r.title, program: r.program, state: r.state });
    }
    const next: Stored = { ...r, ...patch, versions: versions.slice(0, 50), updatedAt: new Date().toISOString() };
    await this.write(next);
    return strip(next);
  }
  async listByOwner(ownerId: string, limit: number) {
    let names: string[] = [];
    try {
      names = (await fs.readdir(this.dir)).filter((n) => n.endsWith(".json"));
    } catch {
      return [];
    }
    const all = (await Promise.all(names.map((n) => this.read(n.slice(0, -5))))).filter((r): r is Stored => !!r && r.ownerId === ownerId);
    return all.sort((x, y) => y.updatedAt.localeCompare(x.updatedAt)).slice(0, limit).map(strip);
  }
  async listPublic(limit: number, query?: string) {
    let names: string[] = [];
    try {
      names = (await fs.readdir(this.dir)).filter((n) => n.endsWith(".json"));
    } catch {
      return [];
    }
    const all = (await Promise.all(names.map((n) => this.read(n.slice(0, -5))))).filter((r): r is Stored => !!r && r.published);
    const q = query?.trim().toLowerCase();
    return all
      .filter((r) => !q || `${r.title} ${r.prompt}`.toLowerCase().includes(q))
      .sort((x, y) => y.views + y.remixes * 3 - (x.views + x.remixes * 3) || y.createdAt.localeCompare(x.createdAt))
      .slice(0, limit)
      .map(strip);
  }
  async bump(id: string, field: "views" | "remixes") {
    await withLock(`world:${id}`, async () => {
      const r = await this.read(id);
      if (!r) return;
      r[field] = (r[field] ?? 0) + 1;
      await this.write(r);
    });
  }
  async versions(id: string) {
    try {
      const r = await this.read(id);
      return r ? (r.versions ?? []) : null;
    } catch {
      return null;
    }
  }
}

class SupabaseBackend implements WorldStoreBackend {
  constructor(private url: string, private key: string) {}
  private async q<T>(pathAndQuery: string, init: { method?: string; body?: unknown; prefer?: string } = {}): Promise<T> {
    const res = await fetch(`${this.url}/rest/v1/${pathAndQuery}`, {
      method: init.method ?? "GET",
      headers: { apikey: this.key, authorization: `Bearer ${this.key}`, "content-type": "application/json", ...(init.prefer ? { prefer: init.prefer } : {}) },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Storage error ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const text = await res.text();
    return (text ? JSON.parse(text) : null) as T;
  }
  private row(r: Record<string, unknown>): Stored {
    return {
      id: String(r.id),
      title: String(r.title),
      prompt: String(r.prompt),
      mode: String(r.mode),
      program: String(r.program),
      state: (r.state as Record<string, unknown>) ?? {},
      parentId: (r.parent_id as string | null) ?? null,
      published: r.published === true,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
      views: Number(r.views ?? 0),
      remixes: Number(r.remixes ?? 0),
      ownerId: (r.owner_id as string | null) ?? null,
      editKeyHash: String(r.edit_key_hash ?? ""),
    };
  }
  async create(input: Parameters<WorldStoreBackend["create"]>[0]) {
    const editKey = crypto.randomBytes(18).toString("base64url");
    const rows = await this.q<Record<string, unknown>[]>("worlds", {
      method: "POST",
      prefer: "return=representation",
      body: { id: newId(), title: input.title, prompt: input.prompt, mode: input.mode, program: input.program, state: input.state, parent_id: input.parentId, published: input.published, owner_id: input.ownerId ?? null, edit_key_hash: hash(editKey) },
    });
    return { record: strip(this.row(rows[0])), editKey };
  }
  async get(id: string) {
    const rows = await this.q<Record<string, unknown>[]>(`worlds?id=eq.${encodeURIComponent(id)}&select=*`);
    return rows[0] ? strip(this.row(rows[0])) : null;
  }
  async update(id: string, auth: { editKey?: string; userId?: string }, patch: Parameters<WorldStoreBackend["update"]>[2]) {
    const rows = await this.q<Record<string, unknown>[]>(`worlds?id=eq.${encodeURIComponent(id)}&select=edit_key_hash,owner_id`);
    if (!rows[0]) return null;
    const keyOk = !!auth.editKey && String(rows[0].edit_key_hash) === hash(auth.editKey);
    const ownerOk = !!auth.userId && rows[0].owner_id === auth.userId;
    if (!keyOk && !ownerOk) return "forbidden" as const;
    if (patch.program !== undefined) {
      const cur = await this.q<Record<string, unknown>[]>(`worlds?id=eq.${encodeURIComponent(id)}&select=title,program,state,updated_at`);
      if (cur[0] && cur[0].program !== patch.program) {
        await this.q("world_versions", { method: "POST", body: { world_id: id, title: cur[0].title, program: cur[0].program, state: cur[0].state, at: cur[0].updated_at } });
      }
    }
    const out = await this.q<Record<string, unknown>[]>(`worlds?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", prefer: "return=representation", body: { ...patch, updated_at: new Date().toISOString() } });
    return strip(this.row(out[0]));
  }
  async listByOwner(ownerId: string, limit: number) {
    const rows = await this.q<Record<string, unknown>[]>(`worlds?owner_id=eq.${encodeURIComponent(ownerId)}&order=updated_at.desc&limit=${limit}&select=*`);
    return rows.map((r) => strip(this.row(r)));
  }
  async listPublic(limit: number, query?: string) {
    const term = (query ?? "").trim().slice(0, 100).replace(/[\\"*%,()]/g, " ").trim();
    const quoted = encodeURIComponent(`"*${term}*"`);
    const filter = term ? `&or=(title.ilike.${quoted},prompt.ilike.${quoted})` : "";
    const rows = await this.q<Record<string, unknown>[]>(`worlds?published=eq.true${filter}&order=views.desc,created_at.desc&limit=${limit}&select=*`);
    return rows.map((r) => strip(this.row(r)));
  }
  async bump(id: string, field: "views" | "remixes") {
    await this.q(`rpc/bump_world`, { method: "POST", body: { world_id: id, field } }).catch(() => undefined);
  }
  async versions(id: string) {
    const rows = await this.q<Record<string, unknown>[]>(`world_versions?world_id=eq.${encodeURIComponent(id)}&order=at.desc&limit=50&select=*`);
    return rows.map((r) => ({ at: String(r.at), title: String(r.title), program: String(r.program), state: (r.state as Record<string, unknown>) ?? {} }));
  }
}

let backend: WorldStoreBackend | null = null;

export function worldStore(): WorldStoreBackend {
  if (backend) return backend;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  backend = url && key ? new SupabaseBackend(url.replace(/\/$/, ""), key) : new FileBackend(process.env.MOSHIMO_DATA_DIR ?? path.join(process.cwd(), ".data", "worlds"));
  return backend;
}
