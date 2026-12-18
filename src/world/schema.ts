import { z } from "zod/v4";
import { action, markReactive, tagSchemaId } from "@openuidev/lang-core";
import { STRATEGIES } from "@/engines/games";

export interface ComponentSpec<T extends z.ZodObject = z.ZodObject> {
  name: string;
  description: string;
  props: T;
}

function spec<T extends z.ZodObject>(name: string, description: string, props: T): ComponentSpec<T> & { ref: T } {
  return { name, description, props, ref: props };
}

const num = z.number();

function bound<T extends z.ZodType>(schema: T): T {
  markReactive(schema);
  return schema;
}
const formula = z.union([z.number(), z.string()]);
const timeUnit = z.enum(["Seconds", "Minutes", "Hours", "Days", "Weeks", "Months", "Years"]);
tagSchemaId(timeUnit, "TimeUnit");
const format = z.enum(["number", "money", "percent", "duration", "count"]);
tagSchemaId(format, "Format");
const moment = z.union([z.enum(["now", "end", "peak", "low", "start"]), z.number()]);
tagSchemaId(moment, "Moment");

export const Sourced = spec(
  "Sourced",
  "Marks an input as taken from a real source. label names the source (publisher, dataset, page), url links to it, fetched is a provider run id or date if known.",
  z.object({ label: z.string(), url: z.string().optional(), fetched: z.string().optional() }),
);
export const Estimated = spec(
  "Estimated",
  "Marks an input as an estimate. reason says in one sentence how the number was reached and how uncertain it is.",
  z.object({ reason: z.string() }),
);
export const Derived = spec(
  "Derived",
  "Marks an input as computed from other inputs. formula shows the calculation in plain notation.",
  z.object({ formula: z.string() }),
);
const provenance = z.union([Sourced.ref, Estimated.ref, Derived.ref]);

export const Stock = spec(
  "Stock",
  "Something that accumulates over time inside a Model: cash, people, water, inventory, CO2. initial is a number or a formula. nonNegative stops it going below zero.",
  z.object({
    name: z.string(),
    initial: formula,
    units: z.string().optional(),
    source: provenance.optional(),
    nonNegative: z.boolean().optional(),
  }),
);
export const Flow = spec(
  "Flow",
  "A rate that moves amount per time unit into or out of stocks. from and to are stock names, or null for outside the model (a source or a sink). rate is a number or a formula using [Name] references, e.g. \"[Customers] * [Price]\".",
  z.object({
    name: z.string(),
    from: z.string().nullable().optional(),
    to: z.string().nullable().optional(),
    rate: formula,
    units: z.string().optional(),
  }),
);
export const Variable = spec(
  "Variable",
  "A named value or formula inside a Model. Bind user controls by passing a $variable as value. Formulas use [Name] references, IfThenElse(test, a, b), Max, Min, Round, Exp, Sin, RandNormal(mean, sd), Rand(min, max), Seasonal(), Time(), Months(), Years().",
  z.object({
    name: z.string(),
    value: formula,
    units: z.string().optional(),
    source: provenance.optional(),
  }),
);
export const Lookup = spec(
  "Lookup",
  "A curve read by time (or by input, another primitive name): xs and ys are equal-length lists. Use for seasonality, price curves, demand by temperature.",
  z.object({ name: z.string(), xs: z.array(num), ys: z.array(num), input: z.string().optional() }),
);
export const Event = spec(
  "Event",
  "Something that happens during a run. trigger: at (value = time), every (value = interval), when (value = condition formula), chance (value = probability per time unit). action is an assignment like \"[Cash] <- [Cash] - 50000\".",
  z.object({
    name: z.string(),
    trigger: z.enum(["at", "every", "when", "chance"]),
    value: formula,
    action: z.string(),
  }),
);
export const AgentState = spec(
  "AgentState",
  "A state an individual agent can be in. start is true/false, a share between 0 and 1, or a formula like \"not [Healthy]\".",
  z.object({ name: z.string(), start: z.union([z.boolean(), z.number(), z.string()]) }),
);
export const Move = spec(
  "Move",
  "Moves agents between two states. trigger: chance (value = probability per time unit), after (value = time spent in the state), when (value = condition formula).",
  z.object({ from: z.string(), to: z.string(), trigger: z.enum(["chance", "after", "when"]), value: formula }),
);
export const Agents = spec(
  "Agents",
  "A population of individual agents (people, animals, firms) that move between states. Counts per state are available as refs \"engineId.Agents name.State name\".",
  z.object({
    name: z.string(),
    count: num,
    states: z.array(AgentState.ref),
    moves: z.array(Move.ref),
  }),
);
const modelPart = z.union([Stock.ref, Flow.ref, Variable.ref, Lookup.ref, Event.ref, Agents.ref]);

