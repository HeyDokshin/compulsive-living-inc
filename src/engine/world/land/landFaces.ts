/**
 * The land's triangles and what each is drawn of. A point knows every material there and its share; a triangle draws
 * two of them — `color`, `detail` the first, `color2`, `mat2` the second and its share — the same two at its three
 * corners, and the shader draws the border between them per pixel. The rules by which a triangle picks its pair make
 * the picture go on across its edges: both sides draw the same border there, or one material alone.
 */
import { tintAt, type BlockTable, type TintParams } from '../mesher/mesher'
import { MIX, type landMaterials } from './landMaterials'
import type { LandOut } from './landOut'
import { NEAT } from './landParams'

/** A block shows its top (turf, sand), the bare side of a bank under it, or the wall a spade has cut: the face's number is the block's plus so many times the blocks there are. */
export const enum Side {
  Top = 0,
  Bare = 1,
  Cut = 2,
}
/** A side tells itself in its slot's fraction (tops: 0), so many times this: the shader rounds the slot itself. */
export const SIDE_MARK = 0.2
/** A share this small is not drawn: neither the noise nor the relief of a border brings it through. */
export const QUIET = 0.08
/** How far up a point faces, against how far aside, at most, if snow is not to lie on it. */
const STEEP = 0.3
/** (the shares are kept as single precision) */
const HALF = 0.5 - 1e-6
/** The second of a pair, for what hangs free of the ground: the first again, all of it (so the shader knows it). */
const FREE = -1

type Materials = ReturnType<typeof landMaterials>

/** The materials at the fine samples of a layer, and one sample beyond the chunk: asked once each. */
export class Lattice {
  private readonly known: Int8Array
  private readonly ids: Int32Array
  private readonly shares: Float32Array

  constructor(
    private readonly materials: Materials,
    private readonly width: number,
    height: number,
    private readonly k: number,
    readonly bank: boolean,
    public y = -1,
  ) {
    this.width = width + 2
    const n = this.width * (height + 2)
    this.known = new Int8Array(n)
    this.ids = new Int32Array(n * MIX)
    this.shares = new Float32Array(n * MIX)
  }

  /** The same for another layer. */
  move(y: number): void {
    this.y = y
    this.known.fill(0)
  }

  /** Where the materials of a sample are kept. */
  private at(cx: number, cz: number): number {
    const i = cx + 1 + (cz + 1) * this.width
    if (this.known[i]) return i
    const { mix, mixAt } = this.materials
    mixAt((cx + 0.5) / this.k, this.y, (cz + 0.5) / this.k, this.bank)
    this.known[i] = Math.max(1, mix.n)
    this.ids.fill(0, i * MIX, (i + 1) * MIX)
    for (let j = 0; j < mix.n; j++) ((this.ids[i * MIX + j] = mix.ids[j]!), (this.shares[i * MIX + j] = mix.shares[j]!))
    return i
  }

  /** The materials `t` of the way from one sample to its neighbour, into `out`: ids and shares, by turns. How many. */
  between(ax: number, az: number, bx: number, bz: number, t: number, out: Float64Array): number {
    let n = 0
    for (let end = 0; end < 2; end++) {
      const w = end ? t : 1 - t
      if (w <= 0) continue
      const i = end ? this.at(bx, bz) : this.at(ax, az)
      for (let j = 0; j < this.known[i]!; j++) {
        const id = this.ids[i * MIX + j]!
        if (!id) continue
        let s = 0
        while (s < n && out[s * 2] !== id) s++
        if (s === n) ((out[n * 2] = id), (out[n++ * 2 + 1] = 0))
        out[s * 2 + 1] = out[s * 2 + 1]! + this.shares[i * MIX + j]! * w
      }
    }
    return n
  }

