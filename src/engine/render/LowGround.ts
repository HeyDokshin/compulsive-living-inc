/**
 * The least height of the island's solid ground round each cell (pure): what surely hides things behind it, however
 * its edges are rounded. Water, plants, decks and what a plugin draws hide nothing. Kept by chunk and worked out
 * again where the blocks changed.
 */
import { CHUNK_SIZE, type VoxelWorld } from '../world/VoxelWorld'

export type GroundWorld = Pick<VoxelWorld, 'chunks' | 'chunksX' | 'chunksZ' | 'sizeX' | 'sizeZ' | 'height'>

export class LowGround {
  /** Per cell (x + z · sizeX): the top of its highest solid block. */
  private tops = new Uint8Array(0)
  /** …and the least of it and the eight cells round it. */
  low = new Uint8Array(0)
  sizeX = 0
  sizeZ = 0
  /** The chunks' versions `tops` were read at. */
  private read = new Int32Array(0)
  private chunks: unknown = null
  /** Goes up when a height changed. */
  version = 0

  /** Read what changed. `solid`: can one not see through this block (by number)? */
  sync(world: GroundWorld, solid: (block: number) => boolean): void {
    if (this.chunks !== world.chunks || this.sizeX !== world.sizeX || this.sizeZ !== world.sizeZ) {
      this.chunks = world.chunks
      this.sizeX = world.sizeX
      this.sizeZ = world.sizeZ
      this.tops = new Uint8Array(this.sizeX * this.sizeZ)
      this.low = new Uint8Array(this.sizeX * this.sizeZ)
      this.read = new Int32Array(world.chunks.length).fill(-1)
      this.version++
    }
    for (let i = 0; i < world.chunks.length; i++) {
      const c = world.chunks[i]!
      if (this.read[i] === c.version) continue
      this.read[i] = c.version
      if (this.readChunk(c.cx * CHUNK_SIZE, c.cz * CHUNK_SIZE, c.data, world.height, solid)) this.version++
    }
  }

  /** Read every chunk again (what is solid changed). */
  reset(): void {
    this.read.fill(-1)
  }

  private readChunk(x0: number, z0: number, data: Uint16Array, height: number, solid: (block: number) => boolean): boolean {
    let changed = false
    for (let z = 0; z < CHUNK_SIZE; z++)
      for (let x = 0; x < CHUNK_SIZE; x++) {
        let y = height - 1
        while (y >= 0) {
          const block = data[x + z * CHUNK_SIZE + y * CHUNK_SIZE * CHUNK_SIZE]!
          if (block !== 0 && solid(block)) break
          y--
        }
        const at = x0 + x + (z0 + z) * this.sizeX
        if (this.tops[at] === y + 1) continue
        this.tops[at] = y + 1
        changed = true
      }
    if (!changed) return false
    for (let z = Math.max(0, z0 - 1); z <= Math.min(this.sizeZ - 1, z0 + CHUNK_SIZE); z++)
      for (let x = Math.max(0, x0 - 1); x <= Math.min(this.sizeX - 1, x0 + CHUNK_SIZE); x++) this.low[x + z * this.sizeX] = this.leastRound(x, z)
    return true
  }

  private leastRound(x: number, z: number): number {
    // (the edge of the map: the sea is past it)
    if (x === 0 || z === 0 || x === this.sizeX - 1 || z === this.sizeZ - 1) return 0
    let least = 255
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) least = Math.min(least, this.tops[x + dx + (z + dz) * this.sizeX]!)
    return least
  }

  /** The least height of solid ground round world (x, z); 0 past the island. */
  at(x: number, z: number): number {
    const cx = Math.floor(x)
    const cz = Math.floor(z)
    return cx < 0 || cz < 0 || cx >= this.sizeX || cz >= this.sizeZ ? 0 : this.low[cx + cz * this.sizeX]!
  }
}
