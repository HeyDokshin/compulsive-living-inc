/**
 * The camera's view, chosen by the player: from above, level with the horizon, from the eyes
 * (the engine's viewModes). A key, a pad button and a button by the clock go round the three; the
 * view is how the island is looked at — it moves nobody and is not saved with the island.
 */
import eye from './assets/view-eye.svg'
import level from './assets/view-level.svg'
import top from './assets/view-top.svg'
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

const ICONS: Record<ViewMode, string> = { top, level, eye }

export function setupView(api: PluginApi) {
  const camera = api.render.camera
  const mode = signal<ViewMode>(camera.view)
  const set = (next: ViewMode) => {
    camera.view = next
    mode.value = next
  }
  /** In a room the camera is the room's own: no button there, and the key does nothing. */
  const indoors = signal(false)
  const key = api.input.action('view', ['KeyY', 'Pad7'], 'hud.view.key')
  const turn = () => {
    // (the camera is the director's during a window or a shot, and the room's own in a room)
    if (api.ui.modalOpen.value || camera.shotWeight > 0 || indoors.value) return
    set(nextView(mode.value))
    api.ui.toast(t(`hud.view.${mode.value}`), { icon: ICONS[mode.value] })
  }
  api.input.on(key, turn)
  const moved = () => void (indoors.value = !!api.interiors.current && !api.interiors.outdoors)
  api.events.on('interior:changed', moved)
  // every island is first seen from above (and a save made in a room loads without `interior:changed`)
  api.events.on('session:started', () => (set('top'), moved()))
  api.ui.slot(
    'hud.time',
    () =>
      !indoors.value &&
      api.input.device.value !== 'gamepad' && (
        <ui.DockButton title={t('hud.view.button', { name: t(`hud.view.${mode.value}`), key: api.input.keyLabel(key) })} place="view" onClick={turn}>
          <img class="cl-icon" data-view={mode.value} src={ICONS[mode.value]} width={24} height={24} alt="" />
        </ui.DockButton>
      ),
    { order: 11 },
  )
  return { mode, turn }
}
