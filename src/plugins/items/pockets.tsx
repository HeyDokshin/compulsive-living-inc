/**
 * The pockets on screen: one glass panel of round cells — the pockets, a line, the quick bar — with
 * what plugins show under it (`items:pocket-info`: the wallet); and the quick bar in the dock.
 *
 * Everything is done with the things themselves: drag one onto another cell to move it (onto the same
 * thing — to top the stack up, onto another — to swap), out of the panel — to put it on the ground;
 * a click takes it into the hands or puts it away; a double click does what the thing is for (eat it).
 * Without a pointer: a right click or a gamepad's X picks a thing, again on another cell puts it there.
 */
import { t as tr, ui, useState, type Entity, type PluginApi } from '@sdk'
import type { InventoryService } from './index'

/** The cells of someone's pockets, as drags name them. */
const BOX = 'pockets'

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
      <ui.AsyncIcon src={api.ui.itemIcon(id)} size={30} />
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
          {s && <ui.AsyncIcon src={api.ui.itemIcon(s.id)} size={44} />}
        </ui.DockButton>
      ))}
    </div>
  )
}

export function Pockets({ api, service, owner, columns }: PocketsProps & { columns: number }) {
  service.version.value
  const glass = ui.useGlass()
  /** The cell picked to be put elsewhere without a pointer. */
  const [carried, setCarried] = useState<number | null>(null)
  const a = owner()
  const cell = ui.useSlotDrag({
    onMove: (from, to) => a && from.box === BOX && to.box === BOX && service.move(a, from.index, to.index),
    onOut: (from) => a && from.box === BOX && service.drop(a, from.index),
  })
  const inv = a?.inventory
  if (!a || !inv) return null
  const items = api.registry('items')
  const bar = inv.hotbar ?? 0
  const pick = carried !== null && inv.slots[carried] ? carried : null
  const click = (i: number) => {
    if (pick !== null) {
      service.move(a, pick, i)
      setCarried(null)
    } else if (inv.slots[i]) service.equip(a, inv.equipped === i ? null : i)
  }
  const second = (i: number) => {
    if (pick === null) return setCarried(inv.slots[i] ? i : null)
    service.move(a, pick, i)
    setCarried(null)
  }
  /** What the thing is for (to be eaten): the first of `items:actions` that fits it. */
  const use = (i: number) => {
    const id = inv.slots[i]?.id
    const action =
      id &&
      api
        .registry('items:actions')
        .all()
        .find((x) => x.when(a, id))
    if (action) action.run(a, id)
  }
  const cells = (from: number, to: number) =>
    inv.slots.slice(from, to).map((s, n) => {
      const i = from + n
      return (
        <ui.Cell
          key={i}
          icon={s ? api.ui.itemIcon(s.id) : undefined}
          finish={s?.finish}
          count={s?.count}
          title={s ? tr(items.get(s.id)?.name ?? s.id) : undefined}
          held={inv.equipped === i}
          carried={pick === i}
          drag={cell(BOX, i, !!s)}
          onClick={() => click(i)}
          onSecond={() => second(i)}
          onDouble={() => use(i)}
        />
      )
    })
  const extras = api.registry('items:pocket-info').all()
  return (
    <div class="cl-pockets-wrap">
      <div class="cl-pockets cl-lg" ref={glass} style={{ '--cl-columns': columns }} data-cl-droparea>
        <div class="cl-pockets-grid">{cells(bar, inv.slots.length)}</div>
        {bar > 0 && <hr class="cl-pockets-line" />}
        {bar > 0 && <div class="cl-pockets-bar">{cells(0, bar)}</div>}
      </div>
      {extras.length > 0 && (
        <div class="cl-pockets-extras" data-cl-droparea>
          {extras.map((x) => (
            <x.component key={x.id} />
          ))}
        </div>
      )}
    </div>
  )
}
