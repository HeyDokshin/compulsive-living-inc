import { signal } from '@preact/signals'
import type { EngineConfig } from '../engineConfig'
import { glassMoved } from './glass'

/** Size of the whole interface: the player's number (1 = as drawn), or 'auto' — by the window. */
export type UiScale = number | 'auto'

type AutoScale = EngineConfig['ui']['autoScale']

/** How large the interface is in a window of this size (CSS px). */
export function uiScaleFor(choice: UiScale, width: number, height: number, auto: AutoScale): number {
  // (a phone has no room for half as large again: the windows would lose their words)
  const room = Math.max(1, Math.min(width / auto.leastWidth, height / auto.leastHeight))
  if (choice !== 'auto') return Math.min(choice, Math.floor(room * 100) / 100)
  const fits = Math.min(width / auto.width, height / auto.height, auto.most)
  // whole steps down (the small addition is for 1.3 / 0.05 = 25.999…)
  return Math.max(1, Math.round(Math.floor(fits / auto.step + 1e-6) * auto.step * 100) / 100)
}

/** What the player chose. */
export const uiScale = signal<UiScale>('auto')

/** Narrower than this (in its own pixels) the tool bar has no room between the bottom corners: they stand over it (theme.ts). */
const NARROW = 1240

/** Narrower than this (in its own pixels) the answers have no room beside the talk: they stand over it (talkCss.ts). */
const BESIDE = 1080

/** Narrower than this (in its own pixels) a list's names need the room of its pictures and prices (partsCss.ts). */
const SLIM = 380

let zoomedUnits: boolean | null = null

/**
 * Does this browser count a container's units (`cqw`, `cqh`) twice in an enlarged interface? Safari does: a hundredth of
 * the container as it is seen is enlarged once more. Measured, not guessed by the browser's name: it may be mended.
 */
function countsTwice(): boolean {
  if (zoomedUnits !== null || !document.body) return zoomedUnits ?? false
  const probe = document.createElement('div')
  probe.style.cssText = 'position:fixed;visibility:hidden;zoom:2'
  probe.innerHTML = '<div style="container-type:inline-size;width:100px"><div style="width:100cqw;height:1px"></div></div>'
  document.body.append(probe)
  const box = probe.firstElementChild!
  zoomedUnits = box.firstElementChild!.getBoundingClientRect().width > box.getBoundingClientRect().width * 1.5
  probe.remove()
  return zoomedUnits
}

/** Sizes the interface for the window as it is now (`--ui-zoom`, `--ui-cq`, `data-ui-narrow`, `data-ui-over` and `data-ui-slim`, see theme.ts). */
export function fitUiScale(auto: AutoScale): void {
  const page = document.documentElement
  const zoom = uiScaleFor(uiScale.value, window.innerWidth, window.innerHeight, auto)
  page.style.setProperty('--ui-zoom', String(zoom))
  page.style.setProperty('--ui-cq', String(countsTwice() ? 1 / zoom : 1))
  page.toggleAttribute('data-ui-narrow', window.innerWidth / zoom < NARROW)
  page.toggleAttribute('data-ui-over', window.innerWidth / zoom <= BESIDE)
  page.toggleAttribute('data-ui-slim', window.innerWidth / zoom < SLIM)
  glassMoved()
}
