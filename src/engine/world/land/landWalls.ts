/**
 * The banks of the land: from the lip down, the turf hanging over in uneven tongues, bare rock and earth under it,
 * a foot spreading onto the ground below; tufts and roots along the turf's lower edge.
 */
import { valueNoise } from '../mesher/mesher'
import { bankOut, type BankRun } from './bank'
import { Side, type LandFaces, type LandPoint, type Lattice } from './landFaces'
import { PIT_SHORT, ROWS, TURF_FADE, type LandInput } from './landParams'

/** Where the outline runs between two samples: its point of the ground, the first of its column down the bank, the way out, and the shore seen softly (`softAt`). */
export interface Crossing {
  top: number
  wall: number
  x: number
  z: number
  nx: number
  nz: number
  /** Does the bank go on up over it? */
  under: boolean
  /** How far the ground under the bank's foot is bent down, near an edge of its own (0: it is not, or the bank goes on down). */
  hollow: number
  soft: { nx: number; nz: number; dx: number; dz: number }
  run: BankRun
  /** How far the ground is bent down at the lip. */
  bend: number
  /** The samples it lies between, and how far from the first. */
  from: readonly [number, number, number, number]
  t: number
}

interface Deps {
  input: LandInput
  faces: LandFaces
  /** The materials that hang over the banks whose top is in layer `y`. */
  over: (y: number) => Lattice
  /** The land's own rise at a point, its normal tilted with it, and how wet it is there. */
  place: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => LandPoint
}

/** The turf's edge: a row this far over it and one this far under: between them it folds back to the rock. */
const RIM_OVER = 0.015
const RIM_UNDER = 0.03
/** Tufts along a piece of the turf's edge (a third of a block) at most; how often a root hangs under it. */
const HANGING = 2.6
const ROOTS = 0.3
/** Points along a leaf or a root, and how wide it is at each. */
const JOINTS = 4
const WIDTHS = [0.7, 1, 0.75, 0]
/** Streams of the noise that says where a tuft is and what it is like. */
const TUFT_SEED = 211

