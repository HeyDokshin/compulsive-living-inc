/**
 * The camera's view, chosen by the player: from above, level with the horizon, from the eyes
 * (the engine's viewModes). A key, a pad button and a button by the clock go round the three; the
 * view is how the island is looked at — it moves nobody and is not saved with the island.
 */
import { nextView, registerStrings, signal, t, ui, type PluginApi, type ViewMode } from '@sdk'

registerStrings('ru', {
  'hud.view.key': 'Камера: сверху, вровень, от первого лица',
  'hud.view.button': 'Вид камеры: {name} ({key})',
  'hud.view.top': 'Вид сверху',
  'hud.view.level': 'Вид вровень с горизонтом',
  'hud.view.eye': 'Вид от первого лица',
})
registerStrings('en', {
  'hud.view.key': 'Camera: from above, level, first person',
  'hud.view.button': 'Camera view: {name} ({key})',
  'hud.view.top': 'View from above',
  'hud.view.level': 'View level with the horizon',
  'hud.view.eye': 'First-person view',
})

const ICONS: Record<ViewMode, string> = { top: '🗺️', level: '🌅', eye: '👀' }

export function setupView(api: PluginApi) {
  const camera = api.render.camera
  const mode = signal<ViewMode>(camera.view)
  const set = (next: ViewMode) => {
    camera.view = next
    mode.value = next
  }
  const key = api.input.action('view', ['KeyY', 'Pad7'], t('hud.view.key'))
  const turn = () => {
    // (the camera is the director's during a window or a shot)
    if (api.ui.modalOpen.value || camera.shotWeight > 0) return
    set(nextView(mode.value))
    api.ui.toast(t(`hud.view.${mode.value}`), { icon: ICONS[mode.value] })
  }
  api.input.on(key, turn)
  // every island is first seen from above
  api.events.on('session:started', () => set('top'))
  // (in a room the camera is the room's own: no button there)
  const indoors = signal(false)
  api.events.on('interior:changed', () => void (indoors.value = !!api.interiors.current && !api.interiors.outdoors))
  api.ui.slot(
    'hud.time',
    () =>
      !indoors.value &&
      api.input.device.value !== 'gamepad' && (
        <ui.DockButton title={t('hud.view.button', { name: t(`hud.view.${mode.value}`), key: api.input.keyLabel(key) })} place="view" onClick={turn}>
          <span data-view={mode.value} style={{ fontSize: '18px', lineHeight: '24px' }}>
            {ICONS[mode.value]}
          </span>
        </ui.DockButton>
      ),
    { order: 11 },
  )
  return { mode, turn }
}
