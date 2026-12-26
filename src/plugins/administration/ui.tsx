/** The island office's window: residents and tourists, buildings, and the office's own next level. */
import { formatNumber, type PluginApi, t, ui, useState } from '@sdk'
import type { Desk } from './index'
import { left } from './logic'

export type Tab = 'people' | 'buildings' | 'catalog' | 'growth'

const column = { display: 'flex', flexDirection: 'column', gap: '8px' } as const
const row = { display: 'flex', alignItems: 'center', gap: '8px' } as const
const soft = { fontSize: '12px', color: 'var(--ui-text-soft)' } as const
const fmt = formatNumber
/** The papers, and what is said over them. */
export const OFFICE_WIDTH = 'min(560px, 92vw)'

export function OfficeWindow(props: {
  api: PluginApi
  desk: Desk
  /** The page it opens at. */
  first?: Tab
  /** Its height at most (shares of the screen's, %). */
  tall?: number
  onTab?: (tab: Tab) => void
}) {
  const { api, desk, first = 'people', tall = 70, onTab } = props
  const [tab, setTab] = useState<Tab>(first)
  const [note, setNote] = useState('')
  const [asking, setAsking] = useState<string | null>(null)
  const [, redraw] = useState(0)
  const again = (text = '') => (setNote(text), redraw((n) => n + 1))
  const s = desk.state.value
  const bond = api.services.get('villagers:bond')
  const office = api.services.get('villagers:office')
  const tourists = api.services.find('villagers:tourists') ?? null
  const wallet = api.services.find('economy:wallet') ?? null
  wallet?.bells.value
  const actor = api.entities.player()
  const items = api.registry('items')
  const nameOf = (id: string) => t(bond.def(id)?.name ?? id)

  let body
  if (tab === 'people') {
    const here = tourists?.here() ?? null
    const queue = tourists?.queue() ?? []
    const ids = bond.ids()
    body = (
      <div style={column}>
        <div style={soft}>{t('ad.people.count', { count: ids.length, max: office.limit() })}</div>
        {ids.map((id) => {
          const hearts = bond.get(id)?.hearts ?? 0
          const leaving = office.leaving(id) >= 0
          return (
            <div key={id} class="cl-line" data-resident={id}>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 800 }}>{nameOf(id)}</div>
                <div style={soft}>
                  {'♥'.repeat(hearts)}
                  {'♡'.repeat(5 - hearts)}
                  {leaving ? ` · ${t('ad.people.leaving')}` : ''}
                </div>
              </div>
              <ui.Button secondary onClick={() => (desk.marker(id), api.ui.close())}>
                {t('ad.people.move')}
              </ui.Button>
              {leaving ? (
                <ui.Button secondary onClick={() => (office.keep(id), again())}>
                  {t('ad.people.keep')}
                </ui.Button>
              ) : (
                <ui.Button secondary onClick={() => (setAsking(id), setNote(''))}>
                  {t('ad.people.ask')}
                </ui.Button>
              )}
            </div>
          )
        })}
        {asking && (
          <div style={{ ...column, padding: '10px', borderRadius: '12px', background: 'var(--ui-line)' }} data-confirm={asking}>
            <div style={{ fontSize: '13px' }}>{t('ad.confirm', { name: nameOf(asking) })}</div>
            <div style={row}>
              <ui.Button onClick={() => (office.askToLeave(asking), setAsking(null), again())}>{t('ad.confirm.yes')}</ui.Button>
              <ui.Button secondary onClick={() => setAsking(null)}>
                {t('ad.confirm.no')}
              </ui.Button>
            </div>
          </div>
        )}
        <div style={{ ...row, borderTop: '1px solid var(--ui-line)', paddingTop: '8px' }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 800 }}>{here ? t('ad.tourist', { name: nameOf(here) }) : t('ad.tourist.none')}</div>
            {queue.length > 0 && <div style={soft}>{t('ad.tourist.next', { names: queue.map(nameOf).join(', ') })}</div>}
          </div>
          {here && tourists && (
            <ui.Button
              onClick={() => {
                const no = tourists.invite()
                again(t(no ? `ad.tourist.${no}` : 'ad.tourist.stays'))
              }}
            >
              {t('ad.tourist.invite')}
            </ui.Button>
          )}
        </div>
      </div>
    )
  } else if (tab === 'buildings') {
    const house = api.services.find('house:works') ?? null
    const shop = api.services.find('shop:counter') ?? null
    const nextHouse = house?.next() ?? null
    const nextShop = shop?.next() ?? null
    const cellar = house?.cellar() ?? null
    const sideRooms = house?.sideRooms() ?? []
    const price = (c: { bells: number; items: Array<{ item: string; count: number }> }) =>
      [t('ad.bells', { n: fmt(c.bells) }), ...c.items.map((it) => `${t(items.get(it.item)?.name ?? it.item)} ×${it.count}`)].join(', ')
    body =
      s.level < desk.buildingsLevel ? (
        <div style={{ fontSize: '13px' }}>{t('ad.buildings.locked')}</div>
      ) : (
        <div style={column}>
          {house && (
            <div style={row}>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 800 }}>{t('ad.house')}</div>
                <div style={soft}>{nextHouse ? t('ad.house.next', { name: t(nextHouse.name), cost: fmt(nextHouse.cost) }) : t('ad.house.max')}</div>
              </div>
              {nextHouse && <ui.Button onClick={() => again(t(`ad.house.${house.order()}`))}>{t('ad.house.order')}</ui.Button>}
            </div>
          )}
          {house && cellar && (
            <div style={row}>
              <div style={{ ...soft, flex: 1 }}>{t('ad.rooms.cellar', { w: cellar.w, d: cellar.d, cost: fmt(cellar.cost) })}</div>
              <ui.Button secondary onClick={() => again(t(`ad.house.${house.dig()}`))}>
                {t('ad.rooms.dig')}
              </ui.Button>
            </div>
          )}
          {house && sideRooms.some((r) => r.may === 'ok') && (
            <div style={row}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '13px' }}>{t('ad.newroom')}</div>
                <div style={soft}>{t('ad.newroom.cost', { cost: price(sideRooms[0]!.cost) })}</div>
              </div>
              {sideRooms
                .filter((r) => r.may === 'ok')
                .map((r) => (
                  <ui.Button key={r.side} secondary data-add-room={r.side} onClick={() => again(t(`ad.newroom.${house.addRoom(r.side)}`))}>
                    {t(`ad.rooms.${r.side}`)}
                  </ui.Button>
                ))}
            </div>
          )}
          {house && sideRooms.some((r) => r.may === 'tent') && <div style={soft}>{t('ad.rooms.tent')}</div>}
          {house?.rooms().map((room) => (
            <div key={room.id} class="cl-line" data-room={room.id}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '13px' }}>{t('ad.rooms.room', { name: room.name, w: room.w, d: room.d })}</div>
                {!room.sides.some((sd) => sd.may === 'tent') && (
                  <div style={soft}>{room.sides.some((sd) => sd.may === 'ok') ? t('ad.rooms.cost', { cost: price(room.cost) }) : t('ad.rooms.full')}</div>
                )}
              </div>
              {room.sides
                .filter((sd) => sd.may === 'ok')
                .map((sd) => (
                  <ui.Button
                    key={sd.side}
                    secondary
                    data-side={sd.side}
                    onClick={() => again(t(`ad.rooms.${house.extend(room.id, sd.side)}`, { name: room.name }))}
                  >
                    {t(`ad.rooms.${sd.side}`)}
                  </ui.Button>
                ))}
            </div>
          ))}
          {shop && (
            <div style={row}>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 800 }}>{t('ad.shop')}</div>
                <div style={soft}>
                  {t('ad.shop.level', { level: shop.level() })}{' '}
                  {nextShop
                    ? t('ad.shop.next', {
                        cost: [
                          t('ad.bells', { n: fmt(nextShop.bells) }),
                          ...nextShop.items.map((it) => `${t(items.get(it.item)?.name ?? it.item)} ×${it.count}`),
                        ].join(', '),
                      })
                    : t('ad.shop.max')}
                </div>
              </div>
              {nextShop && actor && <ui.Button onClick={() => again(t(`ad.shop.${shop.upgrade(actor)}`))}>{t('ad.shop.upgrade')}</ui.Button>}
            </div>
          )}
          <div style={{ ...column, borderTop: '1px solid var(--ui-line)', paddingTop: '8px' }}>
            <div style={{ fontWeight: 800 }}>{t('ad.homes')}</div>
            <div style={soft}>
              {t('ad.homes.cost', {
                cost: [
                  t('ad.bells', { n: fmt(desk.homeCost.bells) }),
                  ...desk.homeCost.items.map((it) => `${t(items.get(it.item)?.name ?? it.item)} ×${it.count}`),
                ].join(', '),
              })}
            </div>
            {bond.ids().map((id) => (
              <div key={id} style={row} data-home={id}>
                <div style={{ flex: 1, fontSize: '13px' }}>
                  {nameOf(id)} · {t(office.inTent(id) ? 'ad.homes.tent' : 'ad.homes.house')}
                </div>
                {office.inTent(id) && (
                  <ui.Button onClick={() => again(t(`ad.homes.${desk.buildHome(id)}`, { name: nameOf(id) }))}>{t('ad.homes.build')}</ui.Button>
                )}
              </div>
            ))}
          </div>
        </div>
      )
  } else if (tab === 'catalog') {
    const pages = desk.catalog()
    const coming = s.orders.map((o) => t(items.get(o.item)?.name ?? o.item))
    body = !pages.length ? (
      <div style={{ fontSize: '13px' }}>{t('ad.catalog.locked')}</div>
    ) : (
      <div style={column}>
        {coming.length > 0 && <div style={soft}>{t('ad.catalog.coming', { names: coming.join(', ') })}</div>}
        {pages.map(({ def, goods }) => (
          <div key={def.id} style={column} data-catalog={def.id}>
            <div style={{ fontWeight: 800 }}>{t(def.title)}</div>
            {goods.map((g) => {
              const name = t(items.get(g.id)?.name ?? g.id)
              return (
                <div key={g.id} style={row}>
                  <div style={{ flex: 1, fontSize: '13px' }}>{name}</div>
                  <span style={soft}>{t('ad.bells', { n: fmt(g.price) })}</span>
                  <ui.Button secondary disabled={!wallet || wallet.bells.value < g.price} onClick={() => again(t(`ad.catalog.${desk.order(g.id)}`, { name }))}>
                    {t('ad.catalog.order')}
                  </ui.Button>
                </div>
              )
            })}
          </div>
        ))}
      </div>
    )
  } else {
    const def = desk.next()
    const want = def && left(def, s.fund)
    body = (
      <div style={column}>
        <div style={{ fontSize: '13px' }}>
          <b>{t('ad.level', { level: s.level })}.</b> {t(`ad.opens.${s.level}`)}
        </div>
        {!def || !want ? (
          <div style={soft}>{t('ad.growth.done')}</div>
        ) : (
          <div style={column} data-next-level={def.level}>
            <div style={{ fontWeight: 800 }}>
              {t('ad.growth.next', { level: def.level })} · <span style={{ fontWeight: 400 }}>{t(`ad.opens.${def.level}`)}</span>
            </div>
            {def.soon && <div style={soft}>{t('ad.growth.soon')}</div>}
            <div style={row}>
              <div style={{ flex: 1, fontSize: '13px' }}>{t('ad.growth.bells', { have: fmt(def.bells - want.bells), need: fmt(def.bells) })}</div>
              {!def.soon && want.bells > 0 && (
                <ui.Button disabled={!wallet || wallet.bells.value < 1} onClick={() => (desk.bring({ bells: want.bells }), again())}>
                  {t('ad.growth.give')}
                </ui.Button>
              )}
            </div>
            {def.items.map((it) => {
              const need = want.items.find((x) => x.item === it.item)?.count ?? 0
              const have = actor ? api.services.get('items:inventory').count(actor, it.item) : 0
              return (
                <div key={it.item} style={row}>
                  <div style={{ flex: 1, fontSize: '13px' }}>
                    {t('ad.growth.item', { name: t(items.get(it.item)?.name ?? it.item), have: it.count - need, need: it.count })}
                  </div>
                  {!def.soon && need > 0 && (
                    <ui.Button disabled={have < 1} onClick={() => (desk.bring({ item: it.item, count: need }), again())}>
                      {t('ad.growth.give')}
                    </ui.Button>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    )
  }

  const tabs: Array<[Tab, string]> = [
    ['people', t('ad.tab.people')],
    ['buildings', t('ad.tab.buildings')],
    ['catalog', t('ad.tab.catalog')],
    ['growth', t('ad.tab.growth')],
  ]
  return (
    <div style={{ ...column, gap: '12px', width: OFFICE_WIDTH, maxWidth: '100%', maxHeight: `calc(${tall} * var(--ui-vh))`, overflowY: 'auto' }}>
      <div style={{ ...row, flexWrap: 'wrap' }}>
        <ui.Tabs label={t('ad.title')}>
          {tabs.map(([id, label]) => (
            <ui.Button key={id} tab secondary={tab !== id} onClick={() => (id !== tab && onTab?.(id), setTab(id), setNote(''), setAsking(null))}>
              {label}
            </ui.Button>
          ))}
        </ui.Tabs>
        <span style={{ ...soft, marginLeft: 'auto', whiteSpace: 'nowrap' }}>{t('ad.level', { level: s.level })}</span>
      </div>
      {body}
      {note && <div style={{ fontSize: '13px' }}>{note}</div>}
    </div>
  )
}
