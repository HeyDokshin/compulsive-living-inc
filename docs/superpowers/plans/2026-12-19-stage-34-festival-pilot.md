# Stage 34 festival pilot («Зимние огни») Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The winter festival gets a story in three parts (preparation → evening → aftermath) with four story steps, two optional activities, four items, two recipes, and a way to play a missed festival "from memory" in the museum archive.

**Architecture:** `events` stays the calendar (no save) and learns seasons, hemispheres and a preparation lead. A new plugin `festivals` holds arcs as data, a pure step machine modelled on `src/plugins/lighthouse/story.ts`, its own save, and wires game events to steps. The museum curator gets a "Праздники" tab that reads the `festivals:arcs` service.

**Tech Stack:** TypeScript (strict), zod schemas, Vitest, JSON5 content, Python voxel generators (`tools/models/*.py`).

**Spec:** `docs/superpowers/specs/2026-12-19-stage-34-festival-pilot-design.md`

## Global Constraints

- Plugins import only `@sdk`; a missing extension point is added to the SDK or to the owning plugin's service first.
- No magic numbers in systems: balance in the plugin's zod config (`api.config.define`); `config/<id>.json5` only overrides.
- Content ids are `namespace:name`; mechanics refer to tags (`#core:wood`), not concrete ids.
- Saved data has a schema, `version` and `migrate`, with a test in `tests/save-migrations.test.ts`.
- Simulation logic does not depend on three.js; pure modules are separate and tested.
- `noUnusedLocals` / `noUnusedParameters`; hot paths (per frame or tick) do not allocate.
- All new player-facing text goes through keys, Russian and English at once (`registerStrings('ru'|'en', …)` in `strings.ts`, key prefix `fest.`).
- Own names, characters and assets.
- While working: only `npx tsc --noEmit` and `npx vitest run <file>`. No full `npm run check`, no e2e.
- Rewards are paid once through `api.time.claim(key)`, whichever way they are reached.
- Seasonal festivals follow the season: in the south their dates move by six months. Preparation opens 7 days before the event (config).

## Review Focus

1. The festival window wraps the new year (15 Dec – 7 Jan) and, shifted south, does not (15 Jun – 7 Jul): preparation, "on" and "after" must be right on 8 Dec, 31 Dec, 1 Jan, 8 Jan in the north and 8 Jun, 7 Jul, 8 Jul in the south. (Task 1)
2. The player jumps over the whole window (date set forward a month, `time:day` with `catchUp`): the arc must end as "missed" and be playable from memory, not stuck half-started. (Task 3)
3. The date is set back into the window after the arc was finished this year: nothing restarts and no reward is paid twice. (Task 3)
4. Pockets are full when a reward is due: the reward waits and is given later, it is not lost and its claim is not spent. (Task 3)
5. An old save without the plugin's data, and a save made in the middle of a step, both load into a playable state. (Task 3)

---

### Task 1: Seasonal calendar in `events`

**Files:**
- Modify: `src/plugins/events/calendar.ts`, `src/plugins/events/index.tsx`, `content/events/events.calendar.json5`
- Test: `tests/festival-calendar.test.ts` (new)

