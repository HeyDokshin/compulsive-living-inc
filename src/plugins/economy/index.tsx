/**
 * Bells (the island's money), the market and the sell box. The wallet is a service other plugins pay
 * into or take from (`economy:wallet`). The market (`economy:market`, categories in
 * content/economy/economy.market.json5) sets today's price for each kind of goods; the box near the
 * middle of the island buys anything with a price except tools, at today's market price.
 */
import {
  definePlugin,
  type Entity,
  formatNumber,
  type PluginApi,
  type ReadonlySignal,
  type RegistryEntry,
  signal,
  ui,
  useEffect,
  useRef,
  useState,
  z,
  registerStrings,
  t,
  tn,
} from '@sdk'
import { setupLid } from './lid'
import { categoryOf, demand, formatDemand } from './market'
import english from './economy.en.json'

// English under the Russian text: the groups of goods on the market
registerStrings('en', english)
registerStrings('ru', {
  'ec.wallet.one': 'В кошельке {n} свистулька.',
  'ec.wallet.few': 'В кошельке {n} свистульки.',
  'ec.wallet.other': 'В кошельке {n} свистулек.',
  'ec.bells.one': '{n} свистулька',
  'ec.bells.few': '{n} свистульки',
  'ec.bells.other': '{n} свистулек',
})
registerStrings('en', {
  'ec.wallet.one': '{n} whistle in the wallet.',
  'ec.wallet.other': '{n} whistles in the wallet.',
  'ec.bells.one': '{n} whistle',
  'ec.bells.other': '{n} whistles',
})

export interface Wallet {
  readonly bells: ReadonlySignal<number>
  /** The last earning or spending (not loads): the HUD floats it over the wallet. */
  readonly change: ReadonlySignal<{ amount: number; key: number } | null>
  add(amount: number): void
  /** False (and nothing taken) when there isn't enough. */
  spend(amount: number): boolean
}

export interface MarketCategoryDef extends RegistryEntry {
  name: string
  icon: string
  tag: string
  amplitude: number
}

export interface Market {
  categories(): MarketCategoryDef[]
  /** Today's multiplier of a category (or of a day `daysAgo` back). */
  demand(cat: MarketCategoryDef, daysAgo?: number): number
  /** Category of an item, if any. */
  categoryOf(itemId: string): MarketCategoryDef | undefined
  /** What the box pays for one item today. */
  sellPrice(itemId: string): number
}

declare module '@sdk' {
  interface Components {
    sellBox?: Record<string, never>
  }
  interface Registries {
    'economy:market': MarketCategoryDef
  }
  interface Services {
    'economy:wallet': Wallet
    'economy:market': Market
  }
  interface GameEvents {
    'economy:sold': { actor: Entity; id: string; count: number; bells: number }
  }
}

const Config = z.object({
  startBells: z.number().int().min(0).max(1_000_000).default(0).meta({ label: 'bells on a new island', step: 100 }),
  /** Share of the item price the box pays (before the market). */
  sellRate: z.number().min(0).max(2).default(1).meta({ label: 'sell rate', step: 0.05 }),
  /** What one can only have bought or been given: the box pays this share of its price. */
  secondHand: z.object({ tags: z.array(z.string()), share: z.number().min(0).max(1) }).default({ tags: ['#crafting:cards'], share: 0.5 }),
  /** Seconds the HUD takes to count up to a new sum. */
  countUp: z.number().min(0).max(3).default(0.7).meta({ label: 'count up (s)', step: 0.05 }),
  /** Days in one market wave. */
  marketPeriod: z.number().min(2).max(60).default(7).meta({ label: 'market period (days)', step: 1 }),
  /** Items with these tags are never offered to the box. */
  keepTags: z.array(z.string()).default(['#core:tools']),
  /** Keep species the museum doesn't have yet out of "sell all". */
  keepUndonated: z.boolean().default(true).meta({ label: 'keep undonated' }),
  /** The box stands at least this far from big buildings (cells). */
  clearance: z.number().int().min(1).max(10).default(4).meta({ step: 1 }),
  /** The box's lid while one looks into it: how far up (radians), how many times a second it would swing, how long it goes on. */
  lid: z.number().min(0).max(2).default(0.85).meta({ step: 0.05 }),
  lidBeats: z.number().min(0.2).max(8).default(1.5).meta({ step: 0.1 }),
  lidRings: z.number().min(0).max(0.95).default(0.35).meta({ step: 0.05 }),
})
type Config = z.infer<typeof Config>

export const formatBells = (n: number) => formatNumber(n)

