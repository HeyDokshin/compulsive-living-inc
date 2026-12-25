/**
 * Leaves blown into drifts: in the seasons fallen leaves (or petals) lie on the ground, the wind carries them against
 * what stands in its way — rocks, trunks, walls, the foot of a step up — and they pile there, thickest right against
 * it, on the side the wind comes from. Drawn by the ground (`render.ground.layer` that gathers litter); worked out
 * again now and then while anything lies, never in a season with nothing on the ground.
 */
import { definePlugin, z } from '@sdk'
import { driftMap } from './drift'

const LAYER = 'drifts:leaves'

const Config = z.object({
  /** How far from what stands in the way (blocks) leaves still gather. */
  reach: z.number().min(1).max(8).default(3).meta({ label: 'drift reach', step: 1 }),
  /** Softening at the edges of a drift (passes). */
  spread: z.number().int().min(0).max(4).default(1).meta({ label: 'drift softness', step: 1 }),
  /** Worked out again every so many seconds while leaves lie (things get built and moved). */
  every: z.number().min(1).max(60).default(6).meta({ label: 'look again (s)', step: 1 }),
})

export default definePlugin({
  id: 'drifts',
  version: '0.1.0',
  description: 'Ветер сносит опавшие листья к камням, стволам и стенам',
  optionalDependsOn: ['seasons'],

  setup(api) {
    const cfg = api.config.define(Config)
    let map = new Uint8Array(0)
    let next = new Uint8Array(0)
    let litter = 0
    let since = Infinity

    const blocked = (x: number, z: number) => api.world.blockerAt(x, z) !== undefined
    const height = (x: number, z: number) => api.world.surfaceY(x, z)
    const fresh = () => {
      const { sizeX, sizeZ } = api.placement
      map = new Uint8Array(sizeX * sizeZ)
      next = new Uint8Array(sizeX * sizeZ)
      api.render.ground.layer(LAYER, { map: { sizeX, sizeZ, data: map }, litter: true, gradual: true })
      since = Infinity
    }
    const work = () => {
      since = 0
      const { sizeX, sizeZ } = api.world
      if (!sizeX || next.length !== sizeX * sizeZ) return
      driftMap(next, sizeX, sizeZ, blocked, height, api.render.weather.direction, cfg)
      let same = true
      for (let i = 0; i < next.length && same; i++) same = next[i] === map[i]
      if (same) return
      map.set(next)
      api.render.ground.layerChanged(LAYER)
    }

    api.events.on('world:generated', fresh)
    if (api.placement.sizeX) fresh()
    api.events.on('seasons:cover', (c) => {
      // leaves coming back after a bare season: look at once
      if (litter <= 0 && c.litter > 0) since = Infinity
      litter = c.litter
    })
    api.config.onChange(() => (since = Infinity))
    api.systems.add({
      id: 'drifts',
      outdoors: true,
      phase: 'update',
      run: (ctx) => {
        if (litter <= 0) return
        since += ctx.dt
        if (since >= cfg.every) work()
      },
    })
  },
})
