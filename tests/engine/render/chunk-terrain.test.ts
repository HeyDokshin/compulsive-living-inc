/** The ground coming in: old jobs dropped after an island switch, failures bounded, the veil held until it is drawn. */
import { expect, it, vi } from 'vitest'
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'
import { ChunkRenderer, waitForTerrain } from '../../../src/engine/render/ChunkRenderer'
import { MesherStalled } from '../../../src/engine/world/mesher/MesherPool'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

const uniforms = createSceneUniforms()

it('rejects old terrain jobs after a same-size island switch and keeps the ground during edits', async () => {
  const world = new VoxelWorld()
  world.reset(2, 1, 8)
  const finish: Array<() => void> = []
  const empty = { index: new Uint16Array() }
  const pool = {
    capacity: 2,
    stats: () => ({ workers: 2 }),
    mesh: () => new Promise((resolve) => finish.push(() => resolve({ opaque: empty, transparent: empty }))),
  }
  const chunks = new ChunkRenderer(uniforms, world, { texture: null } as never, pool as never)
  chunks.update()
  world.reset(2, 1, 8)
  chunks.reset()
  chunks.update()
  expect(finish).toHaveLength(4)
  finish[0]!()
  finish[1]!()
  finish[2]!()
  await Promise.resolve()
  expect(chunks.terrainReady).toBe(false)
  finish[3]!()
  await Promise.resolve()
  expect(chunks.terrainReady).toBe(true)
  chunks.remeshAll()
  expect(chunks.pending).toBe(2)
  expect(chunks.terrainReady).toBe(true)
  chunks.dispose()
})

it('waits only for the visible terrain and bounds failures until an explicit retry', async () => {
  const world = new VoxelWorld()
  world.reset(2, 1, 8)
  const empty = { index: new Uint16Array() }
  let calls = 0
  const pool = {
    capacity: 1,
    stats: () => ({ workers: 1 }),
    mesh: async () => {
      calls++
      if (calls > 1 && calls <= 4) throw Error('failed job')
      return { opaque: empty, transparent: empty }
    },
  }
  const chunks = new ChunkRenderer(uniforms, world, { texture: null } as never, pool as never)
  chunks.inView = (x) => x < 16
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    chunks.update(8, 8)
    for (let i = 0; i < 8; i++) {
      await new Promise((r) => setTimeout(r, 0))
      chunks.update()
    }
    expect(calls).toBe(4)
    expect(chunks.terrainReady).toBe(true)
    chunks.inView = () => true
    expect(chunks.terrainReady).toBe(false)
    chunks.retryFailed()
    chunks.update()
    await Promise.resolve()
    expect(chunks.terrainReady).toBe(true)
  } finally {
    error.mockRestore()
    chunks.dispose()
  }
})

it('meshes again after a slow worker is replaced, without counting it against the chunk', async () => {
  const world = new VoxelWorld()
  world.reset(1, 1, 8)
  const empty = { index: new Uint16Array() }
  let calls = 0
  const pool = {
    capacity: 1,
    stats: () => ({ workers: 1 }),
    mesh: async () => {
      calls++
      if (calls <= 3) throw new MesherStalled()
      return { opaque: empty, transparent: empty }
    },
  }
  const chunks = new ChunkRenderer(uniforms, world, { texture: null } as never, pool as never)
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    for (let i = 0; i < 6; i++) {
      chunks.update(8, 8)
      await new Promise((r) => setTimeout(r, 0))
    }
    expect(calls).toBe(4)
    expect(chunks.terrainReady).toBe(true)
    expect(error).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalled()
  } finally {
    error.mockRestore()
    warn.mockRestore()
    chunks.dispose()
  }
})

it('holds the veil through slow progress, recovers one stall and requires two complete frames', async () => {
  let frames = 0
  const chunks = { meshedCount: 0, pending: 1, terrainReady: false, retryFailed: vi.fn(), recoverStalled: vi.fn() }
  vi.stubGlobal('document', { hidden: false })
  vi.stubGlobal('requestAnimationFrame', (next: FrameRequestCallback) => {
    frames++
    if (frames <= 6) chunks.meshedCount++
    if (frames === 11) chunks.terrainReady = true
    next(frames * 2000)
  })
  try {
    expect(await waitForTerrain(chunks, 1, () => frames !== 12)).toBe(true)
    expect(chunks.recoverStalled).toHaveBeenCalledTimes(1)
    expect(frames).toBe(14)
    chunks.terrainReady = false
    expect(await waitForTerrain(chunks, 1)).toBe(false)
    expect(chunks.recoverStalled).toHaveBeenCalledTimes(2)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('gives queued worker messages a chance after one long render frame', async () => {
  const chunks = { meshedCount: 0, pending: 3, terrainReady: false, retryFailed: vi.fn(), recoverStalled: vi.fn() }
  const times = [0, 16, 32, 48, 31048, 31064, 31080, 31096]
  let frame = 0
  vi.stubGlobal('document', { hidden: false })
  vi.stubGlobal('requestAnimationFrame', (next: FrameRequestCallback) => {
    if (frame === 5) chunks.meshedCount++
    if (frame >= 6) chunks.terrainReady = true
    next(times[frame++]!)
  })
  try {
    expect(await waitForTerrain(chunks, 25)).toBe(true)
    expect(chunks.recoverStalled).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllGlobals()
  }
})