export default definePlugin({
  id: 'economy',
  version: '0.1.0',
  description: 'Свистульки: кошелёк и ящик для продажи',
  dependsOn: ['items'],
  // placed after the museum so the box doesn't end up on its plot
  optionalDependsOn: ['museum', 'collection', 'nature', 'garden', 'daily', 'minimap'],

  setup(api) {
    const cfg = api.config.define(Config)
    api.components.define('sellBox', z.object({}))
    const bells = signal(0)
    const change = signal<{ amount: number; key: number } | null>(null)
    let key = 0
    const wallet: Wallet = {
      bells,
      change,
      add: (n) => {
        if (!Number.isFinite(n) || n <= 0) return
        const amt = Math.round(n)
        if (amt <= 0) return
        const before = bells.value
        bells.value = before + amt
        if (bells.value !== before) change.value = { amount: bells.value - before, key: ++key }
      },
      spend: (n) => {
        if (!Number.isFinite(n) || n <= 0) return false
        const amt = Math.round(n)
        if (amt <= 0 || amt > bells.value) return false
        bells.value -= amt
        change.value = { amount: -amt, key: ++key }
        return true
      },
    }
    api.services.provide('economy:wallet', wallet)
    api.save.register<{ bells: number }>({ version: 1, save: () => ({ bells: bells.value }), load: (d) => void (bells.value = d.bells) })

    // --- market ------------------------------------------------------------------------------
    const cats = api.createRegistry<MarketCategoryDef>(
      'economy:market',
      z.looseObject({
        id: z.string(),
        name: z.string(),
        icon: z.string().default('•'),
        tag: z.string(),
        amplitude: z.number().min(0).max(0.95).default(0.3),
      }),
    )
    const items = api.registry('items')
    const market: Market = {
      categories: () => cats.all(),
      demand: (cat, daysAgo = 0) => demand(api.world.seed, api.time.dayIndex - daysAgo, cat, cfg.marketPeriod),
      categoryOf: (id) => categoryOf(cats.all(), (c) => items.isTagged(id, c.tag)),
      sellPrice: (id) => {
        const cat = market.categoryOf(id)
        const used = cfg.secondHand.tags.some((t) => items.isTagged(id, t)) ? cfg.secondHand.share : 1
        return Math.round((items.get(id)?.price ?? 0) * cfg.sellRate * used * (cat ? market.demand(cat) : 1))
      },
    }
    api.services.provide('economy:market', market)
    api.ui.window({ id: 'economy:market', title: 'Цены дня', component: () => <MarketBoard market={market} period={cfg.marketPeriod} /> })

    // quiet: shows when the bells change (and while the phone is out)
    api.ui.slot(
      'hud.topRight',
      () => (
        <ui.Quiet watch={bells.value}>
          <WalletPill bells={bells} change={change} countUp={cfg.countUp} />
        </ui.Quiet>
      ),
      { order: 20 },
    )
    // under the pockets: what is in the wallet
    api.registry('items:pocket-info').register({
      id: 'economy:wallet',
      component: () => (
        <ui.GlassPill title={t('Свистульки')}>
          <span>{formatBells(bells.value)}</span>
          <ui.Icon name="coin" size={22} />
        </ui.GlassPill>
      ),
    })
    api.findRegistry('daily:sections')?.register({
      id: 'economy:wallet',
      order: 50,
      line: () => ({ icon: 'coin', text: tn('ec.wallet', bells.value) }),
    })
    api.findRegistry('daily:sections')?.register({
      id: 'economy:market',
      order: 45,
      line: () => {
        const hot = cats
          .all()
          .map((c) => [c, market.demand(c)] as const)
          .filter(([, m]) => m > 1.05)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
        if (!hot.length) return { icon: 'chartDown', text: t('Сегодня на рынке всё дёшево — может, лучше подождать.') }
        return { icon: 'chart', text: t('Сегодня в цене: {v}.', { v: hot.map(([c, m]) => `${t(c.name).toLowerCase()} ${formatDemand(m)}`).join(', ') }) }
      },
    })

    // --- the sell box -------------------------------------------------------------------------
    const boxes = () => [...api.entities.query('sellBox', 'transform')]
    api.placement.mark('sellBox', 'building')
    api
      .findRegistry('minimap:marks')
      ?.register({ id: 'economy:sell_box', color: '#c98f4a', icon: 'box', label: 'Ящик для продажи', order: 22, minor: true, of: 'sellBox' })
    const placeBox = (): Entity | null => {
      // a free ring around it, and not right next to a big building (its door and steps)
      const spec = { building: true, ground: ['#core:grassland'], level: api.world.ground, apart: cfg.clearance }
      const at = api.placement.find({ x: api.placement.sizeX / 2, z: api.placement.sizeZ / 2 }, spec, 2)
      if (!at) return null
      api.placement.clear(at, spec)
      return api.entities.spawn({
        name: 'Ящик для продажи',
        transform: { x: at.x + 0.5, y: at.y, z: at.z + 0.5, rotY: 0 },
        model: { shape: 'voxel', ref: 'economy:sell_box', size: [1, 1, 1], color: '#d9a56c', anchor: 'bottom' },
        blocker: { w: 1, d: 1, h: 2 },
        blobShadow: { radius: 0.5, opacity: 0.25 },
        sellBox: {},
      })
    }
    api.events.on('session:started', () => {
      if (!api.save.hasData) bells.value = cfg.startBells
      if (!boxes().length && !placeBox()) api.log.warn('no place for the sell box')
    })

    api.registry('interactions').register({
      id: 'economy:sell',
      entity: 'sellBox',
      priority: 50,
      label: 'Продать',
      anim: 'none',
      sound: 'ui:open',
      run: () => void api.ui.open('economy:sell'),
    })
    setupLid(api, cfg, 'economy:sell')
    api.ui.window({ id: 'economy:sell', title: 'Ящик для продажи', component: () => <SellBox api={api} cfg={cfg} wallet={wallet} market={market} /> })

    api.commands.register({
      name: 'market',
      description: t('Цены дня по категориям'),
      run: () =>
        cats
          .all()
          .map((c) => `${c.icon} ${c.name.padEnd(16)} ${formatDemand(market.demand(c))}`)
          .join('\n'),
    })
    api.commands.register({
      name: 'bells',
      description: t('Кошелёк: bells (сколько) · bells 5000 (добавить)'),
      usage: '[amount]',
      run: ([n]) => {
        if (n) {
          const v = Number(n)
          if (Number.isFinite(v) && v > 0) wallet.add(v)
        }
        return tn('ec.bells', bells.value)
      },
    })
  },
})

