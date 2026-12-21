<div align="center">

# Moshimo もしも

### Don't just ask. Try it.

Moshimo turns a question into a small working world you can touch, change, break and rewind.

**[Try the live demo →](https://moshimo-rouge.vercel.app)** · **[Watch the launch film (1:48) →](https://youtu.be/UkQkvSrEYZc)**

<img src="docs/images/home.png" alt="Moshimo home: ask a question or step into a world" width="100%" />

</div>

<br />

Ask how projectile motion works, whether ₹5 lakh can keep a café alive, what free public transport does to a city, or rehearse tomorrow's interview. Moshimo builds a live simulation for it: **engines that compute**, a **stage** that shows it, **controls** you can move, **outcomes** that measure it, and a **Reality Check** that lays out every equation, assumption and source.

Every world is an [OpenUI](https://www.openui.com) Lang program written by the model over Moshimo's own component library, streamed into the page as it is written, and edited later by patches.

<br />

## Not a chat

| | A chat answer | Moshimo |
|---|---|---|
| What you get | Paragraphs to read | A working world to touch |
| "What if the rent doubled?" | Another paragraph | The rules are rewritten, the run replays, and a line says exactly what changed |
| Where the numbers come from | The model's text | Engines that compute every number in your browser |
| How you check it | You trust it | Reality Check shows each equation, input and source; the OpenUI button shows the code |
| Learning | Read the answer | Predict first, watch, then see how close you were |

<br />

## A world for every kind of question

<table>
  <tr>
    <td width="50%"><img src="docs/images/lab.png" alt="Projectile lab with trajectory, target and readouts" /></td>
    <td width="50%"><img src="docs/images/decision.png" alt="Decision tree for a startup job offer with expected values" /></td>
  </tr>
  <tr>
    <td><b>Understand</b> · Drag the launcher, switch planets, turn on air. Range, peak and flight time are solved by an RK4 mechanics engine, not written by the model.</td>
    <td><b>Decide</b> · Chances and outcomes roll back into expected values. Move the odds and every branch recomputes.</td>
  </tr>
  <tr>
    <td><img src="docs/images/city.png" alt="City transit simulation with ridership, cars and subsidy" /></td>
    <td><img src="docs/images/ecosystem-dark.png" alt="Predator and prey ecosystem in dark mode" /></td>
  </tr>
  <tr>
    <td><b>Experiment</b> · Make transit free and watch riders, cars, crowding and the city budget move month by month.</td>
    <td><b>Explore systems</b> · Rabbits, foxes and grass over thirty years. Remove every fox and see what the grass does.</td>
  </tr>
</table>

<table>
  <tr>
    <td width="33%"><img src="docs/images/phone-lab.png" alt="Projectile lab on a phone" /></td>
    <td width="33%"><img src="docs/images/phone-dilemma.png" alt="Prisoner's dilemma on a phone in dark mode" /></td>
    <td width="33%"><img src="docs/images/phone-interview.png" alt="Interview rehearsal room on a phone" /></td>
  </tr>
  <tr>
    <td align="center">Physics lab</td>
    <td align="center">Game theory, played or watched</td>
    <td align="center">Rehearse a real conversation</td>
  </tr>
</table>

<br />

## Watch it think, then play

<img src="docs/images/building.png" alt="Moshimo showing its plan while the world is being built" width="100%" />

Four steps track the build (read the question, find real numbers, write the world in OpenUI, run the engines and check), with a live count of parts placed as the OpenUI stream arrives. Moshimo also shows what it is working out in plain sentences: the stocks it is choosing, the time scale, the feedback loops. The first readable line appears in about three seconds. The world then streams in, is run headlessly on the server, checked, repaired if needed, and handed over ready to play.

<br />

## Honest by construction

<table>
  <tr>
    <td width="45%"><img src="docs/images/reality-check.png" alt="Reality Check listing equations and labelled inputs" /></td>
    <td>

**Every number comes from an engine.** The model designs the world; deterministic engines compute it in your browser. Text never carries a computed result.

**Real numbers, fetched live.** For questions about real places and prices, Moshimo looks up live data through [Monid](https://monid.ai): weather, air quality, exchange rates, travel times, places nearby. Each value is kept only if it appears in the data that came back, enters the model as a *Sourced* input with its provider and Monid run id, and is listed with its cost; anything Monid could not find stays an *Estimated* input with the reason.

**Every input says where it came from.** *Sourced* is earned: Moshimo opens the cited page and keeps the label only if the number is printed there next to what it measures, or if you gave the number yourself. Everything else is shown as *Estimated* with the reason, or *Derived* with its formula.

**Every world shows its model.** Equations, assumptions, limits and sources sit beside the stage, with live values.

**If it cannot be modelled honestly, Moshimo says so** and offers the closest honest model. Unsafe requests are refused with safe alternatives.

  </td>
  </tr>
</table>

<br />

## What you can do with a world

| | |
|---|---|
| **What if** | Type "what if the rent doubled?" and the world's rules are rewritten, checked and offered as a change you can apply or undo. A plain list says what changed: new controls, new rules, values before and after. |
| **See the OpenUI** | One button shows the world as the model wrote it in OpenUI Lang, with its statement, engine and control counts; lines a What-if touched are marked. |
| **Compare** | Fork the world and run both side by side; differences are highlighted. |
| **Branch** | Pause at a moment, change a setting, and replay the future from there. |
| **What matters most** | Every setting is nudged ±20% and the engines rerun to rank what drives the outcome. |
| **Predict first** | Lock in a guess, run the world, and see how close you were. In a class, the teacher sees every prediction scored by the server. |
| **Why?** | Ask about any moment; the answer is grounded in the model's own rules and values. |
| **Become anyone** | Take a role inside the world: controls outside your role lock, the numbers you care about are outlined. |
| **Rehearse** | An in-character interviewer or counterpart who follows up, with scores after each answer. |
| **Share** | Save, publish, remix, embed, export PNG, GIF, CSV or Markdown. Notes pin to moments on the timeline. |

<img src="docs/images/openui-inspector.png" alt="The OpenUI inspector: the projectile world as OpenUI Lang, with statement, engine and control counts" width="100%" />

<br />

## How it works

```mermaid
flowchart LR
  Q[Your question] --> F{Fit check}
  F -- unsafe or unclear --> R[Kind refusal + safe suggestions]
  F -- simulate --> M[Model writes OpenUI Lang]
  M -. plan streams to screen .-> U[You]
  M --> V[Validator: parse, run headless,<br/>probe every control and verdict]
  V -- problems --> P[Repair patch] --> V
  V -- ok --> S[Source check: Sourced values verified]
  S --> W[World in your browser]
  W --> E[Engines run locally:<br/>mechanics · stock and flow · agents ·<br/>games · decisions · Monte Carlo]
```

- **Engines:** RK4 mechanics with drag, wind, springs and bounces; stock-and-flow with events and agents; iterated games with ten strategies and tournaments; decision trees; Monte Carlo spreads. All run in a Web Worker.
- **Validator:** every world is parsed, run, and probed before you see it. Dead controls, broken references, verdicts that never change, parts left out of a model and duplicate names are caught; most are repaired automatically.
- **Sandbox:** when no engine fits, custom code runs in an isolated page with its own content security policy, no network, and a watchdog that stops runaway loops.
- **Spend control:** every server-side model call reserves its worst-case cost before it starts and settles to the real cost; a hard cap can never be crossed, and with Supabase set the ledger is shared by every server.

<br />

## Quality, measured

| Check | Result |
|---|---|
| 230-question evaluation across physics, business, society, health, ecology, games, decisions, maths, engineering, open-ended and adversarial prompts | 227 / 230 built or refused correctly on the first pass; both build failures traced to the engine and validator and fixed |
| Blind review of 124 worlds by a separate model judge | 74 useful; the 16 weakest, rebuilt after the fixes it drove: 11 useful (from 0) |
| Unit tests (engines against closed-form physics and finance, validator, spend meter, source checks, storage, change descriptions, Monid lookups) | 112 / 112 |
| Browser suites on a production build | Features 33 / 33 · Community 20 / 20 · Security 15 / 15 · Offline 4 / 4 |
| Accessibility (axe, WCAG 2.2 AA, light and dark) | 0 violations |
| Visual sweep, 16 pages × desktop and phone × light and dark | 0 console errors |

<br />

## Every claim, and where it is checked

| Claim | Code | Test |
|---|---|---|
| Numbers come from engines, never from the model's text | `src/engines/`, `src/world/runtime.ts` | `src/engines/__tests__/engines.test.ts`, `src/worlds/__tests__/numbers.test.ts` |
| Fetched data is used only if the number is in the response, and each run is charged once | `src/server/ground.ts` | `src/server/__tests__/ground.test.ts` |
| A *Sourced* label is earned, not claimed | `src/server/sources.ts` | `src/server/__tests__/sources.test.ts` |
| Every world is run and probed before you see it | `src/world/validate.ts` | `src/world/__tests__/status.test.ts`, `orphans.test.ts`, `dedupe.test.ts` |
| A What-if says exactly what changed | `src/world/inspect.ts` | `src/world/__tests__/inspect.test.ts` (against a real What-if) |
| Predictions are scored by the server, not the browser | `src/server/score.ts` | `src/server/__tests__/score.test.ts` |
| The spend cap can never be crossed | `src/server/meter.ts` | `src/server/__tests__/meter.test.ts` |
| Fetched pages cannot reach private networks | `src/server/safe-fetch.ts` | `src/server/__tests__/safe-fetch.test.ts` |
| Custom code is sandboxed and stopped if it runs away | `public/sandbox.html` | `qa/sandbox-hostile.mjs` |

<br />

## Run it

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

Open http://localhost:3000.

The [public demo](https://moshimo-rouge.vercel.app) runs the built-in worlds for everyone and builds new worlds with a key you paste in Settings; it does not keep saved worlds or accounts (`MOSHIMO_READ_ONLY=1`). Run your own copy for everything.

Add `ANTHROPIC_API_KEY` to build new worlds with the server's key, or paste your own key (Anthropic, OpenAI or NEAR AI Cloud) in **Settings**: it stays in your browser and is sent only with AI requests. The seven built-in worlds work with no key at all.

### Configuration

| Variable | Purpose |
|---|---|
| `ANTHROPIC_API_KEY`, `MOSHIMO_PROVIDER` | Server model key and provider (`anthropic`, `openai`, `nearai`) |
| `MOSHIMO_WORLD_MODEL`, `MOSHIMO_FAST_MODEL`, `MOSHIMO_TALK_MODEL` | Model per task (default Claude Sonnet 5.5) |
| `MOSHIMO_SPEND_CAP_USD` | Hard ceiling on server-key model spend |
| `SESSION_SECRET`, `MOSHIMO_ORIGIN` | Signed sessions and the origin passkeys are bound to (required in production) |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Shared storage and spend ledger (schema in `supabase/schema.sql`); local files under `.data/` otherwise |
| `MONID_API_KEY`, `MONID_MAX_TOTAL_USD` | Real-world data for starting values, with a hard data-spend cap |
| `MOSHIMO_READ_ONLY` | `1` turns off saving, accounts and classes (public demo mode) |

### Tests

```bash
npx vitest run              # engines, validator, meter, sources, storage
node qa/features.mjs        # every world feature in a real browser
node qa/community.mjs       # two people, passkeys, classes, notes
node qa/hostile-api.mjs     # limits, SSRF, rate limits, replay
node qa/a11y.mjs            # WCAG 2.2 AA in light and dark
node qa/sweep.mjs /         # screenshots on desktop and phone, light and dark
```

<br />

## Licence

MIT. See [LICENSE](LICENSE).

## Stack

Next.js · TypeScript · OpenUI · Vercel AI SDK · Claude · Zod · Zustand · Playwright · Vitest · Supabase · passkeys (WebAuthn)

<br />

<div align="center">

**もしも** means *what if*.

</div>
