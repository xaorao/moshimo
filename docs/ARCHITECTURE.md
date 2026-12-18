# Moshimo — Architecture

## 1. The central idea
The World Spec **is** an OpenUI Lang program. We do not invent a second format and translate it. We build a component library of simulation primitives (the World Library); the model writes a program over it; the OpenUI renderer draws it while it streams; our components run the engines on the client. OpenUI does the real work: generation, streaming, validation, state, actions, data, and incremental edits.

Why this is the strongest design (each point checked against `repos/openui/spec/overview.md`):
- Streaming: the world shell renders from the first line (`root = World(...)`), objects fill in as they arrive (§2.3).
- Typed contracts: every primitive is a Zod schema, so the model cannot invent props (§2.1, `defining-components.mdx`).
- Client interactivity with no model round trip: `$variables`, expressions and actions drive sliders and play controls (§2.7, §2.9).
- What If = incremental editing: the model sends only the changed statements, `mergeStatements` merges them by name, state survives (§2.6).
- Engines as data: `Query`/`Mutation` call host tools (headless runs, sweeps, research) and re-run when a `$variable` changes (§2.10).
- Custom `@` functions: pure, synchronous math the model can call, e.g. `@Range(v, angle, g)` (§2.11).
- Error recovery: a broken statement is dropped and reported with a hint; we send it back for a one-line fix (§2.12).
- Stored worlds keep working if we follow the three library-evolution rules (§3).

## 2. Pipeline
```mermaid
flowchart TD
  A[Prompt + attachments] --> B[Intent: domain, mode, level]
  B --> C{Missing facts that change the model?}
  C -- yes --> D[Context form, generated with OpenUI]
  D --> E
  C -- no --> E[Research: formulas, constants, data, with sources]
  E --> F[Plan: pick engine family, objects, variables, rules]
  F --> G[Generate World program in OpenUI Lang]
  G --> H[Parse + headless run + checks]
  H -- fail --> I[Send errors back, model patches]
  I --> H
  H -- pass --> J[Stream to client, render]
  J --> K[User acts: sliders, drag, play]
  K --> J
  J --> L[What If text]
  L --> M[Model writes patch]
  M --> H
```
Generation streams to the client from step G; the shell is visible while checks run, and controls unlock when the check passes. Stages B–F are separate model calls with structured outputs (AI SDK) so each can be tested alone.

## 3. The World Library (component catalogue)
Root component: `World(title, mode, layout, children)`. Groups, so the prompt stays organised (`componentGroups`):

| Group | Components (first cut) |
|---|---|
| Frame | `World`, `Stage`, `LeftPanel`, `RightPanel`, `Timeline`, `Toolbar` |
| Objects | `Body`, `Launcher`, `Ground`, `Field`, `Agent`, `Population`, `Building`, `Vehicle`, `Product`, `Card`, `Persona` |
| Rules | `Law` (named analytic law), `Equation` (math.js expression), `Flow` (stock-flow), `Behaviour` (agent rule), `Event` (scheduled or random), `Payoff` |
| Engines | `Mechanics2D`, `Mechanics3D`, `StockFlow`, `AgentBased`, `GameTheory`, `DecisionTree`, `Queueing`, `Probability`, `Network`, `Roleplay`, `Experiment` |
| Controls | `Param` (slider/stepper bound to a `$var`), `Toggle`, `Choice`, `Drag`, `PlayControls` |
| Outputs | `Readout`, `Gauge`, `Chart` (Visx), `Ledger`, `CauseGraph` (React Flow), `Trajectory`, `Map` |
| Learning | `Explain`, `Challenge`, `Prediction`, `RealityCheck`, `Source`, `Assumption` |
| Escape hatch | `Sandbox` (Level 3 custom code, sandboxed iframe) |

Custom functions: `@Range`, `@Peak`, `@FlightTime`, `@BreakEven`, `@Runway`, `@NPV`, `@Clamp`, `@Lerp`, `@Units` — pure and unit-checked.
Custom actions: `@Fork`, `@Rewind`, `@Branch`, `@Snapshot`, `@Predict`, `@Explain`, `@WhatIf`.

Example (projectile, abridged):
```openui-lang
root = World("Projectile motion", "understand", "lab", [stage, left, right, time])
$angle = 45
$speed = 20
$g = 9.81
stage = Stage("paper-lab", [ground, launcher, ball, traj])
launcher = Launcher($angle, $speed)
ball = Body("ball", 0.2, "vermilion")
engine = Mechanics2D([ball], [Law("gravity", { g: $g }), Law("drag", { k: 0 })])
left = LeftPanel([Param("Angle", $angle, 0, 90, 1, "°"), Param("Speed", $speed, 0, 50, 0.5, "m/s"), Param("Gravity", $g, 1, 25, 0.01, "m/s²")])
right = RightPanel([Readout("Range", @Range($speed, $angle, $g), "m"), Readout("Peak", @Peak($speed, $angle, $g), "m"), check])
check = RealityCheck(["R = v² sin 2θ / g"], ["No air resistance", "Flat ground"], [Source("NCERT Physics Class 11, Ch. 4")])
time = Timeline(engine)
```
Component and prop names here are the design, not yet code. Positional order = Zod key order; add props only at the end, never reorder (OpenUI §3).

