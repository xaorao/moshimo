import { beforeAll, describe, expect, it } from "vitest";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";

beforeAll(() => {
  process.env.MOSHIMO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "moshimo-store-")) + "/worlds";
});

describe("file store under concurrency", () => {
  it("parallel view bumps never lose an owner's save", async () => {
    const { worldStore } = await import("../store");
    const store = worldStore();
    const { record, editKey } = await store.create({ title: "t", prompt: "", mode: "understand", program: "root = A", state: {}, parentId: null, published: false, ownerId: null });
    const bumps = Array.from({ length: 50 }, () => store.bump(record.id, "views"));
    const save = store.update(record.id, { editKey }, { program: "root = B" });
    await Promise.all([...bumps, save]);
    const after = await store.get(record.id);
    expect(after?.program).toBe("root = B");
    expect(after?.views).toBe(50);
    const versions = await store.versions(record.id);
    expect(versions?.[0]?.program).toBe("root = A");
  });

  it("parallel doc updates keep every change", async () => {
    const { docs } = await import("../docs");
    const d = docs();
    await d.put("classes", { id: "c1", memberIds: [] as string[] });
    await Promise.all(Array.from({ length: 30 }, (_, i) => d.update<{ id: string; memberIds: string[] }>("classes", "c1", (cur) => (cur ? { ...cur, memberIds: [...cur.memberIds, `u${i}`] } : cur))));
    const c = await d.get<{ id: string; memberIds: string[] }>("classes", "c1");
    expect(c?.memberIds.length).toBe(30);
  });
});
