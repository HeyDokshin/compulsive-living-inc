/**
 * Interactive Photo Mode (Stage 19): hides the regular HUD, unlocks free orbit/tilt/zoom camera
 * controls via `IsoCamera.shot`, offers 5 live color filters (baked into the saved PNG), and
 * captures clean screenshots with a shutter flash and chime.
 */
import { pageStyle } from '@shared/pageStyle'
import { downloadFile, PAD_BACK, PAD_CONFIRM, signal, t, ui, type CameraShot, type PluginApi } from '@sdk'

export interface PhotoFilter {
  id: string
  labelKey: string
  css: string
}

export const PHOTO_FILTERS: PhotoFilter[] = [
  { id: 'natural', labelKey: 'photo.filter.natural', css: 'none' },
  { id: 'golden', labelKey: 'photo.filter.golden', css: 'sepia(0.18) saturate(1.22) brightness(1.04) contrast(1.04)' },
  { id: 'pastel', labelKey: 'photo.filter.pastel', css: 'saturate(0.82) brightness(1.08) contrast(0.92)' },
  { id: 'vintage', labelKey: 'photo.filter.vintage', css: 'sepia(0.32) contrast(1.08) saturate(0.9) brightness(0.98)' },
  { id: 'crisp', labelKey: 'photo.filter.crisp', css: 'contrast(1.12) saturate(1.14) hue-rotate(-4deg)' },
]

export function clampPhotoShot(pitch: number, zoom: number): { pitch: number; zoom: number } {
  return {
    pitch: Math.max(10, Math.min(62, pitch)),
    zoom: Math.max(1.8, Math.min(9.0, zoom)),
  }
}

async function applyFilterToPng(blob: Blob, cssFilter: string): Promise<Blob> {
  if (!cssFilter || cssFilter === 'none' || typeof createImageBitmap !== 'function') return blob
  const bmp = await createImageBitmap(blob)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = bmp.width
    canvas.height = bmp.height
    const ctx = canvas.getContext('2d')
    if (!ctx) return blob
    ctx.filter = cssFilter
    ctx.drawImage(bmp, 0, 0)
    return await new Promise<Blob>((resolve) => canvas.toBlob((out) => resolve(out ?? blob), 'image/png'))
  } finally {
    bmp.close()
  }
}

