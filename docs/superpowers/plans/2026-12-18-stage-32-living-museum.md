# Stage 32 part 1: living museum — plan

**Spec:** docs/superpowers/specs/2026-12-18-stage-32-living-museum-design.md · executed inline, test first.

**Constraints:** plugins import only `@sdk`; saved data stays serializable and old saves load; no allocation in hot
paths; during work only `tsc --noEmit` and targeted `vitest run <file>`.

**Review focus**
- everything donated and every expedition finished before the chains existed → all chains complete
- one gift never counts twice inside a chain; two chains may share a fact
- keepsake claimed with full pockets → nothing lost, claim stays open
- save made inside a hall whose plan changed → the player isn't walled in
- starting a new island after another → no facts leak from the previous one

- [x] 1. `expeditions`: service `expeditions:progress` `{ arrived(), notes(), finished(): readonly string[] }`
- [x] 2. `museum/research.ts`: `reconcileResearch(state, chains, facts, day)` replaces `recordResearchEvent`
- [x] 3. `museum/exhibits.ts`: all species required by default; `HallPlan.showcases` (runs of `E`), one species per cell
- [x] 4. Artifacts: `model` per artifact, `A` cells in `museum:hall_memory`, lore at the pedestal and the desk
- [x] 5. `museum/keepsakes.ts` + `content/museum/museum.keepsakes.json5`: 5 unique decor pieces, claimed once
- [x] 6. Fish: no `months`/`hours`/`weather` on any fish; encyclopedia texts match; roster test guards it
- [x] 7. In-game check of both halls, the desk, reload inside a hall; roadmap and plugin docs
