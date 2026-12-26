/** A workshop's orders and exhibitions: a list, and the chosen one large beside it. */
import { t, ui, useState } from '@sdk'
import { ask, itemOf, LARGE, pieceName, wanted, type Desk, type PageProps } from './desk'
import { display, submit, type Album } from './progress'

/** The album goes on, and what is due for it is paid. */
function pay({ api, album }: Desk, from: Album, next: Album, reward: number): boolean {
  if (next === from || album.peek() !== from) return false
  album.value = next
  api.services.get('economy:wallet').add(reward)
  api.audio.play('core:pickup')
  api.ui.toast(`${t('Принято! Вещь остаётся у тебя.')} +${reward}`, { icon: '🪙' })
  return true
}

export function Orders(d: PageProps) {
  const { api, album, b, cfg } = d
  const a = album.value
  const [at, setAt] = useState(() =>
    Math.max(
      0,
      b.orders.findIndex((o) => !a.orders.includes(o.recipe)),
    ),
  )
  const o = b.orders[at]!
  const done = a.orders.includes(o.recipe)
  const next = submit(a, o)
  const can = next !== a
  const hand = () => void pay(d, a, next, cfg.orderReward)
  ui.useActions([
    can && { button: 'go', label: t('Показать работу') },
    { button: 'y', label: t('Спросить мастера'), key: 'KeyR', run: () => ask(d, t(o.hint)) },
  ])
  const picture = (x: typeof o, size: number, px?: number) => (
    <ui.Thing finish={wanted(x, cfg.colors[0]!)}>
      <ui.AsyncIcon src={api.ui.itemIcon(itemOf(api, x.recipe), px)} size={size} />
    </ui.Thing>
  )
  return (
    <ui.Columns>
      <ui.Frame>
        <ui.List label={t('Заказы')}>
          {b.orders.map((x, i) => (
            <ui.Row
              key={x.recipe}
              icon={picture(x, 40)}
              name={t(pieceName(api, x.recipe))}
              mark={a.orders.includes(x.recipe) ? <ui.Icon name="check" size={22} /> : submit(a, x) !== a && <ui.Badge hot>{t('Готово')}</ui.Badge>}
              dim={a.orders.includes(x.recipe)}
              chosen={i === at}
              onChoose={() => setAt(i)}
              onUse={can ? hand : undefined}
              end={
                !a.orders.includes(x.recipe) && (
                  <span class="num">
                    <ui.Coins value={cfg.orderReward} size={24} />
                  </span>
                )
              }
            />
          ))}
        </ui.List>
      </ui.Frame>
      <ui.Frame sunk>
        <ui.Look picture={picture(o, 400, LARGE)} name={t(pieceName(api, o.recipe))} text={t(o.hint)}>
          {done ? (
            <ui.Badge>{t('Принято')}</ui.Badge>
          ) : (
            <>
              <span class="cl-purse">
                <ui.Badge>{a.works[o.recipe] ? (can ? t('Всё как просили') : t('Вещь есть, нужна такая отделка')) : t('Ещё не сделано')}</ui.Badge>
              </span>
              <ui.Button disabled={!can} onClick={hand}>
                {t('Показать работу')}
              </ui.Button>
            </>
          )}
        </ui.Look>
      </ui.Frame>
    </ui.Columns>
  )
}

export function Shows(d: PageProps) {
  const { api, album, b, cfg } = d
  const a = album.value
  const [at, setAt] = useState(0)
  const all = [
    ...b.shows.map((s, i) => ({ ...s, name: t(s.name), key: `${b.id}/${i}`, reward: cfg.showReward, own: false })),
    { name: t('Витрина'), works: [b.study, b.project], key: `${b.id}/${b.shows.length}`, reward: cfg.projectReward, own: true },
  ]
  const s = all[at]!
  const next = display(a, s.key, s.works)
  const can = next !== a
  const open = () => {
    if (pay(d, a, next, s.reward)) api.events.emit('workshops:displayed', { key: s.key })
  }
  ui.useActions([
    can && { button: 'go', label: t('Открыть выставку') },
    { button: 'y', label: t('Выставки мастерских'), key: 'KeyR', run: () => api.ui.open('workshops:gallery') },
  ])
  const last = s.works.at(-1)!
  return (
    <ui.Columns>
      <ui.Frame>
        <ui.List label={t('Выставки')}>
          {all.map((x, i) => {
            const got = x.works.filter((id) => a.works[id]).length
            const shown = !!a.displays[x.key]
            return (
              <ui.Row
                key={x.key}
                icon={<ui.AsyncIcon src={api.ui.itemIcon(itemOf(api, x.works.at(-1)!))} size={44} />}
                name={x.name}
                note={shown ? t('В музее') : `+${x.reward} 🪙`}
                value={shown ? undefined : got / x.works.length}
                count={shown ? undefined : `${got}/${x.works.length}`}
                mark={shown && <ui.Icon name="check" size={22} />}
                dim={shown}
                chosen={i === at}
                onChoose={() => setAt(i)}
                onUse={can ? open : undefined}
              />
            )
          })}
        </ui.List>
      </ui.Frame>
      <ui.Frame sunk>
        <ui.Look
          picture={<ui.AsyncIcon src={api.ui.itemIcon(itemOf(api, last), LARGE)} size={400} />}
          name={s.name}
          text={s.own ? t('Поставь готовый проект дома или на острове, чтобы открыть свою мастерскую.') : undefined}
        >
          <ui.Needs label={t('Работы')}>
            {s.works.map((id) => (
              <ui.Need
                key={id}
                icon={<ui.AsyncIcon src={api.ui.itemIcon(itemOf(api, id))} size={46} />}
                name={t(pieceName(api, id))}
                have={a.works[id] ? 1 : 0}
                need={1}
              />
            ))}
          </ui.Needs>
          {a.displays[s.key] ? (
            <ui.Badge>{t('В музее')}</ui.Badge>
          ) : (
            <ui.Button disabled={!can} onClick={open}>
              {t('Открыть выставку в музее')}
            </ui.Button>
          )}
        </ui.Look>
      </ui.Frame>
    </ui.Columns>
  )
}
