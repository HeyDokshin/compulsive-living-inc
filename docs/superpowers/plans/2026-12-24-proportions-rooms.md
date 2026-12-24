# Proportions, Part 1: Rooms Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Indoors the character is in proportion to walls, doors, windows and lamps: a door opening is 120 % of the player's height, a living room's wall about two heights.

**Architecture:** The room shell (`rooms:kit`) owns door, window and lamp heights in its config; each plugin that owns a room owns its wall height in its own config. A test under `tests/architecture/` reads those defaults and the player's height and keeps the ratios from drifting. Floor sizes, furniture and the camera do not change.

**Tech Stack:** TypeScript (strict), Vitest, three.js, zod config schemas (`api.config.define`).

**Spec:** `docs/superpowers/specs/2026-12-24-proportions-design.md` (sections «Правило пропорций» and «1. Комнаты»). This plan covers part 1 only; trees, new buildings and houses get their own plans.

## Global Constraints

- Player height H = 1.40 (`content/player/models.json5`, `player:boy`, `skinned.height`). Door opening = 1.2 × H = **1.68**, indoors, not negotiable.
- Living-room walls **3** blocks (whole blocks: a wall is collision blocks too): player's house, neighbours' homes, shop, workshops. Attic and basement stay 3. Museum stays 4.
- Window: sill **0.85**, top **1.95**. Wall lamps at **1.6**.
- Floor sizes, furniture layouts, camera: unchanged.
- No magic numbers in systems: every height above lives in a config schema with a default.
- Plugins import only `@sdk`. Code, identifiers, commits in English.
- The shape of saved data does not change in this part; if a task finds it must, bump `version`, add a `migrations` step and a case in `tests/integration/save-migrations.test.ts`.
- During work: `npx tsc --noEmit` and `npx vitest run <file>` for touched modules only. Before a push: `npm run check`. E2E only in Task 5.
- New branch from `main`: `feat/proportions-rooms`. One commit per task. End commit messages with `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.

## Review Focus

- **A room saved with 4-block walls.** Opened on the new build, it has no leftover wall blocks above the third row and nothing drawn above the new wall. Test in Task 2.
- **Things hung on walls.** Wall pieces hang at floor + 1.1 (`decor` config `wallHeight`); the tallest must end under the cornice of a 3-block wall (3 − 0.14). Test in Task 4.
- **A wall lower than the door** (the wall drawn low towards the camera, 0.55; a config set by hand to 2). The door is cut at the wall's height, never above it. Test in Task 1.
- **Stairs to the attic and the basement.** Rise drops from 4 to 3 over the same 5 cells; steps stay equal and whole in their cells, the well upstairs stays over the top of the flight. Test in Task 2.
- **Wainscot against the lower sill.** Shop and workshops panel the wall to 1.1, now above the sill 0.85: the panelling must stop at the sill. Checked by eye in Task 5; the value changes in Task 3.

## File Structure

| File | Change |
|---|---|
| `src/plugins/rooms/config.ts` | **Create.** The kit's `Config` schema, moved out of `index.ts` (which is 1049 lines), exported. New keys `lampHeight`, `knobHeight`. |
| `src/plugins/rooms/index.ts` | Import `Config`; lamps and the knob read the config. |
| `src/plugins/house/config.ts` | `wallHeight` default 4 → 3. |
| `src/plugins/villagers/config.ts`, `homes.ts`, `index.tsx` | New key `homeWalls` (3); `setupHomes` takes it instead of the constant `WALLS`. |
| `src/plugins/shop/index.tsx`, `room.ts` | `Config` exported, new key `wallHeight` (3); `setupShopRoom` takes it instead of `WALLS`; wainscot 0.85. |
| `src/plugins/workshops/index.tsx`, `rooms.ts` | New key `wallHeight` (3) in `config`; `installRooms` takes it instead of `height`; wainscot 0.85. |
| `tests/architecture/proportions.test.ts` | **Create.** The rule as a test. |
| `docs/20-visual-rules.md` | New section «Масштаб» with the rule table. |
| `docs/04-roadmap.md`, `changes/proportions-rooms.md` | Roadmap line, change note. |

---

### Task 1: Door, window and lamp heights in the room kit

**Files:**
- Create: `src/plugins/rooms/config.ts`
- Modify: `src/plugins/rooms/index.ts` (schema at ~116–200; lamps at ~571 and ~616; knob at ~594)
- Test: `tests/plugins/rooms/rooms.test.ts`

**Interfaces:**
- Produces: `export const Config` and `export type RoomsConfig = z.infer<typeof Config>` from `src/plugins/rooms/config.ts`. Defaults: `doorTop` 1.68, `sill` 0.85, `windowTop` 1.95, `lampHeight` 1.6 (range 0.5–3.5, step 0.05, label `'wall lamp height'`), `knobHeight` 0.45 (share of the door's height, range 0.2–0.8, step 0.01, label `'door knob (share of door)'`). All other keys move as they are.

- [ ] **Step 1: Write the failing tests** in `tests/plugins/rooms/rooms.test.ts`, inside `describe('room shell')`:

```ts
it('cuts a door at 120 % of the player and windows between table and door top', () => {
  const cfg = Config.parse({})
  expect(cfg.doorTop).toBe(1.68)
  expect([cfg.sill, cfg.windowTop, cfg.lampHeight]).toEqual([0.85, 1.95, 1.6])
  // `south` and `north` are the runs the test above builds; reuse its setup
  expect(wallPieces(south, 3, { top: cfg.doorTop }, cfg)).toContainEqual({ a: 13, b: 14, y0: 1.68, y1: 3 })
})

