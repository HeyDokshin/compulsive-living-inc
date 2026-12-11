/** The shared kitchen's window: cook, the errands board, tastings and the season's table. */
import { have, t, tally, ui, useState, type ComponentChildren, type Entity, type PluginApi } from '@sdk'
import { holds, orderDone, orderLeft, orderOpen, tastingPick } from './book'
import type { DishDef, Kitchen } from './index'

type Tab = 'cook' | 'errands' | 'tastings' | 'orders'

export function KitchenWindow({ api, kitchen }: { api: PluginApi; kitchen: Kitchen }) {
  const [tab, setTab] = useState<Tab>('cook')
  const [, redraw] = useState(0)
  // still fading out while a load takes the island (and its services) down
  if (!api.services.has('items:inventory')) return null
  api.services.get('items:inventory').version.value // re-render on pocket changes
  const actor = [...api.entities.world.with('player', 'transform')][0]
  if (!actor) return null
  const done = (ok: boolean) => ok && redraw((n) => n + 1)
  const tabs = (
    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
      {(['cook', 'errands', 'tastings', 'orders'] as const).map((id) => (
        <ui.Button key={id} tab secondary={tab !== id} onClick={() => setTab(id)}>
          {t(`kitchen.tab.${id}`)}
        </ui.Button>
      ))}
    </div>
  )
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: 'min(600px, 88vw)' }}>
      {tabs}
      {tab === 'cook' && <Cook api={api} kitchen={kitchen} actor={actor} />}
      {tab === 'errands' && <Errands api={api} kitchen={kitchen} actor={actor} done={done} />}
      {tab === 'tastings' && <Tastings api={api} kitchen={kitchen} actor={actor} done={done} />}
      {tab === 'orders' && <Orders api={api} kitchen={kitchen} actor={actor} done={done} />}
    </div>
  )
}

interface Part {
  api: PluginApi
  kitchen: Kitchen
  actor: Entity
  done?: (ok: boolean) => void
}

const soft = { fontSize: '12px', color: 'var(--ui-text-soft)' }
const card = { display: 'flex', gap: '12px', alignItems: 'center', padding: '8px 10px', borderRadius: '14px', background: 'rgba(255,255,255,.35)' }

function Cook({ api, kitchen, actor }: Part) {
  const inv = api.services.get('items:inventory')
  const items = api.registry('items')
  const [selected, setSelected] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const pocket = tally(inv.of(actor)?.slots ?? [])
  const hasTag = (id: string, tag: string) => items.isTagged(id, tag)
  const all = kitchen.dishes()
  const known = all.filter((d) => kitchen.knows(d.id))
  const d = known.find((x) => x.id === selected) ?? known[0]
  const can = (x: DishDef) => x.ingredients.every((ing) => have(ing, pocket, hasTag) >= ing.count)
  return (
    <>
      <ui.Grid columns={8}>
        {known.map((x) => (
          <ui.ItemSlot
            key={x.id}
            icon={api.ui.itemIcon(x.id)}
            title={kitchen.dishName(x)}
            selected={x.id === d?.id}
            onClick={() => (setSelected(x.id), setNote(''))}
          />
        ))}
      </ui.Grid>
      {d && (
        <div style={{ display: 'flex', gap: '14px', alignItems: 'flex-start' }}>
          <ui.ItemSlot icon={api.ui.itemIcon(d.id)} />
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <div style={{ fontWeight: 800, fontSize: '16px' }}>
              {kitchen.dishName(d)}
              {d.kind === 'drink' && <span style={{ ...soft, marginLeft: '6px' }}>{t('kitchen.drink')}</span>}
            </div>
            <Wants api={api} kitchen={kitchen} wants={d.ingredients} pocket={pocket} />
          </div>
          <ui.Button disabled={!can(d)} onClick={() => kitchen.cook(actor, d) && setNote(t('kitchen.cooked', { name: kitchen.dishName(d) }))}>
            {t('kitchen.cook')}
          </ui.Button>
        </div>
      )}
      <div style={{ ...soft, minHeight: '16px' }}>{note || t('kitchen.known', { n: known.length, all: all.length })}</div>
    </>
  )
}

function Wants({
  api,
  kitchen,
  wants,
  pocket,
}: {
  api: PluginApi
  kitchen: Kitchen
  wants: Array<{ item?: string; tag?: string; count: number }>
  pocket: ReadonlyMap<string, number>
}) {
  const items = api.registry('items')
  const hasTag = (id: string, tag: string) => items.isTagged(id, tag)
  return (
    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
      {wants.map((w, i) => {
        const n = holds(w, pocket, hasTag)
        return (
          <span
            key={i}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '13px', color: n >= w.count ? 'var(--ui-text)' : '#d9774a' }}
          >
            {w.item && <ui.AsyncIcon src={api.ui.itemIcon(w.item)} size={24} />}
            {kitchen.wantName(w)} {Math.min(n, w.count)}/{w.count}
          </span>
        )
      })}
    </div>
  )
}

