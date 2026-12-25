import type { Entity } from '../engine/types'
import type { PluginApi } from '../engine/plugins/PluginApi'

/**
 * Give a building its model. One left on a smaller plot than the model is `made` for (`api.placement.grow` answered
 * 'stuck') is drawn so small that it stays within its plot, and as big as it is made once the plot is.
 */
export function drawOnPlot(api: PluginApi, building: Entity, model: NonNullable<Entity['model']>, made: { w: number; d: number }): void {
  const { w = made.w, d = made.d } = building.blocker ?? {}
  const share = Math.min(1, w / made.w, d / made.d)
  const def = share < 1 && model.ref ? api.registry('models').get(model.ref) : undefined
  const { scale: _was, ...whole } = model
  api.render.views.setModel(building, def ? { ...whole, scale: def.scale * share } : whole)
}