**Interfaces:**
- Produces, in `calendar.ts`:
  - `When` gains `season?: 'spring' | 'summer' | 'autumn' | 'winter'` (a seasonal event) and `prep?: number` (days the guest comes early).
  - `shifted(w: When, hemisphere: 'north' | 'south'): When` — for the south and a `season` event, `from`/`to` moved by 6 months (the day clamped to the month's length, 28 for February); otherwise `w` itself.
  - `isOn(w: When, today: Day, hemisphere?: 'north' | 'south'): boolean` (default north, existing callers keep working).
  - `phaseOf(w: When, today: Day, lead: number, hemisphere: 'north' | 'south'): 'prep' | 'on' | null` — `prep` on the `lead` days before `from`.
  - `yearOf(w: When, today: Day & { year: number }, hemisphere): number` — the year the current or latest window started in (31 Dec 2026 and 5 Jan 2027 both give 2026).
- Produces, in the plugin: service `'events:now': { event(): EventDef | undefined; phase(): 'prep' | 'on' | null; year(id: string): number; guest(): Entity | undefined }`, registry hook `'events:choices'` (`api.hooks.run('events:choices', [] as Array<{ id: string; label: string; run(): void }>, { guest, event })`) whose entries are shown as buttons in the guest's dialogue before "Лавка"; game event `'events:talked': { guest: string; event: string }` emitted when the dialogue opens.
- Content: `season` on `events:spring_bloom` (spring), `events:summer_fest` (summer), `events:harvest` (autumn), `events:winter_lights` (winter); `prep: 7` on `events:winter_lights`. During `prep` the guest stands on the plaza within the event's `hours` without decor and without the shop button.

- [ ] **Step 1: Write the failing tests** in `tests/festival-calendar.test.ts`:

```ts
const lights: When = { from: [12, 15], to: [1, 7], season: 'winter', prep: 7 }
const day = (month: number, d: number, year = 2026) => ({ month, day: d, weekday: 0, year })
it('the south has it half a year later', () => {
  expect(shifted(lights, 'south')).toMatchObject({ from: [6, 15], to: [7, 7] })
  expect(shifted(lights, 'north')).toBe(lights)
  expect(shifted({ from: [5, 10], to: [5, 16] }, 'south')).toMatchObject({ from: [5, 10], to: [5, 16] })
  expect(shifted({ from: [8, 31], to: [9, 5], season: 'summer' }, 'south').from).toEqual([2, 28])
})
it('preparation, the days themselves, and nothing after', () => {
  expect(phaseOf(lights, day(12, 7), 7, 'north')).toBe(null)
  expect(phaseOf(lights, day(12, 8), 7, 'north')).toBe('prep')
  expect(phaseOf(lights, day(12, 31), 7, 'north')).toBe('on')
  expect(phaseOf(lights, day(1, 1, 2027), 7, 'north')).toBe('on')
  expect(phaseOf(lights, day(1, 8, 2027), 7, 'north')).toBe(null)
  expect(phaseOf(lights, day(6, 8), 7, 'south')).toBe('prep')
  expect(phaseOf(lights, day(7, 7), 7, 'south')).toBe('on')
  expect(phaseOf(lights, day(7, 8), 7, 'south')).toBe(null)
  expect(phaseOf(lights, day(12, 20), 7, 'south')).toBe(null)
})
it('a window over the new year is one year\'s festival', () => {
  expect(yearOf(lights, day(12, 31, 2026), 'north')).toBe(2026)
  expect(yearOf(lights, day(1, 5, 2027), 'north')).toBe(2026)
  expect(yearOf(lights, day(12, 9, 2027), 'north')).toBe(2027) // preparation counts
  expect(yearOf(lights, day(3, 1, 2027), 'north')).toBe(2026) // the latest one
})
```

- [ ] **Step 2:** Run `npx vitest run tests/festival-calendar.test.ts` — FAIL (no `shifted`).
- [ ] **Step 3:** Implement the functions in `calendar.ts`; in the plugin pass `api.engineConfig.time.hemisphere` to `isOn`, add the `season`/`prep` schema fields, the `events:now` service, the `events:choices` hook, `events:talked`, and the preparation behaviour above.
- [ ] **Step 4:** Run `npx vitest run tests/festival-calendar.test.ts tests/quests.test.ts tests/content.test.ts` and `npx tsc --noEmit` — PASS.
- [ ] **Step 5:** Commit `feat(events): seasonal festivals follow the hemisphere, guests come early to prepare`.

### Task 2: The arc's pure logic

**Files:**
- Create: `src/plugins/festivals/arc.ts`
- Test: `tests/festivals.test.ts` (new)

**Interfaces:**
- Produces:

```ts
export type Part = 'prep' | 'evening' | 'after'
export interface StepDef {
  id: string; arc: string; part: Part; order: number
  /** What counts: deliver {tag|item} · craft {recipe?} · talk (different neighbours) · guest (talk to the guest) · light (lanterns lit) · catch (snow lights caught) · visit {place}. */
  track: string; params?: Record<string, unknown>; count: number
  /** Not needed for the story: an activity of the evening. */
  optional?: boolean
  /** From memory: what replaces it (`track`, `params`, `count`), when the plaza, the guest or the evening is needed. */
  memory?: { track: string; params?: Record<string, unknown>; count: number }
}
export interface ArcState {
  /** The year this festival was last begun, and how: live or from memory. */
  year: number; mode: 'live' | 'memory' | null
  done: string[]; progress: Record<string, number>; talked: string[]
  /** Parts whose reward is still to be given (pockets were full), scenes still to play. */
  owed: string[]; scenes: string[]
  /** Years finished (for the archive). */
  finished: number[]
}
export const freshArc = (): ArcState
export function stepOrder(steps: readonly StepDef[], arc: string): StepDef[]            // by part (prep, evening, after), then order
export function activeStep(order: readonly StepDef[], s: ArcState): StepDef | null       // first required step not done; null if not begun or all done
export function openActivities(order: readonly StepDef[], s: ArcState): StepDef[]        // optional steps of the active step's part, not done
export function tracked(step: StepDef, s: ArcState): { track: string; params: Record<string, unknown>; count: number } // `memory` replaces it in memory mode
export function bump(order: readonly StepDef[], s: ArcState, track: string, by: number, match?: (p: Record<string, unknown>) => boolean): StepDef | null // the active step or an open activity; returns the step it finished
export function complete(s: ArcState, step: StepDef): void
export function partDone(order: readonly StepDef[], part: Part, done: readonly string[]): boolean // required steps only
export function begin(s: ArcState, year: number, mode: 'live' | 'memory'): void          // a new year (or memory after a miss) starts from scratch; the same year again changes nothing
export function missed(order: readonly StepDef[], s: ArcState, year: number): boolean    // that year's festival is over and its required steps are not all done
export function loadArc(d: Partial<ArcState> | null | undefined): ArcState
```

- [ ] **Step 1: Write the failing tests** — with four required steps (`a1`, `a2` prep; `b1` evening; `c1` after) and one optional (`x1`, evening, `memory: { track: 'visit', count: 1 }`):
  - steps go in order; `bump` for a later step's track does nothing; `bump` returns the step when `count` is reached;
  - while `b1` is active, `bump(…, x1.track)` moves `x1`, and `partDone(order, 'evening', done)` is true without `x1`;
  - `begin(s, 2026, 'live')` twice keeps progress; `begin(s, 2027, 'live')` clears `done`/`progress` and keeps `finished`;
  - `missed` is false when all required are done, true otherwise; after `begin(s, 2026, 'memory')`, `tracked(x1, s)` is the `memory` variant;
  - `loadArc(null)` equals `freshArc()`; `loadArc({ done: ['a1', 'a1', 3 as never] })` de-duplicates and drops non-strings.
- [ ] **Step 2:** Run `npx vitest run tests/festivals.test.ts` — FAIL.
- [ ] **Step 3:** Implement `arc.ts` (no imports from the engine).
- [ ] **Step 4:** Run the test and `npx tsc --noEmit` — PASS.
- [ ] **Step 5:** Commit `feat(festivals): the pure step machine of a festival's story`.

### Task 3: The `festivals` plugin

**Files:**
- Create: `src/plugins/festivals/index.tsx`, `src/plugins/festivals/defs.ts`, `src/plugins/festivals/strings.ts`, `src/plugins/festivals/journal.tsx`
- Modify: plugin list where plugins are registered (same place `lighthouse` is listed), `docs/05-plugins.md`
- Test: `tests/festivals-plugin.test.ts` (new, in the style of `tests/museum-plugin.test.ts` / `tests/finds-plugins.test.ts` with the fake API from `tests/helpers`), `tests/save-migrations.test.ts`

**Interfaces:**
- Consumes: Task 1 (`events:now`, `events:choices`, `events:talked`), Task 2 (`arc.ts`).
- Produces:
  - Registries `festivals:arcs` (`{ id, event, name, intro?: scene id, parts: Record<Part, { title, scene?, letter?: { from, text, gift?: { item, count } }, reward?: { items?: Array<{ item, count }>, bells?: number, recipes?: string[] } }> , memoryNote }`) and `festivals:steps` (`StepDef` + `title`, `scene?`). Text fields are string keys.
  - Service `'festivals:arcs': { list(): Array<{ id; name; year: number; state: 'never' | 'live' | 'memory' | 'missed' | 'finished' }>; active(): { arc: string; step: StepDef | null; activities: StepDef[] } | null; remember(arc: string): boolean; progress(step: string): number; track(track: string, by?: number, match?): void }`.
  - Game events `'festivals:step': { arc, step }`, `'festivals:part': { arc, part }`.
  - Save `{ arcs: Record<string, ArcState> }`, `version: 1`.
  - Config: `{ evening: [number, number] = [17, 24] }` (hours of the festival evening).
- Behaviour:
  - On `time:day`, on load and on `events:started`: for each arc, read `events:now`; in `prep` or `on` → `begin(year, 'live')` (plays `intro` once per year when the guest is first talked to); when the window is over and `missed` → state "missed" (nothing else happens); steps of part `evening` count only while the event is `on` (any hour, so nobody is locked out by the clock) or in memory mode.
  - `remember(arc)`: allowed when missed or never played and no live window is open → `begin(latestYear, 'memory')`.
  - Trackers: `deliver` through an `events:choices` entry on the guest ("Отдать: …", takes `count` items matching `params.tag`/`params.item` from the pockets; in memory mode the same choice appears at the museum curator — Task 6 calls `track`), `craft` (`crafting:crafted`, optional `params.recipe`), `talk` (`villagers:talked`, different neighbours), `guest` (`events:talked`), `visit`, and `light` / `catch` (Task 5 calls `track`).
  - When a part's required steps are done: play its scene (queued like the lighthouse's, kept over a reload), pay its reward once with `api.time.claim('festivals:<arc>:<year>:<part>')` — if the pockets cannot take an item, the part goes to `owed` and is retried on `time:day` and when the journal is opened —, send its letter the next morning (`time:day`), emit `festivals:part`. When `after` is done: `finished.push(year)`.
  - A `daily:sections` line while an arc is live ("Зимние огни: …" + the active step's title); a `phone:apps` entry opening the journal window (`journal.tsx`: the three parts, steps with progress, activities).

- [ ] **Step 1: Write the failing tests** in `tests/festivals-plugin.test.ts`, each on a small arc registered in the test:
  - the arc begins when `events:now.phase()` is `prep`, and delivering through the guest's choice finishes step 1 and removes the items;
  - evening steps do not count during `prep`, count when `on`;
  - finishing a part pays its reward once: finishing, then setting the date back inside the window and replaying events, adds nothing (Review Focus 3);
  - with full pockets the item reward is owed and arrives after pockets are emptied and `time:day` fires; the claim key is spent only then (Review Focus 4);
  - a jump from before the window to after it leaves the arc `missed`; `remember()` starts memory mode, the `memory` variant of a step counts, and finishing pays the same rewards (Review Focus 2);
  - save → load in the middle of a step keeps `progress`; loading `undefined` gives a fresh state (Review Focus 5).
  Add to `tests/save-migrations.test.ts`: the `festivals` save of version 1 round-trips and a missing save loads as fresh.
- [ ] **Step 2:** Run `npx vitest run tests/festivals-plugin.test.ts` — FAIL.
- [ ] **Step 3:** Implement the plugin (pattern: `src/plugins/lighthouse/index.tsx` for the queue of scenes, rewards and the save; `src/plugins/balloons/index.tsx` for the phone entry and the `daily:sections` line).
- [ ] **Step 4:** Run `npx vitest run tests/festivals-plugin.test.ts tests/festivals.test.ts tests/save-migrations.test.ts tests/boundaries.test.ts tests/plugins.test.ts` and `npx tsc --noEmit` — PASS.
- [ ] **Step 5:** Commit `feat(festivals): festival stories with steps, rewards and a journal`.

### Task 4: «Зимние огни» content

**Files:**
- Create: `content/festivals/festivals.arcs.json5`, `content/festivals/festivals.steps.json5`, `content/festivals/scenes.scripts.json5`, `content/festivals/decor.pieces.json5`, `content/festivals/models.json5` (generated), `tools/models/festivals.py`, recipe entries (`content/festivals/crafting.recipes.json5` or a patch file, following how `content/stories` adds recipes), a kitchen dish entry for the tea (as `content/kitchen/kitchen.dishes.json5` does)
- Modify: `src/plugins/festivals/strings.ts` (all `fest.*` keys, ru + en), `content/events/events.guests.json5` only if the guest needs a model part for the reward hat
- Test: `tests/festivals-content.test.ts` (new)

**Interfaces:**
- Consumes: registries of Task 3.
- Produces — arc `festivals:winter_lights` (event `events:winter_lights`):
  - prep 1 `festivals:wl_materials`: `deliver`, `params.tag: '#core:wood'`, count 6 (memory: same, at the curator);
  - prep 2 `festivals:wl_neighbours`: `talk`, count 3 — "hang lanterns at three neighbours' homes";
  - evening 1 `festivals:wl_craft`: `craft`, `params.recipe: 'festivals:paper_lantern'`, count 1;
  - evening 2 `festivals:wl_big_lantern`: `guest`, count 1, scene `festivals:wl_lighting` (memory: `visit`, `params.place: 'museum'`);
  - activities (optional, evening): `festivals:wl_island_lights` — `light`, count 5; `festivals:wl_snow_lights` — `catch`, count 12;
  - after `festivals:wl_letter`: `guest`-free: completes on the first `time:day` after the evening part is done (track `morning`, count 1) — add `morning` to the tracks of Task 3 if not there.
  - Rewards: prep → recipe `festivals:paper_lantern` (learned `shared`) + `decor:` piece item `festivals:garland_default`; evening → `festivals:lights_lantern_default`, `festivals:snow_globe_default`; after (letter gift) → `festivals:earflap_hat` if the wardrobe takes hats as items, else decor `festivals:pip_photo_default`; the tea recipe `festivals:spiced_tea` comes with the island-lights activity, the snow-lights activity gives 300 bells.
  - All four items carry the tag `#festivals:winter`; lantern and garland have `glow`.
  - Scenes: `festivals:wl_intro` (Пип and the wet crate), `festivals:wl_prep_done`, `festivals:wl_lighting` (the big lantern, neighbours cheer), short; every line a `fest.*` key.

- [ ] **Step 1: Write the failing test** `tests/festivals-content.test.ts`: loads content the way `tests/lighthouse.test.ts` does and asserts: one arc for `events:winter_lights`; exactly 4 required steps in parts prep and evening (2 + 2), one more in `after` (the letter), and 2 optional; every step, scene, reward item, recipe and model id resolves; 4 items tagged `#festivals:winter`; 2 recipes; every `fest.*` key used in content exists in ru and en and the English has no Cyrillic.
- [ ] **Step 2:** Run it — FAIL.
- [ ] **Step 3:** Write the generator and content; run `python3 tools/models/festivals.py`.
- [ ] **Step 4:** Run `npx vitest run tests/festivals-content.test.ts tests/content.test.ts tests/economy.test.ts tests/crafting.test.ts tests/kitchen.test.ts tests/models.test.ts` and `npx tsc --noEmit` — PASS.
- [ ] **Step 5:** Commit `feat(festivals): the Winter Lights story, items and recipes`.

### Task 5: The evening's activities

**Files:**
- Create: `src/plugins/festivals/lights.ts` (pure: where lanterns stand, where snow lights fly), `src/plugins/festivals/activities.ts` (entities and systems, called from `index.tsx`)
- Test: `tests/festival-lights.test.ts` (new)

**Interfaces:**
- Consumes: `festivals:arcs` `track('light')`, `track('catch')`; `events:now`.
- Produces:
  - `lanternSpots(candidates: Array<{ x: number; z: number }>, count: number, apart: number, seed: number): Array<{ x: number; z: number }>` — deterministic, at least `apart` cells from each other, fewer when there is no room.
  - Config `lights: { count: 5, apart: 12 }`, `snow: { count: 6, radius: 14, height: [1.2, 2.2], respawn: 20, reach: 1.1 }`.
  - While the arc's `light` activity is open (the evening hours of config `evening`, or memory mode at any hour): unlit lanterns (model from Task 4, `glow` off) stand at the spots — chosen from walkable ground cells next to places the island has (pier end from `onboarding:pier` when present, the plaza, doors of buildings via `api.interiors`/blockers; fall back to ring search around the island middle) —; an `interactions` entry lights one (glow on, a sound, `track('light')`). Lit ones stay lit until the evening ends; nothing is saved but the step's progress.
  - While the `catch` activity is open: up to `snow.count` glowing snow lights drift within `snow.radius` of the player; one is caught by swinging the bug net within `snow.reach` if the net exposes a swing (find how `src/plugins/bugs` catches; add a hook there if needed), otherwise by walking into it; `track('catch')`, a new one appears after `snow.respawn` seconds. The system reuses its vectors and its list (no per-frame allocation).

- [ ] **Step 1: Write the failing test** for `lanternSpots`: same seed → same spots; all pairwise distances ≥ `apart`; asks for 5 of 3 far-apart candidates → 3; empty candidates → `[]`.
- [ ] **Step 2:** Run it — FAIL.
- [ ] **Step 3:** Implement both modules and call them from the plugin.
- [ ] **Step 4:** Run `npx vitest run tests/festival-lights.test.ts tests/festivals-plugin.test.ts` and `npx tsc --noEmit` — PASS.
- [ ] **Step 5:** Commit `feat(festivals): lanterns to light and snow lights to catch on the festival evening`.

### Task 6: The museum archive's «Праздники»

**Files:**
- Modify: `src/plugins/museum/curator.tsx`, `src/plugins/museum/index.tsx`, `src/plugins/museum/strings.ts`
- Test: `tests/museum-plugin.test.ts`

**Interfaces:**
- Consumes: `festivals:arcs` (`list`, `remember`, `active`, `track`) — optional dependency: without the plugin the tab is absent.
- Produces: a tab "Праздники" next to "Архив памяти" in the curator's window: each past festival with its name, year and state; for `missed`/`never` (when no live window is open) a button "Пройти по памяти" → `remember(id)` and the curator's line `fest.memory.begin`; while a memory arc's active step is `deliver`, a button hands the items over here (`track('deliver', n, …)` after taking them from the pockets); for `finished` the three part titles as a short retelling.

- [ ] **Step 1: Write the failing test** in `tests/museum-plugin.test.ts`: with a fake `festivals:arcs` reporting one `missed` arc, the curator window shows the tab and the button, and pressing it calls `remember('festivals:winter_lights')`; without the service the tab is absent.
- [ ] **Step 2:** Run `npx vitest run tests/museum-plugin.test.ts` — FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npx vitest run tests/museum-plugin.test.ts tests/museum.test.ts` and `npx tsc --noEmit` — PASS.
- [ ] **Step 5:** Commit `feat(museum): past festivals in the archive, played from memory`.

### Task 7: Docs, roadmap, release note

**Files:**
- Modify: `docs/05-plugins.md` (festivals, `events:now`), `docs/04-roadmap.md` (stage 34: note the pilot under the first three boxes, boxes stay open until HEY-30), `docs/02-architecture.md` if it lists plugins, `CHANGELOG.md` + version files only when the owner asks for the PR.

- [ ] **Step 1:** Write the docs; run `npx prettier --check docs`.
- [ ] **Step 2:** Run every test file of this plan together and `npx tsc --noEmit` — PASS.
- [ ] **Step 3:** Commit `docs: the festival pilot in the plugin guide and roadmap`.
