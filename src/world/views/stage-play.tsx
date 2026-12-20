"use client";

import { aiHeaders } from "@/lib/ai-settings";

import { useEffect, useMemo, useRef, useState } from "react";
import { decide, payoff, type GameSpec, type Move, type StrategyName } from "@/engines/games";
import { solveDecision } from "@/engines/decision";
import { mulberry32 } from "@/engines/rng";
import type { RunResult } from "@/engines/types";
import { nodes } from "../specs";
import { timeAt } from "../runtime";
import { useWorld, useWorldStore } from "./context";
import { formatValue, trim } from "./format";
import { textWidth, useStageScale, wrapText } from "./stage-scale";

type Props = Record<string, unknown>;
const W = 800;
const H = 400;

function useEngineProps(engineId: string, typeName: string): Props | null {
  const jobs = useWorld((s) => s.jobs[engineId]) as { kind: string; spec: unknown } | undefined;
  void typeName;
  return (jobs?.spec as Props) ?? null;
}

function Figure({ x, y, tone, mirror }: { x: number; y: number; tone: string; mirror?: boolean }) {
  return (
    <g transform={`translate(${x},${y}) scale(${mirror ? -1 : 1},1)`} className="m-person">
      <circle cx={0} cy={-70} r={16} style={{ fill: "var(--porcelain)", stroke: "var(--sumi)" }} />
      <path d="M-22,-50 Q0,-60 22,-50 L26,10 L-26,10 Z" style={{ fill: tone, stroke: "var(--sumi)" }} />
      <path d="M20,-40 L48,-14" style={{ stroke: "var(--sumi)", strokeWidth: 2 }} />
    </g>
  );
}

function strategyLabel(id: string): string {
  return id.replace(/[-_]+/g, " ").trim();
}

