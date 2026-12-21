/**
 * The snow's slabs on the CPU: the same drifts the terrain shader raises (`snowSlab` in
 * terrainMaterial.ts), so things stand on the snow instead of in it and the cell marker lies on top.
 * The formulas mirror the GLSL line for line; the GPU's float32 differs in the last digits only.
 *
 * Pure: no three.js, no allocations, tested in Vitest.
 */
import { FIELDS_GLSL } from './ground/fields'

const fract = (v: number) => v - Math.floor(v)

/** vHash: a hash of a 2D point to 0…1 (Dave Hoskins' hash12, as in the shader). */
export function hash12(x: number, y: number): number {
  let px = fract(x * 0.1031)
  let py = fract(y * 0.103)
  const d = px * (py + 33.33) + py * (px + 33.33)
  px += d
  py += d
  return fract((px + py) * px)
}

/** vNoise: smooth value noise. */
export function noise2(x: number, y: number): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  let fx = x - ix
  let fy = y - iy
  fx = fx * fx * (3 - 2 * fx)
  fy = fy * fy * (3 - 2 * fy)
  const a = hash12(ix, iy)
  const b = hash12(ix + 1, iy)
  const c = hash12(ix, iy + 1)
  const d = hash12(ix + 1, iy + 1)
  return a + (b - a) * fx + (c + (d - c) * fx - (a + (b - a) * fx)) * fy
}

