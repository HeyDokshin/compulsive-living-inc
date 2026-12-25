/** The water of a layer: its surface up to (and a little under) the land's edge, and falls where nothing holds it. */
import { LIQUID_INSET } from '../mesher/mesher'
import type { Edge } from './contour'
import type { LandGrid } from './landGrid'
import type { LandOut } from './landOut'
import type { landSide } from './landSide'
import { FILM, FILM_END, MAX_DEPTH, ROWS, RUN_UP, SHORE_WIDTH, type LandInput } from './landParams'
import { swellAt } from './swell'

interface Deps {
  grid: LandGrid
  side: ReturnType<typeof landSide>
  input: LandInput
  water: LandOut
  /** Fine samples per block, and how many there are across the chunk. */
  k: number
  NX: number
  NZ: number
  coord: (c: number) => number
  /** The land's outline at a point, from the corners' masks of a layer. */
  measure: (masks: Uint8Array, px: number, pz: number) => Edge
  /** The shore seen softly (`landShore`). */
  soft: { dx: number; dz: number }
  softAt: (px: number, pz: number) => void
}

/** Once per chunk: the function that draws the water of layer `y`, given the land's masks of that layer. */
export function landWaterMesher({ grid, side, input, water, k, NX, NZ, coord, measure, soft, softAt }: Deps) {
  const { sx, sz, pad, land: p } = input
  const { solid, liquid } = grid
  const { hasOpen, sideAt } = side
  const ox = input.origin?.[0] ?? 0
  const oz = input.origin?.[1] ?? 0
  const swell = p.swell ?? 0
  const swellScale = p.swellScale ?? 0.2
  /** Share of the cells round a point (soft, over three blocks) that `test` says yes to. */
  function around(px: number, pz: number, test: (x: number, z: number) => number): number {
    const fx = px - 0.5
    const fz = pz - 0.5
    const ix = Math.floor(fx)
    const iz = Math.floor(fz)
    let sum = 0
    for (let dz = -1; dz <= 2; dz++)
      for (let dx = -1; dx <= 2; dx++) {
        const wx = dx === -1 ? 1 - (fx - ix) : dx === 2 ? fx - ix : 1
        const wz = dz === -1 ? 1 - (fz - iz) : dz === 2 ? fz - iz : 1
        const x = Math.max(-pad, Math.min(sx + pad - 1, ix + dx))
        const z = Math.max(-pad, Math.min(sz + pad - 1, iz + dz))
        sum += test(x, z) * wx * wz
      }
    return sum / 9
  }
  return function meshWater(y: number, masks: Uint8Array): void {
    const surface = (x: number, z: number) =>
      x >= -pad && z >= -pad && x < sx + pad && z < sz + pad && liquid(x, y, z) && !liquid(x, y + 1, z) && !solid(x, y + 1, z)
    let any = false
    for (let z = -1; z <= sz && !any; z++) for (let x = -1; x <= sx; x++) if (surface(x, z)) ((any = true), (x = sx + 1))
    if (!any) return
    const dry = hasOpen(y)
    const ids = new Int32Array(NX * NZ).fill(-1)
    const landAt = (x: number, z: number) => (solid(x, y, z) ? 1 : 0)
    const depthAt = (x: number, z: number) => {
      let d = 0
      while (d < MAX_DEPTH && liquid(x, y - d, z)) d++
      return d
    }
    const put = (x: number, h: number, z: number, nx: number, ny: number, nz: number): number => {
      const v = water.count
      const shore = around(x, z, landAt)
      water.position.push(x, h, z)
      water.normal.push(nx, ny, nz)
      // how far the water stands over the ground drawn at its edge: it thins out to nothing right where
      // the sand comes through (the land's own outline and bend, see `bend`)
      softAt(x, z)
      const d = measure(masks, x - soft.dx, z - soft.dz).d
      const t = Math.max(0, 1 - d / SHORE_WIDTH)
      const lean = Math.max(0.1, p.shoreLean)
      const low = LIQUID_INSET + swellAt(ox + x, oz + z, swell, swellScale)
      const over = p.shoreDrop - low + (d > 0 ? p.shoreDrop * (t * t - 1) : -d / lean)
      // (and how far it is from where one sees it end: ½ there, 1 from half a block out)
      const ends = low + FILM_END * FILM
      const end = ends < p.shoreDrop ? SHORE_WIDTH * (1 - Math.sqrt(Math.max(0, ends) / p.shoreDrop)) : (p.shoreDrop - ends) * lean
      water.color.push(Math.max(0, Math.min(1, over / FILM)), Math.max(0, Math.min(1, 0.5 + end - d)), 1)
      water.detail.push(shore)
      // the bed runs up to the shore: shallower the more land is round about
      water.wetness.push(Math.max(0.02, around(x, z, depthAt) * (1 - Math.min(1, shore * 1.7))), shore)
      return v
    }
    const point = (cx: number, cz: number): number => {
      const n = cx + cz * NX
      return ids[n] !== -1 ? ids[n]! : (ids[n] = put(coord(cx), y + 1 - LIQUID_INSET, coord(cz), 0, 1, 0))
    }
    for (let cz = 0; cz < NZ - 1; cz++)
      for (let cx = 0; cx < NX - 1; cx++) {
        const mx = (cx + 1) / k
        const mz = (cz + 1) / k
        const x = Math.floor(mx)
        const z = Math.floor(mz)
        let ok = surface(x, z)
        if (!ok && solid(x, y, z)) {
          // under the land's edge, as far as its outline may draw back
          for (let dz = -1; dz <= 1 && !ok; dz++)
            for (let dx = -1; dx <= 1; dx++)
              if (surface(x + dx, z + dz) && Math.hypot(Math.max(x + dx - mx, 0, mx - x - dx - 1), Math.max(z + dz - mz, 0, mz - z - dz - 1)) < RUN_UP)
                ok = true
          // not past the middle of a wall with a dry pit behind it: its far edge bends down below the water's level
          if (ok && dry) {
            // (the land there is drawn off its cells by as much as `soft`)
            softAt(mx, mz)
            ok = sideAt(y, mx - soft.dx, mz - soft.dz) >= 0.5
          }
        }
        if (!ok) continue
        const a = point(cx, cz)
        const b = point(cx + 1, cz)
        const c = point(cx + 1, cz + 1)
        const d = point(cx, cz + 1)
        water.index.push(a, d, c, a, c, b)
      }
    // falls: water with nothing beside it runs down to what lies below
    for (let z = 0; z < sz; z++)
      for (let x = 0; x < sx; x++) {
        if (!surface(x, z)) continue
        for (let s = 0; s < 4; s++) {
          const dx = s === 0 ? 1 : s === 1 ? -1 : 0
          const dz = s === 2 ? 1 : s === 3 ? -1 : 0
          if (solid(x + dx, y, z + dz) || liquid(x + dx, y, z + dz)) continue
          let b = y
          while (b > 0 && !solid(x + dx, b - 1, z + dz) && !liquid(x + dx, b - 1, z + dz)) b--
          const ax = dx ? x + (dx > 0 ? 1 : 0) : dz > 0 ? x : x + 1
          const az = dz ? z + (dz > 0 ? 1 : 0) : dx > 0 ? z + 1 : z
          const rows = (y + 1 - b) * ROWS
          const first = water.count
          for (let q = 0; q <= k; q++)
            for (let r = 0; r <= rows; r++) {
              const f = r / rows
              const o = 0.32 * Math.sqrt(f)
              const along = q / k
              const px = ax + (dx ? 0 : dz > 0 ? along : -along) + dx * o
              const pz = az + (dz ? 0 : dx > 0 ? -along : along) + dz * o
              const ny = r === 0 ? 0.7 : 0.15
              put(px, y + 1 - LIQUID_INSET - f * (y + 1 - LIQUID_INSET - b), pz, dx * 0.9, ny, dz * 0.9)
            }
          for (let q = 0; q < k; q++)
            for (let r = 0; r < rows; r++) {
              const v = first + q * (rows + 1) + r
              const w = v + rows + 1
              water.index.push(v, v + 1, w + 1, v, w + 1, w)
            }
        }
      }
  }
}
