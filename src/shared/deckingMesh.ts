/**
 * Boards, beams and nails as triangles, and what lies under them: the shade on the ground and the snow in the gaps
 * (pure: arrays, no three.js). Lengths are in blocks × `UNIT`: dyed things measure their patterns in twelfths of a block.
 */
import type { Board, DeckAt, Decking, DeckSizes, Way } from './decking'

export const UNIT = 12

export interface DeckFinish {
  /** The boards' upper edges are cut off this far (blocks). */
  chamfer: number
  /** How much lighter or darker than its wood a board may be (share). */
  tone: number
  /** The beams', the edge boards' and the nails' shade of the wood's colour. */
  under: number
  edge: number
  nail: number
  /** Half a nail's head (blocks). */
  nailSize: number
}
export interface MeshArrays {
  position: number[]
  normal: number[]
  color: number[]
  uv: number[]
  /** How far (blocks) from the open ends and sides: a0, a1, w0, w1; `CLOSED` where there is none. */
  rim: number[]
  index: number[]
}
/** Further from an open edge than anything asks. */
export const CLOSED = 9
/** Blocks a picture of the grain covers. */
const GRAIN = 2
/** Sides beside the top: an end cut across the grain is paler, a long side darker, both darker still at their foot. */
const PALE = 1.12
const SIDE = 0.92
const FOOT = 0.6
/** The middle of a nail's head beside its rim. */
const SHINE = 2.6

interface Plank {
  way: Way
  a0: number
  a1: number
  w0: number
  w1: number
  top: number
  low: number
  cut: number
  color: readonly number[]
  grain: number
  open?: Board['open']
  /** Its first end lies so far to the side, its other one as far to the other. */
  skew?: number
}

const empty = (): MeshArrays => ({ position: [], normal: [], color: [], uv: [], rim: [], index: [] })

/** What is laid from here on, about (ox, oz); `x`/`z` from along and across. */
class Laying {
  readonly out = empty()
  constructor(
    private readonly ox: number,
    private readonly oz: number,
  ) {}

  vertex(
    way: Way,
    a: number,
    y: number,
    w: number,
    na: number,
    ny: number,
    nw: number,
    c: readonly number[],
    k: number,
    u: number,
    v: number,
    rim: readonly number[],
  ): number {
    const { out } = this
    const x = way === 'x' ? a : w
    const z = way === 'x' ? w : a
    out.position.push((x - this.ox) * UNIT, y * UNIT, (z - this.oz) * UNIT)
    if (way === 'x') out.normal.push(na, ny, nw)
    else out.normal.push(nw, ny, na)
    out.color.push(c[0]! * k, c[1]! * k, c[2]! * k)
    out.uv.push(u / GRAIN, v / GRAIN)
    out.rim.push(rim[0]!, rim[1]!, rim[2]!, rim[3]!)
    return out.position.length / 3 - 1
  }
  /** Four corners in turn, the face towards the eye when they go round against the clock in (a, w) seen from above for way x. */
  quad(way: Way, a: number, b: number, c: number, d: number): void {
    // (along and across swap places: so does which side of a face is its front)
    if (way === 'x') this.out.index.push(a, b, c, a, c, d)
    else this.out.index.push(a, c, b, a, d, c)
  }

