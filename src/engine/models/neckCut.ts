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
/**
 * Along the edge the picture has spots of what is on its other side (a stain of the hood on the nape): up to `to` from it they are
 * made like the rest of their side, and that is taken from beyond `from`, where the colours are no longer mixed. Of a head only
 * close to the edge: soon there is a hair band or a cap; over a lining nothing is mixed. (A kerchief is narrow: soon there is
 * a brace under it.)
 */
const STAINS = { head: { from: 0.035, to: 0.045 }, lined: { from: CLEAR, to: 0.035 }, body: { from: 0.024, to: 0.07 } } as const
/** How far (the file's units) a head is let into a collar: no gap is seen while it stands, and little of the neck when it is bent. */
const SUNK = 0.08
/** Beside the neck the skin is parted by the slope of the collar no farther than this. */
const BESIDE = 0.3
/** The bones of the head, and of the chest: the lower end of a neck stays in that when the head is bent, and the neck bends. */
const [HEAD, CHEST] = ['spine005', 'spine003']
/** The lining of a collar ends so far outside of its edge: there the cheeks are near it, and a cut raised there would go up them. */
const LINED = 0.05
/** What the head holds so far outside of a collar, and not farther under its edge, hangs from its cheeks: a neck led on from a cut there would stick out. */
const FROM_CHEEK = { out: 0.17, under: -0.1 } as const
/** What the head cannot be on. */
const LIMB = /^(shoulder|upper_arm|forearm|hand|f_|thumb|fingers|tips|thigh|shin|foot|toe)/

/** The edge of the collar towards a spot: how far outside of it the spot is, how high the edge is, and its slope. */
function edgeAt({ z: middle, ring }: Neck, x: number, z: number): readonly [out: number, y: number, slope: number] {
  const at = ((Math.atan2(x, z - middle) / (Math.PI * 2) + 1) * ring.length) % ring.length
  const i = Math.floor(at) % ring.length
  const [a, b, t] = [ring[i]!, ring[(i + 1) % ring.length]!, at - Math.floor(at)]
  const mix = (k: 0 | 1 | 2) => a[k] + (b[k] - a[k]) * t
  return [Math.hypot(x, z - middle) - mix(0), mix(1), (mix(2) * Math.PI) / 180]
}

/** How far a spot is over the edge of the collar (under it: less than 0). */
export function overCollar(neck: Neck, x: number, y: number, z: number): number {
  const [out, edge, slope] = edgeAt(neck, x, z)
  return out <= 0 ? y - edge : (y - edge) * Math.cos(slope) - Math.min(BESIDE, out) * Math.sin(slope)
}

/** So far over the edge the collar's lining goes at a spot: outside of the collar there is soon none. */
const liningAt = (neck: Neck, x: number, z: number): number => neck.lining * Math.min(1, Math.max(0, 1 - edgeAt(neck, x, z)[0] / LINED))

const levelOf = ({ ring }: Neck) => ring.reduce((sum, r) => sum + r[1], 0) / ring.length