it('never cuts a door above its wall', () => {
  const cfg = Config.parse({})
  const top = Math.min(0.55, cfg.doorTop)
  expect(wallPieces(south, 0.55, { top }, { sill: 0.55, top: 0.55 }).filter((p) => p.a === 13)).toEqual([])
})
```

Import `Config` from `../../../src/plugins/rooms/config`. `wallPieces` takes `{ sill, top }` for windows: pass `{ sill: cfg.sill, top: cfg.windowTop }` if the extra keys trip the type.

- [ ] **Step 2: Run** `npx vitest run tests/plugins/rooms/rooms.test.ts` — FAIL: no module `config`.

- [ ] **Step 3: Move the schema** to `src/plugins/rooms/config.ts` (with `Hex` and `Key` it uses), change the three defaults, add `lampHeight` and `knobHeight`. `index.ts` imports `Config`.

- [ ] **Step 4: Use the config in `index.ts`:** both `Y + 1.85` become `Y + cfg.lampHeight`; the knob's `1.0, 1.1` become `top * cfg.knobHeight - 0.05, top * cfg.knobHeight + 0.05` (`top` is the door's top in that scope).

- [ ] **Step 5: Run** `npx vitest run tests/plugins/rooms` and `npx tsc --noEmit` — PASS, no errors. The existing test with `{ top: 2.3 }` passes its own numbers and stays as it is.

- [ ] **Step 6: Commit** — `feat(rooms): doors at 120% of the player, lower windows and lamps`.

---

### Task 2: Walls of the player's house, 3 blocks

**Files:**
- Modify: `src/plugins/house/config.ts:7`
- Test: `tests/plugins/house/house.test.ts`, `tests/plugins/rooms/rooms.test.ts` (`describe('stairs')`)

**Interfaces:**
- Consumes: `stairsUp(p: RoomPlan, height: number, length: number): Steps`, `basementStairs(...)` from `src/plugins/house/room.ts` (unchanged).
- Produces: `house` config `wallHeight` default 3.

- [ ] **Step 1: Write the failing tests.**

In `tests/plugins/house/house.test.ts`, with the harness the file already uses to build the house's room:

```ts
it('builds walls three blocks high and leaves nothing of taller walls from an old save', () => {
  // build the hall with wallHeight: 4, then rebuild it with the default config
  // floor = cfg.floorY; ring = any wall cell of the hall that is not a door
  expect(world.isSolid(ring.x, floor + 3, ring.z)).toBe(true)
  expect(world.isSolid(ring.x, floor + 4, ring.z)).toBe(false)
})
```

In `tests/plugins/rooms/rooms.test.ts`, `describe('stairs')`, next to «rise in equal steps to the landing»:

```ts
it('rise three blocks over five cells in equal steps', () => {
  const steps = stairsUp(plan, 3, 5) // `plan` as the neighbouring test makes it
  const rises = steps.steps.map((s, i, all) => s.y - (all[i - 1]?.y ?? 0))
  expect(Math.max(...rises) - Math.min(...rises)).toBeLessThan(1e-6)
  expect(steps.steps.at(-1)!.y).toBeCloseTo(3)
})
```

Adapt field names to what `Steps` actually holds; the two assertions (equal rises, top at 3) are the requirement.

- [ ] **Step 2: Run** both files — the first FAILS (block at floor + 4 is solid), the second shows whether the stairs already hold at 3.

- [ ] **Step 3: Change the default** `wallHeight` to 3. If the old top row survives a rebuild, make the room's build clear the ring up to the schema's maximum (8) above the wall before setting it — in the house's build near `src/plugins/house/index.tsx:330`.

- [ ] **Step 4: Run** `npx vitest run tests/plugins/house tests/plugins/rooms` and `npx tsc --noEmit` — PASS. Tests that pinned 4 for the hall move to 3; attic and basement numbers stay.

- [ ] **Step 5: Commit** — `feat(house): hall walls three blocks high`.

---

### Task 3: Walls of neighbours' homes, the shop and the workshops

**Files:**
- Modify: `src/plugins/villagers/config.ts`, `src/plugins/villagers/homes.ts:37,112,121`, `src/plugins/villagers/index.tsx` (the `setupHomes` call)
- Modify: `src/plugins/shop/index.tsx:89` (schema), `src/plugins/shop/room.ts:23,86,103` and its wainscot
- Modify: `src/plugins/workshops/index.tsx:32` (schema), `src/plugins/workshops/rooms.ts:5-6,204` and `installRooms`
- Test: `tests/plugins/villagers/villager-home-look.test.ts`, `tests/plugins/shop/shop.test.ts`, `tests/plugins/workshops/workshop-rooms.test.ts`

**Interfaces:**
- Produces:
  - `villagers` config: `homeWalls: z.number().int().min(2).max(8).default(3)`, label `'home wall height'`; `setupHomes(api, opts)` gains `opts.walls: number`.
  - `shop`: `export const Config` (was module-private), key `wallHeight` int 2–8 default 3; `setupShopRoom(api, opts)` gains `opts.walls: number`.
  - `workshops`: `config` (already exported) gains `wallHeight` int 2–8 default 3; `installRooms` gains the wall height as an option named `walls`.
  - Constants `WALLS` (homes, shop) and `height = 4` (workshops) are deleted. `FLOOR`/`floor` stay.

- [ ] **Step 1: Write the failing tests**, one per plugin, in the harness each file already has:

```ts
// villagers: after entering a neighbour's home
expect(world.isSolid(wall.x, 8 + 3, wall.z)).toBe(true)
expect(world.isSolid(wall.x, 8 + 4, wall.z)).toBe(false)
// shop: the same for a wall cell of `shop:room`
// workshops: the same for a wall cell of `workshops:hall`
```

`8` is each room's floor row; `wall` is any ring cell that is not the door.

- [ ] **Step 2: Run** the three files — FAIL at `8 + 4`.

- [ ] **Step 3: Add the config keys and pass them in** as listed under Interfaces; every loop and `height:` that used the constant reads the option. As in Task 2, a rebuild leaves no blocks above the wall.

- [ ] **Step 4: Lower the panelling** in the shop and the workshops from 1.1 to 0.85 (`wainscot: { ..., height: 0.85 }`), so it ends at the sill.

- [ ] **Step 5: Run** `npx vitest run tests/plugins/villagers tests/plugins/shop tests/plugins/workshops` and `npx tsc --noEmit` — PASS.

- [ ] **Step 6: Commit** — `feat(rooms): neighbours' homes, shop and workshops three blocks high`.

