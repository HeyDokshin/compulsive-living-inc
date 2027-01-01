import { Break, dFdx, dFdy, dot, float, floor, If, int, log2, Loop, max, mix, select, smoothstep, textureSize, uniformArray, vec2, vec3, vec4 } from 'three/tsl'
import { Vector4 } from 'three'
import type { Node } from 'three/webgpu'
import { MAX_SLOTS } from '../ground/decls'
import type { SceneUniforms } from '../SceneUniforms'
import type { Look } from './groundSnow'
import { tPatch } from './noise'
import { layersOf } from './pictures'
import { floatOf, numbersOf } from './uniforms'

/** The pictures of the ground's materials as nodes: line for line as in ground/decls.ts (`groundOf`, `groundAt`). */
type F = Node<'float'>
type V2 = Node<'vec2'>
type V3 = Node<'vec3'>
type V4 = Node<'vec4'>
type Terrain = SceneUniforms['terrain']

interface Slots {
  /** Its first variant and how many, how neatly it is laid, how much rain it drinks. */
  own: V4
  /** A variant's tint and its share of the ground. */
  look: V4
  /** Does it wear, do leaves lie on it. */
  takes: V4
}
const made = new WeakMap<object, (slot: Node<'int'>) => Slots>()

/** What the shader knows of each slot: lists, asked by a number worked out in it. */
function slotsOf(terrain: Terrain): (slot: Node<'int'>) => Slots {
  let ask = made.get(terrain)
  if (ask) return ask
  const list = (read: (i: number, to: Vector4) => void) => {
    const rows = Array.from({ length: MAX_SLOTS }, () => new Vector4())
    const node = uniformArray(rows, 'vec4') as unknown as { onRenderUpdate(f: () => void): { element(i: Node<'int'>): V4 } }
    return node.onRenderUpdate(() => {
      for (let i = 0; i < MAX_SLOTS; i++) read(i, rows[i]!)
    })
  }
  const { uVariants, uVariantLooks, uLaid, uSoaks, uWearMask, uLitterMask } = terrain
  const own = list((i, to) => void to.set(uVariants.value[i * 2]!, uVariants.value[i * 2 + 1]!, uLaid.value[i]!, uSoaks.value[i]!))
  const look = list((i, to) => void to.fromArray(uVariantLooks.value, i * 4))
  const takes = list((i, to) => void to.set(uWearMask.value[i]!, uLitterMask.value[i]!, 0, 0))
  ask = (slot) => ({ own: own.element(slot), look: look.element(slot), takes: takes.element(slot) })
  made.set(terrain, ask)
  return ask
}

export const bareLook = (): Look => ({ col: vec3(1).toVar(), h: float(0.5).toVar(), bump: vec3(0).toVar(), ao: float(1).toVar() })
/** `to` turns into `other` by `k`. */
export function mixLook(to: Look, other: Look, k: F): void {
  to.col.assign(mix(to.col, other.col, k))
  to.h.assign(mix(to.h, other.h, k))
  to.bump.assign(mix(to.bump, other.bump, k))
  to.ao.assign(mix(to.ao, other.ao, k))
}

const [X, Y, Z] = [vec3(1, 0, 0), vec3(0, 1, 0), vec3(0, 0, 1)]
/** The finer layer lies turned against the coarse one: no tiles to see. */
const turned = (p: V2): V2 => vec2(p.x.mul(0.799).sub(p.y.mul(0.602)), p.x.mul(0.602).add(p.y.mul(0.799)))

/** How much of a spot is seen from each side: from a side only where it faces that way at all (`triW` of ground/blend.ts). */
export function sidesOf(normal: V3): V3 {
  const n = normal.mul(normal).toVar()
  const w = n.mul(n).mul(n).toVar()
  const whole = (v: V3): F => v.x.add(v.y).add(v.z)
  w.assign(max(w.div(whole(w)).sub(0.04), vec3(0)))
  return w.div(whole(w)).toVar()
}

/**
 * The materials round a spot `at` (world). `sides`: how much of it is seen from each side; null: from above alone. To be made
 * before any branch: how fast the coordinates run over the screen is asked of every pixel.
 */
