# Moshimo — Feature list

Everything below is in scope. Order is build order (each depends on the ones above it), not a cut line.

## A. Foundation
| # | Feature | Done when |
|---|---|---|
| A1 | World Library: Frame, Objects, Rules, Engines, Controls, Outputs, Learning groups | Each component has a Zod schema, renderer, story, test |
| A2 | Custom functions (`@Range`, `@BreakEven`, …) with unit checks | Match independent recomputation in tests |
| A3 | Custom actions (`@Fork`, `@Rewind`, `@Branch`, `@Snapshot`, `@Predict`, `@Explain`, `@WhatIf`) | Each handled by host and covered by e2e |
| A4 | Deterministic clock, seeded RNG, snapshot/restore for every engine | Same seed + inputs = same trace |
| A5 | System prompt generated from the library, edit mode on | Prompt regenerates on build |
| A6 | Validator: parse, headless run, checks, repair loop | Bad worlds never reach the user unlabelled |

## B. Generation
| # | Feature |
|---|---|
| B1 | Universal input: text, files (PDF, DOCX, XLSX, CSV), images, links, voice |
| B2 | Intent and mode detection (Understand / Experiment / Rehearse), level detection (class 11, expert) |
| B3 | Context form: only questions that change the model, defaults shown |
| B4 | Research with sources (formulas, constants, local prices, data) |
| B4b | Grounding: real starting values from Monid with provenance labels (sourced / estimated / derived) |
| B5 | Engine selection and world planning |
| B6 | Streaming world generation: shell first, objects fill in |
| B7 | Level 2 modelling: new equations, flows, behaviours, events |
| B8 | Level 3 sandbox for custom simulations |
| B9 | Honest refusal / simplified model with stated limits |

## C. Engines
Mechanics 2D (analytic + Rapier) · Mechanics 3D · Stock-flow system dynamics · Agent-based · Game theory · Decision tree · Queueing / discrete event · Probability / Monte Carlo · Network / graph · Roleplay (personas with memory) · Experiment (hypothesis, trials, observations) · Python worker (Pyodide) for numeric methods.

## D. Signature features
| # | Feature | What it does |
|---|---|---|
| D1 | What If | Plain-language change → patch → diff preview → accept/undo |
| D2 | Parallel Worlds | 2–4 forks side by side, synced clock, outcome diff |
| D3 | Time Machine | Play, pause, step, speed, scrub, rewind, branch from the past |
| D4 | Butterfly Effect | Sensitivity sweep + cause graph for any variable |
| D5 | Become Anyone | Role switch with its own controls and view |
| D6 | Reality Check | Equations, constants with sources, assumptions, uncertainty, limits |
| D7 | Challenge Me | Predict first, then run; scored; graded challenges |
| D8 | Explain | "Why?" grounded in the engine trace, pointing to tick and rule |
| D9 | Bring Your Own World | Uploaded data calibrates the model (e.g. real sales sheet) |
| D10 | Remix | Change rules, environment, goal; lineage kept |
| D11 | Discover | Public gallery, search, collections, quick experiments, daily world |
| D12 | Ask Anyone | Question any actor in the world about why it acted, answered from its parameters and trace |

## E. Keep and share
Save worlds · Library with resume · Share link (view / remix) · Embed for teachers · Export (PNG, GIF of a run, CSV of outcomes, equations as Markdown) · Version history per world.

## F. Flagship worlds
Projectile lab · Coffee shop · Free transit city · Prisoner's dilemma table · Interview room · Ecosystem. Each with hand-tuned art, challenges and a Reality Check reviewed by a person.

## G. Accounts and community
Sign in · Profiles · Collections · Classrooms (teacher shares, students submit predictions) · Observations (comments pinned to a tick in a run) · Moderation.

## H. Platform quality
EN + JA UI (Hindi next) · WCAG 2.2 AA · reduced motion · mobile layout · offline resume of saved worlds · telemetry on time to first interaction and validator pass rate · 200-prompt eval set in CI.
