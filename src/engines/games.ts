import { mulberry32 } from "./rng";
import { EngineError, type RunResult } from "./types";

export const STRATEGIES = {
  "always-cooperate": "Always cooperates.",
  "always-defect": "Always defects.",
  "tit-for-tat": "Cooperates first, then copies the other player's last move.",
  "generous-tit-for-tat": "Like tit-for-tat, but forgives a defection one time in three.",
  "tit-for-two-tats": "Defects only after the other player defects twice in a row.",
  "suspicious-tit-for-tat": "Defects first, then copies the other player's last move.",
  grim: "Cooperates until the other player defects once, then defects forever.",
  pavlov: "Repeats its last move after a good result, switches after a bad one.",
  random: "Cooperates or defects with equal chance.",
  "majority": "Does what the other player did most often so far.",
} as const;

export type StrategyName = keyof typeof STRATEGIES;

export interface GameSpec {
  id: string;
  moves: [string, string];
  payoffs: { cc: [number, number]; cd: [number, number]; dc: [number, number]; dd: [number, number] };
  rounds: number;
  noise?: number;
  seed?: number;
  players: { name: string; strategy: StrategyName }[];
  tournament?: StrategyName[];
}

export type Move = 0 | 1;

export function decide(strategy: StrategyName, mine: Move[], theirs: Move[], lastPayoff: number | null, best: number, rand: () => number): Move {
  const n = theirs.length;
  switch (strategy) {
    case "always-cooperate":
      return 0;
    case "always-defect":
      return 1;
    case "tit-for-tat":
      return n === 0 ? 0 : theirs[n - 1];
    case "generous-tit-for-tat":
      if (n === 0) return 0;
      if (theirs[n - 1] === 1) return rand() < 1 / 3 ? 0 : 1;
      return 0;
    case "tit-for-two-tats":
      return n >= 2 && theirs[n - 1] === 1 && theirs[n - 2] === 1 ? 1 : 0;
    case "suspicious-tit-for-tat":
      return n === 0 ? 1 : theirs[n - 1];
    case "grim":
      return theirs.includes(1) ? 1 : 0;
    case "pavlov":
      if (n === 0) return 0;
      return lastPayoff !== null && lastPayoff >= best ? mine[n - 1] : ((1 - mine[n - 1]) as Move);
    case "random":
      return rand() < 0.5 ? 0 : 1;
    case "majority": {
      if (n === 0) return 0;
      const d = theirs.reduce<number>((a, b) => a + b, 0);
      return d > n / 2 ? 1 : 0;
    }
  }
}

export function payoff(spec: GameSpec, a: Move, b: Move): [number, number] {
  if (a === 0 && b === 0) return spec.payoffs.cc;
  if (a === 0 && b === 1) return spec.payoffs.cd;
  if (a === 1 && b === 0) return spec.payoffs.dc;
  return spec.payoffs.dd;
}

export function playMatch(spec: GameSpec, s1: StrategyName, s2: StrategyName, seed: number) {
  const rand = mulberry32(seed);
  const m1: Move[] = [];
  const m2: Move[] = [];
  const p1: number[] = [];
  const p2: number[] = [];
  const goodThreshold = Math.min(spec.payoffs.cc[0], spec.payoffs.dc[0]);
  for (let r = 0; r < spec.rounds; r++) {
    let a = decide(s1, m1, m2, r ? p1[r - 1] : null, goodThreshold, rand);
    let b = decide(s2, m2, m1, r ? p2[r - 1] : null, goodThreshold, rand);
    if (spec.noise && rand() < spec.noise) a = (1 - a) as Move;
    if (spec.noise && rand() < spec.noise) b = (1 - b) as Move;
    const [x, y] = payoff(spec, a, b);
    m1.push(a);
    m2.push(b);
    p1.push(x);
    p2.push(y);
  }
  return { m1, m2, p1, p2 };
}

export function runGame(spec: GameSpec): RunResult {
  const engine = spec.id;
  if (!(spec.rounds >= 1 && spec.rounds <= 10000)) throw new EngineError("Rounds must be between 1 and 10000.", engine, "rounds");
  if (spec.players.length !== 2) throw new EngineError("A game needs exactly two players.", engine, "players");
  for (const p of spec.players) {
    if (!(p.strategy in STRATEGIES)) throw new EngineError(`Unknown strategy "${p.strategy}".`, engine, p.name, `Use one of: ${Object.keys(STRATEGIES).join(", ")}`);
  }
  const [a, b] = spec.players;
  const { m1, m2, p1, p2 } = playMatch(spec, a.strategy, b.strategy, spec.seed ?? 1);
  const times = m1.map((_, i) => i + 1);
  const cum = (xs: number[]) => xs.reduce<number[]>((acc, x) => (acc.push((acc.at(-1) ?? 0) + x), acc), []);
  const series: Record<string, number[]> = {
    [`${a.name}.move`]: m1,
    [`${b.name}.move`]: m2,
    [`${a.name}.payoff`]: p1,
    [`${b.name}.payoff`]: p2,
    [`${a.name}.score`]: cum(p1),
    [`${b.name}.score`]: cum(p2),
    cooperation: m1.map((x, i) => ((x === 0 ? 1 : 0) + (m2[i] === 0 ? 1 : 0)) / 2),
  };
  const units: Record<string, string> = { cooperation: "share" };
  const labels: Record<string, string> = {
    [`${a.name}.score`]: `${a.name} total`,
    [`${b.name}.score`]: `${b.name} total`,
    cooperation: "Cooperation",
  };
  const meta: Record<string, number | string | boolean> = { kind: "game", moves: spec.moves.join("|") };
  if (spec.tournament && spec.tournament.length > 1) {
    const totals = new Map<StrategyName, number>(spec.tournament.map((s) => [s, 0]));
    spec.tournament.forEach((s1, i) =>
      spec.tournament!.forEach((s2, j) => {
        if (j < i) return;
        const r = playMatch(spec, s1, s2, (spec.seed ?? 1) + i * 97 + j);
        totals.set(s1, totals.get(s1)! + r.p1.reduce((x, y) => x + y, 0));
        if (i !== j) totals.set(s2, totals.get(s2)! + r.p2.reduce((x, y) => x + y, 0));
      }),
    );
    const ranked = [...totals.entries()].sort((x, y) => y[1] - x[1]);
    ranked.forEach(([s, v], i) => {
      meta[`rank.${i + 1}`] = s;
      meta[`total.${s}`] = v;
    });
  }
  return { engine, times, timeUnit: "rounds", series, units, labels, events: [], meta };
}
