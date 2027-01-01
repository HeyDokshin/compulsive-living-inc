/**
 * What the weather on surfaces is made of, number by number, put on a page by ../nodes-fields.e2e.ts: the noises, the layers
 * of the ground, where snow and puddles lie, the light under water. What the game's code says, what the GLSL and what the nodes.
 */
import { Fn, vec4 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import type { CoverMap } from '../../../src/engine/render/ground/fields'
import { buildNoiseData, LAYER_STEP, NOISE_SIZE, NOISE_TEXTURE_GLSL } from '../../../src/engine/render/ground/noise'
import { GroundFields } from '../../../src/engine/render/GroundFields'
import { fieldsAny, fieldsOf, groundFields } from '../../../src/engine/render/nodes/fields'
import { noise3, tNoise, tNoiseGrad, tPatch, vHash, vNoise, vNoiseD, vPatch, vPatchD } from '../../../src/engine/render/nodes/noise'
import { puddleField, puddleLine, puddleMask } from '../../../src/engine/render/nodes/puddles'
import * as snowNodes from '../../../src/engine/render/nodes/snowCover'
import { numbersOf } from '../../../src/engine/render/nodes/uniforms'
import { caustic, causticSun, causticUV } from '../../../src/engine/render/nodes/waterLight'
import { PUDDLE_GLSL, puddleAt, puddleField as puddleFieldOf } from '../../../src/engine/render/puddles'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import * as snow from '../../../src/engine/render/snowCover'
import { CAUSTIC_GLSL } from '../../../src/engine/render/waterLight'
import { drawn, type Four, type Piece } from './parts'

type V4 = Node<'vec4'>
/** A layer of the ground: which of the maps below, and what it does. */
interface Layer {
  map: number
  thin?: number
  clear?: boolean
  dry?: boolean
}
/** The weather the shaders are asked in. */
export interface Weather {
  /** One for each channel, or a channel with none. */
  layers?: (Layer | null)[]
  snow?: number
  wet?: number
  reach?: number
  ice?: number
  rain?: number
}
/** (null: the game's code has another answer there, or none) */
type Asked = Omit<Piece, 'code'> & { code(a: Four, b: Four): Four | null }

const u = createSceneUniforms()
const uniforms = { ...u.snow, ...u.fields, ...u.puddle, ...u.noise, ...u.waterLight }
const fields = new GroundFields(u.fields)

/** The island: where its corner is, and its size. */
const [X0, Z0, SX, SZ] = [-48, -40, 96, 80]
/** Maps of all kinds of bytes up to the very rim: a trail that fades, cells dug out here and there, a crown, a yard. */
const MAPS: CoverMap[] = [
  (x: number, z: number) => 255 * Math.max(0, 1 - Math.abs(z - 40 - 18 * Math.sin(x * 0.13)) / 3.5),
  (x: number, z: number) => ((x * 7 + z * 13) % 11 < 3 || (x > 30 && x < 41 && z > 20 && z < 33) ? 255 : 0),
  (x: number, z: number) => 255 * Math.max(0, 1 - Math.hypot((x % 24) - 12, (z % 20) - 10) / 11),
  (x: number, z: number) => ((x + z) % 9 < 5 && x % 16 < 12 ? 60 + ((x * 31 + z * 17) % 196) : 0),
].map((of) => ({ sizeX: SX, sizeZ: SZ, data: Uint8Array.from({ length: SX * SZ }, (_, i) => of(i % SX, Math.floor(i / SX))) }))

/** The ground as the game sets it, and all numbers. */
function set({ layers = [], snow: cover = 0.5, wet = 0.8, reach = 0.6, ice = 0, rain = 0 }: Weather): void {
  const f = u.fields
  for (const which of [f.uFieldsThin, f.uFieldsClear, f.uFieldsDry]) which.value.fill(0)
  for (let c = 0; c < 4; c++) {
    const layer = layers[c]
    fields.set(c, layer ? MAPS[layer.map]! : null, X0, Z0)
    if (!layer) continue
    f.uFieldsThin.value[c] = layer.thin ?? 0
    f.uFieldsClear.value[c] = layer.clear ? 1 : 0
    f.uFieldsDry.value[c] = layer.dry ? 1 : 0
  }
  fields.flush()
  u.snow.uSnow.value = cover
  u.snow.uSnowEdge.value = 0.048
  u.puddle.uWetness.value = wet
  u.puddle.uPuddles.value = reach
  const w = u.waterLight
  w.uDaylight.value = 0.9
  w.uCaustics.value = 0.6
  w.uCausticScale.value = 0.8
  w.uSwellOffset.value.set([2.3, 5.1])
  w.uIce.value = ice
  w.uRain.value = rain
}
/** Another island in other weather: the shaders are made in it, and must not keep any of it. */
function other(): void {
  const f = u.fields
  f.uFieldsThin.value.fill(0.3)
  f.uFieldsClear.value.fill(1)
  f.uFieldsDry.value.fill(1)
  u.snow.uSnow.value = 0.1
  u.snow.uSnowEdge.value = 0.3
  u.puddle.uWetness.value = u.puddle.uPuddles.value = 0.3
  const w = u.waterLight
  w.uDaylight.value = w.uCaustics.value = w.uIce.value = w.uRain.value = 0.4
  w.uCausticScale.value = 2
  w.uSwellOffset.value.set([0.4, 0.9])
  fields.dispose()
  fields.set(0, { sizeX: 7, sizeZ: 5, data: new Uint8Array(35).fill(200) }, 3, -9)
  fields.flush()
}

/** So far from the middle no island reaches: float32 hashes other numbers there than the game's code, and the two shaders alike. */
const FAR = 200
/** Points of the ground: all over the island and round it, on the borders of cells, on the very rim of the maps, far off. */
const places = (): [number, number][] => {
  const all: [number, number][] = []
  for (let i = 0; i < 50; i++) for (let k = 0; k < 50; k++) all.push([i * 2.217 - 55.13, k * 1.913 - 47.31])
  for (let i = 0; i < 36; i++) for (let k = 0; k < 36; k++) all.push([i * 1.5 - 27, k - 18], [i - 18 + ((i * 0.377 + k * 0.691) % 1), k - 17])
  for (let i = 0; i < 160; i++)
    for (const off of [0, -0.001, 0.001, -0.25, 0.25, 0.4]) {
      const [x, z] = [X0 + i * 0.613, Z0 + i * 0.507]
      all.push([x, (i % 2 ? Z0 : Z0 + SZ) + off], [(i % 2 ? X0 : X0 + SX) + off, z])
    }
  for (let i = 0; i < 800; i++) all.push([((i * 83.17) % 300) - 150, ((i * 47.93) % 300) - 150])
  for (let i = 0; i < 500; i++) all.push([(((i * 1371.31) % 9000) + 500) * (i % 2 ? 1 : -1), (((i * 733.77) % 9000) + 500) * (i % 3 ? 1 : -1)])
  return all
}
/** Which way the ground looks there (level, all but level, steep), how far a bank leans; and the time. */
const slopes = (i: number): Four => {
  const [turn, up] = [i * 2.399, [1, 1, 0.99999999, 0.995, 0.97, 0.9, 0.8, 0.5, 0.1][i % 9]!]
  const out = Math.sqrt(1 - up * up)
  return [out * Math.cos(turn), up, out * Math.sin(turn), (i % 7) * 0.1]
}
/** (a quarter of the place: the shader works the place out, exactly, as a material does, and it is no plain attribute) */
const given = (beside = slopes): Four[][] => places().map(([x, z], i) => [[x / 4, z / 4, 0, 0], beside(i)])

const clamp = (v: number) => Math.min(1, Math.max(0, v))
const smoothstep = (from: number, to: number, v: number) => {
  const t = clamp((v - from) / (to - from))
  return t * t * (3 - 2 * t)
}
/** The slope of a function of the game's code at a place, by a very small step. */
const slope = (of: (x: number, z: number) => number, x: number, z: number): [number, number] => {
  const h = 1e-5
  return [(of(x + h, z) - of(x - h, z)) / (2 * h), (of(x, z + h) - of(x, z - h)) / (2 * h)]
}

/** One channel of a picture between its texels, as the card reads it: `wrap` as the noise does, else the rim goes on. */
function texel(data: Uint8Array, [w, h]: [number, number], channels: number, c: number, x: number, y: number, wrap: boolean): number {
  const [i, k] = [Math.floor(x), Math.floor(y)]
  const [f, g] = [x - i, y - k]
  const to = (v: number, n: number) => (wrap ? ((v % n) + n) % n : Math.min(n - 1, Math.max(0, v)))
  const at = (dx: number, dy: number) => data[(to(k + dy, h) * w + to(i + dx, w)) * channels + c]!
  return ((at(0, 0) * (1 - f) + at(1, 0) * f) * (1 - g) + (at(0, 1) * (1 - f) + at(1, 1) * f) * g) / 255
}
const NOISE = buildNoiseData()
const noiseAt = (x: number, y: number, c = 0): number => {
  const eased = (v: number) => Math.floor(v) + smoothstep(0, 1, v - Math.floor(v))
  return texel(NOISE, [NOISE_SIZE, NOISE_SIZE], 4, c, eased(x), eased(y), true)
}
const noisePatch = (x: number, y: number) => smoothstep(0.15, 0.85, noiseAt(x, y) * 0.7 + noiseAt(x * 2.3 + 7.1, y * 2.3 + 7.1) * 0.3)
function noiseIn(x: number, y: number, z: number): number {
  const layer = Math.floor(z)
  const [p, q] = [x + layer * LAYER_STEP[0], y + layer * LAYER_STEP[1]]
  return noiseAt(p, q) + (noiseAt(p, q, 3) - noiseAt(p, q)) * smoothstep(0, 1, z - layer)
}

/** The layers at a place, a channel each; softened over a block. */
const layersAt = (layers: Weather['layers'], x: number, z: number): Four => {
  const [w, h] = [x - X0, z - Z0]
  const there = w >= 0 && h >= 0 && w <= SX && h <= SZ
  return [0, 1, 2, 3].map((c) => {
    const layer = layers?.[c]
    return there && layer ? texel(MAPS[layer.map]!.data, [SX, SZ], 1, 0, w - 0.5, h - 0.5, false) : 0
  }) as Four
}
const q = snow.GONE_TAP
const TAPS = [
  [q, q],
  [q, -q],
  [-q, q],
  [-q, -q],
] as const
const soft = (layers: Weather['layers'], x: number, z: number) => {
  const taps = TAPS.map(([dx, dz]) => layersAt(layers, x + dx, z + dz))
  return [0, 1, 2, 3].map((c) => taps.reduce((sum, t) => sum + t[c]!, 0) / 4)
}
const sumOf = (all: number[], does: (l: Layer) => boolean | undefined, layers: Weather['layers']) =>
  Math.min(
    1,
    all.reduce((sum, v, c) => sum + (layers?.[c] && does(layers[c]) ? v : 0), 0),
  )
const goneSoft = (layers: Weather['layers'], x: number, z: number) => sumOf(soft(layers, x, z), (l) => l.clear, layers)
/** What of the snow is gone: of one map as the game's own `goneAt` has it (it is asked on the island alone), of two their sum. */
const goneAt = (layers: Weather['layers'], x: number, z: number) => {
  const [one, more] = (layers ?? []).flatMap((l) => (l?.clear ? [MAPS[l.map]!] : []))
  const [w, h] = [x - X0, z - Z0]
  if (one && !more && w >= 0 && h >= 0 && w <= SX && h <= SZ) return snow.goneAt({ ...one, originX: X0, originZ: Z0 }, x, z)
  return smoothstep(snow.GONE_FROM, snow.GONE_FULL, goneSoft(layers, x, z))
}
const EDGE = 0.048
const trodAt = (layers: Weather['layers'], x: number, z: number) =>
  EDGE * (1 - Math.max(0, ...soft(layers, x, z).map((v, c) => (layers?.[c]?.thin ?? 0) * smoothstep(snow.TRAIL_FROM, snow.TRAIL_FULL, v))))

/** On the last quarter of a block the game's code goes on with the rim's own cell, and the shaders have nothing past it. */
const rim = (x: number, z: number) => {
  const near = (v: number, size: number) => Math.min(Math.abs(v), Math.abs(v - size)) <= q + 1e-4
  return near(x - X0, SX) || near(z - Z0, SZ)
}
/** 0…1 of the full depth, by the game's own `snowLift`; its layers belong to another place (`top`). */
function slabAt({ layers = [], snow: cover = 0.5 }: Weather, x: number, z: number, topX = x, topZ = z): number | null {
  if (layers.length && rim(topX, topZ)) return null
  const [originX, originZ] = [X0 + x - topX, Z0 + z - topZ]
  const lie = layers.flatMap((l) => (l ? [{ map: { ...MAPS[l.map]!, originX, originZ }, thin: l.thin ?? 0, clear: !!l.clear }] : []))
  return snow.snowLift(x, z, { snow: cover, depth: 1, edge: EDGE, layers: lie }) / Math.min(1, cover * 1.5)
}
const topOf = (x: number, z: number, [nx, , nz, lean]: Four): [number, number] => {
  const l = Math.hypot(nx, nz)
  const by = ((lean + 0.3) * smoothstep(0.15, 0.6, l)) / Math.max(l, 1e-3)
  return [x - nx * by, z - nz * by]
}

/** (as three begins every shader of the game's) */
const DECLS = `precision highp sampler2D;
${snow.SNOW_NOISE_GLSL}${PUDDLE_GLSL}${NOISE_TEXTURE_GLSL}
uniform float uIce; uniform float uRain; uniform float uCaustics; uniform float uCausticScale;
${CAUSTIC_GLSL}`

type Say = (x: number, z: number, b: Four) => Four | null
const asked = (weather: Weather, code: Say, glsl: string, nodes: (xz: Node<'vec2'>, b: V4) => V4, beside?: (i: number) => Four): Asked => ({
  given: given(beside),
  code: ([x, z], b) => (Math.max(Math.abs(x), Math.abs(z)) * 4 > FAR ? null : code(x * 4, z * 4, b)),
  decls: DECLS,
  glsl: glsl.replaceAll('xz', '(a.xy * 4.0)'),
  // (some have a branch: they can only be asked for inside a function)
  nodes: (a, b) => Fn(() => nodes(a.xy.mul(4), b))() as unknown as V4,
  uniforms,
  first: other,
  later: () => set(weather),
})
const yes = (is: Node<'bool'>) => is.select(1, 0) as unknown as Node<'float'>
const time = (i: number): Four => [(i * 7.31) % 900, (i % 23) * 0.37 - 3, 0, 0]
const [snowOf, { puddle, waterLight: water }] = [{ snow: u.snow, fields: u.fields }, u]

const PIECES: Record<string, (w: Weather) => Asked> = {
  'hash and noise': (w) =>
    asked(
      w,
      (x, z) => [snow.hash12(x, z), snow.hash12(Math.floor(x), Math.floor(z)), snow.noise2(x, z), snow.patch(x, z)],
      'vec4(vHash(xz), vHash(floor(xz)), vNoise(xz), vPatch(xz))',
      (xz) => vec4(vHash(xz), vHash(xz.floor()), vNoise(xz), vPatch(xz)),
    ),
  'noise with its slope': (w) =>
    asked(
      w,
      (x, z) => [snow.noise2(x, z), ...slope(snow.noise2, x, z), 0],
      'vec4(vNoiseD(xz), 0.0)',
      (xz) => vec4(vNoiseD(xz), 0),
    ),
  'patches with their slope': (w) =>
    asked(
      w,
      (x, z) => [snow.patch(x, z), ...slope(snow.patch, x, z), 0],
      'vec4(vPatchD(xz), 0.0)',
      (xz) => vec4(vPatchD(xz), 0),
    ),
  'drifts with their slope': (w) =>
    asked(
      w,
      (x, z) => [snow.snowDrift(x, z), ...slope(snow.snowDrift, x, z), 0],
      'vec4(snowDriftsD(xz), 0.0)',
      (xz) => vec4(snowNodes.snowDriftsD(xz), 0),
    ),
  'the picture of noise': (w) =>
    asked(
      w,
      (x, z, b) => [noiseAt(x, z), noisePatch(x, z), noiseIn(x, z, b[1]), 0],
      'vec4(tNoise(xz), tPatch(xz), noise3(vec3(xz, b.y)), 0.0)',
      (xz, b) => vec4(tNoise(u.noise.uNoise, xz), tPatch(u.noise.uNoise, xz), noise3(u.noise.uNoise, vec4(xz, b.y, 0).xyz), 0),
      time,
    ),
  'the picture of noise with its slope': (w) =>
    asked(
      w,
      (x, z) => [noiseAt(x, z), noiseAt(x, z, 1) - 0.5, noiseAt(x, z, 2) - 0.5, 0],
      'vec4(tNoiseGrad(xz), 0.0)',
      (xz) => vec4(tNoiseGrad(u.noise.uNoise, xz), 0),
    ),
  'the layers': (w) =>
    asked(
      w,
      (x, z) => layersAt(w.layers, x, z),
      'groundFields(xz)',
      (xz) => groundFields(u.fields, xz),
    ),
  'what the layers do': (w) =>
    asked(
      w,
      (x, z) => [
        w.layers?.some((l) => l?.clear) ? 1 : 0,
        w.layers?.some((l) => l?.thin) ? 1 : 0,
        sumOf(layersAt(w.layers, x, z), (l) => l.dry, w.layers),
        trodAt(w.layers, x, z) / EDGE,
      ],
      'vec4(fieldsAny(uFieldsClear) ? 1.0 : 0.0, fieldsAny(uFieldsThin) ? 1.0 : 0.0, fieldsOf(groundFields(xz), uFieldsDry), snowTrod(xz) / uSnowEdge)',
      (xz) => {
        const [clear, thin, dry] = [u.fields.uFieldsClear, u.fields.uFieldsThin, u.fields.uFieldsDry].map(numbersOf)
        return vec4(yes(fieldsAny(clear!)), yes(fieldsAny(thin!)), fieldsOf(groundFields(u.fields, xz), dry!), snowNodes.snowTrod(snowOf, xz).div(EDGE))
      },
    ),
  'cleared off': (w) =>
    asked(
      w,
      (x, z) => {
        const [a, b, c, d] = TAPS.map(([dx, dz]) => sumOf(layersAt(w.layers, x + dx, z + dz), (l) => l.clear, w.layers)) as Four
        return [goneSoft(w.layers, x, z), (a + b + c + d) / 4, (a + b - c - d) / (4 * q), (a - b + c - d) / (4 * q)]
      },
      'vec4(snowGoneSoft(xz), snowGoneSoftD(xz))',
      (xz) => vec4(snowNodes.snowGoneSoft(snowOf, xz), snowNodes.snowGoneSoftD(snowOf, xz)),
    ),
  'how the snow lies': (w) =>
    asked(
      w,
      (x, z, b) => {
        const [here, there] = [slabAt(w, x, z), slabAt(w, x, z, ...topOf(x, z, b))]
        if (here === null || there === null) return null
        const line = 1 - (w.snow ?? 0.5) * 1.15
        const bare = 2 * goneAt(w.layers, x, z)
        const [drift, trod] = [snow.snowDrift(x, z) - bare, trodAt(w.layers, x, z)]
        return [trod < EDGE ? Math.min(drift, line + trod) : drift, here, there, line]
      },
      'vec4(snowDrift(xz), snowSlab(xz), snowSlabAt(xz, snowTop(xz, b.xyz, b.w)), snowLine())',
      (xz, b) =>
        vec4(
          snowNodes.snowDrift(snowOf, xz),
          snowNodes.snowSlab(snowOf, xz),
          snowNodes.snowSlab(snowOf, xz, snowNodes.snowTop(xz, b.xyz, b.w)),
          snowNodes.snowLine(snowOf),
        ),
    ),
  'whose snow hangs over a slope': (w) =>
    asked(
      w,
      (x, z, b) => {
        const [tx, tz] = topOf(x, z, b)
        return [tx - x, tz - z, 0, 0]
      },
      'vec4(snowTop(xz, b.xyz, b.w) - xz, 0.0, 0.0)',
      (xz, b) => vec4(snowNodes.snowTop(xz, b.xyz, b.w).sub(xz), 0, 0),
    ),
  puddles: (w) =>
    asked(
      w,
      (x, z) => [puddleFieldOf(x, z), puddleAt(x, z, w.wet!, w.reach!), 1 - w.wet! * w.reach!, 0],
      'vec4(puddleField(xz), puddleMask(puddleField(xz)), puddleLine(), 0.0)',
      (xz) => vec4(puddleField(xz), puddleMask(puddle, puddleField(xz)), puddleLine(puddle), 0),
    ),
  'light under water': (w) =>
    asked(
      w,
      (x, z, b) => {
        const [along, across] = [(x * 0.58 + z * 0.81) * 0.82 - 2.3, (z * 0.58 - x * 0.81) * 0.59 - 5.1]
        const [s, c] = [0.82 * Math.cos(along + 0.48 * Math.sin(across)), 0.59 * Math.cos(across)]
        const [px, pz] = [(x + 0.11 * (0.58 * s - 0.81 * c)) * 0.8, (z + 0.11 * (0.81 * s + 0.58 * c)) * 0.8]
        const t = b[0]
        const drift = (by: number) => noiseAt(px * 0.7 + by, pz * 0.7 + by) * 1.6
        const [qx, qz] = [px + drift(t * 0.21), pz + drift(5.3 - t * 0.17)]
        const ridge = (k: number, by: number) => 1 - Math.abs(noiseAt(qx * k + by, qz * k + by) * 2 - 1)
        const lit = ridge(1.9, t * 0.13) ** 7 + ridge(2.7, 9.1 - t * 0.11) ** 9 * 0.7
        return [px - x * 0.8, pz - z * 0.8, lit, 0.9 * 0.6 * (1 - (w.ice ?? 0)) * (1 - 0.72 * clamp(w.rain ?? 0))]
      },
      'vec4(causticUV(xz) - xz * 0.8, caustic(causticUV(xz), b.x), causticSun())',
      (xz, b) => vec4(causticUV(water, xz).sub(xz.mul(0.8)), caustic(u.noise, causticUV(water, xz), b.x), causticSun(water)),
      time,
    ),
}

/** Of one number: the furthest the two shaders are from the code's and from each other, the share of places further off the code's than `near`, and how much it varies. */
export interface Told {
  glsl: number
  nodes: number
  between: number
  /** …and from each other where the code was not asked. */
  beyond: number
  strays: number[]
  range: number
  asked: number
}

/** `corner`: worked out at the corner and not in the pixel. */
function numbers(name: string, weather: Weather, near: number[], corner = false): Told[] {
  const piece = PIECES[name]!(weather)
  const [glsl, nodes] = [drawn({ ...piece, corner }, false), drawn({ ...piece, corner }, true)]
  const told = near.map(() => ({ glsl: 0, nodes: 0, between: 0, beyond: 0, strays: [0, 0], range: 0, asked: 0 }))
  const [least, most] = [near.map(() => Infinity), near.map(() => -Infinity)]
  // (what is not a number is as far off as can be)
  const apart = (x: number, y: number) => (Number.isFinite(x) && Number.isFinite(y) ? Math.abs(x - y) : Infinity)
  for (let i = 0; i < piece.given.length; i++) {
    const [a, b] = piece.given[i]!.map((four) => [...Float32Array.from(four)] as Four)
    const says = piece.code(a!, b!)
    for (const [k, all] of told.entries()) {
      const [g, n] = [glsl[i * 4 + k]!, nodes[i * 4 + k]!]
      if (!says) {
        all.beyond = Math.max(all.beyond, apart(g, n))
        continue
      }
      all.between = Math.max(all.between, apart(g, n))
      const off = [apart(g, says[k]!), apart(n, says[k]!)]
      all.asked++
      all.glsl = Math.max(all.glsl, off[0]!)
      all.nodes = Math.max(all.nodes, off[1]!)
      for (const s of [0, 1]) if (off[s]! > near[k]!) all.strays[s]!++
      least[k] = Math.min(least[k]!, says[k]!)
      most[k] = Math.max(most[k]!, says[k]!)
    }
  }
  return told.map((all, k) => ({ ...all, strays: all.strays.map((n) => n / all.asked), range: most[k]! - least[k]! }))
}

Object.assign(globalThis, { numbers })
