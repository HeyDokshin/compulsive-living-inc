/** Small UI building blocks shared by all plugins (exported from '@sdk' as `ui`). */
import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { finishBackground, type Finish } from '../items/finish'
import { useGlass } from './glass'
import { AsyncIcon } from './AsyncIcon'
import { hovering } from './hover'
import { useSlotDrag, type SlotDragProps } from './slotDrag'

/** A small pill of the HUD, of the same glass as the rest of it. */
export function Pill({ children, title }: { children: ComponentChildren; title?: string }) {
  const glass = useGlass()
  return (
    <div class="cl-pill cl-lg" ref={glass} title={title}>
      {children}
    </div>
  )
}

/**
 * A quiet part of the HUD: shows for `seconds` whenever `watch` changes (and while the HUD peeks,
 * e.g. the phone is out), then fades away. Keeps the screen clear.
 */
export function Quiet({ watch, seconds = 4, children }: { watch: unknown; seconds?: number; children: ComponentChildren }) {
  const [awake, setAwake] = useState(false)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    setAwake(true)
    const t = window.setTimeout(() => setAwake(false), seconds * 1000)
    return () => window.clearTimeout(t)
  }, [watch])
  return (
    <div class="cl-quiet" data-awake={awake || undefined}>
      {children}
    </div>
  )
}

/** A cell with a thing in it. */
export function ItemSlot(props: {
  finish?: Finish
  icon?: Promise<string> | string
  count?: number
  /** Its name: shown under it while it is pointed at. */
  title?: string
  selected?: boolean
  equipped?: boolean
  onClick?: () => void
  onContextMenu?: () => void
  /** It is pointed at, or has the focus. */
  onChoose?: () => void
  /** Its thing can be dragged onto other cells: `cell(box, index, filled)` of `ui.useSlotDrag`. */
  drag?: SlotDragProps
}) {
  const cls = ['cl-slotbox', props.selected && 'selected', props.equipped && 'equipped'].filter(Boolean).join(' ')
  return (
    <div
      class={cls}
      style={props.finish ? { background: finishBackground(props.finish) } : undefined}
      tabIndex={0}
      role="button"
      aria-label={props.title}
      aria-current={(props.selected && !!props.onChoose) || undefined}
      data-name={props.title}
      {...props.drag}
      onClick={props.onClick}
      onFocus={props.onChoose}
      {...hovering(() => props.onChoose?.())}
      onContextMenu={(e) => {
        if (props.onContextMenu) {
          e.preventDefault()
          props.onContextMenu()
        }
      }}
    >
      {props.icon && <AsyncIcon src={props.icon} size={60} />}
      {props.count !== undefined && props.count > 1 && <span class="cl-count">{props.count}</span>}
    </div>
  )
}

/**
 * A large cell of the pockets: a thing's picture, how many of it. `chosen` — looked at (filled with light); `held` — the
 * one in the hands (marked); `carried` — picked to be put elsewhere without a pointer (ringed). A pointer over it or the
 * focus on it chooses it, a press uses it (a finger's first press only chooses). `onSecond`: a right click.
 */
export function Cell(props: {
  finish?: Finish
  icon?: Promise<string> | string
  count?: number
  title?: string
  chosen?: boolean
  held?: boolean
  carried?: boolean
  drag?: SlotDragProps
  onChoose?: () => void
  onClick?: () => void
  onSecond?: () => void
  onDouble?: () => void
}) {
  const was = useRef(true)
  return (
    <button
      type="button"
      class="cl-cell"
      style={props.finish ? { background: finishBackground(props.finish) } : undefined}
      aria-label={props.title}
      aria-current={props.chosen || undefined}
      aria-pressed={props.held || undefined}
      data-carried={props.carried || undefined}
      {...props.drag}
      onFocus={() => !props.chosen && props.onChoose?.()}
      {...hovering(() => props.onChoose?.())}
      onPointerDown={(e) => {
        was.current = e.pointerType === 'mouse' || !!props.chosen
        props.drag?.onPointerDown(e)
      }}
      onClick={() => {
        if (was.current) props.onClick?.()
        was.current = true
      }}
      onDblClick={props.onDouble}
      onContextMenu={(e) => {
        e.preventDefault()
        props.onSecond?.()
      }}
    >
      {props.icon && <AsyncIcon src={props.icon} size={96} />}
      {props.count !== undefined && props.count > 1 && <span class="cl-count">{props.count}</span>}
    </button>
  )
}

