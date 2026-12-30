/** All of today's goods on one sheet of glass: the list, and the chosen thing large beside it — or the thing alone, to be turned about. */
import { type Finish, formatNumber, type PluginApi, type ReadonlySignal, signal, t, ui, useEffect, useMemo, useState } from '@sdk'
import type { Shop } from './index'
import { awaited, likedFirst } from './liked'

export function setupCatalogue(api: PluginApi, shop: Shop, version: ReadonlySignal<number>, look: number): void {
  /** The thing alone is looked at. */
  const near = signal(false)
  api.ui.window({
    id: 'shop:catalogue',
    title: 'Лавка Тоши',
    sheet: 'full',
    component: () => <Catalogue api={api} shop={shop} version={version} look={look} near={near} />,
    onBack: () => {
      if (near.value) near.value = false
      else api.ui.open('shop:counter')
      return true
    },
  })
}

interface Props {
  api: PluginApi
  shop: Shop
  version: ReadonlySignal<number>
  /** How large the chosen thing's picture is drawn (px). */
  look: number
  near: { value: boolean }
}

function Catalogue({ api, shop, version, look, near }: Props) {
  version.value
  const wallet = api.services.get('economy:wallet')
  const bells = wallet.bells.value
  const liked = shop.liked.value
  const items = api.registry('items')
  const goods = shop.today().flatMap((s) => s.goods)
  // (the order one opened it with: a row given a heart does not jump away from under the finger)
  const [first] = useState(liked)
  const parts = likedFirst(
    shop.today().map(({ shelf, goods }) => ({ id: shelf.id, name: shelf.name, goods })),
    first,
    'Избранное',
  )
  const waiting = awaited(first, goods)
  const [chosen, setChosen] = useState(() => {
    const all = parts.flatMap((p) => p.goods)
    return (all.find((g) => g.left > 0) ?? all[0])?.id ?? ''
  })
  useEffect(() => () => void (near.value = false), [])
  const thing = goods.find((g) => g.id === chosen)
  const def = items.get(chosen)
  const picture = useMemo(() => (chosen ? api.ui.itemIcon(chosen, look, thing?.finish) : ''), [chosen])
  const turn = ui.useTurn()
  const actor = api.entities.player()
  const nameOf = shop.nameOf
  const buy = () => {
    if (!thing || !actor) return
    const name = nameOf(thing.id)
    const r = shop.buy(actor, thing.id)
    const said =
      r === 'ok'
        ? t('Куплено: {name}', { name })
        : r === 'poor'
          ? t('Не хватает свистулек: ещё {n}', { n: formatNumber(thing.price - bells) })
          : t(r === 'full' ? 'В карманах нет места' : 'На сегодня закончилось')
    void api.ui.itemIcon(thing.id, undefined, thing.finish).then((url) => api.ui.toast(said, { icon: url }))
  }
  const heart = liked.includes(chosen)
  ui.useActions([
    { button: 'back', label: t('Назад') },
    !!thing && thing.left > 0 && { button: 'go', label: t('Купить'), ...(near.value ? { key: 'Enter', run: buy } : {}) },
    !!chosen && { button: 'y', label: t(near.value ? 'К полкам' : 'Рассмотреть'), key: 'KeyR', run: () => (near.value = !near.value) },
    !!chosen && { button: 'x', label: t(heart ? 'Убрать из избранного' : 'В избранное'), key: 'KeyF', run: () => shop.like(chosen) },
    near.value && { button: 'pad', label: t('Повернуть'), ...turn.by },
  ])
  const have = actor && chosen ? (api.services.find('items:inventory')?.count(actor, chosen) ?? 0) : 0
  const about = def?.description && t(def.description)
  if (near.value)
    return (
      <ui.Frame sunk>
        <ui.Turntable key={chosen} view={() => api.ui.itemView(chosen, thing?.finish)} turn={turn} label={nameOf(chosen)}>
          <ui.AsyncIcon src={picture} size={look} />
        </ui.Turntable>
        <div class="cl-stage">
          <h2>
            {nameOf(chosen)}
            {heart && <ui.Icon name="heart" size={30} />}
          </h2>
          {about && <p>{about}</p>}
          {thing && (
            <b data-short={thing.price > bells || undefined}>
              <ui.Coins value={thing.price} size={30} />
            </b>
          )}
        </div>
      </ui.Frame>
    )
  const row = (id: string, dim: boolean, note?: string, price?: number, finish?: Finish) => (
    <ui.Row
      key={id}
      icon={<ui.AsyncIcon src={api.ui.itemIcon(id, undefined, finish)} size={44} />}
      name={nameOf(id)}
      note={note}
      mark={liked.includes(id) && <ui.Icon name="heart" size={22} label={t('Избранное')} />}
      chosen={id === chosen}
      dim={dim}
      onChoose={() => setChosen(id)}
      onUse={price === undefined || dim ? undefined : buy}
      end={
        price !== undefined && (
          <>
            <span class="num" data-short={price > bells || undefined}>
              {formatNumber(price)}
            </span>
            <span class="coin">
              <ui.Icon name="coin" size={26} />
            </span>
          </>
        )
      }
    />
  )
  return (
    <>
      <ui.Frame grow={1.75}>
        <ui.List label={t('Лавка Тоши')}>
          {parts.map((part) => [
            <h3 key={part.id}>{t(part.name)}</h3>,
            ...part.goods.map((g) =>
              row(
                g.id,
                g.left <= 0,
                g.left <= 0 ? t('Закончилось') : Number.isFinite(g.left) && g.left > 1 ? t('Осталось: {n}', { n: g.left }) : undefined,
                g.price,
                g.finish,
              ),
            ),
          ])}
          {waiting.length > 0 && [<h3 key="waiting">{t('Привезут в другой день')}</h3>, ...waiting.map((id) => row(id, true))]}
        </ui.List>
      </ui.Frame>
      <ui.Frame sunk>
        <ui.Look picture={<ui.AsyncIcon src={picture} size={460} />} name={nameOf(chosen)} text={about}>
          <span class="cl-purse">
            {have > 0 && <ui.Badge>{t('У вас уже есть: {n}', { n: have })}</ui.Badge>}
            <ui.Badge>
              {t('В кошельке')} <ui.Coins value={bells} size={18} />
            </ui.Badge>
          </span>
        </ui.Look>
      </ui.Frame>
    </>
  )
}
