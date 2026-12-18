# OpenUI — verified facts for Moshimo

Each fact below was read in the cloned source at `repos/openui` (commit `ddaec48`). Re-check after `git pull`.

| Fact | Source |
|---|---|
| OpenUI Lang is line-oriented: `name = Component(args)`; positional args in Zod key order; rendering starts at `root` | `spec/overview.md` §1.1, §2.1 |
| Names can be used before they are defined; unresolved = "not yet" | `spec/overview.md` §2.2 |
| Every partial stream is a valid page; parser closes open brackets/strings | `spec/overview.md` §2.3 |
| Built-in actions: `@ToAssistant`, `@OpenUrl`, `@Set`, `@Reset`, `@Run`; multiple via `Action([...])`; libraries add custom actions (host gets them via `onAction`) | `spec/overview.md` §2.4, `docs/.../interactivity.mdx` |
| Incremental editing: model sends changed statements; `mergeStatements` merges by name after the patch stream ends; `name = null` deletes; `$variables` always kept; enable with `editMode: true` | `spec/overview.md` §2.6, `docs/.../incremental-editing.mdx` |
| Expressions (arithmetic, comparison, ternary, member access, indexing) evaluate on the client | `spec/overview.md` §2.7 |
| Built-ins: `@Count @Sum @Avg @Min @Max @First @Last @Filter @Sort @Round @Abs @Floor @Ceil @Each` | `docs/.../functions.mdx` |
| Custom functions via `defineFunction({ name, description, params, returns, fn })`; pure and synchronous; errors evaluate to `null` with `runtime-error` | `spec/overview.md` §2.11, `functions.mdx` |
| `$variables` are reactive state; passing one to a component binds it two-way; custom components bind with `useStateField(name, value)` | `spec/overview.md` §2.9, `docs/.../interactivity.mdx`, `packages/react-lang/src` |
| `Query(tool, args, default, refreshSeconds?)` re-runs when a `$var` written directly in its args changes; `Mutation` runs only via `@Run`; result has `status/data/error` | `spec/overview.md` §2.10, `queries-mutations.mdx` |
| Components: `defineComponent({ name, description, props: z.object, component })`; `createLibrary({ root, components, componentGroups, functions, actions })`; use `import { z } from "zod/v4"` | `docs/.../defining-components.mdx` |
| System prompt from the library: `generateSystemPrompt({ library: lib.toSpec(), promptOptions })` from `@openuidev/lang-core` | `spec/overview.md` quickstart |
| React render: `<Renderer library response isStreaming onAction onError />` | `spec/overview.md`, `interactivity.mdx` |
| Errors are objects `{ source, code, statementId, message, hint }`; send back for a one-line fix | `spec/overview.md` §2.12 |
| Library evolution: add props only at the end, never reorder/remove, new required props need defaults | `spec/overview.md` §3 |
| Message protocol: `]]>openui:content`, `]]>openui:context`, `]]>openui:end`; model never sees these lines | `spec/overview.md` §4 |
| Sandboxed HTML artifact pattern (iframe, raw/rendered tabs) | `examples/miscellaneous/html-artifact` |
| AI SDK example: Next 16.4.6, React 19.2, `@openuidev/react-lang` 1.3.0, `lang-core` 1.3.0, `react-headless` 0.20.6, zod 4 | `examples/agent-frameworks/vercel-ai-sdk/package.json` |
| Scaffold: `npx @openuidev/cli@latest create`; skill: `npx skills add thesysdev/skills --skill openui` | `README.md` |

## Verified by an early prototype
- A custom component with a running engine loop mounts once and survives the whole stream.
- `useStateField` writes from a 60 fps loop: no dropped frames (headless Chromium).
- `mergeStatements` after the patch ends keeps the engine instance and `$state`. Rendering a half-streamed patch remounts the engine: never do that.
- `reactive(z.number())` + `useStateField(name, value)` binds a custom slider two-way.
- The dev Inspect widget mounts only when `NODE_ENV === "development"`; a production build renders only `#root` (checked).

## Not yet verified
- Frame budget on a real mid-range laptop and phone with a heavy world.
