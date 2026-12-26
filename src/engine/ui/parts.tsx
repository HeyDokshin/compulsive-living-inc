/** More of what stands in a sheet of glass: the line it begins with, how many, what a thing takes, colours to choose from. */
import type { ComponentChildren } from 'preact'
import { useEffect, useRef } from 'preact/hooks'
import { finishBackground, type Finish } from '../items/finish'
import { formatNumber, registerStrings, t } from '../i18n/i18n'
import { Icon } from './Icon'

registerStrings('ru', { 'ui.less': 'Меньше', 'ui.more': 'Больше' })
registerStrings('en', { 'ui.less': 'Fewer', 'ui.more': 'More' })

/** The line a sheet begins with: its big words, and beside them whatever belongs to the whole of it (tabs, what is in the wallet). */
export function Head({ title, children }: { title: string; children?: ComponentChildren }) {
  return (
    <div class="cl-head">
      <h2 class="cl-heading">{title}</h2>
      {children}
    </div>
  )
}

/** A held button goes on by itself: after so long, then as often (ms). */
const HOLD = { after: 380, every: 70 }

/** How many: a number between a minus and a plus (held, they go on). */
export function Stepper({ value, min = 1, max, label, onChange }: { value: number; min?: number; max: number; label: string; onChange: (n: number) => void }) {
  const live = useRef({ value, onChange })
  live.current = { value, onChange }
  const timer = useRef(0)
  const stop = () => window.clearTimeout(timer.current)
  useEffect(() => stop, [])
  const step = (by: number) => {
    const next = Math.max(min, Math.min(max, live.current.value + by))
    if (next !== live.current.value) live.current.onChange(next)
  }
  const button = (by: -1 | 1) => (
    <button
      type="button"
      disabled={by < 0 ? value <= min : value >= max}
      aria-label={`${label}: ${t(by < 0 ? 'ui.less' : 'ui.more')}`}
      onPointerDown={() => {
        const again = () => {
          step(by)
          timer.current = window.setTimeout(again, HOLD.every)
        }
        stop()
        timer.current = window.setTimeout(again, HOLD.after)
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onClick={() => step(by)}
    >
      <Icon name={by < 0 ? 'minus' : 'plus'} size={22} />
    </button>
  )
  return (
    <span class="cl-stepper" role="group" aria-label={label}>
      {button(-1)}
      <output>{value}</output>
      {button(1)}
    </span>
  )
}

/** A thing's picture on the paint it is finished with (none: the picture alone). */
export function Thing({ finish, children }: { finish?: Finish; children: ComponentChildren }) {
  if (!finish) return <>{children}</>
  return (
    <span class="cl-painted" style={{ background: finishBackground(finish) }}>
      {children}
    </span>
  )
}

/** What something takes, side by side: `Need`s. */
export function Needs({ label, children }: { label: string; children: ComponentChildren }) {
  return (
    <div class="cl-needs" role="list" aria-label={label}>
      {children}
    </div>
  )
}

/** One of the things something takes: its picture, how many there are of how many, its name. */
export function Need({ icon, name, have, need }: { icon: ComponentChildren; name: string; have: number; need: number }) {
  const enough = have >= need
  return (
    <span class="cl-need" role="listitem" data-short={!enough || undefined}>
      <span class="cl-need-icon">{icon}</span>
      <b>
        {formatNumber(Math.min(have, need))}/{formatNumber(need)}
        {enough && <Icon name="check" size={13} />}
      </b>
      <small>{name}</small>
    </span>
  )
}

/** Colours, finishes, patterns to choose from: `Swatch`es, under what they are for. */
export function Swatches({ label, children }: { label?: ComponentChildren; children: ComponentChildren }) {
  return (
    <div class="cl-choice">
      {label && <small>{label}</small>}
      <div class="cl-swatches">{children}</div>
    </div>
  )
}

/** One of them. `paint`: any CSS background. */
export function Swatch({ paint, name, chosen, onPick }: { paint: string; name: string; chosen: boolean; onPick: () => void }) {
  return <button type="button" class="cl-swatch" title={name} aria-label={name} aria-pressed={chosen} style={{ background: paint }} onClick={onPick} />
}
