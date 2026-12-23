/**
 * Rain and snow placed without remembering them (HEY-228): where a drop is follows from its number and from
 * how far everything has fallen and drifted so far, so the graphics card can place every drop itself — the
 * processor only advances four numbers a frame instead of moving thousands of drops and sending them over.
 * `fallingAt` is the rule in numbers (tested); `FALL_GLSL` is the same rule for the vertex shader.
 */

/** The box of air round the camera the drops fill: its middle, half its width, and its floor (from the middle) and height. */
export interface FallBox {
  x: number
  y: number
  z: number
  r: number
  bottom: number
  height: number
}

/** How far the drops have come: blocks fallen and blown sideways since the start, seconds passed, and how wide flakes sway. */
export interface FallClock {
  fallen: number
  drifted: number
  time: number
  sway: number
}

const fract = (v: number) => v - Math.floor(v)
const mod = (v: number, m: number) => v - m * Math.floor(v / m)
/** A number in 0…1 that looks unrelated to `v` (the shader's usual one-line hash). */
const hash = (v: number) => fract(Math.sin(v) * 43758.5453)

/** How fast flakes sway (radians a second). */
export const SWAY_RATE = 1.3

/** The seed of drop `i`: where in the box it starts across (x, z) and up (y), each 0…1, and its phase (w, radians). */
export function seedOf(i: number, out: [number, number, number, number]): void {
  out[0] = hash(i * 12.9898 + 1.3)
  out[1] = hash(i * 78.233 + 4.1)
  out[2] = hash(i * 39.346 + 7.7)
  out[3] = hash(i * 93.989 + 2.9) * Math.PI * 2
}

/** Where the drop with this seed is now (world blocks), into `out`. */
export function fallingAt(seed: readonly [number, number, number, number], clock: FallClock, box: FallBox, out: [number, number, number]): void {
  const fy = seed[1] * box.height + clock.fallen
  // each time it reaches the floor it starts again from the top, in another column
  const cycle = Math.floor(fy / box.height)
  const span = box.r * 2
  let x = (seed[0] + hash(cycle * 12.9898 + seed[3])) * span
  let z = (seed[2] + hash(cycle * 78.233 + seed[3] * 1.7)) * span
  x += clock.drifted - (clock.sway / SWAY_RATE) * Math.cos(clock.time * SWAY_RATE + seed[3])
  // it stands in the world; the box round the camera only decides which copy of it is shown
  x = box.x + mod(x - box.x + box.r, span) - box.r
  z = box.z + mod(z - box.z + box.r, span) - box.r
  out[0] = x
  out[1] = box.y + box.bottom + box.height - mod(fy, box.height)
  out[2] = z
}

/** The same in the vertex shader: `aSeed` per drop, `uFallAt` the box's middle, `uFallBox` (r, bottom, height), `uFall` the clock. */
export const FALL_GLSL = /* glsl */ `
attribute vec4 aSeed;
uniform vec3 uFallAt;
uniform vec3 uFallBox;
uniform vec4 uFall;
float fallHash(float v) { return fract(sin(v) * 43758.5453); }
vec3 fallPos() {
  float fy = aSeed.y * uFallBox.z + uFall.x;
  float cycle = floor(fy / uFallBox.z);
  float span = uFallBox.x * 2.0;
  vec2 xz = (aSeed.xz + vec2(fallHash(cycle * 12.9898 + aSeed.w), fallHash(cycle * 78.233 + aSeed.w * 1.7))) * span;
  xz.x += uFall.y - (uFall.w / ${SWAY_RATE.toFixed(1)}) * cos(uFall.z * ${SWAY_RATE.toFixed(1)} + aSeed.w);
  xz = uFallAt.xz + mod(xz - uFallAt.xz + uFallBox.x, span) - uFallBox.x;
  return vec3(xz.x, uFallAt.y + uFallBox.y + uFallBox.z - mod(fy, uFallBox.z), xz.y);
}
`
