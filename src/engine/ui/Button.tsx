import type { ComponentChildren } from 'preact'
import { withIcons } from './Icon'

/** A button: filled with light — the step forward; `secondary` — anything else; `danger` — what can't be taken back. */
export function Button(props: {
  children: ComponentChildren
  onClick?: () => void
  secondary?: boolean
  danger?: boolean
  disabled?: boolean
  /** One of a row of tabs (`Tabs`; the one not `secondary` is open): a gamepad's LB and RB go through them. */
  tab?: boolean
  /** One of a row of choices of a setting (the one not `secondary` is the chosen one). */
  option?: boolean
}) {
  return (
    <button
      type="button"
      role={props.tab ? 'tab' : undefined}
      aria-selected={props.tab ? !props.secondary : undefined}
      aria-pressed={props.option ? !props.secondary : undefined}
      class={`cl-btn${props.secondary ? ' secondary' : ''}${props.danger ? ' danger' : ''}${props.tab || props.option ? ' cl-pick' : ''}`}
      disabled={props.disabled}
      onClick={props.onClick}
    >
      {withIcons(props.children)}
    </button>
  )
}
