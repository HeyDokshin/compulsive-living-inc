# Wildlife, Fishing & Collection State Machine Audit (HEY-117)

**Epic:** `HEY-109` (*R&D Epic: Wildlife AI, Creature Quality and Fishing*)  
**Date:** 2026-12-13  
**Scope:** End-to-end trace of fish, insects, fishing state machine, catalog/inventory/museum contracts, animation assets, and simulation budgets.

---

## 1. End-to-End Trace (One Fish & One Insect)

### Fish (`collection:crucian` / river fish)
1. **Spawn & Encounter (`src/plugins/fishing/index.ts`):**
   - `spawnFish()` samples up to `cfg.spawnSamples` (40) cells in radius `3..14` around the player, filters by `openWater(x, z, kind)` (`seaNeighbours=3`, `inlandNeighbours=2`), caps per-water share (`maxFish=10`, `maxShare=0.6`), and calls `catalog().pick('fish', kind)`.
   - `shapeOf(species)` builds a cached side-profile shadow mesh from `models` registry (`outlineMesh(sideProfile(layers))`) once per species ID.
2. **Movement (`swimTo` / `pickTarget`):**
   - Straight-line segment steering toward `(tx, tz)` with linear step and heading lerp (`turn * min(1, dt * 4)`).
   - **Gap:** Linear paths, no tail-swish propulsion, no water-cell validation during `'flee'` (can drift into shore/land).
3. **Scare Response:**
   - **Gap (`HEY-98`):** `fishing` currently has **no** running-player proximity scare check. `scare(f)` is only called if the player walks away (`> 0.35` blocks) during an active cast.
4. **Capture → Inventory → Collection → Museum → Save/Load:**
   - `fishing:reel` calls `reelDoes(!!c.fish, c.bit)` (`src/plugins/fishing/bite.ts`).
   - On `'catch'`: `removeFish(f)` → `endCast('joy')` → `catalog().celebrate(actor, f.species.id, at)`.
   - `catalog().celebrate()` (`src/plugins/collection/index.tsx`): adds `f.species.id` to inventory (`stack: 1`), records `caught.set(id, dayIndex)` (saved under `'collection'` plugin slot as `Record<string, number>`), emits `'collection:caught'`.
   - Museum donation (`src/plugins/museum/index.tsx`): consumes 1 item of `species.id`, records `donated.set(id, dayIndex)` (saved under `'museum'` slot), displays in matching `'F'` hall slot. Live fish entities are ephemeral (not saved).

### Insect (`collection:monarch` / flower butterfly)
1. **Spawn & Encounter (`src/plugins/bugs/index.ts`):**
   - `spawn()` shuffles 7 habitats (`flowers`, `trees`, `air`, `ground`, `rocks`, `water`, `beach`), calls `catalog().pick('bug', place)`, locates host (`flower`/`tree`/`rock`) or open cell in ring `[5, 15]`, instantiates `rigModel` (if in `rigs` registry) or `voxelModel`.
2. **Movement (`update` / `moveTo` / `place`):**
   - **Gaps (`HEY-97`):**
     - `moveTo` snaps `b.heading = Math.atan2(dx, dz)` instantaneously (no smooth angular interpolation).
     - Flower landing teleports (`b.x = b.home.x; b.y = b.home.y; b.z = b.home.z`).
     - `place()` animates `wingL`/`wingR` only; no body pitch/roll/bob during takeoff, flight, landing, or crawling, and uniform `cfg.scale` regardless of `species.size`.
3. **Scare Response:**
   - Checks `gait === 'run' ? cfg.runScareRadius (2.4) : gait === 'walk' ? cfg.walkScareRadius (0.45) : 0`.
   - **Gaps (`HEY-98`):** No approach-direction / speed hysteresis or cooldown; `walkScareRadius=0.45` can still spook bugs while walking; `flee()` uses one generic linear scale-down-to-zero rather than species/habitat-appropriate takeoff, darting, or hiding.
4. **Capture → Inventory → Collection → Museum → Save/Load:**
   - `bugs:catch` (`tool: '#core:nets'`) checks `inReach(ctx)`, removes live bug, calls `catalog().celebrate(ctx.actor, b.species.id, at)`. Same stable ID → inventory → `'collection'` save → `'museum'` `'B'` slot pipeline as fish.

---

## 2. Fishing State Machine: Authoritative vs Animation-Only

| Layer | States / Fields | Authority | Notes |
|---|---|---|---|
| **Gameplay-Authoritative** | `cast: null \| Cast`, `Fish.state` (`'swim' \| 'approach' \| 'nibble' \| 'flee'`), `c.plan` (`planBite`), `c.bit`, `reelDoes(hasFish, bit)` | Gameplay & input | Must remain single source of truth; never duplicated. |
| **Animation-Only (Presentation)** | `f.bump`, `f.fade`, `c.dip`, `castPhase` (`'casting' \| 'floating' \| 'tugging' \| 'reeling'`), bobber arc, curved catenary/taut line, rod pitch/bend, tail-swish wave | Visuals only | Driven strictly from authoritative state; cancellation/failure always resets cleanly on `endCast()`. |

---

## 3. Catalog Inventory, Stable IDs & Simulation Budget

- **Current Catalog Counts (`content/collection/collection.species.json5`):**
  - **Fish:** 28 species (exceeds `HEY-49`'s 24-fish target; museum `museum:hall` has 28 `'F'` slots).
  - **Bugs:** 34 species (exceeds `HEY-49`'s 16-insect target; museum `museum:hall` has 34 `'B'` slots).
- **Simulation Cost (Apple M1 / Medium target):**
  - Max active entities: `maxFish = 10`, `maxBugs = 9` (19 total lightweight scene objects, O(N) per-frame update < 0.1 ms).
  - Keeping scare detection, organic swimming steering, and catenary line updates allocation-free (reusing `Float32Array` line buffer and preallocated scalars) preserves the 60 FPS Medium budget with negligible CPU/GPU overhead.

---

## 4. Chosen Approach & Implementation-Ready Acceptance Criteria

1. **Pure Steering & Scare Helpers (No Parallel Systems):**
   - Extract pure, unit-testable steering/scare/animation modules inside existing plugins (`src/plugins/fishing/swim.ts`, `src/plugins/fishing/rodAnim.ts`, `src/plugins/bugs/behavior.ts`) rather than creating a second wildlife or fishing system.
2. **Vertical-Slice Prototype (`HEY-118`) → Rollout (`HEY-98`, `HEY-99`, `HEY-97`, `HEY-49`):**
   - **`HEY-98` (Running Player Scare):** Configurable detection radius (default `2.0` blocks for running, `0` for walking/standing unless colliding), approach/speed awareness, hysteresis cooldown, valid-water flee pathing for fish, habitat-specific flee responses for bugs.
   - **`HEY-99` (Fish Movement & Rod Animations):** Organic curved swimming with pauses, smooth turns, tail-swish oscillation, shoreline-safe water clamping, and synchronized rod/line/bobber animation phases (`cast`, `float`, `nibble`, `bite/tug`, `reel/cancel`) with guaranteed cleanup on early cancel/fail/catch.
   - **`HEY-97` (Bug Visuals & Movement Quality):** Smooth heading interpolation (zero snap), smooth flower landing/takeoff arcs (zero teleport), species-size silhouette scaling, habitat-specific idle/crawl/flight posture & wing/body animation.
   - **`HEY-49` (Roster Audit & Validation):** Verify all 28 fish & 34 insects have unique stable IDs, resolvable models/rigs, valid availability rules, and matching museum slot capacity; add regression tests proving end-to-end pilot & full-roster integrity.
