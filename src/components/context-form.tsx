"use client";

import { useT } from "@/lib/i18n";

import { useState } from "react";

export interface ContextQuestion {
  id: string;
  label: string;
  kind: "number" | "text" | "choice";
  options: string[];
  suggested: string;
  why: string;
}

export function ContextForm({ questions, onSubmit, onSkip }: { questions: ContextQuestion[]; onSubmit: (a: { label: string; value: string }[]) => void; onSkip: () => void }) {
  const t = useT();
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(questions.map((q) => [q.id, q.suggested])));
  return (
    <form
      className="m-context"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(questions.map((q) => ({ label: q.label, value: values[q.id] ?? q.suggested })));
      }}
    >
      <h2 className="display">{t("ctx.title")}</h2>
      <p className="muted m-small">{t("ctx.note")}</p>
      <div className="m-context-grid">
        {questions.map((q) => (
          <label key={q.id} className="m-context-q">
            <span className="m-context-label">{q.label}</span>
            {q.kind === "choice" && q.options.length ? (
              <span className="m-choice-row" role="radiogroup" aria-label={q.label}>
                {q.options.map((o) => (
                  <button type="button" key={o} role="radio" aria-checked={values[q.id] === o} className={`m-chip${values[q.id] === o ? " on" : ""}`} onClick={() => setValues((v) => ({ ...v, [q.id]: o }))}>
                    {o}
                  </button>
                ))}
              </span>
            ) : (
              <input className={q.kind === "number" ? "num" : ""} inputMode={q.kind === "number" ? "decimal" : "text"} value={values[q.id] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [q.id]: e.target.value }))} />
            )}
            <span className="m-hint">{q.why}</span>
          </label>
        ))}
      </div>
      <div className="m-row">
        <button className="btn primary" type="submit">{t("ctx.build")}</button>
        <button className="btn ghost" type="button" onClick={onSkip}>{t("ctx.skip")}</button>
      </div>
    </form>
  );
}