/** A glass pill with a few words or a number in it (what one has, under the pockets). */
export function GlassPill({ children, title }: { children: ComponentChildren; title?: string }) {
  const glass = useGlass()
  return (
    <div class="cl-gpill cl-lg" ref={glass} title={title}>
      {children}
    </div>
  )
}

export function Grid({ columns, children }: { columns: number; children: ComponentChildren }) {
  return (
    // as many columns as fit, up to `columns`
    <div class="cl-grid" style={{ '--cl-columns': columns }}>
      {children}
    </div>
  )
}

/**
 * A round HUD button (the tool bar 'hud.dock', the row 'hud.time'). `tool`: a well with an item's
 * picture, for a glass pill of its own; `small`: a glass button with an icon. `extra` buttons stay
 * out of the minimal layout; `place` names it for the phone layouts (`cl-dock-<place>`).
 */
export function DockButton(props: {
  children: ComponentChildren
  title: string
  onClick: () => void
  kind?: 'tool' | 'small'
  selected?: boolean
  extra?: boolean
  place?: string
  /** A tool that can be dragged onto other cells: `cell(box, index, filled)` of `ui.useSlotDrag`. */
  drag?: SlotDragProps
}) {
  const kind = props.kind ?? 'small'
  // a small button is a glass drop of its own; tools sit in their own glass pill
  const glass = useGlass()
  const cls = `cl-dock-btn ${kind}${kind === 'small' ? ' cl-lg' : ''}${props.extra ? ' cl-dock-extra' : ''}${props.place ? ` cl-dock-${props.place}` : ''}`
  return (
    <button
      type="button"
      ref={kind === 'small' ? glass : undefined}
      class={cls}
      title={props.title}
      aria-label={props.title}
      aria-pressed={props.selected}
      {...props.drag}
      onClick={props.onClick}
    >
      {props.children}
    </button>
  )
}

/** Put on an element as its `ref`: liquid glass, drawn by the renderer, under it (see engine/ui/glass). */
export { useGlass }
/** Things dragged between cells with a mouse or a finger (see engine/ui/slotDrag). */
export { useSlotDrag }
export type { SlotDragOptions, SlotDragProps, SlotRef } from './slotDrag'
export { Dabs, Pick, Picks } from './picks'
export { Choices, Dialogue, Under, useLine, type Answer } from './talk'
export { Hearts } from './Hearts'
export { FinishPicker } from './FinishPicker'
export { Button } from './Button'
export { Key } from './Key'
export { Modes } from './Modes'
export { Tabs } from './Tabs'
export { useActions, type SheetAction } from './actions'
export { Acts, Heading } from './Sheet'
export { Press } from './Press'
export { Badge, Columns, Empty, Field, Foot, Frame, List, Look, Meter, Row, Scroll, Tile, Tiles, useChosen, type RowProps } from './kit'
export { Need, Needs, Stepper, Swatch, Swatches, Thing } from './parts'
export { Turntable, useTurn } from './Turntable'
/** The game's own small pictures (see engine/ui/iconSet for their names). */
export { AnyIcon, Coins, Icon, Words } from './Icon'
export { AsyncIcon } from './AsyncIcon'
export { Drawing, Picture } from './Picture'
export { Sign } from './Sign'
export { Steps } from './Steps'
export { Note, Progress } from './Progress'
export { drawIcon, iconFor, type IconName } from './iconSet'
/** What is read and looked through: letters, stories, collections (see engine/ui/reading). */
export { Face, Facts, Finds, Gift, Head, Reading, Said, Side, Step, Strip, type Find } from './reading'
export { Waiting, type WaitingThing } from './waiting'
