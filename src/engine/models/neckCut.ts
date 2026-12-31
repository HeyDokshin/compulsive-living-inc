/**
 * The head of one character for the body of another: every body is one skin with its head, so it is cut along the edge of the
 * collar (`skinned.neck`), and both sides of the cut go on inwards, where nobody sees them: the head has a stump of a neck,
 * the collar an inside with a floor. Which body the head goes to makes no difference, so a file is cut once.
 */
import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three'
import type { ModelDef } from './defs'

export type Neck = NonNullable<NonNullable<ModelDef['skinned']>['neck']>

export interface CutPart {
  geometry: BufferGeometry
  /** The bones it hangs on. (The vertices of a head name them by their place here, those of a body as they did in the file.) */
  bones: string[]
}
export interface NeckCut {
  head: CutPart
  body: CutPart
}

/** So much of the skin on each side of the edge (the file's units) is left out: there the picture runs from one into the other. */
const CLEAR = 0.012
/** The stump under a head: its radius at most and against the cut's, how far under the cut that is, and how deep it goes. */
const STUMP = { most: 0.09, narrow: 0.6, step: 0.02, taper: 0.9, deep: 0.13 } as const
/** The inside of a collar: its wall, and how deep its floor lies. */
const INSIDE = { narrow: 0.92, wall: 0.05, deep: 0.11 } as const
/** Along the edge, so far from it, a spot of what is on its other side (a stain of the hood on the nape) is made like the rest. */
const STAIN = 0.07
/** Farther from the edge than this a spot is only of its own side's colour (a kerchief is narrow: soon there is a brace under it). */
const UNMIXED = { head: 0.035, body: 0.024 } as const
/** How far (the file's units) a head is let into a collar. */
const SUNK = 0.015
/** Beside the neck the skin is parted by the slope of the collar no farther than this. */
const BESIDE = 0.3
/** What the head cannot be on. */
const LIMB = /^(shoulder|upper_arm|forearm|hand|f_|thumb|fingers|tips|thigh|shin|foot|toe)/

/** How far a spot is over the edge of the collar (under it: less than 0). */
export function overCollar({ z: middle, ring }: Neck, x: number, y: number, z: number): number {
  const at = ((Math.atan2(x, z - middle) / (Math.PI * 2) + 1) * ring.length) % ring.length
  const i = Math.floor(at) % ring.length
  const [a, b, t] = [ring[i]!, ring[(i + 1) % ring.length]!, at - Math.floor(at)]
  const mix = (k: 0 | 1 | 2) => a[k] + (b[k] - a[k]) * t
  const out = Math.min(BESIDE, Math.hypot(x, z - middle) - mix(0))
  const up = y - mix(1)
  if (out <= 0) return up
  const slope = (mix(2) * Math.PI) / 180
  return up * Math.cos(slope) - out * Math.sin(slope)
}

const levelOf = ({ ring }: Neck) => ring.reduce((sum, r) => sum + r[1], 0) / ring.length

/** Puts the head of a file with the neck `head` where that of one with the neck `body` was, `size` times as big. */
export function placeHead(head: Neck, body: Neck, size: number): Matrix4 {
  return new Matrix4()
    .makeTranslation(0, levelOf(body) - SUNK, body.z)
    .scale(new Vector3(size, size, size))
    .multiply(new Matrix4().makeTranslation(0, -levelOf(head), -head.z))
}

type Vec = readonly [number, number, number]
/** A corner of a cut skin: it moves as the vertex `moves` does; what it does not have of its own is that vertex's, too. */
interface Corner {
  moves: number
  at?: Vec
  turned?: Vec
  uv?: readonly [number, number]
  /** What it is of is known from here. */
  look?: number
  /** Made for the cut: not seen but from above, down a wide collar. */
  inner?: boolean
}

