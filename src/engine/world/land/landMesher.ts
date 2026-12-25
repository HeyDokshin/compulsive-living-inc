/**
 * The island drawn as land: flat ground with a soft outline (`contour.ts`), its terraces grassy banks
 * — turf rolling over the edge, a band of earth, a foot spreading onto the ground below — and shores
 * running down under the water. Layer by layer, so it is quick and needs little of the neighbours.
 * Pure: runs in a worker and in tests.
 */
import { tintAt, type MeshOutput } from '../mesher/mesher'
import { edgeAt, FAR, type Edge } from './contour'
import { sampleHillAndGrad, type HillSample } from './hills'
import { landGrid } from './landGrid'
import { landMaterials } from './landMaterials'
import { LandOut } from './landOut'
import { BANK_OUT, PIT_DEPTH, PIT_SHORT, ROWS, SHORE_OUT, SHORE_WIDTH, type LandInput } from './landParams'
import { landShore } from './landShore'
import { landSide } from './landSide'
import { landWaterMesher } from './landWater'
import { swellAt } from './swell'

export { LAND_PAD, type LandInput, type LandParams } from './landParams'

/** Where the outline runs between two samples: the vertices there, the way out, and the shore seen softly (`softAt`). */
interface Crossing {
  top: number
  wall: number
  x: number
  z: number
  nx: number
  nz: number
  under: boolean
  soft: { nx: number; nz: number; dx: number; dz: number }
}

