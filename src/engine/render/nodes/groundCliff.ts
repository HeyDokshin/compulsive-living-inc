import { dot, float, floor, fract, If, length, Loop, max, min, mix, select, sin, smoothstep, step, vec2, vec3 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { TURF_FADE } from '../../world/land/landParams'
import { BEDS, JOINT_FAR, STONES } from '../ground/cliff'
import type { SceneUniforms } from '../SceneUniforms'
import type { Look } from './groundSnow'
import { tNoise, tPatch, vHash } from './noise'
import { floatOf } from './uniforms'

/** The banks of terraces as nodes: line for line as in ground/cliff.ts (`GROUND_CLIFF`). */
type F = Node<'float'>
type V2 = Node<'vec2'>
type V3 = Node<'vec3'>

/** A spot of ground that may be on a bank, its two materials already met. */
export interface OnBank {
  at: V3
  normal: V3
  /** `vBank`: on a bank above 0, and above 1 how far down it (blocks). */
  bank: F
  /** How fast the spot runs over the screen. */
  px: F
  /** The slots of the two materials (their fractions tell a bare side and a cut one: `SIDE_MARK`), and the share of the second as it is drawn. */
  slots: V2
  second: F
  /** Turf over its bare side; how far into that side the spot is (the share, frayed); is there a lawn at the top, and right here. */
  turfEdge: F
  edge: F
  turf: F
  lawn: F
  /** Where the noise is asked on a wall. */
  wander: V2
}

/** What a bank makes of `color` and of the lean of `ground`, in place. Returns the relief it adds (`drawnRelief`). To be asked inside a branch. */
export function groundCliff({ terrain, noise }: SceneUniforms, spot: OnBank, color: V3, ground: Look): F {
  const { at, normal: tn, bank, px, slots, second, turfEdge, edge, turf, lawn, wander } = spot
  const n = (p: V2) => tNoise(noise.uNoise, p)
  const strata = floatOf(terrain.uStrata)
  const drawn = float(0).toVar()

  /** Beds of broken stone: each stone its own tone and roundness, dark in the joints. */
  function stones(stony: F, rock: V3, ledge: F): void {
    // (beds dip and rise, thin out and swell)
    const dips = sin(dot(at.xz, vec2(0.83, 0.47)).add(1.3))
      .mul(0.36)
      .add(sin(dot(at.xz, vec2(-0.61, 1.27)).add(4)).mul(0.2))
    const swells = n(wander.mul(1.1).add(6))
      .sub(0.5)
      .mul(0.5)
      .add(n(wander.mul(3.3)).sub(0.5).mul(0.1))
    const level = at.y.add(dips).add(swells).mul(BEDS).toVar()
    const bed = floor(level).toVar()
    const up = level.sub(bed).toVar()
    const ofBed = (k: number) => vHash(vec2(bed, k))
    // the stones of a bed: the nearest two of the points strewn over its plan
    const sp = at.xz
      .mul(STONES)
      .mul(ofBed(5).mul(0.6).add(0.75))
      .add(vec2(ofBed(1), ofBed(2)).mul(31))
      .toVar()
    // (broken aslant, no two beds one way)
    sp.addAssign(vec2(ofBed(7), ofBed(8)).sub(0.5).mul(up.sub(0.5)).mul(1.5))
    const sc = floor(sp).toVar()
    const [n1, n2] = [float(9).toVar(), float(9).toVar()]
    const [a1, a2, id, next] = [vec2(0).toVar(), vec2(0).toVar(), vec2(0).toVar(), vec2(0).toVar()]
    const three = { start: 0, end: 3 }
    Loop(three, three, ({ i: row, j: column }) => {
      const c = sc.add(vec2(float(column as Node<'int'>), float(row as Node<'int'>)).sub(1)).toVar()
      const q = c
        .add(0.04)
        .add(vec2(vHash(c.add(3.1)), vHash(c.add(8.7))).mul(0.92))
        .sub(sp)
        .toVar()
      const d = dot(q, q).toVar()
      If(d.lessThan(n1), () => {
        n2.assign(n1)
        a2.assign(a1)
        next.assign(id)
        n1.assign(d)
        a1.assign(q)
        id.assign(c)
      }).ElseIf(d.lessThan(n2), () => {
        n2.assign(d)
        a2.assign(q)
        next.assign(c)
      })
    })
    const way = a2.sub(a1).toVar()
    const apart = length(way).toVar()
    // blocks to the joint beside, and to the bed over or under
    const beside = n2
      .sub(n1)
      .div(max(apart.mul(2), 1e-3))
      .div(STONES)
      .toVar()
    const bedEnd = min(up, up.oneMinus()).div(BEDS).toVar()
    // (here and there a stone has not come apart)
    beside.addAssign(step(0.68, vHash(id.add(next).add(23))))
    const joint = min(beside, bedEnd).add(ground.h.sub(0.5).mul(0.03)).toVar()
    const seen = smoothstep(0.4, 1, px.div(JOINT_FAR)).oneMinus().toVar()
    // (some joints gape, some have closed)
    const gape = n(wander.mul(2.3).add(1)).mul(0.65).add(0.35).toVar()
    const dark = smoothstep(0.004, gape.mul(0.04).add(0.012).add(px), joint).oneMinus().mul(seen).mul(gape)
    const rounded = smoothstep(0, 0.085, joint).oneMinus().mul(seen)
    const own = vHash(id.add(bed.mul(13)))
    // warm stones and greyer ones, dark and light, each darker towards its foot
    rock.assign(mix(vec3(1.2, 1.32, 1.46), vec3(2.3, 2.16, 1.98), own.mul(0.7).add(n(wander.mul(5)).mul(0.3))))
    rock.mulAssign(mix(vec3(1), vec3(0.86, 1.02, 1.3), vHash(id.add(17)).mul(0.8)))
    rock.mulAssign(mix(0.68, 1, smoothstep(0, 0.55, up)).mul(dark.mul(0.75).oneMinus()))
    ledge.assign(smoothstep(0.7, 0.97, up).mul(stony))
    // its upper edge catches the light
    const caught = smoothstep(0.6, 0.9, up)
      .mul(smoothstep(0.9, 0.97, up).oneMinus())
      .mul(smoothstep(0.02, 0.07, beside))
    rock.mulAssign(seen.mul(0.3).mul(caught).add(1))
    // rounded over at its joints, each leaning its own way
    const lean = vec3(vHash(id.add(4.4)).sub(0.5), vHash(id.add(9.2)).sub(0.5).mul(0.7), vHash(id.add(6.1)).sub(0.5)).mul(0.5)
    const aside = vec3(way.x, 0, way.y).div(max(apart, 1e-3))
    const over = select(beside.lessThan(bedEnd), aside, vec3(0, select(up.greaterThan(0.5), float(1), float(-1)) as unknown as F, 0)) as unknown as V3
    ground.bump.addAssign(over.mul(rounded).mul(0.9).add(lean.mul(seen)).mul(stony))
    const pictured = floatOf(terrain.uDetailNormalsOn).oneMinus()
    drawn.addAssign(smoothstep(0, 0.07, joint).mul(0.6).mul(seen).mul(stony).mul(pictured))
    // (pale ground, sand, sets into a sandstone: no whiter than its loose top)
    rock.mulAssign(mix(vec3(1), vec3(0.6, 0.44, 0.3), smoothstep(0.38, 0.52, dot(color, vec3(0.3333)))))
    rock.assign(mix(vec3(1), rock, stony))
  }

  If(bank.greaterThan(0), () => {
    const down = bank.sub(1)
    const side = fract(mix(slots.x, slots.y, step(0.5, second)).add(0.5)).toVar()
    const lip = smoothstep(0.3, 0.55, tn.y).mul(smoothstep(0.8, 0.96, tn.y).oneMinus())
    color.mulAssign(lip.mul(floatOf(terrain.uLip)).add(1))
    If(side.lessThan(0.6), () => {
      // the turf (a slab's or sand's edge has none): blades hang down it in strands, lighter and darker, the hollows between them deep
      const comb = at.xz
        .mul(13)
        .add(at.y.mul(vec2(1.9, -1.5)))
        .add(n(wander.mul(2.1)).sub(0.5).mul(2.6))
        .toVar()
      const strands = n(comb)
        .mul(0.5)
        .add(n(comb.mul(2.2).add(7)).mul(0.5))
        .toVar()
      const tufts = n(wander.mul(2.6).add(at.y.mul(1.9)).add(3)).toVar()
      const hangs = lawn
        .mul(smoothstep(0.08, 0.35, down))
        .mul(smoothstep(0.55, 0.85, tn.y).oneMinus())
        .toVar()
      color.mulAssign(
        hangs
          .mul(strata)
          .mul(strands.sub(0.5).mul(1.3).add(tufts.sub(0.5).mul(0.7)))
          .add(1),
      )
      drawn.addAssign(hangs.mul(strands.mul(0.9).add(tufts.mul(1.2))))
    }).Else(() => {
      const fresh = step(0.8, side).toVar()
      const old = fresh.oneMinus()
      // (steep only: a shore's flat bed has no beds of stone)
      const steep = smoothstep(0.35, 0.7, tn.y).oneMinus().toVar()
      // how far under the turf's edge (blocks; far under it where no turf is near)
      const below = (select(turfEdge.greaterThan(0.5), max(0, edge.sub(0.5).mul(TURF_FADE)), float(1)) as unknown as F).toVar()
      const rock = vec3(1).toVar()
      const ledge = float(0).toVar()
      const stony = steep.mul(old).mul(strata).toVar()
      If(stony.greaterThan(0), () => stones(stony, rock, ledge))
      // the soil the turf grows in, crumbling over the first stones
      const crumbs = n(wander.mul(3.7).add(9)).sub(0.5).mul(0.22)
      const grown = select(turfEdge.greaterThan(0.5), turf, float(0)) as unknown as F
      const soil = grown
        .mul(smoothstep(0.05, 0.2, below.add(crumbs)).oneMinus())
        .mul(old)
        .mul(steep)
        .toVar()
      rock.assign(mix(rock, vec3(0.72, 0.6, 0.48), soil.mul(0.8)))
      ground.bump.mulAssign(soil.mul(0.7).oneMinus())
      rock.assign(mix(rock, vec3(0.5, 0.42, 0.36), fresh))
      color.mulAssign(rock)
      // moss in cushions: in damp stretches, on the ledges of the beds and in the rock's hollows
      const cushions = n(wander.mul(7.3).add(4)).toVar()
      const damp = tPatch(noise.uNoise, wander.mul(0.6).add(2).toVar())
        .mul(0.5)
        .add(cushions.mul(0.3))
        .add(ledge.mul(0.2))
        .add(tn.y.mul(0.2))
        .add(ground.h.negate().add(0.5).mul(0.3))
      const moss = smoothstep(0.68, 0.76, damp).mul(steep).toVar()
      const green = vec3(0.15, 0.23, 0.05).mul(cushions.mul(0.7).add(0.45).add(ground.h.mul(0.5)))
      color.assign(mix(color, green, moss.mul(old).mul(0.85)))
      drawn.addAssign(moss.mul(cushions).mul(0.8))
      // the turf over it keeps the light off
      color.mulAssign(
        floatOf(terrain.uUnderLip)
          .mul(smoothstep(0, 0.3, below).oneMinus())
          .mul(old)
          .oneMinus(),
      )
    })
  })
  return drawn
}

/** 0…1 along a bank: how long the tongues hanging over it are there, rounded (`tongue` of ground/decls.ts). */
export const tongue = ({ uNoise }: SceneUniforms['noise'], xz: V2): F =>
  smoothstep(
    0.25,
    0.85,
    tNoise(uNoise, xz.mul(1.2).add(5))
      .mul(0.55)
      .add(tNoise(uNoise, xz.mul(2.7).add(9)).mul(0.45)),
  )
