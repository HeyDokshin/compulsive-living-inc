import type { Entity } from '../engine/types'
import type { PluginApi } from '../engine/plugins/PluginApi'

/** Where a board hangs on a building: to the right of its middle, over the ground, in front of its middle (blocks). */
export interface HungAt {
  model: string
  x: number
  y: number
  z: number
}

/**
 * A board with a name over the doors of these buildings, seen out of doors. Only a picture: it is in no save and in
 * nobody's way. `made`: the plot the building's model is made for; one drawn smaller has its board as much smaller.
 * Returned: hang them again (a building has come, or stands on another plot).
 */
export function hangSigns(api: PluginApi, buildings: () => Iterable<Entity>, at: HungAt, made: { w: number; d: number }): () => void {
  let hung: Array<{ drop(): void }> = []
  const take = () => {
    for (const b of hung) b.drop()
    hung = []
  }
  const hang = () => {
    take()
    if (api.interiors.current !== null || !at.model) return
    for (const { transform, blocker } of buildings()) {
      if (!transform) continue
      const share = Math.min(1, (blocker?.w ?? made.w) / made.w, (blocker?.d ?? made.d) / made.d)
      const [s, c] = [Math.sin(transform.rotY), Math.cos(transform.rotY)]
      const board = api.render.views.prop({ shape: 'voxel', ref: at.model, size: [1, 1, 1], color: '#8f5e38', anchor: 'bottom', instanced: true })
      board.x = transform.x + (at.x * c + at.z * s) * share
      board.y = transform.y + at.y * share
      board.z = transform.z + (at.z * c - at.x * s) * share
      board.rotY = transform.rotY
      board.size = share
      hung.push(board)
    }
  }
  api.events.on('interior:changed', hang)
  api.onDispose(take)
  return hang
}
