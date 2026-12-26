/** Wood that lies about a new island: fallen logs and old stumps in the woods, driftwood on the dunes. An axe makes wood of a log; a shovel clears it away. */
import type { Entity, PluginApi } from '@sdk'
import { feet, freeCellsAround } from './cells'
import type { Config } from './config'
import { cellRandom } from './looks'
import type { PlannedWood } from './planting'
import type { TreeSize } from './size'

/** What lies across two cells. */
const PREFABS = { log: ['nature:log', 'nature:log_mossy'], drift: ['nature:driftwood', 'nature:driftwood_fork'] } as const

export function setupWood(api: PluginApi, cfg: Config, on: { size: () => TreeSize; blocked: { has(k: string): boolean } }) {
  const interactions = api.registry('interactions')
  // (not before a door, nor where a house may want to grow)
  const free = (x: number, z: number, ground: string) => api.placement.fits(x, z, { ground: [ground], apart: cfg.planting.offHouses })

  /** Each where nothing has come to stand since it was planned. */
  const lay = (planned: readonly PlannedWood[]): void => {
    for (const { x, z, what, along } of planned) {
      const ground = what === 'drift' ? '#core:beach' : '#core:grassland'
      const y = free(x, z, ground)
      if (y === null) continue
      const turn = cellRandom(x, z, 4)
      if (what === 'stump') {
        const e = api.entities.spawn('nature:stump', { transform: { x: x + 0.5, y, z: z + 0.5, rotY: turn * Math.PI * 2 } })
        e.model!.scale = cfg.treeScale
        if (e.blobShadow) e.blobShadow.radius = on.size().stumpShade
        continue
      }
      const wide = along === 'x'
      if (free(wide ? x + 1 : x, wide ? z : z + 1, ground) !== y) continue
      const looks = PREFABS[what]
      const e = api.entities.spawn(looks[Math.floor(cellRandom(x, z, 5) * looks.length)]!, {
        // (its own way round, and not quite square to the cells)
        transform: {
          x: x + (wide ? 1 : 0.5),
          y: y - cfg.planting.sunk,
          z: z + (wide ? 0.5 : 1),
          rotY: (wide ? 0 : Math.PI / 2) + (turn < 0.5 ? Math.PI : 0) + (cellRandom(x, z, 6) - 0.5) * 0.3,
        },
      })
      // (it lies in two cells, and takes but the middle of them)
      const { w = 2, d = 1, ...rest } = e.blocker!
      if (!wide) api.entities.set(e, 'blocker', { ...rest, w: d, d: w })
    }
  }

  const clear = (e: Entity) => api.entities.despawn(e)
  interactions.register({
    id: 'nature:cut_log',
    tool: '#core:axes',
    entity: 'log',
    priority: 40,
    label: 'Разрубить',
    sound: 'nature:chop',
    particles: 'nature:chips',
    run: ({ target, actor }) => {
      const items = api.services.get('items:inventory')
      const e = target!
      const cells = freeCellsAround(api, e, on.blocked, cfg.logWood, actor)
      const { x, y, z } = e.transform!
      clear(e)
      for (let i = 0; i < cfg.logWood; i++) {
        const at = cells.length ? cells[i % cells.length]! : feet(actor)
        items.toss(items.spawnDrop('core:wood', 1, at.x + 0.5, at.y, at.z + 0.5), { x, y: y + cfg.spring.tree, z })
      }
    },
  })
  interactions.register({
    id: 'nature:clear_log',
    tool: '#core:shovels',
    entity: 'log',
    priority: 40,
    label: 'Расчистить',
    sound: 'core:dig',
    particles: 'core:clods',
    run: (ctx) => clear(ctx.target!),
  })
  return { lay }
}
