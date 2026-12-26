/**
 * Liquid glass under HUD elements: an element registers itself (`ui.useGlass()` as its `ref`) and the
 * renderer draws a refracting lens of its shape into the 3D picture under it.
 *
 * The element itself stays transparent (its CSS glass, `::before`, is hidden while the renderer
 * draws: `data-lglass` on the UI root); its content — text, icons — sits on top as before. The shape
 * follows the element's box, corner radius and opacity (its own and its ancestors': fades, a hidden
 * HUD). A custom property `--lglass: 0` turns one off from CSS.
 *
 * Reading the page allocates, so it is read only when something may have moved (`GlassMotion`): a
 * change in the DOM of a shape, its ancestors or its slot, a resize, or a CSS transition or
 * animation running there — every frame while it runs. Every other frame packs the last measures.
 */
import { signal } from '@preact/signals'
import { useMemo } from 'preact/hooks'
import { cssRadius, GLASS_MAX, GlassMotion, packGlass, type GlassView } from '../render/glassShapes'

interface GlassEntry {
  el: HTMLElement
  /** The thick, quiet glass of a window (`fx.glass.pane`), not a drop of the HUD. */
  pane: boolean
  /** Live computed styles of the element and its ancestors up to the UI root (read for opacity). */
  chain: CSSStyleDeclaration[]
  /** The HUD slot it stands in (what changes there may move it), else the element itself. */
  slot: Element
  /** The last measures: the box on screen (CSS px, before it is turned), its corner radius, how much of it shows and its own rotation (radians, clockwise). */
  x: number
  y: number
  w: number
  h: number
  radius: number
  opacity: number
  turn: number
}

/** A transition or animation with no end heard of for this long (ms) is taken as gone. */
const STALE_MS = 3000

const entries: GlassEntry[] = []
const motion = new GlassMotion()
const watched = new WeakSet<Element>()
let resizes: ResizeObserver | null = null

/** The renderer is drawing the glass (the CSS stand-in steps aside). */
export const liquidGlass = signal(false)

/** What of the glass CSS draws, around the lens or instead of it (`fx.glass` in the engine config). */
export interface GlassLook {
  tint: string
  floor: number
  shadow: number
  frost: number
  pane: { frost: number; floor: number }
}

/** The same look as CSS custom properties for the UI's root. */
export const glassVars = (g: GlassLook): Record<string, string> => ({
  // without the lens the film does the milk's work alone: over black it is as bright as the glass's floor
  '--lg-film': `color-mix(in srgb, ${g.tint} ${Math.round(g.floor * 100)}%, transparent)`,
  '--lg-shadow': `rgba(28, 44, 74, ${g.shadow})`,
  // (the lens blurs wider than its number says; a backdrop blur does not)
  '--lg-frost': `${g.frost * 2}px`,
  // (nothing seen through it: paper a shade darker than what is chosen on it)
  '--lg-pane-film':
    g.pane.floor < 1 ? `color-mix(in srgb, ${g.tint} ${Math.round(g.pane.floor * 100)}%, transparent)` : `color-mix(in srgb, ${g.tint} 83%, #8d8076)`,
  '--lg-pane-frost': `${g.pane.frost}px`,
})

export const glassLook = signal<Record<string, string>>({})

/**
 * Can a change of `target` move or fade a shape? Only if it is the shape, holds it (the HUD, its
 * slot) or shares its slot (a neighbour that grows pushes it aside). Things elsewhere — a marker
 * following a character every frame, a window — leave the shapes where they are.
 */
function nearGlass(target: Node | EventTarget | null): boolean {
  const el = target instanceof Element ? target : target instanceof Node ? target.parentElement : null
  if (!el) return false
  for (const e of entries) if (el.contains(e.el) || e.slot.contains(el)) return true
  return false
}

const onMutations = (records: MutationRecord[]) => {
  for (const r of records)
    if (nearGlass(r.target)) {
      motion.touch()
      return
    }
}

