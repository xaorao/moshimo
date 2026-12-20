"use client";

import { announceBrowserChange, useBrowserValue } from "@/lib/browser";
import { useT } from "@/lib/i18n";

import { useEffect, useRef, useState } from "react";
import { useTriggerAction } from "@openuidev/react-lang";
import { nodes } from "../specs";
import { resolveRef, type Moment } from "../runtime";
import { useWorld, useWorldMeta, useWorldStore } from "./context";
import { formatValue } from "./format";

type Props = Record<string, unknown>;

export function ExplainView({ props }: { props: Props }) {
  return (
    <section className="m-explain">
      <h3 className="display">{String(props.title ?? "")}</h3>
      <p>{String(props.text ?? "")}</p>
    </section>
  );
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function momentOf(v: unknown): Moment {
  if (typeof v === "number") return v;
  if (v === "end" || v === "peak" || v === "low" || v === "start") return v;
  return "end";
}

export function ChallengeView({ props }: { props: Props }) {
  const question = String(props.question ?? "");
  const ref = String(props.ref ?? "");
  const at = momentOf(props.at);
  const tolerance = typeof props.tolerance === "number" && props.tolerance > 0 ? props.tolerance : 0.1;
  const unit = props.unit ? String(props.unit) : "";
  const key = `${ref}@${String(at)}`;
  const t = useT();
  const store = useWorldStore();
  const prediction = useWorld((s) => s.predictions[key]);
  const engines = useWorld((s) => s.engines);
  const progress = useWorld((s) => s.progress);
  const [draft, setDraft] = useState("");
  const streak = useBrowserValue(STREAK_KEY, () => Number(localStorage.getItem(STREAK_KEY) ?? "0") || 0, 0);
  const actual = resolveRef(engines, ref, 1, at).value;
  const revealed = !!prediction && actual !== null && (prediction.actual !== undefined || progress >= 1);
  const meta = useWorldMeta();
  const sent = useRef<string | null>(null);
  useEffect(() => {
    if (!revealed || !prediction || prediction.actual !== undefined || actual === null) return;
    const stamp = `${key}:${prediction.guess}:${actual}`;
    if (sent.current === stamp) return;
    sent.current = stamp;
    const err = Math.abs(prediction.guess - actual) / Math.max(Math.abs(actual), 1e-9);
    const correct = err <= tolerance;
    try {
      const prev = Number(localStorage.getItem(STREAK_KEY) ?? "0") || 0;
      localStorage.setItem(STREAK_KEY, String(correct ? prev + 1 : 0));
    } catch {}
    store.getState().settle(key, actual, correct);
    announceBrowserChange();
    if (meta.worldId && meta.program) {
      const state = meta.stateNow?.() ?? {};
      const branched = Object.values(store.getState().overrides).some((o) => Object.keys(o).length > 0);
      const guess = prediction.guess;
      const worldId = meta.worldId;
      void sha256(meta.program)
        .then((programHash) => fetch("/api/predictions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ worldId, key, guess, state, programHash, branched }) }))
        .catch(() => undefined);
    }
  }, [revealed, prediction, actual, key, tolerance, meta, store]);
  const fa = formatValue(actual, { unit });
  const fg = prediction ? formatValue(prediction.guess, { unit }) : null;
  const errPct = prediction && actual !== null ? (Math.abs(prediction.guess - actual) / Math.max(Math.abs(actual), 1e-9)) * 100 : null;
  const step = !prediction ? 0 : !revealed ? 1 : 2;
  return (
    <section className={`m-challenge${revealed ? (prediction?.correct ? " right" : " wrong") : ""}`}>
      <div className="m-challenge-top">
        <span className="label">{t("world.predict")}</span>
        <ol className="m-pstep" aria-label="Prediction steps">
          {(["pstep.guess", "pstep.watch", "pstep.learn"] as const).map((k, i) => (
            <li key={k} className={i < step ? "done" : i === step ? "now" : undefined} aria-current={i === step ? "step" : undefined}>{t(k)}</li>
          ))}
        </ol>
      </div>
      <p className="m-challenge-q">{question}</p>
      {!prediction ? (
        <form
          className="m-challenge-form"
          onSubmit={(e) => {
            e.preventDefault();
            const g = Number(draft);
            if (!Number.isFinite(g)) return;
            store.getState().predict(key, g);
            store.getState().setProgress(0);
            store.getState().play();
          }}
        >
          <input className="num" inputMode="decimal" placeholder={t("world.guess")} aria-label={t("world.guess")} value={draft} onChange={(e) => setDraft(e.target.value)} />
          {unit ? <span className="m-unit">{unit}</span> : null}
          <button className="btn small primary" type="submit" disabled={draft.trim() === "" || !Number.isFinite(Number(draft))}>
            {t("world.lockIn")}
          </button>
        </form>
      ) : !revealed ? (
        <p className="muted">You said {fg?.text} {fg?.unit}. Watch what happens…</p>
      ) : (
        <div className="m-challenge-result" role="status">
          <p>
            <strong>{prediction.correct ? "Close." : "Not quite."}</strong> You said {fg?.text} {fg?.unit}; the world gave {fa.text} {fa.unit}
            {errPct !== null ? ` (${errPct < 1 ? "<1" : Math.round(errPct)}% off, within ${Math.round(tolerance * 100)}% counts).` : "."}
          </p>
          {actual !== null ? <GuessMeter guess={prediction.guess} actual={actual} tolerance={tolerance} /> : null}
          {prediction.correct && streak > 1 ? <p className="m-streak">{streak} {t("pstep.streak")}</p> : null}
          <button
            className="btn small ghost"
            type="button"
            onClick={() => {
              const next = { ...store.getState().predictions };
              delete next[key];
              store.setState({ predictions: next });
              setDraft("");
            }}
          >
            Try another prediction
          </button>
        </div>
      )}
    </section>
  );
}

const STREAK_KEY = "moshimo.predict.streak";

function GuessMeter({ guess, actual, tolerance }: { guess: number; actual: number; tolerance: number }) {
  const band = Math.abs(actual) * tolerance;
  const lo = Math.min(guess, actual - band);
  const hi = Math.max(guess, actual + band);
  const pad = (hi - lo || Math.abs(actual) || 1) * 0.15;
  const a = lo - pad;
  const b = hi + pad;
  const x = (v: number) => `${((v - a) / (b - a)) * 100}%`;
  return (
    <div className="m-gmeter" aria-hidden="true">
      <span className="m-gmeter-band" style={{ left: x(actual - band), width: `calc(${x(actual + band)} - ${x(actual - band)})` }} />
      <span className="m-gmeter-mark actual" style={{ left: x(actual) }}><i>world</i></span>
      <span className="m-gmeter-mark guess" style={{ left: x(guess) }}><i>you</i></span>
    </div>
  );
}

const KIND_KEY = { sourced: "world.sourced", estimated: "world.estimated", derived: "world.derived" } as const;

export function readableFormula(f: string): string {
  return f
    .replace(/\[([^\]]+)\]/g, "$1")
    .replace(/\bRandNormal\(\s*([^,()]+?)\s*,\s*([^()]+?)\s*\)/g, "random (about $1 ± $2)")
    .replace(/\bRand\(\)/g, "random 0–1")
    .replace(/\bIfThenElse\b/g, "if")
    .replace(/\b(Years|Months|Weeks|Days|Hours|Minutes|Seconds)\(\)/g, (_, u: string) => u.toLowerCase())
    .replace(/\bMin\b/g, "min")
    .replace(/\bMax\b/g, "max")
    .replace(/\s*\*\s*/g, " × ")
    .replace(/\s*\/\s*/g, " ÷ ")
    .replace(/\s*<-\s*/g, " becomes ");
}

export function RealityCheckView({ props }: { props: Props }) {
  const equations = Array.isArray(props.equations) ? props.equations.map(String) : [];
  const assumptions = nodes(props.assumptions).map((a) => String(a.props.text ?? ""));
  const sources = nodes(props.sources).map((s) => ({ label: String(s.props.label ?? ""), url: s.props.url ? String(s.props.url) : undefined }));
  const limits = Array.isArray(props.limits) ? props.limits.map(String) : [];
  const t = useT();
  const models = useWorld((s) => s.models);
  const engines = useWorld((s) => s.engines);
  const inputs = Object.entries(models).flatMap(([id, m]) => m.inputs.map((i) => ({ ...i, engine: id, stock: m.nodes.some((n) => n.name === i.name && n.type === "stock") })));
  const progress = useWorld((s) => s.progress);
  const timing = Object.entries(engines).map(([id, e]) => (e.status === "ready" ? `${id}: ${e.result.times.length} ${e.result.times.length === 1 ? "step" : "steps"} in ${Math.max(1, Math.round(e.ms))} ms` : null)).filter(Boolean);
  return (
    <section className="m-reality" aria-label="Reality check">
      <h3 className="display">{t("world.reality")}</h3>
      {equations.length ? (
        <div className="m-rc-block">
          <span className="label">{t("world.how")}</span>
          <ul className="m-eqs">
            {equations.map((e, i) => (
              <li key={i} className="mono">{e}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {inputs.length ? (
        <div className="m-rc-block">
          <span className="label">{t("world.inputs")}</span>
          <ul className="m-inputs">
            {inputs.map((i) => {
              const live = typeof i.value === "string" ? resolveRef(engines, `${i.engine}.${i.name}`, progress, i.stock ? "start" : "now").value : null;
              const f = typeof i.value === "number" ? formatValue(i.value, { unit: i.units }) : live !== null ? formatValue(live, { unit: i.units }) : null;
              const kind = i.provenance?.kind ?? (typeof i.value === "string" ? "derived" : "setting");
              return (
                <li key={`${i.engine}.${i.name}`}>
                  <div className="m-input-head">
                    <span className="m-input-name">{i.name}</span>
                    <span className={`m-prov ${kind}`}>{kind === "setting" ? t("world.setting") : t(KIND_KEY[kind])}</span>
                    <span className="m-input-value">{f ? <span className="num">{f.text}{f.unit ? ` ${f.unit}` : ""}</span> : <span className="muted">—</span>}</span>
                  </div>
                  {typeof i.value === "string" && i.value.trim() ? (
                    <p className="m-prov-text m-formula-line"><span className="muted">{i.stock ? t("world.startsAt") : t("world.formula")}: </span>{readableFormula(i.value)}</p>
                  ) : null}
                  {i.provenance ? (
                    <p className="m-prov-text">
                      {i.provenance.url ? <a href={i.provenance.url} target="_blank" rel="noreferrer">{i.provenance.text}</a> : i.provenance.text}
                      {i.provenance.fetched ? <span className="muted"> · {i.provenance.fetched}</span> : null}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {assumptions.length ? (
        <div className="m-rc-block">
          <span className="label">{t("world.assumptions")}</span>
          <ul>
            {assumptions.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {limits.length ? (
        <div className="m-rc-block">
          <span className="label">{t("world.limits")}</span>
          <ul>
            {limits.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {sources.length ? (
        <div className="m-rc-block">
          <span className="label">{t("world.sources")}</span>
          <ul>
            {sources.map((s, i) => (
              <li key={i}>{s.url ? <a href={s.url} target="_blank" rel="noreferrer">{s.label}</a> : s.label}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {timing.length ? <p className="m-small muted">Computed by the engine on this device · {timing.join(" · ")}</p> : null}
    </section>
  );
}

export function SuggestView({ props }: { props: Props }) {
  const trigger = useTriggerAction();
  const store = useWorldStore();
  const label = String(props.label ?? "Try this");
  return (
    <button
      type="button"
      className="m-suggest"
      onClick={() => {
        void trigger(label, undefined, props.action as never);
        store.getState().setProgress(0);
        store.getState().play();
      }}
    >
      <span aria-hidden="true">→</span> {label}
    </button>
  );
}
