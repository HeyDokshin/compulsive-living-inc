import type { PluginApi } from '@sdk'
import type { VillagerRegistries } from './registries'

/**
 * What neighbours carry about (a lantern, a book), named beforehand: what it is drawn with is made while the island
 * loads, or the first neighbour with a lantern to come into view would stop the picture for a third of a second.
 */
export function readyProps(api: PluginApi, { defs, outfits }: Pick<VillagerRegistries, 'defs' | 'outfits'>): void {
  api.events.on('plugin:loaded', ({ id }) => {
    if (id !== api.id) return
    const items = api.registry('items')
    const props = new Set([...outfits.all(), ...defs.all()].flatMap(({ prop }) => prop ?? []))
    const refs = new Set([...props].flatMap((prop) => items.get(prop)?.model ?? []))
    api.render.views.expect([...refs].map((ref) => ({ shape: 'voxel' as const, ref, size: [1, 1, 1], color: '#ccc', anchor: 'bottom' as const })))
  })
}