---

### Task 4: The rule, written down and tested

**Files:**
- Create: `tests/architecture/proportions.test.ts`
- Modify: `docs/20-visual-rules.md` (new section «Масштаб» after «Модели»; the «Масштаб» bullet at line 42 points to it)
- Modify: `docs/04-roadmap.md`, create `changes/proportions-rooms.md`

**Interfaces:**
- Consumes: `Config` from `src/plugins/rooms/config.ts`; `Config` from `src/plugins/house/config.ts`, `src/plugins/villagers/config.ts`, `src/plugins/shop/index.tsx`; `config` from `src/plugins/workshops/index.tsx`; the `decor` config schema (export it from `src/plugins/decor/index.ts` if it is not).

- [ ] **Step 1: Write the test.** Read H from `content/player/models.json5` (model `player:boy`, `skinned.height`) and the tallest wall piece from `content/*/decor.pieces.json5` (`layer: 'wall'`) with its model's height from the matching `models.json5` (layers × `scale`, or `mesh.size` × `scale` as an upper bound). Parse JSON5 the way `tests/architecture/docs-links.test.ts` or `tests/tools/visual-rules.test.ts` read content.

```ts
describe('proportions: rooms', () => {
  const rooms = Rooms.parse({})
  it('a door opening is 120 % of the player', () => expect(rooms.doorTop).toBeCloseTo(H * 1.2, 2))
  it('a window starts at table height and ends near the door top', () => {
    expect(rooms.sill).toBeGreaterThanOrEqual(0.69) // the table top
    expect(rooms.windowTop).toBeLessThanOrEqual(rooms.doorTop + 0.3)
  })
  it('wall lamps hang above the head and no higher than the door', () => {
    expect(rooms.lampHeight).toBeGreaterThan(H)
    expect(rooms.lampHeight).toBeLessThanOrEqual(rooms.doorTop)
  })
  it.each(walls)('%s: a living room wall is about two player heights', (_name, height) => {
    expect(height / H).toBeGreaterThanOrEqual(1.9)
    expect(height / H).toBeLessThanOrEqual(2.2)
  })
  it('the tallest thing on a wall ends under the cornice', () =>
    expect(decor.wallHeight + tallestWallPiece).toBeLessThanOrEqual(lowestWall - rooms.cornice))
})
```

