/** The office's page of catalogues: things to order, each with its picture and price; they come by the morning's mail. */
import { type PluginApi, t, ui, useState } from '@sdk'
import type { Desk } from './index'

export function Orders({ api, desk, say }: { api: PluginApi; desk: Desk; say: (text: string) => void }) {
  const pages = desk.catalog()
  const items = api.registry('items')
  const bells = api.services.find('economy:wallet')?.bells.value ?? 0
  const [chosen, setChosen] = useState(pages[0]?.goods[0]?.id ?? '')
  const nameOf = (id: string) => t(items.get(id)?.name ?? id)
  const coming = desk.state.value.orders.map((o) => o.item)
  ui.useActions([pages.length > 0 && { button: 'go', label: t('ad.catalog.order') }])
  if (!pages.length) return <ui.Empty icon="book">{t('ad.catalog.locked')}</ui.Empty>
  return (
    <ui.Frame>
      <ui.List label={t('ad.tab.catalog')}>
        {coming.length > 0 && (
          <div class="cl-ad-coming">
            <ui.Icon name="box" size={28} />
            {t('ad.catalog.coming')}
            {coming.map((id, i) => (
              <span key={i} title={nameOf(id)}>
                <ui.AsyncIcon src={api.ui.itemIcon(id)} size={38} alt={nameOf(id)} />
              </span>
            ))}
          </div>
        )}
        {pages.map(({ def, goods }) => [
          <h3 key={def.id} data-catalog={def.id}>
            {t(def.title)}
          </h3>,
          ...goods.map((g) => (
            <ui.Row
              key={`${def.id} ${g.id}`}
              icon={<ui.AsyncIcon src={api.ui.itemIcon(g.id)} size={50} />}
              name={nameOf(g.id)}
              chosen={g.id === chosen}
              onChoose={() => setChosen(g.id)}
              onUse={() => say(t(`ad.catalog.${desk.order(g.id)}`, { name: nameOf(g.id) }))}
              end={
                <span class="num" data-short={g.price > bells || undefined}>
                  <ui.Coins value={g.price} />
                </span>
              }
            />
          )),
        ])}
      </ui.List>
    </ui.Frame>
  )
}
