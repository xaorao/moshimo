# Moshimo — UX

## 1. Principles
1. **The world is the answer.** No giant chat window. Text exists only as captions, explanations and the input line.
2. **Touch first, type second.** Anything typed can also be done by hand, and vice versa.
3. **Feedback within one frame.** Moving a slider moves the world now (Apple Calculator immediacy).
4. **Show the machinery.** Every number can be clicked to see where it came from.
5. **Predict before you see.** Curiosity is strongest just before the answer; the product leans on that (PhET).
6. **Honest limits.** When the model is simplified, it says so on the canvas, not in a footnote.
7. **One visual language.** Every world looks like a page of the same book.

## 2. Screens
### Home
- One question, large serif: "What would you like to try?" / 何を試してみますか？
- A single input that accepts text, files, links and voice (paper-clip and mic, no sparkle icon).
- Below: a shelf of miniature worlds (illustrated tiles), each a one-click start: launch a rocket, run a coffee shop, negotiate your salary, build an ecosystem, survive a financial crisis, manage a football club, rehearse a hard conversation, experiment with electricity, run a country.
- Footer row: your saved worlds (if any).

### Context step (only when needed)
- A small generated form slides in beside the input: 1–4 questions, each with a default and a "why we ask" line. "Use defaults" is always one click.

### World workspace
| Area | Content |
|---|---|
| Centre | The stage: the miniature world |
| Left | Objects and parameters (sliders, steppers, toggles), grouped |
| Right | Live outcomes, explanation, Reality Check tab |
| Bottom | Timeline: play, pause, step, speed, scrub, branch markers |
| Top | Title, mode switch (Understand / Experiment / Rehearse), What If line, Fork, Save, Share, Remix |
Layout adapts: rehearse worlds give the centre to the persona and whiteboard; business worlds widen the right panel; panels resize (React Resizable Panels) and collapse on mobile into bottom sheets.

### Parallel Worlds
Up to four stages in a grid, one shared timeline, a diff strip under each showing how it differs from the original (in vermilion) and the outcome delta (matcha or vermilion).

### Reality Check
Equations typeset, each constant with its source and unit, assumptions as a checklist the user can untick (unticking changes the world), uncertainty as ranges, "what this model cannot tell you".

### Library, Discover, Profile
Paper index-card grid, sorted by last opened; Discover adds collections and the daily world.

## 3. Key flows
1. **Prompt → world:** type → (optional context form) → shell appears with title and stage outline → objects draw in → controls unlock with a soft "ready" tick → first suggested experiment shown as a pencil note.
2. **What If:** type "what if the moon disappeared" → patch preview as a margin note listing changes → Accept / Undo → world continues from the same tick.
3. **Fork:** Fork button → choose what differs → grid view.
4. **Rewind and branch:** drag the timeline back → change a slider → "new branch from 14 s" → branch tree in the timeline.
5. **Challenge:** "Where will it land?" → user drags a marker → Launch → distance error shown with the reason.
6. **Save and share:** Save (auto-named) → Share sheet with view / remix link and embed code.

## 4. States every screen must handle
Empty · loading (shell streaming) · partial (some objects missing) · validator repairing ("tuning the model…") · limited model (labelled) · refused (with the nearest honest alternative) · error with retry · offline (saved worlds only) · reduced motion · very long titles · Japanese text · 390 px width.

## 5. Micro-interactions
- Slider detents at meaningful values (45°, g on Earth/Moon/Mars).
- Hover a readout → the part of the world that drives it is outlined.
- Numbers tick with tabular figures; no bouncing.
- Pencil-style annotations appear where something notable happens (peak, break-even month).
- Sounds: optional, soft paper and wood clicks, off by default.

## 6. Accessibility
Every control is a real form element with a label; canvas worlds publish a live text summary ("Ball at 12.4 m, rising"); full keyboard map (space = play, ←/→ = step, [ ] = speed, F = fork); contrast AA on all text; outcome colours never rely on hue alone (icons and sign as well).
