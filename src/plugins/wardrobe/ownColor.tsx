/** A colour of one's own: the dab that opens it, and three sliders. */
import { t, ui, useEffect, useRef, useState } from '@sdk'
import { hexOf, hslOf, type Hsl } from './hsl'

/** The character is dyed anew this often at most while a slider is dragged (ms). */
const PACE = 100
/** (neither quite black nor quite white: the folds painted in the cloth would be lost) */
const BARS = [
  { id: 'h', name: 'Тон', min: 0, max: 355, step: 5 },
  { id: 's', name: 'Насыщенность', min: 0, max: 100, step: 4 },
  { id: 'l', name: 'Светлота', min: 8, max: 96, step: 4 },
] as const

/** What a slider goes through, with the others where they are. */
const rangeOf = (id: keyof Hsl, { h, s, l }: Hsl): string => {
  const at = (color: Partial<Hsl>) => hexOf({ h, s, l, ...color })
  const stops =
    id === 'h'
      ? [0, 60, 120, 180, 240, 300, 360].map((hue) => at({ h: hue, s: 78, l: 62 }))
      : id === 's'
        ? [at({ s: 0 }), at({ s: 100 })]
        : [8, 50, 96].map((n) => at({ l: n }))
  return `linear-gradient(90deg, ${stops.join(', ')})`
}

/** `of`: the dabs or the swatches it stands among. */
export function OwnDab({ of, open, onPress }: { of: 'dab' | 'swatch'; open: boolean; onPress: () => void }) {
  const name = t('Свой цвет')
  return (
    <button type="button" class={`cl-${of} cl-own-dab`} title={name} aria-label={name} aria-expanded={open} onClick={onPress}>
      <ui.Icon name="plus" size={20} />
    </button>
  )
}

export function OwnColor({ value, onChange, onMixed }: { value: string; onChange: (color: string) => void; onMixed: (color: string) => void }) {
  const [hsl, setHsl] = useState(() => hslOf(value))
  const box = useRef<HTMLDivElement>(null)
  // (under many colours it opens out of sight on a small screen)
  useEffect(() => box.current?.scrollIntoView?.({ block: 'nearest' }), [])
  const live = useRef({ onChange, onMixed })
  live.current = { onChange, onMixed }
  /** The colour told last, whether it was mixed here, and the one on its way. */
  const told = useRef(value.toLowerCase())
  const mixed = useRef(false)
  const next = useRef<string | null>(null)
  const timer = useRef(0)
  const tell = () => {
    timer.current = 0
    if (next.current === null) return
    told.current = next.current
    next.current = null
    mixed.current = true
    timer.current = window.setTimeout(tell, PACE)
    live.current.onChange(told.current)
  }
  const stop = () => {
    window.clearTimeout(timer.current)
    timer.current = 0
  }
  // (another colour came from elsewhere: a sample pressed, a step taken back)
  useEffect(() => {
    if (value.toLowerCase() === told.current) return
    stop()
    if (mixed.current) live.current.onMixed(next.current ?? told.current)
    next.current = null
    mixed.current = false
    told.current = value.toLowerCase()
    setHsl(hslOf(value))
  }, [value])
  useEffect(
    () => () => {
      stop()
      if (next.current !== null) live.current.onChange((told.current = next.current))
      if (mixed.current || next.current !== null) live.current.onMixed(told.current)
    },
    [],
  )
  const move = (id: keyof Hsl, n: number) => {
    const now = { ...hsl, [id]: n }
    setHsl(now)
    next.current = hexOf(now)
    if (!timer.current) tell()
  }
  return (
    <div class="cl-own" ref={box} role="group" aria-label={t('Свой цвет')}>
      {BARS.map((bar) => (
        <label key={bar.id}>
          <span>{t(bar.name)}</span>
          <input
            type="range"
            min={bar.min}
            max={bar.max}
            step={bar.step}
            value={hsl[bar.id]}
            aria-label={t(bar.name)}
            style={{ background: rangeOf(bar.id, hsl) }}
            onInput={(e) => move(bar.id, Number(e.currentTarget.value))}
          />
        </label>
      ))}
    </div>
  )
}