  /** Every material that shows at the samples between two of them and one round, into `out`; how many. The triangles of a point between the two have no others. */
  round(ax: number, az: number, bx: number, bz: number, out: Int32Array): number {
    let n = 0
    for (let z = Math.min(az, bz) - 1; z <= Math.max(az, bz) + 1; z++)
      for (let x = Math.min(ax, bx) - 1; x <= Math.max(ax, bx) + 1; x++) {
        const i = this.at(x, z)
        for (let j = 0; j < this.known[i]!; j++) {
          const id = this.ids[i * MIX + j]!
          if (!id || this.shares[i * MIX + j]! < QUIET) continue
          let s = 0
          while (s < n && out[s] !== id) s++
          if (s === n && n < out.length) out[n++] = id
        }
      }
    return n
  }
}

/** Where a point is, how it faces, how wet it is, how light and how far down a bank (see `MeshBuffers.bank`). */
export interface LandPoint {
  x: number
  y: number
  z: number
  nx: number
  ny: number
  nz: number
  under: number
  near: number
  shade: number
  bank: number
}

export class LandFaces {
  private readonly blocks: number
  /** Ten numbers a point (`LandPoint`), and its faces, from `first` of it to `first` of the next: ids and shares. */
  private readonly at: number[] = []
  private readonly first: number[] = [0]
  private readonly ids: number[] = []
  private readonly shares: number[] = []
  /** What is strongest at a point, and how much of it all is neatly laid. */
  private readonly main: number[] = []
  private readonly neatly: number[] = []
  /** Points where more than two materials are near: only the strongest is drawn there (but the lines of what is neatly laid go on). */
  private readonly alone: number[] = []
  /** Per point the vertices made of it so far, a chain: the pair of each. */
  private readonly head: number[] = []
  private readonly next: number[] = []
  private readonly pairA: number[] = []
  private readonly pairB: number[] = []

  constructor(
    private readonly out: LandOut,
    private readonly table: BlockTable,
    private readonly tint: TintParams | undefined,
  ) {
    this.blocks = table.kind.length
  }

  /** The number of a block's face. */
  face(block: number, side: Side): number {
    return block + side * this.blocks
  }

  /** A point with `n` faces (ids and shares by turns); `alone`: see there. */
  add(p: Readonly<LandPoint>, faces: ArrayLike<number>, n: number, alone: boolean): number {
    const id = this.head.length
    this.at.push(p.x, p.y, p.z, p.nx, p.ny, p.nz, p.under, p.near, p.shade, p.bank)
    for (let i = 0; i < n; i++) (this.ids.push(faces[i * 2]!), this.shares.push(faces[i * 2 + 1]!))
    this.first.push(this.ids.length)
    let neatly = 0
    for (let i = 0; i < n; i++) if (this.neat(faces[i * 2]!)) neatly += faces[i * 2 + 1]!
    let best = -1
    let most = 0
    for (let i = 0; i < n; i++) {
      const f = faces[i * 2]!
      // what is neatly laid shows where it has half or more, whatever share the strongest of the others has
      const rank = faces[i * 2 + 1]! - (this.neat(f) === neatly > HALF ? 0 : 1)
      // (of two alike the lower number: neighbours agree)
      if (best < 0 || rank > most + 1e-9 || (rank > most - 1e-9 && f < best)) ((most = best < 0 ? rank : Math.max(most, rank)), (best = f))
    }
    this.neatly.push(neatly)
    this.main.push(Math.max(0, best))
    this.alone.push(alone ? 1 : 0)
    this.head.push(-1)
    return id
  }

  /** The same point again, lower by so much. */
  under(id: number, by: number): number {
    const o = id * 10
    for (let i = 0; i < 10; i++) this.at.push(this.at[o + i]! - (i === 1 ? by : 0))
    for (let i = this.first[id]!; i < this.first[id + 1]!; i++) (this.ids.push(this.ids[i]!), this.shares.push(this.shares[i]!))
    this.first.push(this.ids.length)
    this.main.push(this.main[id]!)
    this.neatly.push(this.neatly[id]!)
    this.alone.push(this.alone[id]!)
    this.head.push(-1)
    return this.head.length - 1
  }

  private shareOf(id: number, face: number): number {
    for (let i = this.first[id]!; i < this.first[id + 1]!; i++) if (this.ids[i] === face) return this.shares[i]!
    return 0
  }