  /**
   * A plank: its top with cut edges, its four sides down to `low`; what lies on what is not seen has no bottom. It has
   * corners at every cell it passes: the rolling world bends it there as it bends the ground.
   */
  plank(p: Plank): void {
    const { way, a0, a1, w0, w1, top, low, cut, color, grain, open, skew = 0 } = p
    const at = (a: number, w: number, y: number, na: number, nw: number, k: number) => {
      const end = na !== 0
      const away = (is: boolean | undefined, d: number) => (is ? d : CLOSED)
      const rim = [away(open?.[0], a - a0), away(open?.[1], a1 - a), away(open?.[2], w - w0), away(open?.[3], w1 - w)]
      // (an end shows the rings cut through: the grain is drawn together there)
      const u = a + grain * 7 + (end ? top - y : 0)
      const v = (w + grain * 13) * (end ? 2.5 : 1) + (end ? 0 : top - y)
      return this.vertex(way, a, y, w + skew * (1 - (2 * (a - a0)) / (a1 - a0)), na, na || nw ? 0 : 1, nw, color, k, u, v, rim)
    }
    const stops = [a0 + cut]
    for (let a = Math.floor(a0) + 1; a < a1 - cut; a++) if (a > a0 + cut) stops.push(a)
    stops.push(a1 - cut)
    const north = stops.map((a) => at(a, w0 + cut, top, 0, 0, 1))
    const south = stops.map((a) => at(a, w1 - cut, top, 0, 0, 1))
    for (let i = 1; i < stops.length; i++) this.quad(way, north[i - 1]!, south[i - 1]!, south[i]!, north[i]!)
    /** A side along corners in turn (outside on the right of the way there), under the top's edge `over`. */
    const side = (corners: ReadonlyArray<readonly [number, number]>, na: number, nw: number, over: readonly number[]) => {
      const k = na ? PALE : SIDE
      const upper = corners.map(([a, w]) => at(a, w, top - cut, na, nw, k))
      const lower = corners.map(([a, w]) => at(a, w, low, na, nw, k * FOOT))
      for (let i = 1; i < corners.length; i++) {
        this.quad(way, over[i - 1]!, upper[i - 1]!, upper[i]!, over[i]!)
        this.quad(way, upper[i - 1]!, lower[i - 1]!, lower[i]!, upper[i]!)
      }
    }
    const along = [a0, ...stops.slice(1, -1), a1]
    const last = stops.length - 1
    side(
      [
        [a0, w0],
        [a0, w1],
      ],
      -1,
      0,
      [north[0]!, south[0]!],
    )
    side(
      along.map((a) => [a, w1] as const),
      0,
      1,
      south,
    )
    side(
      [
        [a1, w1],
        [a1, w0],
      ],
      1,
      0,
      [south[last]!, north[last]!],
    )
    side(along.map((a) => [a, w0] as const).reverse(), 0, -1, [...north].reverse())
  }

  /** A forged nail's head: four low faces, worn bright in the middle. */
  nail(way: Way, a: number, w: number, y: number, half: number, c: readonly number[]): void {
    const rim = [CLOSED, CLOSED, CLOSED, CLOSED]
    const tip = this.vertex(way, a, y + half * 0.45, w, 0, 1, 0, c, SHINE, 0, 0, rim)
    const at = (da: number, dw: number) => this.vertex(way, a + da * half, y - 0.001, w + dw * half, da * 0.6, 0.5, dw * 0.6, c, 1, 0, 0, rim)
    const corners = [at(-1, -1), at(-1, 1), at(1, 1), at(1, -1)]
    for (let i = 0; i < 4; i++) {
      const [p, q] = [corners[i]!, corners[(i + 1) % 4]!]
      if (way === 'x') this.out.index.push(tip, p, q)
      else this.out.index.push(tip, q, p)
    }
  }
}

/** Boards, beams and nails of what is laid, about (ox, oz). */
export function deckMesh(
  d: Decking,
  ox: number,
  oz: number,
  s: DeckSizes,
  f: DeckFinish,
  color: (look: string) => readonly [number, number, number],
): MeshArrays {
  const l = new Laying(ox, oz)
  const c = [0, 0, 0]
  for (const b of d.boards) {
    const wood = color(b.look)
    // each its own tone, some warmer, some greyer
    const k = 1 + (b.luck * 2 - 1) * f.tone
    const warm = ((b.luck * 37) % 1) * 2 - 1
    c[0] = wood[0] * k * (1 + warm * f.tone * 0.3)
    c[1] = wood[1] * k
    c[2] = wood[2] * k * (1 - warm * f.tone * 0.5)
    const { way, a0, a1, w0, w1, y, open } = b
    const skew = (((b.luck * 91) % 1) - 0.5) * s.gap * 0.3
    l.plank({ way, a0, a1, w0, w1, top: y, low: y - s.thick, cut: f.chamfer, color: c, grain: b.luck, open, skew })
    const iron = [wood[0] * f.nail, wood[1] * f.nail, wood[2] * f.nail]
    const third = (b.w1 - b.w0) * 0.24
    for (const a of b.nails) for (const w of [b.w0 + third, b.w1 - third]) l.nail(b.way, a, w, b.y, f.nailSize, iron)
  }
  for (const b of d.beams) {
    const wood = color(b.look)
    for (let i = 0; i < 3; i++) c[i] = wood[i]! * (b.edge ? f.edge : f.under)
    const { way, y } = b
    l.plank({
      way,
      a0: b.a0 + s.gap,
      a1: b.a1 - s.gap,
      w0: b.w - s.beam / 2,
      w1: b.w + s.beam / 2,
      top: y,
      low: y - s.drop,
      cut: 0.008,
      color: c,
      grain: (b.w * 0.37) % 1,
    })
  }
  return l.out
}

