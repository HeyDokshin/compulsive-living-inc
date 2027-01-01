import {
  bool,
  Break,
  cameraViewMatrix,
  clamp,
  dot,
  exp,
  float,
  floor,
  fract,
  fwidth,
  If,
  length,
  Loop,
  max,
  min,
  mix,
  positionViewDirection,
  smoothstep,
  sqrt,
  step,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import type { Node } from 'three/webgpu'
import { ZERO, type Level } from '../ground/kinds'
import { CLUMPS, GONE_LINE, GONE_SOFT, PRINTED, RIM, SIGHT, TIGHT } from '../ground/snow'
import type { SceneUniforms } from '../SceneUniforms'
import { fieldsAny } from './fields'
import { tNoise, tNoiseGrad, vHash } from './noise'
import { snowPrint, snowPrintSlope } from './prints'
import { snowDriftsD, snowGoneSoftD, snowLine, snowTop, snowTrod } from './snowCover'
import { floatOf, numbersOf } from './uniforms'

/**
 * The snow on the ground as nodes: line for line as in ground/snow.ts, for the ground's material. To be asked for inside its
 * `Fn`, in the order of terrainMaterial.ts: `groundSnowLie`, the materials, the shore, puddles and rime (groundWet.ts), `groundSnow`.
 */
type F = Node<'float'>
type V2 = Node<'vec2'>
type V3 = Node<'vec3'>

/** A spot of ground, as all these pieces know it. What is worked out for it stands in variables made before any branch. */
export interface Spot {
  uniforms: SceneUniforms
  /** What of the weather the shader knows: the rest is left out of it (ground/kinds.ts). */
  level: Level
  /** Where it is in the world, before the world bends (`vWPos`). */
  at: V3
  /** The ground's own normal in the world, of length 1 (`vWNormal`). */
  normal: V3
  /** How deep it lies under water, how near the water is (`vWet`); null: plain land, no water about. */
  wet: V2 | null
  /** On a bank (above 0), and how far down it (above 1: blocks; `vBank`); null: plain land. */
  bank: F | null
}
/** A material's picture at a spot: over the ground's own colour, how high it stands (0…1), which way it leans (world), how open it is (`Ground`). */
export interface Look {
  col: V3
  h: F
  bump: V3
  ao: F
}
/** What is drawn there so far: its colour, the height of its material (`groundRelief`), which way that leans (`groundBump`). */
export interface Drawn {
  color: V3
  relief: F
  bump: V3
}

/** The numbers of the weather, those the shader's level does not know 0 for good, and so what hangs on them is left out. */
export function weatherOf({ uniforms: { snow, waterLight, puddle }, level }: Spot) {
  const known = (name: string, shared: { value: number }): F => (ZERO[level]!.includes(name) ? float(0) : floatOf(shared))
  return {
    snow: known('uSnow', snow.uSnow),
    ice: known('uIce', waterLight.uIce),
    wetness: known('uWetness', puddle.uWetness),
    wetOpen: known('uWetOpen', puddle.uWetOpen),
    wetShade: known('uWetShade', puddle.uWetShade),
    rain: known('uRain', waterLight.uRain),
  }
}
export const knowsSnow = (level: Level): boolean => !ZERO[level]!.includes('uSnow')

export interface SnowLie {
  /** How far inside its edge a point is (blocks), and which way that grows (x, z). */
  lie: V3
  /** Half a pixel's size (blocks; 0 where no snow can lie). */
  px: F
  /** How far its edge breaks up. */
  clumps: F
  /** Nothing of the ground shows through: what lies under it need not be worked out. */
  covered: Node<'bool'>
}

/** Where the noise is asked how long the caps over a bank are. */
const capsAt = (xz: V2): [V2, V2] => [xz.mul(1.25).add(5), xz.mul(2.9).add(9)]
/** How far inside the edge of the snow a spot of a bank is, where it hangs in caps over that edge (`snowCapped` in ground/decls.ts). Asked for inside a branch. */
function snowCapped(inside: F, down: F, lumps: [F, F], cap: { x: F; y: F }) {
  const long = (v: F) => sqrt(v.mul(v).add(0.012)).toVar()
  const longs: [F, F] = [long(lumps[0]), long(lumps[1])]
  const ends = clamp(inside.div(max(cap.x, 0.01)), 0, 1).toVar()
  ends.mulAssign(ends.negate().add(2))
  const hang = cap.x
    .add(cap.y.mul(longs[0].mul(0.95).add(longs[1].mul(0.5))))
    .mul(ends)
    .sub(down)
    .toVar()
  // (the nearer edge of the two, one running softly into the other)
  const soft = smoothstep(0, 0.3, down).mul(0.34).add(0.02).toVar()
  const k = clamp(inside.sub(hang).div(soft).add(0.5), 0, 1).toVar()
  return { inside: mix(inside, hang, k).sub(soft.mul(0.5).mul(k).mul(k.oneMinus())), longs, ends, k }
}

/** Where the snow lies, before all the rest of the ground (`GROUND_SNOW_LIE`). */
export function groundSnowLie(spot: Spot): SnowLie {
  const { uniforms, level, at, normal, wet, bank } = spot
  if (!knowsSnow(level)) return { lie: vec3(0), px: float(0), clumps: float(0), covered: bool(false) }
  const { terrain, noise, fields, prints } = uniforms
  const [snow, edge] = [floatOf(uniforms.snow.uSnow), floatOf(uniforms.snow.uSnowEdge)]
  const n = (p: V2) => tNoise(noise.uNoise, p)
  const lie = vec3(0).toVar()
  const clumps = float(0).toVar()
  const covered = bool(false).toVar()
  // (asked of every pixel, before any branch: its neighbours may go another way)
  const across = max(length(fwidth(at)).mul(0.5), 1e-4).toVar()
  const px = float(0).toVar()
  const xz = at.xz.toVar()
  const dry = snow.greaterThan(0)
  If(wet ? dry.and(wet.x.lessThan(0.02)) : dry, () => {
    px.assign(across)
    // how far the drift stands over its line, and which way it grows
    lie.assign(snowDriftsD(xz))
    lie.x.subAssign(snowLine(uniforms))
    // cleared off (shovelled): it ends as thinly as a drift does by itself, along a line that wanders, not cut with a knife
    If(fieldsAny(numbersOf(fields.uFieldsClear)), () => {
      const lean = bank ? min(0.42, max(0, bank.sub(1)).mul(floatOf(terrain.uBankLean))) : float(0)
      const gone = snowGoneSoftD(uniforms, snowTop(xz, normal, lean).toVar()).toVar()
      const wanders = n(xz.mul(1.7).add(6))
        .sub(0.5)
        .mul(0.2)
        .add(n(xz.mul(5.3).add(2)).sub(0.5).mul(0.12))
      gone.x.addAssign(wanders.mul(smoothstep(0.02, 0.2, gone.x)))
      const left = float(GONE_LINE).sub(gone.x).div(GONE_SOFT).mul(edge).toVar()
      If(left.lessThan(lie.x), () => void lie.assign(vec3(left, gone.yz.mul(edge.negate().div(GONE_SOFT)))))
    })
    // trodden: thin on a trail, its earth and stones stand out of it
    const trodden = snowTrod(uniforms, xz).toVar()
    If(trodden.lessThan(min(edge, lie.x)), () => void lie.assign(vec3(trodden, lie.yz.mul(0.3))))
    if (wet) {
      // by the water the drifts run out, a ragged line: it ends there as it does anywhere
      const shoreAt = wet.y.add(n(xz.mul(1.1).add(17)).sub(0.5).mul(0.16)).add(n(xz.mul(3.7)).sub(0.5).mul(0.06))
      lie.x.assign(mix(lie.x, min(lie.x, -0.25), smoothstep(0.07, 0.3, shoreAt).mul(smoothstep(0, 0.04, wet.y))))
    }
    // in blocks from its edge; that edge goes in soft clumps
    lie.mulAssign(clamp(edge.div(max(length(lie.yz), 1e-4)), 0.25, 0.9).div(edge))
    clumps.assign(smoothstep(0.15, CLUMPS, lie.x.abs()).oneMinus().mul(floatOf(terrain.uSnowBreak)))
    const deep = lie.x.greaterThan(CLUMPS).toVar()
    If(clumps.greaterThan(0), () => {
      const big = tNoiseGrad(noise.uNoise, xz.mul(2.3).add(4)).toVar()
      const small = tNoiseGrad(noise.uNoise, xz.mul(6.7)).toVar()
      lie.x.addAssign(big.x.sub(0.5).mul(0.34).add(small.x.sub(0.5).mul(0.12)).mul(clumps))
      lie.yz.addAssign(big.yz.mul(0.78).add(small.yz.mul(0.8)).mul(clumps))
    })
    const past = numbersOf(terrain.uSnowLip).x.add(0.02).add(px.mul(2)).toVar()
    // how far inside its edge a point of a bank is, under the caps that hang there (as in `groundSnow`)
    const inner = lie.x.toVar()
    if (bank)
      If(bank.greaterThan(0.5).and(inner.greaterThan(past)), () => {
        const [a, b] = capsAt(xz)
        const lump = (p: V2) => n(p).mul(2).sub(1)
        inner.assign(snowCapped(inner, bank.sub(1).toVar(), [lump(a), lump(b)], numbersOf(terrain.uSnowCap)).inside)
      })
    // (where there is little snow a print goes through to the ground, but for its thickest; through its thin rim it does
    // at any time, but where there is none the rim hides the ground as well, from a pixel inside its edge)
    const inRim = inner.greaterThan(px.add(RIM))
    const rim = (bank ? inRim.and(bank.lessThanEqual(0)) : inRim).toVar()
    If(rim.and(inner.lessThanEqual(past)).and(numbersOf(prints.uPrintsAt).z.greaterThan(0)), () => {
      rim.assign(snowPrint(prints, xz).y.lessThanEqual(PRINTED))
    })
    const enough = floatOf(terrain.uCrustSlot)
      .greaterThan(-0.5)
      .and(deep.or(snow.greaterThan(TIGHT)))
    covered.assign(enough.and(inner.greaterThan(past).or(rim)))
  })
  return { lie, px, clumps, covered }
}

/** The slope of the wind-blown ripples and drifts on the snow (`snowWavesGrad` of ground/decls.ts). */
function snowWavesGrad({ uNoise }: SceneUniforms['noise'], p: V2): V2 {
  const w = vec2(p.x.mul(0.8).add(p.y.mul(0.6)), p.y.mul(0.8).sub(p.x.mul(0.6))).toVar()
  const gw = tNoiseGrad(uNoise, w.mul(0.42).add(2))
    .yz.mul(0.85 * 0.42)
    .add(tNoiseGrad(uNoise, w.mul(3.3)).yz.mul(0.05 * 3.3))
    .toVar()
  const along = vec2(0.8, 1.15)
  const gp = tNoiseGrad(uNoise, p.mul(along).add(7)).yz.mul(along).mul(0.28)
  return vec2(gw.x.mul(0.8).sub(gw.y.mul(0.6)), gw.x.mul(0.6).add(gw.y.mul(0.8))).add(gp)
}

/** What the snow is laid on, and what it is made of. */
export interface UnderSnow extends Drawn {
  /** Which way the sun is (world, of length 1); straight up where there is none. */
  sun: V3
  /** Its wind-packed crust (the material of `uCrustSlot`), seen from three sides on a bank and from above elsewhere. Asked for inside a branch. */
  crust(): Look
  /** What of the wet it takes away (groundWet.ts). */
  puddle: F
  damp: F
}
export interface Snowed {
  color: V3
  bump: V3
  puddle: F
  damp: F
  /** How much of the spot is snow (0…1). */
  factor: F
  /** How its height runs over the ground (world). */
  slope: V3
  /** How open the spot is, and how much of the sun the snow itself keeps off it. */
  open: F
  dark: F
}

/** Lying snow, by one height per pixel (`GROUND_SNOW`). */
export function groundSnow(spot: Spot, { lie, px, clumps, covered }: SnowLie, under: UnderSnow): Snowed {
  const { uniforms, level, at, normal, wet, bank } = spot
  if (!knowsSnow(level)) {
    const { color, bump, puddle, damp } = under
    return { color, bump, puddle, damp, factor: float(0), slope: vec3(0), open: float(1), dark: float(0) }
  }
  const { terrain, noise, prints } = uniforms
  const snow = floatOf(uniforms.snow.uSnow)
  const [color, bump, puddle, damp] = [under.color.toVar(), under.bump.toVar(), under.puddle.toVar(), under.damp.toVar()]
  const ground = under.relief.toVar()
  const factor = float(0).toVar()
  const slope = vec3(0).toVar()
  const open = float(1).toVar()
  const dark = float(0).toVar()
  const sun = under.sun.toVar()
  const eye = positionViewDirection.toVar()
  const xz = at.xz.toVar()
  const dry = snow.greaterThan(0)
  If(wet ? dry.and(wet.x.lessThan(0.02)) : dry, () => {
    // (a blade or two stands out of its edge)
    const inside = lie.x.add(covered.select(float(0), ground.negate().add(0.45).mul(0.012).mul(clumps))).toVar()
    const inward = vec3(lie.y, 0, lie.z).toVar()
    const onBank = bank ? min(bank, 1).toVar() : null
    const down = bank ? bank.sub(1).toVar() : null
    // over the edge of a bank it hangs in thick caps, round below, no two of one length, shorter towards where it ends
    if (onBank && down)
      If(onBank.greaterThan(0.5), () => {
        const cap = numbersOf(terrain.uSnowCap)
        const lump = (p: V2) =>
          tNoiseGrad(noise.uNoise, p)
            .mul(2)
            .sub(vec3(1, 0, 0))
            .toVar()
        const [atA, atB] = capsAt(xz)
        const [a, b] = [lump(atA), lump(atB)]
        const { inside: under, longs, ends, k } = snowCapped(inside, down, [a.x, b.x], cap)
        inside.assign(under)
        const round = a.yz
          .mul(a.x.div(longs[0]).mul(1.19))
          .add(b.yz.mul(b.x.div(longs[1]).mul(1.45)))
          .mul(cap.y)
          .mul(ends)
          .toVar()
        inward.assign(mix(inward, vec3(round.x, 1, round.y), k))
      })
    const s = smoothstep(px.negate(), px, inside).toVar()
    // its lip: a quarter round, flattening out over its width
    const lip = numbersOf(terrain.uSnowLip)
    const t = clamp(inside.div(lip.x), 0, 1).oneMinus().toVar()
    const full = min(1, snow.mul(1.8)).toVar()
    const high = lip.y.mul(full).toVar()
    const lipAt = high.mul(sqrt(max(0, t.mul(t).oneMinus()))).toVar()
    const rises = high
      .div(lip.x)
      .mul(t)
      .div(sqrt(max(t.mul(t).oneMinus(), 0.1)))
      .toVar()
    // (a cap swells over its whole length)
    if (onBank && down)
      rises.addAssign(
        onBank
          .mul(smoothstep(0, 0.3, down))
          .mul(0.45)
          .mul(exp(max(inside, 0).mul(-3.5))),
      )
    slope.assign(inward.mul(rises).mul(min(1, lip.x.div(px.mul(3)))))
    // where it turns down to its edge it sees less of the sky
    open.assign(t.mul(t).mul(0.45).oneMinus())
    If(s.lessThan(1), () => {
      // under its edge: a contact shade, and the shadow the lip throws away from the sun
      const shade = floatOf(terrain.uSnowRimShadow)
        .mul(exp(min(inside, 0).div(floatOf(terrain.uSnowRim).mul(0.5))))
        .mul(full)
      open.assign(mix(shade.oneMinus(), open, s))
      const rise = dot(normal, sun).toVar()
      const reach = high
        .mul(dot(inward, sun.sub(normal.mul(rise))))
        .div(max(rise, 0.12))
        .toVar()
      dark.assign(
        s
          .oneMinus()
          .mul(smoothstep(0, px.add(0.05), min(reach, 0.5).add(inside)))
          .mul(smoothstep(0, 0.03, reach)),
      )
    })
    // how thick it is, in the rim and further in
    const thick = smoothstep(0, lip.x.mul(2), inside).toVar()
    const packed = float(0).toVar()
    const pit = float(0).toVar()
    const { x: px0, y: pz0, z: span } = numbersOf(prints.uPrintsAt)
    const flat = span.greaterThan(0).and(s.greaterThan(0))
    If(onBank ? flat.and(onBank.lessThan(0.5)) : flat, () => {
      const print = (p: V2) => snowPrint(prints, p)
      const off = xz.sub(vec2(px0, pz0)).sub(span.mul(0.5)).abs().toVar()
      const seen = smoothstep(0, 0.5, span.mul(0.5).sub(max(off.x, off.y))).toVar()
      const here = vec2(0).toVar()
      If(seen.greaterThan(0), () => void here.assign(print(xz)))
      If(here.y.greaterThan(PRINTED), () => {
        // prints: what lies under the line of sight, down in them
        const spotAt = xz.toVar()
        const deep = floatOf(prints.uPrintsDeep)
        If(deep.greaterThan(0.5), () => {
          const to = vec4(eye, 0).mul(cameraViewMatrix).xyz.toVar()
          const slant = to.xz.div(max(to.y, 0.3)).toVar()
          const ray = float(SIGHT.high).toVar()
          const over = vec2(ray, 1).toVar()
          const below = vec2(ray, ray.sub(print(xz.add(slant.mul(ray))).x)).toVar()
          Loop(SIGHT.steps, () => {
            If(below.y.lessThanEqual(0), () => void Break())
            over.assign(below)
            ray.subAssign(SIGHT.step)
            below.assign(vec2(ray, ray.sub(print(xz.add(slant.mul(ray))).x)))
          })
          // (between the last step over the snow and the first one under it: where a line between them meets it, twice)
          Loop(2, () => {
            ray.assign(mix(over.x, below.x, clamp(over.y.div(max(over.y.sub(below.y), 1e-5)), 0, 1)))
            const left = ray.sub(print(xz.add(slant.mul(ray))).x).toVar()
            If(left.greaterThan(0), () => void over.assign(vec2(ray, left))).Else(() => void below.assign(vec2(ray, left)))
          })
          spotAt.assign(xz.add(slant.mul(ray)))
          here.assign(print(spotAt))
          // the shade of their walls
          const run = max(length(sun.xz), 1e-3).toVar()
          const way = sun.xz.div(run).toVar()
          const climb = max(sun.y, 0.05).div(run).toVar()
          const shade = float(0).toVar()
          Loop(4, ({ i }) => {
            const nth = float(i as Node<'int'>)
              .add(1)
              .toVar()
            const far = nth.mul(nth).mul(0.012).add(0.012).toVar()
            shade.assign(
              max(
                shade,
                print(spotAt.add(way.mul(far)))
                  .x.sub(here.x)
                  .sub(far.mul(climb)),
              ),
            )
          })
          dark.assign(max(dark, smoothstep(0.004, 0.026, shade).mul(seen).mul(s)))
        })
        const leans = snowPrintSlope(prints, spotAt).toVar()
        slope.addAssign(vec3(leans.x, 0, leans.y).mul(seen))
        packed.assign(here.y.mul(seen))
        // (without walls to see and shade in it, a dark bottom reads as a grey stone)
        pit.assign(
          clamp(here.x.negate().div(0.08), 0, 1)
            .mul(seen)
            .mul(mix(0.6, 1, deep)),
        )
        open.mulAssign(pit.mul(0.4).oneMinus())
        // through the thin snow of a rim it goes down to the ground
        s.mulAssign(smoothstep(-0.012, 0.006, lipAt.add(max(inside.sub(lip.x), 0).mul(0.3)).add(here.x.mul(seen))))
      })
    })
    // down a bank its grain and waves run on over it, not drawn out from above
    const aside = length(normal.xz).toVar()
    const outward = normal.xz.div(max(aside, 1e-3)).toVar()
    const lay = (onBank && down ? xz.add(outward.mul(onBank.mul(max(down, 0)))) : xz).toVar()
    // white, a little cooler in its thin rim, in the hollows of its drifts and where it is pressed
    const grain = tNoise(noise.uNoise, lay.mul(7.5)).mul(0.04).add(0.96)
    const swell = tNoiseGrad(noise.uNoise, lay.mul(0.7))
      .mul(vec3(0.6, 0.42, 0.42))
      .add(tNoiseGrad(noise.uNoise, lay.mul(1.9).add(3)).mul(vec3(0.4, 0.76, 0.76)))
      .toVar()
    const white = numbersOf(terrain.uSnowColor)
      .xyz.mul(grain)
      .mul(mix(vec3(0.9, 0.94, 1), vec3(1), thick))
      .mul(mix(vec3(0.93, 0.955, 1), vec3(1), smoothstep(0.25, 0.7, swell.x)))
      .mul(mix(vec3(1), vec3(0.7, 0.78, 0.91), max(pit.mul(0.9), packed.mul(0.2))))
      .toVar()
    // rain turns its thin rim into grey slush
    const thin = weatherOf(spot).wetness.mul(thick.oneMinus()).toVar()
    white.assign(mix(white, vec3(0.46, 0.5, 0.55), thin.mul(0.55)))
    const relief = floatOf(terrain.uSnowRelief)
    If(relief.greaterThan(0), () => {
      // drifts and ripples for the low sun to rake over
      const waves = swell.yz.mul(0.14).mul(thick).add(snowWavesGrad(noise, lay)).mul(relief).toVar()
      if (!onBank) return void slope.addAssign(vec3(waves.x, 0, waves.y))
      const along = dot(waves, outward).mul(onBank.mul(aside)).toVar()
      const over = waves.sub(outward.mul(along)).toVar()
      slope.addAssign(vec3(over.x, along.negate(), over.y))
    })
    // fine micro-sparkles on sunlit snow, by where one looks from (none on Low)
    const glint = float(0).toVar()
    const sparkles = floatOf(terrain.uSnowGlint)
    If(sparkles.greaterThan(0), () => {
      const cell = floor(lay.mul(78)).toVar()
      // (a turn of its own: by one like its neighbours' they flash along a line of equal view, in arcs)
      const turn = fract(vHash(cell.add(41.7)).add(dot(eye, vec3(4.3, 3.1, 3.7))))
      glint.assign(
        step(0.986, vHash(cell.add(0.37)))
          .mul(smoothstep(0.3, 0.5, length(fract(lay.mul(78)).sub(0.5))).oneMinus())
          .mul(smoothstep(0.88, 1, turn))
          .mul(thick)
          .mul(packed.oneMinus()),
      )
    })
    color.assign(mix(color, min(white.mul(glint.mul(sparkles).mul(0.42).add(1)), vec3(1.32)), s))
    If(s.greaterThan(0).and(floatOf(terrain.uCrustSlot).greaterThan(-0.5)), () => {
      // its wind-packed crust: ripples and crumbs
      const crust = under.crust()
      color.mulAssign(mix(vec3(1), mix(vec3(1), crust.col, 0.5).mul(mix(1, crust.ao, 0.5)), s))
      bump.assign(mix(bump, crust.bump.mul(0.7), s))
    })
    factor.assign(s)
    puddle.mulAssign(s.oneMinus())
    damp.assign(mix(damp, thin.mul(0.6), s))
  })
  return { color, bump, puddle, damp, factor, slope, open, dark }
}
