# Moshimo — Product Requirements

## 1. One line
Moshimo turns any question into an interactive world you can experiment with, so you find the answer yourself instead of reading it.

Tagline: **Don't just ask. Try it.**
Japanese mark: もしも (moshimo, "what if").

## 2. The problem
- AI answers are text. Text explains; it does not let you test. A class 11 student reads the projectile formula and still cannot predict where the ball lands.
- Good interactive simulations exist (PhET, Desmos, NetLogo, business-plan spreadsheets) but each covers one domain, is built by hand, and cannot be bent to the user's exact situation ("my coffee shop, ₹5 lakh, in Pune").
- People rehearse important things (an interview, a launch, a hard conversation) in their head, with no feedback.

## 3. The product
The user describes something they want to understand, test or practise. Moshimo asks only what it truly needs, then builds a small working world around it: objects, variables, rules, controls, live outcomes and an explanation. The user changes things and watches the consequences. They can ask "what if…" in plain words, run parallel versions side by side, rewind to any moment, and inspect exactly how the model works.

### Three modes (switchable inside one world)
| Mode | Purpose | Example |
|---|---|---|
| Understand | Learn a concept by interacting with it | How does projectile motion work? |
| Experiment | Test a hypothesis, find what changes what | What happens if gravity doubles? |
| Rehearse | Practise a real situation before living it | Can my ₹5 lakh coffee shop survive a year? |

## 3b. Why we win against existing products
Gemini, ChatGPT and Claude generate model-written code whose maths nobody checks, as one run, with no visible model; PhET and Brilliant are trustworthy but fixed catalogues. Moshimo is the only one where a real engine computes, inputs are sourced, the model is visible, and worlds branch, rewind and remix.

## 4. Users and their jobs
| User | Job | Success looks like |
|---|---|---|
| Student (school, college) | Understand a concept the textbook did not land | Predicts an outcome correctly before running it |
| Teacher | Get a lesson-ready interactive for tomorrow's class | Shares a link; the class experiments on it |
| Founder / small business owner | Test a plan before spending money | Sees break-even month and what kills the business |
| Job seeker / professional | Rehearse an interview or negotiation | Gets scored feedback and replays a better answer |
| The curious | Explore "what would happen if…" | Discovers something they did not know |
| Researcher / analyst | Sketch a model fast, inspect and share it | Exports the equations and assumptions |

## 5. Flagship worlds (the bar every other world is measured against)
1. **Projectile lab (physics).** "Teach me projectile motion like I'm in class 11." Paper lab, vermilion ball, launcher, ruler, dotted trajectories; angle, speed, gravity, drag; range, peak, flight time; predict-then-launch challenges; compare trials.
2. **Coffee shop (business).** "I have ₹5 lakh. Can I survive running a coffee shop?" Miniature shop with customers, staff, inventory, cash register; price, hours, staff, rent; monthly cash flow, break-even, runway; random events (rent hike, rainy month, competitor opens).
3. **Free transit city (society).** "What happens to a city if public transport becomes free?" Miniature city with trains, roads, people; ridership, congestion, emissions, budget over time; behavioural assumptions exposed and adjustable.
4. **Prisoner's dilemma table (decisions/psychology).** Two players, cards, payoff matrix, AI opponents with named strategies, tournaments, observations.
5. **Interview room (rehearsal).** "PM interview at a startup tomorrow." Interviewer persona, timed product case, whiteboard, follow-ups, scored rubric, replay with a better answer.
6. **Ecosystem (biology).** "What if all the predators disappear?" Predator–prey populations, food web, time control.

Each flagship is built to PhET-level clarity. The generator must also handle unfamiliar prompts inside the same engine families (see ARCHITECTURE §4).

## 6. Requirements

