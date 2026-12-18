"use client";

import { useEffect, useId, useState } from "react";
import * as RSlider from "@radix-ui/react-slider";
import { useRenderNode, useStateField } from "@openuidev/react-lang";
import { nodes } from "../specs";
import { trim } from "./format";

type Props = Record<string, unknown>;

function decimalsOf(step: number): number {
  if (!Number.isFinite(step) || step <= 0) return 2;
  const s = String(step);
  const i = s.indexOf(".");
  return i < 0 ? 0 : Math.min(6, s.length - i - 1);
}

export function SliderView({ props }: { props: Props }) {
  const label = String(props.label ?? "Value");
  const min = Number(props.min ?? 0);
  const max = Number(props.max ?? 100);
  const step = Number(props.step ?? 1) || 1;
  const unit = props.unit ? String(props.unit) : "";
  const field = useStateField(label, props.value as never);
  const raw = Number(field.value);
  const value = Number.isFinite(raw) ? Math.min(max, Math.max(min, raw)) : min;
  const marks = nodes(props.marks).map((m) => ({ value: Number(m.props.value), label: String(m.props.label ?? "") })).filter((m) => Number.isFinite(m.value) && m.value >= min && m.value <= max);
  const digits = decimalsOf(step);
  const placed = (() => {
    const sorted = [...marks].sort((x, y) => x.value - y.value).map((m) => ({ ...m, pos: ((m.value - min) / (max - min || 1)) * 100, start: 0, width: 0, row: 0 }));
    const lastEnd = [-Infinity, -Infinity];
    for (const m of sorted) {
      m.width = Math.max(6, m.label.length * 3.4 + 1);
      const ideal = Math.min(100 - m.width, Math.max(0, m.pos - m.width / 2));
      const nudged = Math.max(ideal, lastEnd[0] + 1.5);
      if (nudged + m.width <= 100 && nudged - m.pos <= m.width * 0.6) {
        m.start = nudged;
        m.row = 0;
      } else {
        m.start = Math.max(ideal, lastEnd[1] + 1.5);
        m.row = 1;
      }
      lastEnd[m.row] = m.start + m.width;
    }
    return sorted;
  })();
  const [draft, setDraft] = useState<string | null>(null);
  const id = useId();

  const commit = (v: number) => {
    if (!Number.isFinite(v)) return;
    const snapped = Math.round((v - min) / step) * step + min;
    const clamped = Math.min(max, Math.max(min, Number(snapped.toFixed(digits))));
    field.setValue(clamped as never);
  };

  const onSlide = (v: number) => {
    const span = max - min || 1;
    const near = marks.find((m) => Math.abs(m.value - v) / span < 0.012);
    commit(near ? near.value : v);
  };

  return (
    <div className="m-slider" data-control={label}>
      <div className="m-slider-head">
        <label htmlFor={id} className="m-slider-label">{label}</label>
        <span className="m-slider-value">
          <input
            id={`${id}-n`}
            aria-label={`${label} value`}
            className="num"
            inputMode="decimal"
            value={draft ?? trim(value, digits)}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => {
              if (draft !== null) commit(Number(draft));
              setDraft(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                commit(Number(draft ?? value));
                setDraft(null);
                (e.target as HTMLInputElement).blur();
              }
              if (e.key === "Escape") setDraft(null);
            }}
          />
          {unit ? <span className="m-unit">{unit}</span> : null}
        </span>
      </div>
      <RSlider.Root className="m-slider-root" min={min} max={max} step={step} value={[value]} onValueChange={(v) => onSlide(v[0])} aria-label={label}>
        <RSlider.Track className="m-slider-track">
          <RSlider.Range className="m-slider-range" />
        </RSlider.Track>
        <RSlider.Thumb id={id} className="m-slider-thumb" aria-label={label} aria-valuetext={`${trim(value, digits)} ${unit}`} />
      </RSlider.Root>
      {marks.length ? (
        <div className={`m-slider-marks${placed.some((m) => m.row === 1) ? " two" : ""}`}>
          {placed.map((m) => (
            <span key={`t${m.value}`} className="m-mark-tick" style={{ left: `${m.pos}%` }} aria-hidden="true" />
          ))}
          {placed.map((m) => (
            <button
              type="button"
              key={`${m.value}-${m.label}`}
              className={`m-mark${m.row === 1 ? " low" : ""}${Math.abs(m.value - value) < step / 2 ? " on" : ""}`}
              style={{ left: `${m.start}%`, width: `${m.width}%` }}
              onClick={() => commit(m.value)}
              aria-label={`Set ${label} to ${m.label} (${m.value}${unit ? " " + unit : ""})`}
            >
              {m.label}
            </button>
          ))}
        </div>
      ) : null}
      {props.hint ? <p className="m-hint">{String(props.hint)}</p> : null}
    </div>
  );
}

export function ToggleView({ props }: { props: Props }) {
  const label = String(props.label ?? "");
  const field = useStateField(label, props.value as never);
  const on = field.value === true;
  const id = useId();
  return (
    <div className="m-toggle-row" data-control={label}>
      <button type="button" role="switch" aria-checked={on} aria-labelledby={id} className={`m-toggle${on ? " on" : ""}`} onClick={() => field.setValue(!on as never)}>
        <span className="m-toggle-knob" />
      </button>
      <span id={id} className="m-toggle-label" onClick={() => field.setValue(!on as never)}>{label}</span>
      {props.hint ? <p className="m-hint">{String(props.hint)}</p> : null}
    </div>
  );
}

export function ChoiceView({ props }: { props: Props }) {
  const label = String(props.label ?? "");
  const field = useStateField(label, props.value as never);
  const options = Array.isArray(props.options) ? props.options.map(String) : [];
  const current = String(field.value ?? options[0] ?? "");
  const first = options[0];
  useEffect(() => {
    if ((field.value === undefined || field.value === null) && first) field.setValue(first as never);
  }, [field, first]);
  return (
    <fieldset className="m-choice" data-control={label}>
      <legend className="m-slider-label">{label}</legend>
      <div className="m-choice-row" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button key={o} type="button" role="radio" aria-checked={o === current} className={`m-chip${o === current ? " on" : ""}`} onClick={() => field.setValue(o as never)}>
            {o.replace(/[-_]+/g, " ")}
          </button>
        ))}
      </div>
      {props.hint ? <p className="m-hint">{String(props.hint)}</p> : null}
    </fieldset>
  );
}

export function GroupView({ props }: { props: Props }) {
  const renderNode = useRenderNode();
  return (
    <section className="m-group">
      <h3 className="label">{String(props.title ?? "")}</h3>
      <div className="m-group-body">{renderNode(props.controls)}</div>
    </section>
  );
}
