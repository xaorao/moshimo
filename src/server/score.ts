import crypto from "node:crypto";
import { engineJobs, evaluateProgram, parseProgram } from "../world/validate";
import { resolveRef, type EngineState, type Moment } from "../world/runtime";
import { isNode } from "../world/specs";
import { runJob } from "../engines/run";

export function programHash(program: string): string {
  return crypto.createHash("sha256").update(program, "utf8").digest("hex");
}

function momentOf(v: unknown): Moment {
  if (typeof v === "number") return v;
  if (v === "end" || v === "peak" || v === "low" || v === "start") return v;
  return "end";
}

export interface Scored {
  question: string;
  actual: number;
  correct: boolean;
}

export function scorePrediction(program: string, state: Record<string, unknown>, key: string, guess: number): Scored | null {
  const parsed = parseProgram(program);
  const declared = (parsed.stateDeclarations ?? {}) as Record<string, unknown>;
  const safeState = Object.fromEntries(Object.entries(state).filter(([k, v]) => k in declared && (typeof v === "number" || typeof v === "boolean" || typeof v === "string")));
  const ev = evaluateProgram(parsed, safeState);
  if (!ev.root) return null;
  let challenge: { ref: string; at: Moment; tolerance: number; question: string } | null = null;
  const walk = (n: unknown) => {
    if (challenge) return;
    if (Array.isArray(n)) return n.forEach(walk);
    if (!isNode(n)) return;
    if (n.typeName === "Challenge") {
      const ref = String(n.props.ref ?? "");
      const at = momentOf(n.props.at);
      if (`${ref}@${String(at)}` === key) {
        const tol = typeof n.props.tolerance === "number" && n.props.tolerance > 0 ? n.props.tolerance : 0.1;
        challenge = { ref, at, tolerance: tol, question: String(n.props.question ?? "") };
        return;
      }
    }
    Object.values(n.props).forEach(walk);
  };
  walk(ev.root);
  if (!challenge) return null;
  const c = challenge as { ref: string; at: Moment; tolerance: number; question: string };
  const engines: Record<string, EngineState> = {};
  const id = c.ref.split(".")[0];
  for (const job of engineJobs(ev.root)) {
    if (job.id !== id || !job.job) continue;
    const r = runJob(job.job);
    engines[job.id] = r.ok ? { status: "ready", result: r.result, ms: r.ms } : { status: "error", error: r.error };
  }
  const actual = resolveRef(engines, c.ref, 1, c.at).value;
  if (actual === null || !Number.isFinite(actual)) return null;
  const err = Math.abs(guess - actual) / Math.max(Math.abs(actual), 1e-9);
  return { question: c.question, actual, correct: err <= c.tolerance };
}
