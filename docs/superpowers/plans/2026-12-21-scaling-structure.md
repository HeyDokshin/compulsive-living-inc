# Structure That Scales Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the plugin graph, file sizes and test layout checkable and structured, and split the two engine files that mix concerns — with no change in behaviour.

**Architecture:** Rules become tests under `tests/architecture/`. `PluginApi` is composed from per-domain interfaces and builders. Room transit moves out of the composition root. Tests mirror `src/`.

**Tech Stack:** TypeScript 7 (strict), Vitest 5, oxlint, Vite 8.

**Spec:** `docs/superpowers/specs/2026-12-21-scaling-structure-design.md`

## Global Constraints

- No behaviour change; `@sdk` exports and the `PluginApi` shape stay identical (`tests/**/sdk.test.ts` passes untouched).
- Verification during work: `npx tsc --noEmit`, `npx oxlint --deny-warnings` on touched files, `npx vitest run <file>` for touched modules. No full run, no e2e.
- Plugins import only `@sdk`; the engine never imports plugins or the SDK.
- One commit per task; messages in English.

## Review Focus

- A plugin that guards a service with `services.has` in one file and calls `services.get` unguarded in another: the check works per plugin, so it passes — accepted, the provider is declared either way.
- An optional dependency cycle (`economy ↔ museum`): both load, neither is reported skipped (Task 1 test).
- A hard dependency cycle: still reported and skipped (existing `plugins.test.ts`).
- Tests that build paths from `import.meta.dirname`: after the move the repository root is found by a shared helper, not by counting `..` (Task 5).
- A new 700-line file: the ceiling test fails and names it (Task 4).

---

### Task 1: Checked plugin graph

**Files:**
- Create: `tests/architecture/plugin-graph.test.ts`, `tests/architecture/sources.ts` (shared: `ROOT`, `walkTs(dir)`, `pluginSources(): Map<id, text>`)
- Modify: `src/engine/plugins/PluginManager.ts` (`resolveOrder`), the plugins with undeclared uses, `tests/plugins.test.ts`

- [ ] Test `resolveOrder`: A optional→B, B optional→A; both in the order, `states` has no `skipped` entry. Run: fails.
- [ ] In `resolveOrder`, an optional dependency that is already being visited is passed over (no `skip`).
- [ ] `plugin-graph.test.ts`: per plugin read `dependsOn` / `optionalDependsOn` and every `services.provide|get|has('<name>'`; assert (a) each used service of another plugin has its provider among the plugin's declared dependencies, transitively; (b) a service fetched with `get` and never checked with `has` in that plugin has its provider among hard dependencies, transitively; (c) hard dependencies are acyclic; (d) every declared dependency names an existing plugin.
- [ ] Add the missing `optionalDependsOn` entries until it passes. Commit.

### Task 2: `PluginApi` by domain

**Files:**
- Create: `src/engine/plugins/api/<domain>.ts` — each exports the interface (`RenderApi`, `WorldApi`, …) and `create<Domain>Api(ctx: ApiContext)`; `src/engine/plugins/api/context.ts` (`ApiContext { game, def, owner, track, ns }`)
- Modify: `src/engine/plugins/PluginApi.ts` (composes the interfaces), `src/engine/plugins/createPluginApi.ts` (composes the builders)

- [ ] Move interface members verbatim (comments included) into domain files; `PluginApi` keeps the same member names.
- [ ] Move builder bodies verbatim; shared mutable state of a domain stays inside its builder.
- [ ] `tsc`, `vitest run` for `sdk`, `plugins`, `engine`, `mods` tests. Commit.

### Task 3: Room transit out of `Game.ts`

**Files:**
- Create: `src/engine/world/RoomTransit.ts`
- Modify: `src/engine/Game.ts`, callers of `changePlace` / `openSpace` / `moveActor` / `rooms`

- [ ] Move `createInteriors`, `rooms`, `changePlace`, `openSpace`, `leaveCorners`, `restoreSea`, `moveActor` and their private state into a class that gets the `Game` it serves; `Game` keeps thin members only where other engine code needs them.
- [ ] `tsc`, `vitest run` for `rooms`, `house`, `save`, `engine` tests. Commit.

### Task 4: File size ceiling

**Files:**
- Create: `tests/architecture/file-size.test.ts`

- [ ] Limit 600 lines for `src/**/*.{ts,tsx}`. `KNOWN: Record<path, lines>` holds today's larger files; fail when a file not listed exceeds the limit, when a listed file grew, and when a listed file is now under the limit or gone (remove it from the list). Commit.

### Task 5: Tests mirror the code

**Files:**
- Move: `tests/*.test.ts` → `tests/engine/<area>/`, `tests/plugins/<id>/`, `tests/architecture/` (`git mv`); `tests/ci`, `tests/e2e` stay
- Modify: relative imports in moved files; root lookups use `tests/architecture/sources.ts`' `ROOT`; `CLAUDE.md`, `README.md` mentions

- [ ] Map each test by what it imports most (`src/plugins/<id>` → that plugin; `src/engine/<area>` → that area; mixed integration → `tests/engine/game/`).
- [ ] Move, rewrite imports, `tsc`, then run each moved folder once (targeted runs). Commit.

### Task 6: Docs

**Files:**
- Modify: `docs/02-architecture.md` (repository structure, plugin list by role, the rules now checked), `docs/04-roadmap.md` (entry in the technical track), `docs/05-plugins.md` if it names moved paths, `CLAUDE.md` (test paths)
- Move: dated audits and slices `docs/09…18` → `docs/audits/`; fix links

- [ ] Commit.
