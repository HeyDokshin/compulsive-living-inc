/** A chest and the pockets side by side: things go across by a drag, a press, or one at a time. */
import { type Entity, moveCell, type PluginApi, type Signal, t, ui, useState } from '@sdk'
import { isEmpty, putInto, type Slot, sortSlots, takeFrom } from './slots'
import type { Config } from './index'

/** The two rows of cells, as drags name them. */
const CHEST = 'chest'
const POCKETS = 'pockets'

interface Props {
  api: PluginApi
  cfg: Config
  chest: Signal<Entity | null>
  slotsOf: (e: Entity) => Slot[]
}

export function setupChest(api: PluginApi, d: Omit<Props, 'api'>): void {
  api.ui.window({ id: 'storage:chest', title: 'chest.title', sheet: 'full', component: () => <Chest api={api} {...d} /> })
}

function Chest({ api, cfg, chest, slotsOf }: Props) {
  const inv = api.services.get('items:inventory')
  inv.version.value
  const [, redraw] = useState(0)
  const items = api.registry('items')
  const actor = api.entities.player()
  const box = chest.value
  const cell = ui.useSlotDrag({ onMove: (from, to) => drop(from, to) })
  const slots = box ? slotsOf(box) : []
  const pocket = (actor && inv.of(actor)?.slots) ?? []
  // (it begins at the first thing there is)
  const [at, setAt] = useState<{ box: string; index: number } | null>(() => {
    const index = slots.findIndex(Boolean)
    if (index >= 0) return { box: CHEST, index }
    const held = pocket.findIndex(Boolean)
    return held < 0 ? null : { box: POCKETS, index: held }
  })
  const chosen = at && (at.box === CHEST ? slots : pocket)[at.index]
  const stack = (id: string) => items.get(id)?.stack ?? 10
  const changed = () => redraw((n) => n + 1)

  const store = (i: number, count: number) => {
    const s = actor && inv.take(actor, i, count)
    if (!s) return
    const { id, count: taken } = s
    const left = putInto(slots, id, taken, stack(id), s.finish)
    if (left) inv.give(actor, id, left, { quiet: true, finish: s.finish }) // didn't fit: back to the pockets
    if (left) api.ui.toast(t('chest.full'))
    api.audio.play('core:drop')
    changed()
  }
  const fetch = (i: number, count: number) => {
    const s = slots[i]
    if (!s || !actor) return
    const id = s.id
    const n = takeFrom(slots, i, count)
    const left = inv.add(actor, id, n, { quiet: true, finish: s.finish })
    if (left) putInto(slots, id, left, stack(id), s.finish)
    if (left) api.ui.toast(t('chest.pocketsFull'))
    api.audio.play('core:pickup')
    changed()
  }
  const move = (from: string, i: number, count: number) => (from === CHEST ? fetch(i, count) : store(i, count))
  const storeAll = () => {
    const held = actor && inv.held(actor)
    for (const s of [...pocket]) if (s && s.id !== held && !cfg.keepTags.some((tag) => items.isTagged(s.id, tag))) store(pocket.indexOf(s), s.count)
  }
  const fetchAll = () => slots.forEach((s, i) => s && fetch(i, s.count))
  const tidy = () => {
    const order = new Map(items.all().map((d, i) => [d.id, i]))
    sortSlots(slots, stack, (id) => order.get(id) ?? order.size)
    api.audio.play('core:drop')
    changed()
  }

  // a thing dragged onto a cell goes exactly there: within the chest, within the pockets, or across
  function drop(from: { box: string; index: number }, to: { box: string; index: number }) {
    if (!actor) return
    const moved =
      from.box === to.box
        ? from.box === POCKETS
          ? inv.move(actor, from.index, to.index)
          : moveCell(slots, from.index, slots, to.index, stack)
        : from.box === POCKETS
          ? inv.exchangeWith(actor, from.index, slots, to.index)
          : inv.exchangeWith(actor, to.index, slots, from.index, true)
    if (!moved) return
    if (to.box === CHEST) api.audio.play('core:drop')
    else if (from.box === CHEST) api.audio.play('core:pickup')
    changed()
  }
  const empty = isEmpty(slots)
  ui.useActions([
    !!chosen && { button: 'go', label: t('chest.move') },
    !!chosen && chosen.count > 1 && { button: 'x', label: t('chest.one'), key: 'KeyF', run: () => at && move(at.box, at.index, 1) },
    !empty && { button: 'y', label: t('chest.sort'), key: 'KeyR', run: tidy },
  ])
  if (!actor || !box) return null

  const pane = (id: string, name: string, list: readonly Slot[], size: number, all: { label: string; run: () => void } | null) => (
    <>
      <div class="cl-pane-top">
        <h3>
          {name}{' '}
          <small>
            {list.filter(Boolean).length}/{size}
          </small>
        </h3>
        {all && (
          <ui.Button secondary onClick={all.run}>
            {all.label}
          </ui.Button>
        )}
      </div>
      <div class="cl-pane-cells cl-fades">
        {list.map((s, i) => (
          <ui.ItemSlot
            key={i}
            icon={s ? api.ui.itemIcon(s.id) : undefined}
            finish={s?.finish}
            count={s?.count}
            title={s ? t(items.get(s.id)?.name ?? s.id) : undefined}
            selected={at?.box === id && at.index === i}
            drag={cell(id, i, !!s)}
            onChoose={() => setAt({ box: id, index: i })}
            onClick={() => s && move(id, i, s.count)}
            onContextMenu={() => s && move(id, i, 1)}
          />
        ))}
      </div>
    </>
  )
  return (
    <>
      <ui.Head title={t('chest.title')}>
        {chosen && <b class="cl-aside">{t(items.get(chosen.id)?.name ?? chosen.id)}</b>}
        {empty && (
          <ui.Button secondary onClick={() => api.services.get('decor:pieces').take(actor, box) && api.ui.close()}>
            {t('chest.take')}
          </ui.Button>
        )}
      </ui.Head>
      <ui.Columns>
        <ui.Frame sunk grow={1.1}>
          {pane(CHEST, t('chest.here'), slots, cfg.slots, empty ? null : { label: t('chest.fetchAll'), run: fetchAll })}
        </ui.Frame>
        <ui.Frame>{pane(POCKETS, t('chest.pockets'), pocket, pocket.length, { label: t('chest.storeAll'), run: storeAll })}</ui.Frame>
      </ui.Columns>
    </>
  )
}
