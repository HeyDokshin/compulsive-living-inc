/** Today's prices: each kind of goods with the last days as bars. */
import { type PluginApi, t, ui, useState } from '@sdk'
import type { Market } from './index'
import { formatDemand } from './market'

/** How tall a bar is (%): of the lowest price there is, and for each whole price over it. */
const BAR = { least: 14, share: 86, from: 0.6, span: 0.8 }

export function setupMarketBoard(api: PluginApi, market: Market, period: number): void {
  api.ui.window({ id: 'economy:market', title: 'Цены дня', sheet: 'full', component: () => <MarketBoard market={market} period={period} /> })
}

function MarketBoard({ market, period }: { market: Market; period: number }) {
  const days = Array.from({ length: period }, (_, i) => period - 1 - i) // oldest first
  // the dearest first: that is what one came for
  const [all] = useState(() => [...market.categories()].sort((a, b) => market.demand(b) - market.demand(a)))
  const [chosen, setChosen] = useState(all[0]?.id)
  return (
    <>
      <ui.Heading>{t('Цены дня')}</ui.Heading>
      <ui.Tiles label={t('Цены дня')} width={210} columns={3}>
        {all.map((c) => {
          const today = market.demand(c)
          return (
            <ui.Tile
              key={c.id}
              icon={
                <span class="cl-bars" aria-hidden="true">
                  {days.map((d) => (
                    <i
                      key={d}
                      data-now={d === 0 || undefined}
                      style={{ height: `${BAR.least + BAR.share * Math.max(0, Math.min(1, (market.demand(c, d) - BAR.from) / BAR.span))}%` }}
                    />
                  ))}
                </span>
              }
              name={
                <span class="cl-named">
                  <ui.AnyIcon value={c.icon} size={26} />
                  {t(c.name)}
                </span>
              }
              mark={
                <b class="cl-trend" data-up={today >= 1 || undefined}>
                  {formatDemand(today)}
                </b>
              }
              chosen={c.id === chosen}
              onChoose={() => setChosen(c.id)}
            />
          )
        })}
      </ui.Tiles>
      <p class="cl-aside">{t('Столбики — цены за последние дни. Цены меняются каждое утро.')}</p>
    </>
  )
}
