/** Finishing: a thing of the pockets, seen large in the finish it is to have, before it is paid for. */
import { t, ui, useState, type Finish } from '@sdk'
import { l, LARGE, type PageProps } from './desk'
import { putAway, record } from './progress'

export function Finishing({ api, album, cfg }: PageProps) {
  const inv = api.services.get('items:inventory')
  inv.version.value
  const items = api.registry('items')
  const actor = api.entities.player()
  const slots = (actor && inv.of(actor)?.slots) ?? []
  // (first what was made here: that is what one comes with)
  const decor = api.services.get('decor:pieces')
  const [index, select] = useState(() => {
    const made = slots.findIndex((s) => s && album.peek().works[decor.of(s.id)?.piece.id ?? ''])
    return made >= 0 ? made : slots.findIndex((s) => !!s)
  })
  const s = slots[index]
  const wallet = api.services.get('economy:wallet')
  const plain: Finish = { quality: 'normal', color: cfg.colors[0]! }
  const [value, set] = useState<Finish>(s?.finish ?? plain)
  const colors = [
    ...new Set([
      ...cfg.colors,
      ...api
        .registry('workshops:trades')
        .all()
        .flatMap((b) => b.orders.flatMap((o) => (o.color ? [o.color] : []))),
    ]),
  ]
  const apply = (f?: Finish) => {
    if (!s || !actor || slots[index] !== s) return
    const result = inv.finish(
      actor,
      index,
      f,
      () => !f || !cfg.cost[f.quality] || wallet.spend(cfg.cost[f.quality]),
      (rest) => void (album.value = putAway(album.peek(), rest)),
    )
    if (result === 'done') {
      api.audio.play('crafting:hammer')
      const recipe = decor.of(s.id)?.piece.id
      if (recipe && album.value.works[recipe]?.item === s.id) album.value = record(album.value, recipe, s.id, f)
      if (!f) set(plain)
    }
    api.ui.toast(
      {
        done: l('Готово', 'Done'),
        unchanged: l('Без изменений', 'Unchanged'),
        funds: l('Не хватает свистулек', 'Not enough whistles'),
        full: l('Освободи один карман', 'Free a pocket slot'),
      }[result],
    )
  }
  const cost = cfg.cost[value.quality]
  ui.useActions([
    !!s && { button: 'y', label: `${l('Нанести', 'Apply')}: ${cost}`, key: 'KeyR', run: () => apply(value) },
    !!s?.finish && { button: 'x', label: l('Вернуть исходный вид', 'Restore original'), key: 'KeyF', run: () => apply() },
  ])
  if (!s) return <ui.Empty icon="bag">{l('Выбери вещь из карманов', 'Choose an item from your pockets')}</ui.Empty>
  return (
    <ui.Columns>
      <ui.Frame>
        <div class="cl-pane-cells cl-fades">
          {slots.map(
            (unit, i) =>
              unit && (
                <ui.ItemSlot
                  key={i}
                  selected={i === index}
                  icon={api.ui.itemIcon(unit.id)}
                  title={t(items.get(unit.id)?.name ?? unit.id)}
                  count={unit.count}
                  finish={unit.finish}
                  onClick={() => (select(i), set(unit.finish ?? plain))}
                />
              ),
          )}
        </div>
      </ui.Frame>
      <ui.Frame sunk grow={1.2}>
        <ui.Look
          picture={
            <ui.Thing finish={value}>
              <ui.AsyncIcon src={api.ui.itemIcon(s.id, LARGE)} size={400} />
            </ui.Thing>
          }
          name={t(items.get(s.id)?.name ?? s.id)}
        >
          <ui.FinishPicker colors={colors} value={value} own={api.services.find('patterns:saved')?.saved.value} onChange={set} />
          <span class="cl-purse">
            <ui.Button onClick={() => apply(value)}>
              {l('Нанести', 'Apply')} · <ui.Coins value={cost} />
            </ui.Button>
            {s.finish && (
              <ui.Button secondary onClick={() => apply()}>
                {l('Вернуть исходный вид', 'Restore original')}
              </ui.Button>
            )}
          </span>
        </ui.Look>
      </ui.Frame>
    </ui.Columns>
  )
}
