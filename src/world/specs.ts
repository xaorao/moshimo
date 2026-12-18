import type { ElementNode } from "@openuidev/lang-core";
import type { StockFlowSpec } from "@/engines/stockflow";
import type { MechanicsSpec } from "@/engines/mechanics";
import type { GameSpec, StrategyName } from "@/engines/games";
import type { DecisionSpec } from "@/engines/decision";
import type { TimeUnit } from "@/engines/types";

type Props = Record<string, unknown>;

export function isNode(v: unknown): v is ElementNode {
  return !!v && typeof v === "object" && (v as ElementNode).type === "element" && typeof (v as ElementNode).typeName === "string";
}

export function nodes(v: unknown): ElementNode[] {
  if (!Array.isArray(v)) return [];
  return v.filter(isNode);
}

const n = (v: unknown, d = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : d);
const s = (v: unknown, d = ""): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : d);
const f = (v: unknown): number | string => (typeof v === "number" ? v : typeof v === "boolean" ? (v ? 1 : 0) : s(v, "0"));

export function modelSpec(p: Props, overrides?: StockFlowSpec["overrides"], seed?: number): StockFlowSpec {
  const parts = nodes(p.parts);
  const spec: StockFlowSpec = {
    id: s(p.id),
    timeUnit: (s(p.timeUnit, "Months") as TimeUnit),
    length: n(p.length, 12),
    step: p.step === undefined || p.step === null ? undefined : n(p.step),
    seed: seed ?? (p.seed === undefined || p.seed === null ? 1 : n(p.seed, 1)),
    stocks: [],
    flows: [],
    variables: [],
    tables: [],
    events: [],
    agents: [],
    overrides,
  };
  for (const el of parts) {
    const q = el.props;
    switch (el.typeName) {
      case "Stock":
        spec.stocks.push({ name: s(q.name), initial: f(q.initial), units: q.units ? s(q.units) : undefined, nonNegative: q.nonNegative === true });
        break;
      case "Flow":
        spec.flows.push({ name: s(q.name), from: q.from ? s(q.from) : null, to: q.to ? s(q.to) : null, rate: f(q.rate), units: q.units ? s(q.units) : undefined });
        break;
      case "Variable":
        spec.variables.push({ name: s(q.name), value: f(q.value), units: q.units ? s(q.units) : undefined });
        break;
      case "Lookup": {
        const xs = Array.isArray(q.xs) ? q.xs.map((x) => n(x)) : [];
        const ys = Array.isArray(q.ys) ? q.ys.map((x) => n(x)) : [];
        spec.tables!.push({ name: s(q.name), points: xs.slice(0, ys.length).map((x, i) => [x, ys[i]] as [number, number]), input: q.input ? s(q.input) : undefined });
        break;
      }
      case "Event":
        spec.events!.push({ name: s(q.name), trigger: (s(q.trigger, "at") as "at"), value: f(q.value), action: s(q.action) });
        break;
      case "Agents":
        spec.agents!.push({
          name: s(q.name),
          count: n(q.count, 100),
          states: nodes(q.states).map((st) => ({ name: s(st.props.name), start: (st.props.start as boolean | number | string) ?? false })),
          transitions: nodes(q.moves).map((m) => ({ from: s(m.props.from), to: s(m.props.to), trigger: s(m.props.trigger, "chance") as "chance", value: f(m.props.value) })),
        });
        break;
    }
  }
  return spec;
}

export function motionSpec(p: Props): MechanicsSpec {
  return {
    id: s(p.id),
    duration: n(p.duration, 10),
    gravity: n(p.gravity, 9.81),
    drag: (s(p.drag, "none") as MechanicsSpec["drag"]),
    ground: p.ground === undefined || p.ground === null ? true : p.ground === true,
    restitution: n(p.restitution, 0),
    attraction: n(p.attraction, 0),
    wind: n(p.wind, 0),
    springs: nodes(p.springs).map((sp) => ({ a: s(sp.props.a), b: s(sp.props.b), k: n(sp.props.k), rest: n(sp.props.rest) })),
    bodies: nodes(p.bodies).map((b) => ({
      name: s(b.props.name),
      mass: n(b.props.mass, 1),
      radius: n(b.props.radius, 0.1),
      x: n(b.props.x),
      y: n(b.props.y),
      speed: n(b.props.speed),
      angle: n(b.props.angle),
      fixed: b.props.fixed === true,
    })),
  };
}

const pair = (v: unknown): [number, number] => {
  const a = Array.isArray(v) ? v : [];
  return [n(a[0]), n(a[1])];
};

export function gameSpec(p: Props): GameSpec {
  const moves = Array.isArray(p.moves) ? p.moves.map((m) => s(m)) : [];
  return {
    id: s(p.id),
    moves: [moves[0] ?? "Cooperate", moves[1] ?? "Defect"],
    payoffs: { cc: pair(p.cc), cd: pair(p.cd), dc: pair(p.dc), dd: pair(p.dd) },
    rounds: n(p.rounds, 20),
    noise: n(p.noise, 0),
    players: nodes(p.players).map((pl) => ({ name: s(pl.props.name), strategy: s(pl.props.strategy, "tit-for-tat") as StrategyName })),
    tournament: Array.isArray(p.tournament) ? (p.tournament.map((x) => s(x)) as StrategyName[]) : undefined,
  };
}

export function decisionSpec(p: Props): DecisionSpec {
  return {
    id: s(p.id),
    unit: s(p.unit),
    nodes: nodes(p.options).map((o) => ({
      id: s(o.props.id),
      label: s(o.props.label),
      kind: s(o.props.kind, "outcome") as "choice",
      parent: o.props.parent ? s(o.props.parent) : undefined,
      probability: o.props.probability === undefined || o.props.probability === null ? undefined : n(o.props.probability),
      value: o.props.value === undefined || o.props.value === null ? undefined : n(o.props.value),
      cost: o.props.cost === undefined || o.props.cost === null ? undefined : n(o.props.cost),
    })),
  };
}

export function provenanceOf(node: unknown): { kind: "sourced" | "estimated" | "derived"; text: string; url?: string; fetched?: string } | null {
  if (!isNode(node)) return null;
  const q = node.props;
  if (node.typeName === "Sourced") return { kind: "sourced", text: s(q.label), url: q.url ? s(q.url) : undefined, fetched: q.fetched ? s(q.fetched) : undefined };
  if (node.typeName === "Estimated") return { kind: "estimated", text: s(q.reason) };
  if (node.typeName === "Derived") return { kind: "derived", text: s(q.formula) };
  return null;
}