export function meshLand(input: LandInput): MeshOutput {
  const { vol, sx, sy, sz, table, land: p } = input
  const k = Math.max(1, Math.round(p.subdiv)) | 1
  const grid = landGrid(input)
  const { LAYER, isLiquid, isSolid, solid, liquid, shut } = grid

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

  const { pair, material } = landMaterials(grid, input)
  const colorOf = (arr: Float32Array | undefined, b: number, c: number) => (arr && b * 3 + c < arr.length ? arr[b * 3 + c]! : 0.8)

  const side = landSide(grid, input)
  const { soft, softAt, wet, wetAt } = landShore(grid, side, input, y0, y1)

  const hills = input.hills
  const hillSample: HillSample = { h: 0, gx: 0, gz: 0 }
  const push = (px: number, py: number, pz: number, nx: number, ny: number, nz: number): number => {
    if (swell > 0 || hills) {
      // the ground rises and falls softly as a whole: its normals tilt with it
      let lift = 0
      let gx = 0
      let gz = 0
      if (swell > 0) {
        const s = swellAt(ox + px, oz + pz, swell, swellScale)
        lift += s
        gx += (swellAt(ox + px + 0.1, oz + pz, swell, swellScale) - s) / 0.1
        gz += (swellAt(ox + px, oz + pz + 0.1, swell, swellScale) - s) / 0.1
      }
      if (hills) {
        sampleHillAndGrad(hills, ox + px, oz + pz, hillSample)
        lift += hillSample.h
        gx += hillSample.gx
        gz += hillSample.gz
      }
      py += lift
      nx -= gx * ny
      nz -= gz * ny
      const l = Math.hypot(nx, ny, nz)
      nx /= l
      ny /= l
      nz /= l
    }
    ground.position.push(px, py, pz)
    ground.normal.push(nx, ny, nz)
    wetAt(px, py, pz)
    ground.wetness.push(wet.under, wet.near)
    return ground.detail.length
  }
  const paint = (out: number[], colors: Float32Array | undefined, b: number, px: number, pz: number, tinting: boolean, shade: number): void => {
    const tinted = tinting && tint && table.tint![b] === 1 ? tintAt(tint, tint.origin[0] + px, tint.origin[1] + pz) : null
    for (let c = 0; c < 3; c++) out.push(colorOf(colors, b, c) * (tinted ? tinted[c]! : 1) * shade)
  }
  const slotOf = (slots: Int16Array | undefined, b: number) => (slots && b < slots.length ? slots[b]! : -1)
  /** A point of the ground's top: its materials, and the border between them. */
  const topVertex = (px: number, py: number, pz: number, nx: number, ny: number, nz: number, y: number, shade: number): number => {
    const v = push(px, py, pz, nx, ny, nz)
    material(px, y, pz)
    paint(ground.color, table.topColor, pair.lo, px, pz, true, shade)
    paint(ground.color2, table.topColor, pair.hi, px, pz, true, shade)
    ground.detail.push(slotOf(table.detailTop, pair.lo))
    ground.mat2.push(slotOf(table.detailTop, pair.hi), pair.t)
    ground.bank.push(0)
    return v
  }
  /** A point of a bank: the turf of its top over the bare side, `earth` of the latter (0…1, up to 2 where a spade has cut it), after `face` there. */
  const bankVertex = (
    px: number,
    py: number,
    pz: number,
    nx: number,
    ny: number,
    nz: number,
    topY: number,
    y: number,
    earth: number,
    shade: number,
  ): number => {
    const v = push(px, py, pz, nx, ny, nz)
    material(px, y, pz)
    const side = pair.t > 0.5 ? pair.hi : pair.lo
    if (topY !== y) material(px, topY, pz)
    const turf = (pair.t > 0.5 ? pair.hi : pair.lo) || side
    paint(ground.color, table.topColor, turf, px, pz, true, shade)
    paint(ground.color2, table.sideColor, side || turf, px, pz, false, shade)
    ground.detail.push(slotOf(table.detailTop, turf))
    ground.mat2.push(slotOf(table.detailSide, side || turf), earth)
    ground.bank.push(1 + at0.down * (1 + (PIT_SHORT - 1) * run.pit))
    return v
  }

  // --- layer by layer ------------------------------------------------------------------------------
  // corners' masks, for corners −1 … s + 1
  const MX = sx + 3
  const MZ = sz + 3
  let masks = new Uint8Array(MX * MZ)
  let above = new Uint8Array(MX * MZ)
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
  // each crossing: its top vertex, the first vertex of its column down the bank, and whether the bank goes on up
  const crossings: Crossing[] = []
  const coord = (c: number) => (c + 0.5) / k
  const e: Edge = { d: 0, nx: 0, nz: 0 }
  const measure = (m: Uint8Array, px: number, pz: number): Edge => {
    const i = Math.floor(px + 0.5)
    const j = Math.floor(pz + 0.5)
    return edgeAt(m[i + 1 + (j + 1) * MX]!, px - i, pz - j, e)
  }
  /** The bank at a point: where it begins and ends, whether it goes into water and whether it is the wall of a pit (0…1). */
  const run = { top: 0, bottom: 0, shore: 0, pit: 0 }
  const runAt = (y: number, px: number, pz: number): void => {
    const i = Math.floor(px + 0.5)
    const j = Math.floor(pz + 0.5)
    let w = 0
    run.top = run.bottom = run.shore = run.pit = 0
    for (let s = 0; s < 4; s++) {
      // the two cells either side of a middle of the corner's square
      const ax = s === 1 || s === 3 ? (s === 1 ? i : i - 1) : i - 1
      const az = s === 0 || s === 2 ? (s === 0 ? j - 1 : j) : j - 1
      const bx = s === 1 || s === 3 ? ax : i
      const bz = s === 1 || s === 3 ? j : az
      const sa = solid(ax, y, az)
      if (sa === solid(bx, y, bz)) continue
      const hx = sa ? ax : bx
      const hz = sa ? az : bz
      const lx = sa ? bx : ax
      const lz = sa ? bz : az
      let t = y
      while (t < sy && solid(hx, t + 1, hz) && !solid(lx, t + 1, lz)) t++
      let b = y
      while (b > 0 && solid(hx, b - 1, hz) && !solid(lx, b - 1, lz)) b--
      const mx = s === 1 ? i + 0.5 : s === 3 ? i - 0.5 : i
      const mz = s === 0 ? j - 0.5 : s === 2 ? j + 0.5 : j
      const d = Math.hypot(px - mx, pz - mz)
      const g = 1 / (d * d + 1e-9)
      run.top += (t + 1) * g
      run.bottom += b * g
      const sea = liquid(lx, t, lz)
      run.shore += (sea ? 1 : 0) * g
      run.pit += (!sea && t + 1 - b <= PIT_DEPTH && (shut(lx, y, lz, 1, 0) || shut(lx, y, lz, 0, 1)) ? 1 : 0) * g
      w += g
    }
    if (!w) {
      run.top = y + 1
      run.bottom = y
      return
    }
    run.top /= w
    run.bottom /= w
    run.shore /= w
    run.pit /= w
  }
  /** How far a bank's face is out from the outline at height h. */
  const outAt = (h: number): number => {
    const down = run.top - h
    const up = h - run.bottom
    const foot = Math.max(0, 1 - up / 0.55)
    const bank = Math.min(BANK_OUT, down * p.lean + p.foot * foot * foot)
    return bank + (Math.min(SHORE_OUT, down * p.shoreLean) - bank) * run.shore
  }
  /** How far the edge of the ground bends down, `d` from the outline. */
  const bend = (d: number): number => {
    const inner = Math.max(0, 1 - d / p.lipWidth)
    const shore = Math.max(0, 1 - d / SHORE_WIDTH)
    return p.lip * inner * inner * (1 - run.shore) + p.shoreDrop * shore * shore * run.shore
  }

  /** A point of the bank below a crossing of layer y at height h, after `runAt` there: where it lies and faces. */
  const at0 = { x: 0, h: 0, z: 0, down: 0, nx: 0, ny: 0, nz: 0 }
  const face = (c: Crossing, y: number, h: number): void => {
    // a shore's bed faces the water as a whole, not cell by cell (else it folds at every one)
    const sure = Math.hypot(c.soft.nx, c.soft.nz) * run.shore
    let fx = c.nx + (c.soft.nx - c.nx) * sure
    let fz = c.nz + (c.soft.nz - c.nz) * sure
    const fl = Math.hypot(fx, fz) || 1
    fx /= fl
    fz /= fl
    const lip = h === y + 1 && !c.under
    // the lip: right at the outline, rounded over
    const o = lip ? 0 : outAt(h)
    const slope = (outAt(h - 0.06) - outAt(h + 0.06)) / 0.12
    // the turf's round shoulder at the top
    const ny = lip ? 4 / 3 : slope + 0.9 * Math.max(0, 1 - (run.top - h) / 0.4)
    const l = Math.hypot(1, ny)
    at0.x = c.x + c.soft.dx + fx * o
    at0.h = lip ? h - bend(0) : h
    at0.z = c.z + c.soft.dz + fz * o
    // (below the lip)
    at0.down = Math.max(0, (c.under ? run.top : y + 1) - bend(0) - at0.h)
    at0.nx = fx / l
    at0.ny = ny / l
    at0.nz = fz / l
  }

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
        return (lat[n] = topVertex(x + soft.dx, h, z + soft.dz, nx, ny, nz, y, shadeAt(n)))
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
        softAt(x, z)
        const c: Crossing = { top: -1, wall: -1, x, z, nx, nz, under, soft: { ...soft } }
        face(c, y, y + 1)
        c.top = topVertex(at0.x, at0.h, at0.z, at0.nx, at0.ny, at0.nz, y, under ? 1 - p.ao : 1 + (p.rim ?? 0) * (1 - run.shore))
        crossings.push(c)
        return (map[n] = crossings.length - 1)
      }
      const wallOf = (id: number): number => {
        const c = crossings[id]!
        if (c.wall !== -1) return c.wall
        runAt(y, c.x, c.z)
        const high = run.top - run.bottom
        const rim = c.under ? y + 1 : y + 1 - bend(0)
        // under water a bank is bare, and so is what a spade has cut
        const turf = (Math.min(high * p.turf, p.turfMax) * (1 - run.shore) + 0.12 * run.shore) * (1 - run.pit)
        for (let r = 0; r <= ROWS; r++) {
          // (below the lip, however far it bends: a row as high as the lip's own rim would stand up over the lawn as a dark ridge)
          face(c, y, r === 0 ? y + 1 : y + (rim - y) * (1 - r / ROWS))
          const h = at0.h
          // (the lip is turf whatever lies below: the same cover as the ground it ends)
          const earth = r === 0 && !c.under ? 0 : Math.max(0, Math.min(1, 0.5 + (run.top - h - turf) / 0.9)) * (1 - run.pit) + 2 * run.pit
          const shade =
            1 + (p.rim ?? 0) * 0.6 * Math.max(0, 1 - (run.top - h) / 0.35) * (1 - run.shore) - p.ao * Math.max(0, 1 - (h - run.bottom) / 0.5) * (1 - run.shore)
          const topY = Math.max(y, Math.round(run.top) - 1)
          const v = bankVertex(at0.x, h, at0.z, at0.nx, at0.ny, at0.nz, topY, y, earth, shade)
          if (r === 0) c.wall = v
        }
        return c.wall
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
            ground.index.push(a, d, c, a, c, b)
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
          if (top) for (let s = 2; s < poly.length; s++) ground.index.push(poly[0]!, poly[s - 1]!, poly[s]!)
          for (const [a, b] of pieces) {
            const va = wallOf(a)
            const vb = wallOf(b)
            for (let r = 0; r < ROWS; r++) ground.index.push(va + r, va + r + 1, vb + r + 1, va + r, vb + r + 1, vb + r)
          }
        }
    }
    meshWater(y, masks)
    const t = masks
    masks = above
    above = t
  }

  return { opaque: ground.buffers(false), transparent: water.buffers(true) }
}
