/** The workshops' window: the three trades, and the pages of each — making, orders, finishing, exhibitions, the shelf. */
import { have, t, tally, ui, useState } from '@sdk'
import { itemOf, LARGE, pieceName, TILE, tradeOf, type Desk, type Page, type PageProps } from './desk'
import { Finishing } from './finish'
import { Orders, Shows } from './orders'
import { nextLesson, putAway } from './progress'
import { visit } from './rooms'
import { supplies } from './supplies'
import { teach } from './talk'

export function setupStudio(d: Desk): void {
  const { api, at } = d
  api.ui.window({
    id: 'workshops:studio',
    get title() {
      return t('Мастерские')
    },
    sheet: 'full',
    component: () => <Studio {...d} />,
    onBack: () => {
      if (at.value.page !== 'supplies') return false
      at.value = { ...at.value, page: 'bench' }
      return true
    },
  })
}

function Studio(d: Desk) {
  const { api, album, at } = d
  const b = tradeOf(d)
  if (!b) return null
  const a = album.value
  // (the shelf's page goes with the last thing on it)
  const page: Page = at.value.page === 'shelf' && !a.shelf.length ? 'bench' : at.value.page
  const go = (to: Page) => void (at.value = { trade: b.id, page: to })
  const made = b.recipes.filter((r) => a.works[r]).length
  const taken = b.orders.filter((o) => a.orders.includes(o.recipe)).length
  const pages: Array<[Page, string]> = [
    ['bench', `${t('Верстак')} · ${made}/${b.recipes.length}`],
    ['orders', `${t('Заказы')} · ${taken}/${b.orders.length}`],
    ['finish', t('Отделка')],
    ['shows', t('Выставки')],
    ...(a.shelf.length ? [['shelf', `${t('Полка')} · ${a.shelf.length}`] as [Page, string]] : []),
  ]
  const props = { ...d, b }
  return (
    <>
      <ui.Head title={t('Мастерские')}>
        <ui.Modes
          label={t('Мастерские')}
          items={api
            .registry('workshops:trades')
            .all()
            .map((x) => ({ id: x.id, label: t(x.name) }))}
          value={b.id}
          onPick={(id) => void (at.value = { trade: id, page: 'bench' })}
        />
        {api.services.find('rooms:kit') && api.interiors.current !== b.id && (
          <ui.Button secondary onClick={() => visit(api, b.id)}>
            {t('В гости к мастеру')}
          </ui.Button>
        )}
      </ui.Head>
      <div class="cl-head">
        <ui.Tabs>
          {pages.map(([id, name]) => (
            <ui.Button key={id} tab secondary={id !== page && !(id === 'bench' && page === 'supplies')} onClick={() => go(id)}>
              {name}
            </ui.Button>
          ))}
        </ui.Tabs>
        {page === 'bench' && made < b.recipes.length && (
          <ui.Button secondary onClick={() => go('supplies')}>
            {t('Что собрать')}
          </ui.Button>
        )}
      </div>
      {page === 'bench' && <Bench key={b.id} {...props} />}
      {page === 'supplies' && <Supplies {...props} />}
      {page === 'orders' && <Orders key={b.id} {...props} />}
      {page === 'finish' && <Finishing {...props} />}
      {page === 'shows' && <Shows key={b.id} {...props} />}
      {page === 'shelf' && <Shelf {...props} />}
    </>
  )
}

function Bench(d: PageProps) {
  const { api, album, b } = d
  const book = api.services.get('crafting:book')
  const lesson = nextLesson(b, album.value, (id) => book.knows(id))
  return (
    <>
      {lesson && (
        <div class="cl-strip">
          <ui.Icon name="book" size={30} />
          <span>
            {lesson.recipes.map((id) => t(pieceName(api, id))).join(', ')}
            {lesson.remaining > 0 && (
              <small>
                {t('Сделай ещё разных работ')}: {lesson.remaining}
              </small>
            )}
          </span>
          {lesson.remaining === 0 && <ui.Button onClick={() => teach(d)}>{t('Начать урок')}</ui.Button>}
        </div>
      )}
      {b.recipes.some((id) => book.knows(id)) &&
        api.services.get('crafting:workshop')(b.recipes, (id, count) => {
          album.value = putAway(album.peek(), { id, count })
          api.ui.toast(t('Работа на полке мастерской'))
        })}
    </>
  )
}

