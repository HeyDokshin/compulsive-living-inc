/** The encyclopedia: a page of big pictures for each kind of find, and the chosen one large beside it — where, when and what it is. */
import { formatNumber, localeTag, t, ui, useMemo, useState, type PluginApi } from '@sdk'
import { describeHours, describeMonths, hourOk, isAvailable, monthOk, MONTH_NAMES } from './availability'
import type { Catalog, SpeciesDef } from './index'
import { alive, KINDS, type Kind } from './kinds'

const KIND_TITLE: Record<Kind, string> = { fish: 'Рыбы', bug: 'Насекомые', fossil: 'Окаменелости', mineral: 'Минералы' }
const KIND_ICON = { fish: 'fish', bug: 'butterfly', fossil: 'fossil', mineral: 'gem' } as const
/** Shadows in the water, by a fish's size (1…6). */
const SHADOWS = ['крошечная', 'маленькая', 'средняя', 'большая', 'очень большая', 'огромная']
const DAY_MS = 86_400_000
/** Hours of the day strip that are named. */
const NAMED_HOURS = 6

const dateOf = (day: number) => new Date(day * DAY_MS).toLocaleDateString(localeTag(), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

interface Props {
  api: PluginApi
  catalog: Catalog
  /** The large picture's side (px). */
  look: number
  placeName: (place: string) => string
}

export function Book(props: Props) {
  const { api, catalog } = props
  catalog.version.value // re-render on changes
  const [kind, setKind] = useState<Kind>('fish')
  const [picked, setPicked] = useState('')
  const [nowOnly, setNowOnly] = useState(false)
  const all = catalog.all(kind)
  const here = catalog.conditions()
  const filtered = nowOnly && alive(kind)
  const list = filtered ? all.filter((s) => isAvailable(s, here)) : all
  const chosen = list.find((s) => s.id === picked) ?? list.find((s) => catalog.has(s.id)) ?? list[0]
  const donations = api.services.find('museum:donations')
  ui.useActions([alive(kind) && { button: 'x', label: t(nowOnly ? 'Показать всех' : 'Кто водится сейчас'), key: 'KeyF', run: () => setNowOnly(!nowOnly) }])
  return (
    <>
      <ui.Head title={t('Энциклопедия')}>
        <ui.Tabs label={t('Энциклопедия')}>
          {KINDS.map((k) => (
            <ui.Button key={k} tab secondary={k !== kind} onClick={() => setKind(k)}>
              <ui.Icon name={KIND_ICON[k]} size={20} />
              {t(KIND_TITLE[k])} {catalog.all(k).filter((s) => catalog.has(s.id)).length}/{catalog.all(k).length}
            </ui.Button>
          ))}
        </ui.Tabs>
      </ui.Head>
      <ui.Columns>
        <ui.Frame grow={1.7}>
          {chosen ? (
            <ui.Tiles key={`${kind} ${filtered}`} label={t(KIND_TITLE[kind])} width={138}>
              {list.map((s) => {
                const known = catalog.has(s.id)
                const picture = <ui.AsyncIcon src={api.ui.itemIcon(s.id)} size={84} />
                return (
                  <ui.Tile
                    key={s.id}
                    icon={known ? picture : <span class="cl-shade">{picture}</span>}
                    name={known ? t(s.name) : '???'}
                    mark={donations?.has(s.id) && <ui.Icon name="museum" size={20} label={t('В музее')} />}
                    chosen={s === chosen}
                    onChoose={() => setPicked(s.id)}
                  />
                )
              })}
            </ui.Tiles>
          ) : (
            <ui.Empty icon={KIND_ICON[kind]}>{t('Сейчас никого не встретить. Загляните в другой час.')}</ui.Empty>
          )}
        </ui.Frame>
        {chosen && (
          <ui.Frame sunk>
            <About key={chosen.id} {...props} s={chosen} />
          </ui.Frame>
        )}
      </ui.Columns>
    </>
  )
}

function About({ api, catalog, s, look, placeName }: Props & { s: SpeciesDef }) {
  const known = catalog.has(s.id)
  const picture = useMemo(() => api.ui.itemIcon(s.id, look), [s.id])
  const big = <ui.AsyncIcon src={picture} size={look} />
  if (!known)
    return (
      <ui.Look
        picture={<span class="cl-shade">{big}</span>}
        name="???"
        text={t(alive(s.kind) ? 'Ещё не найдено. Ищите в разное время дня и года.' : 'Ещё не найдено. Ищите под землёй и в камнях.')}
      />
    )
  const here = catalog.conditions()
  const day = catalog.since(s.id)
  // (as they fall here: in the south half a year later)
  const months = MONTH_NAMES.map((_, m) => m + 1).filter((m) => monthOk(s.months, m - 1, here.hemisphere))
  return (
    <ui.Look picture={big} name={t(s.name)} text={s.description && t(s.description)}>
      <ui.Facts
        items={[
          alive(s.kind) && isAvailable(s, here) && ['check', t('Водится сейчас')],
          s.place.length > 0 && ['pin', s.place.map(placeName).join(', ')],
          s.weather === 'rain' && ['rain', t('только в дождь')],
          s.weather === 'dry' && ['sun', t('без дождя')],
          s.kind === 'fish' && ['fish', t('тень {size}', { size: t(SHADOWS[s.size - 1]!) })],
          ['coin', formatNumber(s.price)],
          day !== undefined && ['calendar', t('Первая находка — {date}', { date: dateOf(day) })],
          api.services.find('museum:donations')?.has(s.id) && ['museum', t('В музее')],
        ]}
      />
      {alive(s.kind) && (
        <>
          <ui.Strip
            label={t('В году')}
            says={describeMonths(months)}
            parts={MONTH_NAMES.map((name, m) => ({ on: months.includes(m + 1), name: t(name).slice(0, 1).toUpperCase() }))}
            now={here.month}
          />
          <ui.Strip
            label={t('В сутках')}
            says={describeHours(s.hours)}
            parts={Array.from({ length: 24 }, (_, h) => ({ on: hourOk(s.hours, h + 0.5), name: h % NAMED_HOURS ? undefined : String(h) }))}
            now={Math.floor(here.hour)}
          />
        </>
      )}
    </ui.Look>
  )
}
