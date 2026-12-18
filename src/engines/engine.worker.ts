import { runJob, type EngineJob } from "./run";

self.onmessage = (e: MessageEvent<{ id: number; job: EngineJob }>) => {
  const { id, job } = e.data;
  const out = runJob(job);
  (self as unknown as Worker).postMessage({ id, out });
};