## 4. Three levels of generation
| Level | What the model does | Safety |
|---|---|---|
| 1. Compose | Arranges existing objects, engines, controls, outputs | Zod schemas |
| 2. Model | Writes new rules inside an engine family: equations (math.js strings, parsed never `eval`ed), stock-flow graphs, agent behaviours, events, payoffs | Expression whitelist, units check, headless run, bounds |
| 3. Custom | Writes custom simulation code for what no engine covers | `Sandbox` component: sandboxed iframe, strict CSP, no network, CPU/time limits, postMessage schema; same headless checks. Pattern from `repos/openui/examples/miscellaneous/html-artifact` |

Engine families are chosen to cover the widest space: continuous mechanics, stock-flow system dynamics, agent-based, game theory, decision trees, queueing/discrete events, probability/Monte Carlo, networks, and roleplay. Most "what if" questions reduce to one or two of these.

## 4b. Grounding with real data (Monid)
The model proposes the model; real starting values come from data, not from the model. A `ground` host tool searches Monid's catalogue (`/v1/discover/endpoints`), checks the input schema and health (`/v1/inspect`), runs it with a `maxCost` cap (`/v1/run`), caches results, and returns the value with provider, run id, cost and fetch time. Each parameter carries a provenance label: **sourced**, **estimated** (with the model's reasoning) or **derived** (with formula). Monid failures (out of credit, blocked, not found, rate limit) fall back to labelled estimates, never silently.

## 4c. Generation stages (MiroFish pattern)
Small structured calls, each with defaults, JSON repair and clamping: intent → context questions → research and grounding → plan (engine family, entities, variables) → entity/agent parameters in batches → World program → validator. Population behaviour = model-written parameters run by rule engines; LLM personas only where words matter.

## 5. Engines (client)
- One fixed-step clock per world (deterministic, seeded RNG). Every engine exposes `step(dt)`, `snapshot()`, `restore()`, `trace()`.
- Snapshots every N ticks into a ring buffer → Time Machine and branches; Zundo for parameter history.
- Parallel Worlds: each fork owns its engine instance and `$state`; one shared clock.
- Heavy engines (agent-based with thousands of agents, sweeps) run in a Web Worker; Pyodide worker for numeric methods that need SciPy.
- Physics: analytic solutions where exact (projectile without drag), Rapier for collisions and rigid bodies.
- Engines read props through a live ref and never restart on a prop change (proven in the spike). Environment changes apply immediately, object settings apply to the next launch (PhET rule).
- What If patches are buffered and merged with `mergeStatements` only when the patch stream ends; a half patch is never rendered (spike: rendering it remounts the engine).

## 6. Host (server)
- Next.js route handlers with the Vercel AI SDK; Claude Sonnet 5.5 called directly (Anthropic), or OpenAI, or NEAR AI Cloud's OpenAI-compatible API (`MOSHIMO_PROVIDER`). Users may bring their own key (Settings); it is sent per request in headers and never stored on the server.
- Every model call goes through one middleware (`server/meter.ts`): it applies per-call effort (world builds medium, small calls low with no up-front thinking), reserves each server-key call's worst-case cost before it starts and settles it to the real cost (aborted or failed streams are charged for what was sent), and refuses calls that could pass `MOSHIMO_SPEND_CAP_USD`. The ledger is `.data/spend.jsonl` locally and the `spend` table (atomic `spend_hold`) when Supabase is set, so every server shares one cap. Monid runs use the same mechanism with `MONID_MAX_TOTAL_USD`. The world prompt is cached (Anthropic prompt caching). Structured calls use a tolerant JSON parser with one retry (`server/json.ts`).
- World builds use adaptive thinking with summarized display; the summary streams to the client as `think` events and is shown as complete sentences while the program is written.
- A fit check runs beside every generation (a model refusal counts as unsafe) and stops unsafe, unclear or non-simulation requests with a redirect.
- System prompt generated from the World Library with `generateSystemPrompt` (`@openuidev/lang-core`), `editMode` on for What If patches.
- Host tools exposed to `Query`/`Mutation`: `research` (sources and constants), `ground` (Monid real data), `run_headless`, `sweep`, `fit_data` (user spreadsheets), `persona_reply` (roleplay), `save_world`, `load_world`.
- Source check (`server/sources.ts`): a `Sourced` value must be found on its cited page next to what it measures, in the person's question or file, or in unconverted fetched data; otherwise it is rewritten as `Estimated` with the reason.
- Validator service: parse → headless run (with work caps and a time budget) → checks → repair loop (max 2 rounds), errors use OpenUI's error objects.
- Storage: worlds + versions in their own tables, everything else (users, collections, classes, predictions, notes, reports, metrics) in one document table; file backend locally, Supabase in deployment (`supabase/schema.sql`).
- Accounts: passkeys (@simplewebauthn) bound to a pinned origin (`MOSHIMO_ORIGIN`) and a revocable, HMAC-signed session cookie.
- Security: per-address rate limits (forwarded headers trusted only from a configured proxy) and size caps on every write and AI route, link and source fetches that cannot reach private networks and connect only to the address that was checked, per-record locks on the file store, CSP and frame headers (embeds may be framed), custom simulation code runs only in `/sandbox.html` (own CSP, no network) inside a worker with a watchdog. Stored responses use the OpenUI message protocol (`]]>openui:` lines, overview §4).

## 7. Evaluation
- 200-prompt eval set across all engine families plus 30 adversarial prompts (impossible, unsafe, vague).
- For each: validator pass, blind usefulness rating, number correctness against independent recomputation, time to first interaction. Run three times; report the worst.
