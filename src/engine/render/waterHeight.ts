import { DataTexture, RedFormat } from 'three'
import { CHUNK_SIZE as N, type VoxelWorld } from '../world/VoxelWorld'

/** Height of exposed water, one byte per column. Zero denotes dry ground.
 * Scan only changed chunks, including when a different island reuses the dimensions. */
export class WaterHeight {
  texture: DataTexture | null = null
  private chunks?: VoxelWorld['chunks']
  private versions: number[] = []
  private liquid?: Uint8Array
  update(w: VoxelWorld, liquid: Uint8Array) {
    if (!this.texture || this.chunks !== w.chunks || this.liquid !== liquid) {
      this.dispose()
      this.chunks = w.chunks
      this.liquid = liquid
      this.texture = new DataTexture(new Uint8Array(w.sizeX * w.sizeZ), w.sizeX, w.sizeZ, RedFormat)
    }
    const pixels = this.texture.image.data!
    let changed = false
    for (let i = 0; i < w.chunks.length; i++) {
      const c = w.chunks[i]!
      if (this.versions[i] === c.version) continue
      this.versions[i] = c.version
      changed = true
      for (let z = 0; z < N; z++)
        for (let x = 0; x < N; x++) {
          let level = 0
          for (let y = w.height - 1; y >= 0; y--) {
            const id = c.data[x + N * (z + N * y)]!
            if (id === 0) continue
            if (liquid[id] === 1) level = Math.min(255, y + 1)
            break
          }
          pixels[c.cx * N + x + (c.cz * N + z) * w.sizeX] = level
        }
    }
    if (changed) this.texture.needsUpdate = true
    return this.texture
  }
  dispose() {
    this.texture?.dispose()
    this.texture = null
    this.versions = []
    this.chunks = undefined
    this.liquid = undefined
  }
}
