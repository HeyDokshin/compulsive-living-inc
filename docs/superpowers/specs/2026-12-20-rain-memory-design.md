# Rain memory (V06) — short design

Source: graphics audit of 0.71.0, wave B, item V06. First of eight "living miniature" features;
the unified wind field is next.

## Intent

Weather should read as an event with consequences, not a filter over the frame. After a downpour
the island dries unevenly and for a reason the player can see.

## What the player sees

- **Three drying speeds.** Open sand lightens first, grass and soil later, the ground under tree
  crowns and along stone walls stays dark longest.
- **Drops under trees.** For a while after the rain, sparse drops fall under crowns with small rings.
  None under roofs or indoors.
- **Dark seam at masonry.** A damp band at the foot of stone walls, the last to go.
- **Eaves drip** into fixed points under the roof edge — second step, only if the first three read.

## Rules

- No simulation and nothing new in saves: everything derives from the same weather hours the ground
  wetness already uses, so a reload or skipped time gives the same picture.
- Balance numbers live in the weather plugin's config schema.
- Per-frame paths do not allocate.
- Presets: Ultra and High get everything; Medium keeps the uneven drying without drops.
- Rain never falls through roofs; wetness does not jump when leaving a house.

## Non-goals

Fluid simulation, new texture sets, changes to puddle gameplay or garden watering, the full V01
scene map (only before/after frames for this feature).

## Approaches

1. **Several wetness levels derived from the hours (chosen).** The pure ground model returns wetness
   for open, ordinary and sheltered ground; the ground shader picks between them by surface kind and
   a static shelter mask. Cheap, deterministic, testable in Vitest.
2. A per-cell wetness map updated over time. More varied, but needs saving or re-simulation after
   skipped time — against the "no simulation" rule.
3. Shader-only noise that fades with one wetness number. No cause behind the pattern, which is the
   very thing the audit criticises.

## Check

Four frames of one spot: dry day, downpour, soon after, a couple of hours after. Captured headless,
so they verify the look, not the speed on M5 Pro. Unit tests for the drying model.

## Left to the builder

How the shelter mask reaches the ground shader (existing GI openness vs. a baked mask), where the
drops are spawned, exact rates.
