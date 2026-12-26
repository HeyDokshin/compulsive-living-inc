import type { ComponentChildren } from 'preact'
import { withIcons } from './Icon'

/** Keyboard/gamepad key cap (with a finger: a tap). */
export function Key({ children }: { children: ComponentChildren }) {
  return <span class="cl-key">{withIcons(children)}</span>
}
