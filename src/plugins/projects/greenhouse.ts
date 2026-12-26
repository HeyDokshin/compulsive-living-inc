import type { PluginApi } from '@sdk'
import { HOUSE_SIZE, type StageDef } from './defs'
import { setupGlasshouse } from './glasshouse'
import type { ProjectsConfig } from './config'
import type { Cell } from './logic'
import type { Site } from './site'

export const GREENHOUSE = 'projects:greenhouse'

/** The back wall anchors the building. Five saved rectangles leave a walkable door and aisle. */
export function buildGreenhouse(api: PluginApi, site: Cell & { y: number }) {
  const existing = [...api.entities.query('projectProp', 'transform')].filter((e) => e.projectProp.project === GREENHOUSE)
  const { x, y, z } = site
  const wall = (dx: number, dz: number, w: number, d: number, part: 'glasshouse' | 'wall' = 'wall') => {
    if (existing.some((e) => e.projectProp.part === part && e.transform.x === x + dx + w / 2 && e.transform.z === z + dz + d / 2)) return
    api.entities.spawn({
      transform: { x: x + dx + w / 2, y, z: z + dz + d / 2, rotY: 0 },
      blocker: { w, d, h: 3 },
      projectProp: { project: GREENHOUSE, part },
    })
  }
  wall(0, 0, 7, 1, 'glasshouse')
  wall(0, 1, 1, 4)
  wall(6, 1, 1, 4)
  wall(1, 4, 2, 1)
  wall(4, 4, 2, 1)
}

/** `built`: the last stage that has appeared; `site`: the ground kept for it. */
export function setupGreenhouse(api: PluginApi, cfg: ProjectsConfig, built: () => StageDef['build'] | undefined, site: () => Site | undefined) {
  const parts = api.entities.query('projectProp', 'transform')
  const anchor = () => {
    for (const e of parts) if (e.projectProp.part === 'glasshouse') return e.transform
    return null
  }
  const shelter = () => {
    const at = anchor()
    if (!api.interiors.current && api.services.find('snow:cover'))
      api.services.find('snow:cover')?.roof(at ? { x: Math.floor(at.x) - 3, z: Math.floor(at.z), ...HOUSE_SIZE } : null)
  }
  setupGlasshouse(api, cfg, { anchor, built, site })
  return { anchor, shelter }
}