export const Model = spec(
  "Model",
  "A stock-and-flow, agent or event model run over time by the engine. Use for money, populations, epidemics, ecosystems, cities, queues, climate, any system that changes over time. id is a short lowercase name used in refs like \"shop.Cash\". length is the run length in timeUnit. step defaults to length/200.",
  z.object({
    id: z.string(),
    timeUnit,
    length: num,
    parts: z.array(modelPart),
    step: num.optional(),
    seed: num.optional(),
  }),
);

export const Body = spec(
  "Body",
  "A physical object in a Motion engine. mass in kg, radius in m, x and y start position in m. Launch with speed (m/s) and angle (degrees from horizontal). color: vermilion, indigo, matcha, sumi.",
  z.object({
    name: z.string(),
    mass: num,
    radius: num,
    x: num,
    y: num,
    speed: num.optional(),
    angle: num.optional(),
    color: z.enum(["vermilion", "indigo", "matcha", "sumi"]).optional(),
    fixed: z.boolean().optional(),
  }),
);
export const Spring = spec("Spring", "A spring between two bodies. k in N/m, rest length in m.", z.object({ a: z.string(), b: z.string(), k: num, rest: num }));
export const Motion = spec(
  "Motion",
  "Classical mechanics engine in SI units: projectiles, falling, drag, bouncing, springs, orbits. gravity in m/s² (Earth 9.81, Moon 1.62, Mars 3.71). drag: none, linear, quadratic (real air, uses each body's size). wind is the horizontal air speed in m/s (positive blows the same way as the launch, negative is a headwind); it only acts through drag, so set drag to quadratic when there is wind. Refs: \"id.body.x\", \"id.body.y\", \"id.body.speed\", \"id.body.height\", \"id.body.distance\", and results \"id.body.range\", \"id.body.peak\", \"id.body.flightTime\" (time to first ground contact), \"id.body.impactSpeed\" (speed at first ground contact), \"id.body.stopTime\" (time it comes to rest), \"id.body.bounces\", \"id.body.bouncePeak\" (highest point after the first bounce), \"id.body.bounce1Peak\" to \"id.body.bounce5Peak\" (height reached after each of the first five bounces), \"id.body.finalSpeed\" (speed at the last contact).",
  z.object({
    id: z.string(),
    duration: num,
    gravity: num,
    bodies: z.array(Body.ref),
    drag: z.enum(["none", "linear", "quadratic"]).optional(),
    ground: z.boolean().optional(),
    restitution: num.optional(),
    springs: z.array(Spring.ref).optional(),
    attraction: num.optional(),
    wind: num.optional(),
  }),
);

const strategy = z.enum(Object.keys(STRATEGIES) as [keyof typeof STRATEGIES, ...(keyof typeof STRATEGIES)[]]);
tagSchemaId(strategy, "Strategy");
export const Player = spec("Player", `A player in a Game. strategy is one of: ${Object.entries(STRATEGIES).map(([k, v]) => `${k} (${v})`).join("; ")}.`, z.object({ name: z.string(), strategy }));
export const Game = spec(
  "Game",
  "A repeated two-player game (prisoner's dilemma, trust, chicken, coordination). moves names the two choices, first is the cooperative one. Payoffs are [player1, player2] for both cooperate (cc), 1 cooperates 2 defects (cd), 1 defects 2 cooperates (dc), both defect (dd). tournament lists strategies to play round-robin. Refs: \"id.Player.score\", \"id.Player.move\", \"id.cooperation\".",
  z.object({
    id: z.string(),
    moves: z.array(z.string()),
    cc: z.array(num),
    cd: z.array(num),
    dc: z.array(num),
    dd: z.array(num),
    rounds: num,
    players: z.array(Player.ref),
    noise: num.optional(),
    tournament: z.array(strategy).optional(),
  }),
);

