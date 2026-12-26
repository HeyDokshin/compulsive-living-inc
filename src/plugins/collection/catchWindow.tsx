/** The catch in the player's hands: large, on rays of light, its name under it; and with full pockets, what to do with it. */
import { t, registerStrings, ui, useState, useEffect, type PluginApi } from '@sdk'
import { windowId, type CatchFlow, type Shot } from './catchFlow'
import { CatchPreview } from './catchPreview'
import names from './fishNames.en.json'
registerStrings('en', names)

/** Milliseconds before anything can be pressed: a button held since the rod was pulled decides nothing. */
const WAIT = { discovery: 850, choice: 270 }

export function installCatchWindow(api: PluginApi, flow: CatchFlow) {
  // the catch is shown alone on the screen
  let shown: (() => void) | null = null
  api.events.on('ui:opened', ({ id }) => {
    if (id === windowId) shown = api.control.hold('collection:catch', { hideHud: true })
  })
  api.events.on('ui:closed', ({ id }) => {
    if (id === windowId) shown = shown?.() ?? null
  })
  api.ui.window({
    id: windowId,
    title: 'Улов',
    // (what to do with it has to be said; only from a question about it one may go back)
    closable: () => BACK.has(flow.current.value?.page ?? 'full'),
    closeOnBackdrop: false,
    onBack: flow.back,
    component: () => {
      const s = flow.current.value
      if (!s) return null
      const isNew = s.page === 'discovery'
      return (
        <section class={'catch-shot ' + s.page}>
          <style>{style}</style>
          <div class="catch-stage">
            <span class="catch-news">
              <ui.Icon name={isNew ? 'star' : 'bag'} size={22} />
              {isNew ? t('Новый вид!') : t('Карманы полны')}
            </span>
            <CatchPreview key={s.fish.id} api={api} fish={s.fish} />
          </div>
          <h2>{t(s.fish.name)}</h2>
          <Choice api={api} flow={flow} s={s} />
        </section>
      )
    },
  })
}

/** The pages with a way back. */
const BACK: ReadonlySet<Shot['page']> = new Set(['release', 'pockets', 'swap'])

/** What can be done with it on this page: written under the sheet, pressed there or by its button. */
export function catchActions(flow: CatchFlow, s: Shot): ui.SheetAction[] {
  const back: ui.SheetAction = { button: 'back', label: t('Назад') }
  const go = (label: string, run: () => void): ui.SheetAction => ({ button: 'go', label, key: 'Enter', run })
  switch (s.page) {
    case 'discovery':
      return [go(t('Дальше'), () => flow.keep(s))]
    case 'full':
      return [go(t('Оставить себе'), () => flow.keep(s)), { button: 'x', label: t('Отпустить рыбу'), key: 'KeyR', run: () => flow.release(s) }]
    case 'release':
      return [go(t('Отпустить'), () => flow.release(s)), back]
    case 'pockets':
      return [{ button: 'go', label: t('Положить рядом') }, back]
    case 'swap':
      return [go(t('Заменить'), () => flow.swap(s)), back]
  }
}

function Choice({ api, flow, s }: { api: PluginApi; flow: CatchFlow; s: Shot }) {
  const [ready, setReady] = useState<Shot | null>(null)
  useEffect(() => {
    const timer = setTimeout(() => setReady(s), s.page === 'discovery' ? WAIT.discovery : WAIT.choice)
    return () => clearTimeout(timer)
  }, [s])
  const on = ready === s
  const [chosen, choose] = useState(-1)
  ui.useActions(on ? catchActions(flow, s) : [])
  const name = (id: string) => t(api.registry('items').get(id)?.name ?? id)
  switch (s.page) {
    case 'discovery':
      return <p>{s.fish.description ? t(s.fish.description) : t('Такая рыба попалась впервые!')}</p>
    case 'full':
      return <p>{t('Можно оставить её себе, положив что-нибудь рядом, или отпустить.')}</p>
    case 'release':
      return (
        <p>
          {t('Отпустить рыбу обратно в воду?')} {s.first && t('Запись останется в энциклопедии.')}
        </p>
      )
    case 'pockets': {
      const inv = api.services.get('items:inventory')
      void inv.version.value
      const bag = inv.of(s.actor)
      const filled = (bag?.slots ?? []).flatMap((slot, i) => (slot ? [{ slot, i }] : []))
      const now = filled.some((f) => f.i === chosen) ? chosen : filled[0]?.i
      return (
        <>
          <p>{t('Что положить рядом с собой?')}</p>
          <ui.Tiles label={t('Карманы')} width={112}>
            {filled.map(({ slot, i }) => (
              <ui.Tile
                key={i}
                icon={<ui.AsyncIcon src={api.ui.itemIcon(slot.id)} size={56} />}
                name={`${name(slot.id)} ×${slot.count}`}
                note={bag!.equipped === i ? t('в руках') : undefined}
                chosen={i === now}
                onChoose={() => choose(i)}
                onUse={() => on && flow.select(s, i)}
              />
            ))}
          </ui.Tiles>
        </>
      )
    }
    case 'swap':
      return (
        <div class="catch-swap">
          <ui.AsyncIcon src={api.ui.itemIcon(s.choice.stack.id, 256)} size={96} />
          <p>
            {t('Положить рядом с собой')}{' '}
            <strong>
              {name(s.choice.stack.id)} ×{s.choice.count}
            </strong>{' '}
            {t('и забрать рыбу?')}
          </p>
        </div>
      )
  }
}

