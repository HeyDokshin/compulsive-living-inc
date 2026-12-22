/**
 * Pure voxel water-flow solver (A3, zero three.js imports).
 *
 * When a player digs a trench below sea level next to water, water floods into the trench
 * cell-by-cell (`maxPerTick` per tick) so you can watch it fill. When a trench is sealed off
 * from the ocean/river, small isolated puddles drain back out cleanly. Water the island was made
 * with (whatever was not dug) is a source: it never drains, and comes back where it was lost.
 */

export interface WaterWorld {
  readonly sizeX: number
  readonly sizeZ: number
  /** First air Y above the sea (water occupies y < sea). */
  readonly sea: number
  get(x: number, y: number, z: number): string
  set(x: number, y: number, z: number, block: string): boolean
  isAir(block: string): boolean
  isLiquid(block: string): boolean
  /** Was the ground of this cell dug out? Land is never made dry below the sea: any other open cell there was water. */
  isDug(x: number, y: number, z: number): boolean
}

export interface FlowChange {
  x: number
  y: number
  z: number
  kind: 'fill' | 'drain'
}

/** Water passes at corners too: the land's outline is drawn open between two cells that touch there (`contour.ts`). */
const AROUND: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
]

/** Pack (x, y, z) into a numeric key (safe for islands up to 4096×64×4096). */
const cellKey = (x: number, y: number, z: number) => `${x},${y},${z}`

/**
 * Queued water flood & isolated-puddle drain solver.
 * Feed `notify(x, y, z)` whenever a block changes, then call `step(world, waterBlock, airBlock, maxPerTick)` each tick.
 */
export class WaterFlow {
  private queue: Array<{ x: number; y: number; z: number }> = []
  private queued = new Set<string>()
  /** Max connected water cells treated as a drainable player-dug puddle when sealed off from sea/river. */
  private readonly maxDrainPocket: number

  constructor(maxDrainPocket = 48) {
    this.maxDrainPocket = maxDrainPocket
  }

  get pending(): number {
    return this.queue.length
  }

  clear(): void {
    this.queue.length = 0
    this.queued.clear()
  }

  /** Enqueue a changed cell and its immediate neighbors for flood/drain checks. */
  notify(x: number, y: number, z: number, sea: number, sizeX: number, sizeZ: number): void {
    this.push(x, y, z, sea, sizeX, sizeZ)
    for (const [dx, dz] of AROUND) this.push(x + dx, y, z + dz, sea, sizeX, sizeZ)
    this.push(x, y - 1, z, sea, sizeX, sizeZ)
    this.push(x, y + 1, z, sea, sizeX, sizeZ)
  }

  /** Look a whole island over (one just loaded): every open cell below the sea is checked with the next steps. */
  survey(world: WaterWorld): void {
    for (let z = 0; z < world.sizeZ; z++)
      for (let x = 0; x < world.sizeX; x++)
        for (let y = world.sea - 1; y >= 1 && world.isAir(world.get(x, y, z)); y--) this.push(x, y, z, world.sea, world.sizeX, world.sizeZ)
  }

  private push(x: number, y: number, z: number, sea: number, sizeX: number, sizeZ: number): void {
    if (x < 0 || z < 0 || x >= sizeX || z >= sizeZ || y < 1 || y >= sea) return
    const k = cellKey(x, y, z)
    if (this.queued.has(k)) return
    this.queued.add(k)
    this.queue.push({ x, y, z })
  }

