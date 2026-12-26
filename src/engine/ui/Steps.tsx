import type { ComponentChildren } from 'preact'
import { Icon, withIcons } from './Icon'

export interface StepOf {
  label: ComponentChildren
  /** A quieter line under it: what it takes, what it gives. */
  note?: ComponentChildren
  /** Behind already, or the one being taken now (none: still ahead). */
  state?: 'done' | 'now'
}

/** A way in a few steps, side by side: a star for each, filled when it is reached. */
export function Steps({ of, label }: { of: readonly StepOf[]; label?: string }) {
  return (
    <ol class="cl-steps" aria-label={label}>
      {of.map((s, i) => (
        <li key={i} data-state={s.state} aria-current={s.state === 'now' ? 'step' : undefined}>
          <Icon name={s.state === 'done' ? 'star' : 'starEmpty'} size={48} />
          <b>{withIcons(s.label)}</b>
          {s.note && <small>{withIcons(s.note)}</small>}
        </li>
      ))}
    </ol>
  )
}
