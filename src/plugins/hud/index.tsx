/**
 * The HUD's layout and the dock's own buttons. The player picks how much the HUD shows (settings):
 * 'comfortable' — the full dock, a big map, the clock in the corner; 'minimal' — the tools alone, a
 * small map and clock, and nothing at all while walking (the island to look at). The dock's ends turn
 * the camera and take a picture of the island (saved as a PNG; the HUD is not in it).
 */
import { definePlugin, downloadFile, effect, ui, z } from '@sdk'
import { Calm } from './calm'

const OPTION = 'hud:layout'

const Config = z.object({
  /** Seconds of walking before the minimal HUD steps aside. */
  hushAfter: z.number().min(0).max(5).default(0.4).meta({ label: 'hush after (s)', step: 0.05 }),
  /** Seconds of standing still before it comes back. */
  wakeAfter: z.number().min(0).max(5).default(0.7).meta({ label: 'wake after (s)', step: 0.05 }),
  /** Blocks per second the player must move to count as walking. */
  walkSpeed: z.number().min(0).max(5).default(0.4).meta({ step: 0.05 }),
})

export default definePlugin({
  id: 'hud',
  version: '0.1.0',
  description: 'Интерфейс: раскладка HUD (полная или минимальная), поворот камеры и снимок острова в доке',

  setup(api) {
    const cfg = api.config.define(Config)
    api.registry('options').register({
      id: OPTION,
      order: 5,
      label: 'Интерфейс',
      hint: 'Полный — всё под рукой. Минимальный — только инструменты, маленькие карта и часы; на ходу экран свободен.',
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

    // walking or standing: how far the player went since the last frame
    let lastX = NaN
    let lastZ = NaN
    api.systems.add({
      id: 'calm',
      phase: 'render',
      run: ({ dt }) => {
        if (api.ui.layout.value !== 'minimal' || dt <= 0) return
        let x = NaN
        let z = NaN
        for (const p of api.entities.world.with('player', 'transform')) {
          x = p.transform.x
          z = p.transform.z
          break
        }
        const moved = Math.hypot(x - lastX, z - lastZ) / dt
        lastX = x
        lastZ = z
        // a window or a scene: the HUD is out of the way anyway, and back when it's over
        const busy = api.ui.modalOpen.value || api.ui.cinema.value
        if (busy) calm.wake()
        const hushed = !busy && calm.step(moved > cfg.walkSpeed, dt)
        if (api.ui.hush.value !== hushed) api.ui.hush.value = hushed
      },
    })

    // the dock's ends: turn the camera, take a picture
    const press = (action: string) => {
      api.input.hold(action, true)
      api.input.hold(action, false)
    }
    api.ui.slot(
      'hud.dock',
      () => (
        <>
          <ui.DockButton
            title={`Повернуть камеру влево (${api.input.keyLabel('camera:rotateLeft')})`}
            extra
            place="turnl"
            onClick={() => press('camera:rotateLeft')}
          >
            <ui.Glyph name="turn-left" />
          </ui.DockButton>
          <ui.DockButton
            title={`Повернуть камеру вправо (${api.input.keyLabel('camera:rotateRight')})`}
            extra
            place="turnr"
            onClick={() => press('camera:rotateRight')}
          >
            <ui.Glyph name="turn-right" />
          </ui.DockButton>
        </>
      ),
      { order: 0 },
    )
    let busy = false
    const photo = async () => {
      if (busy) return
      busy = true
      try {
        const blob = await api.render.snapshot()
        if (!blob) return api.ui.toast('Снимок не получился')
        const d = new Date()
        const pad = (n: number) => String(n).padStart(2, '0')
        const name = `island-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.png`
        downloadFile(name, new Uint8Array(await blob.arrayBuffer()), 'image/png')
        api.audio.note({ wave: 'triangle', freq: 1320, duration: 0.05, gain: 0.05, attack: 0.002, bus: 'ui' })
        api.ui.toast('Снимок сохранён 📸')
      } finally {
        busy = false
      }
    }
    api.ui.slot(
      'hud.dock',
      () => (
        <ui.DockButton title="Снимок острова" extra place="photo" onClick={() => void photo()}>
          <ui.Glyph name="camera" />
        </ui.DockButton>
      ),
      { order: 20 },
    )
  },
})
