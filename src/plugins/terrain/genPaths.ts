/** Step 250: every part of the island big enough to live on can be walked to — stairs up the banks, bridges over the water. */
import { type WorldGenContext } from '@sdk'
import { type Config, td } from './genConfig'
import { NEIGHBOURS } from './genGrid'

/** Height a walker stands at in a column, or -1 if it can't stand there (water, sea). */
export function standHeight(ctx: WorldGenContext, i: number): number {
  const t = td(ctx)
  const deck = t.bridge?.[i] ?? 0
  if (deck > 0) return deck
  if (!t.land[i] || ctx.waterMap[i]! > ctx.heightMap[i]!) return -1
  return ctx.heightMap[i]!
}

/** 4-connected regions where neighbours differ by at most `step` in height. */
export function walkRegions(sizeX: number, sizeZ: number, height: (i: number) => number, step: number) {
  const label = new Int32Array(sizeX * sizeZ).fill(-1)
  const sizes: number[] = []
  for (let start = 0; start < label.length; start++) {
    if (label[start] !== -1 || height(start) < 0) continue
    const id = sizes.length
    let count = 0
    const queue = [start]
    label[start] = id
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head]!
      count++
      const x = i % sizeX
      const z = (i / sizeX) | 0
      const h = height(i)
      for (const [dx, dz] of NEIGHBOURS) {
        const nx = x + dx
        const nz = z + dz
        if (nx < 0 || nz < 0 || nx >= sizeX || nz >= sizeZ) continue
        const j = nx + nz * sizeX
        if (label[j] !== -1) continue
        const hj = height(j)
        if (hj < 0 || Math.abs(hj - h) > step) continue
        label[j] = id
        queue.push(j)
      }
    }
    sizes.push(count)
  }
  return { label, sizes }
}

/**
 * Make the island walkable: repeatedly join the biggest region to another one with
 * stairs (down a cliff, built on the lower side) or a bridge (straight over a river or pond).
 */
export function connect(ctx: WorldGenContext, cfg: Config): void {
  const t = td(ctx)
  const { sizeX, sizeZ } = ctx
  const n = sizeX * sizeZ
  const step = cfg.paths.step
  t.bridge = new Int16Array(n)
  t.stairs = new Uint8Array(n)
  t.stairsBuilt = 0
  t.bridgesBuilt = 0
  const rng = ctx.rng('connect')
  const h = (i: number) => standHeight(ctx, i)
  // raised land higher than a step is for ladders
  const stairs = ctx.tier <= step
  const inside = (x: number, z: number) => x >= 1 && z >= 1 && x < sizeX - 1 && z < sizeZ - 1

  let regions = walkRegions(sizeX, sizeZ, h, step)
  for (let iter = 0; iter < cfg.paths.maxConnectors; iter++) {
    const { label, sizes } = regions
    const main = sizes.indexOf(Math.max(...sizes))
    const big = (id: number) => id >= 0 && id !== main && sizes[id]! >= cfg.paths.minRegion
    if (main < 0 || !sizes.some((_, id) => big(id))) break

    // Cells of the main region in random order.
    const cells: number[] = []
    for (let i = 0; i < n; i++) if (label[i] === main) cells.push(i)
    for (let i = cells.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      ;[cells[i], cells[j]] = [cells[j]!, cells[i]!]
    }

    let done = false
    for (const a of cells) {
      const ax = a % sizeX
      const az = (a / sizeX) | 0
      for (const [dx, dz] of NEIGHBOURS) {
        if (tryBridge(ax, az, dx, dz) || (stairs && tryStairs(ax, az, dx, dz))) {
          done = true
          break
        }
      }
      if (done) break
    }
    if (!done) break
    regions = walkRegions(sizeX, sizeZ, h, step)

    function tryBridge(ax: number, az: number, dx: number, dz: number): boolean {
      const a = ctx.index(ax, az)
      const deck = h(a)
      for (let len = 1; len <= cfg.paths.maxBridge; len++) {
        const x = ax + dx * len
        const z = az + dz * len
        if (!inside(x, z)) return false
        const i = ctx.index(x, z)
        if (t.river[i]) {
          // the deck must sit above the water surface
          // the deck replaces the top water cell; it must not be under deeper water
          if (ctx.waterMap[i]! > deck || ctx.heightMap[i]! > deck - 1) return false
          continue
        }
        if (len === 1 || h(i) !== deck || !big(label[i]!)) return false
        // Build: two planks wide when the parallel line is also valid.
        const span = (ox: number, oz: number) => {
          const out: number[] = []
          for (let m = 1; m < len; m++) {
            const j = ctx.index(ax + dx * m + ox, az + dz * m + oz)
            if (!t.river[j] || ctx.waterMap[j]! > deck) return null
            out.push(j)
          }
          return out
        }
        const main0 = span(0, 0)!
        const side = span(dz, dx) ?? span(-dz, -dx) ?? []
        for (const j of [...main0, ...side]) t.bridge![j] = deck
        t.bridgesBuilt!++
        return true
      }
      return false
    }

    function tryStairs(ax: number, az: number, dx: number, dz: number): boolean {
      const a = ctx.index(ax, az)
      const bx = ax + dx
      const bz = az + dz
      if (!inside(bx, bz)) return false
      const b = ctx.index(bx, bz)
      const ha = h(a)
      const hb = h(b)
      if (hb < 0 || !big(label[b]!) || Math.abs(ha - hb) <= step) return false
      // Stairs go on the lower side, walking away from the cliff.
      const [lowX, lowZ, high, low, sx, sz] = ha > hb ? [bx, bz, ha, hb, dx, dz] : [ax, az, hb, ha, -dx, -dz]
      const k = Math.ceil((high - low) / step) - 1 // steps between the cliff top and the lower ground
      const line = (ox: number, oz: number) => {
        const out: number[] = []
        for (let m = 0; m <= k; m++) {
          const x = lowX + sx * m + ox
          const z = lowZ + sz * m + oz
          if (!inside(x, z)) return null
          const j = ctx.index(x, z)
          if (h(j) !== low || t.river[j] || t.stairs![j] || t.bridge![j]) return null
          out.push(j)
        }
        return out
      }
      const first = line(0, 0)
      if (!first) return false
      const second = line(sz, sx) ?? line(-sz, -sx)
      for (const cellsLine of [first, second]) {
        if (!cellsLine) continue
        for (let m = 0; m < k; m++) {
          const j = cellsLine[m]!
          ctx.heightMap[j] = high - step * (m + 1)
          t.stairs![j] = 1
        }
      }
      t.stairsBuilt!++
      return true
    }
  }
  const big = regions.sizes.filter((s) => s >= cfg.paths.minRegion)
  t.regions = big.length
}
