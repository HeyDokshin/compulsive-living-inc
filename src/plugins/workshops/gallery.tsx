/** All exhibitions of the workshops: what stands in the museum, and what is still waited for. */
import { t, ui, useState } from '@sdk'
import { itemOf, l, LARGE, pieceName, TILE, type Desk } from './desk'
import { hall, visit } from './rooms'

export function setupGallery(d: Desk): void {
  d.api.ui.window({
    id: 'workshops:gallery',
    get title() {
      return t('Выставки мастерских')
    },
    sheet: 'full',
    component: () => <Gallery {...d} />,
  })
}

function Gallery({ api, album }: Desk) {
  const a = album.value
  const items = api.registry('items')
  const shows = api
    .registry('workshops:trades')
    .all()
    .flatMap((b) =>
      [...b.shows, { name: l('Витрина', 'Showcase'), works: [b.study, b.project] }].map((s, i) => {
        const key = `${b.id}/${i}`
        const shown = a.displays[key]
        return {
          key,
          name: `${t(b.name)}: ${t(s.name)}`,
          works: s.works.map((id, k) => ({
            key: `${key}/${k}`,
            item: shown?.[k]?.item ?? itemOf(api, id),
            finish: shown?.[k]?.finish,
            name: pieceName(api, id),
            shown: !!shown,
          })),
        }
      }),
    )
  const works = shows.flatMap((s) => s.works)
  const [at, setAt] = useState(() => (works.find((w) => w.shown) ?? works[0])?.key)
  const w = works.find((x) => x.key === at)
  const toHall = api.services.find('rooms:kit') && api.interiors.current !== hall
  ui.useActions([
    !!toHall && { button: 'y', label: l('Войти в выставочный зал', 'Visit the exhibition hall'), key: 'KeyR', run: () => visit(api, hall) },
    { button: 'x', label: t('Мастерские'), key: 'KeyF', run: () => api.ui.open('workshops:studio') },
  ])
  if (!w) return <ui.Empty icon="museum">{l('Идёт сбор работ', 'Accepting entries')}</ui.Empty>
  const nameOf = (x: (typeof works)[number]) => t(items.get(x.item)?.name ?? x.name)
  return (
    <>
      <ui.Heading>{t('Выставки мастерских')}</ui.Heading>
      <ui.Columns>
        <ui.Frame grow={1.45}>
          <ui.Tiles label={t('Выставки мастерских')} width={128}>
            {shows.map((s) => [
              <h3 key={s.key}>
                {s.name}
                {!s.works[0]!.shown && ` · ${l('идёт сбор работ', 'accepting entries')}`}
              </h3>,
              ...s.works.map((x) => (
                <ui.Tile
                  key={x.key}
                  icon={
                    <ui.Thing finish={x.finish}>
                      <ui.AsyncIcon src={api.ui.itemIcon(x.item, TILE)} size={72} />
                    </ui.Thing>
                  }
                  name={nameOf(x)}
                  dim={!x.shown}
                  chosen={x === w}
                  onChoose={() => setAt(x.key)}
                />
              )),
            ])}
          </ui.Tiles>
        </ui.Frame>
        <ui.Frame sunk>
          <ui.Look
            picture={
              <ui.Thing finish={w.finish}>
                <ui.AsyncIcon src={api.ui.itemIcon(w.item, LARGE)} size={400} />
              </ui.Thing>
            }
            name={nameOf(w)}
            text={w.shown ? l('В музее', 'On display') : l('Идёт сбор работ', 'Accepting entries')}
          />
        </ui.Frame>
      </ui.Columns>
    </>
  )
}