### 6.1 Generation
- R1. Accept text; also documents, spreadsheets, images, links and voice as context (Bring Your Own World).
- R2. Ask only the missing questions that change the model (budget, city, level). Ask with a small generated form, not chat. Offer sensible defaults and say what was defaulted.
- R3. Produce a validated World Spec (ARCHITECTURE §3) and render it with OpenUI while it streams. The world shell appears in under 1.5 s; the first interactive control in under 4 s (targets, to be measured).
- R4. Every number comes from an engine run on the client or a host tool. The model never writes outcome numbers.
- R5. Before display, run the world headless and check it: no NaN or infinity, values in plausible bounds, conservation or accounting identities hold, controls actually change outputs. Failed checks are repaired by the model through an incremental patch, or the world is shown with the limitation stated.
- R5b. Starting values are grounded in real data where it exists (Monid). Every input is labelled sourced, estimated or derived, with its provenance.
- R6. When something cannot be modelled honestly, say so and offer the nearest honest model (for example a simplified, labelled educational model).

### 6.2 Interaction
- R7. Direct manipulation: sliders, drag on the canvas, steppers, toggles, cards; everything also reachable by keyboard.
- R8. What If: a plain-language change mid-run becomes an OpenUI incremental patch to the world (new rule, new event, changed constant). The patch is shown as a diff the user can accept or undo.
- R9. Parallel Worlds: fork the current world into 2–4 variants and run them side by side with synced time and a diff of outcomes.
- R10. Time Machine: play, pause, step, speed, scrub, rewind to any tick, branch from any past state.
- R11. Butterfly Effect: pick one variable and see its influence on every output (sensitivity sweep and a cause graph).
- R12. Become Anyone: switch role inside a world (founder, customer, competitor, investor) with a different control set and view.
- R13. Challenge Me: predict before running; score the prediction; graded challenges per world.
- R14. Explain: "why did this happen?" answers grounded in the engine trace, pointing at the moment and the rule.
- R15. Reality Check: equations, constants with sources, assumptions, uncertainty ranges, known limits, model version.

### 6.3 Keep and share
- R16. Save worlds (spec + state + branches) to the user's library; resume exactly.
- R17. Share by link, read-only or remixable; embed for teachers.
- R18. Remix: open someone's world, change rules, environment or goal; lineage is kept.
- R19. Discover: public gallery with search, collections and "quick experiments".
- R20. Creator profiles and collections (teachers publish lessons, researchers publish experiments).

### 6.4 Quality
- R21. Accessible to WCAG 2.2 AA: keyboard, screen-reader text for every canvas state, reduced motion, colour-blind safe outcome colours.
- R22. 60 fps on a mid-range laptop for flagship worlds; mobile usable at 390 px wide.
- R23. English and Japanese UI; Hindi next (the user base in examples is Indian).
- R24. Zero console errors; every generated world passes the validator.

## 7. Why people come back
- A library of their own worlds that resume exactly where they stopped.
- Rehearse worlds for real upcoming events (interview, launch, exam) with improvement over attempts.
- Teachers' shared worlds used every class.
- Daily "Moshimo of the day" quick experiment in Discover.

## 8. Success metrics
| Metric | Target |
|---|---|
| Prompt → interactive world, success rate on the 200-prompt eval set | ≥ 90 % pass validator, ≥ 80 % rated "useful" by a blind reviewer |
| Time to first interaction | < 4 s median |
| Interactions per session | ≥ 15 |
| Prediction accuracy improvement within a session (Challenge mode) | measurable rise between first and last prediction |
| Return within 7 days | tracked from day one |
| Physics and finance numbers | match independent recomputation exactly (tests) |

## 9. Out of bounds
- Medical, legal or financial advice dressed as certainty. Rehearse worlds show ranges and assumptions, never promises.
- Simulating real private individuals.
- Hiding the model. A world without a Reality Check does not ship.

## 10. Open questions
- Model provider and cost per world (Claude via AI SDK is the default; OpenUI Gateway is an option). NOT VERIFIED: cost per generation.
- Monid coverage for Indian data (rent, demographics in ₹). NOT VERIFIED. Monid itself is decided as the grounding layer (RESEARCH §4).
- Depth of the interview world: voice in and out, or text first.