/** One side of the cut as it is put together. */
class Side {
  readonly index: number[] = []
  /** Edges along the cut, as its triangles go along them, and a vertex on this side near each. */
  readonly seam: Array<{ a: number; b: number; near: number }> = []
  readonly corners: Corner[] = []
  private readonly known = new Map<number | string, number>()

  /** The corner of this name, made if there is none yet. */
  corner(name: number | string, make: () => Corner): number {
    let i = this.known.get(name)
    if (i === undefined) this.known.set(name, (i = this.add(make())))
    return i
  }

  add(corner: Corner): number {
    return this.corners.push(corner) - 1
  }

  /** `bare`: what of it goes with the head in the view from the eyes (`render/skinSurface.ts`), but for what is made here, which always does. */
  part(skin: BufferGeometry, bare: number): BufferGeometry {
    const geometry = new BufferGeometry()
    const { corners } = this
    for (const [name, a] of Object.entries(skin.attributes)) {
      const Kind = (name === 'skinIndex' ? Uint16Array : a.array.constructor) as Float32ArrayConstructor
      const own = new BufferAttribute(new Kind(corners.length * a.itemSize), a.itemSize, name !== 'skinIndex' && a.normalized)
      const looks = name === 'uv' || name.startsWith('kind')
      corners.forEach((corner, i) => {
        const from = looks ? (corner.look ?? corner.moves) : corner.moves
        const instead = name === 'position' ? corner.at : name === 'normal' ? corner.turned : name === 'uv' ? corner.uv : undefined
        for (let c = 0; c < a.itemSize; c++) own.setComponent(i, c, instead ? instead[c]! : a.getComponent(from, c))
      })
      geometry.setAttribute(name, own)
    }
    geometry.setAttribute(
      'bare',
      new BufferAttribute(
        Float32Array.from(corners, (c) => (c.inner ? 1 : bare)),
        1,
      ),
    )
    const { thin } = geometry.attributes
    if (thin) corners.forEach((c, i) => c.inner && thin.setX(i, 0))
    geometry.setIndex(this.index)
    return geometry
  }
}

/** The bones the skin hangs on. `anew`: its vertices name them by their place among these from now on (a head needs six of the forty). */
function bonesOf(geometry: BufferGeometry, names: readonly string[], anew: boolean): string[] {
  const { skinIndex, skinWeight } = geometry.attributes
  const bones: string[] = []
  for (let i = 0; i < skinIndex!.count; i++)
    for (let c = 0; c < 4; c++) {
      const name = names[skinIndex!.getComponent(i, c)]!
      const held = skinWeight!.getComponent(i, c) > 0
      if (held && !bones.includes(name)) bones.push(name)
      if (anew) skinIndex!.setComponent(i, c, held ? bones.indexOf(name) : 0)
    }
  return bones
}

/** Cuts the skin of a character (as its file has it, its kinds known) at its neck. `names`: its bones. */
export function cutNeck(skin: BufferGeometry, neck: Neck, names: readonly string[]): NeckCut {
  const index = skin.getIndex()!
  const over = heights(skin, neck, names)
  keepLoose(skin, over)
  const [head, body] = [new Side(), new Side()]
  const [onHead, onBody] = [looksOf(skin, over, 1), looksOf(skin, over, -1)]
  for (let i = 0; i < index.count; i += 3) {
    const v = [index.getX(i), index.getX(i + 1), index.getX(i + 2)] as const
    clip(skin, over, v, 1, head, onHead)
    clip(skin, over, v, -1, body, onBody)
  }
  const level = levelOf(neck)
  const { narrow, most, step, taper, deep } = STUMP
  // under the jaw, and the neck
  const stump = (r: number, y: number) => {
    const to = Math.min(most, r * narrow)
    return [
      [to, y - step, 0.3, -0.95],
      [to * taper, level - deep, 1, 0],
    ] as const
  }
  goInwards(head, neck, stump)
  // the wall, and the floor
  goInwards(body, neck, (r, y) => [
    [r * INSIDE.narrow, y - INSIDE.wall, -0.8, 0.6],
    [0, level - INSIDE.deep, 0, 1],
  ])
  const [top, rest] = [head.part(skin, 1), body.part(skin, 0)]
  return { head: { geometry: top, bones: bonesOf(top, names, true) }, body: { geometry: rest, bones: bonesOf(rest, names, false) } }
}

