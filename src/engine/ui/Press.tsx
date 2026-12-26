import type { ComponentChildren } from 'preact'
import { withIcons } from './Icon'

/**
 * A row of a menu: a press does it at once (a `Row` is chosen first and used then), and it fills with light under a
 * pointer or the focus. `lit`: the one everything leads to, or the page that is open now.
 */
export function Press(props: {
  icon: ComponentChildren
  name: ComponentChildren
  note?: ComponentChildren
  /** At its end: a badge, a picture. */
  end?: ComponentChildren
  lit?: boolean
  /** Higher than the rest: the first thing one looks for. */
  tall?: boolean
  disabled?: boolean
  onPress: () => void
}) {
  return (
    <button
      type="button"
      class="cl-cells cl-press"
      data-lit={props.lit || undefined}
      data-tall={props.tall || undefined}
      disabled={props.disabled}
      onClick={props.onPress}
    >
      <span class="cl-cells-icon">{props.icon}</span>
      <span class="cl-cells-name">
        <span>
          {withIcons(props.name)}
          {props.note && <small>{withIcons(props.note)}</small>}
        </span>
        {props.end}
      </span>
    </button>
  )
}