// --- UI ------------------------------------------------------------------------------------------

/** The wallet in the HUD: the sum counts up or down to the new value, changes float above it. */
function WalletPill({
  bells,
  change,
  countUp,
}: {
  bells: ReadonlySignal<number>
  change: ReadonlySignal<{ amount: number; key: number } | null>
  countUp: number
}) {
  const target = bells.value
  const [shown, setShown] = useState(target)
  const from = useRef(target)
  useEffect(() => {
    const start = performance.now()
    const a = from.current
    let raf = 0
    const step = () => {
      const k = countUp > 0 ? Math.min(1, (performance.now() - start) / (countUp * 1000)) : 1
      const eased = 1 - (1 - k) ** 3
      const v = Math.round(a + (target - a) * eased)
      from.current = v
      setShown(v)
      if (k < 1) raf = requestAnimationFrame(step)
    }
    step()
    return () => cancelAnimationFrame(raf)
  }, [target])
  const [floats, setFloats] = useState<Array<{ amount: number; key: number }>>([])
  const c = change.value
  useEffect(() => {
    if (!c) return
    setFloats((f) => [...f, c].slice(-4))
    const t = window.setTimeout(() => setFloats((f) => f.filter((x) => x.key !== c.key)), 1400)
    return () => window.clearTimeout(t)
  }, [c?.key])
  return (
    <div style={{ position: 'relative' }}>
      <ui.Pill>
        <ui.Icon name="coin" size={22} />
        <span style={{ fontVariantNumeric: 'tabular-nums' }}>{formatBells(shown)}</span>
      </ui.Pill>
      {floats.map((f) => (
        <span key={f.key} class="cl-bells-float" style={{ color: f.amount > 0 ? '#1d6a45' : 'var(--ui-bad)' }}>
          {f.amount > 0 ? '+' : '−'}
          {formatBells(Math.abs(f.amount))} <ui.Icon name="coin" size={18} />
        </span>
      ))}
    </div>
  )
}