/** How far every vertex is over the edge of the collar; one on a limb is far under it, however high. */
function heights(skin: BufferGeometry, neck: Neck, names: readonly string[]): Float32Array {
  const { position, skinIndex, skinWeight } = skin.attributes
  const limb = names.map((n) => LIMB.test(n))
  return Float32Array.from({ length: position!.count }, (_, i) => {
    let share = 0
    for (let c = 0; c < 4; c++) if (limb[skinIndex!.getComponent(i, c)]) share += skinWeight!.getComponent(i, c)
    return share > 0.5 ? -1 : overCollar(neck, position!.getX(i), position!.getY(i), position!.getZ(i))
  })
}

/** What hangs loose (a whisker by a scarf) is not cut: all of it is far on the side where most of it is. */
function keepLoose(skin: BufferGeometry, over: Float32Array): void {
  const { position } = skin.attributes
  const index = skin.getIndex()!
  // every corner points on to another of its piece, the last to itself; corners in one place are one
  const spots = new Map<string, number>()
  const on = Array.from(over, (_, i) => {
    const key = [position!.getX(i), position!.getY(i), position!.getZ(i)].map((v) => Math.round(v * 1e4)).join()
    return spots.get(key) ?? (spots.set(key, i), i)
  })
  const last = (i: number) => {
    while (on[i] !== i) i = on[i] = on[on[i]!]!
    return i
  }
  for (let i = 0; i < index.count; i += 3) for (const k of [1, 2]) on[last(index.getX(i + k))] = last(index.getX(i))
  const pieces = new Map<number, number[]>()
  over.forEach((_, i) => {
    const piece = last(i)
    if (!pieces.get(piece)?.push(i)) pieces.set(piece, [i])
  })
  const main = [...pieces.values()].reduce((most, piece) => (piece.length > most.length ? piece : most), [])
  for (const piece of pieces.values()) {
    const up = piece.filter((i) => over[i]! > 0).length
    if (piece === main || !up || up === piece.length) continue
    for (const i of piece) over[i] = up * 2 > piece.length ? 1 : -1
  }
}

/** What one side of the cut looks like near the edge, where its picture has spots of the other. */
interface Looks {
  /** The nearest vertex to this one that looks as its side does. */
  clean(vertex: number): number
  /** Whose looks a triangle there with such a spot in a corner (`bare` unlike most) should have all over. */
  mend(v: Vec): number | undefined
}

/** Along the edge the picture has stains of the other side: skin on a collar, a hood's yellow on the hair. */
function looksOf(skin: BufferGeometry, over: Float32Array, way: 1 | -1): Looks {
  const { position, bare } = skin.attributes
  const along: number[] = []
  over.forEach((f, i) => f * way > 0 && f * way < STAIN && along.push(i))
  if (!bare || !along.length) return { clean: (i) => i, mend: () => undefined }
  const most = along.reduce((sum, i) => sum + bare.getX(i), 0) * 2 > along.length ? 1 : 0
  const good = along.filter((i) => bare.getX(i) === most && over[i]! * way > (way > 0 ? UNMIXED.head : UNMIXED.body))
  const known = new Map<number, number>()
  const clean = (vertex: number) => {
    const off = (i: number) =>
      (position!.getX(i) - position!.getX(vertex)) ** 2 + (position!.getY(i) - position!.getY(vertex)) ** 2 + (position!.getZ(i) - position!.getZ(vertex)) ** 2
    let found = known.get(vertex)
    if (found === undefined) known.set(vertex, (found = good.length ? good.reduce((best, i) => (off(i) < off(best) ? i : best)) : vertex))
    return found
  }
  return {
    clean,
    mend: (v) => {
      const here = good.length && v.some((i) => bare.getX(i) !== most) && v.some((i) => over[i]! * way > 0) && v.every((i) => over[i]! * way < STAIN)
      return here ? clean(v[0]) : undefined
    },
  }
}