export function setupPhotoMode(api: PluginApi): { open: () => void; active: { value: boolean } } {
  const active = signal(false)
  const filterId = signal('natural')
  const flash = signal(false)
  let busy = false

  const getCanvas = (): HTMLCanvasElement | null => document.querySelector('canvas')

  const syncCanvasFilter = (id: string) => {
    const canvas = getCanvas()
    if (!canvas) return
    const f = PHOTO_FILTERS.find((x) => x.id === id)
    canvas.style.filter = !active.value || !f || f.css === 'none' ? '' : f.css
  }

  let unlock: (() => void) | null = null
  let shot: CameraShot | null = null
  const open = () => {
    if (active.value) return
    shot = api.render.camera.shot(0.35, { clip: 200 }) // (nothing between the camera and the island is cut away)
    active.value = true
    unlock = api.control.hold('hud:photo', { controls: true, hideHud: true })
    syncCanvasFilter(filterId.value)
  }

  const close = () => {
    if (!active.value) return
    active.value = false
    unlock?.()
    unlock = null
    shot?.end(0.35)
    shot = null
    const canvas = getCanvas()
    if (canvas) canvas.style.filter = ''
  }

  const adjust = (dYaw: number, dPitch: number, zoomMul: number) => {
    const s = shot
    if (!active.value || !s) return
    s.yaw += dYaw
    const clamped = clampPhotoShot(s.pitch + dPitch, s.zoom * zoomMul)
    s.pitch = clamped.pitch
    s.zoom = clamped.zoom
  }

  const resetShot = () => {
    if (!active.value || !shot) return
    const cam = api.render.camera
    shot.target.copy(cam.target)
    shot.yaw = cam.targetYaw
    shot.pitch = 44
    shot.zoom = 4.6
  }

  const snap = async () => {
    if (busy) return
    busy = true
    try {
      const raw = await api.render.snapshot()
      if (!raw) return api.ui.toast(t('photo.failed'))
      const f = PHOTO_FILTERS.find((x) => x.id === filterId.value)
      const finalBlob = await applyFilterToPng(raw, f?.css ?? 'none')
      const d = new Date()
      const pad = (n: number) => String(n).padStart(2, '0')
      const name = `island-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.png`
      downloadFile(name, new Uint8Array(await finalBlob.arrayBuffer()), 'image/png')
      api.audio.note({ wave: 'triangle', freq: 1320, duration: 0.05, gain: 0.05, attack: 0.002, bus: 'ui' })
      flash.value = true
      setTimeout(() => (flash.value = false), 140)
      api.ui.toast(t('photo.saved'))
    } finally {
      busy = false
    }
  }

  // Keyboard support inside Photo Mode: arrows/WASD orbit & tilt, +/- zoom, Space/Enter snap
  const onKeyDown = (e: KeyboardEvent) => {
    // (with a modifier it is the browser's shortcut: its own zoom, a new tab)
    if (!active.value || e.metaKey || e.ctrlKey || e.altKey) return
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      e.preventDefault()
      adjust(-15, 0, 1)
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      e.preventDefault()
      adjust(15, 0, 1)
    } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
      e.preventDefault()
      adjust(0, 5, 1)
    } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
      e.preventDefault()
      adjust(0, -5, 1)
    } else if (e.code === 'Equal' || e.code === 'NumpadAdd') {
      e.preventDefault()
      adjust(0, 0, 1.12)
    } else if (e.code === 'Minus' || e.code === 'NumpadSubtract') {
      e.preventDefault()
      adjust(0, 0, 1 / 1.12)
    } else if (e.code === 'KeyR') {
      e.preventDefault()
      resetShot()
    } else if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault()
      if (!e.repeat) void snap()
    }
  }
  // Esc leaves photo mode instead of opening the menu over it
  api.ui.captureEscape(() => {
    if (!active.value) return false
    close()
    return true
  })
  // With a gamepad: either stick turns and tilts, the d-pad zooms, B takes the picture, A leaves,
  // LB and RB change the filter, X starts over; nothing else does anything meanwhile
  api.input.capturePad((code) => {
    if (!active.value) return false
    if (code === PAD_CONFIRM) void snap()
    else if (code === PAD_BACK) close()
    else if (code === 'Pad2') resetShot()
    else if (code === 'Pad4' || code === 'Pad5') {
      const at = PHOTO_FILTERS.findIndex((f) => f.id === filterId.value)
      pick(PHOTO_FILTERS[(at + (code === 'Pad5' ? 1 : -1) + PHOTO_FILTERS.length) % PHOTO_FILTERS.length]!.id)
    } else return code !== 'Pad12' && code !== 'Pad13' // (held to zoom)
    return true
  })
  const zoomIn = api.input.action('photoCloser', ['Pad12'])
  const zoomOut = api.input.action('photoFurther', ['Pad13'])
  api.systems.add({
    id: 'photo_pad',
    phase: 'frame',
    run: ({ dt }) => {
      if (!active.value) return
      const { stick, look } = api.input
      const zoom = Number(api.input.isDown(zoomIn)) - Number(api.input.isDown(zoomOut))
      const x = stick.x + look.x
      const y = stick.y + look.y
      if (x || y || zoom) adjust(x * 90 * dt, y * 40 * dt, Math.exp(zoom * dt))
    },
  })
  if (typeof window !== 'undefined') window.addEventListener('keydown', onKeyDown, true)
  api.onDispose(() => {
    if (typeof window !== 'undefined') window.removeEventListener('keydown', onKeyDown, true)
    close()
  })

  const pick = (id: string) => {
    filterId.value = id
    syncCanvasFilter(id)
  }
  const View = () => {
    useStyle()
    if (!active.value) return null
    const pad = api.input.device.value === 'gamepad'
    const turn = (name: ui.IconName, title: string, run: () => void) => (
      <ui.DockButton title={title} onClick={run}>
        <ui.Icon name={name} />
      </ui.DockButton>
    )
    return (
      <div class="cl-photo">
        {flash.value && <i class="cl-photo-flash" />}
        <i class="cl-photo-frame" aria-hidden="true" />
        <div class="cl-photo-tools">
          <ui.Modes label={t('Фильтр')} items={PHOTO_FILTERS.map((f) => ({ id: f.id, label: t(f.labelKey) }))} value={filterId.value} onPick={pick} />
          {!pad && (
            <div class="cl-photo-row">
              {turn('turnLeft', t('Повернуть камеру влево'), () => adjust(-18, 0, 1))}
              {turn('turnRight', t('Повернуть камеру вправо'), () => adjust(18, 0, 1))}
              {turn('down', t('Ниже'), () => adjust(0, -6, 1))}
              <button type="button" class="cl-photo-shutter" title={t('photo.snap')} aria-label={t('photo.snap')} onClick={() => void snap()}>
                <ui.Icon name="camera" size={38} />
              </button>
              {turn('up', t('Выше'), () => adjust(0, 6, 1))}
              {turn('minus', t('photo.further'), () => adjust(0, 0, 1 / 1.15))}
              {turn('plus', t('Ближе'), () => adjust(0, 0, 1.15))}
            </div>
          )}
          <ui.Acts
            quiet
            tabs={t('Фильтр')}
            onBack={close}
            list={[
              { button: 'go', label: t('photo.snap'), key: 'Space', run: () => void snap() },
              { button: 'x', label: t('Заново'), key: 'KeyR', run: resetShot },
            ]}
          />
        </div>
      </div>
    )
  }
  api.ui.slot('screen', View, { order: 80 })

  return { open, active }
}