export function TabletopView({ props }: { props: Props }) {
  const engineId = String(props.engine ?? "");
  const st = useWorld((s) => s.engines[engineId]);
  const progress = useWorld((s) => s.progress);
  const specRaw = useEngineProps(engineId, "Game") as unknown as GameSpec | null;
  const [mode, setMode] = useState<"watch" | "play">("watch");
  const [mine, setMine] = useState<Move[]>([]);
  const [theirs, setTheirs] = useState<Move[]>([]);
  const [scores, setScores] = useState<[number, number][]>([]);
  const rand = useRef(mulberry32(7));
  const { attach: stageRef, k: zoom, style: stageStyle } = useStageScale<SVGSVGElement>();
  const result: RunResult | null = st && st.status === "ready" ? st.result : null;
  if (!result || !specRaw) {
    return (
      <div className="m-stage">
        <svg ref={stageRef} style={stageStyle} viewBox={`0 0 ${W} ${H}`} className="m-stage-svg" role="img" aria-label="Setting the table">
          <text x={W / 2} y={H / 2} textAnchor="middle" className="m-note">{st?.status === "error" ? "The game could not run." : "Setting the table…"}</text>
        </svg>
      </div>
    );
  }
  const spec = specRaw;
  const [p1, p2] = spec.players;
  const rounds = result.times.length;
  const shown = mode === "watch" ? Math.max(0, Math.min(rounds, Math.floor(progress * rounds + 1e-9))) : mine.length;
  const moves1 = mode === "watch" ? (result.series[`${p1.name}.move`] ?? []).slice(0, shown) : mine;
  const moves2 = mode === "watch" ? (result.series[`${p2.name}.move`] ?? []).slice(0, shown) : theirs;
  const total1 = mode === "watch" ? (shown ? result.series[`${p1.name}.score`][shown - 1] : 0) : scores.reduce((a, s) => a + s[0], 0);
  const total2 = mode === "watch" ? (shown ? result.series[`${p2.name}.score`][shown - 1] : 0) : scores.reduce((a, s) => a + s[1], 0);
  const last1 = moves1.at(-1);
  const last2 = moves2.at(-1);
  const cell = last1 === undefined || last2 === undefined ? null : `${last1 ? "d" : "c"}${last2 ? "d" : "c"}`;
  const playRound = (m: Move) => {
    if (mine.length >= spec.rounds) return;
    const opp = decide(p2.strategy as StrategyName, theirs, mine, scores.length ? scores[scores.length - 1][1] : null, Math.min(spec.payoffs.cc[1], spec.payoffs.cd[1]), rand.current);
    const pay = payoff(spec, m, opp);
    setMine([...mine, m]);
    setTheirs([...theirs, opp]);
    setScores([...scores, pay]);
  };
  const names = spec.moves;
  const k = zoom;
  const seat1 = mode === "play" ? "You" : p1.name;
  const style1 = mode === "play" ? "your choice" : strategyLabel(p1.strategy);
  const style2 = strategyLabel(p2.strategy);
  const nameY = 58 + 20 * k;
  const styleY = nameY + 16 * k;
  const seatX = (x: number, text: string, px: number) => {
    const half = textWidth(text, px) / 2 + 8;
    return Math.min(W - half, Math.max(half, x));
  };
  const cardW = 64 * k;
  const cardH = 86 * k;
  const cardTop = Math.min(250 - cardH / 2, 350 - cardH);
  return (
    <div className="m-stage m-table">
      <svg ref={stageRef} style={stageStyle} viewBox={`0 0 ${W} ${H}`} className="m-stage-svg" role="img" aria-label={`Round ${shown} of ${rounds}. ${seat1} ${total1}, ${p2.name} ${total2}.`}>
        <ellipse cx={W / 2} cy={250} rx={300} ry={60} className="m-tabletop" />
        <Figure x={170} y={230} tone="var(--indigo)" />
        <Figure x={630} y={230} tone="var(--vermilion)" mirror />
        <text x={170} y={58} textAnchor="middle" className="m-score num">{trim(total1, 0)}</text>
        <text x={630} y={58} textAnchor="middle" className="m-score num">{trim(total2, 0)}</text>
        <text x={seatX(170, seat1, 13 * k)} y={nameY} textAnchor="middle" className="m-stage-label">{seat1}</text>
        <text x={seatX(170, style1, 12 * k)} y={styleY} textAnchor="middle" className="m-note-sm">{style1}</text>
        <text x={seatX(630, p2.name, 13 * k)} y={nameY} textAnchor="middle" className="m-stage-label">{p2.name}</text>
        <text x={seatX(630, style2, 12 * k)} y={styleY} textAnchor="middle" className="m-note-sm">{style2}</text>
        {last1 !== undefined ? (
          <g transform={`translate(${W / 2 - 10 - cardW},${cardTop + 4 * k}) rotate(-6)`}>
            <rect width={cardW} height={cardH} rx={3} className={`m-card ${last1 ? "d" : "c"}`} />
            <text x={cardW / 2} y={cardH / 2 + 4 * k} textAnchor="middle" className="m-card-text">{names[last1]}</text>
          </g>
        ) : null}
        {last2 !== undefined ? (
          <g transform={`translate(${W / 2 + 10},${cardTop - 2 * k}) rotate(5)`}>
            <rect width={cardW} height={cardH} rx={3} className={`m-card ${last2 ? "d" : "c"}`} />
            <text x={cardW / 2} y={cardH / 2 + 4 * k} textAnchor="middle" className="m-card-text">{names[last2]}</text>
          </g>
        ) : null}
        <g transform={`translate(${W / 2 - Math.min(rounds, 40) * 6},360)`}>
          {Array.from({ length: Math.min(rounds, 40) }, (_, i) => (
            <g key={i} transform={`translate(${i * 12},0)`}>
              <rect width={9} height={9} className={`m-hist ${i < moves1.length ? (moves1[i] ? "d" : "c") : "e"}`} />
              <rect y={12} width={9} height={9} className={`m-hist ${i < moves2.length ? (moves2[i] ? "d" : "c") : "e"}`} />
            </g>
          ))}
        </g>
      </svg>
      <table className="m-payoff">
        <caption>Points each round: <span className="you">{seat1}</span> · <span className="them">{p2.name}</span></caption>
        <thead>
          <tr>
            <td className="corner"><span className="you">{seat1}</span> \ <span className="them">{p2.name}</span></td>
            {names.slice(0, 2).map((move) => (
              <th key={move} scope="col" className="them">{move}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(["c", "d"] as const).map((mineMove, row) => (
            <tr key={mineMove}>
              <th scope="row" className="you">{names[row]}</th>
              {(["c", "d"] as const).map((theirMove) => {
                const key = `${mineMove}${theirMove}` as "cc" | "cd" | "dc" | "dd";
                const [a, b] = spec.payoffs[key];
                return (
                  <td key={key} className={`num${cell === key ? " on" : ""}`}>{a} · {b}</td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="m-stage-bar">
        <div className="m-seg" role="tablist" aria-label="Mode">
          <button role="tab" aria-selected={mode === "watch"} className={mode === "watch" ? "on" : ""} onClick={() => setMode("watch")}>Watch strategies</button>
          <button
            role="tab"
            aria-selected={mode === "play"}
            className={mode === "play" ? "on" : ""}
            onClick={() => {
              setMode("play");
              setMine([]);
              setTheirs([]);
              setScores([]);
              rand.current = mulberry32(7);
            }}
          >
            Play it yourself
          </button>
        </div>
        {mode === "play" ? (
          <div className="m-play-row">
            <span className="muted m-small">Round {Math.min(mine.length + 1, spec.rounds)} of {spec.rounds}</span>
            <button className="btn small" onClick={() => playRound(0)} disabled={mine.length >= spec.rounds}>{names[0]}</button>
            <button className="btn small" onClick={() => playRound(1)} disabled={mine.length >= spec.rounds}>{names[1]}</button>
            {mine.length >= spec.rounds ? <span className="m-small">{total1 > total2 ? "You out-scored them." : total1 === total2 ? "A tie." : `${p2.name} came out ahead.`}</span> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function PathsView({ props }: { props: Props }) {
  const engineId = String(props.engine ?? "");
  const st = useWorld((s) => s.engines[engineId]);
  const job = useWorld((s) => s.jobs[engineId]) as { spec: Parameters<typeof solveDecision>[0] } | undefined;
  const solved = useMemo(() => {
    if (!job) return null;
    try {
      return solveDecision(job.spec);
    } catch {
      return null;
    }
  }, [job]);
  const { attach: stageRef, k: zoom, style: stageStyle } = useStageScale<SVGSVGElement>();
  if (!solved || !st || st.status !== "ready" || !job) {
    return (
      <div className="m-stage">
        <svg ref={stageRef} style={stageStyle} viewBox={`0 0 ${W} ${H}`} className="m-stage-svg" role="img" aria-label="Drawing the paths">
          <text x={W / 2} y={H / 2} textAnchor="middle" className="m-note">{st?.status === "error" ? "The decision could not be solved." : "Drawing the paths…"}</text>
        </svg>
      </div>
    );
  }
  const unit = job.spec.unit;
  const list = [...solved.values()];
  const root = list.find((n) => !n.parent)!;
  const depth = new Map<string, number>();
  const leaves: string[] = [];
  const walk = (id: string, d: number) => {
    depth.set(id, d);
    const n = solved.get(id)!;
    if (!n.children.length) leaves.push(id);
    n.children.forEach((c) => walk(c, d + 1));
  };
  walk(root.id, 0);
  const maxD = Math.max(...depth.values());
  const k = zoom;
  const labelPx = 13 * k;
  const valuePx = 11 * k;
  const marker = 7;
  const inset = marker + 6;
  const margin = 12;
  const baseGutter = Math.max(40, 22 * k);
  const labelOf = (id: string) => {
    const n = solved.get(id)!;
    const chance = n.probability !== undefined && n.parent && solved.get(n.parent)?.kind === "chance";
    return { text: n.label, tail: chance ? `· ${Math.round(n.probability! * 100)}%` : "" };
  };
  const valueOf = (id: string) => {
    const n = solved.get(id)!;
    const ev = formatValue(n.expected, { unit });
    const amount = `${ev.text}${ev.unit ? ` ${ev.unit}` : ""}`.replace(/ /g, "\u00a0");
    const cost = n.cost ? ` ·\u00a0costs\u00a0${formatValue(n.cost, { unit }).text.replace(/ /g, "\u00a0")}` : "";
    return `${n.children.length ? "expected " : ""}${amount}${cost}`;
  };
  const glue = (text: string, tail: string) => (tail ? `${text.replace(/ (\S+)$/, "\u00a0$1")}\u00a0${tail.replace(/ /g, "\u00a0")}` : text);
  const need = Array.from({ length: maxD + 1 }, (_, d) =>
    list.filter((n) => depth.get(n.id) === d).reduce((m, n) => {
      const l = labelOf(n.id);
      return Math.max(m, textWidth(glue(l.text, l.tail), labelPx), textWidth(valueOf(n.id), valuePx, "mono"));
    }, 0),
  );
  const fixed = (maxD + 1) * (marker + inset) + maxD * baseGutter + 2 * margin;
  const fits = (cap: number) => fixed + need.reduce((a, w) => a + Math.min(w, cap), 0) <= W;
  let lo = 40;
  let hi = Math.max(...need, 40);
  if (fits(hi)) lo = hi;
  else
    for (let it = 0; it < 30; it++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid;
      else hi = mid;
    }
  const widths = need.map((w) => Math.min(w, lo));
  const spare = Math.max(0, W - fixed - widths.reduce((a, w) => a + w, 0));
  const gutter = baseGutter + (maxD ? Math.min(spare / maxD, 110) : 0);
  const shift = Math.max(0, (spare - (gutter - baseGutter) * maxD) / 2);
  const colX: number[] = [];
  widths.forEach((w, d) => colX.push(d ? colX[d - 1] + inset + widths[d - 1] + gutter : margin + marker + shift));
  const blocks = new Map(
    list.map((n) => {
      const d = depth.get(n.id)!;
      const room = n.children.length ? widths[d] : W - margin - colX[d] - inset;
      const l = labelOf(n.id);
      const label = wrapText(glue(l.text, l.tail), room, labelPx);
      const value = wrapText(valueOf(n.id), room, valuePx, "mono");
      const above = label.length * labelPx * 1.2 + 2;
      const below = value.length * valuePx * 1.3 + 2;
      const width = Math.max(...label.map((x) => textWidth(x, labelPx)), ...value.map((x) => textWidth(x, valuePx, "mono")));
      return [n.id, { label, value, above, below, width }];
    }),
  );
  const rowGap = 14 * k;
  const stackH = leaves.reduce((a, id) => a + blocks.get(id)!.above + blocks.get(id)!.below + rowGap, 0);
  const viewH = Math.max(H, Math.ceil(stackH + 2 * margin));
  const yMap = new Map<string, number>();
  let cursor = margin + rowGap / 2 + (viewH - 2 * margin - stackH) / 2;
  for (const id of leaves) {
    const b = blocks.get(id)!;
    yMap.set(id, cursor + b.above);
    cursor += b.above + b.below + rowGap;
  }
  const yOf = (id: string): number => {
    if (yMap.has(id)) return yMap.get(id)!;
    const ys = solved.get(id)!.children.map(yOf);
    const y = (Math.min(...ys) + Math.max(...ys)) / 2;
    yMap.set(id, y);
    return y;
  };
  const xOf = (id: string) => colX[depth.get(id)!];
  const stemEnd = (id: string) => xOf(id) + inset + (solved.get(id)!.children.length ? widths[depth.get(id)!] : blocks.get(id)!.width);
  const onBest = new Set<string>();
  let cur: string | undefined = root.id;
  while (cur) {
    onBest.add(cur);
    const n: ReturnType<typeof solved.get> = solved.get(cur);
    if (!n || !n.children.length) break;
    if (n.kind === "chance") {
      n.children.forEach((c) => onBest.add(c));
      break;
    }
    cur = n.best;
  }
  return (
    <div className="m-stage m-paths">
      <svg ref={stageRef} style={{ ...stageStyle, aspectRatio: `${W} / ${viewH}` }} viewBox={`0 0 ${W} ${viewH}`} className="m-stage-svg" role="img" aria-label={`Decision: ${root.label}. Best choice: ${root.best ? solved.get(root.best)?.label : "none"}, expected ${formatValue(root.expected, { unit }).text}`}>
        {list.map((n) => {
          if (!n.parent) return null;
          const x1 = stemEnd(n.parent);
          const y1 = yOf(n.parent);
          const x2 = xOf(n.id) - marker;
          const y2 = yOf(n.id);
          const mid = (x1 + x2) / 2;
          return <path key={`e-${n.id}`} d={`M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`} className={`m-path${onBest.has(n.id) && onBest.has(n.parent) ? " best" : ""}`} />;
        })}
        {list.filter((n) => n.children.length).map((n) => (
          <line key={`s-${n.id}`} x1={xOf(n.id) + marker} x2={stemEnd(n.id)} y1={yOf(n.id)} y2={yOf(n.id)} className={`m-path${onBest.has(n.id) ? " best" : ""}`} />
        ))}
        {list.map((n) => {
          const x = xOf(n.id);
          const y = yOf(n.id);
          const b = blocks.get(n.id)!;
          return (
            <g key={n.id} transform={`translate(${x},${y})`} className={`m-dnode ${n.kind}${onBest.has(n.id) ? " best" : ""}`}>
              {n.kind === "choice" ? <rect x={-marker} y={-marker} width={marker * 2} height={marker * 2} /> : n.kind === "chance" ? <circle r={marker} /> : <path d={`M${-marker},${-marker} L${marker},0 L${-marker},${marker} Z`} />}
              <text y={-6 - (b.label.length - 1) * labelPx * 1.2} className="m-dlabel">
                {b.label.map((line, i) => (
                  <tspan key={i} x={inset} dy={i ? "1.2em" : 0}>{line}</tspan>
                ))}
              </text>
              <text y={4 + valuePx} className="m-dvalue num">
                {b.value.map((line, i) => (
                  <tspan key={i} x={inset} dy={i ? "1.3em" : 0}>{line}</tspan>
                ))}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

interface Turn {
  who: "them" | "you";
  text: string;
  scores?: { name: string; score: number; note: string }[];
  tip?: string;
}

export function RoomView({ props }: { props: Props }) {
  const engineId = String(props.engine ?? "");
  const job = useWorld((s) => s.models[engineId]);
  const conv = useWorld((s) => s.jobs[`${engineId}:conversation`]) as Props | undefined;
  void job;
  const [said, setTurns] = useState<Turn[]>([]);
  const turns = useMemo<Turn[]>(() => (said.length ? said : conv ? [{ who: "them", text: String(conv.opening ?? "") }] : []), [said, conv]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [start, setStart] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [listening, setListening] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const minutes = Number(conv?.minutes ?? 10);
  useEffect(() => {
    if (!start) return;
    const h = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(h);
  }, [start]);
  useEffect(() => {
    const log = bottom.current?.parentElement;
    if (log) log.scrollTop = log.scrollHeight;
  }, [turns.length, busy]);
  if (!conv) {
    return <div className="m-stage m-room"><p className="m-note-block">Preparing the room…</p></div>;
  }
  const left = start ? Math.min(minutes * 60, Math.max(0, minutes * 60 - Math.floor((now - start) / 1000))) : minutes * 60;
  const send = async () => {
    const text = draft.trim();
    if (!text || busy) return;
    if (!start) {
      const t0 = Date.now();
      setStart(t0);
      setNow(t0);
    }
    const next: Turn[] = [...turns, { who: "you", text }];
    setTurns(next);
    setDraft("");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/rehearse", {
        method: "POST",
        headers: { "content-type": "application/json", ...aiHeaders() },
        body: JSON.stringify({ conversation: conv, turns: next.map((t) => ({ who: t.who, text: t.text })) }),
      });
      const data = (await res.json()) as { reply?: string; scores?: Turn["scores"]; tip?: string; error?: string };
      if (!res.ok || !data.reply) throw new Error(data.error ?? "The character did not answer.");
      setTurns((cur) => {
        const copy = [...cur];
        const lastYou = copy.length - 1;
        copy[lastYou] = { ...copy[lastYou], scores: data.scores, tip: data.tip };
        return [...copy, { who: "them", text: data.reply! }];
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const listen = () => {
    const W = window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike };
    const Ctor = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!Ctor) {
      setError("Voice input is not available in this browser. Type your answer instead.");
      return;
    }
    const rec = new Ctor();
    rec.lang = "en-IN";
    rec.interimResults = true;
    rec.onresult = (e) => setDraft(Array.from(e.results).map((r) => r[0].transcript).join(" "));
    rec.onend = () => setListening(false);
    setListening(true);
    rec.start();
  };
  const scored = turns.filter((t) => t.scores?.length);
  const avg = (name: string) => {
    const xs = scored.map((t) => t.scores!.find((s) => s.name === name)?.score).filter((x): x is number => typeof x === "number");
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  };
  const criteria = nodes(conv.criteria).map((c) => String(c.props.name ?? ""));
  return (
    <div className="m-stage m-room">
      <div className="m-room-head">
        <div>
          <span className="label">{String(conv.role ?? "")}</span>
          <p className="m-room-persona">{String(conv.persona ?? "")}</p>
        </div>
        <span className={`m-timer num${left < 60 ? " low" : ""}`} aria-label="Time left">{String(Math.floor(left / 60)).padStart(2, "0")}:{String(left % 60).padStart(2, "0")}</span>
      </div>
      <div className="m-room-log" aria-live="polite">
        {turns.map((t, i) => (
          <div key={i} className={`m-turn ${t.who}`}>
            <p>{t.text}</p>
            {t.scores?.length ? (
              <div className="m-turn-scores">
                {t.scores.map((s) => (
                  <span key={s.name} className="m-score-chip" title={s.note}>{s.name} <b className="num">{s.score}/5</b></span>
                ))}
                {t.tip ? <p className="m-tip">{t.tip}</p> : null}
              </div>
            ) : null}
          </div>
        ))}
        {busy ? <div className="m-turn them typing">…</div> : null}
        <div ref={bottom} />
      </div>
      {error ? <p className="m-engine-error" role="alert">{error}</p> : null}
      <form className="m-room-input" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <textarea aria-label="Your answer" placeholder="Answer as you would in the room…" value={draft} rows={2} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void send(); }} />
        <div className="m-room-actions">
          <button type="button" className={`btn small ghost${listening ? " on" : ""}`} onClick={listen} aria-pressed={listening}>{listening ? "Listening…" : "Speak"}</button>
          <button type="submit" className="btn small primary" disabled={busy || !draft.trim()}>Answer</button>
        </div>
      </form>
      {scored.length ? (
        <div className="m-room-summary">
          {criteria.map((c) => {
            const a = avg(c);
            return (
              <span key={c} className="m-score-chip">{c} <b className="num">{a === null ? "—" : trim(a, 1)}</b></span>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onend: () => void;
  start(): void;
}

export function CanvasView({ props }: { props: Props }) {
  const engineId = String(props.engine ?? "");
  const code = useWorld((s) => s.jobs[`${engineId}:sandbox`]) as { code: string; outputs: string[]; duration: number; dt: number } | undefined;
  const progress = useWorld((s) => s.progress);
  const store = useWorldStore();
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const failure = useWorld((s) => (s.engines[engineId]?.status === "error" ? (s.engines[engineId] as { error: { message: string } }).error.message : null));
  const codeKey = code ? JSON.stringify(code) : "";
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      const d = e.data as { type: string; times?: number[]; series?: Record<string, number[]>; message?: string };
      if (d.type === "ready" && codeKey) frame.current?.contentWindow?.postMessage({ type: "init", C: JSON.parse(codeKey) }, "*");
      if (d.type === "result" && d.times && d.series) {
        store.getState().setEngine(engineId, {
          status: "ready",
          ms: 0,
          result: { engine: engineId, times: d.times, timeUnit: "s", series: d.series, units: {}, labels: {}, events: [], meta: { kind: "sandbox" } },
        });
        setReady(true);
      }
      if (d.type === "error") store.getState().setEngine(engineId, { status: "error", error: { message: d.message ?? "The custom simulation failed." } });
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [engineId, store, codeKey]);
  useEffect(() => {
    if (ready) frame.current?.contentWindow?.postMessage({ type: "draw", progress }, "*");
  }, [progress, ready]);
  if (!code) return <div className="m-stage"><p className="m-note-block">Preparing the custom simulation…</p></div>;
  return (
    <div className="m-stage m-canvas">
      {failure ? <div className="m-engine-error" role="alert"><strong>The custom simulation stopped.</strong> {failure}</div> : null}
      <iframe key={codeKey} ref={frame} title="Custom simulation" sandbox="allow-scripts" src="/sandbox.html" className="m-sandbox-frame" />
      <p className="m-small muted m-sandbox-note">Custom model written for this question. It runs isolated, with no network access.</p>
    </div>
  );
}


export function useTimeLabel(result: RunResult | null, progress: number): string {
  if (!result) return "";
  return `${trim(timeAt(result, progress), 1)} ${result.timeUnit}`;
}
