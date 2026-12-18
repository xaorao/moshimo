"use client";

import { useT, type Key } from "@/lib/i18n";

import { useIsStreaming, useRenderNode } from "@openuidev/react-lang";
import { isNode } from "../specs";

type Props = Record<string, unknown>;

const MODE_KEY: Record<string, Key> = { understand: "mode.understand", experiment: "mode.experiment", rehearse: "mode.rehearse" };

export function WorldView({ props }: { props: Props }) {
  const t = useT();
  const renderNode = useRenderNode();
  const streaming = useIsStreaming();
  const mode = String(props.mode ?? "understand");
  const controls = Array.isArray(props.controls) ? props.controls : [];
  const outcomes = Array.isArray(props.outcomes) ? props.outcomes.filter(isNode) : [];
  const WIDE = new Set(["Chart", "Spread", "Causes", "Ledger", "Ranking"]);
  const side = outcomes.filter((n) => !WIDE.has(n.typeName));
  const wideOut = outcomes.filter((n) => WIDE.has(n.typeName));
  const learn = Array.isArray(props.learn) ? props.learn.filter(isNode) : [];
  const suggestions = learn.filter((n) => n.typeName === "Suggest");
  const reality = learn.filter((n) => n.typeName === "RealityCheck");
  const teach = learn.filter((n) => n.typeName === "Explain" || n.typeName === "Challenge");
  const stageType = isNode(props.stage) ? props.stage.typeName : "";
  const wide = stageType === "Room" || stageType === "Paths";
  return (
    <article className={`m-world mode-${mode}${wide ? " wide" : ""}`} aria-busy={streaming}>
      <header className="m-world-head">
        <span className={`m-mode ${mode}`}>{MODE_KEY[mode] ? t(MODE_KEY[mode]) : mode}</span>
        <h1 className="display m-world-title">{String(props.title ?? "")}</h1>
        {props.question ? <p className="m-world-q">{String(props.question)}</p> : null}
      </header>
      <div className="m-engines">{renderNode(props.engines)}</div>
      <div className="m-world-grid">
        <aside className="m-panel m-controls" aria-label="Controls">
          {controls.length ? <h2 className="label">{t("world.change")}</h2> : null}
          <div className="m-panel-body">{renderNode(controls)}</div>
          {suggestions.length ? (
            <div className="m-suggests">
              <h2 className="label">{t("world.try")}</h2>
              {renderNode(suggestions)}
            </div>
          ) : null}
        </aside>
        <section className="m-stage-wrap" aria-label="World">
          {props.stage ? renderNode(props.stage) : <div className="m-stage m-stage-empty" />}
          {wideOut.length ? <div className="m-wide-outcomes">{renderNode(wideOut)}</div> : null}
        </section>
        <aside className="m-panel m-outcomes" aria-label="Outcomes">
          {side.length ? <h2 className="label">{t("world.watch")}</h2> : null}
          <div className="m-panel-body">{renderNode(side)}</div>
        </aside>
      </div>
      {teach.length || reality.length ? (
        <div className="m-learn">
          {teach.length ? <div className="m-learn-main">{renderNode(teach)}</div> : null}
          {reality.length ? <div className="m-learn-side">{renderNode(reality)}</div> : null}
        </div>
      ) : null}
    </article>
  );
}

export function Inline({ props, name }: { props: Props; name: string }) {
  void props;
  void name;
  return null;
}
