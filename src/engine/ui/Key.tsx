import type { ComponentChildren } from 'preact'

/** Keyboard/gamepad key cap. */
export function Key({ children }: { children: ComponentChildren }) {
  return <span class="cl-key">{children}</span>
}
