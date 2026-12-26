/** What the HUD shows of the pockets: the quick bar in the dock, and the thing in hand when it is not on it. */
import { t as tr, ui, type Entity, type PluginApi } from '@sdk'
import type { InventoryService } from './index'

/** The cells of someone's pockets, as drags name them. */
export const BOX = 'pockets'

export type PocketsProps = { api: PluginApi; service: InventoryService; owner: () => Entity | undefined }

/** What is in hand, when it is not on the quick bar (the dock shows that): a fruit, a present, a fish. */
export function HeldHud({ api, service, owner }: PocketsProps) {
  service.version.value // re-render on changes
  const inv = owner()?.inventory
  const id = inv && inv.equipped !== null && inv.equipped >= (inv.hotbar ?? 0) ? inv.slots[inv.equipped]?.id : null
  if (!id) return null
  const name = tr(api.registry('items').get(id)?.name ?? id)
  return (
    <ui.Pill title={name}>
      <ui.AsyncIcon src={api.ui.itemIcon(id)} size={36} />
      <span class="cl-held-name">{name}</span>
    </ui.Pill>
  )
}

/** The quick bar in the middle of the tool bar, a glass pill: the thing in hand is ringed; drag to reorder. */
export function DockTools({ api, service, owner }: PocketsProps) {
  service.version.value
  const glass = ui.useGlass()
  const a = owner()
  const cell = ui.useSlotDrag({ onMove: (from, to) => a && from.box === BOX && to.box === BOX && service.move(a, from.index, to.index) })
  const inv = a?.inventory
  // (the pockets' own window shows the bar itself)
  if (!a || !inv || api.ui.openId.value === 'items:pockets') return null
  // (an emptied bar stays while the pockets hold anything: with no bar the dock hides, the pockets' button with
  // it, and a phone has no other way into the pockets)
  if (!inv.slots.some(Boolean)) return null
  const bar = inv.slots.slice(0, inv.hotbar ?? 0)
  const items = api.registry('items')
  return (
    <div class="cl-tools cl-lg" ref={glass}>
      {bar.map((s, i) => (
        <ui.DockButton
          key={i}
          kind="tool"
          title={s ? tr(items.get(s.id)?.name ?? s.id) : ''}
          selected={inv.equipped === i}
          drag={cell(BOX, i, !!s)}
          onClick={() => s && service.equip(a, inv.equipped === i ? null : i)}
        >
          {s && <ui.AsyncIcon src={api.ui.itemIcon(s.id)} size={52} />}
        </ui.DockButton>
      ))}
    </div>
  )
}