  private vertex(id: number, a: number, b: number): number {
    for (let v = this.head[id]!; v !== -1; v = this.next[v]!) if (this.pairA[v] === a && this.pairB[v] === b) return v
    const { out, at } = this
    const v = out.count
    const o = id * 10
    out.position.push(at[o]!, at[o + 1]!, at[o + 2]!)
    out.normal.push(at[o + 3]!, at[o + 4]!, at[o + 5]!)
    out.wetness.push(at[o + 6]!, at[o + 7]!)
    this.paint(out.color, a, at[o]!, at[o + 2]!, at[o + 8]!)
    const second = b === FREE ? a : b
    this.paint(out.color2, second, at[o]!, at[o + 2]!, at[o + 8]!)
    out.detail.push(this.slotOf(a))
    out.mat2.push(this.slotOf(second), b === FREE ? 1 : a === b ? 0 : this.border(id, a, b))
    out.bank.push(at[o + 9]!)
    this.pairA.push(a)
    this.pairB.push(b)
    this.next.push(this.head[id]!)
    this.head[id] = v
    return v
  }

  /** The share of `b` against `a` at a point: half and half where their border runs. */
  private border(id: number, a: number, b: number): number {
    // what is neatly laid ends in the same line whatever it is and whatever lies beside it
    const nb = this.neat(b)
    if (this.neat(a) !== nb) return nb ? this.neatly[id]! : 1 - this.neatly[id]!
    if (this.alone[id] && !nb) return this.main[id] === b ? 1 : 0
    const wb = this.shareOf(id, b)
    return wb / (this.shareOf(id, a) + wb)
  }

  private neat(face: number): boolean {
    return face < this.blocks && this.table.laid !== undefined && this.table.laid[face]! >= NEAT
  }

  private paint(to: number[], face: number, x: number, z: number, shade: number): void {
    const { table, tint, blocks } = this
    const b = face % blocks
    const top = face < blocks
    const colors = top ? table.topColor : table.sideColor
    const tinted = top && tint && table.tint![b] === 1 ? tintAt(tint, tint.origin[0] + x, tint.origin[1] + z) : null
    for (let c = 0; c < 3; c++) to.push((colors && b * 3 + c < colors.length ? colors[b * 3 + c]! : 0.8) * (tinted ? tinted[c]! : 1) * shade)
  }

  private slotOf(face: number): number {
    const b = face % this.blocks
    const slots = face < this.blocks ? this.table.detailTop : this.table.detailSide
    return (slots && b < slots.length ? slots[b]! : -1) + Math.floor(face / this.blocks) * SIDE_MARK
  }

  private put(p: number, q: number, r: number, a: number, b: number): void {
    const [lo, hi] = a < b ? [a, b] : [b, a]
    this.out.index.push(this.vertex(p, lo, hi), this.vertex(q, lo, hi), this.vertex(r, lo, hi))
  }

  /** Four points round a square, cut in two through the corner of what is neatly laid, if it has one there: else its line would cut that corner off. */
  quad(a: number, b: number, c: number, d: number): void {
    const [na, nb, nc, nd] = [this.neat(this.main[a]!), this.neat(this.main[b]!), this.neat(this.main[c]!), this.neat(this.main[d]!)]
    if (na === nc && nb !== nd) {
      this.tri(a, d, b)
      this.tri(b, d, c)
    } else {
      this.tri(a, d, c)
      this.tri(a, c, b)
    }
  }

  /** A triangle of a leaf or a root hanging free, of one material. */
  free(p: number, q: number, r: number): void {
    const a = this.main[p]!
    this.out.index.push(this.vertex(p, a, FREE), this.vertex(q, a, FREE), this.vertex(r, a, FREE))
  }

  /** A triangle: of what is strongest at its corners, or of that and whatever comes through from the others most. */
  tri(p: number, q: number, r: number): void {
    const [a, b, c] = [this.main[p]!, this.main[q]!, this.main[r]!]
    if (a === b && b === c) return this.put(p, q, r, a, this.second(p, q, r, a))
    if (a === b || b === c || a === c) return this.put(p, q, r, a, a === b ? c : b)
    // three materials meet in it: each two have a border of their own, and the three of those end in one point
    const m = this.middle(p, q, r)
    this.put(p, q, m, a, b)
    this.put(q, r, m, b, c)
    this.put(r, p, m, c, a)
  }

