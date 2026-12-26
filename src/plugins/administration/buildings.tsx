/** The office's page of works: one's own house and its rooms, the shop, houses over the neighbours' tents. */
import { type ComponentChildren, type PluginApi, t, ui, useState } from '@sdk'
import type { Desk } from './index'
import { Price } from './price'

const SIDES = { left: 'left', right: 'right', back: 'up' } as const

interface Work {
  id: string
  icon: ComponentChildren
  name: string
  note: ComponentChildren
  /** What a press orders (and what the button for it is called). */
  order?: [label: string, run: () => void]
}

export function Buildings({ api, desk, say }: { api: PluginApi; desk: Desk; say: (text: string) => void }) {
  const [chosen, setChosen] = useState('')
  const open = desk.state.value.level >= desk.buildingsLevel
  const house = api.services.find('house:works')
  const shop = api.services.find('shop:counter')
  const bond = api.services.get('villagers:bond')
  const office = api.services.get('villagers:office')
  const actor = api.entities.player()
  const works: Work[] = []
  const nextHouse = house?.next()
  if (house)
    works.push({
      id: 'house',
      icon: <ui.Icon name="house" size={34} />,
      name: nextHouse ? t('ad.house.next', { name: t(nextHouse.name) }) : t('ad.house'),
      note: nextHouse ? <Price api={api} cost={{ bells: nextHouse.cost, items: [] }} free={t('ad.credit')} /> : t('ad.house.max'),
      order: nextHouse ? [t('ad.house.order'), () => say(t(`ad.house.${house.order()}`))] : undefined,
    })
  const cellar = house?.cellar()
  if (house && cellar)
    works.push({
      id: 'cellar',
      icon: <ui.Icon name="lantern" size={34} />,
      name: t('ad.rooms.cellar', { w: cellar.w, d: cellar.d }),
      note: <Price api={api} cost={{ bells: cellar.cost, items: [] }} free={t('ad.credit')} />,
      order: [t('ad.rooms.dig'), () => say(t(`ad.house.${house.dig()}`))],
    })
  const nextShop = shop?.next()
  if (shop)
    works.push({
      id: 'shop',
      icon: <ui.Icon name="shop" size={34} />,
      name: `${t('ad.shop')} · ${t('ad.shop.level', { level: shop.level() })}`,
      note: nextShop ? <Price api={api} cost={nextShop} /> : t('ad.shop.max'),
      order: nextShop && actor ? [t('ad.shop.upgrade'), () => say(t(`ad.shop.${shop.upgrade(actor)}`))] : undefined,
    })
  const tents: Work[] = bond.ids().map((id) => {
    const name = t(bond.def(id)?.name ?? id)
    const tent = office.inTent(id)
    return {
      id,
      icon: <ui.AsyncIcon src={bond.face(id, 160)} size={62} />,
      name,
      note: tent ? <Price api={api} cost={desk.homeCost} /> : t('ad.homes.house'),
      order: tent ? [t('ad.homes.build'), () => say(t(`ad.homes.${desk.buildHome(id)}`, { name }))] : undefined,
    }
  })
  const all = [...works, ...tents]
  const now = all.find((w) => w.id === (chosen || works[0]?.id)) ?? all[0]
  ui.useActions([open && !!now?.order && { button: 'go', label: now.order[0] }])
  if (!open) return <ui.Empty icon="crane">{t('ad.buildings.locked')}</ui.Empty>
  const row = (w: Work) => (
    <ui.Row
      key={w.id}
      icon={w.icon}
      name={w.name}
      note={w.note}
      mark={!w.order && <ui.Icon name="check" size={24} />}
      chosen={w.id === now?.id}
      onChoose={() => setChosen(w.id)}
      onUse={w.order?.[1]}
    />
  )
  const sideRooms = house?.sideRooms() ?? []
  const free = sideRooms.filter((r) => r.may === 'ok')
  return (
    <ui.Frame>
      <ui.List label={t('ad.tab.buildings')}>
        {works.map(row)}
        {house && <h3>{t('ad.rooms')}</h3>}
        {house && free.length > 0 && (
          <ui.Field group icon={<ui.Icon name="door" size={34} />} label={t('ad.newroom')} hint={<Price api={api} cost={sideRooms[0]!.cost} />}>
            <Sides sides={free} of="add-room" onPick={(side) => say(t(`ad.newroom.${house.addRoom(side)}`))} />
          </ui.Field>
        )}
        {house?.rooms().map((room) => {
          const free = room.sides.filter((s) => s.may === 'ok')
          return (
            <ui.Field
              key={room.id}
              group
              icon={<ui.Icon name="chair" size={34} />}
              label={t('ad.rooms.room', { name: room.name, w: room.w, d: room.d })}
              hint={room.sides.some((s) => s.may === 'tent') ? undefined : free.length ? <Price api={api} cost={room.cost} /> : t('ad.rooms.full')}
            >
              <Sides sides={free} of="side" onPick={(side) => say(t(`ad.rooms.${house.extend(room.id, side)}`, { name: room.name }))} />
            </ui.Field>
          )
        })}
        {sideRooms.some((r) => r.may === 'tent') && <p class="cl-ad-none">{t('ad.rooms.tent')}</p>}
        <h3>{t('ad.homes')}</h3>
        {tents.map(row)}
      </ui.List>
    </ui.Frame>
  )
}

/** On which side to build: an arrow for each that is free. */
function Sides<S extends keyof typeof SIDES>({ sides, of, onPick }: { sides: ReadonlyArray<{ side: S }>; of: string; onPick: (side: S) => void }) {
  return (
    <span class="cl-ad-sides">
      {sides.map(({ side }) => (
        <button
          key={side}
          type="button"
          aria-label={t(`ad.rooms.${side}`)}
          title={t(`ad.rooms.${side}`)}
          {...{ [`data-${of}`]: side }}
          onClick={() => onPick(side)}
        >
          <ui.Icon name={SIDES[side]} size={20} />
        </button>
      ))}
    </span>
  )
}
