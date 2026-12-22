/**
 * Dynamic water flow plugin (A3):
 * Listens for block edits (`world:blockChanged`) and flows sea/river water into dug trenches
 * below sea level a few cells per tick so you can watch channels fill, and drains small sealed
 * puddles when you fill the entrance back in. An island just loaded is looked over once: pits open to
 * water fill, and ponds that ran dry (before 0.82 any edit beside a small one drained it) are full again.
 */
import { definePlugin, z } from '@sdk'
import { WaterFlow, type WaterWorld } from './flow'

const Config = z.object({
  /** How many cells water can flood or drain per simulation tick (20 Hz). */
  cellsPerTick: z.number().int().min(1).max(32).default(4).meta({ label: 'cells / tick', step: 1 }),
  /** Maximum size (in cells) of a sealed-off player-dug pocket that drains when cut off from water. */
  maxDrainPocket: z.number().int().min(4).max(256).default(48).meta({ label: 'max drain pocket', step: 4 }),
  /** Water block id placed when flooding. */
  waterBlock: z.string().default('core:water'),
})

export default definePlugin({
  id: 'water',
  version: '0.2.0',
  description: 'Вода затекает в выкопанные траншеи ниже уровня моря и уходит при засыпке',
  dependsOn: ['terrain', 'tools'],

  setup(api) {
    const cfg = api.config.define(Config)
    const blocks = api.registry('blocks')
    const flow = new WaterFlow(cfg.maxDrainPocket)
    const holes = api.services.get('tools:holes')
    let writing = false
    /** The island has not been looked over since it was loaded. */
    let unseen = false

    const worldView: WaterWorld = {
      get sizeX() {
        return api.world.sizeX
      },
      get sizeZ() {
        return api.world.sizeZ
      },
      get sea() {
        return api.world.sea
      },
      get: (x, y, z) => api.world.getBlock(x, y, z),
      set: (x, y, z, block) => api.world.setBlock(x, y, z, block),
      isAir: (b) => b === api.world.AIR,
      isLiquid: (b) => blocks.isTagged(b, '#core:liquid'),
      isDug: (x, y, z) => holes.at(x, z)?.y === y,
    }

    api.events.on('world:generated', () => flow.clear())
    api.events.on('session:started', () => {
      flow.clear()
      unseen = true
    })
    api.events.on('world:blockChanged', ({ x, y, z }) => {
      if (writing || api.interiors.current !== null) return
      flow.notify(x, y, z, api.world.sea, api.world.sizeX, api.world.sizeZ)
    })

    let splashCooldown = 0
    api.systems.add({
      id: 'water_flow',
      outdoors: true,
      phase: 'update',
      run: ({ dt }) => {
        if (splashCooldown > 0) splashCooldown = Math.max(0, splashCooldown - dt)
        if (api.interiors.current !== null) return
        if (unseen) {
          // all at once and without a splash: it is how the island is, not something happening
          unseen = false
          flow.survey(worldView)
          writing = true
          flow.step(worldView, cfg.waterBlock, api.world.AIR, Infinity)
          writing = false
        }
        if (!flow.pending) return
        writing = true
        const changes = flow.step(worldView, cfg.waterBlock, api.world.AIR, cfg.cellsPerTick)
        writing = false
        if (!changes.length) return
        for (const c of changes) {
          if (c.kind === 'fill') {
            api.fx.burst('core:splash', { x: c.x + 0.5, y: c.y + 0.85, z: c.z + 0.5 }, { amount: 0.4, scale: 0.7 })
          }
        }
        if (splashCooldown <= 0) {
          const first = changes[0]!
          api.audio.play('core:splash', { at: { x: first.x + 0.5, z: first.z + 0.5 }, volume: 0.45 })
          splashCooldown = 0.25
        }
      },
    })
  },
})