export const Option = spec(
  "Option",
  "A node in a Decision tree. kind: choice (the user picks a child), chance (children happen with probability), outcome (an end with value). parent is the parent node id (none for the start). probability for children of a chance node (they must add to 1). value for outcomes, cost paid on reaching the node.",
  z.object({
    id: z.string(),
    label: z.string(),
    kind: z.enum(["choice", "chance", "outcome"]),
    parent: z.string().optional(),
    probability: num.optional(),
    value: num.optional(),
    cost: num.optional(),
  }),
);
export const Decision = spec(
  "Decision",
  "A decision tree for personal and business choices with uncertain outcomes. The engine rolls back expected values and marks the best choice. Refs: \"id.nodeId.expected\".",
  z.object({ id: z.string(), unit: z.string(), options: z.array(Option.ref) }),
);

export const Criterion = spec("Criterion", "One thing a rehearsal is scored on, with what good looks like.", z.object({ name: z.string(), good: z.string() }));
export const Conversation = spec(
  "Conversation",
  "A rehearsal with an AI character: interviews, negotiations, difficult conversations, pitches, viva exams. persona describes who they are and how they behave. goal is what the user is practising. criteria are scored after each answer. opening is the character's first line.",
  z.object({
    id: z.string(),
    persona: z.string(),
    role: z.string(),
    goal: z.string(),
    criteria: z.array(Criterion.ref),
    opening: z.string(),
    minutes: num.optional(),
  }),
);

export const Sandbox = spec(
  "Sandbox",
  "Last resort for a simulation no other engine can express. code is a self-contained JavaScript function body `step(state, params, dt) => state` plus an `init(params) => state` and `draw(ctx, state, w, h)` written as: const init = ...; const step = ...; const draw = .... It runs in an isolated frame with no network. Outputs listed in outputs become refs \"id.name\".",
  z.object({ id: z.string(), code: z.string(), outputs: z.array(z.string()), duration: num, dt: num.optional() }),
);

const engine = z.union([Model.ref, Motion.ref, Game.ref, Decision.ref, Conversation.ref, Sandbox.ref]);

export const Mark = spec("Mark", "A labelled stop on a slider, e.g. Mark(9.81, \"Earth\").", z.object({ value: num, label: z.string() }));
export const Slider = spec(
  "Slider",
  "A control for a number. Bind value to a $variable declared with its default. unit is shown after the number.",
  z.object({
    label: z.string(),
    value: bound(z.number()),
    min: num,
    max: num,
    step: num,
    unit: z.string().optional(),
    marks: z.array(Mark.ref).optional(),
    hint: z.string().optional(),
  }),
);
export const Toggle = spec("Toggle", "An on/off control bound to a boolean $variable.", z.object({ label: z.string(), value: bound(z.boolean()), hint: z.string().optional() }));
export const Choice = spec("Choice", "Pick one of a few options, bound to a string $variable.", z.object({ label: z.string(), value: bound(z.string()), options: z.array(z.string()), hint: z.string().optional() }));
export const Group = spec("Group", "A titled group of controls.", z.object({ title: z.string(), controls: z.array(z.union([Slider.ref, Toggle.ref, Choice.ref])) }));
const control = z.union([Slider.ref, Toggle.ref, Choice.ref, Group.ref]);

