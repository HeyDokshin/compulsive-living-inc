/** The introduction on the screen: the ride's bars and title, the hints, the arrow at the screen's edge. */
import { t, ui, type ComponentChildren, type Signal } from '@sdk'

const CSS = `
.cl-intro-bars::before, .cl-intro-bars::after { content: ''; position: absolute; left: 0; right: 0; height: calc(9 * var(--ui-vh)); background: #120c14;
  animation: cl-intro-bar .9s ease-out both; }
.cl-intro-bars::before { top: 0; } .cl-intro-bars::after { bottom: 0; }
@keyframes cl-intro-bar { from { transform: scaleY(0); } }
.cl-intro-bars::before { transform-origin: top; } .cl-intro-bars::after { transform-origin: bottom; }
.cl-intro-title { position: absolute; left: 50%; top: 22%; transform: translateX(-50%); text-align: center; color: #fff; pointer-events: none;
  text-shadow: 0 2px 18px rgba(30, 20, 40, .55); animation: cl-intro-title 1.4s ease-out both; }
.cl-intro-title small { display: block; font: 800 15px var(--ui-font); letter-spacing: .32em; text-transform: uppercase; opacity: .9; }
.cl-intro-title b { display: block; font: 900 clamp(34px, 6.4vw, 64px) var(--ui-font); margin-top: 6px; }
@keyframes cl-intro-title { from { opacity: 0; transform: translate(-50%, 10px); letter-spacing: .04em; } }
.cl-intro-skip { position: absolute; z-index: 1; right: max(18px, env(safe-area-inset-right)); bottom: calc(9 * var(--ui-vh) + 14px); pointer-events: auto; border: 0;
  display: flex; align-items: center; gap: 6px; border-radius: 999px; padding: 9px 12px 9px 18px; background: rgba(255, 255, 255, .18); color: #fff; font: 800 15px var(--ui-font); cursor: pointer; }
.cl-intro-skip:hover { background: rgba(255, 255, 255, .3); }
.cl-ui[data-touch] .cl-intro-skip { min-height: 44px; }
.cl-intro-label { position: absolute; transform: translate(-50%, -135%); pointer-events: none; opacity: 0;
  background: #fff; border-radius: 999px; padding: 6px 14px; box-shadow: 0 4px 14px rgba(40, 32, 44, .2); color: var(--sh-ink); white-space: nowrap; font: 900 15px var(--ui-font); }
.cl-intro-hint small { display: block; margin-top: 3px; font-size: 14px; font-weight: 700; color: var(--lg-ink-soft); }
.cl-intro-hint.cl-intro-practice { pointer-events: auto; }
.cl-intro-close { flex: none; display: grid; place-items: center; width: 36px; height: 36px; padding: 0; border: 0; border-radius: 50%; background: var(--sh-well); color: inherit; cursor: pointer; }
.cl-ui[data-touch] .cl-intro-close { width: 44px; height: 44px; }
.cl-intro-hint { position: absolute; left: 0; right: 0; margin: 0 auto; width: max-content; top: max(18px, env(safe-area-inset-top)); max-width: min(460px, 90vw);
  display: flex; align-items: center; gap: 14px; border-radius: 28px; padding: 12px 22px 12px 18px; font: 800 17px/1.3 var(--ui-font);
  text-align: left; animation: cl-pop .3s ease-out; pointer-events: none; }
/* toasts come in under the hint, not over it */
.cl-ui:has(.cl-intro-hint) .cl-toasts { top: calc(max(18px, env(safe-area-inset-top)) + 60px); }
/* a phone held upright: the clock, the map and the phone fill the top — over the tool bar instead */
@media (max-width: 560px) and (max-aspect-ratio: 11/10) {
  .cl-intro-hint { top: auto; bottom: calc(var(--cl-bot, 12px) + 190px); max-width: calc(100vw - 32px); }
  .cl-ui:has(.cl-intro-hint) { --cl-over-dock: calc(var(--cl-bot, 12px) + 250px); }
  .cl-ui:has(.cl-intro-hint) .cl-toasts { top: auto; bottom: calc(var(--cl-bot, 12px) + 250px); }
}
.cl-intro-edge { position: absolute; width: 0; height: 0; pointer-events: none; opacity: 0; transition: opacity .25s; }
.cl-intro-edge::before { content: ''; position: absolute; left: -18px; top: -16px; border: 16px solid transparent; border-left: 26px solid var(--ui-accent);
  filter: drop-shadow(0 2px 4px rgba(40, 20, 30, .35)); }
`
/** The page the sheet was put into: once a page. */
let styledIn: Document | null = null
function useStyle(): void {
  if (typeof document === 'undefined' || styledIn === document) return
  styledIn = document
  const s = document.createElement('style')
  s.textContent = CSS
  document.head.appendChild(s)
}