const style = `
.cl-sheet:has(.catch-shot) > .cl-heading { display: none; }
.cl-sheet:has(.catch-shot) > .cl-sheet-body { border-radius: inherit; padding: 0 0 30px; }
.catch-shot { display: flex; flex-direction: column; align-items: center; width: 620px; max-width: 100%; text-align: center; }
.catch-stage { position: relative; align-self: stretch; padding: 26px 18px 0; }
.catch-stage::before { content: ''; position: absolute; inset: -30% 0 -20%; background: repeating-conic-gradient(rgba(255, 255, 255, .75) 0deg 9deg, transparent 9deg 24deg); -webkit-mask: radial-gradient(closest-side, #000 25%, transparent); mask: radial-gradient(closest-side, #000 25%, transparent); animation: catch-rays 40s linear infinite; }
.catch-stage::after { content: ''; position: absolute; inset: 10% 14%; background: radial-gradient(closest-side, rgba(255, 255, 255, .85), transparent); }
.catch-news { position: relative; z-index: 1; display: inline-flex; align-items: center; gap: 8px; padding: 8px 20px 8px 14px; border-radius: 999px; background: var(--ui-accent); color: #fff; font-size: 18px; font-weight: 900; box-shadow: 0 5px 16px rgba(40, 32, 44, .25); animation: catch-pop .5s .35s cubic-bezier(.3, 1.7, .5, 1) both; }
.catch-shot:not(.discovery) .catch-news { background: #fff; color: var(--ui-text); }
.catch-model { z-index: 1; height: calc(20 * var(--ui-vh)); display: grid; place-items: center; position: relative; transition: height .36s; }
.discovery .catch-model { height: min(calc(44 * var(--ui-vh)), 340px); }
.catch-model canvas { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; filter: drop-shadow(0 14px 10px rgba(40, 30, 40, .3)); }
.catch-shot h2 { position: relative; margin: 6px 24px 0; font-size: 36px; font-weight: 900; line-height: 1.1; }
.catch-shot p { margin: 8px 28px 0; max-width: 44ch; font-size: 17px; line-height: 1.45; color: var(--ui-text-soft); }
.catch-shot strong { color: var(--ui-text); }
.catch-shot .cl-tiles { align-self: stretch; flex: none; max-height: calc(38 * var(--ui-vh)); margin: 12px 20px 0; }
.catch-swap { display: flex; align-items: center; justify-content: center; gap: 16px; margin-top: 12px; }
.catch-swap p { margin: 0; text-align: left; max-width: 26ch; }
@keyframes catch-rays { to { transform: rotate(360deg); } }
@keyframes catch-pop { from { opacity: 0; transform: scale(.4) rotate(-8deg); } }
@media (max-width: 760px) { .catch-shot h2 { font-size: 27px; } .catch-shot p { font-size: 15px; margin: 6px 18px 0; } .discovery .catch-model { height: calc(30 * var(--ui-vh)); } }
/* a phone on its side: the fish at the left, the words beside it */
@media (max-height: 540px) and (min-width: 561px) {
  .cl-sheet:has(.catch-shot) > .cl-sheet-body { padding: 0 0 18px; }
  .catch-shot { display: grid; grid-template-columns: 44% minmax(0, 1fr); justify-items: start; text-align: left; }
  .catch-stage { grid-row: 1 / span 3; padding: 18px 0 0 18px; }
  .catch-news { font-size: 15px; }
  .catch-model, .discovery .catch-model { height: calc(38 * var(--ui-vh)); }
  .catch-shot h2 { align-self: end; margin: 18px 18px 0; }
  .catch-shot p { margin: 8px 18px 0; }
  .catch-shot .cl-tiles { justify-self: stretch; margin: 8px 14px 0 10px; }
  .catch-swap { justify-content: start; margin: 8px 18px 0; }
  .catch-shot .catch-swap p { margin: 0; }
}
@media (prefers-reduced-motion: reduce) { .catch-stage::before, .catch-news { animation: none; } .catch-model { transition: none; } }
`