export const Readout = spec(
  "Readout",
  "Shows one engine value. ref is \"engineId.Name\". at: now (the playhead, default), end, peak, low, start, or a time. format: number, money, percent, duration, count.",
  z.object({ label: z.string(), ref: z.string(), unit: z.string().optional(), at: moment.optional(), format: format.optional(), digits: num.optional() }),
);
export const Chart = spec(
  "Chart",
  "A line chart of engine values over time with the playhead marked. refs lists \"engineId.Name\". kind: line, area, step.",
  z.object({ title: z.string(), refs: z.array(z.string()), unit: z.string().optional(), kind: z.enum(["line", "area", "step"]).optional() }),
);
export const Status = spec(
  "Status",
  "A verdict that turns good or bad from an engine value: shows good when ref op threshold holds at the moment, else bad. op: >, >=, <, <=. threshold is a number, a $control, or another engine ref to compare against: to say which option wins, compare the two options directly (ref \"choice.startup.expected\", op \">\", threshold \"choice.stay.expected\"), never compare one option with 0. A threshold the person can change must be a $control, not a literal.",
  z.object({ label: z.string(), ref: z.string(), op: z.enum([">", ">=", "<", "<="]), threshold: z.union([num, z.string()]), good: z.string(), bad: z.string(), at: moment.optional() }),
);
export const Row = spec("Row", "A line in a Ledger.", z.object({ label: z.string(), ref: z.string(), format: format.optional(), unit: z.string().optional() }));
export const Ledger = spec("Ledger", "A small table of engine values at the playhead, like a profit and loss statement.", z.object({ title: z.string(), rows: z.array(Row.ref) }));
export const Spread = spec(
  "Spread",
  "Runs a Model many times with its random parts and shows the 10–90% range of one value over time, plus the chance it ends above or below a threshold.",
  z.object({ title: z.string(), ref: z.string(), runs: num, threshold: num.optional(), unit: z.string().optional() }),
);
export const Ranking = spec("Ranking", "Ranks the strategies of a Game tournament by total score.", z.object({ title: z.string(), engine: z.string() }));
export const Causes = spec("Causes", "Draws the cause-and-effect map of a Model: what feeds what. Click a node to highlight its influence.", z.object({ engine: z.string() }));
const outcome = z.union([Readout.ref, Chart.ref, Status.ref, Ledger.ref, Spread.ref, Ranking.ref, Causes.ref]);

export const Lab = spec(
  "Lab",
  "Stage for a Motion engine: paper laboratory with ruler, a launcher the user can drag to aim, dotted trajectories, a point probe, velocity and acceleration arrows, and measurements. target is an optional distance in m to aim for; the stage says whether the launch hits it.",
  z.object({ engine: z.string(), launcher: z.string().optional(), ruler: z.boolean().optional(), target: num.optional() }),
);
export const Tanks = spec(
  "Tanks",
  "Stage for any Model: each stock is drawn as a tank whose level follows its value, flows as pipes with moving ink. stocks lists up to 6 stock names to show (plain names, e.g. \"Cash\"); omit to show all.",
  z.object({ engine: z.string(), stocks: z.array(z.string()).optional() }),
);
export const Crowd = spec(
  "Crowd",
  "Stage for Agents: every agent is a dot coloured by state. states lists the state names in display order.",
  z.object({ engine: z.string(), agents: z.string(), states: z.array(z.string()) }),
);
export const Shop = spec(
  "Shop",
  "Stage for a small business Model: a miniature shop counter with customers walking in, staff, shelf stock and a cash register. Each prop is a ref.",
  z.object({ engine: z.string(), kind: z.enum(["cafe", "store", "restaurant", "salon", "workshop"]), customers: z.string(), cash: z.string(), stock: z.string().optional(), staff: z.string().optional() }),
);
export const City = spec(
  "City",
  "Stage for an urban Model: a miniature city with trains, roads, cars and people. Each prop is a ref driving how busy it looks.",
  z.object({ engine: z.string(), transit: z.string(), cars: z.string(), people: z.string().optional(), air: z.string().optional() }),
);
export const Species = spec("Species", "A species shown in a Habitat. kind: plant, grazer, predator.", z.object({ name: z.string(), ref: z.string(), kind: z.enum(["plant", "grazer", "predator"]) }));
export const Habitat = spec("Habitat", "Stage for an ecosystem Model: a miniature landscape whose plants and animals follow their population refs.", z.object({ engine: z.string(), species: z.array(Species.ref) }));
export const Tabletop = spec("Tabletop", "Stage for a Game: two characters at a table playing cards, with the payoff matrix and the round history.", z.object({ engine: z.string() }));
export const Paths = spec("Paths", "Stage for a Decision: an editorial branching timeline of choices, chances and outcomes with expected values.", z.object({ engine: z.string() }));
export const Room = spec("Room", "Stage for a Conversation: the character, the conversation, a whiteboard and the timer.", z.object({ engine: z.string() }));
export const Canvas = spec("Canvas", "Stage for a Sandbox engine.", z.object({ engine: z.string() }));
const stage = z.union([Lab.ref, Tanks.ref, Crowd.ref, Shop.ref, City.ref, Habitat.ref, Tabletop.ref, Paths.ref, Room.ref, Canvas.ref]);