const useStyle = pageStyle(`
.cl-photo { position: absolute; inset: 0; }
.cl-photo::before { content: ''; position: absolute; inset: auto 0 0; height: 90px; background: linear-gradient(0deg, rgba(20, 24, 34, .58), rgba(20, 24, 34, 0)); }
/* the frame of the picture: a thin line, as round everything of glass */
.cl-photo-frame { position: absolute; inset: 18px; border: 1.5px solid var(--sh-line); border-radius: 46px; opacity: .8; }
.cl-photo-flash { position: absolute; inset: 0; background: rgba(255, 255, 255, .7); }
.cl-photo-tools { position: absolute; inset: auto 0 max(32px, env(safe-area-inset-bottom)); display: flex; flex-direction: column; align-items: center; gap: 22px; }
.cl-photo-row { display: flex; align-items: center; gap: 18px; }
.cl-photo-row .cl-dock-btn.small { width: 48px; height: 48px; }
.cl-photo-shutter { display: grid; place-items: center; width: 84px; height: 84px; margin: 0 8px; border: 0; border-radius: 50%; background: var(--sh-lit); color: var(--sh-ink); cursor: pointer; pointer-events: auto;
  outline: 2px solid var(--sh-line); outline-offset: 6px; box-shadow: 0 10px 26px rgba(20, 24, 34, .3); transition: transform var(--sh-morph); }
.cl-photo-shutter:hover { transform: scale(1.06); }
.cl-photo-shutter:active { transform: scale(.9); }
@media (max-width: 560px) {
  .cl-photo-frame { inset: max(12px, env(safe-area-inset-top)) 12px max(12px, env(safe-area-inset-bottom)); border-radius: 34px; }
  .cl-photo .cl-modes { flex-wrap: wrap; justify-content: center; max-width: calc(100% - 40px); border-radius: 28px; }
  .cl-photo-row { gap: 6px; }
  .cl-photo-row .cl-dock-btn.small { width: 38px; height: 38px; }
  .cl-photo-shutter { width: 72px; height: 72px; margin: 0 4px; }
}
@media (max-height: 540px) {
  .cl-photo-frame { inset: 10px; border-radius: 34px; }
  .cl-photo-tools { right: 210px; bottom: 18px; gap: 10px; }
  /* a phone on its side: the shutter under the right thumb, the way to turn each way around it */
  .cl-photo-row { position: fixed; right: max(24px, env(safe-area-inset-right)); top: 50%; transform: translateY(-50%); display: grid; grid-template-columns: repeat(3, auto); justify-items: center; gap: 10px;
    grid-template-areas: 'l u r' 's s s' 'm d p'; }
  .cl-photo-row > :nth-child(1) { grid-area: l; }
  .cl-photo-row > :nth-child(2) { grid-area: r; }
  .cl-photo-row > :nth-child(3) { grid-area: d; }
  .cl-photo-row > :nth-child(4) { grid-area: s; }
  .cl-photo-row > :nth-child(5) { grid-area: u; }
  .cl-photo-row > :nth-child(6) { grid-area: m; }
  .cl-photo-row > :nth-child(7) { grid-area: p; }
}
.cl-ui[data-device='touch'] .cl-photo .cl-act[data-of='go'] { display: none; }
@media (prefers-reduced-motion: reduce) { .cl-photo-shutter { transition-duration: .01ms; } .cl-photo-flash { display: none; } }
`)
