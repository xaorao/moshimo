"use client";

import { aiHeaders } from "@/lib/ai-settings";

import { useT, type Key } from "@/lib/i18n";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useStore } from "zustand";
import type { ParseResult } from "@openuidev/lang-core";
import { createWorldStore, resolveRef, timeAt, type WorldStore } from "@/world/runtime";
import { postStream } from "@/lib/ndjson";
import { bindings, diffBindings, prettyName, prettyValue } from "@/lib/state";
import { editKeyFor, keepLocal, remember } from "@/lib/saved";
import { WorldShell } from "./world-shell";
import { ContextForm, type ContextQuestion } from "./context-form";
import { TopBar } from "./topbar";
import { Butterfly } from "./butterfly";
import { BuildingSketch } from "./building-sketch";
import { BuildSteps, DataLookups, Inspector, Receipt, type GroundReport } from "./inspector";
import { changeLines, statementsOf } from "@/world/inspect";
import { Roles } from "./roles";
import { exportCsv, exportGif, exportMarkdown, exportPng } from "@/lib/export";
import { Notes } from "./notes";
import { useMe } from "@/lib/me";
import { formatValue } from "@/world/views/format";

export interface WorkspaceProps {
  prompt?: string;
  attachments?: { name: string; kind: "text" | "image"; text: string; dataUrl?: string }[];
  program?: string;
  initialState?: Record<string, unknown>;
  worldId?: string;
  parentId?: string | null;
  flagship?: string;
  published?: boolean;
  owned?: boolean;
}

type Phase = "idle" | "understanding" | "asking" | "grounding" | "building" | "checking" | "repairing" | "ready" | "error" | "refused";

const PHASE_KEY: Partial<Record<Phase, Key>> = {
  understanding: "phase.understanding",
  grounding: "phase.grounding",
  building: "phase.building",
  checking: "phase.checking",
  repairing: "phase.repairing",
};

interface Fork {
  key: number;
  label: string;
  state: Record<string, unknown>;
  live: Record<string, unknown>;
  store: WorldStore;
}

function statementNames(program: string): Map<string, string> {
  const m = new Map<string, string>();
  for (const line of program.split("\n")) {
    const i = line.indexOf("=");
    if (i <= 0) continue;
    const name = line.slice(0, i).trim();
    if (/^\$?[A-Za-z_][A-Za-z0-9_]*$/.test(name)) m.set(name, line.slice(i + 1).trim());
  }
  return m;
}

function programDiff(before: string, after: string): { added: string[]; changed: string[]; removed: string[] } {
  const a = statementNames(before);
  const b = statementNames(after);
  const added: string[] = [];
  const changed: string[] = [];
  const removed: string[] = [];
  for (const [k, v] of b) {
    if (!a.has(k)) added.push(k);
    else if (a.get(k) !== v) changed.push(k);
  }
  for (const k of a.keys()) if (!b.has(k)) removed.push(k);
  return { added, changed, removed };
}

function snapshot(store: WorldStore): string {
  const st = store.getState();
  const lines: string[] = [];
  for (const [id, e] of Object.entries(st.engines)) {
    if (e.status !== "ready") continue;
    const r = e.result;
    const t = timeAt(r, st.progress);
    lines.push(`Engine ${id} at ${t.toFixed(2)} ${r.timeUnit}:`);
    for (const key of Object.keys(r.series).slice(0, 40)) {
      const now = resolveRef(st.engines, `${id}.${key}`, st.progress).value;
      const end = resolveRef(st.engines, `${id}.${key}`, 1, "end").value;
      lines.push(`  ${key}: now ${now === null ? "—" : formatValue(now, { unit: r.units[key] }).text}, end ${end === null ? "—" : formatValue(end, { unit: r.units[key] }).text} ${r.units[key] ?? ""}`);
    }
    for (const [k, v] of Object.entries(r.meta)) if (typeof v === "number" || typeof v === "string") lines.push(`  ${k} = ${typeof v === "number" ? v.toFixed(3) : v}`);
    const ev = r.events.filter((x) => x.time <= t);
    if (ev.length) lines.push(`  events so far: ${ev.map((x) => `${x.label} at ${x.time}`).join("; ")}`);
  }
  return lines.join("\n");
}

