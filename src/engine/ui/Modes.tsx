import { useEffect, useRef } from 'preact/hooks'
import { useDrop } from './drop'
import { useGlass } from './glass'
import { Key } from './Key'

/**
 * A few of which one is chosen, side by side, a drop of light gliding to it: ways to use one thing (a glass pill on the
 * HUD), the choices of a setting (a sunk track in a window). `hint`: the key that goes round them.
 */
export function Modes(props: {
  items: ReadonlyArray<{ id: string; label: string }>
  value: string
  onPick: (id: string) => void
  hint?: string
  label?: string
}) {
  const glass = useGlass()
  const row = useRef<HTMLDivElement>(null)
  const both = useRef((el: HTMLDivElement | null) => {
    row.current = el
    glass(el)
  })
  useDrop(row, '[aria-pressed="true"]')
  // (on a narrow screen a row can go on past its edge, and the one pressed there is seen by half)
  const shown = useRef(props.value)
  useEffect(() => {
    if (shown.current === props.value) return
    shown.current = props.value
    row.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  })
  return (
    <div class="cl-modes cl-lg" ref={both.current} role="group" aria-label={props.label}>
      {props.items.map((m) => (
        <button key={m.id} type="button" aria-pressed={m.id === props.value} onClick={() => props.onPick(m.id)}>
          {m.label}
        </button>
      ))}
      {props.hint ? <Key>{props.hint}</Key> : null}
    </div>
  )
}