/** Puts the head of a file with the neck `head` where that of one with the neck `body` was, `size` times as big. */
export function placeHead(head: Neck, body: Neck, size: number): Matrix4 {
  return new Matrix4()
    .makeTranslation(0, levelOf(body) - SUNK, body.z)
    .scale(new Vector3(size, size, size))
    .multiply(new Matrix4().makeTranslation(0, -levelOf(head) - head.lining, -head.z))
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
  const led = keepLoose(skin, over, names)
  const { position } = skin.attributes
  const overLining = neck.lining ? over.map((f, i) => f - liningAt(neck, position!.getX(i), position!.getZ(i))) : over
  const [head, body] = [new Side(), new Side()]
  const [onHead, onBody] = [looksOf(skin, overLining, 1, neck.lining ? STAINS.lined : STAINS.head), looksOf(skin, over, -1, STAINS.body)]
  for (let i = 0; i < index.count; i += 3) {
    const v = [index.getX(i), index.getX(i + 1), index.getX(i + 2)] as const
    clip(skin, overLining, v, 1, head, onHead, led)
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
  goInwards(head, neck, stump, heldBy(skin, names.indexOf(CHEST)))
  // the wall, and the floor
  goInwards(body, neck, (r, y) => [
    [r * INSIDE.narrow, y - INSIDE.wall, -0.8, 0.6],
    [0, level - INSIDE.deep, 0, 1],
  ])
  const [top, rest] = [head.part(skin, 1), body.part(skin, 0)]
  return { head: { geometry: top, bones: bonesOf(top, names, true) }, body: { geometry: rest, bones: bonesOf(rest, names, false) } }
}

/** How far every vertex is over the edge of the collar; one on a limb is far under it, however high, the end of a whisker far over it. */
function heights(skin: BufferGeometry, neck: Neck, names: readonly string[]): Float32Array {
  const { position } = skin.attributes
  const [limb, head] = [names.map((n) => LIMB.test(n)), names.map((n) => n === HEAD)]
  return Float32Array.from({ length: position!.count }, (_, i) => {
    if (shareOf(skin, limb, i) > 0.5) return -1
    const [x, y, z] = [position!.getX(i), position!.getY(i), position!.getZ(i)]
    const over = overCollar(neck, x, y, z)
    return over <= FROM_CHEEK.under || edgeAt(neck, x, z)[0] < FROM_CHEEK.out || shareOf(skin, head, i) === 0 ? over : 1
  })
}

/** How much of a vertex some of the bones hold. */
function shareOf(skin: BufferGeometry, which: readonly boolean[], vertex: number): number {
  const { skinIndex, skinWeight } = skin.attributes
  let share = 0
  for (let c = 0; c < 4; c++) if (which[skinIndex!.getComponent(vertex, c)]) share += skinWeight!.getComponent(vertex, c)
  return share
}

/**
 * What hangs loose (a whisker by a scarf) is not cut: all of it is far on the side where most of it is. Returns whose moves the
 * vertices of a loose piece of the head have, if in the file the chest or a shoulder holds an end of it: they would pull it out long.
 */
function keepLoose(skin: BufferGeometry, over: Float32Array, names: readonly string[]): Map<number, number> {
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
  const led = new Map<number, number>()
  const chest = names.indexOf(CHEST)
  const shoulders = names.map((n, bone) => bone === chest || LIMB.test(n))
  for (const piece of pieces.values()) {
    const up = piece.filter((i) => over[i]! > 0).length
    if (piece === main || !up) continue
    const side = up * 2 > piece.length ? 1 : -1
    if (up < piece.length) for (const i of piece) over[i] = side
    const leader = side > 0 && piece.some((i) => shareOf(skin, shoulders, i) > 0) ? heldBy(skin, names.indexOf(HEAD), piece) : undefined
    if (leader !== undefined) for (const i of piece) led.set(i, leader)
  }
  return led
}

/** The vertex a bone holds most, of all or `among` these. */
function heldBy(skin: BufferGeometry, bone: number, among?: readonly number[]): number | undefined {
  const { skinIndex, skinWeight } = skin.attributes
  let found: number | undefined
  let most = 0
  for (let n = 0; n < (among?.length ?? skinIndex!.count); n++) {
    const i = among ? among[n]! : n
    for (let c = 0; c < 4; c++) {
      const weight = skinWeight!.getComponent(i, c)
      if (skinIndex!.getComponent(i, c) !== bone || weight <= most) continue
      most = weight
      found = i
    }
  }
  return found
}

/** What one side of the cut looks like near the edge, where its picture has spots of the other. */
interface Looks {
  /** The nearest vertex to this one that looks as its side does. */
  clean(vertex: number): number
  /** Whose looks a triangle there with such a spot in a corner (`bare` unlike most) should have all over. */
  mend(v: Vec): number | undefined
}

/** Along the edge the picture has stains of the other side: skin on a collar, a hood's yellow on the hair. */
function looksOf(skin: BufferGeometry, over: Float32Array, way: 1 | -1, { from, to }: { from: number; to: number }): Looks {
  const { position, bare } = skin.attributes
  const along: number[] = []
  over.forEach((f, i) => f * way > 0 && f * way < to && along.push(i))
  if (!bare || !along.length) return { clean: (i) => i, mend: () => undefined }
  // (below 0: metal of a light one)
  const isBare = (i: number) => bare.getX(i) > 0
  const most = along.filter(isBare).length * 2 > along.length
  const good = along.filter((i) => isBare(i) === most && over[i]! * way > from)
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
      const here = good.length && v.some((i) => isBare(i) !== most) && v.some((i) => over[i]! * way > 0) && v.every((i) => over[i]! * way < to)
      return here ? clean(v[0]) : undefined
    },
  }
}

/** Gives `side` what of the triangle `v` is more than `CLEAR` over the edge of the collar (`way` 1), or under it (-1). `led`: from `keepLoose`. */
function clip(skin: BufferGeometry, over: Float32Array, v: Vec, way: 1 | -1, side: Side, looks: Looks, led?: ReadonlyMap<number, number>): void {
  const { position, normal, uv } = skin.attributes
  const far = v.map((i) => over[i]! * way - CLEAR)
  if (far.every((f) => f <= 0)) return
  const look = looks.mend(v)
  const out: number[] = []
  const own = (of: typeof position, i: number) => [of!.getX(i), of!.getY(i), of!.getZ(i)] as const
  const whole = (i: number): Corner => {
    const leader = led?.get(i)
    return leader === undefined ? { moves: i, look } : { moves: leader, at: own(position, i), turned: own(normal, i), look: look ?? i }
  }
  /** Which of `out` lie on the cut. */
  const cut: number[] = []
  for (let k = 0; k < 3; k++) {
    const [a, b] = [v[k]!, v[(k + 1) % 3]!]
    const [fa, fb] = [far[k]!, far[(k + 1) % 3]!]
    if (fa > 0) out.push(side.corner(look === undefined ? a : `${a}|${look}`, () => whole(a)))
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

/**
 * Leads a side on from the cut in two bands, each edge of it in what is beside it (one look: between two spots of the picture
 * there is anything). `end`: the vertex its last edge moves as; without it that goes with the cut, too.
 */
function goInwards(side: Side, neck: Neck, steps: (r: number, y: number) => readonly [Step, Step], end?: number): void {
  for (const { a, b, near } of side.seam) {
    const row = (i: number) => {
      const { moves, at } = side.corners[i]!
      const [x, y, z] = [at![0], at![1], at![2] - neck.z]
      const r = Math.hypot(x, z) || 1
      const corner = (at: Vec, [, , out, up]: Step, as = moves) =>
        side.add({ moves: as, look: near, at, turned: [(x / r) * out, up, (z / r) * out], inner: true })
      const [first, second] = steps(r, y)
      const [mid, last] = [first, second].map(([to, high]): Vec => [(x / r) * to, high, neck.z + (z / r) * to]) as [Vec, Vec]
      return [corner(at!, first), corner(mid, first), corner(mid, second), corner(last, second, end)] as const
    }
    const [from, to] = [row(a), row(b)]
    for (const k of [0, 2]) side.index.push(to[k]!, from[k]!, from[k + 1]!, to[k]!, from[k + 1]!, to[k + 1]!)
  }
}
