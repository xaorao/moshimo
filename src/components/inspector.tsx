"use client";

import { useMemo, useState } from "react";
import { useT } from "@/lib/i18n";
import { programStats, statementsOf } from "@/world/inspect";

export function Receipt({ program }: { program: string }) {
  const t = useT();
  const s = useMemo(() => programStats(program), [program]);
  return (
    <p className="m-receipt mono" aria-label="How this world is made">
      <span>{t("rcpt.openui")} · {s.statements} {t("insp.statements")}</span>
      <span>{s.engines} {t(s.engines === 1 ? "rcpt.engine1" : "rcpt.engines")}</span>
      {s.sourced ? <span className="m-rc-sourced">{s.sourced} {t("rcpt.sourced")}</span> : null}
      {s.estimated ? <span className="m-rc-estimated">{s.estimated} {t("rcpt.estimated")}</span> : null}
      {s.derived ? <span className="m-rc-derived">{s.derived} {t("rcpt.derived")}</span> : null}
    </p>
  );
}

export function Inspector({ program, changed }: { program: string; changed: Set<string> }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const s = useMemo(() => programStats(program), [program]);
  const names = useMemo(() => new Map(statementsOf(program).map((x) => [x.name, true])), [program]);
  const lines = program.split("\n").filter((l) => l.trim());
  const copy = async () => {
    await navigator.clipboard.writeText(program).catch(() => undefined);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };
  return (
    <section className="m-inspector" aria-label={t("insp.title")}>
      <div className="m-insp-head">
        <span className="label">{t("insp.title")}</span>
        <button className="btn small ghost" onClick={() => void copy()}>{copied ? t("insp.copied") : t("insp.copy")}</button>
      </div>
      <p className="m-small muted">{t("insp.note")}</p>
      <ul className="m-insp-stats">
        <li><b>{s.statements}</b> {t("insp.statements")}</li>
        <li><b>{s.engines}</b> {t(s.engines === 1 ? "insp.engine1" : "insp.engines")}</li>
        <li><b>{s.controls}</b> {t("insp.controls")}</li>
        <li><b>{s.state}</b> {t("insp.state")}</li>
      </ul>
      <p className="m-insp-parts mono">
        {s.components.map((c) => (
          <span key={c.name}>{c.name}{c.count > 1 ? ` ×${c.count}` : ""}</span>
        ))}
      </p>
      <ol className="m-insp-code mono">
        {lines.map((l, i) => {
          const name = l.slice(0, Math.max(0, l.indexOf("="))).trim();
          const hot = names.has(name) && changed.has(name);
          return (
            <li key={i} className={hot ? "hot" : undefined}>
              <code>{l}</code>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export const BUILD_STEPS = [
  { key: "step.read", phases: ["understanding"] },
  { key: "step.ground", phases: ["grounding"] },
  { key: "step.build", phases: ["building"] },
  { key: "step.check", phases: ["checking", "repairing"] },
] as const;

export function BuildSteps({ phase, parts }: { phase: string; parts: number }) {
  const t = useT();
  const at = BUILD_STEPS.findIndex((s) => (s.phases as readonly string[]).includes(phase));
  return (
    <ol className="m-steps" aria-label="Building steps">
      {BUILD_STEPS.map((s, i) => (
        <li key={s.key} className={i < at ? "done" : i === at ? "now" : undefined} aria-current={i === at ? "step" : undefined}>
          <span className="m-step-n mono">{i < at ? "✓" : i + 1}</span>
          <span>
            {t(s.key)}
            {s.key === "step.build" && i === at && parts > 0 ? <span className="muted mono"> · {parts} {t("step.parts")}</span> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}
