/** Today's prices, the best first, each with its last days as little bars. */
import { registerStrings, t, ui, useState, type PluginApi } from '@sdk'
import type { Market, MarketCategoryDef } from './index'
import { formatDemand } from './market'

registerStrings('ru', {
  'ec.dear': 'Сегодня в цене',
  'ec.usual': 'Сегодня подешевле',
  'ec.best': 'Лучшая цена за эти дни',
  'ec.better': 'Дороже, чем вчера',
  'ec.worse': 'Дешевле, чем вчера',
  'ec.same': 'Как и вчера',
  'ec.morning': 'Цены меняются каждое утро.',
})
registerStrings('en', {
  'ec.dear': 'Dear today',
  'ec.usual': 'Cheaper today',
  'ec.best': 'The best price of these days',
  'ec.better': 'Dearer than yesterday',
  'ec.worse': 'Cheaper than yesterday',
  'ec.same': 'The same as yesterday',
  'ec.morning': 'Prices change every morning.',
})

/** A bar of the chart: its width and the gap after it, and how high the highest and the lowest are (px). */
const BAR = { w: 8, apart: 4, most: 32, least: 7 }

function Chart({ days }: { days: number[] }) {
  const low = Math.min(...days)
  const span = Math.max(0.01, Math.max(...days) - low)
  const width = days.length * (BAR.w + BAR.apart) - BAR.apart
  return (
    <svg
      preserveAspectRatio="none"
      style={{ maxWidth: '9vw' }}
      width={width}
      height={BAR.most}
      viewBox={`0 0 ${width} ${BAR.most}`}
      role="img"
      aria-label={days.map(formatDemand).join(', ')}
    >
      {days.map((m, i) => {
        const h = BAR.least + ((m - low) / span) * (BAR.most - BAR.least)
        const today = i === days.length - 1
        return (
          <rect
            key={i}
            x={i * (BAR.w + BAR.apart)}
            y={BAR.most - h}
            width={BAR.w}
            height={h}
            rx={BAR.w / 2}
            fill={today ? 'var(--sh-accent)' : 'rgba(255, 255, 255, .85)'}
            stroke={today ? 'none' : 'rgba(60, 45, 60, .18)'}
          />
        )
      })}
    </svg>
  )
}

export function MarketBoard({ api, market, period }: { api: PluginApi; market: Market; period: number }) {
  // oldest first, today the last
  const all = market
    .categories()
    .map((c) => ({ c, days: Array.from({ length: period }, (_, i) => market.demand(c, period - 1 - i)) }))
    .map((x) => ({ ...x, today: x.days.at(-1)! }))
    .sort((a, b) => b.today - a.today)
  const [id, setId] = useState(all[0]?.c.id)
  const said = (days: number[]) => {
    const [before, today] = days.slice(-2) as [number, number]
    if (today > 1 && today >= Math.max(...days)) return t('ec.best')
    return t(today > before ? 'ec.better' : today < before ? 'ec.worse' : 'ec.same')
  }
  const row = ({ c, days, today }: { c: MarketCategoryDef; days: number[]; today: number }) => (
    <ui.Row
      key={c.id}
      icon={<ui.Picture api={api} item={c.item} icon={c.icon} color="#d79a1f" size={44} />}
      name={t(c.name)}
      note={said(days)}
      chosen={c.id === id}
      onChoose={() => setId(c.id)}
      end={
        <>
          <span>
            <Chart days={days} />
          </span>
          <span class="num" data-short={today < 1 || undefined}>
            {formatDemand(today)}
          </span>
        </>
      }
    />
  )
  return (
    <>
      <ui.Heading>{t('Цены дня')}</ui.Heading>
      <ui.List label={t('Цены дня')}>
        <h3>{t('ec.dear')}</h3>
        {all.filter((x) => x.today >= 1).map(row)}
        <h3>{t('ec.usual')}</h3>
        {all.filter((x) => x.today < 1).map(row)}
      </ui.List>
      <ui.Note icon="clock">{t('ec.morning')}</ui.Note>
    </>
  )
}
