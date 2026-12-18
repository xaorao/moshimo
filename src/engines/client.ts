import { runJob, type EngineJob, type EngineOutput } from "./run";

let worker: Worker | null = null;
let failed = false;
let nextId = 1;
const pending = new Map<number, (o: EngineOutput) => void>();

function getWorker(): Worker | null {
  if (failed || typeof window === "undefined" || typeof Worker === "undefined") return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL("./engine.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ id: number; out: EngineOutput }>) => {
      const cb = pending.get(e.data.id);
      if (cb) {
        pending.delete(e.data.id);
        cb(e.data.out);
      }
    };
    worker.onerror = () => {
      failed = true;
      worker = null;
      for (const [id, cb] of pending) {
        pending.delete(id);
        cb({ ok: false, error: { message: "The engine worker stopped. Reload to try again." } });
      }
    };
    return worker;
  } catch {
    failed = true;
    return null;
  }
}

export function runInWorker(job: EngineJob): Promise<EngineOutput> {
  const w = getWorker();
  if (!w) return Promise.resolve(runJob(job));
  const id = nextId++;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    w.postMessage({ id, job });
  });
}
