/** Repainting: the pieces in one's pockets, and the chosen one large, seen in a colour before the paint is spent. */
import { t, ui, useState, type Entity, type PluginApi } from '@sdk'
import { Choices, LARGE } from './choices'
import type { CraftingConfig } from './index'
import { repaint } from './repaint'

export function Paint({ api, cfg, actor }: { api: PluginApi; cfg: CraftingConfig; actor: Entity }) {
  const inv = api.services.get('items:inventory')
  const decor = api.services.get('decor:pieces')
  const items = api.registry('items')
  const slots = inv.of(actor)?.slots ?? []
  const list = slots.flatMap((s, index) => (s && (decor.of(s.id)?.piece.variants.length ?? 0) > 1 ? [{ ...s, index }] : []))
  const [at, setAt] = useState(list[0]?.index ?? 0)
  /** Its variant tried on. */
  const [tried, setTried] = useState<string | null>(null)
  const thing = list.find((s) => s.index === at) ?? list[0]
  const now = thing && decor.of(thing.id)!
  const variant = tried ?? now?.variant.id ?? ''
  const to = now ? decor.itemId(now.piece.id, variant, now.pattern?.id) : ''
  const paints = inv.count(actor, cfg.paint)
  const nameOf = (id: string) => t(items.get(id)?.name ?? id)
  const change = () => {
    if (!thing || to === thing.id) return
    const { id: from, index, finish } = thing
    const place = actor.transform
    const result = repaint(
      {
        count: (id) => inv.count(actor, id),
        remove: (id, n) => (id === from ? (inv.take(actor, index, n)?.count ?? 0) : inv.remove(actor, id, n)),
        add: (id, n) => {
          const left = inv.add(actor, id, n, { quiet: true, finish })
          if (!left || !place) return left
          inv.spawnDrop(id, left, place.x, place.y, place.z, finish) // full pockets: beside the player
          return 0
        },
      },
      cfg.paint,
      from,
      to,
    )
    if (result === 'full') api.ui.toast(t('cr.noRoom'))
    if (result !== 'done') return
    api.audio.play('crafting:hammer')
    void api.ui.itemIcon(to).then((icon) => api.ui.toast(`${t('Перекрашено')}: ${nameOf(to)}`, { icon }))
    // (it may have gone into another pocket: one goes on with it)
    const next = inv.of(actor)?.slots.findIndex((s) => s?.id === to) ?? -1
    if (next >= 0) setAt(next)
    setTried(null)
  }
  const can = !!thing && to !== thing.id && paints > 0
  ui.useActions([can && { button: 'go', label: t('Перекрасить') }])
  if (!thing || !now) return <ui.Empty icon="brush">{t('В карманах нет поделок, которые можно перекрасить.')}</ui.Empty>
  return (
    <ui.Columns>
      <ui.Frame>
        <ui.List label={t('Перекрасить')}>
          {list.map((s) => (
            <ui.Row
              key={s.index}
              icon={
                <ui.Thing finish={s.finish}>
                  <ui.AsyncIcon src={api.ui.itemIcon(s.id)} size={44} />
                </ui.Thing>
              }
              name={nameOf(s.id)}
              mark={s.count > 1 && <ui.Badge>×{s.count}</ui.Badge>}
              chosen={s === thing}
              onChoose={() => (setAt(s.index), setTried(null))}
              onUse={can ? change : undefined}
            />
          ))}
        </ui.List>
      </ui.Frame>
      <ui.Frame sunk>
        <ui.Look
          picture={
            <ui.Thing finish={thing.finish}>
              <ui.AsyncIcon src={api.ui.itemIcon(to, LARGE)} size={400} />
            </ui.Thing>
          }
          name={nameOf(to)}
          text={paints ? undefined : t('Нужна краска: её делают на верстаке из двух цветов.')}
        >
          <Choices rows={decor.choices(now.piece.id, variant)} onPick={setTried} />
          <ui.Needs label={t('cr.takes')}>
            <ui.Need icon={<ui.AsyncIcon src={api.ui.itemIcon(cfg.paint)} size={46} />} name={nameOf(cfg.paint)} have={paints} need={1} />
          </ui.Needs>
          {can && <ui.Button onClick={change}>{t('Перекрасить')}</ui.Button>}
        </ui.Look>
      </ui.Frame>
    </ui.Columns>
  )
}