  /**
   * Process up to `maxPerTick` water transitions (flood or drain).
   * Returns the list of cells that changed so the plugin can trigger splashes/sounds.
   */
  step(world: WaterWorld, waterBlock: string, airBlock: string, maxPerTick = 4): FlowChange[] {
    const changes: FlowChange[] = []
    let budget = Math.max(1, maxPerTick)
    while (this.queue.length > 0 && budget > 0) {
      const c = this.queue.shift()!
      this.queued.delete(cellKey(c.x, c.y, c.z))
      if (c.y < 1 || c.y >= world.sea || c.x < 0 || c.z < 0 || c.x >= world.sizeX || c.z >= world.sizeZ) continue
      const cur = world.get(c.x, c.y, c.z)

      if (world.isAir(cur)) {
        if (!world.isDug(c.x, c.y, c.z) || this.hasWaterSource(world, c.x, c.y, c.z)) {
          if (world.set(c.x, c.y, c.z, waterBlock)) {
            changes.push({ x: c.x, y: c.y, z: c.z, kind: 'fill' })
            budget--
            for (const [dx, dz] of AROUND) this.push(c.x + dx, c.y, c.z + dz, world.sea, world.sizeX, world.sizeZ)
            this.push(c.x, c.y - 1, c.z, world.sea, world.sizeX, world.sizeZ)
          }
        }
      } else if (world.isLiquid(cur)) {
        // Check if this water cell belongs to a tiny sealed-off puddle (all of it dug: no sea, river or pond in it)
        const pocket = this.findSealedPocket(world, c.x, c.y, c.z)
        if (pocket) {
          for (const p of pocket) {
            if (budget <= 0) {
              this.push(p.x, p.y, p.z, world.sea, world.sizeX, world.sizeZ)
              continue
            }
            if (world.isLiquid(world.get(p.x, p.y, p.z)) && world.set(p.x, p.y, p.z, airBlock)) {
              changes.push({ x: p.x, y: p.y, z: p.z, kind: 'drain' })
              budget--
            }
          }
        }
      }
    }
    return changes
  }

  private hasWaterSource(world: WaterWorld, x: number, y: number, z: number): boolean {
    // Ocean border below sea level always acts as an infinite water source
    if (x === 0 || z === 0 || x === world.sizeX - 1 || z === world.sizeZ - 1) return true
    if (y + 1 < world.sea && world.isLiquid(world.get(x, y + 1, z))) return true
    for (const [dx, dz] of AROUND) {
      const nx = x + dx
      const nz = z + dz
      if (nx < 0 || nz < 0 || nx >= world.sizeX || nz >= world.sizeZ) return true
      if (world.isLiquid(world.get(nx, y, nz))) return true
    }
    return false
  }

  /**
   * Flood-fill up to `maxDrainPocket + 1` connected liquid cells at `y` (or connected vertically).
   * If the component has a cell nobody dug (the sea, a river, a pond), touches the world border, has a
   * waterfall feeding from `y >= sea`, or exceeds `maxDrainPocket` cells, return null (do NOT drain).
   */
  private findSealedPocket(world: WaterWorld, sx: number, sy: number, sz: number): Array<{ x: number; y: number; z: number }> | null {
    const visited = new Set<string>([cellKey(sx, sy, sz)])
    const cells: Array<{ x: number; y: number; z: number }> = [{ x: sx, y: sy, z: sz }]
    let head = 0
    while (head < cells.length) {
      if (cells.length > this.maxDrainPocket) return null
      const cur = cells[head++]!
      if (!world.isDug(cur.x, cur.y, cur.z)) return null
      // Touching the island edge means connected to the ocean
      if (cur.x === 0 || cur.z === 0 || cur.x === world.sizeX - 1 || cur.z === world.sizeZ - 1) return null
      // Water coming from above sea level (a highland river/waterfall) is a natural source
      if (world.isLiquid(world.get(cur.x, cur.y + 1, cur.z)) && cur.y + 1 >= world.sea) return null
      for (const [dx, dz] of AROUND) {
        const nx = cur.x + dx
        const nz = cur.z + dz
        if (nx < 0 || nz < 0 || nx >= world.sizeX || nz >= world.sizeZ) return null
        if (!world.isLiquid(world.get(nx, cur.y, nz))) continue
        const k = cellKey(nx, cur.y, nz)
        if (visited.has(k)) continue
        visited.add(k)
        cells.push({ x: nx, y: cur.y, z: nz })
      }
      if (cur.y + 1 < world.sea && world.isLiquid(world.get(cur.x, cur.y + 1, cur.z))) {
        const k = cellKey(cur.x, cur.y + 1, cur.z)
        if (!visited.has(k)) {
          visited.add(k)
          cells.push({ x: cur.x, y: cur.y + 1, z: cur.z })
        }
      }
      if (cur.y > 1 && world.isLiquid(world.get(cur.x, cur.y - 1, cur.z))) {
        const k = cellKey(cur.x, cur.y - 1, cur.z)
        if (!visited.has(k)) {
          visited.add(k)
          cells.push({ x: cur.x, y: cur.y - 1, z: cur.z })
        }
      }
    }
    return cells
  }
}
