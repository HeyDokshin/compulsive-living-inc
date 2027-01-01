import { abs, clamp, exp, float, floor, fract, If, length, max, min, mix, pow, sin, smoothstep, step, vec2, vec3 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { ZERO, type Level } from '../ground/kinds'
import { fieldsAny, fieldsOf, groundFields } from './fields'
import { weatherOf, type Drawn, type Look, type SnowLie, type Spot } from './groundSnow'
import { tNoise, tPatch, vHash } from './noise'
import { volumeOf } from './pictures'
import { puddleField, puddleLine, puddleMask } from './puddles'
import { floatOf, numbersOf, vec2Of, vec3Of } from './uniforms'
import { islandWater, seaSurf, shoreInfo, shoreMemory, waterUV } from './waterField'
import { caustic, causticSun, causticUV, swellPhase } from './waterLight'

/** The wet of the ground as nodes: line for line as in ground/wet.ts, for the ground's material (see groundSnow.ts). */
type F = Node<'float'>
type V2 = Node<'vec2'>
type V3 = Node<'vec3'>

/** The ground by and under the water (`GROUND_SHORE`): its colour, and how damp the water leaves it (0…1). */
export function groundShore(spot: Spot, { covered }: SnowLie, before: V3): { color: V3; damp: F } {
  const { uniforms, at, normal, wet } = spot
  if (!wet) return { color: before, damp: float(0) }
  const { terrain, waterField, waterLight, noise, style } = uniforms
  const { snow, ice } = weatherOf(spot)
  const color = before.toVar()
  const damp = float(0).toVar()
  const depth = wet.x.toVar()
  const winter = snow.oneMinus().mul(ice.oneMinus()).toVar()
  const dark = floatOf(terrain.uWetDark)
  If(covered.not().and(wet.y.greaterThan(0)).and(dark.greaterThan(0)), () => {
    const near = smoothstep(0.015, 0.3, wet.y)
    const soaked = float(0).toVar()
    const wetK = wet.y.mul(smoothstep(0, 0.1, depth).oneMinus()).toVar()
    const uv = waterUV(waterField, at.xz).toVar()
    const info = shoreInfo(waterField, uv)
    const known = islandWater(waterField, uv).and(floatOf(waterField.uHasShore).greaterThan(0.5))
    If(known.and(info.y.greaterThan(0.01)).and(info.x.greaterThan(0)), () => {
      const h = at.y.sub(info.x).toVar()
      // height and kind come from the same field as the water: a neighbouring pool at another level does not soak dry terraces
      const same = smoothstep(0.12, 0.48, abs(h.negate().sub(depth)))
        .oneMinus()
        .toVar()
      If(h.greaterThan(-0.06).and(h.lessThan(0.35)).and(depth.lessThanEqual(0.08)), () => {
        const up = smoothstep(0.12, 0.75, normal.y)
        const memory = shoreMemory(uniforms, swellPhase(waterLight, at.xz).toVar(), info.y, h)
        wetK.assign(
          max(
            wetK.mul(0.14),
            near
              .mul(same)
              .mul(memory)
              .mul(mix(0.28, 1, up)),
          ),
        )
        // still water soaks a rim over itself for good, uneven as the ground drinks it
        // (half of what lies round the edge is water, a third less a block off it)
        const rim = vec2Of(terrain.uWetRim)
          .x.mul(tNoise(noise.uNoise, at.xz.mul(3.1)).add(0.5))
          .toVar()
        soaked.assign(
          seaSurf(info.y)
            .oneMinus()
            .mul(same)
            .mul(smoothstep(-0.06, 0, h))
            .mul(smoothstep(rim.mul(0.3), rim.add(0.001), float(0.5).sub(wet.y).mul(3)).oneMinus()),
        )
      }).ElseIf(depth.lessThanEqual(0), () => void wetK.mulAssign(0.14))
    })
    wetK.mulAssign(winter)
    If(depth.lessThanEqual(0), () => void damp.assign(wetK))
    color.assign(mix(color, min(color.mul(color).mul(1.6), color), wetK.mul(dark).clamp()))
    color.mulAssign(vec2Of(terrain.uWetRim).y.mul(soaked).mul(winter).oneMinus())
  })
  If(covered.not().and(depth.greaterThan(0)), () => {
    // under water: the water absorbs the red first, so the bed turns turquoise the deeper it lies
    const passes = clamp(numbersOf(terrain.uWaterShallow).xyz.mul(1.25), 0.02, 1)
    color.mulAssign(pow(passes, vec3(min(depth, 3).mul(floatOf(terrain.uBedTint)).mul(floatOf(terrain.uWaterCapture).oneMinus()))))
    const sun = causticSun(waterLight).toVar()
    If(sun.greaterThan(0), () => {
      // moving caustics light the shallow bed, fading with depth
      const lines = caustic(noise, causticUV(waterLight, at.xz).toVar(), floatOf(style.uTime))
        .mul(smoothstep(0, 0.5, depth))
        .mul(exp(depth.negate().mul(floatOf(waterLight.uCausticFade))))
        .mul(smoothstep(0.2, 0.8, normal.y))
      color.mulAssign(lines.mul(sun).mul(2.2).add(1))
    })
  })
  return { color, damp }
}

/** What the rain falls on. */
export interface UnderRain extends Drawn {
  /** Relief that is not in the materials' pictures (`drawnRelief`). */
  drawn: F
  /** How damp the shore has left it. */
  damp: F
  /** How much of the rain the ground drinks (`soakOf` of its two materials), how far it is worn bare, and whether it is a lawn (0…1 each). */
  soak: F
  bare: F
  lawn: F
  /** The mud in and round puddles (the material of `uMudSlot`), seen from above. Asked for inside a branch. */
  mud(): Look
}
export interface Rained extends Drawn {
  drawn: F
  /** How much of the spot is standing water, how damp the rest is (0…1). */
  puddle: F
  damp: F
  /** How the drops' rings tilt that water (x, z). */
  ripple: V2
}

/** Water on the ground and lamps come together in the levels (ground/kinds.ts). */
export const knowsWet = (level: Level): boolean => !ZERO[level]!.includes('uWetness')
/** Rain on the land: soaked ground, mud, and puddles in its hollows (`GROUND_PUDDLES`). */
export function groundPuddles(spot: Spot, { covered }: SnowLie, under: UnderRain): Rained {
  const { uniforms, level, at, normal, wet, bank } = spot
  if (!knowsWet(level)) {
    const { color, relief, bump, drawn, damp } = under
    return { color, relief, bump, drawn, damp, puddle: float(0), ripple: vec2(0) }
  }
  const { terrain, puddle: rain, gi, fields, weather, noise, style } = uniforms
  const { snow, wetness, wetOpen, wetShade, rain: falls } = weatherOf(spot)
  const n = (p: V2) => tNoise(noise.uNoise, p)
  const [color, relief, bump] = [under.color.toVar(), under.relief.toVar(), under.bump.toVar()]
  const [drawn, damp, drinks] = [under.drawn.toVar(), under.damp.toVar(), under.soak.toVar()]
  const [bare, lawn] = [under.bare.toVar(), under.lawn.toVar()]
  const puddle = float(0).toVar()
  const ripple = vec2(0).toVar()
  const xz = at.xz.toVar()
  const rained = covered.not().and(max(wetness, wetShade).greaterThan(0))
  If(wet ? rained.and(wet.x.lessThanEqual(0)) : rained, () => {
    const wy = normal.y
    const flatUp = smoothstep(0.2, 0.7, wy).toVar()
    // which wetness this spot has: sand that drinks the rain dries first, what the sky can't see dries last
    // (by walls and cliffs little of the sky is seen; under crowns the map says so, its edge ragged)
    const sheltered = float(0).toVar()
    If(floatOf(gi.uGIOn).greaterThan(0.5), () => {
      const [from, to] = [numbersOf(terrain.uShelter).x, numbersOf(terrain.uShelter).y]
      const seen = volumeOf(gi.uGIA)
        .sample(
          at
            .add(vec3(0, floatOf(gi.uGIBias), 0))
            .sub(vec3Of(gi.uGIOrigin))
            .mul(vec3Of(gi.uGIScale)),
        )
        .level(0).w
      sheltered.assign(smoothstep(from, to, seen).oneMinus())
    })
    // (the map is the island's: an islet far off it has none)
    const keepsDry = numbersOf(fields.uFieldsDry)
    If(fieldsAny(keepsDry).and(floatOf(weather.uWeatherDetail).greaterThan(0.5)), () => {
      const roof = fieldsOf(groundFields(fields, xz), keepsDry).add(n(xz.mul(2.9).add(5)).sub(0.5).mul(0.3))
      sheltered.assign(max(sheltered, smoothstep(0.3, 0.62, roof)))
    })
    sheltered.mulAssign(snow.oneMinus())
    const wetHere = mix(mix(wetness, wetOpen, smoothstep(0, 0.1, drinks)), wetShade, sheltered).toVar()
    // (bare earth soaks darker than turf, and shines)
    damp.assign(max(damp, wetHere.mul(flatUp).mul(bare.mul(0.65).add(0.35))))
    // (what stays damp once the rest has dried shows the darker for it)
    const lasting = floatOf(terrain.uShelterDark)
      .mul(sheltered)
      .mul(max(0, wetShade.sub(wetness)))
    color.mulAssign(min(0.6, floatOf(terrain.uSoaked).mul(wetHere.add(lasting)).mul(flatUp).mul(bare.mul(0.5).add(0.75))).oneMinus())
    const field = puddleField(xz)
      .add(n(xz.mul(4.7)).sub(0.5).mul(0.03))
      .add(float(0.5).sub(relief).mul(0.06))
      .toVar()
    // it stands neither on a slope nor by the water, and some ground drinks it up: the hollows are
    // shallower there, so a puddle's own outline goes round them
    field.subAssign(drinks.add(smoothstep(0.9, 0.995, wy).oneMinus().mul(0.5)))
    if (wet) field.subAssign(smoothstep(0, 0.3, wet.y).mul(0.4))
    if (bank) field.subAssign(min(bank, 1))
    // ruts and footprints fill first, turf keeps its own blades dry longest
    field.addAssign(bare.mul(0.01).sub(lawn.mul(bare.oneMinus()).mul(0.04)))
    const level = smoothstep(0.8, 0.9, wy).toVar()
    const line = puddleLine(rain).toVar()
    puddle.assign(puddleMask(rain, field).mul(level))
    // mud round the rim, and under the water
    const rim = smoothstep(line.sub(0.09), line, field).mul(level).mul(wetness).toVar()
    If(rim.greaterThan(0), () => {
      const mud = under.mud()
      const h = mud.h.toVar()
      // (no part before this one changes the relief: it is still the height of the ground's own material)
      const muddy = smoothstep(0.35, 0.65, rim.mul(0.9).add(h.sub(relief).mul(0.4)))
        .mul(mix(0.75, 1, bare))
        .toVar()
      color.assign(mix(color, numbersOf(terrain.uWearColor).xyz.mul(0.42).mul(mud.col).mul(mud.ao), muddy.mul(0.85)))
      bump.assign(mix(bump, mud.bump, muddy))
      relief.assign(mix(relief, h, muddy))
      damp.assign(max(damp, muddy.mul(wetness)))
    })
    If(puddle.greaterThan(0), () => {
      // dark where it is deep: what it mirrors is added with the lights
      const deep = smoothstep(line, line.add(0.16), field)
      color.mulAssign(mix(1, mix(0.6, 0.3, deep), puddle))
      const time = floatOf(style.uTime)
      const wind = xz.mul(2.3).toVar()
      ripple.assign(
        vec2(n(wind.add(time.mul(0.35))), n(wind.add(7).sub(time.mul(0.3))))
          .sub(0.5)
          .mul(0.05),
      )
      If(falls.greaterThan(0), () => void ripple.addAssign(ring(xz, time, falls)))
      ripple.mulAssign(puddle)
      relief.assign(mix(relief, 0.5, puddle))
      drawn.mulAssign(puddle.oneMinus())
      bump.mulAssign(puddle.oneMinus())
    })
  })
  return { color, relief, bump, drawn, puddle, damp, ripple }
}

/** Drops ring in it: one ring at a time per cell, some cells resting when it rains less. */
function ring(xz: V2, time: F, falls: F): V2 {
  const q = xz.mul(2.6).toVar()
  const c = floor(q).toVar()
  const own = vHash(c.add(2.7)).toVar()
  const t = fract(time.mul(own.mul(0.6).add(0.8)).add(own.mul(17))).toVar()
  const d = fract(q)
    .sub(0.35)
    .sub(vec2(vHash(c.add(5.1)), vHash(c.add(8.3))).mul(0.3))
    .toVar()
  const l = length(d).toVar()
  // (no two drops alike: some rings go wider)
  const wave = l.sub(t.mul(mix(0.18, 0.36, vHash(c.add(21.3)))))
  return d
    .div(max(l, 1e-3))
    .mul(sin(clamp(wave.mul(34), -Math.PI, Math.PI)))
    .mul(t.oneMinus())
    .mul(t.oneMinus())
    .mul(smoothstep(0, 0.08, t))
    .mul(step(vHash(c.add(11.9)), falls.mul(0.5).add(0.35)))
    .mul(0.5)
}

/** Rime: a thin white bloom on what faces up, thicker here and there (`GROUND_FROST`). */
export function groundFrost({ uniforms, at, normal, wet }: Spot, { covered }: SnowLie, before: V3): V3 {
  const { style, terrain, noise } = uniforms
  const frost = floatOf(style.uFrost)
  const color = before.toVar()
  const bites = covered.not().and(frost.greaterThan(0))
  If(wet ? bites.and(wet.x.lessThanEqual(0)) : bites, () => {
    const thick = tPatch(noise.uNoise, at.xz.mul(0.6))
      .mul(0.35)
      .add(tNoise(noise.uNoise, at.xz.mul(11)).mul(0.2))
      .add(0.45)
    const f = frost.mul(smoothstep(0.25, 0.8, normal.y)).mul(thick)
    color.assign(mix(color, vec3(0.73, 0.85, 0.94), f.clamp().mul(floatOf(terrain.uFrostWhite))))
  })
  return color
}