/** Gives `side` what of the triangle `v` is more than `CLEAR` over the edge of the collar (`way` 1), or under it (-1). */
function clip(skin: BufferGeometry, over: Float32Array, v: Vec, way: 1 | -1, side: Side, looks: Looks): void {
  const { position, normal, uv } = skin.attributes
  const far = v.map((i) => over[i]! * way - CLEAR)
  if (far.every((f) => f <= 0)) return
  const look = looks.mend(v)
  const out: number[] = []
  /** Which of `out` lie on the cut. */
  const cut: number[] = []
  for (let k = 0; k < 3; k++) {
    const [a, b] = [v[k]!, v[(k + 1) % 3]!]
    const [fa, fb] = [far[k]!, far[(k + 1) % 3]!]
    if (fa > 0) out.push(side.corner(look === undefined ? a : `${a}|${look}`, () => ({ moves: a, look })))
    if (fa > 0 === fb > 0) continue
    const t = fa / (fa - fb)
    const mixed = (of: typeof position, n: number) => Array.from({ length: n }, (_, c) => of!.getComponent(a, c) * (1 - t) + of!.getComponent(b, c) * t)
    const made = side.corner(`${Math.min(a, b)},${Math.max(a, b)}|${look}`, () => ({
      moves: t < 0.5 ? a : b,
      at: mixed(position, 3) as unknown as Vec,
      turned: mixed(normal, 3) as unknown as Vec,
      ...(uv && look === undefined ? { uv: mixed(uv, 2) as unknown as [number, number] } : { look }),
    }))
    cut.push(out.push(made) - 1)
  }
  for (let k = 1; k + 1 < out.length; k++) side.index.push(out[0]!, out[k]!, out[k + 1]!)
  if (cut.length !== 2) return
  // (the cut goes from the corner where the triangle is left to the one where it is come into again)
  const [i, j] = cut as [number, number]
  const [a, b] = (i + 1) % out.length === j ? [i, j] : [j, i]
  side.seam.push({ a: out[a]!, b: out[b]!, near: look ?? looks.clean(v[far.indexOf(Math.max(...far))]!) })
}

/** Where a side goes on inwards: from the cut to there, and on from there; how far from the middle, how high, and which way it faces (out, up). */
type Step = readonly [r: number, y: number, out: number, up: number]

/** Leads a side on from the cut in two bands, each edge of it in what is beside it (one look: between two spots of the picture there is anything). */
function goInwards(side: Side, neck: Neck, steps: (r: number, y: number) => readonly [Step, Step]): void {
  for (const { a, b, near } of side.seam) {
    const row = (i: number) => {
      const { moves, at } = side.corners[i]!
      const [x, y, z] = [at![0], at![1], at![2] - neck.z]
      const r = Math.hypot(x, z) || 1
      const corner = (at: Vec, [, , out, up]: Step) => side.add({ moves, look: near, at, turned: [(x / r) * out, up, (z / r) * out], inner: true })
      const [first, second] = steps(r, y)
      const [mid, last] = [first, second].map(([to, high]): Vec => [(x / r) * to, high, neck.z + (z / r) * to]) as [Vec, Vec]
      return [corner(at!, first), corner(mid, first), corner(mid, second), corner(last, second)] as const
    }
    const [from, to] = [row(a), row(b)]
    for (const k of [0, 2]) side.index.push(to[k]!, from[k]!, from[k + 1]!, to[k]!, from[k + 1]!, to[k + 1]!)
  }
}
