/**
 * The island drawn as land: flat ground with a soft outline (`contour.ts`), its terraces grassy banks
 * — turf rolling over the edge, a band of earth, a foot spreading onto the ground below — and shores
 * running down under the water. Layer by layer, so it is quick and needs little of the neighbours.
 * Pure: runs in a worker and in tests.
 */
import type { MeshOutput } from '../mesher/mesher'
import { bankBend, bankFaceAt, bankRun, bankRunAt } from './bank'
import { edgeAt, FAR, toSquare, type Edge } from './contour'
import { sampleHillAndGrad, type HillSample } from './hills'
import { LandFaces, Lattice, type LandPoint } from './landFaces'
import { landGrid } from './landGrid'
import { landMaterials } from './landMaterials'
import { LandOut } from './landOut'
import { SHORE_WIDTH, type LandInput } from './landParams'
import { landShore } from './landShore'
import { landSide } from './landSide'
import { landWalls, type Crossing } from './landWalls'
import { landWaterMesher } from './landWater'
import { layAt, NO_SHELVES, shelfAt, type GroundLay, type ShelfHit } from './shelf'
import { swellAt } from './swell'

export { LAND_PAD, type LandInput, type LandParams } from './landParams'

export function meshLand(input: LandInput): MeshOutput {
  const { vol, sx, sy, sz, table, land: p } = input
  const k = Math.max(1, Math.round(p.subdiv)) | 1
  const grid = landGrid(input)
  const { LAYER, isLiquid, isSolid, solid } = grid

  const ground = new LandOut()
  const water = new LandOut()
  const ox = input.origin?.[0] ?? 0
  const oz = input.origin?.[1] ?? 0
  const swell = p.swell ?? 0
  const swellScale = p.swellScale ?? 0.2
  const tint = input.tint && input.tint.strength > 0 && table.tint ? input.tint : undefined

  // --- the layers with something to draw ---------------------------------------------------------
  let y0 = sy
  let y1 = -1
  for (let y = 0; y < sy; y++) {
    const a = (y + 1) * LAYER
    for (let i = 0; i < LAYER; i++) {
      const b = vol[a + i]!
      // ground with something other than ground over or beside it, or water
      if (b && (isLiquid[b] || (isSolid[b] && !isSolid[vol[a + i + LAYER]!]))) {
        y0 = Math.min(y0, y)
        y1 = Math.max(y1, y)
        break
      }
    }
  }
  // a pit's walls go down past the lowest open top
  for (let y = y0 - 1; y >= 0; y--) {
    const a = (y + 1) * LAYER
    let open = false
    let any = false
    for (let i = 0; i < LAYER; i++)
      if (isSolid[vol[a + i]!]) any = true
      else open = true
    if (!open || !any) break
    y0 = y
  }
  if (y1 < 0) return { opaque: ground.buffers(false), transparent: water.buffers(true) }

  const side = landSide(grid, input)
  const { soft, softAt, wet, wetAt } = landShore(grid, side, input, y0, y1)

  const { hills, shelves = NO_SHELVES } = input
  const lay: GroundLay = { swell, swellScale, hills, shelves }
  const hillSample: HillSample = { h: 0, gx: 0, gz: 0 }
  const shelf: ShelfHit = { w: 0, level: 0 }
  const point: LandPoint = { x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, under: 0, near: 0, shade: 1, bank: 0 }
  /** A bank's foot goes this far into the bent edge of the ground it stands on (blocks). */
  const HOLLOW = 0.06

  /** A point of the land over its blocks: the ground rises and falls softly as a whole, its normals tilt with it. */
  const place = (px: number, py: number, pz: number, nx: number, ny: number, nz: number): LandPoint => {
    if (swell > 0 || hills) {
      const wx = ox + px
      const wz = oz + pz
      let lift = 0
      let gx = 0
      let gz = 0
      if (shelves.length && shelfAt(shelves, wx, wz, shelf).w > 0) {
        lift = layAt(lay, wx, wz)
        gx = (layAt(lay, wx + 0.1, wz) - lift) / 0.1
        gz = (layAt(lay, wx, wz + 0.1) - lift) / 0.1
      } else {
        if (swell > 0) {
          lift = swellAt(wx, wz, swell, swellScale)
          gx = (swellAt(wx + 0.1, wz, swell, swellScale) - lift) / 0.1
          gz = (swellAt(wx, wz + 0.1, swell, swellScale) - lift) / 0.1
        }
        if (hills) {
          sampleHillAndGrad(hills, wx, wz, hillSample)
          lift += hillSample.h
          gx += hillSample.gx
          gz += hillSample.gz
        }
      }
      py += lift
      nx -= gx * ny
      nz -= gz * ny
      const l = Math.hypot(nx, ny, nz)
      nx /= l
      ny /= l
      nz /= l
    }
    wetAt(px, py, pz)
    return Object.assign(point, { x: px, y: py, z: pz, nx, ny, nz, under: wet.under, near: wet.near, shade: 1, bank: 0 })
  }

  // --- layer by layer ------------------------------------------------------------------------------
  // corners' masks, for corners −1 … s + 1
  const MX = sx + 3
  const MZ = sz + 3
  let masks = new Uint8Array(MX * MZ)
  let above = new Uint8Array(MX * MZ)
  let below = new Uint8Array(MX * MZ)
  const readMasks = (y: number, out: Uint8Array): boolean => {
    let any = false
    for (let j = -1; j <= sz + 1; j++)
      for (let i = -1; i <= sx + 1; i++) {
        const m = (solid(i - 1, y, j - 1) ? 1 : 0) | (solid(i, y, j - 1) ? 2 : 0) | (solid(i - 1, y, j) ? 4 : 0) | (solid(i, y, j) ? 8 : 0)
        out[i + 1 + (j + 1) * MX] = m
        if (m) any = true
      }
    return any
  }
  // fine samples 0 … s·k, at (c + ½) / k
  const NX = sx * k + 1
  const NZ = sz * k + 1
  const dist = new Float32Array(NX * NZ)
  const distUp = new Float32Array(NX * NZ)
  const lat = new Int32Array(NX * NZ)
  const crossX = new Int32Array(NX * NZ)
  const crossZ = new Int32Array(NX * NZ)
  const crossings: Crossing[] = []
  // the points of the land and the triangles between them, each of two materials
  const materials = landMaterials(grid, input)
  const faces = new LandFaces(ground, table, tint)
  const tops = new Lattice(materials, NX, NZ, k, false)
  const overs = new Map<number, Lattice>()
  const over = (y: number): Lattice => {
    let l = overs.get(y)
    if (!l) overs.set(y, (l = new Lattice(materials, NX, NZ, k, true, y)))
    return l
  }
  const mix = new Float64Array(32)
  const near = new Int32Array(4)
  /** A point of the ground's top, between two samples or at one. */
  const topPoint = (ax: number, az: number, bx: number, bz: number, t: number, shade: number, at: LandPoint): number => {
    at.shade = shade
    const n = tops.between(ax, az, bx, bz, t, mix)
    return faces.add(at, mix, n, n > 1 && tops.round(ax, az, bx, bz, near) > 2)
  }
  const walls = landWalls({ input, faces, over, place })
  const coord = (c: number) => (c + 0.5) / k
  const e: Edge = { d: 0, nx: 0, nz: 0 }
  const measure = (m: Uint8Array, px: number, pz: number): Edge => {
    const i = Math.floor(px + 0.5)
    const j = Math.floor(pz + 0.5)
    return edgeAt(m[i + 1 + (j + 1) * MX]!, px - i, pz - j, e)
  }
  const run = bankRun()
  /** How much of the edge's bend is left at the last point asked (`runAt`): none on a shelf of that ground. */
  let bent = 1
  const runAt = (y: number, px: number, pz: number): void => {
    bankRunAt(grid, sy, y, px, pz, run)
    bent = shelves.length ? 1 - shelfAt(shelves, ox + px, oz + pz, shelf, y + 1).w : 1
  }
  /** What stands at a corner of the land has the whole of its cell under it, on every layer alike: `soft` is moved by that. */
  const squareUp = (px: number, pz: number): void => {
    const { w } = shelfAt(shelves, ox + px, oz + pz, shelf)
    if (w <= 0) return
    const i = Math.floor(px + 0.5)
    const j = Math.floor(pz + 0.5)
    toSquare(masks[i + 1 + (j + 1) * MX]!, px - i, pz - j, e)
    soft.dx += e.nx * w
    soft.dz += e.nz * w
  }
  const bend = (d: number): number => bankBend(p, d, run.shore) * bent

  const meshWater = landWaterMesher({ grid, side, input, water, k, NX, NZ, coord, measure, soft, softAt })
  readMasks(y0, masks)
  for (let y = y0; y <= y1; y++) {
    const anyUp = readMasks(y + 1, above)
    let some = false
    for (let cz = 0; cz < NZ; cz++)
      for (let cx = 0; cx < NX; cx++) {
        const n = cx + cz * NX
        const d = measure(masks, coord(cx), coord(cz)).d
        dist[n] = d
        if (d > 0) some = true
        distUp[n] = anyUp ? measure(above, coord(cx), coord(cz)).d : -FAR
      }
    if (some) {
      tops.move(y)
      lat.fill(-1)
      crossX.fill(-1)
      crossZ.fill(-1)
      crossings.length = 0
      // dark at the foot of the next bank, light along the lip of this one
      const shadeAt = (n: number) => 1 - p.ao * Math.max(0, 1 + distUp[n]! / FAR) + (p.rim ?? 0) * Math.max(0, 1 - dist[n]! / p.lipWidth)
      const latVertex = (cx: number, cz: number): number => {
        const n = cx + cz * NX
        if (lat[n] !== -1) return lat[n]!
        const x = coord(cx)
        const z = coord(cz)
        let h = y + 1
        let nx = 0
        let nz = 0
        let ny = 1
        const d = dist[n]!
        if (d < SHORE_WIDTH) {
          const { nx: ex, nz: ez } = measure(masks, x, z)
          runAt(y, x, z)
          const b = bend(d)
          const slope = (bend(Math.max(0, d - 0.05)) - bend(d + 0.05)) * 10
          h -= b
          nx = ex * slope
          nz = ez * slope
          const l = Math.hypot(nx, 1, nz)
          nx /= l
          nz /= l
          ny = 1 / l
        }
        softAt(x, z)
        return (lat[n] = topPoint(cx, cz, cx, cz, 0, shadeAt(n), place(x + soft.dx, h, z + soft.dz, nx, ny, nz)))
      }
      /** The outline between two samples, one on land and one off it. */
      const crossing = (ax: number, az: number, bx: number, bz: number): number => {
        const map = ax === bx ? crossZ : crossX
        const n = Math.min(ax, bx) + Math.min(az, bz) * NX
        if (map[n] !== -1) return map[n]!
        const da = dist[ax + az * NX]!
        const db = dist[bx + bz * NX]!
        const t = da / (da - db)
        let x = coord(ax) + (coord(bx) - coord(ax)) * t
        let z = coord(az) + (coord(bz) - coord(az)) * t
        let { nx, nz, d } = measure(masks, x, z)
        // where two corners' squares meet the outline runs through the middle of their side and faces
        // straight out of its cell, whichever way it bends next: the layers above and below agree
        const side = ax === bx ? x : z
        if (Math.abs(side - Math.floor(side) - 0.5) < 1e-6) {
          if (ax === bx) ((z = Math.round(z)), (nx = 0), (nz = Math.sign(bz - az)))
          else ((x = Math.round(x)), (nx = Math.sign(bx - ax)), (nz = 0))
          d = measure(masks, x, z).d
        }
        runAt(y, x, z)
        // the ground ends exactly where the bank's first row lies, and faces the same way: snow lifts both alike
        const under = anyUp && measure(above, x, z).d > d - 1e-4
        // (how far inside the ground below: at its edge that ground is bent down, and the foot would stand over a gap)
        const inside = y > y0 ? measure(below, x, z).d : FAR
        const hollow = run.shore === 0 && inside > d + 1e-4 && inside < p.lipWidth ? p.lip + HOLLOW : 0
        softAt(x, z)
        if (shelves.length) squareUp(x, z)
        bankFaceAt(p, grid, x, z, ox, oz, run)
        const c: Crossing = { top: -1, wall: -1, x, z, nx, nz, under, hollow, soft: { ...soft }, run: { ...run }, bend: bend(0), from: [ax, az, bx, bz], t }
        walls.face(c, y, y + 1)
        const { at } = walls
        c.top = topPoint(...c.from, t, under ? 1 - p.ao : 1 + (p.rim ?? 0) * (1 - run.shore), place(at.x, at.h, at.z, at.nx, at.ny, at.nz))
        crossings.push(c)
        return (map[n] = crossings.length - 1)
      }
      for (let cz = 0; cz < NZ - 1; cz++)
        for (let cx = 0; cx < NX - 1; cx++) {
          const n = cx + cz * NX
          const i00 = dist[n]! > 0
          const i10 = dist[n + 1]! > 0
          const i11 = dist[n + 1 + NX]! > 0
          const i01 = dist[n + NX]! > 0
          if (!i00 && !i10 && !i11 && !i01) continue
          const all = i00 && i10 && i11 && i01
          const hidden = distUp[n]! > 0 && distUp[n + 1]! > 0 && distUp[n + 1 + NX]! > 0 && distUp[n + NX]! > 0
          if (all) {
            if (hidden) continue
            const a = latVertex(cx, cz)
            const b = latVertex(cx + 1, cz)
            const c = latVertex(cx + 1, cz + 1)
            const d = latVertex(cx, cz + 1)
            faces.quad(a, b, c, d)
            continue
          }
          // round the cell: the samples on land and the outline's crossings
          const poly: number[] = []
          let out = -1
          let into = -1
          const CX = [cx, cx, cx + 1, cx + 1]
          const CZ = [cz, cz + 1, cz + 1, cz]
          const IN = [i00, i01, i11, i10]
          // (no ground where the bank goes straight on up)
          let top = false
          const pieces: Array<[number, number]> = []
          for (let s = 0; s < 4; s++) {
            const t = (s + 1) % 4
            if (IN[s]) {
              poly.push(latVertex(CX[s]!, CZ[s]!))
              if (!(distUp[CX[s]! + CZ[s]! * NX]! > 0)) top = true
            }
            if (IN[s] === IN[t]) continue
            const id = IN[s] ? crossing(CX[s]!, CZ[s]!, CX[t]!, CZ[t]!) : crossing(CX[t]!, CZ[t]!, CX[s]!, CZ[s]!)
            if (!crossings[id]!.under) top = true
            poly.push(crossings[id]!.top)
            if (IN[s]) out = id
            else if (out !== -1) (pieces.push([out, id]), (out = -1))
            else into = id
          }
          if (out !== -1 && into !== -1) pieces.push([out, into])
          if (top) for (let s = 2; s < poly.length; s++) faces.tri(poly[0]!, poly[s - 1]!, poly[s]!)
          for (const [a, b] of pieces) {
            const [ca, cb] = [crossings[a]!, crossings[b]!]
            walls.wall(ca, cb, y)
            walls.fringe(ca, cb, y)
          }
        }
    }
    meshWater(y, masks)
    const t = below
    below = masks
    masks = above
    above = t
  }

  return { opaque: ground.buffers(false), transparent: water.buffers(true) }
}