`walls` = `[['house', house.wallHeight], ['house attic', house.atticWallHeight], ['house basement', house.basementWallHeight], ['neighbour home', villagers.homeWalls], ['shop', shop.wallHeight], ['workshops', workshops.wallHeight]]`; `lowestWall` is the least of them. The museum (4, a public hall, up to 3 H) is not in the list.

- [ ] **Step 2: Run** `npx vitest run tests/architecture/proportions.test.ts` — PASS after Tasks 1–3. If «the tallest thing on a wall» fails, lower `decor` `wallHeight` until it holds and note it in the change file.

- [ ] **Step 3: Write the docs.** In `docs/20-visual-rules.md`, section «Масштаб»: the rule table from the spec (rows for door, living-room wall, public hall, window, wall lamp), one line saying the test is `tests/architecture/proportions.test.ts`, and that outdoor rows arrive with the next parts. In `docs/04-roadmap.md`, under «Отдельный технический трек», a checked line for room proportions. `changes/proportions-rooms.md`:

```md
---
bump: minor
---

### Комнаты

- Комнаты стали по росту: двери 1.68 блока (120 % роста игрока), стены 3 блока, окна и настенные лампы ниже.
```

- [ ] **Step 4: Run** `npx vitest run tests/architecture` — PASS (docs links, file sizes: `rooms/index.ts` got shorter; lower its ceiling in `tests/architecture/file-size.test.ts` if the test asks).

- [ ] **Step 5: Commit** — `test(architecture): room proportions follow the player's height`.

---

### Task 5: Look at it, then the full check

**Files:**
- Modify: only what the look turns up (config defaults within the rule).

- [ ] **Step 1: Start the game** (`preview_start` with the dev server from `.claude/launch.json`) on a new island and on a save from `main` if one is at hand.

- [ ] **Step 2: Look at each room** and take a screenshot of each: the house hall, its attic and basement with their stairs, a neighbour's home, the shop, a workshop, the museum hall. Check: the door is a little taller than the character; windows sit between table and door top; curtains and the sun patch follow the window; lamps light the wall, not the ceiling line; the wall drawn low towards the camera still shows the door jambs; panelling ends at the sill; the stairs meet the floor above; nothing floats above a wall; wall pieces sit clear of windows.

- [ ] **Step 3: Fix what is off** by changing defaults inside the rule (not 1.68), with a test where a number is pinned. Commit — `fix(rooms): <what>`.

- [ ] **Step 4: Run** `npm run check` — green.

- [ ] **Step 5: Run the walks through rooms** (the first day goes through the house and the shop): `npx playwright test onboarding rooms shop --project chromium` — pass. Update their expectations where they measured the old heights.

- [ ] **Step 6: Commit** what the walks needed — `test(e2e): rooms at the new heights`.
