import { have, tally, type PluginApi } from '@sdk'
import type { Album, Trade } from './progress'

/** Branch recipes introduce materials before their consumers. Walk backwards so
 * a batch of glass or linen is shared between all the pieces still to make. */
export function supplies(api: PluginApi, branch: Trade, album: Album) {
  const inv = api.services.get('items:inventory')
  inv.version.value
  const actor = [...api.entities.world.with('player', 'transform')][0]
  const pocket = tally(actor ? (inv.of(actor)?.slots ?? []) : [])
  const items = api.registry('items')
  const recipes = api.registry('crafting:recipes')
  const decor = api.services.get('decor:pieces')
  const needs = new Map<string, number>()
  const batches = new Map<string, number>()
  for (const id of [...branch.recipes].reverse()) {
    const r = recipes.get(id)
    if (!r) continue
    const output = r.piece ? decor.itemId(r.piece, 'default') : (r.item ?? '')
    const demand = needs.get(output) ?? 0
    needs.delete(output)
    const runs = Math.max(album.works[id] ? 0 : 1, Math.ceil((demand - (pocket.get(output) ?? 0)) / r.count))
    if (!runs) continue
    if (demand) batches.set(id, runs)
    for (const ing of r.ingredients) {
      const key = ing.item ?? ing.tag!
      needs.set(key, (needs.get(key) ?? 0) + runs * ing.count)
    }
  }
  const missing = new Map<string, number>()
  for (const [key, count] of needs) {
    const stock = have(key.startsWith('#') ? { tag: key, count } : { item: key, count }, pocket, (id, tag) => items.isTagged(id, tag))
    if (stock < count) missing.set(key, count - stock)
  }
  return { missing, batches }
}