  private second(p: number, q: number, r: number, main: number): number {
    let best = main
    let most = 0
    for (const id of [p, q, r]) {
      for (let i = this.first[id]!; i < this.first[id + 1]!; i++) {
        const f = this.ids[i]!
        if (f === main || this.shares[i]! < QUIET) continue
        // (a line and the shade beside it are there whoever else is near)
        const line = this.neat(f) || this.neat(main)
        if (this.alone[id] && !line) continue
        const sum = this.shareOf(p, f) + this.shareOf(q, f) + this.shareOf(r, f) + (this.neat(f) ? 1 : 0)
        if (sum > most) ((most = sum), (best = f))
      }
    }
    return best
  }

  /**
   * Where in a triangle of three materials they meet (the weights of its corners): its middle, but on the line what is
   * neatly laid ends in, if one of its sides is: straight over from where the border of the other two comes in.
   */
  private meeting(p: number, q: number, r: number): [number, number, number] {
    const v = [p, q, r]
    const neat = v.map((id) => this.neat(this.main[id]!))
    const lone = neat[0] === neat[1] ? 2 : neat[0] === neat[2] ? 1 : 0
    const w: [number, number, number] = [1 / 3, 1 / 3, 1 / 3]
    const [i, j] = [(lone + 1) % 3, (lone + 2) % 3] as const
    if (neat[lone] === neat[i]) return w
    const [l, a, b] = [v[lone]!, v[i]!, v[j]!]
    // how far the line is from the corner that differs, along its two sides; how far the border is along the third
    const along = (to: number): number => (0.5 - this.neatly[l]!) / (this.neatly[to]! - this.neatly[l]!)
    const [ta, tb] = [along(a), along(b)]
    const t = this.border(a, this.main[b]!, this.main[a]!) - 0.5
    const c = t / (t + 0.5 - this.border(b, this.main[b]!, this.main[a]!))
    let over = 0
    let long = 0
    for (const k of [0, 2]) {
      const [at, x, z] = [this.at[l * 10 + k]!, this.at[a * 10 + k]!, this.at[b * 10 + k]!]
      const from = at + (x - at) * ta
      const way = at + (z - at) * tb - from
      over += (x + (z - x) * c - from) * way
      long += way * way
    }
    const s = long > 0 ? Math.min(0.95, Math.max(0.05, over / long)) : 0.5
    w[i] = (1 - s) * ta
    w[j] = s * tb
    w[lone] = 1 - w[i] - w[j]
    return w
  }

  private middle(p: number, q: number, r: number): number {
    const [wp, wq, wr] = this.meeting(p, q, r)
    const v = (i: number): number => this.at[p * 10 + i]! * wp + this.at[q * 10 + i]! * wq + this.at[r * 10 + i]! * wr
    const of = [this.main[p]!, this.main[q]!, this.main[r]!]
    const [nx, nz] = [v(3), v(5)]
    // where bare earth is one of them it stands steep: no snow lifts one pair there and not the next
    const ny = of.some((f) => f >= this.blocks) ? Math.min(v(4), STEEP * Math.hypot(nx, nz)) : v(4)
    const l = Math.hypot(nx, ny, nz) || 1
    const at: LandPoint = { x: v(0), y: v(1), z: v(2), nx: nx / l, ny: ny / l, nz: nz / l, under: v(6), near: v(7), shade: v(8), bank: v(9) }
    // (each two of them half and half: what is neatly laid together against the rest)
    const neat = of.filter((f) => this.neat(f)).length
    const part = (f: number): number => (neat % 3 === 0 ? 1 / 3 : 0.5 / (this.neat(f) ? neat : 3 - neat))
    return this.add(
      at,
      of.flatMap((f) => [f, part(f)]),
      3,
      false,
    )
  }
}
