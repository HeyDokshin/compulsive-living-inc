/** The lesson's card may be learnt anywhere: a player who went indoors with a task on is spoken to across the world. */
import { readFileSync } from 'node:fs'
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import scenes, { type Scenes } from '../../../src/plugins/scenes'
import { ROOMS_FROM } from '../../../src/engine/world/Interiors'
import type { Entity } from '@sdk'
import { fakeControl, fakeGame, nothing } from '../../helpers/fakeApi'

type System = { id: string; run(ctx: { dt: number; time: number }): void }

describe('a scene whose player has gone into a room during a task', () => {
  it('does not take the two of them close up from two places', async () => {
    const g = fakeGame()
    const systems: System[] = []
    g.services['player:control'] = { walking: false, stop: () => undefined, walkTo: () => false }
    const far: number[] = []
    const player = g.player(1)
    g.services['cutscene:talk'] = {
      begin: (e: Entity) => void far.push(Math.hypot(e.transform!.x - player.transform!.x, e.transform!.z - player.transform!.z)),
      end: () => undefined,
      show: () => undefined,
      line: () => undefined,
      typing: () => undefined,
      letter: () => undefined,
      away: false,
    }
    Object.assign(g.api.interiors!, { roomAt: (x: number) => (x >= ROOMS_FROM ? 'house:home' : null) })
    Object.assign(g.api, {
      control: fakeControl(),
      systems: { add: (s: System) => void systems.push(s) },
      input: { device: { value: 'keyboard' }, on: () => undefined, keyLabel: (a: string) => a },
      render: nothing,
      onDispose: () => undefined,
      log: { warn: () => undefined, error: () => undefined },
    })
    g.load(scenes)
    const kapa = g.spawn({ transform: { x: 12, y: 5, z: 10.5, rotY: 0 }, biped: { speed: 0 } } as never)
    const lesson = (JSON5.parse(readFileSync('content/crafting/scenes.scripts.json5', 'utf8')) as Array<{ id: string; steps: Array<{ task?: string }> }>)[0]!
    // from the card on
    const from = lesson.steps.findIndex((s) => s.task === 'crafting:learn')
    g.registry('scenes:scripts').register({ ...lesson, steps: lesson.steps.slice(from) } as never, 'test')
    let learnt = false
    void (g.services['scenes:play'] as Scenes).play('crafting:lesson', {
      actors: { kapa } as never,
      actions: { done: () => undefined },
      tasks: { 'crafting:learn': { check: () => learnt }, 'crafting:make': { check: () => false } },
    })
    const frame = async (dt: number) => {
      systems.find((s) => s.id === 'scene')!.run({ dt, time: 0 })
      for (let i = 0; i < 50; i++) await Promise.resolve()
    }
    await frame(0.1)
    Object.assign(g.api.interiors!, { current: 'house:home' })
    Object.assign(player.transform!, { x: ROOMS_FROM + 20, z: ROOMS_FROM + 20 })
    g.events.emit('interior:changed', { id: 'house:home' } as never)
    learnt = true
    await frame(0.1)
    await frame(2)
    await frame(0.1)
    expect(far.filter((d) => d > 50)).toEqual([])
  })
})