/** The shade boards throw on the ground under and round them: r, g, b, a per corner. */
export interface ShadeArrays {
  position: number[]
  color: number[]
  index: number[]
}

/** Over the cells from (x0, z0) up to (x1, z1): the shade on the ground, `wide` blocks out from under them and gone there; only where `ground` says it lies at that height. */
export function deckShade(
  at: DeckAt,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  ox: number,
  oz: number,
  dark: number,
  wide: number,
  above: number,
  ground: (x: number, z: number, y: number) => boolean,
): ShadeArrays {
  const out: ShadeArrays = { position: [], color: [], index: [] }
  const point = (x: number, y: number, z: number, a: number) => {
    out.position.push((x - ox) * UNIT, y * UNIT, (z - oz) * UNIT)
    out.color.push(1, 1, 1, a)
    return out.position.length / 3 - 1
  }
  const quad = (p: number, q: number, r: number, s: number) => out.index.push(p, q, r, p, r, s)
  for (let z = z0; z < z1; z++)
    for (let x = x0; x < x1; x++) {
      const c = at(x, z)
      if (!c || !ground(x, z, c.y)) continue
      const y = c.y + above
      const beside = (dx: number, dz: number) => !over(dx, dz) && ground(x + dx, z + dz, c.y)
      const over = (dx: number, dz: number) => at(x + dx, z + dz)?.y === c.y
      const nw = point(x, y, z, dark)
      const sw = point(x, y, z + 1, dark)
      const se = point(x + 1, y, z + 1, dark)
      const ne = point(x + 1, y, z, dark)
      quad(nw, sw, se, ne)
      const west = beside(-1, 0)
      const south = beside(0, 1)
      const east = beside(1, 0)
      const north = beside(0, -1)
      if (west) quad(point(x - wide, y, z, 0), point(x - wide, y, z + 1, 0), sw, nw)
      if (south) quad(sw, point(x, y, z + 1 + wide, 0), point(x + 1, y, z + 1 + wide, 0), se)
      if (east) quad(ne, se, point(x + 1 + wide, y, z + 1, 0), point(x + 1 + wide, y, z, 0))
      if (north) quad(point(x, y, z - wide, 0), nw, ne, point(x + 1, y, z - wide, 0))
      // round the corners
      const corner = (from: number, cx: number, cz: number, dx: number, dz: number) => {
        const p = point(cx + dx * wide, y, cz, 0)
        const m = point(cx + dx * wide * 0.7, y, cz + dz * wide * 0.7, 0)
        const q = point(cx, y, cz + dz * wide, 0)
        if (dx * dz > 0) out.index.push(from, m, p, from, q, m)
        else out.index.push(from, p, m, from, m, q)
      }
      if (west && north && beside(-1, -1)) corner(nw, x, z, -1, -1)
      if (west && south && beside(-1, 1)) corner(sw, x, z + 1, -1, 1)
      if (east && south && beside(1, 1)) corner(se, x + 1, z + 1, 1, 1)
      if (east && north && beside(1, -1)) corner(ne, x + 1, z, 1, -1)
    }
  return out
}

/** A flat sheet a little under the boards' tops, from edge to edge of them: the snow seen in their gaps. */
export function deckSnow(
  at: DeckAt,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  ox: number,
  oz: number,
  over: number,
  inset: number,
): { position: number[]; index: number[] } {
  const out = { position: [] as number[], index: [] as number[] }
  for (let z = z0; z < z1; z++)
    for (let x = x0; x < x1; x++) {
      const c = at(x, z)
      if (!c) continue
      const side = (dx: number, dz: number) => (at(x + dx, z + dz)?.y === c.y ? 0 : inset)
      const [w, e, n, s] = [x + side(-1, 0), x + 1 - side(1, 0), z + side(0, -1), z + 1 - side(0, 1)]
      const i = out.position.length / 3
      for (const [px, pz] of [
        [w, n],
        [w, s],
        [e, s],
        [e, n],
      ] as const)
        out.position.push((px - ox) * UNIT, (c.y + over) * UNIT, (pz - oz) * UNIT)
      out.index.push(i, i + 1, i + 2, i, i + 2, i + 3)
    }
  return out
}
