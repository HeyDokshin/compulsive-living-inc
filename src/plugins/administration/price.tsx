/** What a work costs, in pictures: a coin and how many, a thing and how many. */
import { formatNumber, type PluginApi, t, ui } from '@sdk'
import type { Cost } from '@shared/cost'

export function Price({ api, cost, free }: { api: PluginApi; cost: Cost; free?: string }) {
  const items = api.registry('items')
  return (
    <span class="cl-ad-price">
      <span>
        <ui.Icon name="coin" size={18} />
        {formatNumber(cost.bells)}
      </span>
      {cost.items.map((it) => (
        <span key={it.item} title={t(items.get(it.item)?.name ?? it.item)}>
          <ui.AsyncIcon src={api.ui.itemIcon(it.item)} size={24} />
          {it.count}
        </span>
      ))}
      {free}
    </span>
  )
}
