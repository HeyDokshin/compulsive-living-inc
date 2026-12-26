import type { ComponentChildren } from 'preact'
import { AnyIcon, withIcons } from './Icon'
import { Meter } from './kit'

/** How far a whole thing has come: its name and the count on one line, the meter under them, and a quieter line. Stands in a `Frame` over or under a list. */
export function Progress({ name, count, value, note }: { name: string; count: ComponentChildren; value: number; note?: ComponentChildren }) {
  return (
    <div class="cl-progress">
      <b>{withIcons(name)}</b>
      <b>{count}</b>
      <Meter value={value} label={name} />
      {note && <small>{withIcons(note)}</small>}
    </div>
  )
}

/** A line with a picture at its beginning: what one should know here. `alert`: it is in the way of something (read aloud at once). */
export function Note({ icon, alert, children }: { icon: string; alert?: boolean; children: ComponentChildren }) {
  return (
    <p class="cl-aside" role={alert ? 'alert' : undefined}>
      <AnyIcon value={icon} size={26} />
      <span>{withIcons(children)}</span>
    </p>
  )
}
