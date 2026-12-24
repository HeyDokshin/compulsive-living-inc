import { expect, it } from 'vitest'
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'
import { KIND_OPAQUE } from '../../../src/engine/world/mesher/mesher'

it('MesherPool reports worker/capacity stats and meshes via synchronous fallback when Worker is absent', async () => {
  const { MesherPool } = await import('../../../src/engine/world/mesher/MesherPool')
  const pool = new MesherPool(2)
  try {
    expect(pool.stats()).toEqual({ workers: 0, inFlight: 0, capacity: 2 })
    const w = new VoxelWorld()
    w.reset(1, 1, 4)
    w.set(2, 1, 2, 1)
    const table = { kind: new Uint8Array([0, KIND_OPAQUE]), tiles: new Float32Array(48).fill(0.5), liquid: new Uint8Array(2) }
    const out = await pool.mesh({ vol: w.paddedVolume(0), sx: 16, sy: 4, sz: 16, aoCurve: [0.4, 0.6, 0.8, 1] }, 1, table)
    expect(out.opaque.index.length / 6).toBe(6)
    expect(pool.stats()).toEqual({ workers: 0, inFlight: 0, capacity: 2 })
  } finally {
    pool.dispose()
  }
})
