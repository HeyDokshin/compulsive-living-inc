/** Blocks edited in the game (a mod's, in the editor) are drawn anew wherever the player is, and the island with them. */
import { DataTexture } from 'three'
import { expect, it } from 'vitest'
import { orQuiet, quietPage } from '../../../src/engine/headless/quiet'
import { ChunkRenderer } from '../../../src/engine/render/ChunkRenderer'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { BlockPalette } from '../../../src/engine/world/BlockPalette'
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'

quietPage()

/** Chunks to be meshed after the atlas was made anew, on the island and in the room. */
async function remeshed(inRoom: boolean) {
  const { Game } = await import('../../../src/engine/Game')
  const palette = new BlockPalette()
  const [land, room] = [new VoxelWorld(palette), new VoxelWorld(palette)]
  land.reset(8, 8, 32)
  room.reset(2, 2, 32)
  const atlas = { texture: new DataTexture(new Uint8Array(4), 1, 1), table: {}, tableVersion: 1, rebuild: () => Promise.resolve(true), detail: {} } as never
  // (nobody meshes here: what is to be done stays to be seen)
  const pool = { capacity: 0, stats: () => ({ workers: 1 }), cancel: () => {} } as never
  const uniforms = createSceneUniforms()
  const island = new ChunkRenderer(uniforms, land, atlas, pool)
  const chunks = inRoom ? new ChunkRenderer(uniforms, room, atlas, pool, island) : island
  for (const w of [land, room]) w.dirty.clear()
  const game = orQuiet({ atlasScheduled: false, renderer: orQuiet({ atlas, island, chunks }), world: { voxels: inRoom ? room : land } })
  Game.prototype.scheduleAtlas.call(game as never)
  await new Promise((done) => setTimeout(done, 20))
  return { island: land.dirty.size, room: room.dirty.size }
}

it('on the island: all of it', async () => {
  expect(await remeshed(false)).toEqual({ island: 64, room: 0 })
})
it('in a room: the room, and the island one comes out to', async () => {
  expect(await remeshed(true)).toEqual({ island: 64, room: 4 })
})
