import { cos, dFdx, dFdy, float, floor, fract, fwidth, If, length, max, min, mix, select, sign, sin, smoothstep, step, vec2, vec3 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { NEAT, PAVING_EDGE, TURF_FADE } from '../../world/land/landParams'
import { fieldsAny, fieldsOf, groundFields } from './fields'
import { groundCliff, tongue } from './groundCliff'
import { bareLook, mixLook, type GroundMaterials } from './groundMaterials'
import type { Drawn, SnowLie, Spot } from './groundSnow'
import { tNoise, tPatch, vHash } from './noise'
import { floatOf, numbersOf, vec4Of } from './uniforms'

/** What the ground is made of at a spot, as nodes: line for line as in ground/blend.ts; what has to do with banks is left out of plain land. */
type F = Node<'float'>
type V2 = Node<'vec2'>
type V3 = Node<'vec3'>

/** What the mesh tells of a spot: the two materials that meet there, the share of the second, a colour for each. */
export interface Pair {
  slots: V2
  share: F
  colors: [V3, V3]
}
export interface Blended extends Drawn {
  /** Relief that is not in the materials' pictures. */
  drawn: F
  /** How worn it is, is it a lawn, how much of it is the second material, which one it is most. */
  bare: F
  lawn: F
  second: F
  slot: F
}

/** `GROUND_BLEND` and `GROUND_CLIFF`. */
export function groundBlend({ uniforms, at, normal, bank }: Spot, { covered }: SnowLie, pair: Pair, materials: GroundMaterials): Blended {
  const { terrain, noise, fields } = uniforms
  const n = (p: V2) => tNoise(noise.uNoise, p)
  const xz = at.xz
  const slots = pair.slots.toVar()
  const laid = vec2(
    materials.told(slots.x, (s) => s.own.z),
    materials.told(slots.y, (s) => s.own.z),
  ).toVar()
  const most = max(laid.x, laid.y).toVar()
  const wild = most.oneMinus()
  const neat = step(NEAT, most).toVar()
  const wander = xz.add(at.y.mul(vec2(0.83, -0.61))).toVar()
  const edge = pair.share.toVar()
  const turfEdge = step(0.6, fract(slots.x.add(0.5)))
    .oneMinus()
    .mul(step(0.6, fract(slots.y.add(0.5))))
    .toVar()
  // (under whole snow it is left smooth: the spot beside it, which the snow ends at, takes its width from here)
  If(covered.not().and(turfEdge.greaterThan(0.5)), () => {
    const blades = n(xz.mul(21).add(at.y.mul(vec2(2.3, -1.9))))
    edge.addAssign(n(wander.mul(4.3).add(2)).sub(0.5).mul(0.12).add(blades.sub(0.5).mul(0.36)))
  }).ElseIf(covered.not(), () => {
    const ragged = n(wander.mul(2.7).add(11))
      .sub(0.5)
      .mul(0.7)
      .add(n(wander.mul(8.3).add(3)).sub(0.5).mul(0.3))
    edge.addAssign(ragged.mul(floatOf(terrain.uEdgeRagged)).mul(wild))
  })
  const follows = floatOf(terrain.uEdgeHeight)
  const edgeHeight = follows.mul(mix(mix(0.3, 1, wild), 0.2, turfEdge)).toVar()
  const edgeW = max(fwidth(edge).mul(0.75), 0.002).toVar()
  const reach = edgeHeight.mul(0.55).mul(neat.oneMinus()).add(edgeW).toVar()
  // (asked of every pixel, before any branch)
  const runs = vec2(dFdx(pair.share), dFdy(pair.share)).toVar()

  const second = float(0).toVar()
  const ground = bareLook()
  const color = pair.colors[0].toVar()
  const slot = slots.x.toVar()
  const lawn = float(0).toVar()
  const bare = float(0).toVar()
  const ofBank = bank ? float(0).toVar() : null
  // (one branch round it all: under whole snow none of it is asked)
  If(covered.not(), () => {
    // each of the two where it can be seen at all
    const [one, two] = [edge.lessThanEqual(reach.add(0.5)).toVar(), edge.greaterThanEqual(reach.negate().add(0.5)).toVar()]
    const [g1, g2] = [materials.ground(slots.x, one), materials.ground(slots.y, two)]
    If(one.and(two), () => {
      If(neat.greaterThan(0.5), () => void second.assign(smoothstep(edgeW.negate().add(0.5), edgeW.add(0.5), edge))).Else(() => {
        // whichever stands higher wins
        edge.addAssign(g2.h.sub(g1.h).mul(edgeHeight))
        second.assign(smoothstep(edgeW.negate().add(0.46), edgeW.add(0.54), edge))
      })
      mixLook(ground, g1, float(1))
      mixLook(ground, g2, second)
      // a little shade where one lies over the other
      If(neat.lessThan(0.5), () => void ground.ao.mulAssign(follows.mul(0.22).mul(second.mul(2).sub(1).abs().oneMinus()).oneMinus()))
    })
      .ElseIf(two, () => {
        second.assign(1)
        mixLook(ground, g2, float(1))
      })
      .ElseIf(one, () => mixLook(ground, g1, float(1)))

    If(neat.greaterThan(0.5).and(slots.x.notEqual(slots.y)), () => {
      // what is laid stands a little over the ground: its edge bevelled, the ground right beside it in its shade
      const paving = vec4Of(terrain.uPaving)
      const [dx, dy] = [materials.atX.xz, materials.atY.xz]
      const rise = vec2(runs.x.mul(dy.y).sub(runs.y.mul(dx.y)), runs.y.mul(dx.x).sub(runs.x.mul(dy.x)))
        .mul(sign(dx.x.mul(dy.y).sub(dx.y.mul(dy.x))))
        .toVar()
      const slope = length(rise).toVar()
      // (blocks from the edge, into the second)
      const in2 = pair.share.sub(0.5).div(PAVING_EDGE).toVar()
      const ofNeat = mix(step(NEAT, laid.x), step(NEAT, laid.y), second).toVar()
      const bevel = smoothstep(0, paving.x, in2.abs()).oneMinus().mul(ofNeat)
      If(
        slope.greaterThan(0),
        () =>
          void ground.bump.addAssign(
            vec3(rise.x, 0, rise.y)
              .div(slope)
              .mul(bevel.mul(paving.y).mul(second.mul(-2).add(1))),
          ),
      )
      const by = max(0, in2.abs().div(paving.w).oneMinus()).toVar()
      ground.ao.mulAssign(paving.z.mul(by).mul(by).mul(ofNeat.oneMinus()).oneMinus())
    })

    color.assign(mix(pair.colors[0], pair.colors[1], second).mul(ground.col))
    slot.assign(select(second.greaterThan(0.5), slots.y, slots.x) as unknown as F)
    lawn.assign(materials.told(slot, (s) => s.takes.y))
    const macro = floatOf(terrain.uMacro)
    If(macro.greaterThan(0), () => {
      // broad stretches: damp and deep here, sunburnt and pale there
      const wide = tPatch(noise.uNoise, xz.mul(0.037).add(3.7).toVar())
        .mul(0.65)
        .add(n(xz.mul(0.16).add(8)).mul(0.35))
      const tone = mix(vec3(0.83, 0.9, 0.9), vec3(1.13, 1.05, 0.88), smoothstep(0.25, 0.75, wide))
      color.mulAssign(mix(vec3(1), tone, macro.mul(mix(0.45, 1, lawn))))
    })
    const paint = numbersOf(fields.uFieldsPaint)
    If(fieldsAny(paint).and(materials.told(slot, (s) => s.takes.x).greaterThan(0.5)), () => {
      // the layer drawn as a block (worn ground: trails where people walk), its edge ragged, grass tongues left in the middle
      const worn = fieldsOf(groundFields(fields, xz), paint)
      const trail = worn
        .add(n(xz.mul(1.3).add(2.7)).sub(0.5).mul(0.42))
        .add(n(xz.mul(4.7)).sub(0.5).mul(0.24))
        .toVar()
      If(trail.greaterThan(0.28), () => {
        const dirt = materials.of(floatOf(terrain.uWearSlot))
        // the earth shows between the blades first, the last of them stand up out of it
        trail.addAssign(dirt.h.sub(ground.h).mul(follows).mul(0.75))
        const once = select(slots.x.equal(slots.y), step(pair.share, 0.5), float(1)) as unknown as F
        const k = smoothstep(0.44, 0.54, trail).mul(once).toVar()
        const level = () => void k.mulAssign(smoothstep(0.55, 0.85, normal.y))
        if (!bank) level()
        else
          If(bank.greaterThan(0), () => {
            // over the edge of a bank it crumbles away between the blades, the turf's own edge hanging out under it
            const down = bank.sub(1)
            const spill = numbersOf(terrain.uSoilSpill)
            const hang = spill.x.add(spill.y.mul(tongue(noise, xz.add(31)))).toVar()
            If(turfEdge.greaterThan(0.5), () => void hang.assign(min(hang, down.add(pair.share.negate().add(0.5).mul(TURF_FADE)).sub(0.1))))
            const crumbs = n(xz.mul(15).add(at.y.mul(vec2(4.3, -3.7))))
              .sub(0.5)
              .mul(0.16)
              .add(ground.h.sub(0.5).mul(0.2))
            // (a line a pixel wide)
            const left = hang.sub(down).sub(crumbs).toVar()
            const w = max(fwidth(left).mul(0.75), 1e-4).toVar()
            k.mulAssign(smoothstep(w.negate(), w, left))
          }).Else(level)
        // the grass at the trail's rim is trodden darker
        color.mulAssign(smoothstep(0.3, 0.44, trail).mul(k.oneMinus()).mul(0.18).oneMinus())
        const earth = numbersOf(terrain.uWearColor)
          .xyz.mul(n(xz.mul(0.7)).mul(0.2).add(0.9))
          .mul(dirt.col)
        color.assign(mix(color, earth, k))
        mixLook(ground, dirt, k)
        ground.ao.mulAssign(
          k
            .mul(0.35)
            .mul(smoothstep(0.54, 0.66, trail).oneMinus())
            .oneMinus(),
        )
        bare.assign(k)
      })
    })
    if (bank && ofBank) {
      const turf = materials.told(slots.x, (s) => s.takes.y)
      const px = length(materials.atX.abs().add(materials.atY.abs())).toVar()
      ofBank.assign(groundCliff(uniforms, { at, normal, bank, px, slots, second, turfEdge, edge, turf, lawn, wander }, color, ground))
    }
    color.mulAssign(ground.ao)
  })
  const drawn = (select(floatOf(terrain.uDetailNormalsOn).greaterThan(0.5), float(0), ground.h) as unknown as F).toVar()
  if (ofBank) drawn.addAssign(ofBank)
  return { color, relief: ground.h, bump: ground.bump, drawn, bare, lawn, second, slot }
}

/** Fallen leaves or petals (`GROUND_LITTER`): they change `to` in place. */
export function groundLitter({ uniforms, at, normal }: Spot, { covered }: SnowLie, to: Blended, materials: GroundMaterials): void {
  const { terrain, noise, fields } = uniforms
  const n = (p: V2) => tNoise(noise.uNoise, p)
  const litter = floatOf(terrain.uLitter)
  const xz = at.xz
  const { color, bump } = to
  If(litter.greaterThan(0).and(covered.not()).and(to.lawn.greaterThan(0.5)), () => {
    const up = smoothstep(0.58, 0.86, normal.y).toVar()
    const cluster = tPatch(noise.uNoise, xz.mul(0.22).add(9.1).toVar()).toVar()
    const lp = xz
      .mul(4.2)
      .add(vec2(n(xz.mul(1.7)), n(xz.mul(1.7).add(4.3))).mul(0.55))
      .toVar()
    const lc = floor(lp).toVar()
    const lf = fract(lp).sub(0.5)
    const own = (k: number) => vHash(lc.add(k))
    const off = vec2(own(7.1), own(13.7)).sub(0.5).mul(0.45)
    const px = length(materials.atX.xz.abs().add(materials.atY.xz.abs()))
    const la = own(23.9).mul(6.2831).toVar()
    const [c, s] = [cos(la).toVar(), sin(la).toVar()]
    const from = lf.sub(off).toVar()
    const lr = vec2(from.x.mul(c).add(from.y.mul(s)), from.y.mul(c).sub(from.x.mul(s)))
    // blown against what stands in the way: drifts, thick at the foot, where the leaves lie bigger
    const gathers = numbersOf(fields.uFieldsLitter)
    const drift = float(0).toVar()
    If(fieldsAny(gathers), () => void drift.assign(fieldsOf(groundFields(fields, xz), gathers)))
    drift.assign(smoothstep(0.05, 0.9, drift.add(n(xz.mul(2.3).add(3.1)).sub(0.5).mul(0.25))))
    const share = cluster.mul(cluster).mul(0.34).add(0.08).add(drift.mul(1.4))
    const chance = step(litter.mul(share).oneMinus(), own(2.3))
    If(up.mul(chance).greaterThan(0), () => {
      // pointed at the tip, broad towards the stalk; no two of one length
      const long = drift.mul(0.2).add(0.2).mul(own(31.7).mul(0.4).add(0.8)).toVar()
      const q = lr.div(long).toVar()
      const soft = max(0.05, px.mul(4.2).div(long)).toVar()
      const girth = drift.mul(0.12).add(0.5).toVar()
      const broad = girth.mul(q.x.mul(q.x).oneMinus()).mul(q.x.mul(0.35).oneMinus())
      const l = up
        .mul(smoothstep(0, soft, broad.sub(q.y.abs())))
        .mul(step(q.x.abs(), 1))
        .toVar()
      // it lies over the grass: a little shade beside it
      const below = q.sub(vec2(0.12, 0.16)).toVar()
      const under = up.mul(smoothstep(0, 0.3, girth.mul(below.x.mul(below.x).oneMinus()).sub(below.y.abs()))).mul(step(below.x.abs(), 1))
      color.mulAssign(under.mul(0.3).mul(l.oneMinus()).oneMinus())
      // two halves folded along the vein, the rim curling up
      const vein = smoothstep(0, soft.add(0.07), q.y.abs()).oneMinus()
      const leaf = mix(numbersOf(terrain.uLitterA).xyz, numbersOf(terrain.uLitterB).xyz, own(19.4))
        .mul(own(29.1).mul(0.25).add(0.85))
        .mul(q.x.mul(0.1).add(1))
        .mul(vein.mul(0.16).oneMinus())
        .mul(select(q.y.greaterThan(0), float(1.06), float(0.94)) as unknown as F)
      color.assign(mix(color, leaf, l.mul(0.92)))
      const fold = vec2(s, c).mul(q.y.mul(1.6).clamp(-0.6, 0.6))
      bump.assign(mix(bump, vec3(fold.x.negate(), 0, fold.y.negate()), l))
    })
  })
}
