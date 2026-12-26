/**
 * Snow to shovel: it never stands in a shovel's way. What is dug or cut takes the snow on it along; where there is
 * nothing to dig (a path, rock) the small shovel clears the snow itself. A cleared cell stays clear until more falls.
 * What is cleared is a map of the island (a byte a column) the engine draws the snow by; saved with the island.
 */
import { definePlugin, registerStrings, z } from '@sdk'

registerStrings('en', {
  'Расчистить снег': 'Clear the snow',
})

declare module '@sdk' {
  interface Services {
    'snow:cover': {
      /** A roof over these cells of the island (or none): no snow lies under it. */
      roof(area: null | { x: number; z: number; w: number; d: number }): void
      /** These cells of the island (x + z · sizeX) are kept swept, a set under this id (`null`: none): the snow beside them slopes down to them. */
      swept(id: string, cells: ReadonlySet<number> | null): void
    }
  }
}

const LAYER = 'snow:cleared'

const Config = z.object({
  /** Cells beside a cleared one whose snow is nowhere thicker than this (blocks) are cleared with it. */
  rim: z.number().min(0).max(1).default(0.16).meta({ label: 'rim goes too', step: 0.01 }),
  /** Snow on the edge of a drop goes with the cell cleared beside it. */
  edges: z.boolean().default(true).meta({ label: 'edges go too' }),
  /** Round a freshly dug hole the snow is trodden down by this share: it slopes to the hole and doesn't hide it. */
  trodden: z.number().min(0).max(1).default(0.24).meta({ label: 'trodden by a hole', step: 0.02 }),
  /** How bare swept cells are (boards): the more, the wider the snow draws back round them. */
  swept: z.number().min(0).max(1).default(0.5).meta({ label: 'swept boards', step: 0.02 }),
  /** New snow: a rise of the cover by this much buries what was cleared. */
  bury: z.number().min(0.01).max(1).default(0.25).meta({ label: 'buried by', step: 0.01 }),
})

const BARE = 255
/** Actions that open the ground (holes, digging something up): the snow on the cell goes with it. A mod's too. */
const DIGS = '#core:digs'

export default definePlugin({
  id: 'snow',
  version: '0.1.0',
  description: 'Снег: сходит с того, что копают; с дорожек его сгребает лопата',
  dependsOn: ['items', 'tools'],
  optionalDependsOn: ['seasons'],

  setup(api) {
    const cfg = api.config.define(Config)
    let gone = new Uint8Array(0)

    let combined = new Uint8Array(0)
    let roof: { x: number; z: number; w: number; d: number } | null = null
    const swept = new Map<string, ReadonlySet<number>>()
    const refresh = () => {
      combined.set(gone)
      const bare = Math.round(cfg.swept * BARE)
      for (const cells of swept.values()) for (const i of cells) if (i < combined.length) combined[i] = Math.max(combined[i]!, bare)
      if (roof) for (let dx = 0; dx < roof.w; dx++) for (let dz = 0; dz < roof.d; dz++) combined[roof.x + dx + (roof.z + dz) * api.placement.sizeX] = BARE
      api.render.ground.layerChanged(LAYER)
    }
    const fresh = () => {
      const { sizeX, sizeZ } = api.placement
      gone = new Uint8Array(sizeX * sizeZ)
      roof = null
      combined = gone.slice()
      swept.clear()
      api.render.ground.layer(LAYER, { map: { sizeX, sizeZ, data: combined }, snow: { clear: true } })
    }
    api.events.on('world:generated', fresh)
    if (api.placement.sizeX) fresh()

    api.save.register<number[][]>({
      version: 1,
      save: () => {
        const out: number[][] = []
        gone.forEach((v, i) => v && out.push([i, v]))
        return out
      },
      load: (data) => {
        gone.fill(0)
        for (const [i, v] of data) if (i! < gone.length) gone[i!] = v!
        refresh()
      },
    })

    // New snow fills what was cleared; when it all melts there is nothing left to remember.
    let lay: number | null = null
    api.events.on('seasons:cover', ({ snow }) => {
      const more = lay === null ? 0 : snow - lay
      lay = snow
      if (snow > 0 && more <= 0) return
      const by = snow > 0 ? Math.ceil((more / cfg.bury) * BARE) : BARE
      for (let i = 0; i < gone.length; i++) gone[i] = Math.max(0, gone[i]! - by)
      refresh()
    })

    /** Any snow lies on the cell, be it the thinnest rim: the most of nine spots within it (blocks). */
    const most = (x: number, z: number) => {
      let d = 0
      for (let k = 0; k < 9; k++) d = Math.max(d, api.render.ground.snowDepth(x + 0.2 + (k % 3) * 0.3, z + 0.2 + Math.floor(k / 3) * 0.3))
      return d
    }
    const clear = (x: number, z: number) => {
      if (x >= 0 && z >= 0 && x < api.world.sizeX && z < api.world.sizeZ) gone[x + z * api.world.sizeX] = BARE
    }
    api.services.provide('snow:cover', {
      roof: (area) => {
        roof = area
        refresh()
      },
      swept: (id, cells) => {
        if (cells?.size) swept.set(id, cells)
        else if (!swept.delete(id)) return
        refresh()
      },
    })
    /** The ground drops away beside the cell (whose ground is at `y`). */
    const brink = (x: number, z: number, y: number) => {
      const low = (nx: number, nz: number) => api.world.surfaceY(nx, nz) < y
      return low(x - 1, z) || low(x + 1, z) || low(x, z - 1) || low(x, z + 1)
    }
    api.registry('interactions').register({
      id: 'snow:clear',
      tool: '#core:shovels',
      // after anything there is to dig, before "can't dig here"
      priority: 0,
      label: 'Расчистить снег',
      sound: 'core:dig',
      particles: 'core:dust',
      // (on the island: the map of what is cleared is of it alone, an islet under the sky has none)
      when: (ctx) => api.interiors.current === null && combined[ctx.x + ctx.z * api.world.sizeX] !== BARE && most(ctx.x, ctx.z) > 0,
      run: (ctx) => {
        // the thin rim around goes with it: no slivers are left to chase
        // and what hangs on the edge of a drop beside it slides off: it's hard to reach
        const y = api.world.surfaceY(ctx.x, ctx.z)
        for (let dz = -1; dz <= 1; dz++)
          for (let dx = -1; dx <= 1; dx++) {
            const x = ctx.x + dx
            const z = ctx.z + dz
            if ((dx || dz) && (most(x, z) < cfg.rim || (cfg.edges && api.world.surfaceY(x, z) === y && brink(x, z, y)))) clear(x, z)
          }
        clear(ctx.x, ctx.z)
        refresh()
      },
    })
    api.events.on('interaction:performed', ({ id, ctx }) => {
      if (
        !api.registry('interactions').isTagged(id, DIGS) ||
        api.render.ground.snowDepth(ctx.x + 0.5, ctx.z + 0.5) + most(ctx.x - 1, ctx.z) + most(ctx.x + 1, ctx.z) <= 0
      )
        return
      const { sizeX, sizeZ } = api.world
      for (let z = Math.max(0, ctx.z - 1); z <= Math.min(sizeZ - 1, ctx.z + 1); z++)
        for (let x = Math.max(0, ctx.x - 1); x <= Math.min(sizeX - 1, ctx.x + 1); x++)
          gone[x + z * sizeX] = Math.max(gone[x + z * sizeX]!, Math.round(cfg.trodden * BARE))
      clear(ctx.x, ctx.z)
      refresh()
    })
  },
})
