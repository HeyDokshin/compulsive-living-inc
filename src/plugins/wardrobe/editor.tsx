/**
 * The atelier's window: pages of choices beside the character, each with a picture of them in it. A press puts it on
 * at once; what was changed can be taken back.
 */
import { t, ui, useRef, useState, type PluginApi, type Signal } from '@sdk'
import { anyone, changeOf, finish as finished, finishOf, slotDyed, wear, worn, type Change, type Dyed, type Model } from './dress'
import { Fabric } from './fabric'
import { bodyOf, PAGES, sectionsOf, type Look, type Page, type Section, type Shot, type Thing } from './options'
import { dressed } from './player'

/** So many changes can be taken back. */
const BACK = 60

const CSS = `
.cl-atelier { gap: 14px; }
.cl-atelier > .cl-heading { padding-bottom: 0; text-wrap: balance; }
.cl-atelier > .cl-frame { flex: 1 1 0; }
.cl-atelier .cl-frame-in { gap: 0; }
.cl-atelier .cl-scroll { flex: 1; margin: 0; padding: 12px 12px 16px; gap: 14px; }
.cl-atelier .cl-modes { flex: none; margin: 10px 10px 0; }
/* (on a small screen too the choices alone are scrolled: what to change stays over them, the colours of a thing under them) */
.cl-atelier > .cl-frame > .cl-frame-in { overflow: hidden; }
.cl-atelier > .cl-frame > .cl-frame-in > .cl-scroll { flex: 1; overflow: auto; }
.cl-atelier .cl-scroll .cl-modes { margin: 0; }
.cl-atelier h3 { margin: 4px 6px -4px; }
.cl-atelier-name { flex: none; display: flex; align-items: center; gap: 14px; font-size: 16px; }
.cl-atelier-colors { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 14px; background: var(--sh-well); border-radius: 24px; margin: 0 6px 6px; }
.cl-atelier-colors > .cl-btn { flex: none; padding: 9px 16px 9px 12px; }
.cl-atelier-colors > b { padding-left: 6px; font-size: 17px; }
@media (max-width: 560px) {
  .cl-atelier { gap: 8px; }
  .cl-atelier > .cl-heading { display: none; }
  .cl-atelier .cl-scroll { padding: 10px 8px 12px; }
  .cl-atelier .cl-modes { margin: 6px 6px 0; }
  .cl-atelier .cl-modes button { padding: 8px 12px; font-size: 14px; }
  .cl-atelier .cl-modes, .cl-atelier-colors .cl-dabs { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
  .cl-atelier .cl-modes button, .cl-atelier-colors .cl-dab { flex: none; }
  .cl-atelier-colors { padding: 0 10px 0 0; margin: 0 4px 4px; }
  .cl-atelier-colors > .cl-dabs { padding: 8px 10px; }
  .cl-atelier-colors > b { padding: 14px; }
  .cl-atelier > .cl-tabs > .cl-btn { padding: 9px 12px; font-size: 15px; }
  .cl-sheet-stand:has(.cl-atelier) .cl-act[data-of='pad'] { font-size: 0; }
  .cl-ui[data-touch] .cl-sheet-stand:has(.cl-atelier) .cl-act-arrow { width: 48px; height: 48px; background: rgba(255, 255, 255, .88); color: var(--sh-ink); }
  .cl-ui[data-device='touch'] .cl-sheet-stand:has(.cl-atelier) .cl-acts, .cl-sheet-stand:has(.cl-atelier) .cl-act[data-of='pad'] { gap: 6px 8px; }
}
@media (max-height: 540px) {
  .cl-atelier { gap: 6px; }
  .cl-atelier > .cl-heading { display: none; }
  .cl-atelier > .cl-tabs > .cl-btn { padding: 6px 15px; }
  .cl-atelier .cl-modes { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; margin: 4px 4px 0; padding: 3px; }
  .cl-atelier .cl-modes button { flex: none; }
  .cl-atelier .cl-modes button { padding: 6px 12px; font-size: 14px; }
  .cl-atelier .cl-scroll { padding: 8px; }
  .cl-atelier .cl-picks { grid-template-columns: repeat(auto-fill, minmax(92px, 1fr)); }
  .cl-atelier .cl-pic-name { font-size: 12px; }
  .cl-atelier-colors { padding: 5px 8px; margin: 0 2px 2px; border-radius: 20px; }
  .cl-atelier-colors > .cl-dabs { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; padding: 5px; }
  .cl-atelier-colors .cl-dab { flex: none; width: 36px; height: 36px; }
}
`

