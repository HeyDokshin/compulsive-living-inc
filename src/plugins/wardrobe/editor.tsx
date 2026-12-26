/**
 * The atelier's window: pages of choices beside the character, each with a picture of them in it. A press puts it on
 * at once; what was changed can be taken back.
 */
import { t, ui, useRef, useState, type PluginApi, type Signal } from '@sdk'
import { anyone, changeOf, pieces, wear, worn, type Change, type Model } from './dress'
import { Fabric } from './fabric'
import { CHANNELS, PAGES, type Page, type Section, type Shot, type WardrobeOption } from './options'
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
/* (on a small screen too the pictures alone are scrolled: the colours stay under them) */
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
  .cl-atelier .cl-modes button, .cl-atelier .cl-dab { flex: none; }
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
  .cl-atelier .cl-dab { flex: none; width: 36px; height: 36px; }
}
`

export interface EditorProps {
  api: PluginApi
  creating: Signal<boolean>
  /** Turns the character one step. */
  turn: (by: -1 | 1) => void
  /** Whether the camera looks at the head. */
  near: Signal<boolean>
  finish: () => void
}

export function Editor({ api, creating, turn, near, finish }: EditorProps) {
  const [, redraw] = useState(0)
  const [page, setPage] = useState<Page>('me')
  const [places, setPlaces] = useState<Partial<Record<Page, string>>>({})
  const [weaving, setWeaving] = useState(false)
  const past = useRef<Model[]>([])
  const me = dressed(api)
  const options = api.registry('wardrobe:options').all()

  const put = (model: Model, big: boolean) => {
    if (!me) return
    me.model = model
    api.render.views.refresh(me)
    // the character likes it: a smile (and a little hop for a whole new look)
    api.services.find('faces:control')?.show(me, api.random() < 0.5 ? 'happy' : 'joy', 1.6)
    if (big && me.biped && !me.biped.action) me.biped.action = { name: 'cheer', t: 0 }
    redraw((n) => n + 1)
  }
  const apply = (change: Change, from: Model, big = false) => {
    past.current.push(me!.model!)
    if (past.current.length > BACK) past.current.shift()
    put(wear(from, change), big)
  }
  ui.useActions([
    { button: 'pad', label: t('Повернуть'), turn: (dir) => (dir === 'left' || dir === 'up' ? turn(-1) : turn(1)) },
    { button: 'y', key: 'KeyR', icon: 'dice', label: t('Случайно'), run: () => me?.model && apply(anyone(options, api.random), me.model, true) },
    past.current.length > 0 && { button: 'x', key: 'KeyZ', icon: 'turnLeft', label: t('Отменить'), run: () => put(past.current.pop()!, false) },
    creating.value && { button: 'start', key: 'KeyC', label: t('Это я!'), run: finish },
  ])
  if (!me?.model) return <p>{t('Персонаж не найден.')}</p>
  const now = me.model
  // (choosing a piece of a ready-made body puts the character together from pieces first)
  const apart = pieces(now, options)
  const picture = (model: Model, of: Shot) => <ui.AsyncIcon src={api.ui.portrait(model, { px: 180, of })} size={180} />

  const sections = PAGES.find((p) => p.id === page)!.sections
  const section = sections.find((s) => s.id === places[page]) ?? sections[0]
  const open = (id: Page) => {
    setPage(id)
    setWeaving(false)
    near.value = id === 'hair' || id === 'face'
  }
  const tile = (o: WardrobeOption, from: Model, of: Shot) => (
    <ui.Pick
      key={o.id}
      picture={picture(wear(from, changeOf(o)), of)}
      name={o.name ? t(o.name) : `${t(CHANNELS[o.channel!]!)}: ${o.color}`}
      quiet={!o.name}
      tall={of === 'whole'}
      taken={worn(from, o)}
      onTake={() => apply(changeOf(o), from, of === 'whole')}
    />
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
        {section ? (
          <>
            <ui.Modes
              label={t('Что менять')}
              items={sections.map((s) => ({ id: s.id, label: t(s.name) }))}
              value={section.id}
              onPick={(id) => {
                setPlaces({ ...places, [page]: id })
                setWeaving(false)
              }}
            />
            <ui.Scroll key={section.id + weaving}>
              {weaving && section.fabric ? (
                <Fabric
                  value={now.clothing?.[section.fabric[0]!]}
                  color={apart.palette?.[section.color ?? 'p'] ?? '#ffffff'}
                  own={api.services.find('patterns:saved')?.saved.value}
                  onChange={(f) => {
                    const clothing = { ...apart.clothing }
                    for (const part of section.fabric!) {
                      if (f) clothing[part] = f
                      else delete clothing[part]
                    }
                    apply({ clothing }, apart)
                  }}
                />
              ) : (
                section.racks.map((r) => [
                  r.name && <h3 key={r.name}>{t(r.name)}</h3>,
                  <ui.Picks key={r.slot ?? r.group ?? r.tint} label={t(r.name ?? section.name)} width={r.of === 'features' ? 104 : 118}>
                    {options.filter((o) => on(o, r)).map((o) => tile(o, apart, r.of))}
                  </ui.Picks>,
                ])
              )}
            </ui.Scroll>
            <Colors
              api={api}
              section={section}
              model={apart}
              weaving={weaving}
              onWeave={() => setWeaving(!weaving)}
              onColor={(change) => apply(change, apart)}
            />
          </>
        ) : (
          <ui.Scroll>
            <ui.Picks label={t('Готовые образы')} width={150}>
              {options.filter((o) => o.kind === 'look').map((o) => tile(o, now, 'whole'))}
            </ui.Picks>
          </ui.Scroll>
        )}
      </ui.Frame>
    </div>
  )
}

const on = (o: WardrobeOption, r: Section['racks'][number]) =>
  r.slot ? o.kind === 'style' && (o.slot ?? o.part) === r.slot : r.group ? o.kind === 'face' && o.group === r.group : o.kind === 'color' && o.channel === r.tint

/** Under the pictures: the colours of what is chosen, and the way to its cloth. */
function Colors(props: { api: PluginApi; section: Section; model: Model; weaving: boolean; onWeave: () => void; onColor: (change: Change) => void }) {
  const { api, section, model, weaving } = props
  const { color: channel, fabric } = section
  if (!channel && !fabric) return null
  const colors = api
    .registry('wardrobe:options')
    .all()
    .filter((o) => channel && o.kind === 'color' && o.channel === channel)
  return (
    <div class="cl-atelier-colors">
      {channel && !weaving ? (
        <ui.Dabs
          label={t(CHANNELS[channel]!)}
          colors={colors.map((o) => ({ color: o.color!, name: t(o.name ?? o.color!) }))}
          value={model.palette?.[channel]}
          onTake={(color) => props.onColor({ palette: { [channel]: color } })}
        />
      ) : (
        <b>{t(section.name)}</b>
      )}
      {fabric && (
        <ui.Button secondary={!weaving} onClick={props.onWeave}>
          <ui.Icon name="thread" size={20} />
          {t('Ткань')}
        </ui.Button>
      )}
    </div>
  )
}
