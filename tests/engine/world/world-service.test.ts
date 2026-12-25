/** The world as the game keeps it: when it is generated again, what furniture is to feet, and where it lies. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { WorldConfigSchema } from '../../../src/engine/engineConfig'
import { EventBus } from '../../../src/engine/events/EventBus'
import { Hooks } from '../../../src/engine/events/Hooks'
import { Registry } from '../../../src/engine/registry/Registry'
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'
import { WorldService } from '../../../src/engine/world/WorldService'
import { LIQUID_INSET } from '../../../src/engine/world/mesher/mesher'
import { Walking } from '../../../src/engine/world/land/walk'
import type { BlockDef, GameEvents, GameHooks } from '../../../src/engine/types'
import type { WorldGenStep } from '../../../src/engine/world/WorldGen'

beforeEach(() => {
  for (const say of ['log', 'warn', 'error'] as const) vi.spyOn(console, say).mockImplementation(() => {})
})

describe('WorldService', () => {
  it('regenerates when steps changed — unless the island must stay', async () => {
    const steps = new Registry<WorldGenStep>('worldgen')
    const run = vi.fn()
    const add = () => steps.register({ id: 't:step', order: 1, run: () => run() } as WorldGenStep, 'test')
    add()
    const w = new WorldService(
      { seed: 1, chunksX: 1, chunksZ: 1, height: 8 } as never,
      new Registry<BlockDef>('blocks'),
      steps,
      new EventBus<GameEvents>(),
      new Hooks<GameHooks>(),
    )
    await w.regenerate()
    steps.removeOwner('test')
    add() // the same step from reloaded code
    w.acceptSteps()
    expect(await w.regenerateIfStepsChanged()).toBe(false)
    expect(run).toHaveBeenCalledTimes(1)
    steps.removeOwner('test')
    add()
    expect(await w.regenerateIfStepsChanged()).toBe(true)
  })

  it('keeps generating after a failed generation (the queue must not stay rejected)', async () => {
    const cfg = WorldConfigSchema.parse({ chunksX: 1, chunksZ: 1, height: 8 })
    const steps = new Registry<WorldGenStep>('worldgen')
    steps.register({ id: 't:a', order: 1, run: () => undefined }, 'x')
    const ws = new WorldService(cfg, new Registry<BlockDef>('blocks'), steps, new EventBus<GameEvents>(), new Hooks<GameHooks>())
    // Make one generation crash outside the (already isolated) steps.
    const all = steps.all.bind(steps)
    let broken = true
    steps.all = () => {
      if (broken) {
        broken = false
        throw new Error('broken')
      }
      return all()
    }
    await expect(ws.regenerate()).rejects.toThrow('broken')
    await expect(ws.regenerate()).resolves.toBeUndefined()
  })
})

describe('furniture', () => {
  it('stands in the way like a block, and the space on it is for things, not feet', async () => {
    const blocks = new Registry<BlockDef>('blocks')
    blocks.register({ id: 't:floor', color: '#fff', solid: true } as BlockDef, 'test')
    blocks.register({ id: 't:table', color: '#fff', solid: true, furniture: true } as BlockDef, 'test')
    const w = new WorldService(
      { seed: 1, chunksX: 1, chunksZ: 1, height: 8 } as never,
      blocks,
      new Registry<WorldGenStep>('worldgen'),
      new EventBus<GameEvents>(),
      new Hooks<GameHooks>(),
    )
    await w.regenerate()
    for (let x = 0; x < 8; x++) w.setBlock(x, 0, 4, 't:floor')
    w.setBlock(4, 1, 4, 't:table') // a table across the way
    w.setBlock(6, 1, 4, 't:floor') // and a step of ground further on
    expect(w.isSolid(4, 1, 4)).toBe(true)
    expect(w.isFurniture(4, 1, 4)).toBe(true)
    expect(w.isFurniture(6, 1, 4)).toBe(false)
    // the engine's answer to `movement:blocked`: the cell on top of furniture is taken
    const ground = { top: (x: number, z: number) => w.surfaceY(x, z), thing: (x: number, z: number, y: number) => (w.isFurniture(x, y - 1, z) ? 0 : -1) }
    const walk = new Walking(ground, { radius: 0.3, step: 1, drop: 1 })
    const body = { x: 3.5, y: 1, z: 4.5 }
    for (let i = 0; i < 20; i++) walk.move(body, 0.1, 0)
    // walked up to the table, not onto it
    expect(body.x).toBeLessThan(3.75)
    // the same step of ground is climbed as before
    const hill = { x: 5.5, y: 1, z: 4.5 }
    for (let i = 0; i < 10; i++) walk.move(hill, 0.1, 0)
    expect(walk.floorAt(hill.x, hill.z)).toBe(2)
  })
})

describe('water', () => {
  it('is drawn a little under the top of its block, and nowhere where something lies over it', () => {
    const blocks = new Registry<BlockDef>('blocks')
    blocks.register({ id: 't:sand', solid: true } as BlockDef, 'test')
    blocks.register({ id: 't:deck', solid: true } as BlockDef, 'test')
    blocks.register({ id: 't:water', solid: false, tags: ['core:liquid'] } as BlockDef, 'test')
    const cfg = WorldConfigSchema.parse({ chunksX: 1, chunksZ: 1, height: 8 })
    const w = new WorldService(cfg, blocks, new Registry<WorldGenStep>('worldgen'), new EventBus<GameEvents>(), new Hooks<GameHooks>())
    w.voxels.reset(1, 1, 8)
    for (let x = 0; x < 3; x++) for (let y = 0; y < 4; y++) w.voxels.setId(x, y, 0, y ? 't:water' : 't:sand')
    w.voxels.setId(1, 4, 0, 't:deck')
    expect(w.waterY(0.7, 0.2)).toBe(4 - LIQUID_INSET)
    expect(w.waterY(1, 0)).toBeNull()
    expect(w.waterY(5, 5)).toBeNull()
  })
})

describe('VoxelWorld origin', () => {
  it('answers in world coordinates wherever the world lies', () => {
    const v = new VoxelWorld()
    v.reset(2, 2, 8)
    v.setOrigin(2048, 2048)
    expect(v.inBounds(0, 0, 0)).toBe(false)
    expect(v.inBounds(2048, 0, 2048)).toBe(true)
    expect(v.setId(2050, 1, 2060, 'a:stone')).toBe(true)
    expect(v.getId(2050, 1, 2060)).toBe('a:stone')
    expect(v.get(2, 1, 12)).toBe(0)
    expect(v.surfaceY(2050, 2060)).toBe(2)
  })
})