export const Explain = spec("Explain", "A short explanation in plain words for the user's level.", z.object({ title: z.string(), text: z.string() }));
export const Challenge = spec(
  "Challenge",
  "Predict-then-run: asks the user to predict an engine value before playing, then scores the guess. tolerance is the allowed relative error (0.1 = 10%).",
  z.object({ question: z.string(), ref: z.string(), at: moment, unit: z.string().optional(), tolerance: num.optional() }),
);
export const Assumption = spec("Assumption", "One assumption the model makes, in plain words.", z.object({ text: z.string() }));
export const Source = spec("Source", "A reference used for the model's formulas or numbers.", z.object({ label: z.string(), url: z.string().optional() }));
export const RealityCheck = spec(
  "RealityCheck",
  "Shows how the world works: the main equations, the assumptions, the sources and what this model cannot tell you. Every world has one.",
  z.object({ equations: z.array(z.string()), assumptions: z.array(Assumption.ref), sources: z.array(Source.ref), limits: z.array(z.string()) }),
);
export const Suggest = spec(
  "Suggest",
  "A suggested experiment the user can try in one click, e.g. Suggest(\"Try the Moon\", @Set($g, 1.62)).",
  z.object({ label: z.string(), action: action() }),
);
const learn = z.union([Explain.ref, Challenge.ref, RealityCheck.ref, Suggest.ref]);

export const World = spec(
  "World",
  "The root of every program. mode: understand (learn a concept), experiment (test a hypothesis), rehearse (practise a real situation). engines compute; stage shows the world; controls change it; outcomes measure it; learn teaches and checks it.",
  z.object({
    title: z.string(),
    mode: z.enum(["understand", "experiment", "rehearse"]),
    engines: z.array(engine),
    stage: stage,
    controls: z.array(control),
    outcomes: z.array(outcome),
    learn: z.array(learn),
    question: z.string().optional(),
  }),
);

export const ALL_SPECS = [
  World,
  Model, Stock, Flow, Variable, Lookup, Event, Agents, AgentState, Move,
  Motion, Body, Spring,
  Game, Player,
  Decision, Option,
  Conversation, Criterion,
  Sandbox,
  Sourced, Estimated, Derived,
  Slider, Toggle, Choice, Group, Mark,
  Readout, Chart, Status, Ledger, Row, Spread, Ranking, Causes,
  Lab, Tanks, Crowd, Shop, City, Habitat, Species, Tabletop, Paths, Room, Canvas,
  Explain, Challenge, RealityCheck, Assumption, Source, Suggest,
] as const;

export const COMPONENT_GROUPS = [
  { name: "Root", components: ["World"] },
  { name: "Engines", components: ["Model", "Motion", "Game", "Decision", "Conversation", "Sandbox"], notes: ["Every number shown comes from an engine. Never write a computed result as a literal."] },
  { name: "Model parts", components: ["Stock", "Flow", "Variable", "Lookup", "Event", "Agents", "AgentState", "Move"] },
  { name: "Motion parts", components: ["Body", "Spring"] },
  { name: "Game and decision parts", components: ["Player", "Option", "Criterion"] },
  { name: "Provenance", components: ["Sourced", "Estimated", "Derived"], notes: ["Every Variable and Stock a user would question carries a source."] },
  { name: "Stages", components: ["Lab", "Tanks", "Crowd", "Shop", "City", "Habitat", "Species", "Tabletop", "Paths", "Room", "Canvas"] },
  { name: "Controls", components: ["Slider", "Toggle", "Choice", "Group", "Mark"] },
  { name: "Outcomes", components: ["Readout", "Chart", "Status", "Ledger", "Row", "Spread", "Ranking", "Causes"] },
  { name: "Learning", components: ["Explain", "Challenge", "RealityCheck", "Assumption", "Source", "Suggest"] },
];
