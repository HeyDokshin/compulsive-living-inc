/** All of today's goods on one sheet of glass: the list, and the chosen thing large beside it. */
import { formatNumber, type PluginApi, type ReadonlySignal, t, ui, useMemo, useState } from '@sdk'
import type { Shop } from './index'

export function Catalogue({ api, shop, version, look }: { api: PluginApi; shop: Shop; version: ReadonlySignal<number>; look: number }) {
  version.value
  const wallet = api.services.get('economy:wallet')
  const bells = wallet.bells.value
  const items = api.registry('items')
  const shelves = shop.today()
  const goods = shelves.flatMap((s) => s.goods)
  const [chosen, setChosen] = useState(() => (goods.find((g) => g.left > 0) ?? goods[0])?.id ?? '')
  const thing = goods.find((g) => g.id === chosen)
  const def = items.get(chosen)
  const picture = useMemo(() => (chosen ? api.ui.itemIcon(chosen, look) : ''), [chosen])
  const actor = api.entities.player()
  const nameOf = (id: string) => t(items.get(id)?.name ?? id)
  const buy = () => {
    if (!thing || !actor) return
    const name = nameOf(thing.id)
    const r = shop.buy(actor, thing.id)
    const icon = api.ui.itemIcon(thing.id)
    const said =
      r === 'ok'
        ? t('Куплено: {name}', { name })
        : r === 'poor'
          ? t('Не хватает свистулек: ещё {n}', { n: formatNumber(thing.price - bells) })
          : t(r === 'full' ? 'В карманах нет места' : 'На сегодня закончилось')
    void icon.then((url) => api.ui.toast(said, { icon: url }))
  }
  ui.useActions([!!thing && thing.left > 0 && { button: 'go', label: t('Купить') }])
  const have = actor && thing ? (api.services.find('items:inventory')?.count(actor, thing.id) ?? 0) : 0
  return (
    <>
      <ui.Frame grow={1.75}>
        <ui.List label={t('Лавка Тоши')}>
          {shelves.map(({ shelf, goods }) => [
            <h3 key={shelf.id}>{t(shelf.name)}</h3>,
            ...goods.map((g) => (
              <ui.Row
                key={g.id}
                icon={<ui.AsyncIcon src={api.ui.itemIcon(g.id)} size={44} />}
                name={nameOf(g.id)}
                note={g.left <= 0 ? t('Закончилось') : Number.isFinite(g.left) && g.left > 1 ? t('Осталось: {n}', { n: g.left }) : undefined}
                chosen={g.id === chosen}
                dim={g.left <= 0}
                onChoose={() => setChosen(g.id)}
                onUse={buy}
                end={
                  <>
                    <span class="num" data-short={g.price > bells || undefined}>
                      {formatNumber(g.price)}
                    </span>
                    <span class="coin">🪙</span>
                  </>
                }
              />
            )),
          ])}
        </ui.List>
      </ui.Frame>
      <ui.Frame sunk>
        <div class="cl-look">
          <div class="cl-look-thing" key={chosen}>
            <ui.AsyncIcon src={picture} size={460} />
          </div>
          <h2>{nameOf(chosen)}</h2>
          {def?.description && <p>{t(def.description)}</p>}
          <p>{[have > 0 && t('У вас уже есть: {n}', { n: have }), t('В кошельке {value} 🪙', { value: formatNumber(bells) })].filter(Boolean).join(' · ')}</p>
        </div>
      </ui.Frame>
    </>
  )
}
