# Rain Memory (V06) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After rain the island dries unevenly: open sand first, turf and soil later, ground under crowns and by walls last, with sparse drops still falling under trees.

**Architecture:** The pure ground model (`src/plugins/weather/ground.ts`) returns three wetness levels from the same weather hours instead of one. The weather plugin passes them to the engine through `api.render.setCover`; the ground shader picks a level per pixel from the block's `soaks` (sand) and the GI volume's sky openness (shelter). Drops under crowns reuse the existing `Crowns` splash pool, aimed at trees near the camera.

**Tech Stack:** TypeScript, three.js (GLSL chunks in `src/engine/render/ground/`), Vitest, Playwright (`tools/shots.mjs`).

**Spec:** `docs/superpowers/specs/2026-12-20-rain-memory-design.md`

## Global Constraints

- Nothing new in saves: every value derives from the weather hours (`groundAfter`).
- Balance numbers live in the weather plugin's config schema (`api.config.define`), not in systems.
- Plugins import only `@sdk`; a missing extension point is added to the SDK first.
- Per-frame paths do not allocate.
- Puddle outlines and their CPU mirror (`puddleAt`, wet shoes, garden watering) keep using the single `wet` value — unchanged.
- Presets: drops under crowns only at `render.weatherDetail` 2 (Ultra, High); uneven drying everywhere GI is on; with GI off the ground behaves exactly as before.
- During work run only `npx tsc --noEmit` and `npx vitest run <file>`; no `npm run check`, no e2e.
- Code, identifiers, commits in English.

## Review Focus

- GI off (Low preset): shelter must read as 0 and the ground must look exactly as in 0.71.0 → shader guard in Task 2, checked by the Low frame in Task 4.
- Indoors: all three levels are 0, no drops → Task 3 test of `dripRate` with `out = 0`, Task 2 passes `* out` for all three.
- Rain still falling: no extra drips on top of the rain (`dripRate` is 0 while it rains hard) → Task 3 test.
- Snow on the ground: sheltered damp must not darken through snow → Task 2 multiplies by `1.0 - uSnow`, checked by the snow frame in Task 4.
- A drizzle after a downpour, and `ground.hours` set to 0: all three levels stay within 0…1 and ordered `wetOpen ≤ wet ≤ wetShade` → Task 1 tests.

---

### Task 1: Three wetness levels in the ground model

**Files:**
- Modify: `src/plugins/weather/ground.ts`
- Modify: `src/plugins/weather/index.tsx` (config `ground` object, initial `Ground` literals)
- Test: `tests/weather-ground.test.ts`

**Interfaces:**
- Produces: `Ground` gains `wetOpen: number` and `wetShade: number` (0…1). `GroundRules` gains `dryOpen: number` and `dryShade: number` — multipliers of the drying speed (`dry + dryInSun·sun`). Soaking is the same for all three.

- [ ] **Step 1: Write the failing tests** (add `dryOpen: 2.5, dryShade: 0.3` to the test's `rules`; add `wetOpen: 9, wetShade: 9` to `after`'s `out`; update the two `toEqual` in the first test to include `wetOpen: 0, wetShade: 0`)

```ts
it('sand dries first and sheltered ground last', () => {
  const rained = times(3, sky({ rain: 1 }))
  const g = after([...rained, ...times(2, sky())])
  expect(g.wetOpen).toBeLessThan(g.wet)
  expect(g.wetShade).toBeGreaterThan(g.wet)
  // five dry hours: the open and the ordinary ground are dry, the shelter is still damp
  const later = after([...rained, ...times(5, sky())])
  expect(later.wetOpen).toBe(0)
  expect(later.wet).toBeCloseTo(0)
  expect(later.wetShade).toBeGreaterThan(0.5)
})
it('all three soak alike and never leave 0…1 or their order', () => {
  expect(after(times(3, sky({ rain: 1 })))).toMatchObject({ wet: 1, wetOpen: 1, wetShade: 1 })
  const g = after([...times(3, sky({ rain: 1.7 })), ...times(20, sky({ rain: 0.4 }))])
  expect(g.wetOpen).toBeCloseTo(0.4)
  expect(g.wetShade).toBeCloseTo(0.4)
  expect(after([])).toMatchObject({ wetOpen: 0, wetShade: 0 })
})
```

