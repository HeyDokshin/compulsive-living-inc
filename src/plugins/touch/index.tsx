/**
 * Playing with fingers: buttons on the screen for what keys do. The picture itself is handled by the
 * engine (a tap walks, holding sneaks after the finger, pinch zooms, two fingers turn the camera);
 * here are the action (hold to sneak, let go to act — as with its key), the second action, running
 * (a toggle: one finger is busy tapping), emotes and the menu (the tools and pockets are in the dock;
 * pockets get a button here in the minimal layout). They show only while
 * the screen was touched last, and key caps in hints turn into the same icons.
 */
import { definePlugin, effect, signal, z, type PluginApi, type Signal } from '@sdk'

const Config = z.object({
  /** When the buttons show: after a touch (auto), always (try it with a mouse) or never. */
  show: z.enum(['auto', 'always', 'never']).default('auto'),
})

interface Button {
  action: string
  icon: string
  title: string
  /** Held while the finger is on it (the action key), or pressed once. */
  kind: 'hold' | 'tap' | 'toggle'
  size: 'big' | 'mid' | 'small'
  /** The dock has this one (always, or in the comfortable layout): no button of its own then. */
  inDock?: 'always' | 'comfortable'
}

/** Small row on top, the big ones below (the action under the thumb, rightmost). */
const BUTTONS: Button[] = [
  { action: 'items:pockets', icon: '🎒', title: 'Карманы', kind: 'tap', size: 'small', inDock: 'comfortable' },
  { action: 'items:cycleTool', icon: '🛠️', title: 'Сменить инструмент', kind: 'tap', size: 'small', inDock: 'always' },
  { action: 'emotes:wheel', icon: '😊', title: 'Эмоции', kind: 'tap', size: 'small' },
  { action: 'engine:menu', icon: '☰', title: 'Меню', kind: 'tap', size: 'small' },
  { action: 'player:useAlt', icon: '🔁', title: 'Второе действие', kind: 'hold', size: 'mid' },
  { action: 'player:run', icon: '🏃', title: 'Бежать', kind: 'toggle', size: 'mid' },
  { action: 'player:use', icon: '✋', title: 'Действие: держать — красться, отпустить — сделать', kind: 'hold', size: 'big' },
]

const CSS = `
.cl-touch { position: absolute; right: max(18px, env(safe-area-inset-right)); bottom: max(220px, calc(env(safe-area-inset-bottom) + 200px));
  display: flex; flex-direction: column; align-items: flex-end; gap: 10px; animation: cl-pop .25s ease-out; }
/* a phone on its side: in the corner (the map and the phone are in the other one, theme.ts) */
@media (max-height: 540px) { .cl-touch { bottom: max(12px, env(safe-area-inset-bottom)); right: max(14px, env(safe-area-inset-right)); gap: 8px; } }
.cl-touch-row { display: flex; align-items: flex-end; gap: 10px; }
.cl-touch button { pointer-events: auto; touch-action: none; border: 3px solid #fff; border-radius: 50%; display: grid; place-items: center; padding: 0;
  background: var(--ui-pat-dots) 0 0 / 12px, rgba(255, 250, 240, .9); color: var(--ui-text); font-family: var(--ui-font); cursor: pointer;
  box-shadow: 0 6px 14px rgba(90, 60, 40, .22), inset 0 -4px 0 rgba(0, 0, 0, .06); transition: transform .08s ease, background-color .15s; }
.cl-touch button[data-down], .cl-touch button[aria-pressed='true'] { transform: scale(.92); background: var(--ui-pat-dots-light) 0 0 / 12px, var(--ui-accent); }
.cl-touch .big { width: 86px; height: 86px; font-size: 38px; }
.cl-touch .mid { width: 60px; height: 60px; font-size: 26px; }
.cl-touch .small { width: 46px; height: 46px; font-size: 20px; }
/* a phone held upright: the map is up top (theme.ts), the buttons stand over the dock under the thumb, out of the player's way */
@media (max-width: 560px) and (max-aspect-ratio: 11/10) {
  .cl-touch { bottom: calc(max(12px, env(safe-area-inset-bottom)) + var(--cl-dock-room, 90px)); right: max(14px, env(safe-area-inset-right)); gap: 8px; }
  .cl-touch-row { gap: 8px; }
  .cl-touch .big { width: 76px; height: 76px; font-size: 34px; }
  .cl-touch .mid { width: 54px; height: 54px; font-size: 23px; }
  .cl-touch .small { width: 42px; height: 42px; font-size: 18px; }
}
`

let styled = false
function useStyle(): void {
  if (styled || typeof document === 'undefined') return
  styled = true
  const s = document.createElement('style')
  s.textContent = CSS
  document.head.appendChild(s)
}

export default definePlugin({
  id: 'touch',
  version: '0.1.0',
  description: 'Сенсорное управление: кнопки на экране',
  dependsOn: ['player'],
  optionalDependsOn: ['items', 'emotes'],

  setup(api) {
    const cfg = api.config.define(Config)
    // hints show the buttons' icons instead of keys on a touch screen
    for (const b of BUTTONS) api.input.setTouchLabel(b.action, b.icon)

    // running is a toggle here: one finger taps where to go; it stops when the buttons go away
    const running = signal(false)
    const shown = () => cfg.show === 'always' || (cfg.show === 'auto' && api.input.device.value === 'touch')
    api.onDispose(
      effect(() => {
        if (running.value && !shown()) running.value = false
        api.input.hold('player:run', running.value)
      }),
    )
    api.onDispose(() => api.input.hold('player:run', false))

    api.ui.slot('screen', () => (shown() && !api.ui.modalOpen.value && !api.ui.cinema.value ? <Buttons api={api} running={running} /> : null))
  },
})

function Buttons({ api, running }: { api: PluginApi; running: Signal<boolean> }) {
  useStyle()
  const button = (b: Button) => {
    const release = (e: PointerEvent) => {
      const el = e.currentTarget as HTMLElement
      delete el.dataset.down
      if (b.kind === 'hold') api.input.hold(b.action, false)
    }
    return (
      <button
        key={b.action}
        type="button"
        class={b.size}
        title={b.title}
        aria-label={b.title}
        aria-pressed={b.kind === 'toggle' ? running.value : undefined}
        onPointerDown={(e) => {
          e.preventDefault()
          const el = e.currentTarget as HTMLElement
          el.setPointerCapture?.(e.pointerId) // let go anywhere: still a release of this button
          el.dataset.down = ''
          if (b.kind === 'toggle') running.value = !running.value
          else {
            api.input.hold(b.action, true)
            if (b.kind === 'tap') api.input.hold(b.action, false)
          }
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onContextMenu={(e) => e.preventDefault()}
      >
        {b.icon}
      </button>
    )
  }
  const own = (b: Button) => !b.inDock || (b.inDock === 'comfortable' && api.ui.layout.value === 'minimal')
  return (
    <div class="cl-touch">
      <div class="cl-touch-row">{BUTTONS.filter((b) => b.size === 'small' && own(b)).map(button)}</div>
      <div class="cl-touch-row">{BUTTONS.filter((b) => b.size !== 'small' && own(b)).map(button)}</div>
    </div>
  )
}