const onStart = (ev: TransitionEvent | AnimationEvent) => {
  if (ev.pseudoElement || !nearGlass(ev.target)) return
  // an endless animation (a pulse, a drifting pattern) would keep the page read every frame
  if (ev instanceof AnimationEvent && getComputedStyle(ev.target as Element).animationIterationCount.includes('infinite')) return
  motion.start(performance.now())
}
const onEnd = (ev: TransitionEvent | AnimationEvent) => {
  if (ev.pseudoElement || !nearGlass(ev.target)) return
  motion.end(performance.now())
}
/** The shapes may be elsewhere now, though nothing in the page's own tree said so (the interface was resized). */
export const glassMoved = () => motion.touch()

/** Listens on the UI root (once): its DOM changes and the motions in it. */
function watch(root: Element): void {
  if (watched.has(root)) return
  watched.add(root)
  new MutationObserver(onMutations).observe(root, { subtree: true, childList: true, attributes: true, characterData: true })
  root.addEventListener('transitionrun', onStart as EventListener, true)
  root.addEventListener('animationstart', onStart as EventListener, true)
  for (const type of ['transitionend', 'transitioncancel', 'animationend', 'animationcancel']) root.addEventListener(type, onEnd as EventListener, true)
  window.addEventListener('resize', glassMoved)
}

/** Draws liquid glass under `el` until the returned function is called. */
export function addGlass(el: HTMLElement, pane = false): () => void {
  const chain: CSSStyleDeclaration[] = []
  let root: HTMLElement | null = null
  for (let n: HTMLElement | null = el; n; n = n.parentElement) {
    chain.push(getComputedStyle(n))
    if (n.classList.contains('cl-ui')) {
      root = n
      break
    }
  }
  const entry: GlassEntry = { el, pane, chain, slot: el.closest('.cl-slot') ?? el, x: 0, y: 0, w: 0, h: 0, radius: 0, opacity: 0, turn: 0 }
  entries.push(entry)
  el.dataset.glass = ''
  if (root) watch(root)
  resizes ??= new ResizeObserver(glassMoved)
  resizes.observe(el)
  motion.touch()
  return () => {
    const i = entries.indexOf(entry)
    if (i >= 0) entries.splice(i, 1)
    resizes?.unobserve(el)
    delete el.dataset.glass
  }
}

/** A `ref` that puts liquid glass under the element it is given (stable across renders). `pane`: a window's. */
export function useGlass(pane = false): (el: HTMLElement | null) => void {
  return useMemo(() => {
    let off: (() => void) | null = null
    return (el: HTMLElement | null) => {
      off?.()
      off = el ? addGlass(el, pane) : null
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

/** Reads every shape off the page into its entry. */
function measure(): void {
  for (const e of entries) {
    e.opacity = shown(e)
    if (e.opacity <= 0) continue
    const el = e.el
    const r = el.getBoundingClientRect()
    // the element's own rotation (a phone leaning in its corner); its ancestors' are not followed
    const m = /^matrix\(([^,]+),\s*([^,]+)/.exec(e.chain[0]!.transform)
    const turn = m ? Math.atan2(parseFloat(m[2]!), parseFloat(m[1]!)) : 0
    e.turn = turn
    const ow = el.offsetWidth
    const oh = el.offsetHeight
    // the box on screen over its layout size: CSS zoom and transforms (a press, a hover) scale it and its corners
    const across = ow * Math.abs(Math.cos(turn)) + oh * Math.abs(Math.sin(turn))
    const k = across > 0 ? r.width / across : 1
    e.w = ow * k
    e.h = oh * k
    e.x = r.left + (r.width - e.w) / 2
    e.y = r.top + (r.height - e.h) / 2
    e.radius = cssRadius(e.chain[0]!.borderTopLeftRadius, ow) * k
  }
}

/** Writes the shapes into `out` (see `packGlass`), reading the page only when due; returns how many. */
export function collectGlass(out: Float32Array, view: GlassView): number {
  if (!entries.length) return 0
  if (motion.due(performance.now(), STALE_MS)) measure()
  let n = 0
  for (let i = 0; i < entries.length && n < GLASS_MAX; i++) {
    const e = entries[i]!
    if (packGlass(out, n, e.x, e.y, e.w, e.h, e.radius, e.opacity, e.turn, view, e.pane)) n++
  }
  return n
}