function SellBox({ api, cfg, wallet, market }: { api: PluginApi; cfg: Config; wallet: Wallet; market: Market }) {
  const inv = api.services.get('items:inventory')
  inv.version.value // re-render on pocket changes
  wallet.bells.value
  const [sold, setSold] = useState<string | null>(null)
  const items = api.registry('items')
  const actor = api.entities.player()
  if (!actor) return <div>{t('Некому продавать.')}</div>
  const museum = api.services.find('museum:donations') ?? null
  const catalog = api.services.find('collection:catalog') ?? null
  const missing = (id: string) => !!museum && !!catalog?.get(id) && !museum.has(id)
  const price = (id: string) => market.sellPrice(id)
  const trend = (id: string) => {
    const c = market.categoryOf(id)
    const m = c ? market.demand(c) : 1
    return Math.abs(m - 1) < 0.01 ? '' : ` · ${m > 1 ? '📈' : '📉'} ${formatDemand(m)}`
  }

  // A sale must remove the exact finish shown in the selected row.
  const slots = inv.of(actor)?.slots ?? []
  const counts = slots.flatMap((s, index) => (s && price(s.id) > 0 && !cfg.keepTags.some((t) => items.isTagged(s.id, t)) ? [{ ...s, index }] : []))
  const sell = (id: string, n: number, index: number) => {
    if (slots[index]?.id !== id) return 0
    const got = inv.take(actor, index, n)?.count
    if (!got) return 0
    const pay = price(id) * got
    wallet.add(pay)
    api.events.emit('economy:sold', { actor, id, count: got, bells: pay })
    api.deeds.did('sell', { actor, id, of: 'items', count: pay })
    return pay
  }
  const done = (pay: number, what: string) => {
    if (!pay) return
    api.audio.play('economy:coins')
    setSold(`${what} — +${formatBells(pay)} 🪙`)
  }
  const sellAll = () => {
    let pay = 0
    for (const { id, count: n, index } of counts) if (!(cfg.keepUndonated && missing(id))) pay += sell(id, n, index)
    done(pay, t('Продано всё'))
  }
  const total = counts.reduce((s, { id, count: n }) => s + (cfg.keepUndonated && missing(id) ? 0 : price(id) * n), 0)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: 'min(520px, 86vw)' }}>
      {counts.length ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: 'calc(50 * var(--ui-vh))', overflowY: 'auto' }}>
          {counts.map(({ id, count: n, index, finish }) => (
            <div key={index} style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <ui.ItemSlot finish={finish} icon={api.ui.itemIcon(id)} count={n} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 800 }}>{t(items.get(id)?.name ?? id)}</div>
                <div style={{ fontSize: '12px', color: 'var(--ui-text-soft)' }}>
                  {formatBells(price(id))} {t('🪙 за штуку')}
                  {trend(id)}
                  {missing(id) ? t(' · 🏛 этого ещё нет в музее') : ''}
                </div>
              </div>
              <ui.Button secondary onClick={() => done(sell(id, 1, index), t(items.get(id)?.name ?? id))}>
                {t('Продать 1')}
              </ui.Button>
              {n > 1 && (
                <ui.Button secondary onClick={() => done(sell(id, n, index), `${t(items.get(id)?.name ?? id)} ×${n}`)}>
                  {t('Все')}
                </ui.Button>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div style={{ color: 'var(--ui-text-soft)', fontSize: '13px' }}>{t('В карманах нечего продать. Инструменты ящик не берёт.')}</div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', fontSize: '13px' }}>
        <span style={{ color: 'var(--ui-text-soft)' }}>{sold ?? t('В кошельке {value} 🪙', { value: formatBells(wallet.bells.value) })}</span>
        {total > 0 && (
          <ui.Button onClick={sellAll}>
            {t('Продать всё ·')} {formatBells(total)} 🪙
          </ui.Button>
        )}
      </div>
      {cfg.keepUndonated && museum && (
        <div style={{ fontSize: '12px', color: 'var(--ui-text-soft)' }}>{t('«Продать всё» не трогает то, чего ещё нет в музее.')}</div>
      )}
    </div>
  )
}

/** Today's prices with the last days as little bars. */
function MarketBoard({ market, period }: { market: Market; period: number }) {
  const days = Array.from({ length: period }, (_, i) => period - 1 - i) // oldest first
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: 'min(440px, 86vw)' }}>
      {market.categories().map((c) => {
        const today = market.demand(c)
        return (
          <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ width: '24px', textAlign: 'center' }}>{c.icon}</span>
            <span style={{ flex: 1, fontWeight: 700 }}>{t(c.name)}</span>
            <span style={{ display: 'inline-flex', alignItems: 'flex-end', gap: '2px', height: '22px' }}>
              {days.map((d) => {
                const m = market.demand(c, d)
                return (
                  <span
                    key={d}
                    title={formatDemand(m)}
                    style={{
                      width: '6px',
                      height: `${Math.round(6 + (m - 0.5) * 16)}px`,
                      borderRadius: '2px',
                      background: d === 0 ? 'var(--ui-accent)' : 'var(--ui-line)',
                    }}
                  />
                )
              })}
            </span>
            <span style={{ width: '56px', textAlign: 'right', fontWeight: 800, color: today >= 1 ? 'var(--ui-accent)' : 'var(--ui-text-soft)' }}>
              {formatDemand(today)}
            </span>
          </div>
        )
      })}
      <div style={{ fontSize: '12px', color: 'var(--ui-text-soft)' }}>{t('Столбики — цены за последние дни. Цены меняются каждое утро.')}</div>
    </div>
  )
}