export interface EditorProps {
  api: PluginApi
  creating: Signal<boolean>
  /** Turns the character one step. */
  turn: (by: -1 | 1) => void
  /** Whether the camera looks at the head. */
  near: Signal<boolean>
  /** How often somebody at random has a thing on, for each place (0…1). */
  things: number
  finish: () => void
}

export function Editor({ api, creating, turn, near, things, finish }: EditorProps) {
  const [, redraw] = useState(0)
  const [page, setPage] = useState<Page>('me')
  const [places, setPlaces] = useState<Partial<Record<Page, string>>>({})
  /** The cloth of the thing that is on is being chosen, not the thing. */
  const [weaving, setWeaving] = useState(false)
  const past = useRef<Model[]>([])
  const me = dressed(api)
  const options = api.registry('wardrobe:options').all()
  const models = api.registry('models')

  const put = (model: Model, big: boolean) => {
    if (!me) return
    me.model = model
    api.render.views.refresh(me)
    // the character likes it: a smile (and a little hop for a whole new look)
    api.services.find('faces:control')?.show(me, api.random() < 0.5 ? 'happy' : 'joy', 1.6)
    if (big && me.biped && !me.biped.action) me.biped.action = { name: 'cheer', t: 0 }
    redraw((n) => n + 1)
  }
  const apply = (change: Change, big = false) => {
    past.current.push(me!.model!)
    if (past.current.length > BACK) past.current.shift()
    put(wear(me!.model!, change), big)
  }
  ui.useActions([
    { button: 'pad', label: t('Повернуть'), turn: (dir) => (dir === 'left' || dir === 'up' ? turn(-1) : turn(1)) },
    {
      button: 'y',
      key: 'KeyR',
      icon: 'dice',
      label: t('Случайно'),
      run: () =>
        me?.model &&
        apply(
          anyone(options, (skin) => bodyOf(models.get(skin)), api.random, things),
          true,
        ),
    },
    past.current.length > 0 && { button: 'x', key: 'KeyZ', icon: 'turnLeft', label: t('Отменить'), run: () => put(past.current.pop()!, false) },
    creating.value && { button: 'start', key: 'KeyC', label: t('Это я!'), run: finish },
  ])
  if (!me?.model) return <p>{t('Персонаж не найден.')}</p>
  const now = me.model
  const body = bodyOf(models.get(now.skin ?? ''))

  const { together } = PAGES.find((p) => p.id === page)!
  const sections = sectionsOf(page, body)
  const section = sections.find((s) => s.id === places[page]) ?? sections[0]
  const open = (id: Page, at = places[id]) => {
    setPage(id)
    setWeaving(false)
    setPlaces({ ...places, [id]: at })
    const shown = sectionsOf(id, body)
    near.value = !!(shown.find((s) => s.id === at) ?? shown[0])?.near
  }
  const tile = (o: Look | Thing, of: Shot) => (
    <ui.Pick
      key={o.id}
      picture={<ui.AsyncIcon src={api.ui.portrait(wear(now, changeOf(o)), { px: 180, of })} size={180} />}
      name={t(o.name)}
      tall={of === 'whole'}
      taken={worn(now, o)}
      onTake={() => apply(changeOf(o), of === 'whole')}
    />
  )
  /** The colours a section offers: its own, then those of the content. */
  const colorsOf = (d: Dyed, channel: string) => [
    d.own,
    ...options.flatMap((o) => (o.kind === 'color' && o.channel === channel && o.color.toLowerCase() !== d.own.toLowerCase() ? [o.color] : [])),
  ]
  const cloth = (s: Section, d: Dyed, channel: string) => (
    <Fabric
      value={finishOf(now, d)}
      colors={colorsOf(d, channel)}
      hard={s.hard}
      own={api.services.find('patterns:saved')?.saved.value}
      onChange={(f) => apply(finished(d, f))}
    />
  )
  const dyeing = (s: Section) => {
    const d = { color: s.channel!, cloth: s.channel!, own: body.colors[s.channel!]! }
    if (!together) return cloth(s, d, s.channel!)
    return [
      <h3 key={s.name}>{t(s.name)}</h3>,
      <ui.Dabs
        key={s.id}
        label={t(s.name)}
        colors={colorsOf(d, s.channel!).map((color) => ({ color, name: color }))}
        value={now.palette?.[d.color] ?? d.own}
        onTake={(color) => apply(finished(d, { quality: 'normal', color }))}
      />,
    ]
  }
  // the thing that is on in this section
  const slot = section?.slots?.find((one) => now.wear?.[one])
  const own = slot && models.get(now.wear![slot]!)?.palette?.[slotDyed(slot, '').color]
  const thing = slot && own ? slotDyed(slot, own) : null
  const putOn = (s: Section) =>
    weaving && thing ? (
      cloth(s, thing, 'a')
    ) : (
      <ui.Picks label={t(s.name)}>
        {options.flatMap((o) => (o.kind === 'thing' && s.slots!.includes(o.slot) && (!o.model || body.slots.includes(o.slot)) ? [tile(o, s.of!)] : []))}
      </ui.Picks>
    )
  return (
    <div class="cl-atelier cl-column">
      <style>{CSS}</style>
      <ui.Heading>{creating.value ? t('Кто поплывёт на остров «{island}»?', { island: api.session.name }) : t('Ателье')}</ui.Heading>
      <ui.Tabs label={t('Ателье')}>
        {PAGES.map((p) => (
          <ui.Button key={p.id} tab secondary={p.id !== page} onClick={() => open(p.id)}>
            {t(p.name)}
          </ui.Button>
        ))}
      </ui.Tabs>
      {page === 'me' && !creating.value && (
        <label class="cl-atelier-name">
          {t('Имя')}
          <input
            class="cl-input"
            maxLength={20}
            value={api.session.player}
            placeholder={t('Как тебя зовут?')}
            onInput={(e) => api.session.rename({ player: e.currentTarget.value.trim() })}
          />
        </label>
      )}
      <ui.Frame>
        {section && !together && (
          <ui.Modes label={t('Что менять')} items={sections.map((s) => ({ id: s.id, label: t(s.name) }))} value={section.id} onPick={(id) => open(page, id)} />
        )}
        <ui.Scroll key={page + (together ? '' : section?.id) + weaving}>
          {together ? (
            sections.map(dyeing)
          ) : section ? (
            section.slots ? (
              putOn(section)
            ) : (
              dyeing(section)
            )
          ) : (
            <ui.Picks label={t('Готовые образы')} width={150}>
              {options.flatMap((o) => (o.kind === 'look' ? [tile(o, 'whole')] : []))}
            </ui.Picks>
          )}
        </ui.Scroll>
        {thing && (
          <div class="cl-atelier-colors">
            {weaving ? (
              <b>{t(section!.name)}</b>
            ) : (
              <ui.Dabs
                label={t(section!.name)}
                colors={colorsOf(thing, 'a').map((color) => ({ color, name: color }))}
                value={finishOf(now, thing)?.color ?? thing.own}
                onTake={(color) => apply(finished(thing, { ...(finishOf(now, thing) ?? { quality: 'normal' }), color }))}
              />
            )}
            <ui.Button secondary={!weaving} onClick={() => setWeaving(!weaving)}>
              <ui.Icon name="thread" size={20} />
              {t('Ткань')}
            </ui.Button>
          </div>
        )}
      </ui.Frame>
    </div>
  )
}
