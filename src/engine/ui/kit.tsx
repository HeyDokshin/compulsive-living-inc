/** What stands in a sheet of glass: frames, rows, tiles, the thing looked at, meters, and small parts of forms. */
import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { PAD_OF } from './actions'
import { keyName } from '../input/keyNames'
import { hovering } from './hover'
import { Icon, withIcons } from './Icon'
import type { IconName } from './iconSet'

/** A part of a sheet with a thin line round it. `sunk`: a shade darker than the sheet; `flush`: what is in it fills it to the edge; `grow`: its share of the width (1). */
export function Frame({ sunk, flush, grow, children }: { sunk?: boolean; flush?: boolean; grow?: number; children: ComponentChildren }) {
  return (
    <div class="cl-frame" data-sunk={sunk || undefined} data-flush={flush || undefined} style={grow ? { flexGrow: grow } : undefined}>
      <div class="cl-frame-in">{children}</div>
    </div>
  )
}

/** Frames side by side under a `Heading` (without one they stand right in the sheet). */
export function Columns({ children }: { children: ComponentChildren }) {
  return <div class="cl-columns">{children}</div>
}

/** The chosen thing has the focus from the start and stays in sight; when it goes (sold, given away), the next one chosen has it. */
function useStart() {
  const ref = useRef<HTMLDivElement>(null)
  const last = useRef<Element | null>(null)
  useEffect(() => {
    const now = document.activeElement
    if (now && ref.current?.contains(now)) {
      last.current = now
      // (the window chose another one by itself: the focus goes along)
      const chosen = now.matches('.cl-cells, .cl-tile') && !now.getAttribute('aria-current') && ref.current.querySelector<HTMLElement>('[aria-current]')
      if (chosen) chosen.focus()
    } else if (last.current && !last.current.isConnected && (!now || now === document.body)) {
      last.current = ref.current?.querySelector<HTMLElement>('[aria-current]') ?? null
      ;(last.current as HTMLElement | null)?.focus({ preventScroll: true })
    }
  })
  useEffect(() => {
    const chosen = ref.current?.querySelector<HTMLElement>('[aria-current]')
    chosen?.focus({ preventScroll: true })
    chosen?.scrollIntoView({ block: 'nearest' })
  }, [])
  return ref
}

/** Rows one under another, scrolled, with `<h3>` between them where a new part begins. */
export function List({ label, children }: { label: string; children: ComponentChildren }) {
  return (
    <div class="cl-list cl-fades" ref={useStart()} role="list" aria-label={label}>
      {children}
    </div>
  )
}

