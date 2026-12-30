/** What the story gives: things and whistles into the player's pockets, and how that is written. */
import { t, type PluginApi } from '@sdk'
import type { Reward } from './defs'

export function rewards(api: PluginApi) {
  const items = api.registry('items')
  const itemName = (id: string) => t(items.get(id)?.name ?? id)
  const give = (r: Reward | undefined) => {
    if (!r) return
    const p = api.entities.player()
    const inv = api.services.get('items:inventory')
    for (const it of r.items ?? []) {
      if (!items.has(it.item)) {
        api.log.warn(`lighthouse: no item "${it.item}" to give`)
        continue
      }
      const left = p ? inv.add(p, it.item, it.count) : it.count
      if (left > 0 && p?.transform) inv.spawnDrop(it.item, left, p.transform.x, p.transform.y, p.transform.z)
    }
    if (r.bells) api.services.find('economy:wallet')?.add(r.bells)
  }
  const rewardText = (r: Reward | undefined): string =>
    [
      ...(r?.items ?? []).map((it) => `${itemName(it.item)}${it.count > 1 ? ` ×${it.count}` : ''}`),
      ...(r?.bells ? [t('lh.reward.bells', { n: r.bells.toLocaleString(t('lh.numLocale')) })] : []),
    ].join(', ')
  return { give, rewardText }
}
