/**
 * Interactive Photo Mode (Stage 19): hides the regular HUD, unlocks free orbit/tilt/zoom camera
 * controls via `IsoCamera.shot`, offers 5 live color filters (baked into the saved PNG), and
 * captures clean screenshots with a shutter flash and chime.
 */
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
      filterId.value = PHOTO_FILTERS[(at + (code === 'Pad5' ? 1 : -1) + PHOTO_FILTERS.length) % PHOTO_FILTERS.length]!.id
      syncCanvasFilter(filterId.value)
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

  api.ui.slot(
    'screen',
    () => {
      const glass = ui.useGlass()
      if (!active.value) return null
      return (
        <>
          {flash.value && (
            <div
              style={{
                position: 'fixed',
                inset: 0,
                background: 'rgba(255,255,255,0.68)',
                pointerEvents: 'none',
                zIndex: 999,
              }}
            />
          )}
          <div
            class="cl-lg"
            ref={glass}
            style={{
              position: 'fixed',
              left: '50%',
              bottom: 'max(18px, env(safe-area-inset-bottom))',
              transform: 'translateX(-50%)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              padding: '10px 14px',
              borderRadius: '20px',
              pointerEvents: 'auto',
              zIndex: 60,
              maxWidth: 'calc(100vw - 24px)',
            }}
          >
            {api.input.device.value === 'gamepad' && (
              <div style={{ textAlign: 'center', fontSize: '13px', fontWeight: 700 }}>B снять · A выйти · LB RB фильтр · X сбросить</div>
            )}
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'center' }}>
              {PHOTO_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    filterId.value = f.id
                    syncCanvasFilter(f.id)
                  }}
                  style={{
                    padding: '4px 10px',
                    borderRadius: '999px',
                    border: 0,
                    background: filterId.value === f.id ? 'var(--lg-lit)' : 'var(--lg-well)',
                    boxShadow: filterId.value === f.id ? '0 0 0 2px var(--lg-accent)' : 'var(--lg-well-edge)',
                    color: 'inherit',
                    font: '700 13px var(--ui-font)',
                    cursor: 'pointer',
                  }}
                >
                  {t(f.labelKey)}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: '6px', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap' }}>
              <button type="button" onClick={() => adjust(-18, 0, 1)} style={btnStyle} title="Повернуть влево">
                ↺
              </button>
              <button type="button" onClick={() => adjust(18, 0, 1)} style={btnStyle} title="Повернуть вправо">
                ↻
              </button>
              <button type="button" onClick={() => adjust(0, -6, 1)} style={btnStyle} title="Ниже">
                ▼
              </button>
              <button type="button" onClick={() => adjust(0, 6, 1)} style={btnStyle} title="Выше">
                ▲
              </button>
              <button type="button" onClick={() => adjust(0, 0, 1.15)} style={btnStyle} title="Ближе">
                +
              </button>
              <button type="button" onClick={() => adjust(0, 0, 1 / 1.15)} style={btnStyle} title="Дальше">
                −
              </button>
              <button type="button" onClick={resetShot} style={btnStyle} title="Сбросить камеру">
                ⟲
              </button>
              <button
                type="button"
                onClick={() => void snap()}
                style={{
                  ...btnStyle,
                  padding: '6px 14px',
                  background: 'var(--ui-accent)',
                  color: 'var(--lg-ink)',
                  fontWeight: 700,
                }}
              >
                {t('photo.snap')}
              </button>
              <button type="button" onClick={close} style={btnStyle} title="Выйти (Esc)">
                ✕
              </button>
            </div>
          </div>
        </>
      )
    },
    { order: 80 },
  )

  return { open, active }
}

const btnStyle = {
  padding: '6px 10px',
  borderRadius: '999px',
  border: 0,
  background: 'var(--lg-well)',
  boxShadow: 'var(--lg-well-edge)',
  color: 'inherit',
  font: '700 14px var(--ui-font)',
  cursor: 'pointer',
} as const
