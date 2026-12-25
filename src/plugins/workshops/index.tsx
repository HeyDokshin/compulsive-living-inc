import { supplies } from './supplies'
import {
  definePlugin,
  z,
  signal,
  type Signal,
  locale,
  registerStrings,
  t,
  ui,
  useState,
  voiceBlip,
  Dye,
  dyePalette,
  finishBackground,
  type Finish,
  type PluginApi,
} from '@sdk'
import { tradeSchema, nextLesson, putAway, albumSchema, record, submit, display, type Album, type Trade } from './progress'
import { hall, installRooms, visit } from './rooms'
import en from './workshops.en.json'
registerStrings('en', en)
declare module '@sdk' {
  interface GameEvents {
    'workshops:displayed': { key: string }
  }
  interface Registries {
    'workshops:trades': Trade
  }
}
const money = z.number().int().nonnegative()
export const config = z.object({
  colors: z.array(Dye).nonempty().default(dyePalette),
  cost: z.object({ normal: money.default(10), whimsical: money.default(30), mythical: money.default(60), patterned: money.default(40) }).prefault({}),
  orderReward: money.default(120),
  showReward: money.default(240),
  projectReward: money.default(360),
  /** Walls of a workshop and of the exhibition hall (blocks): about two player heights. */
  wallHeight: z.number().int().min(2).max(8).default(3).meta({ label: 'wall height', step: 1 }),
  /** The mentors' work at their tools. */
  craft: z
    .object({
      /** Seconds one cycle of the work takes. */
      cycle: z.number().positive().default(4.5),
      /** Seconds the tool takes to stop for a talk, and to start again. */
      settle: z.number().positive().default(0.6),
      /** How far the head turns to the hero before the body follows (radians). */
      headTurn: z.number().min(0).max(1.5).default(1.1),
      /** How fast the paws go to the tool and back to the sides (1/s). */
      reach: z.number().positive().default(7),
    })
    .prefault({}),
})
type Settings = z.infer<typeof config>
const l = (ru: string, en: string) => (locale.value === 'en' ? en : ru)
const row = { display: 'flex', flexWrap: 'wrap' as const, gap: '7px', alignItems: 'center' }
const panel = {
  display: 'grid',
  gridTemplateColumns: 'minmax(0,1fr)',
  gap: '12px',
  width: 'min(580px,88vw)',
  maxHeight: 'calc(66 * var(--ui-vh))',
  overflowY: 'auto' as const,
  padding: '6px',
}
const card = { display: 'grid', gap: '7px', background: '#ffffff55', padding: '12px', borderRadius: '16px' }
const fresh = () => albumSchema.parse({})
export default definePlugin({
  id: 'workshops',
  version: '1.0.0',
  description: 'Мастерские острова',
  dependsOn: ['crafting', 'economy', 'rooms', 'museum'],
  optionalDependsOn: ['phone', 'patterns', 'faces'],
  setup(api) {
    const cfg = api.config.define(config)
    const trades = api.createRegistry<Trade>('workshops:trades', tradeSchema)
    const album = signal<Album>(fresh())
    let start = ''
    const station = (piece?: string) => trades.all().find((b) => b.project === piece)
    const interactions = api.registry('interactions')
    interactions.register({
      id: 'workshops:use',
      entity: 'decor',
      priority: 40,
      anim: 'none',
      sound: 'ui:open',
      label: (ctx) => t(station(ctx.target?.decor?.piece)?.name ?? 'Мастерские'),
      when: (ctx) => !!station(ctx.target?.decor?.piece),
      run: (ctx) => {
        start = station(ctx.target?.decor?.piece)?.id ?? ''
        api.ui.open('workshops:studio')
      },
    })
    interactions.register({
      id: 'workshops:take',
      entity: 'decor',
      button: 'secondary',
      priority: 20,
      anim: 'pickup',
      sound: 'core:pickup',
      label: () => t('Забрать'),
      when: (ctx) => !!station(ctx.target?.decor?.piece),
      run: (ctx) => !!ctx.target && api.services.get('decor:pieces').take(ctx.actor, ctx.target),
    })
    api.events.on('session:started', () => {
      start = ''
    })

    api.save.register<Album>({
      version: 2,
      migrations: { 1: (d) => albumSchema.parse(d) },
      save: () => album.value,
      load: (data) => {
        album.value = albumSchema.parse(data)
      },
    })
    api.events.on('session:started', () => {
      if (!api.save.hasData) album.value = fresh()
    })
    let atHome: ReturnType<typeof installRooms> = () => null
    if (api.services.find('rooms:kit'))
      atHome = installRooms(
        api,
        album,
        (id) => {
          start = id
          api.ui.open('workshops:studio')
        },
        cfg,
      )
    api.events.on('crafting:crafted', ({ recipe, item, actor }) => {
      if (actor.player && !album.peek().works[recipe] && trades.all().some((b) => b.recipes.includes(recipe))) album.value = record(album.value, recipe, item)
    })
    api.ui.window({
      id: 'workshops:studio',
      get title() {
        return t('Мастерские')
      },
      component: () => <Studio api={api} album={album} cfg={cfg} start={start} atHome={atHome} />,
    })
    api.ui.window({
      id: 'workshops:gallery',
      get title() {
        return t('Выставки мастерских')
      },
      component: () => <Gallery api={api} album={album.value} />,
    })
  },
})
type Props = { api: PluginApi; album: Signal<Album>; cfg: Settings }
function Gallery({ api, album }: { api: PluginApi; album: Album }) {
  return (
    <div style={panel}>
      {api
        .registry('workshops:trades')
        .all()
        .map((b) => (
          <section key={b.id} style={card}>
            <strong>{t(b.name)}</strong>
            {[...b.shows, { name: l('Витрина', 'Showcase'), works: [b.study, b.project] }].map((s, i) => {
              const photos = album.displays[b.id + '/' + i]
              return (
                <div key={i} style={row}>
                  {t(s.name)}
                  {photos
                    ? photos.map((p) => (
                        <ui.ItemSlot
                          key={p.item}
                          finish={p.finish}
                          title={t(api.registry('items').get(p.item)?.name ?? p.item)}
                          icon={api.ui.itemIcon(p.item)}
                        />
                      ))
                    : l(' · идёт сбор работ', ' · accepting entries')}
                </div>
              )
            })}
          </section>
        ))}
      {api.services.find('rooms:kit') && api.interiors.current !== hall && (
        <ui.Button onClick={() => visit(api, hall)}>{l('Войти в выставочный зал', 'Visit the exhibition hall')}</ui.Button>
      )}
      <ui.Button onClick={() => api.ui.open('workshops:studio')}>{t('Мастерские')}</ui.Button>
    </div>
  )
}
function Studio(props: Props & { start: string; atHome: ReturnType<typeof installRooms> }) {
  const { api, album, cfg } = props
  const list = api.registry('workshops:trades').all()
  const [branch, choose] = useState(
    Math.max(
      0,
      list.findIndex((b) => b.id === props.start),
    ),
  )
  const [mode, tab] = useState<'bench' | 'orders' | 'gallery' | 'paint'>('bench')
  const [lesson, show] = ui.useLine('')
  const [revision, refresh] = useState(0)
  const b = list[branch]
  if (!b) return null
  const a = album.value
  // (the lips move of the one who is here, not of whoever's page is open)
  const here = props.atHome()
  const says = here?.room === b.id ? here.mentor : null
  const faces = api.services.find('faces:control')
  const book = api.services.get('crafting:book')
  const { missing, batches } = supplies(api, b, a)
  const nextClass = nextLesson(b, a, (id) => book.knows(id))
  const name = (id: string) => t(api.registry('decor:pieces').get(id)?.name ?? id)
  const pay = (next: Album, reward: number) => {
    if (next === a || album.peek() !== a) return
    album.value = next
    api.services.get('economy:wallet').add(reward)
    api.audio.play('core:pickup')
    show(l('Принято! Вещь остаётся у тебя.', 'Accepted! You keep the original.') + ' +' + reward)
  }
  return (
    <div style={panel}>
      <div style={row}>
        {list.map((x, i) => (
          <ui.Button
            key={x.id}
            tab
            option
            secondary={branch !== i}
            onClick={() => {
              choose(i)
              show('')
              tab('bench')
            }}
          >
            {t(x.name)}
          </ui.Button>
        ))}
      </div>
      <div style={{ ...row, background: b.accent, borderRadius: '18px', padding: '10px' }}>
        <ui.AsyncIcon src={api.ui.itemIcon(api.services.get('decor:pieces').itemId(b.project, 'default'))} size={68} />
        <div style={{ flex: 1 }}>
          <ui.Dialogue
            speaker={t(b.speaker)}
            {...lesson}
            text={lesson.text || t(b.intro)}
            onTyping={(on) => faces && says && faces.talk(says, on)}
            onBlip={(i, s) => {
              voiceBlip(api, b.pitch, i, s)
              if (says) faces?.letter(says, i, s)
            }}
          />
        </div>
      </div>
      <div style={row}>
        <ui.Button option secondary={mode !== 'bench'} onClick={() => tab('bench')}>
          {t('Верстак')} · {b.recipes.filter((r) => a.works[r]).length}/{b.recipes.length}
        </ui.Button>
        <ui.Button option secondary={mode !== 'orders'} onClick={() => tab('orders')}>
          {l('Заказы', 'Orders')} · {b.orders.filter((o) => a.orders.includes(o.recipe)).length}/{b.orders.length}
        </ui.Button>
        <ui.Button option secondary={mode !== 'paint'} onClick={() => tab('paint')}>
          {l('Отделка', 'Finish')}
        </ui.Button>
        <ui.Button option secondary={mode !== 'gallery'} onClick={() => tab('gallery')}>
          {l('Выставки', 'Exhibitions')}
        </ui.Button>
      </div>
      {api.services.find('rooms:kit') && api.interiors.current !== b.id && (
        <ui.Button secondary onClick={() => visit(api, b.id)}>
          {l('В гости к мастеру', 'Visit the artisan')} · {t(b.speaker)}
        </ui.Button>
      )}
      {a.shelf.length > 0 && (
        <details>
          <summary tabIndex={0}>
            {l('Полка мастерской', 'Workshop shelf')} · {a.shelf.length}
          </summary>
          <small>
            {l(
              'Здесь лежит то, что не поместилось в карманы. Выбери вещь, чтобы забрать её.',
              'Items that did not fit in your pockets are here. Select one to retrieve it.',
            )}
          </small>
          <div style={row}>
            {a.shelf.map((s, i) => (
              <ui.ItemSlot
                key={i}
                icon={api.ui.itemIcon(s.id)}
                finish={s.finish}
                count={s.count}
                title={t(api.registry('items').get(s.id)?.name ?? s.id)}
                onClick={() => {
                  const actor = api.entities.player()
                  if (!actor || album.peek() !== a) return
                  const left = api.services.get('items:inventory').add(actor, s.id, s.count, { quiet: true, finish: s.finish })
                  if (left === s.count) return api.ui.toast(l('Карманы полны', 'Pockets full'))
                  const shelf = a.shelf.slice()
                  shelf.splice(i, 1, ...(left ? [{ ...s, count: left }] : []))
                  album.value = { ...a, shelf }
                }}
              />
            ))}
          </div>
        </details>
      )}
      {mode === 'paint' ? (
        <Paint {...props} />
      ) : mode === 'bench' ? (
        <>
          {b.recipes.some((id) => !a.works[id]) && (
            <details>
              <summary tabIndex={0}>{l('Материалы до конца ветки', 'Materials to finish this branch')}</summary>
              <small>
                {l('Учитываю вещи в карманах. С полки сначала забери материалы.', 'I count what’s in your pockets. Collect supplies from the shelf first.')}
              </small>
              {missing.size === 0 && <div>{l('Все материалы собраны', 'All supplies collected')}</div>}
              {[...missing].map(([id, n]) => (
                <div key={id}>
                  {id === '#garden:flowers'
                    ? l('Любые цветы', 'Any flowers')
                    : id === '#core:fruits'
                      ? l('Любые фрукты', 'Any fruit')
                      : t(api.registry('items').get(id)?.name ?? id)}{' '}
                  × {n}
                </div>
              ))}
              {batches.size > 0 && <strong>{l('Сколько партий изготовить', 'Batches to craft')}</strong>}
              {[...batches].map(([id, n]) => (
                <div key={id}>
                  {name(id)} × {n}
                </div>
              ))}
            </details>
          )}
          {nextClass && (
            <div style={card}>
              <strong>{nextClass.recipes.map(name).join(' · ')}</strong>
              {nextClass.remaining ? (
                l('Сделай ещё разных работ', 'Make more distinct pieces') + ' · ' + nextClass.remaining
              ) : (
                <ui.Button
                  onClick={() => {
                    for (const id of [...nextClass.recipes].reverse()) book.learn(id)
                    refresh(revision + 1)
                    show(t(nextClass.line))
                  }}
                >
                  {l('Начать урок', 'Start lesson')}
                </ui.Button>
              )}
            </div>
          )}
          {b.recipes.some((id) => book.knows(id)) && (
            <div key={b.id + revision} style={{ maxWidth: '100%', overflowX: 'auto' }}>
              {api.services.get('crafting:workshop')(b.recipes, (id, count) => {
                album.value = putAway(album.peek(), { id, count })
                api.ui.toast(l('Работа на полке мастерской', 'Placed on the workshop shelf'))
              })}
            </div>
          )}
        </>
      ) : mode === 'orders' ? (
        <>
          <small>
            {l(
              'Принимаю работы в любом порядке. Покрась вещь во вкладке «Отделка».',
              'I accept pieces in any order. Use Finish to customise a piece from your pockets.',
            )}
          </small>
          {b.orders.map((o) => {
            const done = a.orders.includes(o.recipe)
            const next = submit(a, o)
            return (
              <div key={o.recipe} style={card}>
                <div style={row}>
                  <strong>{name(o.recipe)}</strong>
                  {o.color && <span style={{ background: o.color, borderRadius: '8px', width: '24px', height: '24px' }} />}
                  {done ? '✓' : '+' + cfg.orderReward}
                </div>
                {t(o.hint)}
                <div style={row}>
                  <ui.Button secondary onClick={() => show(t(o.hint))}>
                    {l('Спросить мастера', 'Ask artisan')}
                  </ui.Button>
                  {!done && (
                    <ui.Button disabled={a === next} onClick={() => pay(next, cfg.orderReward)}>
                      {l('Показать работу', 'Submit work')}
                    </ui.Button>
                  )}
                </div>
              </div>
            )
          })}
        </>
      ) : (
        <>
          {[...b.shows, { name: l('Витрина', 'Showcase') + ' · ' + name(b.project), works: [b.study, b.project] }].map((s, i) => {
            const key = b.id + '/' + i
            const next = display(a, key, s.works)
            const reward = i === b.shows.length ? cfg.projectReward : cfg.showReward
            return (
              <div style={card} key={key}>
                <strong>{t(s.name)}</strong>
                {i === b.shows.length && (
                  <small>
                    {l(
                      'Поставь готовый проект дома или на острове, чтобы открыть свою мастерскую.',
                      'Place the finished project at home or outdoors to open your own workshop.',
                    )}
                  </small>
                )}
                {s.works.map((id) => (
                  <div key={id}>
                    {a.works[id] ? '✓' : '○'} {name(id)}
                  </div>
                ))}
                {a.displays[key] ? (
                  l('В музее', 'On display')
                ) : (
                  <ui.Button
                    disabled={next === a}
                    onClick={() => {
                      pay(next, reward)
                      api.events.emit('workshops:displayed', { key })
                    }}
                  >
                    {l('Открыть выставку в музее', 'Open museum display')} +{reward}
                  </ui.Button>
                )}
              </div>
            )
          })}
          <ui.Button secondary onClick={() => api.ui.open('workshops:gallery')}>
            {t('Выставки мастерских')}
          </ui.Button>
        </>
      )}
    </div>
  )
}
function Paint({ api, album, cfg }: Props) {
  const inv = api.services.get('items:inventory')
  inv.version.value
  const actor = api.entities.player()
  const [index, select] = useState(-1)
  const [value, set] = useState<Finish>({ quality: 'normal', color: cfg.colors[0]! })
  const [note, say] = useState('')
  if (!actor) return null
  const slots = inv.of(actor)?.slots ?? []
  const s = slots[index]
  const wallet = api.services.get('economy:wallet')
  const colors = [
    ...new Set([
      ...cfg.colors,
      ...api
        .registry('workshops:trades')
        .all()
        .flatMap((b) => b.orders.flatMap((o) => (o.color ? [o.color] : []))),
    ]),
  ]
  function apply(f?: Finish) {
    if (!s || !actor || slots[index] !== s) return
    const result = inv.finish(
      actor,
      index,
      f,
      () => !f || !cfg.cost[f.quality] || wallet.spend(cfg.cost[f.quality]),
      (s) => {
        album.value = putAway(album.peek(), s)
      },
    )
    if (result === 'done') {
      const recipe = api.services.get('decor:pieces').of(s.id)?.piece.id
      if (recipe && album.value.works[recipe]?.item === s.id) album.value = record(album.value, recipe, s.id, f)
    }
    say(
      {
        done: l('Готово', 'Done'),
        unchanged: l('Без изменений', 'Unchanged'),
        funds: l('Не хватает денег', 'Not enough whistles'),
        full: l('Освободи один карман', 'Free a pocket slot'),
      }[result],
    )
  }
  return (
    <div style={card}>
      <ui.Grid columns={8}>
        {slots.map(
          (unit, i) =>
            unit && (
              <ui.ItemSlot
                key={i}
                selected={i === index}
                icon={api.ui.itemIcon(unit.id)}
                count={unit.count}
                finish={unit.finish}
                onClick={() => {
                  select(i)
                  set(unit.finish ?? { quality: 'normal', color: colors[0]! })
                  say('')
                }}
              />
            ),
        )}
      </ui.Grid>
      {s ? (
        <>
          <strong>{t(api.registry('items').get(s.id)?.name ?? s.id)} · ×1</strong>
          <div style={{ height: '26px', borderRadius: '10px', background: finishBackground(value) }} />
          <ui.FinishPicker colors={colors} value={value} own={api.services.find('patterns:saved')?.saved.value} onChange={set} />
          <div style={row}>
            <ui.Button onClick={() => apply(value)}>
              {l('Нанести', 'Apply')} · {cfg.cost[value.quality]}
            </ui.Button>
            <ui.Button secondary disabled={!s.finish} onClick={() => apply()}>
              {l('Вернуть исходный вид', 'Restore original')}
            </ui.Button>
            {l('Баланс', 'Balance')} {wallet.bells.value}
          </div>
          {note}
        </>
      ) : (
        l('Выбери вещь из карманов', 'Choose an item from your pockets')
      )}
    </div>
  )
}
