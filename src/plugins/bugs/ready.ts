import type { PluginApi } from '@sdk'

/**
 * One insect of each look its wings may have (see-through, painted; none at all), named beforehand: what they are drawn
 * with is made while the island loads, or the first bee to come by would stop the picture for a moment.
 */
export function readyBugs(api: PluginApi): void {
  api.events.on('plugin:loaded', ({ id }) => {
    if (id !== api.id) return
    const models = api.registry('models')
    const looks = new Map<string, string>()
    for (const { kind, model } of api.registry('collection:species').all()) {
      if (kind !== 'bug') continue
      const wings = (api.registry('rigs').get(model)?.parts ?? []).flatMap((p) => (p.model && models.get(p.model)?.wing) || [])
      const look = !wings.length ? 'none' : wings.some((w) => w.clear) ? 'clear' : 'painted'
      if (!looks.has(look)) looks.set(look, model)
    }
    api.render.views.expect([...looks.values()].map((ref) => ({ shape: 'voxel' as const, ref, size: [1, 1, 1], color: '#ccc', anchor: 'bottom' as const })))
  })
}
