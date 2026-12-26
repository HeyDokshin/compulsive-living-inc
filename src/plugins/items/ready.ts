import type { PluginApi } from '@sdk'

/**
 * What may be put down at any moment: the tools one comes with, and the parcel furniture lies about in. Named beforehand,
 * they are made ready to be drawn while the island loads: the first tool dropped stopped the picture for a sixth of a second.
 */
export function readyDrops(api: PluginApi, kit: ReadonlyArray<{ id: string }>, shownModel: (id: string) => string | undefined, parcel: string): void {
  api.events.on('plugin:loaded', ({ id }) => {
    if (id !== api.id) return
    const refs = new Set([parcel, ...kit.flatMap((one) => shownModel(one.id) ?? [])])
    api.render.views.expect([...refs].map((ref) => ({ shape: 'voxel' as const, ref, size: [1, 1, 1], color: '#ccc', anchor: 'bottom' as const })))
  })
}