export function groundMaterials({ terrain, noise }: SceneUniforms, at: V3, sides: V3 | null) {
  const slots = slotsOf(terrain)
  const [colours, normals] = [layersOf(terrain.uDetailAtlas), layersOf(terrain.uDetailNormals)]
  const [strength, fine, fineScale] = [floatOf(terrain.uDetailStrength), floatOf(terrain.uDetailFine), floatOf(terrain.uDetailFineScale)]
  const scale = floatOf(terrain.uDetailScale)
  const p = at.mul(scale).toVar()
  const sharp = scale.mul(floatOf(terrain.uDetailSharp))
  /** How fast the spot itself runs over the screen, and the materials' coordinates. */
  const [atX, atY] = [dFdx(at).toVar(), dFdy(at).toVar()]
  const [dx, dy] = [atX.mul(sharp).toVar(), atY.mul(sharp).toVar()]
  const wide = float((textureSize(colours as unknown as Parameters<typeof textureSize>[0], int(0)) as unknown as Node<'ivec2'>).x)
  /** The slot as the lists know it. */
  const nth = (slot: F) => int(floor(slot.add(0.5)))

  function face(g: Look, slot: Node<'int'>, axes: 'xz' | 'zy' | 'xy', w: F | null, ax: V3, ay: V3): void {
    const [q, qx, qy] = [p[axes], dx[axes], dy[axes]] as [V2, V2, V2]
    const c = colours.sample(q).depth(slot).grad(qx, qy).toVar()
    // the finer layer and the normals at one mip, no anisotropy
    const lod = log2(max(dot(qx, qx).mul(dot(qy, qy)), 1e-16))
      .mul(0.25)
      .add(log2(wide))
      .toVar()
    const finer = fine.mul(slots(slot).own.z.oneMinus()).toVar()
    const f = vec4(0.5, 0.5, 0.5, c.w).toVar()
    If(finer.greaterThan(0), () => {
      const small = turned(q).mul(fineScale).add(vec2(0.37, 0.73))
      f.assign(
        colours
          .sample(small)
          .depth(slot)
          .level(lod.add(log2(fineScale))),
      )
    })
    const part = <T extends 'float' | 'vec3'>(n: Node<T>): Node<T> => (w ? ((n as unknown as F).mul(w) as unknown as Node<T>) : n)
    g.col.addAssign(part(c.xyz.mul(2).mul(mix(vec3(1), f.xyz.mul(2), finer))))
    g.h.addAssign(part(mix(c.w, f.w, finer.mul(0.4))))
    If(floatOf(terrain.uDetailNormalsOn).greaterThan(0.5), () => {
      const n = normals.sample(q).depth(slot).level(lod).xyz.toVar()
      const t = n.xy.sub(0.502).mul(2).toVar()
      g.bump.addAssign(part(ax.mul(t.x).add(ay.mul(t.y))))
      g.ao.addAssign(part(n.z))
    }).Else(() => void g.ao.addAssign(part(c.w.mul(0.36).add(0.82))))
  }

  /** A material round the spot, seen from its `sides` or from others. */
  function of(slot: F, when?: Node<'bool'>, from = sides): Look {
    const out = bareLook()
    const there = slot.greaterThanEqual(-0.5).and(strength.greaterThan(0))
    If(when ? when.and(there) : there, () => {
      const s = nth(slot).toVar()
      const g: Look = { col: vec3(0).toVar(), h: float(0).toVar(), bump: vec3(0).toVar(), ao: float(0).toVar() }
      if (from) {
        If(from.y.greaterThan(0), () => face(g, s, 'xz', from.y, X, Z))
        If(from.x.greaterThan(0), () => face(g, s, 'zy', from.x, Z, Y))
        If(from.z.greaterThan(0), () => face(g, s, 'xy', from.z, X, Y))
      } else face(g, s, 'xz', null, X, Z)
      out.col.assign(mix(vec3(1), max(vec3(0), g.col.sub(1).mul(floatOf(terrain.uDetailContrast)).add(1)), strength))
      out.h.assign(g.h)
      out.bump.assign(g.bump)
      out.ao.assign(mix(1, g.ao, strength))
    })
    return out
  }

  /** The ground of a slot: its material, patches of others over it, the season's tint. Bare where not `when`. */
  function ground(slot: F, when: Node<'bool'>): Look {
    const g = of(slot, when)
    If(when.and(slot.greaterThanEqual(-0.5)), () => {
      const s = nth(slot).toVar()
      const own = slots(s).own.toVar()
      Loop(3, ({ i }) => {
        const k = float(i as Node<'int'>).toVar()
        If(k.greaterThanEqual(own.y), () => void Break())
        const other = own.x.add(k).toVar()
        const look = slots(int(other)).look.toVar()
        const q = at.xz.mul(floatOf(terrain.uVarietyScale)).mul(k.mul(0.31).add(1)).add(k.mul(17.3))
        const [line, soft] = [look.w.oneMinus().toVar(), floatOf(terrain.uVarietySoft)]
        // (they thin out blade by blade)
        const m = smoothstep(line.sub(soft), line.add(soft), tPatch(noise.uNoise, q.toVar()).add(g.h.sub(0.5).mul(0.14))).toVar()
        If(m.greaterThan(0), () => {
          const v = of(other)
          v.col.mulAssign(mix(vec3(1), look.xyz, floatOf(terrain.uVarietyTint)))
          mixLook(g, v, m)
        })
      })
      If(slots(s).takes.y.greaterThan(0.5), () => void g.col.mulAssign(numbersOf(terrain.uLawnTint).xyz))
    })
    return g
  }

  /** What is told of a slot; of none, `none`. */
  const told = (slot: F, of: (slot: Slots) => F, none = 0): F =>
    select(slot.lessThan(-0.5), float(none), of(slots(int(max(floor(slot.add(0.5)), 0))))) as unknown as F
  return { of, ground, told, atX, atY }
}
export type GroundMaterials = ReturnType<typeof groundMaterials>