/** Big pictures with their names, as many across as fit, two at the least (`width`: the least of one, px; `columns`: never more). Arrows and the stick go all four ways. */
export function Tiles({ label, width = 150, columns, children }: { label: string; width?: number; columns?: number; children: ComponentChildren }) {
  const least = columns ? `max(${width}px, calc((100% - ${(columns - 1) * 10}px) / ${columns}))` : `${width}px`
  return (
    <div
      class="cl-tiles cl-fades"
      ref={useStart()}
      role="list"
      aria-label={label}
      style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(calc(50% - 5px), ${least}), 1fr))` }}
    >
      {children}
    </div>
  )
}

/** Which of the things is chosen (the first to begin with). When it goes — given away, taken — the one that comes in its place is. */
export function useChosen<T extends { id: string }>(things: readonly T[], start?: string): [chosen: T | undefined, choose: (id: string) => void] {
  const [id, setId] = useState(start)
  const at = useRef(0)
  let i = things.findIndex((x) => x.id === id)
  if (i < 0) i = Math.min(at.current, things.length - 1)
  at.current = Math.max(0, i)
  const chosen = things[i]
  useEffect(() => {
    if (chosen && chosen.id !== id) setId(chosen.id)
  }, [chosen?.id])
  return [chosen, setId]
}

interface Choosable {
  chosen: boolean
  dim?: boolean
  onChoose: () => void
  onUse?: () => void
}

/** A mouse that slows down over a thing or the focus on it chooses it, a press uses it (a finger's first press only chooses). */
function useChoosing({ chosen, dim, onChoose, onUse }: Choosable) {
  const was = useRef(true)
  return {
    type: 'button' as const,
    'aria-current': chosen || undefined,
    'data-dim': dim || undefined,
    onFocus: () => !chosen && onChoose(),
    ...hovering((el) => el.focus({ preventScroll: true })),
    onPointerDown: (e: PointerEvent) => void (was.current = chosen || e.pointerType === 'mouse'),
    onClick: () => {
      if (was.current) onUse?.()
      was.current = true
    },
  }
}

/** The button that uses the chosen thing, drawn on it (a gamepad's or the keyboard's; none for fingers). */
export function Go({ on }: { on: boolean }) {
  if (!on) return null
  return (
    <span class="cl-go" aria-hidden="true">
      <b class="pad">{keyName(PAD_OF.go)}</b>
      <b class="key">↵</b>
    </span>
  )
}

export interface RowProps extends Choosable {
  /** A picture 44 px wide (`ui.AsyncIcon`), or one of ours (`ui.Icon`, 26–30 px). */
  icon: ComponentChildren
  name: ComponentChildren
  /** A quieter line under the name. */
  note?: ComponentChildren
  /** At the end of the name's cell (a heart, a tick). */
  mark?: ComponentChildren
  /** Cells of their own at the end: `<span class="num">` for a number, `<span class="coin">` for a picture. */
  end?: ComponentChildren
  /** How far along it is (0…1): a line under the name… */
  value?: number
  /** …and the same in words, at its end ("1/6"). */
  count?: ComponentChildren
}

/** A row of a list in cells of its own: a picture, a name, and at the end whatever is counted. The chosen one is filled with light and rounder than the rest. */
export function Row(props: RowProps) {
  const go = <Go on={props.chosen && !!props.onUse} />
  const tall = props.value !== undefined
  return (
    <button class="cl-cells" data-tall={tall || undefined} {...useChoosing(props)}>
      <span class="cl-cells-icon">{props.icon}</span>
      <span class="cl-cells-name">
        {tall ? (
          <>
            <span class="cl-cells-top">
              <span>{withIcons(props.name)}</span>
              {props.mark}
              {go}
            </span>
            <Meter value={props.value!} />
            <span class="cl-cells-foot">
              <small>{withIcons(props.note)}</small>
              <small>{props.count}</small>
            </span>
          </>
        ) : (
          <>
            <span>
              {withIcons(props.name)}
              {props.note && <small>{withIcons(props.note)}</small>}
            </span>
            {props.mark}
            {props.count !== undefined && <small>{props.count}</small>}
            {!props.end && go}
          </>
        )}
      </span>
      {props.end && (
        <span class="cl-cells-end">
          {!tall && go}
          {props.end}
        </span>
      )}
    </button>
  )
}

/** A thing of a grid: its picture large, its name under it. `mark`: in its corner (a tick, a count). */
export function Tile(props: Omit<RowProps, 'end'>) {
  return (
    <button class="cl-tile" {...useChoosing(props)}>
      <span class="cl-tile-icon">{props.icon}</span>
      <span class="cl-tile-name">{withIcons(props.name)}</span>
      {props.note && <small>{withIcons(props.note)}</small>}
      {props.value !== undefined && <Meter value={props.value} />}
      {props.count !== undefined && <small>{props.count}</small>}
      {props.mark && <span class="cl-tile-mark">{props.mark}</span>}
      <Go on={props.chosen && !!props.onUse} />
    </button>
  )
}

/** The chosen thing, large: its picture, its name, what is said of it. `children`: whatever else there is to it. Stands in a sunk `Frame`. `beside`: low, its words beside the picture (at the top of a narrow window). */
export function Look(props: { picture: ComponentChildren; name: string; text?: ComponentChildren; beside?: boolean; children?: ComponentChildren }) {
  const { picture, name, text, children } = props
  return (
    <div class="cl-look" data-beside={props.beside || undefined}>
      <div class="cl-look-thing" key={name}>
        {picture}
      </div>
      <h2>{withIcons(name)}</h2>
      {text && <p>{withIcons(text)}</p>}
      {children && <div class="cl-look-more">{children}</div>}
    </div>
  )
}

/** How far along (0…1). */
export function Meter({ value, label }: { value: number; label?: string }) {
  const share = Math.max(0, Math.min(1, value))
  return (
    <span class="cl-meter" role="progressbar" aria-label={label} aria-valuenow={Math.round(share * 100)}>
      <i style={{ width: `${share * 100}%` }} />
    </span>
  )
}

/** A small number or word that asks to be noticed (`hot`), or only says how things are. */
export function Badge({ hot, children }: { hot?: boolean; children: ComponentChildren }) {
  return (
    <span class="cl-badge" data-hot={hot || undefined}>
      {withIcons(children)}
    </span>
  )
}

/** Nothing here yet: a picture and a line about it. */
export function Empty({ icon, children }: { icon: IconName; children: ComponentChildren }) {
  return (
    <div class="cl-empty">
      <Icon name={icon} size={52} />
      <p>{children}</p>
    </div>
  )
}

/**
 * A line of a form in a sunk cell: what it is (and a quieter line about it), and its control at the end. `stack`: the
 * control under the words, as wide as the line. `group`: there are several (buttons of a choice), so its words press none.
 * `icon`: a picture before the words (44 px).
 */
export function Field(props: {
  label: string
  icon?: ComponentChildren
  hint?: ComponentChildren
  stack?: boolean
  group?: boolean
  children: ComponentChildren
}) {
  const words = (
    <>
      {props.icon && <span class="cl-field-icon">{props.icon}</span>}
      <span class="cl-field-words">
        {props.label}
        {props.hint && <small>{withIcons(props.hint)}</small>}
      </span>
    </>
  )
  if (!props.group)
    return (
      <label class="cl-field" data-stack={props.stack || undefined}>
        {words}
        {props.children}
      </label>
    )
  return (
    <div class="cl-field" data-stack={props.stack || undefined} role="group" aria-label={props.label}>
      {words}
      {props.children}
    </div>
  )
}

/** The part of a window that scrolls, its edges fading; what stands beside it (`Foot`) stays in reach. */
export function Scroll({ children }: { children: ComponentChildren }) {
  return <div class="cl-scroll cl-fades">{children}</div>
}

/** The buttons a form ends with, at the foot of its window. */
export function Foot({ children }: { children: ComponentChildren }) {
  return <div class="cl-foot">{children}</div>
}