export function latestThought(text: string): string {
  const paragraphs = text.split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
  for (let i = paragraphs.length - 1; i >= 0; i--) {
    const p = paragraphs[i];
    const end = Math.max(p.lastIndexOf(". "), p.lastIndexOf("? "), p.lastIndexOf("! "), /[.!?]$/.test(p) ? p.length - 1 : -1);
    if (end < 0) continue;
    const done = p.slice(0, end + 1);
    return done.length > 280 ? `${done.slice(0, 277).replace(/\s+\S*$/, "")}…` : done;
  }
  return "";
}

export function Workspace(props: WorkspaceProps) {
  const t = useT();
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>(props.program ? "ready" : props.prompt ? "understanding" : "idle");
  const [program, setProgram] = useState(props.program ?? "");
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [questions, setQuestions] = useState<ContextQuestion[] | null>(null);
  const [refusal, setRefusal] = useState<{ message: string; suggestions: string[] } | null>(null);
  const [repairNote, setRepairNote] = useState<string | null>(null);
  const [thinking, setThinking] = useState("");
  const [hasRoot, setHasRoot] = useState(!!props.program);
  const [title, setTitle] = useState("");
  const [mode, setMode] = useState("understand");
  const [store] = useState(() => createWorldStore());
  const [shellKey, setShellKey] = useState(0);
  const [initialState, setInitialState] = useState<Record<string, unknown> | undefined>(props.initialState);
  const latest = useRef<Record<string, unknown>>(props.initialState ?? {});
  const [liveState, setLiveState] = useState<Record<string, unknown>>(props.initialState ?? {});
  const [history, setHistory] = useState<string[]>([]);
  const [lastChange, setLastChange] = useState<{ request: string; lines: string[]; names: Set<string> } | null>(null);
  const [sourceOpen, setSourceOpen] = useState(false);
  const [ground, setGround] = useState<GroundReport | null>(null);
  const [whatIf, setWhatIf] = useState("");
  const [preview, setPreview] = useState<{ request: string; text: string; final: string | null; running: boolean; note?: string; ok?: boolean } | null>(null);
  const [forks, setForks] = useState<Fork[]>([]);
  const [explainOpen, setExplainOpen] = useState(false);
  const [butterflyOpen, setButterflyOpen] = useState(false);
  const [rolesOpen, setRolesOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [collectOpen, setCollectOpen] = useState(false);
  const [collections, setCollections] = useState<{ id: string; title: string; worldIds: string[] }[] | null>(null);
  const { me } = useMe();
  const [versions, setVersions] = useState<{ at: string; title: string; program: string; state: Record<string, unknown> }[] | null>(null);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<{ q: string; a: string; failed?: boolean } | null>(null);
  const [explaining, setExplaining] = useState(false);
  const [savedId, setSavedId] = useState<string | undefined>(props.worldId);
  const [published, setPublished] = useState(props.published ?? false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const phaseRef = useRef<Phase>(phase);
  phaseRef.current = phase;
  const started = useRef(false);
  const branch = useStore(store, (s) => s.branch);
  const progress = useStore(store, (s) => s.progress);
  const playing = useStore(store, (s) => s.playing);
  const engines = useStore(store, (s) => s.engines);
  const canEdit = !!(savedId && ((typeof window !== "undefined" && editKeyFor(savedId)) || props.owned));

  const flash = useCallback((m: string) => {
    setToast(m);
    window.setTimeout(() => setToast(null), 2600);
  }, []);

  const generate = useCallback(async (answers: { label: string; value: string }[]) => {
    if (!props.prompt) return;
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    setError(null);
    setQuestions(null);
    setProgram("");
    setPhase("building");
    setStreaming(true);
    setThinking("");
    setHasRoot(false);
    let text = "";
    let thought = "";
    try {
      await postStream(
        "/api/generate",
        { prompt: props.prompt, answers, attachments: props.attachments ?? [] },
        (e) => {
          if (e.t === "status") setPhase(e.v === "grounding" ? "grounding" : e.v === "checking" ? "checking" : "building");
          else if (e.t === "ground") setGround({ facts: e.facts, attempts: e.attempts });
          else if (e.t === "think") {
            thought += e.v;
            setThinking(thought);
          } else if (e.t === "d") {
            text += e.v;
            setProgram(text);
          } else if (e.t === "repair") {
            setPhase("repairing");
            setRepairNote(`Round ${e.round}: ${e.issues.split("\n").length} problem${e.issues.split("\n").length > 1 ? "s" : ""} found`);
          } else if (e.t === "done") {
            setProgram(e.program);
            setStreaming(false);
            setPhase("ready");
            const rep = e.report as { ok: boolean; issues: { severity: string; message: string }[] };
            if (!rep.ok) setRepairNote(`Some parts could not be fixed: ${rep.issues.filter((i) => i.severity === "error").map((i) => i.message).slice(0, 2).join(" · ")}`);
            else setRepairNote(null);
          } else if (e.t === "refuse") {
            setProgram("");
            setStreaming(false);
            setRefusal({ message: e.message, suggestions: e.suggestions });
            setPhase("refused");
          } else if (e.t === "error") throw new Error(e.message);
        },
        ctl.signal,
      );
    } catch (err) {
      if (ctl.signal.aborted) return;
      setStreaming(false);
      setPhase("error");
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [props.prompt, props.attachments]);

  useEffect(() => {
    if (props.program || !props.prompt || started.current) return;
    started.current = true;
    const building = generate([]);
    (async () => {
      try {
        const res = await fetch("/api/understand", { method: "POST", headers: { "content-type": "application/json", ...aiHeaders() }, body: JSON.stringify({ prompt: props.prompt }) });
        const data = (await res.json()) as { questions?: ContextQuestion[]; mode?: string; title?: string };
        if (data.title) setTitle(data.title);
        if (data.mode) setMode(data.mode);
        if (data.questions?.length && abort.current && !abort.current.signal.aborted && phaseRef.current !== "ready" && phaseRef.current !== "refused") {
          abort.current.abort();
          setProgram("");
          setStreaming(false);
          setQuestions(data.questions);
          setPhase("asking");
        }
      } catch {
        return;
      }
    })();
    void building;
    return () => {
      abort.current?.abort();
      started.current = false;
    };
  }, [props.program, props.prompt, generate]);

  useEffect(() => () => abort.current?.abort(), []);

  useEffect(() => {
    if (props.flagship && typeof navigator !== "undefined" && navigator.serviceWorker?.controller) {
      navigator.serviceWorker.controller.postMessage({ type: "cache-page", url: `/f/${props.flagship}` });
    }
  }, [props.flagship]);

  useEffect(() => {
    if (!savedId || !program || streaming) return;
    keepLocal({ id: savedId, title, program, state: liveState, at: new Date().toISOString() });
  }, [savedId, program, streaming, title, liveState]);

  const onParse = useCallback((r: ParseResult | null) => {
    const root = r?.root;
    if (!root) return;
    setHasRoot(true);
    if (typeof root.props.title === "string") setTitle(root.props.title);
    if (typeof root.props.mode === "string") setMode(root.props.mode);
  }, []);

  const onState = useCallback((raw: Record<string, unknown>) => {
    const b = bindings(raw);
    latest.current = b;
    setLiveState(b);
  }, []);

  const runWhatIf = async (request: string) => {
    if (!request.trim() || !program) return;
    store.getState().pause();
    const ctl = new AbortController();
    abort.current = ctl;
    setPreview({ request, text: "", final: null, running: true });
    let text = "";
    const r0 = Object.values(store.getState().engines).find((e) => e.status === "ready");
    const at = r0 && r0.status === "ready" ? `${timeAt(r0.result, store.getState().progress).toFixed(2)} ${r0.result.timeUnit}` : undefined;
    try {
      await postStream("/api/whatif", { program, request, state: latest.current, at }, (e) => {
        if (e.t === "p") {
          text += e.v;
          setPreview((p) => (p ? { ...p, text } : p));
        } else if (e.t === "repair") setPreview((p) => (p ? { ...p, note: "Checking and fixing the change…" } : p));
        else if (e.t === "done") {
          const rep = e.report as { ok: boolean; issues: { severity: string; message: string }[] };
          setPreview((p) => (p ? { ...p, final: e.program, running: false, ok: rep.ok, note: rep.ok ? undefined : `This change did not pass the checks, so it was not applied: ${rep.issues.filter((i) => i.severity === "error").map((i) => i.message).slice(0, 2).join(" · ")}. Try wording it differently.` } : p));
        } else if (e.t === "error") throw new Error(e.message);
      }, ctl.signal);
    } catch (err) {
      if (ctl.signal.aborted) return;
      setPreview((p) => (p ? { ...p, running: false, note: err instanceof Error ? err.message : String(err) } : p));
    }
  };

  const acceptWhatIf = () => {
    if (!preview?.final) return;
    setHistory((h) => [...h, program]);
    const d = programDiff(program, preview.final);
    setLastChange({ request: preview.request, lines: changeLines(program, preview.final, 8), names: new Set([...d.changed, ...d.added]) });
    setProgram(preview.final);
    setPreview(null);
    setWhatIf("");
    store.getState().setProgress(0);
    window.setTimeout(() => store.getState().play(), 60);
    flash("The world changed.");
  };

  const undo = () => {
    setLastChange(null);
    setHistory((h) => {
      if (!h.length) return h;
      setProgram(h[h.length - 1]);
      return h.slice(0, -1);
    });
  };

  const startBranch = () => {
    const st = store.getState();
    st.pause();
    const times: Record<string, number> = {};
    let from = 0;
    for (const [id, e] of Object.entries(st.engines)) {
      if (e.status !== "ready" || e.result.times.length < 2) continue;
      times[id] = timeAt(e.result, st.progress);
      from = from || times[id];
    }
    st.setBranch({ progress: st.progress, from, times, base: { ...latest.current } });
    flash("Branching here. Change anything: it applies from this moment on.");
  };

  const cancelBranch = () => {
    const base = store.getState().branch?.base;
    store.getState().setBranch(null);
    if (base) {
      latest.current = { ...base };
      setLiveState({ ...base });
      setInitialState({ ...base });
      setShellKey((k) => k + 1);
    }
  };

  const addFork = () => {
    const state = { ...latest.current };
    const s = createWorldStore();
    setForks((f) => {
      if (f.length >= 3) return f;
      const label = ["B", "C", "D"][f.length];
      return [...f, { key: Date.now(), label: `World ${label}`, state, live: state, store: s }];
    });
    store.getState().setProgress(0);
    store.getState().pause();
  };

  useEffect(() => {
    if (!forks.length) return;
    return store.subscribe((s) => {
      for (const f of forks) {
        const fs = f.store.getState();
        if (Math.abs(fs.progress - s.progress) > 1e-6) fs.setProgress(s.progress);
      }
    });
  }, [forks, store]);

  const explain = async () => {
    if (!question.trim()) return;
    setExplaining(true);
    try {
      const res = await fetch("/api/explain", { method: "POST", headers: { "content-type": "application/json", ...aiHeaders() }, body: JSON.stringify({ program, question, snapshot: snapshot(store) }) });
      const data = (await res.json()) as { answer?: string; error?: string };
      if (!res.ok || !data.answer) throw new Error(data.error ?? "Could not explain.");
      setAnswer({ q: question, a: data.answer });
      setQuestion("");
    } catch (err) {
      setAnswer({ q: question, a: err instanceof Error ? err.message : String(err), failed: true });
    } finally {
      setExplaining(false);
    }
  };

  const save = async (opts: { asNew?: boolean } = {}): Promise<string | undefined> => {
    if (!program || streaming) return undefined;
    setSaving(true);
    try {
      const key = savedId ? editKeyFor(savedId) : undefined;
      if (savedId && (key || props.owned) && !opts.asNew) {
        const res = await fetch(`/api/worlds/${savedId}`, { method: "PATCH", headers: { "content-type": "application/json", ...(key ? { "x-edit-key": key } : {}) }, body: JSON.stringify({ program, state: latest.current, title }) });
        const data = (await res.json()) as { error?: string };
        if (!res.ok) throw new Error(data.error ?? "Could not save.");
        remember({ id: savedId, title, mode, editKey: key, savedAt: new Date().toISOString() });
        flash("Saved.");
        return savedId;
      }
      const res = await fetch("/api/worlds", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title, prompt: props.prompt ?? "", mode, program, state: latest.current, parentId: opts.asNew && savedId ? savedId : props.parentId ?? null }) });
      const data = (await res.json()) as { id?: string; editKey?: string; error?: string };
      if (!res.ok || !data.id) throw new Error(data.error ?? "Could not save.");
      remember({ id: data.id, title, mode, editKey: data.editKey, savedAt: new Date().toISOString() });
      setSavedId(data.id);
      setPublished(false);
      router.replace(`/w/${data.id}`, { scroll: false });
      flash(opts.asNew ? "Remixed into your own copy." : "Saved to your library.");
      return data.id;
    } catch (err) {
      flash(err instanceof Error ? err.message : String(err));
      return undefined;
    } finally {
      setSaving(false);
    }
  };

  const share = async () => {
    const id = savedId ?? (await save());
    if (!id) return;
    const url = `${location.origin}/w/${id}`;
    try {
      await navigator.clipboard.writeText(url);
      flash("Link copied.");
    } catch {
      flash(url);
    }
  };

  const togglePublish = async () => {
    if (!savedId) return;
    const key = editKeyFor(savedId);
    if (!key && !props.owned) return;
    const res = await fetch(`/api/worlds/${savedId}`, { method: "PATCH", headers: { "content-type": "application/json", ...(key ? { "x-edit-key": key } : {}) }, body: JSON.stringify({ published: !published }) });
    if (res.ok) {
      setPublished(!published);
      flash(!published ? "Published to Discover." : "Removed from Discover.");
    }
  };

  const doExport = async (kind: "png" | "gif" | "csv" | "md") => {
    setExportOpen(false);
    setExporting(kind);
    try {
      let ok = true;
      if (kind === "png") ok = await exportPng(title);
      if (kind === "gif") ok = await exportGif(title, store, 48, (f) => setExporting(`gif ${Math.round(f * 100)}%`));
      if (kind === "csv") ok = exportCsv(title, store);
      if (kind === "md") exportMarkdown(title, program, store);
      flash(ok ? "Downloaded." : "Nothing to export yet. Wait for the world to run.");
    } catch (err) {
      flash(`Export failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setExporting(null);
    }
  };

  const embedId = savedId ?? props.flagship;
  const worldId = savedId ?? props.flagship;

  const openCollect = async () => {
    setCollectOpen((o) => !o);
    const r = await fetch("/api/collections", { cache: "no-store" });
    const d = (await r.json()) as { collections: { id: string; title: string; worldIds: string[] }[] };
    setCollections(d.collections);
  };

  const collect = async (collectionId: string | null) => {
    if (!worldId) return;
    if (collectionId) {
      await fetch(`/api/collections/${collectionId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ add: worldId }) });
    } else {
      const name = prompt("Name the new collection");
      if (!name) return;
      await fetch("/api/collections", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: name, worldId }) });
    }
    setCollectOpen(false);
    flash("Added to the collection.");
  };

  const reportWorld = async () => {
    if (!savedId) return;
    const reason = prompt("What is wrong with this world?");
    if (!reason) return;
    const r = await fetch("/api/reports", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ targetKind: "world", targetId: savedId, worldId: savedId, reason }) });
    flash(r.ok ? "Thanks. The world was reported." : "Could not send the report.");
  };
  const embedCode = embedId && typeof window !== "undefined" ? `<iframe src="${location.origin}/embed/${embedId}" width="100%" height="760" style="border:0" title="${title.replace(/"/g, "&quot;")}"></iframe>` : "";

  const openHistory = async () => {
    if (!savedId) return;
    setHistoryOpen((o) => !o);
    const r = await fetch(`/api/worlds/${savedId}/versions`);
    const d = (await r.json()) as { versions?: { at: string; title: string; program: string; state: Record<string, unknown> }[] };
    setVersions(d.versions ?? []);
  };

  const restore = (v: { program: string; state: Record<string, unknown> }) => {
    setHistory((h) => [...h, program]);
    setProgram(v.program);
    latest.current = { ...v.state };
    setLiveState({ ...v.state });
    setInitialState({ ...v.state });
    setShellKey((k) => k + 1);
    setHistoryOpen(false);
    flash(canEdit ? "Older version restored. Press Save to keep it." : "Showing an older version. Remix to keep it.");
  };

  const ready = phase === "ready";
  const engineReady = Object.values(engines).some((e) => e.status === "ready" && e.result.times.length > 1);
  const branchable = engineReady && !playing && progress > 0.01 && progress < 0.99 && Object.values(engines).some((e) => e.status === "ready" && (e.result.meta.kind === "stockflow" || e.result.meta.kind === "mechanics"));
  const preDiff = useMemo(() => (preview?.final ? changeLines(program, preview.final, 8) : null), [preview?.final, program]);
  const partsPlaced = useMemo(() => statementsOf(program).length, [program]);
  const showSteps = (!program || !hasRoot || streaming) && ["understanding", "grounding", "building", "checking", "repairing"].includes(phase);

  return (
    <div className="m-app">
      <TopBar />
      <main className="m-main">
        {props.prompt && phase !== "ready" ? <p className="m-asked display">“{props.prompt}”</p> : null}
        {phase === "asking" && questions ? (
          <ContextForm questions={questions} onSubmit={(answers) => void generate(answers)} onSkip={() => void generate([])} />
        ) : null}
        {phase === "refused" && refusal ? (
          <div className="m-refusal" role="status">
            <p>{refusal.message}</p>
            {refusal.suggestions.length ? (
              <div className="m-ideas">
                {refusal.suggestions.map((sug) => (
                  <a key={sug} className="m-idea" href={`/try?q=${encodeURIComponent(sug)}`}>{sug}</a>
                ))}
              </div>
            ) : null}
            <Link className="btn ghost" href="/">Ask something else</Link>
          </div>
        ) : null}
        {showSteps ? <BuildSteps phase={phase} parts={partsPlaced} /> : null}
        {showSteps && ground ? <DataLookups ground={ground} /> : null}
        {showSteps && repairNote && phase === "repairing" ? <p className="m-small muted">{repairNote}</p> : null}
        {!showSteps && phase !== "ready" && phase !== "asking" && phase !== "error" && phase !== "idle" && phase !== "refused" ? (
          <div className="m-progress" role="status" aria-live="polite">
            <span className="m-progress-dot" aria-hidden="true" />
            {PHASE_KEY[phase] ? t(PHASE_KEY[phase]!) : ""}
            {repairNote && phase === "repairing" ? <span className="muted"> {repairNote}</span> : null}
          </div>
        ) : null}
        {(!program || !hasRoot) && (phase === "building" || phase === "grounding") ? (
          <p className="m-thinking" aria-live="polite">
            {latestThought(thinking) ? (
              <>
                <span className="label">{t("phase.thinking")}</span> {latestThought(thinking)}
              </>
            ) : null}
          </p>
        ) : null}
        {(!program || !hasRoot) && (phase === "understanding" || phase === "grounding" || phase === "building") ? <BuildingSketch label={PHASE_KEY[phase] ? t(PHASE_KEY[phase]!) : ""} /> : null}
        {phase === "error" ? (
          <div className="m-error-card" role="alert">
            <p><strong>{t("err.title")}</strong> {error}</p>
            <div className="m-row">
              <button className="btn primary" onClick={() => { started.current = false; setPhase("understanding"); void generate([]); }}>{t("err.retry")}</button>
              <Link className="btn ghost" href="/">{t("err.other")}</Link>
            </div>
          </div>
        ) : null}
        {ready && repairNote ? <p className="m-notice">{repairNote}</p> : null}

        {program ? (
          <>
            {ready ? (
              <div className="m-toolbar" role="toolbar" aria-label="World tools">
                <form className="m-whatif" onSubmit={(e) => { e.preventDefault(); void runWhatIf(whatIf); }}>
                  <label htmlFor="whatif" className="m-whatif-label jp-mark">{t("tool.whatif")}</label>
                  <input id="whatif" value={whatIf} onChange={(e) => setWhatIf(e.target.value)} placeholder={t("tool.whatifPlaceholder")} disabled={!!preview?.running} />
                  <button className="btn small primary" type="submit" disabled={!whatIf.trim() || !!preview?.running}>{t("tool.change")}</button>
                </form>
                <div className="m-tools">
                  <button className="btn small" onClick={addFork} disabled={forks.length >= 3 || !engineReady} title="Run a copy side by side">{t("tool.compare")}</button>
                  {branch ? (
                    <button className="btn small" onClick={cancelBranch}>{t("tool.unbranch")}</button>
                  ) : (
                    <button className="btn small" onClick={startBranch} disabled={!branchable} title={branchable ? "Changes apply from this moment" : "Pause partway through a run to branch"}>{t("tool.branch")}</button>
                  )}
                  <button className="btn small" onClick={() => setExplainOpen((o) => !o)} aria-expanded={explainOpen}>{t("tool.why")}</button>
                  <button className="btn small" onClick={() => setSourceOpen((o) => !o)} aria-expanded={sourceOpen} title="See the OpenUI Lang behind this world">{t("tool.source")}</button>
                  <button className="btn small" onClick={() => setRolesOpen((o) => !o)} aria-expanded={rolesOpen} disabled={!engineReady}>{t("tool.roles")}</button>
                  <button className="btn small" onClick={() => setButterflyOpen((o) => !o)} aria-expanded={butterflyOpen} disabled={!engineReady}>{t("tool.butterfly")}</button>
                  {history.length ? <button className="btn small ghost" onClick={undo}>{t("tool.undo")}</button> : null}
                  <span className="m-tools-sep" />
                  {savedId && !canEdit ? (
                    <button className="btn small" onClick={() => void save({ asNew: true })} disabled={saving}>{t("tool.remix")}</button>
                  ) : (
                    <button className="btn small" onClick={() => void save()} disabled={saving}>{saving ? t("tool.saving") : t("tool.save")}</button>
                  )}
                  <button className="btn small" onClick={() => void share()}>{t("tool.share")}</button>
                  <div className="m-menu">
                    <button className="btn small" onClick={() => setExportOpen((o) => !o)} aria-expanded={exportOpen} aria-haspopup="menu" disabled={!!exporting}>{exporting ? (exporting.startsWith("gif") ? `Making GIF ${exporting.slice(4)}` : "…") : t("tool.export")}</button>
                    {exportOpen ? (
                      <div className="m-menu-list" role="menu">
                        <button role="menuitem" onClick={() => void doExport("png")}>Picture of the stage (PNG)</button>
                        <button role="menuitem" onClick={() => void doExport("gif")}>Animation of the run (GIF)</button>
                        <button role="menuitem" onClick={() => void doExport("csv")}>Numbers over time (CSV)</button>
                        <button role="menuitem" onClick={() => void doExport("md")}>The model, written out (Markdown)</button>
                        {embedCode ? (
                          <label className="m-small">
                            <span className="label">Embed in a page</span>
                            <textarea readOnly rows={3} value={embedCode} onFocus={(e) => e.currentTarget.select()} aria-label="Embed code" />
                          </label>
                        ) : (
                          <p className="m-small muted" style={{ padding: "6px 10px", margin: 0 }}>Save the world to get embed code.</p>
                        )}
                      </div>
                    ) : null}
                  </div>
                  {savedId ? <button className="btn small ghost" onClick={() => void openHistory()} aria-expanded={historyOpen}>{t("tool.history")}</button> : null}
                  {worldId ? <button className="btn small ghost" onClick={() => setNotesOpen((o) => !o)} aria-expanded={notesOpen}>Notes</button> : null}
                  {worldId && me ? (
                    <div className="m-menu">
                      <button className="btn small ghost" onClick={() => void openCollect()} aria-expanded={collectOpen} aria-haspopup="menu">Collect</button>
                      {collectOpen ? (
                        <div className="m-menu-list" role="menu">
                          {collections === null ? <p className="m-small muted" style={{ padding: "6px 10px", margin: 0 }}>Loading…</p> : collections.map((c) => (
                            <button role="menuitem" key={c.id} onClick={() => void collect(c.id)} disabled={c.worldIds.includes(worldId)}>{c.title}{c.worldIds.includes(worldId) ? " ✓" : ""}</button>
                          ))}
                          <button role="menuitem" onClick={() => void collect(null)}>New collection…</button>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                  {savedId && !canEdit ? <button className="btn small ghost" onClick={() => void reportWorld()}>Report</button> : null}
                  {savedId && canEdit ? (
                    <button className="btn small ghost" onClick={() => void togglePublish()} aria-pressed={published}>{published ? t("tool.published") : t("tool.publish")}</button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {branch ? (
              <div className="m-branch-banner" role="status">
                Branched at {branch.from.toFixed(2).replace(/\.?0+$/, "")} · changes now apply from that moment. Press play to see the new path.
              </div>
            ) : null}

            {lastChange && !preview ? (
              <div className="m-change" role="status">
                <span className="label">{t("change.title")} · {t("tool.whatif")} {lastChange.request}</span>
                <ul className="m-change-list">
                  {(lastChange.lines.length ? lastChange.lines : ["No change was needed."]).map((l) => <li key={l}>{l}</li>)}
                </ul>
                <div className="m-row">
                  {history.length ? <button className="btn small" onClick={undo}>{t("change.undo")}</button> : null}
                  <button className="btn small ghost" onClick={() => setLastChange(null)} aria-label="Hide what changed">×</button>
                </div>
              </div>
            ) : null}

            {sourceOpen ? <Inspector program={program} changed={lastChange?.names ?? new Set()} /> : null}

            {preview ? (
              <section className="m-preview" aria-label="Proposed change">
                <div className="m-preview-head">
                  <span className="label">What if {preview.request}</span>
                  {preview.running ? <span className="muted m-small">Rewriting the rules…</span> : null}
                </div>
                {preDiff ? (
                  preDiff.length ? (
                    <ul className="m-change-list">
                      {preDiff.map((l) => <li key={l}>{l}</li>)}
                    </ul>
                  ) : <p className="m-small">No change was needed.</p>
                ) : null}
                <pre className="m-preview-code mono">{preview.text || " "}</pre>
                {preview.note ? <p className="m-notice">{preview.note}</p> : null}
                <div className="m-row">
                  <button className="btn small primary" onClick={acceptWhatIf} disabled={!preview.final || preview.ok === false}>Apply</button>
                  {preview.ok === false ? <button className="btn small" onClick={() => void runWhatIf(preview.request)}>Try again</button> : null}
                  <button className="btn small ghost" onClick={() => { abort.current?.abort(); setPreview(null); }}>Discard</button>
                </div>
              </section>
            ) : null}

            {explainOpen ? (
              <section className="m-explain-pop" aria-label="Ask why">
                <form className="m-row" onSubmit={(e) => { e.preventDefault(); void explain(); }}>
                  <input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Why did that happen?" aria-label="Your question" />
                  <button className="btn small primary" type="submit" disabled={explaining || !question.trim()}>{explaining ? "Thinking…" : "Ask"}</button>
                </form>
                {answer?.failed ? (
                  <p className="m-notice" role="alert">{answer.a}</p>
                ) : answer ? (
                  <div className="m-answer">
                    <span className="label">{answer.q}</span>
                    <p>{answer.a}</p>
                  </div>
                ) : <p className="m-small muted">Answers come from this world’s rules and the numbers at the playhead.</p>}
              </section>
            ) : null}

            {historyOpen ? (
              <section className="m-history" aria-label="Version history">
                <span className="label">Earlier versions</span>
                {versions === null ? <p className="m-small muted">Loading…</p> : versions.length ? (
                  <ol>
                    {versions.map((v, i) => (
                      <li key={`${v.at}-${i}`}>
                        <span>{v.title} <span className="muted m-small">· saved {new Date(v.at).toLocaleString()}</span></span>
                        <button className="btn small" onClick={() => restore(v)}>Restore</button>
                      </li>
                    ))}
                  </ol>
                ) : <p className="m-small muted">No earlier versions yet. Each save that changes the world keeps the previous one here.</p>}
              </section>
            ) : null}
            {notesOpen && worldId ? <Notes worldId={worldId} store={store} /> : null}
            {butterflyOpen ? <Butterfly program={program} state={liveState} /> : null}
            {rolesOpen ? <Roles program={program} snapshot={() => snapshot(store)} /> : null}

            <div className={`m-worlds${forks.length ? " split" : ""}`}>
              <div className="m-world-cell">
                {forks.length ? <span className="m-cell-label">World A</span> : null}
                <WorldShell key={shellKey} program={program} streaming={streaming} store={store} initialState={initialState} onState={onState} onParse={onParse} label="World A" worldId={worldId} />
              </div>
              {forks.map((f) => (
                <div className="m-world-cell" key={f.key}>
                  <div className="m-cell-head">
                    <span className="m-cell-label">{f.label}</span>
                    <button className="btn small ghost" onClick={() => setForks((all) => all.filter((x) => x.key !== f.key))} aria-label={`Close ${f.label}`}>Close</button>
                  </div>
                  <ForkDiff base={liveState} fork={f.live} />
                  <WorldShell
                    program={program}
                    streaming={false}
                    store={f.store}
                    initialState={f.state}
                    compact
                    hideTimeline
                    onState={(raw) => {
                      const b = bindings(raw);
                      setForks((all) => all.map((x) => (x.key === f.key ? { ...x, live: b } : x)));
                    }}
                    label={f.label}
                  />
                </div>
              ))}
            </div>
            {ready && ground ? <DataLookups ground={ground} /> : null}
            {ready ? <Receipt program={program} /> : null}
          </>
        ) : null}
      </main>
      {toast ? <div className="m-toast" role="status">{toast}</div> : null}
    </div>
  );
}

function ForkDiff({ base, fork }: { base: Record<string, unknown>; fork: Record<string, unknown> }) {
  const d = diffBindings(base, fork);
  if (!d.length) return <p className="m-diff muted">Same as World A. Change a control below to compare.</p>;
  return (
    <p className="m-diff">
      {d.map((x) => (
        <span key={x.name}>
          {prettyName(x.name)}: <s>{prettyValue(x.from)}</s> <b>{prettyValue(x.to)}</b>
        </span>
      ))}
    </p>
  );
}
