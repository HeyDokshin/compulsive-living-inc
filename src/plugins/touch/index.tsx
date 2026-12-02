/**
 * Playing with fingers: tap a cell to walk there, hold to sneak after your finger, pinch to zoom
 * (the engine's input does those), and round buttons on the right for what keys do — the action,
 * the second action, running, the next tool, the pockets. They show while the game is played by
 * touch and step aside for keys or a gamepad. Which buttons, and their icons, are config.
 */
import { definePlugin, z, type PluginApi, t } from '@sdk'

const Config = z.object({
  /** The buttons, bottom to top: an action id, an icon, its name; `hold` keeps it down while pressed (running). */
  buttons: z
    .array(z.object({ action: z.string(), icon: z.string(), label: z.string(), big: z.boolean().default(false), hold: z.boolean().default(false) }))
    .default([
      { action: 'player:use', icon: '✋', label: t('Действие'), big: true, hold: true },
      { action: 'player:useAlt', icon: '↻', label: t('Второе действие'), big: false, hold: false },
      { action: 'player:run', icon: '🏃', label: t('Бежать'), big: false, hold: true },
      { action: 'items:cycleTool', icon: '🧰', label: t('Инструмент'), big: false, hold: false },
      { action: 'items:pockets', icon: '🎒', label: t('Карманы'), big: false, hold: false },
    ]),
  /** Room above the bottom-right corner (the minimap sits there), pixels. */
  bottom: z.number().min(0).max(600).default(200).meta({ step: 4 }),
})
type Config = z.infer<typeof Config>

export default definePlugin({
  id: 'touch',
  version: '0.1.0',
  description: 'Сенсорное управление: кнопки действий на экране',

  setup(api) {
    const cfg = api.config.define(Config)
    // hints show these icons instead of key caps
    for (const b of cfg.buttons) api.input.touchIcon(b.action, b.icon)
    api.ui.slot('screen', () => <Buttons api={api} cfg={cfg} />, { order: 90 })
  },
})

function Buttons({ api, cfg }: { api: PluginApi; cfg: Config }) {
  if (api.input.device.value !== 'touch' || api.ui.modalOpen.value) return null
  const [first, ...rest] = cfg.buttons
  const button = (b: Config['buttons'][number]) => {
    const down = (e: PointerEvent) => {
      e.preventDefault()
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
      api.input.hold(b.action, true)
      // a tap action lets go at once (its listener already ran)
      if (!b.hold) api.input.hold(b.action, false)
    }
    const up = () => b.hold && api.input.hold(b.action, false)
    return (
      <button
        key={b.action}
        type="button"
        class={b.big ? 'cl-touch-btn cl-touch-big' : 'cl-touch-btn'}
        aria-label={b.label}
        title={b.label}
        onPointerDown={down}
        onPointerUp={up}
        onPointerCancel={up}
        onContextMenu={(e) => e.preventDefault()}
      >
        {b.icon}
      </button>
    )
  }
  return (
    <div class="cl-touch-pad" style={{ bottom: `${cfg.bottom}px` }}>
      <style>{STYLE}</style>
      <div class="cl-touch-small">{rest.map(button)}</div>
      {first && button(first)}
    </div>
  )
}

const STYLE = `
.cl-touch-pad { position: absolute; right: 18px; display: flex; align-items: flex-end; gap: 12px; pointer-events: none; }
.cl-touch-small { display: grid; grid-template-columns: repeat(2, auto); gap: 10px; }
.cl-touch-btn { pointer-events: auto; width: 58px; height: 58px; border-radius: 50%; border: 3px solid rgba(234, 220, 194, .95);
  background: rgba(255, 250, 240, .88); font-size: 24px; line-height: 1; color: var(--ui-text); touch-action: none;
  box-shadow: var(--ui-shadow); user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; }
.cl-touch-btn:active { transform: scale(.92); background: #fff; }
.cl-touch-big { width: 84px; height: 84px; font-size: 36px; background: rgba(191, 230, 208, .92); }
`