- [ ] **Step 2: Run** `npx vitest run tests/weather-ground.test.ts` — expected: the new tests FAIL.
- [ ] **Step 3: Implement** in `groundAfter`: the same soak/dry step as `wet`, run for `wetOpen` with drying × `r.dryOpen` and for `wetShade` with drying × `r.dryShade`. In the config schema add to `ground`: `dryOpen` (min 1, max 6, default 2.5, label `sand dries ×`) and `dryShade` (min 0.05, max 1, default 0.3, label `shelter dries ×`). Add the two fields to the `Ground` literal in `index.tsx`.
- [ ] **Step 4: Run** `npx vitest run tests/weather-ground.test.ts tests/weather.test.ts` and `npx tsc --noEmit` — expected: PASS, no errors.
- [ ] **Step 5: Commit** `Weather ground: sand dries first, shelter last`.

### Task 2: The ground shader picks its wetness

**Files:**
- Modify: `src/engine/plugins/PluginApi.ts`, `src/engine/plugins/createPluginApi.ts` (`setCover`: `wetOpen?`, `wetShade?`)
- Modify: `src/engine/render/puddles.ts` (`puddleUniforms.uWetOpen`, `uWetShade`, declared in `PUDDLE_GLSL`)
- Modify: `src/engine/render/terrainMaterial.ts` (uniform `uShelter: { value: [0.35, 0.8] }` — GI sky openness below which ground counts as sheltered, fully / not at all; register the new uniforms)
- Modify: `src/engine/render/ground/decls.ts`, `src/engine/render/ground/wet.ts`
- Modify: `src/plugins/weather/index.tsx` (`cover` object, `onDispose`)

**Interfaces:**
- Consumes: `Ground.wetOpen`, `Ground.wetShade` from Task 1.
- Produces: `api.render.setCover({ wetOpen, wetShade })`, each clamped 0…1; omitted values keep their last value. The weather plugin sends `ground.wetOpen * out` and `ground.wetShade * out` every frame beside `wet`, and zeros on dispose.

- [ ] **Step 1: Confirm the ground fragment shader has `vGIWorld`, `uGIA`, `uGIOn`, `uGIBias`, `uGIOrigin`, `uGIScale`** (it is stylized like things; `surfaceWeather.ts` `COVER` samples the same way). If one is missing, declare it through the same `giUniforms`/`GI_FRAGMENT_DECLS` path rather than a copy.
- [ ] **Step 2: Implement in `GROUND_PUDDLES`**, inside the existing `uWetness`/`vWet.x` guard — widen the guard to `max(uWetness, uWetShade) > 0.0`:

```glsl
// which wetness this spot has: sand that drinks the rain dries first, what the sky can't see dries last
float sheltered = 0.0;
if (uGIOn > 0.5) sheltered = (1.0 - smoothstep(uShelter.x, uShelter.y, texture(uGIA, (vGIWorld + vec3(0.0, uGIBias, 0.0) - uGIOrigin) * uGIScale).a)) * (1.0 - uSnow);
float wetHere = mix(mix(uWetness, uWetOpen, smoothstep(0.0, 0.1, drinks)), uWetShade, sheltered);
```

  `drinks` moves above this block. `wetHere` replaces `uWetness` in the two soaked-ground lines (`damp = …`, `diffuseColor.rgb *= 1.0 - uSoaked * …`) and nowhere else: `puddleLine()`, `rim` and `muddy` keep `uWetness`. With GI off or all three equal the result is identical to before.
- [ ] **Step 3: Wire** the uniforms and `setCover`; update the `setCover` doc comment. `npx tsc --noEmit` — no errors.
- [ ] **Step 4: Run** `npx vitest run tests/weather-ground.test.ts tests/weather.test.ts` — PASS (nothing in them changed; guards the plugin edit).
- [ ] **Step 5: Commit** `Ground: sand, turf and shelter each keep their own wetness`.

### Task 3: Drops under the crowns

**Files:**
- Create: `src/plugins/weather/drip.ts` (pure)
- Test: `tests/weather-drip.test.ts`
- Modify: `src/engine/plugins/PluginApi.ts`, `src/engine/plugins/createPluginApi.ts` (`render.weatherDetail`)
- Modify: `src/plugins/weather/index.tsx`

**Interfaces:**
- Consumes: `Ground.wetShade` (Task 1).
- Produces:
  - `dripRate(wetShade: number, rain: number, out: number, perTree: number): number` — drops a second per tree: `perTree · wetShade · (1 − min(1, rain / 0.2)) · out`, never negative.
  - `readonly weatherDetail: number` on `api.render` — the current `render.weatherDetail` setting (0, 1, 2).
  - `Crowns.at(x: number, z: number): void` — one splash at that spot, with the same water/blocker/air checks as `update`; `update` uses it.
  - Config `drip: { perTree: 0.5 (0…4), reach: 1.3 (0.3…3, blocks from the trunk), range: 14 (4…40, blocks from the camera), most: 40 (0…200, drops a second in all) }`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from 'vitest'
