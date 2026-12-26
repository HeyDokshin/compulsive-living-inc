/** The shared kitchen's window: what to cook with the chosen dish large beside it; the other pages are in board.tsx. */
import { have, plan, t, tally, ui, useMemo, useState, type Entity, type PluginApi } from '@sdk'
import { readyFirst, timesOver } from '@shared/making'
import { Errands, Orders, Tastings } from './board'
import type { Want } from './book'
import type { Config, DishDef, Kitchen } from './index'

const PAGES = ['cook', 'errands', 'tastings', 'orders'] as const
/** The picture of a tile and of the chosen dish, px. */
const TILE = 160
export const LARGE = 512

export function setupKitchenWindow(api: PluginApi, kitchen: Kitchen, cfg: Config): void {
  api.ui.window({ id: 'kitchen:stove', title: 'kitchen.window', sheet: 'full', component: () => <KitchenWindow api={api} kitchen={kitchen} cfg={cfg} /> })
}

function KitchenWindow({ api, kitchen, cfg }: { api: PluginApi; kitchen: Kitchen; cfg: Config }) {
  const [page, setPage] = useState<(typeof PAGES)[number]>('cook')
  const [, redraw] = useState(0)
  // still fading out while a load takes the island (and its services) down
  if (!api.services.find('items:inventory')) return null
  api.services.get('items:inventory').version.value // re-render on pocket changes
  const actor = api.entities.player()
  if (!actor) return null
  const part = { api, kitchen, actor, done: (ok: boolean) => ok && redraw((n) => n + 1) }
  return (
    <>
      <ui.Head title={t('kitchen.window')}>
        <ui.Tabs>
          {PAGES.map((id) => (
            <ui.Button key={id} tab secondary={page !== id} onClick={() => setPage(id)}>
              {t(`kitchen.tab.${id}`)}
            </ui.Button>
          ))}
        </ui.Tabs>
      </ui.Head>
      {page === 'cook' && <Cook {...part} most={cfg.most} />}
      {page === 'errands' && <Errands {...part} />}
      {page === 'tastings' && <Tastings {...part} />}
      {page === 'orders' && <Orders {...part} />}
    </>
  )
}

export interface Part {
  api: PluginApi
  kitchen: Kitchen
  actor: Entity
  done: (ok: boolean) => void
}

/** The picture of what is wanted: the thing, or one of its kind. */
export const wantPicture = (api: PluginApi, w: Want, px?: number) => {
  const items = api.registry('items')
  return api.ui.itemIcon(w.item ?? items.all().find((d) => items.isTagged(d.id, w.tag ?? ''))?.id ?? '', px)
}

function Cook({ api, kitchen, actor, most: limit }: Part & { most: number }) {
  const inv = api.services.get('items:inventory')
  const items = api.registry('items')
  const pocket = tally(inv.of(actor)?.slots ?? [])
  const hasTag = (id: string, tag: string) => items.isTagged(id, tag)
  const ready = (d: DishDef) => !!plan(d.ingredients, pocket, hasTag)
  // what can be cooked now first — as it was when one came: nothing jumps about while one cooks
  const known = useMemo(
    () =>
      readyFirst(
        kitchen.dishes().filter((d) => kitchen.knows(d.id)),
        ready,
      ),
    [],
  )
  const [selected, setSelected] = useState<string | null>(null)
  const [wanted, setWanted] = useState(1)
  const d = known.find((x) => x.id === selected) ?? known[0]
  const most = d ? timesOver(d.ingredients, pocket, hasTag, limit) : 0
  const count = Math.max(1, Math.min(wanted, most))
  const cook = () => {
    if (!d) return
    let made = 0
    while (made < count && kitchen.cook(actor, d)) made++
    if (!made) return
    setWanted(1)
    const name = `${kitchen.dishName(d)}${made > 1 ? ` ×${made}` : ''}`
    void api.ui.itemIcon(d.id).then((icon) => api.ui.toast(t('kitchen.cooked', { name }), { icon }))
  }
  ui.useActions([
    most > 0 && { button: 'go', label: t('kitchen.cook') },
    most > 1 && {
      button: 'pad',
      label: t('kitchen.howMany'),
      turn: (dir) => {
        if (dir === 'up' || dir === 'down') return false
        setWanted(Math.max(1, Math.min(most, count + (dir === 'left' ? -1 : 1))))
      },
    },
  ])
  if (!d) return null
  return (
    <>
      <ui.Columns>
        <ui.Frame grow={1.45}>
          <ui.Tiles label={t('kitchen.tab.cook')} width={138}>
            {known.map((x) => (
              <ui.Tile
                key={x.id}
                icon={<ui.AsyncIcon src={api.ui.itemIcon(x.id, TILE)} size={76} />}
                name={kitchen.dishName(x)}
                dim={!ready(x)}
                chosen={x.id === d.id}
                onChoose={() => (setSelected(x.id), setWanted(1))}
                onUse={most > 0 ? cook : undefined}
              />
            ))}
          </ui.Tiles>
        </ui.Frame>
        <ui.Frame sunk>
          <ui.Look
            picture={<ui.AsyncIcon src={api.ui.itemIcon(d.id, LARGE)} size={400} />}
            name={kitchen.dishName(d)}
            text={d.kind === 'drink' ? t('kitchen.drink') : undefined}
          >
            <ui.Needs label={t('kitchen.takes')}>
              {d.ingredients.map((w, i) => (
                <ui.Need
                  key={i}
                  icon={<ui.AsyncIcon src={wantPicture(api, w)} size={46} />}
                  name={kitchen.wantName(w)}
                  have={have(w, pocket, hasTag)}
                  need={w.count * count}
                />
              ))}
            </ui.Needs>
            {most > 1 && <ui.Stepper value={count} max={most} label={t('kitchen.howMany')} onChange={setWanted} />}
          </ui.Look>
        </ui.Frame>
      </ui.Columns>
      <p class="cl-aside">{t('kitchen.known', { n: known.length, all: kitchen.dishes().length })}</p>
    </>
  )
}
