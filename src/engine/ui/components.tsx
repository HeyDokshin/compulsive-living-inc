/** Small UI building blocks shared by all plugins (exported from '@sdk' as `ui`). */
import type { ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { finishBackground, type Finish } from '../items/finish'
import { useGlass } from './glass'
import { withIcons } from './Icon'
import { uiPrefs } from './prefs'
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

/** An icon that may still be loading (`Promise<string>` from `api.ui.itemIcon`). */
export function AsyncIcon({ src, size = 48, alt = '' }: { src: Promise<string> | string | undefined; size?: number; alt?: string }) {
  const [url, setUrl] = useState(typeof src === 'string' ? src : '')
  useEffect(() => {
    let alive = true
    if (typeof src === 'string') setUrl(src)
    else src?.then((u) => alive && setUrl(u))
    return () => {
      alive = false
    }
  }, [src])
  return url ? <img src={url} width={size} height={size} alt={alt} /> : <span style={{ width: size, height: size }} />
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
      data-name={props.title}
      {...props.drag}
      onClick={props.onClick}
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
      onPointerEnter={(e) => e.pointerType === 'mouse' && props.onChoose?.()}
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
 * A character speaking: the text types itself out (click to show it all), `onBlip` is called for
 * every letter with its place and the whole text (pass them to `voiceBlip`), `onTyping` while it types (nod the speaker).
 * `children` — the answers — appear once the text is done.
 */
export function Dialogue(props: {
  speaker: string
  text: string
  /** Which line this is (anything of its own): another one is said even in the same words. */
  said?: unknown
  /** Seconds per character. */
  typeSpeed?: number
  onBlip?: (at: number, text: string) => void
  onTyping?: (typing: boolean) => void
  /** Each new line, as written (a leading `[joy]` tag included) — conversations show it on faces. */
  onLine?: (text: string) => void
  children?: ComponentChildren
}) {
  const { typeSpeed = 0.028 } = props
  // [mood] tags are stage directions for the speaker's face, not something to show
  const text = props.text.replace(/\[[a-z]+\]\s*/g, '').trim()
  const [shown, setShown] = useState(0)
  const [skipped, setSkipped] = useState(false)
  const timerRef = useRef(0)
  // (before the paint: what is left of the last line would show the new one whole for a frame)
  useLayoutEffect(() => {
    props.onLine?.(props.text)
    setShown(0)
    setSkipped(uiPrefs.instantText.value)
    if (uiPrefs.instantText.value) return
    props.onTyping?.(true)
    let i = 0
    const timer = (timerRef.current = window.setInterval(() => {
      i++
      setShown(i)
      if (/\p{L}/u.test(text[i - 1] ?? '')) props.onBlip?.(i - 1, text)
      if (i >= text.length) {
        window.clearInterval(timer)
        props.onTyping?.(false)
      }
    }, typeSpeed * 1000))
    return () => {
      window.clearInterval(timer)
      props.onTyping?.(false)
    }
  }, [text, props.said])
  const typing = !skipped && shown < text.length
  const glass = useGlass(true)
  const skip = () => {
    window.clearInterval(timerRef.current) // the voice stops too
    setSkipped(true)
    props.onTyping?.(false)
  }
  return (
    <div class="cl-dialogue-wrap">
      <div class="cl-dialogue" ref={glass} data-typing={typing || undefined} onClick={skip} style={{ cursor: typing ? 'pointer' : 'default' }}>
        <div class="cl-dialogue-speaker">{withIcons(props.speaker)}</div>
        {withIcons(typing ? text.slice(0, shown) : text)}
        {typing && <i class="cl-dialogue-caret" />}
      </div>
      {!typing && props.children}
    </div>
  )
}

/**
 * What a speaker says, and a way to say the next thing: `<ui.Dialogue speaker={…} {...line} />`. Each is a line of
 * its own: an answer picked again is typed and voiced again, though the words are the same.
 */
export function useLine(first: string | (() => string)): [line: { text: string; said: number }, say: (text: string) => void] {
  const [line, setLine] = useState(() => ({ text: typeof first === 'function' ? first() : first, said: 0 }))
  return [line, (text) => setLine((last) => ({ text, said: last.said + 1 }))]
}

/**
 * Answer buttons docked to the right of a `Dialogue` (out of flow so the dialogue never jumps).
 * The first one stands out as the usual one; `even` — none does (a question where that would give the answer away).
 */
export function Choices({ items, even = false }: { items: Array<[string, () => void] | false | null | undefined>; even?: boolean }) {
  const list = items.filter(Boolean) as Array<[string, () => void]>
  if (!list.length) return null
  return (
    <div class="cl-choices">
      {list.map(([label, run], i) => (
        <Button key={label} secondary={even || i > 0} onClick={run}>
          {label}
        </Button>
      ))}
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
export { FinishPicker } from './FinishPicker'
export { Key } from './Key'
export { Modes } from './Modes'
export { Tabs } from './Tabs'
export { useActions, type SheetAction } from './actions'
export { Acts, Heading } from './Sheet'
export { Press } from './Press'
export { Badge, Columns, Empty, Field, Foot, Frame, List, Look, Meter, Row, Scroll, Tile, Tiles, type RowProps } from './kit'
/** The game's own small pictures (see engine/ui/iconSet for their names). */
export { AnyIcon, Coins, Icon, Words } from './Icon'
export { drawIcon, iconFor, type IconName } from './iconSet'
