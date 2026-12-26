/** What the kitchen is asked for: the neighbours' errands, tastings, the tables of the seasons — a list, and the chosen one large beside it. */
import { t, tally, ui, useState, type ComponentChildren } from '@sdk'
import { holds, orderDone, orderLeft, orderOpen, tastingPick } from './book'
import type { Reward } from './index'
import { LARGE, wantPicture, type Part } from './window'

interface Asked {
  id: string
  icon: ComponentChildren
  large: ComponentChildren
  name: string
  text?: string
  /** What is brought: a picture, its name, how many there are of how many. */
  needs: Array<{ src: Promise<string>; name: string; have: number; need: number }>
  reward: Reward
  /** How far along it is (0…1). */
  value?: number
  /** Done, or not to be done yet: said instead of the button. */
  closed?: string
  act: { label: string; can: boolean; run: () => void }
}

function Board({ kitchen, list, label }: Pick<Part, 'kitchen'> & { list: Asked[]; label: string }) {
  const [chosen, setChosen] = useState(() => (list.find((a) => !a.closed && a.act.can) ?? list.find((a) => !a.closed))?.id)
  const a = list.find((x) => x.id === chosen) ?? list[0]
  const can = !!a && !a.closed && a.act.can
  ui.useActions([can && { button: 'go', label: a.act.label }])
  if (!a) return <ui.Empty icon="pin">{t('kitchen.errand.none')}</ui.Empty>
  return (
    <ui.Columns>
      <ui.Frame>
        <ui.List label={label}>
          {list.map((x) => (
            <ui.Row
              key={x.id}
              icon={x.icon}
              name={x.name}
              note={x.closed ?? kitchen.rewardText(x.reward)}
              value={x.closed ? undefined : x.value}
              mark={!x.closed && x.act.can && <ui.Icon name="check" size={20} />}
              dim={!!x.closed}
              chosen={x === a}
              onChoose={() => setChosen(x.id)}
              onUse={can ? a.act.run : undefined}
            />
          ))}
        </ui.List>
      </ui.Frame>
      <ui.Frame sunk>
        <ui.Look picture={a.large} name={a.name} text={a.text}>
          <ui.Needs label={t('kitchen.takes')}>
            {a.needs.map((n, i) => (
              <ui.Need key={i} icon={<ui.AsyncIcon src={n.src} size={46} />} name={n.name} have={n.have} need={n.need} />
            ))}
          </ui.Needs>
          <span class="cl-purse">
            <ui.Badge>🎁 {kitchen.rewardText(a.reward)}</ui.Badge>
          </span>
          {a.closed ? (
            <ui.Badge>{a.closed}</ui.Badge>
          ) : (
            <ui.Button disabled={!can} onClick={a.act.run}>
              {a.act.label}
            </ui.Button>
          )}
        </ui.Look>
      </ui.Frame>
    </ui.Columns>
  )
}

const picture = (src: Promise<string>, size: number) => <ui.AsyncIcon src={src} size={size} />

function usePocket({ api, actor }: Part) {
  const items = api.registry('items')
  return {
    pocket: tally(api.services.get('items:inventory').of(actor)?.slots ?? []),
    hasTag: (id: string, tag: string) => items.isTagged(id, tag),
  }
}

export function Errands(part: Part) {
  const { api, kitchen, actor, done } = part
  const { pocket, hasTag } = usePocket(part)
  const list = kitchen.errands().map((e): Asked => {
    const got = holds(e.ask, pocket, hasTag)
    return {
      id: e.id,
      icon: picture(wantPicture(api, e.ask), 44),
      large: picture(wantPicture(api, e.ask, LARGE), 400),
      name: t('kitchen.errand.from', { name: kitchen.villagerName(e.from) }),
      text: t(`kitchen.${e.id.split(':')[1]}`),
      needs: [{ src: wantPicture(api, e.ask), name: kitchen.wantName(e.ask), have: got, need: e.ask.count }],
      reward: e.reward,
      act: { label: t('kitchen.errand.give'), can: got >= e.ask.count, run: () => done(kitchen.give(actor, e)) },
    }
  })
  return <Board kitchen={kitchen} list={list} label={t('kitchen.tab.errands')} />
}

export function Tastings(part: Part) {
  const { api, kitchen, actor, done } = part
  const { pocket, hasTag } = usePocket(part)
  const finished = kitchen.state().tastings
  const list = kitchen.tastings().map((d): Asked => {
    const key = `kitchen.${d.id.split(':')[1]}`
    const kinds = Math.min(d.distinct, [...pocket].filter(([id, c]) => c > 0 && hasTag(id, d.tag)).length)
    const want = { tag: d.tag, count: d.distinct }
    return {
      id: d.id,
      icon: picture(wantPicture(api, want), 44),
      large: picture(wantPicture(api, want, LARGE), 400),
      name: t(key),
      text: t(`${key}.about`),
      needs: [{ src: wantPicture(api, want), name: t('kitchen.tasting.kinds'), have: kinds, need: d.distinct }],
      reward: d.reward,
      value: kinds / d.distinct,
      closed: finished.includes(d.id) ? t('kitchen.tasting.over') : undefined,
      act: { label: t('kitchen.tasting.bring'), can: !!tastingPick(d.tag, d.distinct, pocket, hasTag), run: () => done(kitchen.taste(actor, d)) },
    }
  })
  return <Board kitchen={kitchen} list={list} label={t('kitchen.tab.tastings')} />
}

export function Orders(part: Part) {
  const { api, kitchen, actor, done } = part
  const { pocket } = usePocket(part)
  const now = kitchen.season()
  const list = kitchen.orders().map((o): Asked => {
    const got = kitchen.state().orders[o.id]
    const left = orderLeft(o.lines, got)
    const all = o.lines.reduce((n, l) => n + l.count, 0)
    const first = o.lines[0]!.item
    return {
      id: o.id,
      icon: picture(api.ui.itemIcon(first), 44),
      large: picture(api.ui.itemIcon(first, LARGE), 400),
      name: t(`kitchen.o.${o.season}`),
      needs: o.lines.map((l, i) => ({ src: api.ui.itemIcon(l.item), name: kitchen.itemName(l.item), have: l.count - left[i]!, need: l.count })),
      reward: o.reward,
      value: 1 - left.reduce((n, l) => n + l, 0) / all,
      closed: orderDone(o.lines, got) ? t('kitchen.order.finished') : orderOpen(o.season, now) ? undefined : t('kitchen.order.later'),
      act: {
        label: t('kitchen.order.hand'),
        can: o.lines.some((l, i) => left[i]! > 0 && (pocket.get(l.item) ?? 0) > 0),
        run: () => done(kitchen.hand(actor, o)),
      },
    }
  })
  return <Board kitchen={kitchen} list={list} label={t('kitchen.tab.orders')} />
}
