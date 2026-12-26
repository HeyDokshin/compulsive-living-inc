/** The milestones on a whole sheet: each one's picture, how far it has come, and a star for every step taken. */
import { formatNumber, type PluginApi, t, ui, useState } from '@sdk'
import { useStyle } from './phone'

const TASKS = 'quests:board'

export function Milestones({ api }: { api: PluginApi }) {
  useStyle()
  const progress = api.services.find('quests:progress') ?? null
  progress?.points.value // (drawn again as points come in)
  const list = progress?.milestones() ?? []
  const [chosen, setChosen] = useState(list[0]?.id ?? '')
  ui.useActions([api.ui.hasWindow(TASKS) && { button: 'x', label: t('К заданиям'), key: 'KeyF', run: () => api.ui.open(TASKS) }])
  const reached = list.reduce((n, m) => n + m.tier, 0)
  const total = list.reduce((n, m) => n + m.tiers.length, 0)
  return (
    <>
      <ui.Heading>
        {t('Вехи')} <small class="cl-heading-note">{total > 0 && t('{n} из {total}', { n: reached, total })}</small>
      </ui.Heading>
      {!list.length && <ui.Empty icon="medal">{t('Пока здесь пусто.')}</ui.Empty>}
      <ui.Tiles label={t('Вехи')} width={230} columns={4}>
        {list.map((m) => {
          const next = m.tiers[m.tier]
          return (
            <ui.Tile
              key={m.id}
              icon={<ui.AnyIcon value={m.icon} size={64} />}
              name={t(m.name)}
              note={t(m.text, { value: formatNumber(m.value) })}
              value={next === undefined ? 1 : m.value / next}
              count={next === undefined ? t('Все пройдены') : `${formatNumber(m.value)} / ${formatNumber(next)}`}
              mark={
                <span class="cl-stars" role="img" aria-label={t('{n} из {total}', { n: m.tier, total: m.tiers.length })}>
                  {m.tiers.map((at, i) => (
                    <ui.Icon key={at} name={i < m.tier ? 'star' : 'starEmpty'} size={17} />
                  ))}
                </span>
              }
              chosen={m.id === chosen}
              onChoose={() => setChosen(m.id)}
            />
          )
        })}
      </ui.Tiles>
    </>
  )
}
