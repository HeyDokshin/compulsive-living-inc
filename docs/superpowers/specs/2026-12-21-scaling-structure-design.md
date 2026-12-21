# Structure that scales — design

Date: 2026-12-21 · Branch: `arch/scaling-structure` (from `main`)

## Intent

The layering (`engine → sdk → plugins → content`) holds and is enforced. What will hurt as the game
grows from 62 plugins is everything that is kept right by hand: the plugin dependency graph, the
size of entry files, one 531-line `PluginApi`, a flat `tests/` folder and docs that drifted. Make
those checkable or structured, without changing behaviour.

## Goals

1. **Checked plugin graph.** An architecture test: every service of another plugin that a plugin
   uses is declared (`dependsOn` or `optionalDependsOn`); a `services.get` with no `services.has`
   guard needs a hard dependency; no cycles among hard dependencies. Fix the undeclared uses.
   `PluginManager.resolveOrder` must not report a plugin as skipped because of a cycle that runs
   through optional dependencies.
2. **`PluginApi` by domain.** Types and the builder (`createPluginApi.ts`) split into files per
   domain (`render`, `world`, `ui`, `save`…). `PluginApi` and `@sdk` stay exactly as they are.
3. **Room transit out of `Game.ts`** into a module next to `world/Interiors.ts`.
4. **File size ceiling.** A test: source files stay under a limit; today's larger files are on a
   list with their sizes, which may only go down.
5. **Tests mirror the code.** `tests/engine/<area>/…`, `tests/plugins/<id>/…`,
   `tests/architecture/…`, so `vitest run tests/plugins/fishing` works.
6. **Docs.** Current repository structure in `02-architecture.md`, dated audits under
   `docs/audits/`, a roadmap entry.

## Non-goals

- Grouping plugins into subfolders (breaks plugin discovery, HMR and mods).
- Redesigning `api.render` (snow, wear, lamps as generic ground layers) — a project of its own.
- Splitting the large plugin entry files now: without a full run it is too risky; the ceiling
  stops them growing and the list shows what to split next.

## Anti-goals

Any change in what the game does, in saves, or in what mods can import.

## Approaches

- **Structure by convention and docs only** — cheap, but drifts again; that is the present state.
- **Checks as tests + mechanical restructuring (chosen)** — the rules live in `tests/architecture`
  and fail when broken; restructuring is moves and splits with no behaviour change.
- **Deeper redesign (plugin tiers in folders, generic render layers)** — more leverage, but touches
  every plugin and the mod contract; not justified before the checks exist.

## Constraints

Per `CLAUDE.md`: during work only `tsc --noEmit` and targeted `vitest run <file>`; the full run is
the owner's before merging. One commit per goal.

## Left to the builder

Exact domain file names, the size limit (about 600 lines), how tests map to areas.

## Note

`main` does not have the HEY-28 branch yet. When it lands, its three tests
(`projects*.test.ts`, `decor-fixed.test.ts`) move to `tests/plugins/…`.
