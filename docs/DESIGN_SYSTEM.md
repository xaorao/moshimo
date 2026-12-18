# Moshimo — Design system

## 1. Direction
Japanese scientific editorial design mixed with miniature physical worlds: a beautifully made Japanese science textbook you can touch. Calm paper, precise ink, one red accent, small worlds built like dioramas.

References and what each gives us:
| Reference | Borrow |
|---|---|
| MUJI | Restraint, honest materials |
| Japanese science textbooks | Technical illustration, numbered annotations, figure captions |
| Japanese architecture magazines | Strict grid, generous whitespace, small caps labels |
| Nintendo hardware | Playful, obvious affordances |
| Japanese stationery | Paper texture, ruled lines, muted colour |
| Teenage Engineering | Physical-feeling controls, tiny precise labels |
| Apple Calculator | Instant feedback |
| PhET | Educational clarity |

## 2. Colour
| Token | Hex | Use |
|---|---|---|
| `paper` (warm rice paper) | `#F5F3ED` | App background |
| `porcelain` | `#FCFBF7` | Workspace, stage |
| `sumi` (ink) | `#22231F` | Primary text, lines |
| `vermilion` | `#DC4935` | Primary action, the one moving thing, changes |
| `indigo` | `#334E72` | Secondary information, links, second series |
| `matcha` | `#889476` | Success, positive outcomes |
| `graphite` | `#777972` | Annotations, axes |
| `sand` | `#DDD8CA` | Borders, rules, grid |
Dark mode ("night ink"): background `#1B1C19`, surface `#24251F`, text `#ECE9E0`, vermilion lifted to `#E8624F`, indigo to `#7F9CC4`, matcha to `#A3AE8F`, borders `#3A3B35`. Contrast, measured (WCAG ratio on `paper`): sumi 14.3 · indigo 7.7 · graphite 4.0 · vermilion 3.8 · matcha 2.9. So:
- Vermilion, graphite and matcha fail AA for small text (needs 4.5). Use them for marks, fills, large text and icons only.
- Text tokens for small sizes: `vermilion-ink` `#BF3A27` (4.9), `graphite-ink` `#66685F` (5.1), `matcha-ink` `#5E6A4E` (5.2).
- Primary button: white on `#BF3A27` (5.5). White on `#DC4935` is 4.2 and fails for normal-size labels.
- Dark mode text pairs all pass (lowest: vermilion 4.6 on surface).

## 3. Type
| Role | Face |
|---|---|
| English display | Instrument Serif |
| English interface | Geist |
| Japanese display | Shippori Mincho |
| Japanese interface | Noto Sans JP |
| Numbers, units, equations | IBM Plex Mono (tabular) |
Scale (px): 12 / 14 / 16 / 20 / 28 / 40 / 64. Labels in small caps with +4 % tracking. Figure captions: "Fig. 3 — Range vs angle".

## 4. Grid and shape
- 8 px base, 12-column editorial grid, wide margins.
- Corners: 2 px on controls, 0 on panels. No pill cards.
- Rules (1 px `sand`) separate areas instead of shadows. One soft shadow only for objects on the stage, as if lit from top-left.
- Ruled-paper and dotted-grid backgrounds for stages; subtle paper grain at 3 % opacity.

## 5. Components
Slider like a physical fader with a notch; stepper with tactile ticks; toggle as a small rocker; buttons are ink outlines, primary is solid vermilion; readouts are mono numbers with a small-caps label and unit; annotations in a light hand-drawn line (Rough.js) with a numbered circle.

## 6. Worlds (same book, different chapters)
| World | Look |
|---|---|
| Physics | Paper lab, vermilion ball, launcher, ruler, dotted trajectories, handwritten notes |
| Business | Miniature Japanese coffee shop: customers, staff, inventory, cash register, live ledger |
| Society | Miniature city: trains, roads, pedestrians, buildings, flows |
| Psychology | Illustrated tabletop: characters, decision cards, visible consequences |
| Personal decisions | Editorial timeline with branching paths, expenses, milestones, events |
Rendering: orthographic, low-poly dioramas in React Three Fiber with flat paper materials and one light, or SVG for 2D worlds. One illustration kit (objects, people, buildings) drawn once and reused.

## 7. Motion
Motion only explains: things move because the simulation moves them. UI transitions 150–250 ms, ease-out; layout changes with Motion's layout animation; no idle loops; full reduced-motion path.

## 8. Never
Purple AI gradients · glowing blue backgrounds · heavy rounded cards · glassmorphism · random Japanese characters as decoration · floating sparkle icons · generic SaaS dashboards · animation for its own sake · giant empty chat windows · cherry blossoms, Mount Fuji, anime clichés.