/** What to do next, on a drop of glass. `close`: it may be put away. */
function Hint({ icon, close, children }: { icon: 'bag' | 'hammer'; close?: () => void; children: ComponentChildren }) {
  const glass = ui.useGlass()
  return (
    <div class={`cl-intro-hint cl-lg${close ? ' cl-intro-practice' : ''}`} ref={glass}>
      <ui.Icon name={icon} size={34} />
      <div>{children}</div>
      {close && (
        <button class="cl-intro-close" aria-label={t('Скрыть подсказку')} onClick={close}>
          <ui.Icon name="cross" size={18} />
        </button>
      )}
    </div>
  )
}

export function Overlay(props: {
  title: Signal<string | null>
  riding: Signal<boolean>
  skip: () => void
  shopHint: Signal<boolean>
  edgeRef: (el: HTMLElement | null) => void
  labelRef: (el: HTMLElement | null) => void
  device: string
  moveKey: string
  pickupKey: string
  shellPrompt: boolean
  practice: boolean
  dismiss: () => void
  useKey: string
}) {
  useStyle()
  return (
    <>
      <div class="cl-intro-edge" ref={props.edgeRef} />
      <div class="cl-intro-label" ref={props.labelRef} aria-hidden="true">
        {t('Лавка Тоши')}
      </div>
      {props.riding.value && (
        <div class="cl-intro-bars" data-pad-layer="quiet" style={{ position: 'absolute', inset: 0 }}>
          {props.title.value && (
            <div class="cl-intro-title">
              <small>{t('Добро пожаловать на остров')}</small>
              <b>{t('«{name}»', { name: props.title.value })}</b>
            </div>
          )}
          <button class="cl-intro-skip" onClick={props.skip}>
            {t('Пропустить')}
            <ui.Icon name="right" size={16} />
          </button>
        </div>
      )}
      {props.shopHint.value && (
        <Hint icon="bag">
          {t('Забери инструменты в лавке Тоши')}
          {props.shellPrompt && (
            <small>
              {props.device === 'touch'
                ? t('Коснись земли, чтобы идти, или ракушки, чтобы подобрать её.')
                : props.device === 'gamepad'
                  ? t('Иди левым стиком. {key} рядом с ракушкой — подобрать.', { key: props.pickupKey })
                  : t('Щёлкни по земле или иди клавишами ({move} — вперёд). Щёлкни по ракушке или нажми {key} рядом.', {
                      move: props.moveKey,
                      key: props.pickupKey,
                    })}
            </small>
          )}
        </Hint>
      )}
      {props.practice && (
        <Hint icon="hammer" close={props.dismiss}>
          {t('Попробуй лопату')}
          <small>
            {t('Возьми лопату с панели.')}{' '}
            {props.device === 'touch' ? t('Коснись отмеченной земли.') : t('Укажи на отмеченную землю или подойди и нажми {key}.', { key: props.useKey })}
          </small>
        </Hint>
      )}
    </>
  )
}
