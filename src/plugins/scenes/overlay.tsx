/** What a scene puts on the screen: the line being said, the card of a task, the button that skips it all. */
import { t, ui, voiceBlip, type PluginApi, type Services, type Signal } from '@sdk'
import type { Cast } from './script'
import type { Target } from './types'

export interface Line {
  speaker: string
  /** Who says it, if they are there. */
  who: Target | undefined
  text: string
  cast: Cast
  ask: Array<{ label: string; goto?: string }>
  /** The line was answered (with the answer's jump). */
  answer: (goto?: string) => void
}

export interface Hint {
  text: string
  keys: string[]
  done: boolean
}

const CSS = `
.cl-scene { position: absolute; left: 0; right: 0; margin: 0 auto; bottom: max(34px, calc(env(safe-area-inset-bottom) + 20px), calc(var(--cl-bars, 0px) + 30px)); width: min(660px, calc(100% - 44px));
  pointer-events: auto; animation: cl-rise .24s ease-out; }
.cl-scene-hint { position: absolute; left: 0; right: 0; margin: 0 auto; width: max-content; top: max(18px, env(safe-area-inset-top)); max-width: min(460px, 90vw);
  border-radius: 26px; padding: 14px 24px; display: flex; flex-direction: column;
  gap: 10px; align-items: center; text-align: center; font-weight: 800; font-size: 17px; line-height: 1.35; animation: cl-pop .3s cubic-bezier(.3,1.4,.5,1); }
.cl-scene-hint > div:first-child { display: flex; align-items: center; gap: 10px; }
/* toasts come in under the task's card, not over it */
.cl-ui:has(.cl-scene-hint) .cl-toasts { top: calc(max(18px, env(safe-area-inset-top)) + 104px); }
.cl-scene-keys { display: flex; gap: 4px; flex-wrap: wrap; justify-content: center; }
.cl-scene-skip { position: absolute; z-index: 1; right: max(18px, env(safe-area-inset-right)); top: max(16px, env(safe-area-inset-top)); pointer-events: auto;
  display: flex; align-items: center; gap: 6px; border: 0; border-radius: 999px; padding: 9px 12px 9px 18px; background: rgba(20, 24, 34, .46); color: #fff; font: 800 15px var(--ui-font); cursor: pointer; z-index: 2; }
.cl-scene-skip:hover { background: rgba(20, 24, 34, .66); }
.cl-ui[data-touch] .cl-scene-skip { min-height: 44px; }
/* a phone held upright: the clock, the map and the phone fill the top (theme.ts) — the task's card goes over the buttons at the
   bottom (what is in the hand stands over it, toasts over both), skipping under the map */
@media (max-width: 560px) and (max-aspect-ratio: 11/10) {
  .cl-scene-hint { top: auto; bottom: var(--cl-dock-top); max-width: calc(100vw - 32px); font-size: 15px; padding: 10px 16px; }
  .cl-ui:has(.cl-scene-hint) { --cl-over-dock: calc(var(--cl-dock-top) + 112px); }
  .cl-ui:has(.cl-scene-hint) .cl-toasts { top: auto; bottom: calc(var(--cl-dock-top) + 112px); }
  .cl-ui:has(.cl-scene-hint):has(.cl-slot-hud\\.bottomRight > *) .cl-toasts { bottom: calc(var(--cl-over-dock) + 56px); }
  .cl-scene-skip { top: calc(var(--cl-top) + 40px + var(--cl-map-size) + 48px); }
  /* (a close-up has put those away: the button goes up to the bar, clear of the faces) */
  .cl-ui[data-cinema] .cl-scene-skip { top: max(16px, env(safe-area-inset-top)); }
  /* what is being said takes the bottom: toasts go to the top meanwhile */
  .cl-ui:has(.cl-scene) .cl-toasts { top: var(--cl-top); bottom: auto; flex-direction: column; }
}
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

export function Overlay(props: {
  api: PluginApi
  line: Signal<Line | null>
  hint: Signal<Hint | null>
  current: Signal<string | null>
  skippable: Signal<boolean>
  skip: () => void
  onTyping: (on: boolean) => void
}) {
  useStyle()
  const { api } = props
  const l = props.line.value
  const h = props.hint.value
  if (!props.current.value) return null
  const scene = api.services.find('cutscene:talk')
  // keys this device has (a touch screen has no WASD: its card says what to do in words)
  const keys =
    h && !h.done && api.input.device.value !== 'touch' ? h.keys.map((k) => (k.includes(':') ? api.input.keyLabel(k) : k)).filter((k) => k !== '—') : []
  return (
    // a line: the gamepad chooses its answers here (what the player does meanwhile, it plays), and so does the keyboard
    <div style={{ position: 'absolute', inset: 0 }} data-pad-layer={l ? '' : undefined} data-pad-asks={l?.ask.length ? '' : undefined}>
      {props.skippable.value && !api.ui.modalOpen.value && (
        <button class="cl-scene-skip" data-pad-last onClick={props.skip}>
          {t('Пропустить')}
          <ui.Icon name="right" size={16} />
        </button>
      )}
      {h && !api.ui.modalOpen.value && <Task hint={h} keys={keys} />}
      {l && !api.ui.modalOpen.value && <Talk api={api} line={l} scene={scene} onTyping={props.onTyping} />}
    </div>
  )
}

/** What there is to do now, on a drop of glass; done, it says so. */
function Task({ hint, keys }: { hint: Hint; keys: readonly string[] }) {
  const glass = ui.useGlass()
  return (
    <div class="cl-scene-hint cl-lg" ref={glass}>
      <div>
        {hint.done && <ui.Icon name="check" size={24} />}
        <span>{hint.done ? t('Получилось!') : <ui.Words>{hint.text}</ui.Words>}</span>
      </div>
      {keys.length > 0 && (
        <div class="cl-scene-keys">
          {keys.map((k, i) => (
            <ui.Key key={i}>{k}</ui.Key>
          ))}
        </div>
      )}
    </div>
  )
}

function Talk({ api, line, scene, onTyping }: { api: PluginApi; line: Line; scene: Services['cutscene:talk'] | undefined; onTyping: (on: boolean) => void }) {
  return (
    <div class="cl-scene">
      <ui.Dialogue
        speaker={line.speaker}
        text={line.text}
        said={line}
        typeSpeed={line.cast.speed}
        onBlip={(i, s) => (voiceBlip(api, line.cast.voice, i, s), scene?.letter(i, s))}
        onTyping={(on) => (onTyping(on), scene?.typing(on, line.who))}
        onLine={(t) => scene?.line(t, line.who)}
        next={line.ask.length ? undefined : () => line.answer()}
      >
        <ui.Choices even={line.ask.length > 2} items={line.ask.map((c) => [c.label, () => line.answer(c.goto)])} />
      </ui.Dialogue>
    </div>
  )
}
