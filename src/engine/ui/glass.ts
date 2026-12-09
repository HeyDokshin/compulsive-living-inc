/**
 * Liquid glass under HUD elements: an element registers itself (`ui.useGlass()` as its `ref`) and the
 * renderer draws a refracting lens of its shape into the 3D picture under it, every frame.
 *
 * The element itself stays transparent (its CSS glass, `::before`, is hidden while the renderer
 * draws: `data-lglass` on the UI root); its content — text, icons — sits on top as before. The shape
 * follows the element's box, corner radius and opacity (its own and its ancestors': fades, a hidden
 * HUD). A custom property `--lglass: 0` turns one off from CSS.
 */
import { signal } from '@preact/signals'
import { useMemo } from 'preact/hooks'
import { cssRadius, GLASS_MAX, packGlass, type GlassView } from '../render/glassShapes'

interface GlassEntry {
  el: HTMLElement
  /** Live computed styles of the element and its ancestors up to the UI root (read for opacity). */
  chain: CSSStyleDeclaration[]
}

const entries: GlassEntry[] = []

/** The renderer is drawing the glass (the CSS stand-in steps aside). */
export const liquidGlass = signal(false)

/** Draws liquid glass under `el` until the returned function is called. */
export function addGlass(el: HTMLElement): () => void {
  const chain: CSSStyleDeclaration[] = []
  for (let n: HTMLElement | null = el; n; n = n.parentElement) {
    chain.push(getComputedStyle(n))
    if (n.classList.contains('cl-ui')) break
  }
  const entry: GlassEntry = { el, chain }
  entries.push(entry)
  el.dataset.glass = ''
  return () => {
    const i = entries.indexOf(entry)
    if (i >= 0) entries.splice(i, 1)
    delete el.dataset.glass
  }
}

/** A `ref` that puts liquid glass under the element it is given (stable across renders). */
export function useGlass(): (el: HTMLElement | null) => void {
  return useMemo(() => {
    let off: (() => void) | null = null
    return (el: HTMLElement | null) => {
      off?.()
      off = el ? addGlass(el) : null
    }
  }, [])
}

/** How much of the element shows: its opacity times its ancestors' (0 when hidden or turned off). */
function shown(e: GlassEntry): number {
  const own = e.chain[0]!
  if (own.visibility === 'hidden' || own.getPropertyValue('--lglass').trim() === '0') return 0
  let k = 1
  for (const s of e.chain) {
    k *= parseFloat(s.opacity)
    if (!(k > 0.003)) return 0
  }
  return k
}

/** Measures every registered element into `out` (see `packGlass`); returns how many shapes it wrote. */
export function collectGlass(out: Float32Array, view: GlassView): number {
  let n = 0
  for (const e of entries) {
    if (n >= GLASS_MAX) break
    const opacity = shown(e)
    if (opacity <= 0) continue
    const el = e.el
    const r = el.getBoundingClientRect()
    // the box on screen over its layout size: CSS zoom and transforms (a press, a hover) scale the corners too
    const k = el.offsetWidth > 0 ? r.width / el.offsetWidth : 1
    const radius = cssRadius(e.chain[0]!.borderTopLeftRadius, el.offsetWidth) * k
    if (packGlass(out, n, r.left, r.top, r.width, r.height, radius, opacity, view)) n++
  }
  return n
}