/** All that is still to be gathered for the pieces not made yet, and what is made of it in batches. */
function Supplies({ api, album, b }: PageProps) {
  const { missing, batches } = supplies(api, b, album.value)
  const items = api.registry('items')
  const actor = api.entities.player()
  const pocket = tally((actor && api.services.get('items:inventory').of(actor)?.slots) ?? [])
  const hasTag = (id: string, tag: string) => items.isTagged(id, tag)
  const nameOf = (id: string) => (id === '#garden:flowers' ? t('Любые цветы') : id === '#core:fruits' ? t('Любые фрукты') : t(items.get(id)?.name ?? id))
  if (!missing.size && !batches.size) return <ui.Empty icon="check">{t('Все материалы собраны')}</ui.Empty>
  return (
    <ui.Frame>
      <ui.Scroll>
        <p class="cl-aside">{t('Учитываю вещи в карманах. С полки сначала забери материалы.')}</p>
        <ui.Needs label={t('Что собрать')}>
          {[...missing].map(([id, n]) => {
            const got = have(id.startsWith('#') ? { tag: id, count: n } : { item: id, count: n }, pocket, hasTag)
            const like = id.startsWith('#') ? items.all().find((i) => hasTag(i.id, id))?.id : id
            return <ui.Need key={id} icon={<ui.AsyncIcon src={api.ui.itemIcon(like ?? '')} size={46} />} name={nameOf(id)} have={got} need={got + n} />
          })}
        </ui.Needs>
        {batches.size > 0 && (
          <>
            <p class="cl-aside">{t('Сколько партий изготовить')}</p>
            <ui.Needs label={t('Сколько партий изготовить')}>
              {[...batches].map(([id, n]) => (
                <ui.Need key={id} icon={<ui.AsyncIcon src={api.ui.itemIcon(itemOf(api, id))} size={46} />} name={t(pieceName(api, id))} have={0} need={n} />
              ))}
            </ui.Needs>
          </>
        )}
      </ui.Scroll>
    </ui.Frame>
  )
}

/** What didn't fit in the pockets when it was made. */
function Shelf({ api, album }: PageProps) {
  const [at, setAt] = useState(0)
  const a = album.value
  const chosen = Math.min(at, a.shelf.length - 1)
  const s = a.shelf[chosen]
  const nameOf = (id: string) => t(api.registry('items').get(id)?.name ?? id)
  const take = () => {
    const actor = api.entities.player()
    if (!actor || !s || album.peek() !== a) return
    const left = api.services.get('items:inventory').add(actor, s.id, s.count, { quiet: true, finish: s.finish })
    if (left === s.count) return api.ui.toast(t('Карманы полны'))
    const shelf = a.shelf.slice()
    shelf.splice(chosen, 1, ...(left ? [{ ...s, count: left }] : []))
    album.value = { ...a, shelf }
  }
  ui.useActions([{ button: 'go', label: t('Забрать') }])
  if (!s) return null
  return (
    <ui.Columns>
      <ui.Frame grow={1.45}>
        <ui.Tiles label={t('Полка мастерской')} width={138}>
          {a.shelf.map((x, i) => (
            <ui.Tile
              key={i}
              icon={
                <ui.Thing finish={x.finish}>
                  <ui.AsyncIcon src={api.ui.itemIcon(x.id, TILE)} size={76} />
                </ui.Thing>
              }
              name={nameOf(x.id)}
              mark={x.count > 1 && <ui.Badge>×{x.count}</ui.Badge>}
              chosen={i === chosen}
              onChoose={() => setAt(i)}
              onUse={take}
            />
          ))}
        </ui.Tiles>
      </ui.Frame>
      <ui.Frame sunk>
        <ui.Look
          picture={
            <ui.Thing finish={s.finish}>
              <ui.AsyncIcon src={api.ui.itemIcon(s.id, LARGE)} size={400} />
            </ui.Thing>
          }
          name={nameOf(s.id)}
          text={t('Здесь лежит то, что не поместилось в карманы.')}
        >
          <ui.Button onClick={take}>{t('Забрать')}</ui.Button>
        </ui.Look>
      </ui.Frame>
    </ui.Columns>
  )
}