import { dripRate } from '../src/plugins/weather/drip'

describe('drops under the crowns', () => {
  it('fall after the rain, by how wet the shelter still is', () => {
    expect(dripRate(1, 0, 1, 0.5)).toBeCloseTo(0.5)
    expect(dripRate(0.4, 0, 1, 0.5)).toBeCloseTo(0.2)
    expect(dripRate(0, 0, 1, 0.5)).toBe(0)
  })
  it('not while it rains, and not indoors', () => {
    expect(dripRate(1, 0.2, 1, 0.5)).toBe(0)
    expect(dripRate(1, 1.7, 1, 0.5)).toBe(0)
    expect(dripRate(1, 0.1, 1, 0.5)).toBeCloseTo(0.25)
    expect(dripRate(1, 0, 0, 0.5)).toBe(0)
  })
})
```

- [ ] **Step 2: Run** `npx vitest run tests/weather-drip.test.ts` — FAIL (module missing).
- [ ] **Step 3: Implement** `dripRate`; run again — PASS.
- [ ] **Step 4: Implement the drops** in `Precipitation`: a reused array of nearby trees (`api.entities.world.with('tree', 'transform')` within `drip.range` of the camera centre), refilled once a second by clearing its length, not by making a new one. Each frame, when `api.render.weatherDetail >= 2` and the list is not empty: owed drops grow by `min(drip.most, dripRate(...) · trees) · dt`; each owed drop picks a random tree and a random point within `drip.reach` of it and calls `crowns.at`. `Precipitation.update` gets `wetShade` as a fourth argument. The crowns mesh must stay visible while drips are owed (today it hides when the rain's own rate ≤ 1).
- [ ] **Step 5: Run** `npx tsc --noEmit` and both weather tests — PASS.
- [ ] **Step 6: Commit** `Weather: crowns keep dripping after the rain`.

### Task 4: See it, tune it, record it

**Files:**
- Modify: `src/plugins/weather/index.tsx` (debug command)
- Modify: `tools/shots.mjs` (set `rain-memory`)
- Modify: `docs/04-roadmap.md`, `docs/07-graphics.md`, `CHANGELOG.md`, `package.json` (0.72.0)
- Create: `docs/concepts/rain-memory-*.jpg` (four frames)

**Interfaces:**
- Produces: console command `weather dried <hours>` beside the existing `weather <id>`: the ground is computed as three hours of plain rain followed by `<hours>` dry sunny hours, until `weather dried off` or a `weather <id>`. A transient debug value, not config and not saved.

- [ ] **Step 1: Add the command** and a `tools/shots.mjs` set `rain-memory`: one spot where sand, turf, a tree and a wall are in frame (try `spots.museum` and `spots.seaShore`), 13:00, month 6, four frames — `clear`, `rain`, `weather dried 1`, `weather dried 4`.
- [ ] **Step 2: Build and shoot** `npm run build && node tools/shots.mjs --quality ultra --only rain-memory`; the same on `--quality low` for the dried-1 frame, and one snow frame (month 1, `snowfall`).
- [ ] **Step 3: Look at the frames.** Accept when: in dried-1 the sand is visibly lighter than the turf and the ground under the crown and at the wall is visibly darker; in dried-4 only the shelter is still dark; the Low frame matches 0.71.0 behaviour (one even wetness); no dark patch shows through snow; no hard edge at GI cell boundaries. If not, tune `uShelter`, `dryOpen`, `dryShade`, `uSoaked` and reshoot. If the wall band does not read from GI openness alone, say so in the report — the masonry seam and the eaves drip are the spec's second step and get their own plan.
- [ ] **Step 4: Record** — save the four accepted frames to `docs/concepts/`, tick V06 under HEY-140 in `docs/04-roadmap.md` (a new line: "Память дождя: три скорости высыхания и капель под кронами"), add the `weather dried` command and the three levels to `docs/07-graphics.md`, CHANGELOG entry, version 0.72.0.
- [ ] **Step 5: Run** `npx tsc --noEmit`, `npx vitest run tests/weather-ground.test.ts tests/weather-drip.test.ts tests/weather.test.ts` — PASS.
- [ ] **Step 6: Commit** `Rain memory: frames, docs, 0.72.0` and push the branch.
