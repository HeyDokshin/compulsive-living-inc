# Wildlife & Fishing Vertical-Slice Prototypes (HEY-118)

**Epic:** `HEY-109` (*R&D Epic: Wildlife AI, Creature Quality and Fishing*)  
**Prerequisite:** `HEY-117` (`docs/10-wildlife-fishing-audit.md`)  
**Date:** 2026-12-13

---

## 1. Vertical-Slice Prototypes Implemented

1. **Fish Organic Swimming & Water-Safe Scare (`src/plugins/fishing/swim.ts`):**
   - Replaced straight-line stepping with `stepOrganicSwim()` (turn-rate limited heading interpolation, lateral sinusoidal sway, turn-slowdown/straight-acceleration, and `isWater(cellX, cellZ)` shoreline clamping).
   - Added `shouldScareByPlayer()` (configurable `runRadius`, default `2.0` blocks, non-disruptive walking/standing, hysteresis cooldown) and `pickWaterFleeTarget()` (fan-search around escape vector so fleeing fish never clip into land).
2. **Synchronized Rod, Line & Bobber Presentation (`src/plugins/fishing/rodAnim.ts`):**
   - `updateRodAnim()` mirrors authoritative fishing state (`hasCast`, `hasFish`, `biting`, `dip`) across `'idle' | 'casting' | 'floating' | 'nibbling' | 'biting' | 'reeling'` phases.
   - `bobberArcPosition()` animates a parabolic cast arc from rod tip to water surface; `writeFishingLine()` writes an 8-segment catenary/taut fishing line into a preallocated `Float32Array` (0 allocations/frame).
   - `resetRodAnim()` guarantees clean recovery on early cancel, failed catch, or successful catch.
3. **Insect Silhouette, Smooth Transitions & Species Scare (`src/plugins/bugs/behavior.ts`):**
   - `smoothBugHeading()` eliminates instant direction snapping.
   - `stepSmoothLanding()` replaces instant flower-landing teleportation with a smooth perch settle.
   - `bugScaleForSpecies()` differentiates silhouette scale from `species.size` (0.86×–1.18×) for gameplay-distance readability without oversizing.
   - `computeBugPosture()` adds smooth body pitch/roll/bob and wing-beat transitions for idle, crawl, flight, and flee; `bugFleeModeForPlace()` selects habitat-specific escape behaviors (`'takeoff' | 'dart' | 'skitter' | 'hide'`).

---

## 2. Performance & Regression Evidence

- **CPU Simulation Cost: not measured.** No 600-frame allocation or timing run was ever written (corrected by the HEY-172/174 audit). `tests/wildlife-slice.test.ts` checks behaviour only: fish paths stay in water, the scare rule by gait, the rod/line/bobber phases with an early cancel, and bug heading, landing, scale and flee modes. Per-frame allocations in `bugs` and `fishing` are tracked in HEY-173.
- **Stable Contracts:** Zero changes to species IDs, catalog availability rules, inventory stacking, or save schemas.
- **Ready for Rollout:** Unblocks `HEY-98`, `HEY-99`, `HEY-97`, and `HEY-49`.
