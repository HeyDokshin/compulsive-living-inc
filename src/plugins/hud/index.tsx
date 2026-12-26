/**
 * The HUD's layout and its own buttons. The player picks how much the HUD shows (settings):
 * 'comfortable' — everything (on a phone the map steps aside while walking); 'minimal' — everything
 * while standing, nothing while walking but the phone when news waits in it (the island to look at). Buttons by the clock turn the camera; the tool bar's first one takes a picture
 * of the island (saved as a PNG; the HUD is not in it).
 */
import { definePlugin, effect, registerStrings, t, ui, z } from '@sdk'
import { Calm } from './calm'
import { setupPhotoMode } from './photo'
import { setupView } from './view'

registerStrings('en', {
  'Повернуть камеру влево': 'Turn the camera left',
  'Повернуть камеру вправо': 'Turn the camera right',
  Фоторежим: 'Photo mode',
  Ниже: 'Lower',
  Выше: 'Higher',
  Ближе: 'Closer',
  Интерфейс: 'Interface',
  'Полный — всё под рукой. Минимальный — на ходу экран свободен (остаётся только телефон с новыми уведомлениями), интерфейс возвращается, стоит вам на секунду остановиться.':
    'Full: everything is at hand. Minimal: the screen is clear while you walk (only the phone stays when it has news), and all of it comes back once you stop for a second.',
  Полный: 'Full',
  Минимальный: 'Minimal',
  Камера: 'Camera',
  Заново: 'Start over',
  Фильтр: 'Filter',
})

const OPTION = 'hud:layout'
/** Seconds without a change of place after which the player counts as standing (longer than a tick). */
const STILL_GAP = 0.25

const Config = z.object({
  /** Seconds of walking before the HUD steps aside. */
  hushAfter: z.number().min(0).max(5).default(0.15).meta({ label: 'hush after (s)', step: 0.05 }),
  /** Seconds of standing still before it comes back. */
  wakeAfter: z.number().min(0).max(10).default(1).meta({ label: 'wake after (s)', step: 0.1 }),
  /** Blocks per second the player must move to count as walking. */
  walkSpeed: z.number().min(0).max(5).default(0.4).meta({ step: 0.05 }),
})

export default definePlugin({
  id: 'hud',
  version: '0.1.0',
  optionalDependsOn: ['phone', 'player'],
  description: 'Интерфейс: раскладка HUD (полная или минимальная), поворот камеры и снимок острова в доке',

  setup(api) {
    const cfg = api.config.define(Config)
    api.registry('options').register({
      id: OPTION,
      order: 5,
      label: 'Интерфейс',
      hint: 'Полный — всё под рукой. Минимальный — на ходу экран свободен (остаётся только телефон с новыми уведомлениями), интерфейс возвращается, стоит вам на секунду остановиться.',
      choices: [
        ['comfortable', 'Полный'],
        ['minimal', 'Минимальный'],
      ],
      default: 'comfortable',
    })

    const calm = new Calm(cfg.hushAfter, cfg.wakeAfter)
    api.config.onChange(() => {
      calm.hushAfter = cfg.hushAfter
      calm.wakeAfter = cfg.wakeAfter
    })
    const dispose = effect(() => {
      api.ui.layout.value = api.options.get(OPTION) === 'minimal' ? 'minimal' : 'comfortable'
      calm.wake()
      api.ui.hush.value = false
    })
    api.onDispose(() => {
      dispose()
      api.ui.hush.value = false
    })

    // walking or standing: the player's speed between the moments it actually moved (its place
    // changes on simulation ticks, not every drawn frame: frames in between say nothing)
    let lastX = NaN
    let lastZ = NaN
    let since = 0
    let speed = 0
    const players = api.entities.query('player', 'transform')
    api.systems.add({
      id: 'calm',
      phase: 'frame',
      run: ({ dt }) => {
        if (dt <= 0) return
        let x = NaN
        let z = NaN
        let acting = false
        for (const p of players) {
          acting = !!p.biped?.action
          x = p.transform.x
          z = p.transform.z
          break
        }
        since += dt
        if (x !== lastX || z !== lastZ) {
          speed = Number.isNaN(lastX) ? 0 : Math.hypot(x - lastX, z - lastZ) / since
          lastX = x
          lastZ = z
          since = 0
        } else if (since > STILL_GAP) speed = 0
        // a window shows the HUD's quiet parts itself; a scene or a tool at work is not standing about:
        // the full wait starts again after any of them, so nothing brings the HUD back early
        const modal = api.ui.modalOpen.value
        if (modal || acting || api.ui.cinema.value) calm.stir()
        else calm.step(speed > cfg.walkSpeed, dt)
        const hushed = !modal && calm.hushed
        if (api.ui.hush.value !== hushed) api.ui.hush.value = hushed
      },
    })

    // either side of the clock: turn the camera
    const press = (action: string) => {
      api.input.hold(action, true)
      api.input.hold(action, false)
    }
    api.ui.slot(
      'hud.time',
      () =>
        api.input.device.value !== 'gamepad' && (
          <ui.DockButton
            title={`${t('Повернуть камеру влево')} (${api.input.keyLabel('camera:rotateLeft')})`}
            place="turnl"
            onClick={() => press('camera:rotateLeft')}
          >
            <ui.Icon name="turnLeft" />
          </ui.DockButton>
        ),
      { order: -10 },
    )
    api.ui.slot(
      'hud.time',
      () =>
        api.input.device.value !== 'gamepad' && (
          <ui.DockButton
            title={`${t('Повернуть камеру вправо')} (${api.input.keyLabel('camera:rotateRight')})`}
            place="turnr"
            onClick={() => press('camera:rotateRight')}
          >
            <ui.Icon name="turnRight" />
          </ui.DockButton>
        ),
      { order: 10 },
    )
    // by the clock, after the turning buttons: the camera's view (from above, level, from the eyes)
    setupView(api)
    // the tool bar's first button: a picture of the island
    const photoMode = setupPhotoMode(api)
    // …and an app on the phone (the only way there with a gamepad)
    api.findRegistry('phone:apps')?.register({ id: 'hud:camera', name: 'Камера', icon: 'camera', color: '#cfe0f5', order: 25, open: photoMode.open })
    api.ui.slot(
      'hud.dock',
      () =>
        api.input.device.value !== 'gamepad' && (
          <ui.DockButton title={t('Фоторежим')} extra place="photo" onClick={() => photoMode.open()}>
            <ui.Icon name="camera" />
          </ui.DockButton>
        ),
      { order: 0 },
    )
  },
})