function Errands({ api, kitchen, actor, done }: Part) {
  const inv = api.services.get('items:inventory')
  const items = api.registry('items')
  const pocket = tally(inv.of(actor)?.slots ?? [])
  const open = kitchen.errands()
  if (!open.length) return <div style={soft}>{t('kitchen.errand.none')}</div>
  return (
    <>
      {open.map((e) => {
        const enough = holds(e.ask, pocket, (id, tag) => items.isTagged(id, tag)) >= e.ask.count
        return (
          <Card key={e.id} icon={e.ask.item ? <ui.AsyncIcon src={api.ui.itemIcon(e.ask.item)} size={40} /> : '📌'}>
            <div style={{ fontWeight: 800 }}>{t('kitchen.errand.from', { name: kitchen.villagerName(e.from) })}</div>
            <div style={{ fontSize: '13px' }}>{t(`kitchen.${e.id.split(':')[1]}`)}</div>
            <Wants api={api} kitchen={kitchen} wants={[e.ask]} pocket={pocket} />
            <div style={soft}>🎁 {kitchen.rewardText(e.reward)}</div>
            <ui.Button disabled={!enough} onClick={() => done?.(kitchen.give(actor, e))}>
              {t('kitchen.errand.give')}
            </ui.Button>
          </Card>
        )
      })}
    </>
  )
}

function Tastings({ api, kitchen, actor, done }: Part) {
  const inv = api.services.get('items:inventory')
  const items = api.registry('items')
  const pocket = tally(inv.of(actor)?.slots ?? [])
  const hasTag = (id: string, tag: string) => items.isTagged(id, tag)
  const finished = kitchen.state().tastings
  return (
    <>
      {kitchen.tastings().map((d) => {
        const key = `kitchen.${d.id.split(':')[1]}`
        const kinds = [...pocket].filter(([id, c]) => c > 0 && hasTag(id, d.tag)).length
        const over = finished.includes(d.id)
        return (
          <Card key={d.id} icon="🍽">
            <div style={{ fontWeight: 800 }}>
              {t(key)}
              {over ? ' ✓' : ''}
            </div>
            <div style={{ fontSize: '13px' }}>{t(`${key}.about`)}</div>
            {!over && <div style={soft}>{t('kitchen.tasting.have', { n: Math.min(kinds, d.distinct), need: d.distinct })}</div>}
            <div style={soft}>🎁 {kitchen.rewardText(d.reward)}</div>
            {!over && (
              <ui.Button disabled={!tastingPick(d.tag, d.distinct, pocket, hasTag)} onClick={() => done?.(kitchen.taste(actor, d))}>
                {t('kitchen.tasting.bring')}
              </ui.Button>
            )}
          </Card>
        )
      })}
    </>
  )
}

function Orders({ api, kitchen, actor, done }: Part) {
  const inv = api.services.get('items:inventory')
  const pocket = tally(inv.of(actor)?.slots ?? [])
  const now = kitchen.season()
  return (
    <>
      {kitchen.orders().map((o) => {
        const got = kitchen.state().orders[o.id]
        const left = orderLeft(o.lines, got)
        const complete = orderDone(o.lines, got)
        const open = orderOpen(o.season, now)
        const can = open && !complete && o.lines.some((l, i) => left[i]! > 0 && (pocket.get(l.item) ?? 0) > 0)
        return (
          <Card key={o.id} icon="🧺">
            <div style={{ fontWeight: 800, opacity: open || complete ? 1 : 0.6 }}>{t(`kitchen.o.${o.season}`)}</div>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', fontSize: '13px' }}>
              {o.lines.map((l, i) => (
                <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: left[i] ? 'var(--ui-text)' : 'var(--ui-text-soft)' }}>
                  <ui.AsyncIcon src={api.ui.itemIcon(l.item)} size={24} />
                  {kitchen.itemName(l.item)} {l.count - left[i]!}/{l.count}
                </span>
              ))}
            </div>
            <div style={soft}>🎁 {kitchen.rewardText(o.reward)}</div>
            {complete ? (
              <div style={soft}>{t('kitchen.order.finished')}</div>
            ) : open ? (
              <ui.Button disabled={!can} onClick={() => done?.(kitchen.hand(actor, o))}>
                {t('kitchen.order.hand')}
              </ui.Button>
            ) : (
              <div style={soft}>{t('kitchen.order.later')}</div>
            )}
          </Card>
        )
      })}
    </>
  )
}

function Card({ icon, children }: { icon: ComponentChildren; children: ComponentChildren }) {
  return (
    <div style={card}>
      <div style={{ fontSize: '28px', width: '44px', textAlign: 'center' }}>{icon}</div>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-start' }}>{children}</div>
    </div>
  )
}
