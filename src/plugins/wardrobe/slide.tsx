/** Something of the character that is more or less: a slider, and they change as it goes. */
import { t, useState } from '@sdk'
import type { Pending } from './desk'
import { usePaced } from './paced'

/** They are changed this often at most (ms). */
const PACE = 100
/** (ms: longer than a held key or stick waits before it repeats) */
const STILL = 600

export function Slide(props: {
  name: string
  value: number
  least: number
  most: number
  step: number
  /** What takes long to work out is changed more seldom. */
  pace?: number
  pending: Pending
  /** `go`: changes with the same one are of one go. */
  onChange: (value: number, go: string) => void
}) {
  const { name, value, least, most, step, pace = PACE, pending, onChange } = props
  const [now, setNow] = useState(value)
  const paced = usePaced({ value, pace, still: STILL, pending, onTell: onChange, onElse: setNow })
  return (
    <label>
      <span>{t(name)}</span>
      <input
        type="range"
        min={least}
        max={most}
        step={step}
        value={now}
        aria-label={t(name)}
        onInput={(e) => {
          const to = Number(e.currentTarget.value)
          setNow(to)
          paced.move(to)
        }}
        onChange={paced.rest}
      />
    </label>
  )
}
