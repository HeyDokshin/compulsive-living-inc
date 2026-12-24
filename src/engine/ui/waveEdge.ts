/**
 * A panel's living edge: one soft wave that runs round the whole outline — along the sides and
 * through the rounded corners without a seam — instead of four strips meeting at the corners.
 *
 * The outline is a `clip-path: polygon(...)` in percentages and pixels, so it fits any size; a few
 * phases of it are handed to the browser as keyframes and it tweens between them itself (nothing
 * runs per frame here).
 */

const TAU = Math.PI * 2
/** Polygon points to a wave along a side, and round a corner. */
export const PER_WAVE = 14
export const PER_CORNER = 8
/** A corner holds a quarter of a wave: the four of them add one whole wave to the loop, so it closes. */
const CORNER_WAVES = 0.25
/** In the corners the wave is this much shallower: the round stays round. */
const CORNER_CALM = 0.55

const px = (v: number) => `${Math.round(v * 100) / 100}px`
/** `t` of the way along a side whose ends stand `r` in from the corners. */
const along = (t: number, r: number) => `calc(${Math.round(t * 1e4) / 100}% + ${px(r - 2 * r * t)})`
const far = (v: number) => `calc(100% - ${px(v)})`

/**
 * The outline at `frames` evenly spaced phases of the wave (the last runs into the first).
 * `nx`, `ny` — whole waves along the top and the side; `r` — corner radius, `amp` — how deep the wave cuts in, px.
 */
export function wavePolygons(nx: number, ny: number, r: number, amp: number, frames = 12): string[] {
  const out: string[] = []
  for (let f = 0; f < frames; f++) {
    const phase = (f / frames) * TAU
    // two waves, the smaller twice as fine and running the other way: the edge breathes rather than scrolls
    const depth = (u: number, calm: number) => amp * calm * (0.5 + 0.36 * Math.sin(u * TAU - phase) + 0.14 * Math.sin(u * 2 * TAU + phase + 1.1))
    const pts: string[] = []
    let u0 = 0
    const side = (n: number, at: (t: number, d: number) => string) => {
      const steps = n * PER_WAVE
      for (let i = 0; i < steps; i++) pts.push(at(i / steps, depth(u0 + (i / steps) * n, 1)))
      u0 += n
    }
    const corner = (from: number, at: (cos: number, sin: number, rr: number) => string) => {
      for (let i = 0; i < PER_CORNER; i++) {
        const k = i / PER_CORNER
        const a = ((from + k * 90) * Math.PI) / 180
        const d = depth(u0 + k * CORNER_WAVES, 1 - CORNER_CALM * Math.sin(k * Math.PI))
        pts.push(at(Math.cos(a), Math.sin(a), r - d))
      }
      u0 += CORNER_WAVES
    }
    side(nx, (t, d) => `${along(t, r)} ${px(d)}`)
    corner(-90, (c, s, rr) => `${far(r - rr * c)} ${px(r + rr * s)}`)
    side(ny, (t, d) => `${far(d)} ${along(t, r)}`)
    corner(0, (c, s, rr) => `${far(r - rr * c)} ${far(r - rr * s)}`)
    side(nx, (t, d) => `${along(1 - t, r)} ${far(d)}`)
    corner(90, (c, s, rr) => `${px(r + rr * c)} ${far(r - rr * s)}`)
    side(ny, (t, d) => `${px(d)} ${along(1 - t, r)}`)
    corner(180, (c, s, rr) => `${px(r + rr * c)} ${px(r + rr * s)}`)
    out.push(`polygon(${pts.join(', ')})`)
  }
  return out
}

/** How many whole waves fit a side this long. */
export function wavesAlong(length: number, wave: number): number {
  return Math.max(1, Math.round(length / wave))
}

interface Live {
  key: string
  anim: Animation | null
}
const live = new WeakMap<Element, Live>()
let watcher: ResizeObserver | undefined

function fit(el: HTMLElement): void {
  const was = live.get(el)
  if (!el.isConnected) {
    was?.anim?.cancel()
    live.delete(el)
    watcher?.unobserve(el)
    return
  }
  const style = getComputedStyle(el)
  const num = (name: string, or: number) => {
    const v = parseFloat(style.getPropertyValue(name))
    return Number.isFinite(v) ? v : or
  }
  const r = parseFloat(style.borderTopLeftRadius) || 24
  const wave = num('--cl-wave', 150)
  const nx = wavesAlong(el.offsetWidth - 2 * r, wave)
  const ny = wavesAlong(el.offsetHeight - 2 * r, wave)
  const key = `${nx}:${ny}:${r}`
  if (was?.key === key) return
  was?.anim?.cancel()
  const frames = wavePolygons(nx, ny, r, num('--cl-wave-amp', 5))
  // the still outline (also what shows where the browser cannot tween it, or motion is unwelcome)
  el.style.setProperty('--cl-wave-clip', frames[0]!)
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  let anim: Animation | null = null
  if (!still && typeof el.animate === 'function') {
    try {
      anim = el.animate({ clipPath: [...frames, frames[0]!] }, { duration: num('--cl-wave-s', 9) * 1000, iterations: Infinity, pseudoElement: '::before' })
    } catch {
      anim = null
    }
  }
  live.set(el, { key, anim })
}

/**
 * `ref={waveEdge}` on a panel whose `::before` is its background (`clip-path: var(--cl-wave-clip)`):
 * the background's edge becomes the travelling wave, refitted when the panel changes size.
 * Tuned from CSS: `--cl-wave` (wave length, px), `--cl-wave-amp` (depth, px), `--cl-wave-s` (seconds a wave takes to pass).
 */
export function waveEdge(el: HTMLElement | null): void {
  if (!el || typeof ResizeObserver === 'undefined') return
  watcher ??= new ResizeObserver((entries) => {
    for (const e of entries) fit(e.target as HTMLElement)
  })
  watcher.observe(el)
  fit(el)
}
