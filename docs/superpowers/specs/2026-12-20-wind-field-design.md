# One wind field (V09) — short design

Source: graphics audit of 0.71.0, wave B, item V09. Second "living miniature" feature after rain memory.

## Intent

A gust should be one event crossing the island, not five unrelated wobbles. Today the wind's strength
is shared, but crowns, grass, fur and rain each have their own wave, and the water has none.

## What the player sees

A gust front travels across the island in one direction: crowns lean first, then the grass under
them, then hair and fur, then the pond ruffles; rain and snow slant with the same gust. Between gusts
everything is calmer. Trunks and the feet of blades stay put; turning the camera changes nothing.

## Rules

- One function of world position and time, the same on the CPU and in GLSL (`render/wind.ts`, as
  `puddles.ts` does for puddles); each layer reads it with its own short delay.
- Its numbers (distance between fronts, their speed, how calm the lulls are) live in the engine config.
- Nothing saved; nothing allocates per frame; no new passes or textures.
- Crowns sway with the gust on every preset (before: only with the experimental foliage light).

## Non-goals

Wind shadow behind houses, ribbons and sleeves (no such cloth simulation exists yet), wind direction
changing with the weather, sound.

## Approaches

1. **A shared analytic gust function (chosen).** A travelling, slightly curved front with slow lulls;
   free in the shader, exact on the CPU, deterministic.
2. A scrolling noise texture. More varied, but one more fetch in every vertex shader and no exact
   CPU twin for the rain.
3. Only align the existing phases. Cheapest, but each layer keeps its own wave shape, so the gust
   still does not read as one front.

## Check

Unit tests of the function (range, the front moving downwind at its speed, the delay). A headless
frame sequence of one spot to see the front pass; smoothness and cost on M5 Pro are for the owner.
