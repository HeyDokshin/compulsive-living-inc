/** What stands under a neighbour's words: what they asked for and what they give for it, and the things one could give them. */
import { type Finish, formatNumber, type PluginApi, registerStrings, t, ui } from '@sdk'
import type { RequestDef } from './types'

registerStrings('en', { '{have} из {need}': '{have} of {need}', 'Дружба: {n} из 5': 'Friendship: {n} of 5' })

const CSS = `
.cl-errand { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 14px; animation: cl-rise .3s ease-out both; }
@media (max-width: 560px) and (max-height: 700px) { .cl-errand { flex-wrap: nowrap; gap: 5px; margin-top: 8px; } .cl-errand > span { min-height: 46px; gap: 6px; padding: 3px 10px 3px 6px; font-size: 14px; } .cl-errand img { width: 34px; height: 34px; } .cl-errand b { font-size: 16px; } }
@media (max-height: 540px) { .cl-errand { margin-top: 6px; } .cl-errand > span { min-height: 48px; } .cl-errand img { width: 38px; height: 38px; } }
.cl-errand > span { display: flex; align-items: center; gap: 10px; min-height: 64px; padding: 6px 18px 6px 10px; border-radius: 22px; background: var(--sh-well); font-size: 17px; font-weight: 800; line-height: 1.2; }
.cl-errand > span[data-ready] { background: var(--sh-lit); box-shadow: var(--sh-lit-shadow); }
.cl-errand small { display: block; font-size: 13px; font-weight: 700; color: var(--sh-soft); }
.cl-errand b { font-size: 20px; font-variant-numeric: tabular-nums; }
`

/** «Four sticks → 350»: pictures of what is asked for, with how much of it one has, and of what is given for it. */
export function Errand({ api, wish, have }: { api: PluginApi; wish: RequestDef; have: number }) {
  const items = api.registry('items')
  const { item, count = 1, bells } = wish.reward
  const nameOf = (id: string) => t(items.get(id)?.name ?? id)
  return (
    <div class="cl-errand">
      <style>{CSS}</style>
      <span data-ready={have >= wish.count || undefined}>
        <ui.AsyncIcon src={api.ui.itemIcon(wish.item)} size={52} />
        <span>
          <small>{nameOf(wish.item)}</small>
          <b>{t('{have} из {need}', { have: Math.min(have, wish.count), need: wish.count })}</b>
        </span>
        {have >= wish.count && <ui.Icon name="check" size={24} />}
      </span>
      <ui.Icon name="right" size={24} />
      <span>
        {item ? <ui.AsyncIcon src={api.ui.itemIcon(item)} size={52} /> : <ui.Icon name="coin" size={38} />}
        <span>
          <small>{t('За это')}</small>
          {item && nameOf(item)}
          {item && count > 1 && ` ×${count}`}
          {item && bells && ' + '}
          {bells && <b>{item ? <ui.Coins value={bells} /> : formatNumber(bells)}</b>}
        </span>
      </span>
    </div>
  )
}

export interface Giftable {
  id: string
  index: number
  count: number
  finish?: Finish
}

/** The things of the pockets one could give away. */
export function Gifts({ api, things, onGive }: { api: PluginApi; things: readonly Giftable[]; onGive: (id: string, index: number) => void }) {
  const items = api.registry('items')
  return (
    <ui.Under>
      <ui.Grid columns={7}>
        {things.map(({ id, index, count, finish }) => (
          <ui.ItemSlot
            key={index}
            finish={finish}
            icon={api.ui.itemIcon(id)}
            title={t(items.get(id)?.name ?? id)}
            count={count}
            onClick={() => onGive(id, index)}
          />
        ))}
      </ui.Grid>
    </ui.Under>
  )
}