export function landWalls({ input, faces, over, place }: Deps) {
  const { land: p, table } = input
  const ox = input.origin?.[0] ?? 0
  const oz = input.origin?.[1] ?? 0
  const at = { x: 0, h: 0, z: 0, down: 0, nx: 0, ny: 0, nz: 0, fx: 0, fz: 0 }
  /** The point of the bank below a crossing at height h of layer y, into `at`: where it lies and faces (`fx`, `fz`: level). */
  const face = (c: Crossing, y: number, h: number): void => {
    const { run } = c
    // a shore's bed faces the water as a whole, not cell by cell (else it folds at every one); so does a wall
    const sure = Math.hypot(c.soft.nx, c.soft.nz) * run.shore
    let fx = c.nx + (c.soft.nx - c.nx) * sure
    let fz = c.nz + (c.soft.nz - c.nz) * sure
    // (at the lip half of it)
    const even = Math.hypot(run.nx, run.nz) * (0.5 + 0.5 * Math.min(1, Math.max(0, (run.top - c.bend - h) / 0.4)))
    fx += (run.nx - fx) * even
    fz += (run.nz - fz) * even
    const fl = Math.hypot(fx, fz) || 1
    fx /= fl
    fz /= fl
    const lip = h === y + 1 && !c.under
    const x = c.x + c.soft.dx
    const z = c.z + c.soft.dz
    const wx = ox + x
    const wz = oz + z
    // the lip: right at the outline, rounded over
    const o = lip ? 0 : bankOut(p, run, h, wx, wz)
    // the turf's round shoulder at the top
    const ny = lip ? 4 / 3 : (bankOut(p, run, h - 0.06, wx, wz) - bankOut(p, run, h + 0.06, wx, wz)) / 0.12 + 0.9 * Math.max(0, 1 - (run.top - h) / 0.4)
    // (noses and hollows along the wall)
    const turn = lip ? 0 : ((bankOut(p, run, h, wx - fz * 0.12, wz + fx * 0.12) - bankOut(p, run, h, wx + fz * 0.12, wz - fx * 0.12)) / 0.24) * (1 - run.shore)
    const nx = fx + fz * turn
    const nz = fz - fx * turn
    const l = Math.hypot(nx, ny, nz)
    at.x = x + fx * o
    at.h = lip ? h - c.bend : h
    at.z = z + fz * o
    // (below the lip)
    at.down = Math.max(0, (c.under ? run.top : y + 1) - c.bend - at.h)
    at.nx = nx / l
    at.ny = ny / l
    at.nz = nz / l
    at.fx = fx
    at.fz = fz
  }

  const rows = new Float64Array(ROWS + 1)
  /** The heights of a column's rows in layer y, from `top` down: evenly, but where the turf ends two of them lie at its edge. */
  const rowsOf = (run: BankRun, y: number, top: number): void => {
    for (let r = 0; r <= ROWS; r++) rows[r] = y + (top - y) * (1 - r / ROWS)
    const high = run.rim + RIM_OVER
    const low = run.rim - RIM_UNDER
    if (!p.turfThick || run.shore > 0.5 || run.pit > 0.5 || high > top - 0.05 || low < y + 0.05) return
    const m = Math.max(1, Math.min(ROWS - 2, Math.round(((top - high) / (top - y)) * ROWS)))
    // (closer together where the turf rounds over)
    for (let r = 1; r <= m; r++) rows[r] = top - (top - high) * (1 - (1 - r / m) ** 1.6)
    for (let r = m + 1; r < ROWS; r++) rows[r] = low - ((low - y) * (r - m - 1)) / (ROWS - m - 1)
  }

  const mix = new Float64Array(32)
  const split = new Float64Array(32)
  const near = new Int32Array(6)
  /** The share of the bare side at height h of a bank: half of it where the turf ends. */
  const bareAt = (run: BankRun, h: number): number => 0.5 + (run.rim - h) / TURF_FADE

  /** The crossing's column of points down layer y; its first. */
  const wallOf = (c: Crossing, y: number): number => {
    if (c.wall !== -1) return c.wall
    const { run } = c
    const lattice = over(Math.max(y, Math.round(run.top) - 1))
    const n = lattice.between(...c.from, c.t, mix)
    const around = lattice.round(...c.from, near)
    const side = run.pit > 0.5 ? Side.Cut : Side.Bare
    const lip = run.top - c.bend
    rowsOf(run, y, c.under ? y + 1 : y + 1 - c.bend)
    for (let r = 0; r <= ROWS; r++) {
      // (below the lip, however far it bends: a row as high as the lip's own rim would stand up over the lawn as a dark ridge)
      face(c, y, r === 0 ? y + 1 : rows[r]!)
      const h = at.h
      const bare = bareAt(run, h)
      // (the lip is turf whatever lies below: the same cover as the ground it ends)
      const e = side === Side.Cut ? 1 : r === 0 && !c.under ? 0 : Math.max(0, Math.min(1, bare))
      for (let i = 0; i < n; i++) {
        split[i * 4] = faces.face(mix[i * 2]!, Side.Top)
        split[i * 4 + 1] = mix[i * 2 + 1]! * (1 - e)
        split[i * 4 + 2] = faces.face(mix[i * 2]!, side)
        split[i * 4 + 3] = mix[i * 2 + 1]! * e
      }
      const shade = 1 + (p.rim ?? 0) * Math.max(0, 1 - (lip - h) / 0.5) * (1 - run.shore) - p.ao * Math.max(0, 1 - (h - run.bottom) / 0.5) * (1 - run.shore)
      const v = place(at.x, h, at.z, at.nx, at.ny, at.nz)
      v.shade = shade
      v.bank = 1 + at.down * (1 + (PIT_SHORT - 1) * run.pit)
      // one material hangs over one bare side: a border like any. Two of each: the strongest alone, unless only their tops (or only their sides) are near
      const alone = around > 2 || (run.pit > 0 && run.pit < 1) || (around > 1 && side !== Side.Cut && bare > -0.4 && bare < 1.4)
      const id = faces.add(v, split, n * 2, alone)
      if (r === 0) c.wall = id
    }
    return c.wall
  }

  /** The bank between two crossings in layer y: its rows, and down into the hollow where it stands on the bent edge of the ground below. */
  const wall = (a: Crossing, b: Crossing, y: number): void => {
    const va = wallOf(a, y)
    const vb = wallOf(b, y)
    for (let r = 0; r < ROWS; r++) {
      faces.tri(va + r, va + r + 1, vb + r + 1)
      faces.tri(va + r, vb + r + 1, vb + r)
    }
    if (!a.hollow && !b.hollow) return
    const [la, lb] = [faces.under(va + ROWS, a.hollow), faces.under(vb + ROWS, b.hollow)]
    faces.tri(va + ROWS, la, lb)
    faces.tri(va + ROWS, lb, vb + ROWS)
  }

  const one = new Float64Array(2)
  const q = new Float64Array(JOINTS * 3)
  /** A narrow leaf along the points of `q`, from its root to its tip; `w`: half its width. */
  const strand = (of: number, sx: number, sz: number, w: number, nx: number, ny: number, nz: number, shade: number, tip: number, bank: number): void => {
    one[0] = of
    one[1] = 1
    let left = -1
    let right = -1
    for (let i = 0; i < JOINTS; i++) {
      const wide = WIDTHS[i]!
      const point = (side: number): number => {
        const v = place(q[i * 3]! + sx * w * side, q[i * 3 + 1]!, q[i * 3 + 2]! + sz * w * side, nx, ny, nz)
        v.shade = shade + ((tip - shade) * i) / (JOINTS - 1)
        v.bank = bank
        return faces.add(v, one, 1, true)
      }
      const l = point(-wide)
      const r = wide > 0 ? point(wide) : l
      if (i > 0) faces.free(left, right, r)
      if (i > 0 && wide > 0) faces.free(left, r, l)
      left = l
      right = r
    }
  }

  /** What hangs from the turf over a piece of the bank between two crossings, once a bank: in the layer its edge is in. */
  const fringe = (a: Crossing, b: Crossing, y: number): void => {
    const rim = (a.run.rim + b.run.rim) / 2
    if (!p.tufts || rim <= y || rim > y + 1) return
    const dry = 1 - Math.max(a.run.shore, b.run.shore, a.run.pit, b.run.pit)
    if (dry < 0.5) return
    const wx = ox + (a.x + b.x) / 2
    const wz = oz + (a.z + b.z) / 2
    const long = Math.hypot(a.x - b.x, a.z - b.z)
    let draw = 0
    const hash = (): number => valueNoise(Math.round(wx * 24) + draw * 131, Math.round(wz * 24) - draw * 57, TUFT_SEED + draw++)
    /** The bank at `s` of the way between the two, `off` over the turf's edge (below 0: under it). */
    const on = (s: number, off: number): void => {
      face(a, y, a.run.rim + off)
      const [x, h, z, fx, fz, down] = [at.x, at.h, at.z, at.fx, at.fz, at.down]
      face(b, y, b.run.rim + off)
      at.x = x + (at.x - x) * s
      at.h = h + (at.h - h) * s
      at.z = z + (at.z - z) * s
      at.down = down + (at.down - down) * s
      at.fx = fx + (at.fx - fx) * s
      at.fz = fz + (at.fz - fz) * s
      const l = Math.hypot(at.fx, at.fz) || 1
      at.fx /= l
      at.fz /= l
    }
    /** The block that hangs there, if it is living turf. */
    const block = (c: Crossing): number => {
      const n = over(Math.max(y, Math.round(c.run.top) - 1)).between(...c.from, c.t, mix)
      let best = 0
      for (let i = 1; i < n; i++) if (mix[i * 2 + 1]! > mix[best * 2 + 1]!) best = i
      return mix[best * 2]!
    }
    const [ba, bb] = [block(a), block(b)]
    /** A tuft: blades out of one root on the turf, `off` over its edge, fanning out and drooping down over it. */
    const tuft = (s: number, off: number, size: number, blades: number): void => {
      const id = s < 0.5 ? ba : bb
      if (table.tint?.[id] !== 1) return
      on(s, off)
      const { x, h, z, fx, fz, down } = at
      const face = faces.face(id, Side.Top)
      const light = 0.86 + 0.2 * hash()
      for (let k = 0; k < blades; k++) {
        const side = (k + 0.5) / blades - 0.5
        const lean = side * 1.5 + (hash() - 0.5) * 0.5
        const len = size * (0.55 + 0.75 * hash()) * (1 - Math.abs(side) * 0.5)
        const out = 0.16 + 0.22 * hash()
        const rx = x - fz * side * 0.07
        const rz = z + fx * side * 0.07
        // out of the turf in an arc: out first, then down
        for (let i = 0; i < JOINTS; i++) {
          const t = i / (JOINTS - 1)
          const far = out * 1.25 * (1 - (1 - t) ** 2) * len - 0.05 * (1 - t)
          const aside = lean * 0.55 * t * len
          q[i * 3] = rx + fx * far - fz * aside
          q[i * 3 + 1] = h + 0.05 * (1 - t) - (1 - Math.abs(lean) * 0.3) * t ** 1.7 * len
          q[i * 3 + 2] = rz + fz * far + fx * aside
        }
        const l = Math.hypot(1, 0.55)
        strand(face, -fz, fx, 0.01 + 0.009 * hash(), (fx - fz * lean * 0.4) / l, 0.55 / l, (fz + fx * lean * 0.4) / l, light * 0.9, light * 1.16, 1 + down)
      }
    }
    // (thick here, bare there: they grow in patches)
    const grown = Math.max(0, Math.min(1, valueNoise(wx * 0.9, wz * 0.9, TUFT_SEED) * 2 - 0.35))
    for (let i = Math.floor(HANGING * p.tufts * grown * Math.min(1, long * 3) + hash()); i > 0; i--)
      tuft(hash(), 0.03 + 0.08 * hash(), 0.2 + 0.16 * hash(), 4 + Math.floor(hash() * 3))
    if (hash() < ROOTS * p.tufts) {
      const s = hash()
      const len = Math.min(0.15 + 0.5 * hash(), rim - Math.max(a.run.bottom, b.run.bottom) - 0.1)
      if (len < 0.1) return
      const side = (hash() - 0.5) * 0.3
      for (let k = 0; k < JOINTS; k++) {
        const t = k / (JOINTS - 1)
        on(s, -0.02 - len * t)
        // (it winds a little)
        const aside = side * len * (2 * t + 0.5 * Math.sin(t * 5))
        q[k * 3] = at.x + at.fx * 0.02 - at.fz * aside
        q[k * 3 + 1] = at.h
        q[k * 3 + 2] = at.z + at.fz * 0.02 + at.fx * aside
      }
      strand(faces.face(s < 0.5 ? ba : bb, Side.Bare), -at.fz, at.fx, 0.006 + 0.006 * hash(), at.fx, 0.3, at.fz, 0.85, 0.7, 1 + at.down)
    }
  }
  return { at, face, wall, fringe }
}
