/** The selling box: what in the pockets it would buy, the chosen thing large beside it, and how many of it to sell. */
import { formatNumber, type PluginApi, t, ui, useState } from '@sdk'
import type { Config, Market, Wallet } from './index'
import { formatDemand } from './market'

/** The chosen thing's picture, px. */
const LARGE = 512
/** A price this near its usual one is not worth a word. */
const USUAL = 0.01

export function setupSellBox(api: PluginApi, d: { cfg: Config; wallet: Wallet; market: Market }): void {
  api.ui.window({ id: 'economy:sell', title: 'Ящик для продажи', sheet: 'full', component: () => <SellBox api={api} {...d} /> })
}

function SellBox({ api, cfg, wallet, market }: { api: PluginApi; cfg: Config; wallet: Wallet; market: Market }) {
  const inv = api.services.get('items:inventory')
  inv.version.value // re-render on pocket changes
  const items = api.registry('items')
  const actor = api.entities.player()
  const museum = api.services.find('museum:donations')
  const catalog = api.services.find('collection:catalog')
  const missing = (id: string) => !!museum && !!catalog?.get(id) && !museum.has(id)
  const price = (id: string) => market.sellPrice(id)
  // (a row is a pocket: a sale takes exactly the finish shown in it)
  const slots = (actor && inv.of(actor)?.slots) ?? []
  const goods = slots.flatMap((s, index) => (s && price(s.id) > 0 && !cfg.keepTags.some((tag) => items.isTagged(s.id, tag)) ? [{ ...s, index }] : []))
  const [at, setAt] = useState(goods[0]?.index ?? 0)
  // (sold out: the next one down is chosen)
  const thing = goods.find((g) => g.index >= at) ?? goods.at(-1)
  const [wanted, setWanted] = useState<number | null>(null)
  const count = Math.min(wanted ?? Infinity, thing?.count ?? 0)
  const [earned, setEarned] = useState(0)

  const sell = (id: string, n: number, index: number) => {
    const got = actor && slots[index]?.id === id ? inv.take(actor, index, n)?.count : 0
    if (!actor || !got) return 0
    const pay = price(id) * got
    wallet.add(pay)
    api.events.emit('economy:sold', { actor, id, count: got, bells: pay })
    api.deeds.did('sell', { actor, id, of: 'items', count: pay })
    return pay
  }
  const done = (pay: number) => {
    if (!pay) return
    api.audio.play('economy:coins')
    setEarned((n) => n + pay)
    setWanted(null)
  }
  const kept = (id: string) => cfg.keepUndonated && missing(id)
  const sellAll = () => done(goods.reduce((sum, g) => sum + (kept(g.id) ? 0 : sell(g.id, g.count, g.index)), 0))
  const total = goods.reduce((sum, g) => sum + (kept(g.id) ? 0 : price(g.id) * g.count), 0)
  const sellThis = () => thing && done(sell(thing.id, count, thing.index))
  ui.useActions([
    !!thing && { button: 'go', label: t('Продать') },
    total > 0 && { button: 'y', label: t('Продать всё: {n}', { n: formatNumber(total) }), key: 'KeyR', run: sellAll },
    !!thing &&
      thing.count > 1 && {
        button: 'pad',
        label: t('Сколько'),
        turn: (dir) => {
          if (dir === 'up' || dir === 'down') return false
          setWanted(Math.max(1, Math.min(thing.count, count + (dir === 'left' ? -1 : 1))))
        },
      },
  ])
  const nameOf = (id: string) => t(items.get(id)?.name ?? id)
  const category = thing && market.categoryOf(thing.id)
  const today = category ? market.demand(category) : 1
  return (
    <>
      <ui.Head title={t('Ящик для продажи')}>
        <span class="cl-purse">
          {earned > 0 && (
            <ui.Badge hot key={earned}>
              +{formatNumber(earned)}
            </ui.Badge>
          )}
          <ui.Coins value={wallet.bells.value} size={24} />
        </span>
      </ui.Head>
      {!thing ? (
        <ui.Empty icon="bag">{t('В карманах нечего продать. Инструменты ящик не берёт.')}</ui.Empty>
      ) : (
        <ui.Columns>
          <ui.Frame grow={1.4}>
            <ui.List label={t('Ящик для продажи')}>
              {goods.map((g) => (
                <ui.Row
                  key={g.index}
                  icon={
                    <ui.Thing finish={g.finish}>
                      <ui.AsyncIcon src={api.ui.itemIcon(g.id)} size={44} />
                    </ui.Thing>
                  }
                  name={nameOf(g.id)}
                  note={t('{n} шт. по {price}', { n: g.count, price: formatNumber(price(g.id)) })}
                  mark={missing(g.id) && <ui.Icon name="museum" size={22} />}
                  chosen={g === thing}
                  onChoose={() => (setAt(g.index), setWanted(null))}
                  onUse={sellThis}
                  end={
                    <>
                      <span class="num">{formatNumber(price(g.id) * g.count)}</span>
                      <span class="coin">
                        <ui.Icon name="coin" size={26} />
                      </span>
                    </>
                  }
                />
              ))}
            </ui.List>
          </ui.Frame>
          <ui.Frame sunk>
            <ui.Look
              picture={
                <ui.Thing finish={thing.finish}>
                  <ui.AsyncIcon src={api.ui.itemIcon(thing.id, LARGE)} size={400} />
                </ui.Thing>
              }
              name={nameOf(thing.id)}
              text={missing(thing.id) ? t('Этого ещё нет в музее.') : undefined}
            >
              {category && Math.abs(today - 1) >= USUAL && (
                <span class="cl-purse">
                  <ui.Badge>{t(today > 1 ? 'Сегодня дороже: {v}' : 'Сегодня дешевле: {v}', { v: formatDemand(today) })}</ui.Badge>
                </span>
              )}
              <div class="cl-sum">
                {thing.count > 1 && <ui.Stepper value={count} max={thing.count} label={t('Сколько')} onChange={setWanted} />}
                <ui.Coins value={price(thing.id) * count} size={30} />
              </div>
            </ui.Look>
          </ui.Frame>
        </ui.Columns>
      )}
      {cfg.keepUndonated && goods.some((g) => missing(g.id)) && <p class="cl-aside">{t('«Продать всё» не трогает то, чего ещё нет в музее.')}</p>}
    </>
  )
}
