import type { Entity, PluginApi } from '@sdk'

/** The player, once they have a model to dress. */
export function dressed(api: PluginApi): Entity | undefined {
  for (const e of api.entities.query('player', 'model')) return e
  return undefined
}
