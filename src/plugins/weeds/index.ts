/**
 * Weeds: tufts of grass come up on the lawns a few each morning (also on days one was away), up to
 * a limit. Pull one up — the action key, whatever is in the hands — and it goes into the pockets
 * as weeds (sold for a little). Nothing can be put down where a weed grows: no furniture, no
 * dropped thing, no seed or sapling (the `place:blocked` hook); walking through is fine.
 */
import { definePlugin, z, type Entity } from '@sdk'
import { chooseSpots, growToday } from './spots'

declare module '@sdk' {
  interface Components {
    /** A weed in the lawn, and the day it came up. */
    weed?: { day: number }
  }
}

const Config = z.object({
  /** New weeds each morning, and how many the island holds at most. */
  perDay: z.number().int().min(0).max(40).default(5).meta({ step: 1 }),
  max: z.number().int().min(0).max(300).default(36).meta({ step: 1 }),
  /** Weeds on a new island (and on one saved before weeds existed). */
  start: z.number().int().min(0).max(300).default(14).meta({ step: 1 }),
  /** Surface blocks they come up on. */
  growsOn: z.string().default('#core:flora_soil'),
  /** Cells kept free along the island's edge. */
  margin: z.number().int().min(0).max(16).default(4).meta({ step: 1 }),
})

const WEED = 'weeds:weed'
const ITEM = 'weeds:weeds'

export default definePlugin({
  id: 'weeds',
  version: '0.1.0',
  description: 'Сорняки: каждый день прорастают, их можно выдернуть; на них ничего не поставить',
  dependsOn: ['items'],

  setup(api) {
    const cfg = api.config.define(Config)
    api.components.define('weed', z.object({ day: z.number().int() }))
    const blocks = api.registry('blocks')
    const items = () => api.services.get('items:inventory')

    // --- where weeds are: one per cell, indexed as they come and go -------------------------------
    const key = (x: number, z: number) => x * 65536 + z
    const byCell = new Map<number, Entity>()
    const cellOf = (e: Entity) => key(Math.floor(e.transform!.x), Math.floor(e.transform!.z))
    const weeds = api.entities.world.with('weed', 'transform')
    const offAdd = weeds.onEntityAdded.subscribe((e) => void byCell.set(cellOf(e), e))
    const offRemove = weeds.onEntityRemoved.subscribe((e) => {
      const k = cellOf(e)
      if (byCell.get(k) === e) byCell.delete(k)
    })
    for (const e of weeds) byCell.set(cellOf(e), e)
    api.onDispose(() => (offAdd(), offRemove()))

    const weedAt = (x: number, y: number, z: number): Entity | undefined => {
      const e = byCell.get(key(x, z))
      return e && Math.floor(e.transform!.y + 0.01) === y ? e : undefined
    }
    api.hooks.tap('place:blocked', (b, { x, y, z }) => b || !!weedAt(x, y, z))

    // --- growing ---------------------------------------------------------------------------------
    const canGrow = (x: number, z: number) => {
      const w = api.world
      const y = w.surfaceY(x, z)
      if (y <= 0 || !blocks.isTagged(w.getBlock(x, y - 1, z), cfg.growsOn)) return false
      if (w.getBlock(x, y, z) !== w.AIR || w.getBlock(x, y + 1, z) !== w.AIR) return false
      if (w.blockerAt(x, z) || api.hooks.run('movement:blocked', false, { x, y, z })) return false
      if (byCell.has(key(x, z))) return false
      for (const e of api.entities.world.with('transform')) if (Math.floor(e.transform.x) === x && Math.floor(e.transform.z) === z) return false
      return true
    }
    const grow = (count: number, day: number) => {
      if (count <= 0) return
      const w = api.world
      for (const c of chooseSpots({ seed: w.seed, day, sizeX: w.sizeX, sizeZ: w.sizeZ, want: count, margin: cfg.margin, tries: count * 60, ok: canGrow })) {
        api.entities.spawn(WEED, {
          transform: { x: c.x + 0.5, y: w.surfaceY(c.x, c.z), z: c.z + 0.5, rotY: (((c.x * 7 + c.z * 13) % 8) * Math.PI) / 4 },
          weed: { day },
        })
      }
    }

    // days that went by inside a room: the island's world isn't loaded then, they grow on the way out
    let owed = 0
    api.save.register<{ owed: number }>({ version: 1, save: () => ({ owed }), load: (d) => void (owed = d.owed) })
    const onIsland = () => api.interiors.current === null
    const morning = (day: number) => {
      if (!onIsland()) return void owed++
      grow(growToday(byCell.size, cfg.perDay, cfg.max), day)
    }
    api.events.on('session:started', () => {
      if (!api.save.hasData && onIsland()) grow(Math.min(cfg.start, cfg.max), api.time.dayIndex)
    })
    api.events.on('time:day', ({ dayIndex }) => morning(dayIndex))
    api.events.on('interior:changed', ({ id }) => {
      if (id !== null || !owed) return
      for (let i = owed; i > 0; i--) grow(growToday(byCell.size, cfg.perDay, cfg.max), api.time.dayIndex - i + 1)
      owed = 0
    })
    // the ground under one dug away, built over or paved: the weed goes with it
    api.events.on('world:blockChanged', ({ x, y, z }) => {
      const e = byCell.get(key(x, z))
      if (!e || !onIsland()) return
      const at = Math.floor(e.transform!.y + 0.01)
      if ((y === at - 1 && !blocks.isTagged(api.world.getBlock(x, y, z), cfg.growsOn)) || (y === at && api.world.getBlock(x, y, z) !== api.world.AIR))
        api.entities.despawn(e)
    })

    // --- pulling up ------------------------------------------------------------------------------
    api.registry('interactions').register({
      id: 'weeds:pull',
      entity: 'weed',
      priority: 80, // before putting a thing down there (the weed goes first), after picking things up
      anim: 'pickup',
      sound: 'weeds:pull',
      particles: 'weeds:pull',
      label: 'Выдернуть сорняк',
      run: (ctx) => {
        const target = ctx.target!
        const t = target.transform!
        api.entities.despawn(target)
        if (items().add(ctx.actor, ITEM, 1) > 0) items().spawnDrop(ITEM, 1, t.x, t.y, t.z)
      },
    })

    api.commands.register({
      name: 'weeds',
      description: 'Сорняки: сколько их (weeds grow N — вырастить ещё N)',
      usage: '[grow N]',
      run: ([what, n]) => {
        if (what === 'grow') grow(Number(n ?? cfg.perDay), api.time.dayIndex + byCell.size)
        return `сорняков: ${byCell.size}`
      },
    })
  },
})
