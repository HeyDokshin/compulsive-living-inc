/** The small pictures rooms are drawn with, painted once: the sky and the rain in a window, light on the floor and in the air. */
import type { Textures, Three } from './types'

export function canvasTextures(T: Three): Textures {
  const make = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true) => {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    draw(c.getContext('2d')!)
    const t = new T.CanvasTexture(c)
    if (srgb) t.colorSpace = T.SRGBColorSpace
    return t
  }
  // the sky through a window: lighter towards the horizon, a few soft clouds, a pale sheen on the glass
  const sky = make(128, 128, (g) => {
    const grad = g.createLinearGradient(0, 0, 0, 128)
    grad.addColorStop(0, '#d8d8d8')
    grad.addColorStop(1, '#ffffff')
    g.fillStyle = grad
    g.fillRect(0, 0, 128, 128)
    g.fillStyle = 'rgba(255,255,255,0.85)'
    for (const [x, y, r] of [
      [30, 70, 14],
      [44, 64, 18],
      [60, 72, 12],
      [96, 40, 10],
      [108, 36, 13],
    ] as const) {
      g.beginPath()
      g.arc(x, y, r, 0, Math.PI * 2)
      g.fill()
    }
    g.fillStyle = 'rgba(255,255,255,0.35)'
    g.beginPath()
    g.moveTo(10, 128)
    g.lineTo(48, 0)
    g.lineTo(66, 0)
    g.lineTo(28, 128)
    g.fill()
  })
  const stars = make(128, 128, (g) => {
    g.fillStyle = '#000'
    g.fillRect(0, 0, 128, 128)
    let s = 7
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < 40; i++) {
      const x = rnd() * 128
      const y = rnd() * 110
      const r = 0.6 + rnd() * 1.2
      g.fillStyle = `rgba(255,248,220,${0.5 + rnd() * 0.5})`
      g.beginPath()
      g.arc(x, y, r, 0, Math.PI * 2)
      g.fill()
    }
    g.fillStyle = 'rgba(255,250,230,0.95)'
    g.beginPath()
    g.arc(94, 30, 9, 0, Math.PI * 2) // the moon
    g.fill()
  })
  // drops on the glass: a small bead each, and the thin trail it ran down
  const rainTex = make(256, 256, (g) => {
    let s = 3
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < 90; i++) {
      const x = rnd() * 256
      const y = rnd() * 250
      const len = 6 + rnd() * rnd() * 60
      const r = 1 + rnd() * 1.4
      const trail = g.createLinearGradient(0, y - len, 0, y)
      trail.addColorStop(0, 'rgba(255,255,255,0)')
      trail.addColorStop(1, 'rgba(255,255,255,0.4)')
      g.fillStyle = trail
      g.fillRect(x - r * 0.4, y - len, r * 0.8, len)
      g.fillStyle = 'rgba(255,255,255,0.8)'
      g.beginPath()
      g.ellipse(x, y, r, r * 1.3, 0, 0, Math.PI * 2)
      g.fill()
    }
  })
  rainTex.wrapS = rainTex.wrapT = T.RepeatWrapping
  const soft = (w: number, h: number, sharp: number) =>
    make(
      w,
      h,
      (g) => {
        const grad = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) / 2)
        // (thins out ever slower: no rim where it ends)
        for (let i = 0; i <= 12; i++) grad.addColorStop(i / 12, `rgba(255,255,255,${(1 - i / 12) ** sharp})`)
        g.fillStyle = grad
        g.fillRect(0, 0, w, h)
      },
      false,
    )
  // the pool of window light: a soft rectangle, brightest near the window (texture top)
  const pool = make(
    64,
    128,
    (g) => {
      const grad = g.createLinearGradient(0, 0, 0, 128)
      grad.addColorStop(0, 'rgba(255,255,255,0.9)')
      grad.addColorStop(1, 'rgba(255,255,255,0)')
      g.fillStyle = grad
      g.fillRect(0, 0, 64, 128)
      g.globalCompositeOperation = 'destination-in'
      const side = g.createLinearGradient(0, 0, 64, 0)
      side.addColorStop(0, 'rgba(0,0,0,0)')
      side.addColorStop(0.2, 'rgba(0,0,0,1)')
      side.addColorStop(0.8, 'rgba(0,0,0,1)')
      side.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = side
      g.fillRect(0, 0, 64, 128)
    },
    false,
  )
  // a cut across the light in the air: soft to nothing on all four sides
  const beam = make(
    64,
    64,
    (g) => {
      g.fillStyle = '#ffffff'
      g.fillRect(0, 0, 64, 64)
      g.globalCompositeOperation = 'destination-in'
      for (const [x, y] of [
        [64, 0],
        [0, 64],
      ] as const) {
        const fade = g.createLinearGradient(0, 0, x, y)
        for (let i = 0; i <= 16; i++) fade.addColorStop(i / 16, `rgba(0,0,0,${Math.sin((i / 16) * Math.PI) ** 2})`)
        g.fillStyle = fade
        g.fillRect(0, 0, 64, 64)
      }
    },
    false,
  )
  // a pool of lamplight seen from above: bright to halfway, thinning out to nothing
  const round = make(
    128,
    128,
    (g) => {
      const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64)
      for (let i = 0; i <= 8; i++) {
        const k = Math.round(255 * (1 - i / 8) ** 2 * (1 + i / 4))
        grad.addColorStop(i / 8, `rgb(${k},${k},${k})`)
      }
      g.fillStyle = grad
      g.fillRect(0, 0, 128, 128)
    },
    false,
  )
  return { round, sky, stars, rain: rainTex, pool, beam, glow: soft(64, 64, 2.2), mote: soft(16, 16, 1.2) }
}
