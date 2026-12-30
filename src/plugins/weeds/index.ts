/**
 * Weeds: tufts of grass come up on the lawns a few each morning (also on days one was away), up to
 * a limit. Pull one up — the action key, whatever is in the hands — and it goes into the pockets
 * as weeds (sold for a little). Nothing can be put down where a weed grows: no furniture, no
 * dropped thing, no seed or sapling (the `place:blocked` hook); walking through is fine.
 */
import { definePlugin, registerStrings, z, type Entity } from '@sdk'
import { onLand, outAtSea } from '@shared/onLand'
import { chooseSpots, growToday } from './spots'

registerStrings('en', {
  'Выдернуть сорняк': 'Pull the weed',
})

declare module '@sdk' {
  interface Components {
    /** A weed in the lawn, and the day it came up. */
    weed?: { day: number }
  }
}

const Config = z.object({
  /** New weeds each morning, and how many the island holds at most (per 1000 cells one can stand on). */
  perDayPer1000: z.number().min(0).max(10).default(0.79).meta({ label: 'a day per 1000 cells', step: 0.01 }),
  maxPer1000: z.number().min(0).max(50).default(5.7).meta({ label: 'at most per 1000 cells', step: 0.1 }),
  /** Weeds on a new island (and on one saved before weeds existed). */
  startPer1000: z.number().min(0).max(50).default(2.2).meta({ label: 'at the start per 1000 cells', step: 0.1 }),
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
  optionalDependsOn: ['terrain'],

  setup(api) {
    const cfg = api.config.define(Config)
    api.components.define('weed', z.object({ day: z.number().int() }))
    const blocks = api.registry('blocks')
    const items = () => api.services.get('items:inventory')

    // --- where weeds are: one per cell, indexed as they come and go -------------------------------
    const key = (x: number, z: number) => x * 65536 + z
    const byCell = new Map<number, Entity>()
    const cellOf = (e: Entity) => key(Math.floor(e.transform!.x), Math.floor(e.transform!.z))
    const weeds = api.entities.query('weed', 'transform')
    weeds.onAdded((e) => void byCell.set(cellOf(e), e))
    weeds.onRemoved((e) => {
      const k = cellOf(e)
      if (byCell.get(k) === e) byCell.delete(k)
    })
    for (const e of weeds) byCell.set(cellOf(e), e)

    const weedAt = (x: number, y: number, z: number): Entity | undefined => {
      const e = byCell.get(key(x, z))
      return e && Math.floor(e.transform!.y + 0.01) === y ? e : undefined
    }
    api.hooks.tap('place:blocked', (b, { x, y, z }) => b || !!weedAt(x, y, z))

    // --- growing ---------------------------------------------------------------------------------
    api.placement.mark('weed', 'wild')
    const grow = (count: number, day: number) => {
      if (count <= 0) return
      const w = api.world
      const lost = outAtSea(api.services.find('terrain:zones'))
      const canGrow = (x: number, z: number) => api.placement.fits(x, z, { ground: [cfg.growsOn] }) !== null && !lost(x, z)
      for (const c of chooseSpots({ seed: w.seed, day, sizeX: w.sizeX, sizeZ: w.sizeZ, want: count, margin: cfg.margin, tries: count * 60, ok: canGrow })) {
        api.entities.spawn(WEED, {
          transform: { x: c.x + 0.5, y: w.surfaceY(c.x, c.z), z: c.z + 0.5, rotY: (((c.x * 7 + c.z * 13) % 8) * Math.PI) / 4 },
          weed: { day },
        })
      }
    }

    const today = () => growToday(byCell.size, onLand(api.placement.land, cfg.perDayPer1000), onLand(api.placement.land, cfg.maxPer1000))

    // days that went by inside a room: the island's world isn't loaded then, they grow on the way out
    let owed = 0
    api.save.register<{ owed: number }>({ version: 1, save: () => ({ owed }), load: (d) => void (owed = d.owed) })
    const onIsland = () => api.interiors.current === null
    const morning = (day: number) => {
      // once per date: a day lived already, come back to, brings none
      if (!api.time.claim(`weeds:morning:${day}`)) return
      if (!onIsland()) return void owed++
      grow(today(), day)
    }
    api.events.on('session:started', () => {
      // (no data also when it could not be read: the weeds are there all the same)
      if (!api.save.hasData && !byCell.size && onIsland()) grow(onLand(api.placement.land, Math.min(cfg.startPer1000, cfg.maxPer1000)), api.time.dayIndex)
    })
    api.events.on('time:day', ({ dayIndex }) => morning(dayIndex))
    api.events.on('interior:changed', ({ id }) => {
      if (id !== null || !owed) return
      for (let i = owed; i > 0; i--) grow(today(), api.time.dayIndex - i + 1)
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

    // (a bunch pulled up is drawn as nothing on a new island is: made ready while the island loads)
    api.events.on('plugin:loaded', ({ id }) => {
      const ref = api.registry('items').get(ITEM)?.model
      if (id === api.id && ref) api.render.views.expect([{ shape: 'voxel', ref, size: [1, 1, 1], color: '#ccc', anchor: 'bottom' }])
    })

    // --- pulling up ------------------------------------------------------------------------------
    api.registry('interactions').register({
      id: 'weeds:pull',
      tags: ['core:weeding'],
      entity: 'weed',
      priority: 120, // the weed goes first: before what lies there is picked up, before a thing is put down
      anim: 'pickup',
      sound: 'weeds:pull',
      particles: 'weeds:pull',
      label: 'Выдернуть сорняк',
      run: (ctx) => {
        const target = ctx.target!
        const t = target.transform!
        api.entities.despawn(target)
        if (items().add(ctx.actor, ITEM, 1) > 0) items().spawnDrop(ITEM, 1, t.x, t.y, t.z)
        else items().lift(ctx.actor, ITEM, t)
      },
    })

    api.commands.register({
      name: 'weeds',
      description: 'Сорняки: сколько их (weeds grow N — вырастить ещё N)',
      usage: '[grow N]',
      run: ([what, n]) => {
        if (what === 'grow') grow(Number(n ?? onLand(api.placement.land, cfg.perDayPer1000)), api.time.dayIndex + byCell.size)
        return `сорняков: ${byCell.size}`
      },
    })
  },
})