const smoothstep = (e0: number, e1: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/** vPatch: soft patches, two octaves. */
export function patch(x: number, y: number): number {
  return smoothstep(0.15, 0.85, noise2(x, y) * 0.7 + noise2(x * 2.3 + 7.1, y * 2.3 + 7.1) * 0.3)
}

/** snowDrift: broad, organic pillowy snow drifts (matches `snowDrift` in terrainMaterial.ts and style.ts). */
export function snowDrift(x: number, z: number): number {
  return patch(x * 0.17 + 3.7, z * 0.17 + 3.7) * 0.72 + patch(x * 0.48, z * 0.48) * 0.28
}

/** How the map of cleared snow is softened: how far apart it is read (blocks), and what of it counts as bare. */
const GONE_TAP = 0.25
const GONE_FROM = 0.2
const GONE_FULL = 0.42
/** The slab thins out towards cleared ground from here (and is level with it at `SLAB_END`): its rim slopes instead of breaking off. */
const SLAB_FROM = 0.1
const SLAB_END = 0.3

/** Ground worn this much (0…1, softened over a block) starts to show through the snow, and is a full trail. */
const TRAIL_FROM = 0.2
const TRAIL_FULL = 0.6

/** A map of the island, one byte per column: where the snow has been shovelled off, where the ground is worn. */
export interface SnowGone {
  data: Uint8Array
  sizeX: number
  sizeZ: number
  /** World x, z of its first column. */
  originX: number
  originZ: number
}

/** The map at (x, z), smoothed between the columns (as the GPU filters it), 0…1. */
function goneTap(m: SnowGone, x: number, z: number): number {
  const u = x - m.originX - 0.5
  const v = z - m.originZ - 0.5
  const ix = Math.floor(u)
  const iz = Math.floor(v)
  const fx = u - ix
  const fz = v - iz
  const x0 = Math.min(m.sizeX - 1, Math.max(0, ix))
  const x1 = Math.min(m.sizeX - 1, Math.max(0, ix + 1))
  const z0 = Math.min(m.sizeZ - 1, Math.max(0, iz)) * m.sizeX
  const z1 = Math.min(m.sizeZ - 1, Math.max(0, iz + 1)) * m.sizeX
  const a = m.data[x0 + z0]! * (1 - fx) + m.data[x1 + z0]! * fx
  const b = m.data[x0 + z1]! * (1 - fx) + m.data[x1 + z1]! * fx
  return (a * (1 - fz) + b * fz) / 255
}

/** The map softened over a block, 0…1. */
function goneSoft(m: SnowGone, x: number, z: number): number {
  const q = GONE_TAP
  return (goneTap(m, x - q, z - q) + goneTap(m, x + q, z - q) + goneTap(m, x - q, z + q) + goneTap(m, x + q, z + q)) / 4
}

/**
 * How much of the snow is gone at (x, z), 0…1 (mirrors `snowGoneSoft` and `snowBare` in GLSL): the map softened over a block
 * and cut low, so that cleared cells meet in round corners and reach a little over their own sides.
 */
export function goneAt(m: SnowGone, x: number, z: number): number {
  return smoothstep(GONE_FROM, GONE_FULL, goneSoft(m, x, z))
}

/** Is (x, z) on the map? (the shelter is the island's: an islet far off it has none) */
function onMap(m: SnowGone, x: number, z: number): boolean {
  return x >= m.originX && z >= m.originZ && x <= m.originX + m.sizeX && z <= m.originZ + m.sizeZ
}

/**
 * On a trail the snow is trodden down: no drift there stands higher over its line than this (drift units), so it
 * thins out, and the ground shows, the way it does at any rim (mirrors `snowTrod` in GLSL).
 */
function trod(x: number, z: number, s: SnowLook): number {
  const thin = s.thin ?? 0
  const sheltered = s.sheltered ?? 0
  const onTrail = s.trail && thin > 0 ? thin * smoothstep(TRAIL_FROM, TRAIL_FULL, goneSoft(s.trail, x, z)) : 0
  // (less of it falls under a crown and at the foot of a wall: thin there as well, whichever thins it more)
  const under = s.shelter && sheltered > 0 && onMap(s.shelter, x, z) ? sheltered * smoothstep(TRAIL_FROM, TRAIL_FULL, goneSoft(s.shelter, x, z)) : 0
  return s.edge * (1 - Math.max(onTrail, under))
}

export interface SnowLook {
  /** Worn ground (trails), and how much thinner the snow lies on it (0…1). */
  trail?: SnowGone | null
  thin?: number
  /** Ground that crowns and walls shelter, and how much thinner the snow lies there (0…1). */
  shelter?: SnowGone | null
  sheltered?: number
  /** Shovelled off here and there. */
  gone?: SnowGone | null
  /** Cover 0…1 (the season's `snow`). */
  snow: number
  /** Thickness of a full slab (blocks). */
  depth: number
  /** Softness of the slab's rim (drift units). */
  edge: number
}

/** How high the snow lies on flat ground at world (x, z), in blocks (0 where there is none). */
export function snowLift(x: number, z: number, s: SnowLook): number {
  if (s.snow <= 0 || s.depth <= 0) return 0
  const line = 1 - s.snow * 1.15
  const gone = s.gone ? goneSoft(s.gone, x, z) : 0
  const drift = snowDrift(x, z) - smoothstep(GONE_FROM, GONE_FULL, gone) * 2
  const slab = smoothstep(line, line + s.edge, Math.min(drift, line + trod(x, z, s)))
  return s.depth * Math.min(1, s.snow * 1.5) * slab * (1 - smoothstep(SLAB_FROM, SLAB_END, gone))
}

/** Plants sink into the snow over this share of its rim (see style.ts: `hideUnderSnow`). */
export const SINK = 0.6
/** The GPU's noise may differ from ours by this much: plants that close to the edge still count as seen. */
const BURIED_MARGIN = 0.02

/** Is a plant at (x, z) wholly under the snow, so that it need not be drawn? Mirrors `hideUnderSnow` in style.ts. */
export function snowBuries(x: number, z: number, s: SnowLook): boolean {
  if (s.snow <= 0) return false
  const bare = s.gone ? goneAt(s.gone, x, z) * 2 : 0
  const line = 1 - s.snow * 1.15
  const top = trod(x, z, s)
  // (the thin snow of a trail buries nothing)
  if (top < s.edge && top < s.edge * SINK + BURIED_MARGIN) return false
  return snowDrift(x, z) - bare >= line + s.edge * SINK + BURIED_MARGIN
}

/** Shared snow uniforms (plain objects, no three.js) so terrain and foliage shaders agree on every drift. */
export const createSnowUniforms = () => ({
  uSnow: { value: 0 },
  uSnowDepth: { value: 0.3 },
  uSnowEdge: { value: 0.048 },
  /** How much thinner it lies on trails (0…1; where they are, where crowns shelter it and where it was shovelled off: `GroundFields.ts`). */
  uSnowTrail: { value: 0 },
  /** How much thinner it lies on ground that crowns and walls shelter (0…1). */
  uSnowShelter: { value: 0 },
})

/** GLSL mirror of `hash12` / `noise2` / `patch` / `snowDrift` / `snowSlab`, shared by terrain and foliage shaders. */
export const SNOW_NOISE_GLSL = `
uniform float uSnow;
uniform float uSnowDepth;
uniform float uSnowEdge;
uniform float uSnowTrail;
uniform float uSnowShelter;
${FIELDS_GLSL}float vHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float vNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(vHash(i), vHash(i + vec2(1.0, 0.0)), f.x), mix(vHash(i + vec2(0.0, 1.0)), vHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
/** Soft patches: two octaves of value noise, roughly even between 0 and 1. */
float vPatch(vec2 p) { return smoothstep(0.15, 0.85, vNoise(p) * 0.7 + vNoise(p * 2.3 + 7.1) * 0.3); }
/** The maps softened over a block: four taps around the point (mirrors goneSoft). */
vec4 groundFieldsSoft(vec2 xz) {
  const vec2 q = vec2(${GONE_TAP}, -${GONE_TAP});
  return (groundFields(xz + q.xx) + groundFields(xz + q.xy) + groundFields(xz + q.yx) + groundFields(xz + q.yy)) * 0.25;
}
/** Shovelled off (0…1; mirrors goneSoft / goneAt). */
float snowGoneSoft(vec2 xz) {
  if (uFieldsOn.b < 0.5) return 0.0;
  return groundFieldsSoft(xz).b;
}
/** How high over its line a drift may stand: less on a trodden trail and under a crown, whichever thins it more (mirrors trod). */
float snowTrod(vec2 xz) {
  float thin = 0.0;
  if ((uFieldsOn.r > 0.5 && uSnowTrail > 0.0) || (uFieldsOn.g > 0.5 && uSnowShelter > 0.0)) {
    vec4 f = groundFieldsSoft(xz);
    thin = max(uSnowTrail * smoothstep(${TRAIL_FROM}, ${TRAIL_FULL}, f.r), uSnowShelter * smoothstep(${TRAIL_FROM}, ${TRAIL_FULL}, f.g));
  }
  return uSnowEdge * (1.0 - thin);
}
float snowDrifts(vec2 xz) { return vPatch(xz * 0.17 + 3.7) * 0.72 + vPatch(xz * 0.48) * 0.28; }
float snowBare(float gone) { return smoothstep(${GONE_FROM}, ${GONE_FULL}, gone) * 2.0; }
/** Snow settles in broad organic pillowy drifts: where the drift is above snowLine(), there is snow. */
float snowLine() { return 1.0 - uSnow * 1.15; }
float snowDriftAt(vec2 xz, vec2 top) { float trod = snowTrod(top); float d = snowDrifts(xz) - snowBare(snowGoneSoft(top)); return trod < uSnowEdge ? min(d, snowLine() + trod) : d; }
float snowDrift(vec2 xz) { return snowDriftAt(xz, xz); }
/** The ground whose snow hangs over a slope: a bank belongs to the cell above it, not to the one it leans over (by lean blocks). */
vec2 snowTop(vec2 xz, vec3 n, float lean) { float l = length(n.xz); return xz - n.xz / max(l, 1e-3) * ((0.3 + lean) * smoothstep(0.15, 0.6, l)); }
/** 0…1 of the full depth: a sculpted slab with a rounded rim. */
float snowSlabAt(vec2 xz, vec2 top) { float e = snowLine(); float g = snowGoneSoft(top); return smoothstep(e, e + uSnowEdge, min(snowDrifts(xz) - snowBare(g), e + snowTrod(top))) * (1.0 - smoothstep(${SLAB_FROM}, ${SLAB_END.toFixed(1)}, g)); }
float snowSlab(vec2 xz) { return snowSlabAt(xz, xz); }
`
