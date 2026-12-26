/**
 * Talking to Тоша: buy today's goods (she asks before every purchase), grow the shop, or go sell /
 * check the market. The first visit of a day opens with what's new.
 */
import { formatNumber, type PluginApi, type ReadonlySignal, type Signal, t, ui, useEffect, useState, voiceBlip } from '@sdk'
import type { Shop } from './index'

export function Counter(props: {
  api: PluginApi
  shop: Shop
  version: ReadonlySignal<number>
  firstMeeting: () => boolean
  /** A thing she's asking about (taken on open). */
  asking: Signal<string | null>
  /** Open with the day's news (taken on open). */
  news: Signal<boolean>
  setTalking: (on: boolean) => void
  typeSpeed: number
  voicePitch: number
}) {
  const { api, shop } = props
  props.version.value
  const wallet = api.services.get('economy:wallet')
  wallet.bells.value
  const items = api.registry('items')
  const say = (topic: string, vars: Record<string, string | number> = {}) => {
    const lines = api.registry('shop:dialogue').get(`shop:${topic}`)?.lines ?? ['…']
    return t(lines[Math.floor(Math.random() * lines.length)]!, vars)
  }
  const priceOf = (id: string) =>
    shop
      .today()
      .flatMap((s) => s.goods)
      .find((g) => g.id === id)?.price ?? 0
  const nameOf = (id: string) => t(items.get(id)?.name ?? id)
  // what she opens with: a question about a thing, the day's news, or hello
  const [opening] = useState(() => {
    const id = props.asking.value
    const news = props.news.value
    props.asking.value = null
    props.news.value = false
    const first = props.firstMeeting()
    if (id) return { id, text: say('confirm', { name: nameOf(id), price: priceOf(id) }) }
    if (news && !first) {
      const goods = shop
        .today()
        .filter((s) => s.shelf.count > 0)
        .flatMap((s) => s.goods.map((g) => nameOf(g.id)))
        .slice(0, 4)
      if (goods.length) return { id: null, text: say('news', { goods: goods.join(', ') }) }
    }
    return { id: null, text: say(first ? 'greet_first' : 'greet') }
  })
  const [line, setText] = ui.useLine(opening.text)
  const [mode, setMode] = useState<'talk' | 'buy' | 'confirm' | 'upgrade'>(opening.id ? 'confirm' : 'talk')
  /** The thing a yes buys. */
  const [pending, setPending] = useState<string | null>(opening.id)
  // asked about another thing while she's already talking (a shelf from inside the shop)
  const incoming = props.asking.value
  useEffect(() => {
    if (!incoming) return
    props.asking.value = null
    setPending(incoming)
    setMode('confirm')
    setText(say('confirm', { name: nameOf(incoming), price: priceOf(incoming) }))
  }, [incoming])
  const actor = api.entities.player()
  if (!actor) return null

  const marketNews = () => {
    const m = api.services.get('economy:market')
    const all = m
      .categories()
      .map((c) => [c, m.demand(c)] as const)
      .sort((a, b) => b[1] - a[1])
    const up = all.filter(([, d]) => d > 1.05).slice(0, 2)
    const down = all.filter(([, d]) => d < 0.95).slice(-1)
    const pct = (d: number) => `${d > 1 ? '+' : '−'}${Math.round(Math.abs(d - 1) * 100)}%`
    return [
      up.length
        ? t('Дороже всего сейчас: {v}.', { v: up.map(([c, d]) => `${t(c.name).toLowerCase()} (${pct(d)})`).join(', ') })
        : t('Сегодня ничего особенно не подорожало.'),
      down.length ? t('А вот {v} подешевели ({v2}).', { v: t(down[0]![0].name).toLowerCase(), v2: pct(down[0]![1]) }) : '',
    ].join(' ')
  }

  const ask = (id: string) => void (props.asking.value = id)
  const buy = (id: string) => {
    const price = priceOf(id)
    const r = shop.buy(actor, id)
    const name = nameOf(id)
    setPending(null)
    setMode('buy')
    if (r === 'ok') void api.ui.itemIcon(id).then((icon) => api.ui.toast(t('Куплено: {name}', { name }), { icon }))
    setText(
      r === 'ok'
        ? say('thanks', { name })
        : r === 'poor'
          ? say('poor', { name, price, bells: wallet.bells.value })
          : r === 'full'
            ? say('full')
            : say('sold_out'),
    )
  }

  const next = shop.next()
  const costText = next ? [`${formatNumber(next.bells)} 🪙`, ...next.items.map((it) => `${nameOf(it.item)} × ${it.count}`)].join(', ') : ''
  const upgrade = () => {
    const r = shop.upgrade(actor)
    setMode('talk')
    setText(r === 'ok' ? say(shop.next() ? 'upgraded' : 'max') : r === 'max' ? say('max') : say('upgrade_short', { cost: costText }))
  }

  const scene = api.services.find('cutscene:talk')
  return (
    <div style={{ width: 'min(620px, 90vw)' }}>
      <ui.Dialogue
        speaker={t('Тоша, лавочница')}
        {...line}
        typeSpeed={props.typeSpeed}
        onBlip={(i, s) => (voiceBlip(api, props.voicePitch, i, s), scene?.letter(i, s))}
        onTyping={(on) => (props.setTalking(on), scene?.typing(on))}
        onLine={(t) => scene?.line(t)}
      >
        {mode === 'buy' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: 'calc(46 * var(--ui-vh))', overflowY: 'auto' }}>
            {shop.today().map(({ shelf, goods }) => (
              <div key={shelf.id}>
                <div style={{ fontWeight: 800, fontSize: '12px', color: 'var(--ui-text-soft)', marginBottom: '4px' }}>{t(shelf.name)}</div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {goods.map((g) => (
                    <div
                      key={g.id}
                      style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', width: '76px', opacity: g.left > 0 ? 1 : 0.35 }}
                    >
                      <ui.ItemSlot icon={api.ui.itemIcon(g.id)} title={nameOf(g.id)} onClick={() => g.left > 0 && ask(g.id)} />
                      <span style={{ fontSize: '11px', textAlign: 'center', lineHeight: 1.2 }}>{nameOf(g.id)}</span>
                      <span style={{ fontSize: '11px', fontWeight: 800, color: g.price <= wallet.bells.value ? 'var(--ui-text)' : '#d9774a' }}>
                        {formatNumber(g.price)} 🪙{Number.isFinite(g.left) && g.left !== 1 ? ` · ${g.left}` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
        <ui.Choices
          items={
            mode === 'confirm' && pending
              ? [
                  [t('Беру!'), () => buy(pending)],
                  [t('Не надо'), () => (setPending(null), setMode('buy'), setText(say('cancel')))],
                ]
              : mode === 'upgrade' && next
                ? [
                    [t('Вложиться'), upgrade],
                    [t('Потом'), () => (setMode('talk'), setText(say('greet')))],
                  ]
                : [
                    mode === 'talk'
                      ? [t('Купить'), () => (setMode('buy'), setText(say('browse')))]
                      : [t('Назад'), () => (setMode('talk'), setText(say('greet')))],
                    [t('Продать'), () => api.ui.open('economy:sell')],
                    mode === 'talk' && [t('Что на рынке?'), () => setText(`${say('market')} ${marketNews()}`)],
                    mode === 'talk' && [
                      t('Расширить лавку'),
                      () => (next ? (setMode('upgrade'), setText(say('upgrade', { cost: costText }))) : setText(say('max'))),
                    ],
                    [t('Цены дня'), () => api.ui.open('economy:market')],
                    [t('Пока!'), () => api.ui.close()],
                  ]
          }
        />
        <div style={{ fontSize: '12px', color: 'var(--ui-text-soft)', textAlign: 'right' }}>
          {t('Лавка · уровень')} {shop.level()} {t('из 5 · В кошельке')} {formatNumber(wallet.bells.value)} 🪙
        </div>
      </ui.Dialogue>
    </div>
  )
}
