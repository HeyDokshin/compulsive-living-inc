/** The house on an island saved when it stood on a smaller plot: as big as now, and nothing of the player's under it. */
import type { Entity, PluginApi } from '@sdk'
import { drawOnPlot } from '@shared/smallPlot'

type Site = Parameters<PluginApi['placement']['grow']>[2]
interface House {
  size: number
  site: Site
  model: Parameters<PluginApi['render']['views']['setModel']>[1]
}

/** Where the mailbox stands: a cell to the right of the house's plot, in the first row before it. */
export const mailboxCell = (plot: { x: number; z: number }, size: number) => ({ x: plot.x + size + 1, z: plot.z + size })

/** The house with the building of its level, as big as its plot lets it. */
export const drawHouse = (api: PluginApi, home: Entity, { size, model }: Pick<House, 'size' | 'model'>) => drawOnPlot(api, home, model, { w: size, d: size })

export function growHouse(api: PluginApi, home: Entity, { size, site, model }: House): void {
  if (!home.blocker || home.blocker.w === size) return
  // the mailbox stands nearer to the house than any other building may: it is off the island meanwhile, and goes where the house goes
  const lifted = [...api.entities.query('mailbox', 'transform')].map((box) => {
    const { transform: at, blocker } = box
    api.entities.unset(box, 'blocker')
    api.entities.unset(box, 'transform')
    return { box: box as Entity, at, blocker }
  })
  const grown = api.placement.grow(home, { w: size, d: size, h: 5 }, site)
  for (const { box, at, blocker } of lifted) {
    if (grown === 'moved') {
      const plot = { x: Math.round(home.transform!.x - size / 2), z: Math.round(home.transform!.z - size / 2) }
      const to = api.placement.find(mailboxCell(plot, size))
      if (to) Object.assign(at, { x: to.x + 0.5, y: to.y, z: to.z + 0.5 })
    }
    api.entities.set(box, 'transform', at)
    if (blocker) api.entities.set(box, 'blocker', blocker)
  }
  // no room anywhere: it stays the size it was, drawn as small as its plot lets it
  if (grown === 'stuck') api.log.warn('no room for the house to grow')
  drawHouse(api, home, { size, model })
}
