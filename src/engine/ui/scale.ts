import { signal } from '@preact/signals'
import type { EngineConfig } from '../engineConfig'
import { glassMoved } from './glass'

/** Size of the whole interface: the player's number (1 = as drawn), or 'auto' — by the window. */
export type UiScale = number | 'auto'

type AutoScale = EngineConfig['ui']['autoScale']

/** How large the interface is in a window of this size (CSS px). */
export function uiScaleFor(choice: UiScale, width: number, height: number, auto: AutoScale): number {
  if (choice !== 'auto') return choice
  const fits = Math.min(width / auto.width, height / auto.height, auto.most)
  // whole steps down (the small addition is for 1.3 / 0.05 = 25.999…)
  return Math.max(1, Math.round(Math.floor(fits / auto.step + 1e-6) * auto.step * 100) / 100)
}

/** What the player chose. */
export const uiScale = signal<UiScale>('auto')

/** Narrower than this (in its own pixels) the tool bar has no room between the bottom corners: they stand over it (theme.ts). */
const NARROW = 1240

/** Sizes the interface for the window as it is now (`--ui-zoom` and `data-ui-narrow`, see theme.ts). */
export function fitUiScale(auto: AutoScale): void {
  const page = document.documentElement
  const zoom = uiScaleFor(uiScale.value, window.innerWidth, window.innerHeight, auto)
  page.style.setProperty('--ui-zoom', String(zoom))
  page.toggleAttribute('data-ui-narrow', window.innerWidth / zoom < NARROW)
  glassMoved()
}
