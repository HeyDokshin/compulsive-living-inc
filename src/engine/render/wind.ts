/**
 * The gusts of the wind: one front after another crossing the island, the same for the crowns, the
 * grass, fur, the water and the rain — each answers a little later than the one above it. One
 * function for the shaders and, line for line, for the CPU (as puddles.ts does for puddles).
 *
 * Pure: no three.js, no allocations, tested in tests/engine/render/wind.test.ts.
 */

/** Where the wind blows to (x, z; unit length). */
const TOWARDS = Math.hypot(0.93, 0.37)
export const WIND_DIR: readonly [number, number] = [0.93 / TOWARDS, 0.37 / TOWARDS]

/** Seconds after the crowns that each layer answers a gust. */
export const WIND_DELAY = { crowns: 0, plants: 0.25, grass: 0.4, fur: 0.55, water: 0.8 } as const

/** A gust at its mean (0…1): gains are scaled so that the wind's strength stays what it was on average. */
export const GUST_MEAN = 0.3625

/** The wave of the gusts: [kx, kz, ω, depth] for fronts `length` blocks apart moving `speed` blocks a second, the lulls calmer by `depth` (0…1). */
export function gustWave(length: number, speed: number, depth: number): [number, number, number, number] {
  const k = (Math.PI * 2) / Math.max(1, length)
  return [WIND_DIR[0] * k, WIND_DIR[1] * k, k * speed, depth]
}

/** 0…1: how hard it gusts at world (x, z) at `time` seconds, for a layer answering `delay` seconds late. */
export function gustAt(x: number, z: number, time: number, wave: readonly number[], delay = 0): number {
  const along = x * wave[0]! + z * wave[1]! - (time - delay) * wave[2]!
  // (the front is bowed, and every few of them a lull passes)
  const across = (z * wave[0]! - x * wave[1]!) * 0.31
  const front = 0.5 + 0.5 * Math.sin(along + 0.8 * Math.sin(across))
  return front * (0.45 + 0.55 * (0.5 + 0.5 * Math.sin(along * 0.37 + 1.7)))
}

/** What a gust of `g` (0…1) does to a sway: × this (1 on average; `1 − depth` in a lull). */
export function gustGain(g: number, depth: number): number {
  return 1 - depth + (depth * g) / GUST_MEAN
}

/**
 * How a bough answers a gust: lower boughs are stiff and the twigs at the top give (`stiff` … `give`, by the
 * bough's height in the crown, 0…1); and a bough is heavy — it leans on a little further while a gust grows and
 * swings back past its rest as the gust dies away (`spring`, against the gust `lag` seconds earlier).
 */
export const BOUGH = { stiff: 0.6, give: 1.4, spring: 0.45, lag: 0.6 } as const

/** A bough's lean (in units of a gust) from the gust now and `BOUGH.lag` seconds ago, at its height `tier` (0…1). */
export function boughLean(now: number, late: number, tier: number): number {
  const t = Math.min(1, Math.max(0, tier))
  return (now + BOUGH.spring * (now - late)) * (BOUGH.stiff + (BOUGH.give - BOUGH.stiff) * t)
}

/** How far a plant that sways is over, by its height (share of it, in a light breeze). */
export const PLANT_SWAY = 0.1
/**
 * How far (blocks, x and z) the wind has such a plant over at a height of `y` blocks, standing at (x, z) turned by
 * `rotY`: what its shader does (render/style.ts), for what sits on it. Written into `out`.
 */
export function plantLean(
  x: number,
  z: number,
  rotY: number,
  y: number,
  time: number,
  wave: readonly number[],
  wind: number,
  out: { x: number; z: number },
): void {
  const ph = time * 1.6 + x * 0.37 + z * 0.53
  const k = Math.max(0, y) * PLANT_SWAY * wind * gustGain(gustAt(x, z, time, wave, WIND_DELAY.plants), wave[3]!)
  const [a, b] = [Math.sin(ph) * k, Math.cos(ph * 0.8) * k * 0.6]
  out.x = a * Math.cos(rotY) + b * Math.sin(rotY)
  out.z = b * Math.cos(rotY) - a * Math.sin(rotY)
}

/** How much of its lean in the wind a crown gives where it is `y` voxels up, and how high its boughs are (0…1). */
const crownTier = (y: number) => {
  const t = Math.min(1, Math.max(0, (y - 6) / 20))
  return t * t * (3 - 2 * t)
}

/**
 * How far (voxels, downwind) the wind has a crown over at `y` voxels up a tree that stands at (x, z): what the crown's
 * shader does (models/leafShader.ts), for what hangs on it. Without the flutter of the leaves.
 */
export function crownLean(x: number, z: number, y: number, time: number, wave: readonly number[], wind: number): number {
  const delay = WIND_DELAY.crowns + 0.5 - y * 0.03
  const gust = gustAt(x, z, time, wave, delay)
  const lean = boughLean(gust, gustAt(x, z, time, wave, delay + BOUGH.lag), crownTier(y))
  const k = Math.min(1, Math.max(0, y / 12))
  return Math.max(0, y) * k * k * (3 - 2 * k) * (CROWN_BEND.still + wave[3]! * CROWN_BEND.gust * lean) * wind
}
/** A crown's bend a voxel of its height: always, and in the hardest gust. */
export const CROWN_BEND = { still: 0.004, gust: 0.05 } as const

/** GLSL mirror (needs `uTime`): `windGust(xz, delay)` 0…1 and `windGain(xz, delay)`; `WIND_GRASS_DELAY` for the grass, drawn by a plugin. */
export const WIND_GLSL = `
uniform vec4 uGust;
#define WIND_GRASS_DELAY ${WIND_DELAY.grass.toFixed(2)}
float windGust(vec2 xz, float delay) {
  float along = dot(xz, uGust.xy) - (uTime - delay) * uGust.z;
  float across = (xz.y * uGust.x - xz.x * uGust.y) * 0.31;
  float front = 0.5 + 0.5 * sin(along + 0.8 * sin(across));
  return front * (0.45 + 0.55 * (0.5 + 0.5 * sin(along * 0.37 + 1.7)));
}
#define BOUGH_LAG ${BOUGH.lag.toFixed(3)}
float boughLean(float now, float late, float tier) {
  return (now + ${BOUGH.spring.toFixed(3)} * (now - late)) * mix(${BOUGH.stiff.toFixed(3)}, ${BOUGH.give.toFixed(3)}, clamp(tier, 0.0, 1.0));
}
float windGain(vec2 xz, float delay) { return 1.0 - uGust.w + uGust.w * windGust(xz, delay) / ${GUST_MEAN}; }
`
