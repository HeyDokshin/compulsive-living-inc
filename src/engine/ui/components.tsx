/** Small UI building blocks shared by all plugins (exported from '@sdk' as `ui`). */
import type { ComponentChildren } from 'preact'
import { useGlass } from './glass'
import { useEffect, useRef, useState } from 'preact/hooks'
import { uiPrefs } from './prefs'

export function Pill({ children, title }: { children: ComponentChildren; title?: string }) {
  return (
    <div class="cl-pill" title={title}>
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

/** Keyboard/gamepad key cap. */
export function Key({ children }: { children: ComponentChildren }) {
  return <span class="cl-key">{children}</span>
}

export function Button(props: {
  children: ComponentChildren
  onClick?: () => void
  secondary?: boolean
  disabled?: boolean
  /** One of a row of tabs (the one not `secondary` is open): a gamepad's LB and RB go through them. */
  tab?: boolean
}) {
  return (
    <button
      type="button"
      role={props.tab ? 'tab' : undefined}
      aria-selected={props.tab ? !props.secondary : undefined}
      class={`cl-btn${props.secondary ? ' secondary' : ''}`}
      disabled={props.disabled}
      onClick={props.onClick}
    >
      {props.children}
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

export function ItemSlot(props: {
  icon?: Promise<string> | string
  count?: number
  title?: string
  selected?: boolean
  equipped?: boolean
  onClick?: () => void
  onContextMenu?: () => void
}) {
  const cls = ['cl-slotbox', props.selected && 'selected', props.equipped && 'equipped'].filter(Boolean).join(' ')
  return (
    <div
      class={cls}
      tabIndex={0}
      role="button"
      title={props.title}
      onClick={props.onClick}
      onContextMenu={(e) => {
        if (props.onContextMenu) {
          e.preventDefault()
          props.onContextMenu()
        }
      }}
    >
      {props.icon && <AsyncIcon src={props.icon} />}
      {props.count !== undefined && props.count > 1 && <span class="cl-count">{props.count}</span>}
    </div>
  )
}

export function Grid({ columns, children }: { columns: number; children: ComponentChildren }) {
  return (
    // as many columns as fit, up to `columns`
    <div class="cl-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, 64px)', width: `${columns * 72 - 8}px`, maxWidth: '100%' }}>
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
  useEffect(() => {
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
  }, [text])
  const typing = !skipped && shown < text.length
  const skip = () => {
    window.clearInterval(timerRef.current) // the voice stops too
    setSkipped(true)
    props.onTyping?.(false)
  }
  return (
    <div class="cl-dialogue-wrap">
      <div class="cl-dialogue" data-typing={typing || undefined} onClick={skip} style={{ cursor: typing ? 'pointer' : 'default' }}>
        <div class="cl-dialogue-speaker">{props.speaker}</div>
        {typing ? text.slice(0, shown) : text}
        {typing && <span style={{ opacity: 0.4 }}>▍</span>}
      </div>
      {!typing && props.children}
    </div>
  )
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

/** Line drawings for HUD buttons (24 × 24, drawn with the text colour). */
const GLYPHS = {
  /** A round arrow turning to the left (the camera turns). */
  'turn-left': '<path d="M5.2 13.4a7.2 7.2 0 1 0 2.4-6.9"/><path d="M4.4 3.8v4.6h4.6"/>',
  'turn-right': '<path d="M18.8 13.4a7.2 7.2 0 1 1-2.4-6.9"/><path d="M19.6 3.8v4.6H15"/>',
  /** A little camera with a spark: take a picture. */
  camera:
    '<path d="M3.5 9.2a2.4 2.4 0 0 1 2.4-2.4h1.7l1.3-2h5.2l1.3 2h1.7a2.4 2.4 0 0 1 2.4 2.4v7.4a2.4 2.4 0 0 1-2.4 2.4H5.9a2.4 2.4 0 0 1-2.4-2.4z"/><circle cx="11.5" cy="12.8" r="3.1"/><path d="M20.5 2.6v3.6M18.7 4.4h3.6"/>',
  /** Four soft squares: everything in the pockets. */
  grid: '<rect x="4" y="4" width="6.6" height="6.6" rx="2"/><rect x="13.4" y="4" width="6.6" height="6.6" rx="2"/><rect x="4" y="13.4" width="6.6" height="6.6" rx="2"/><rect x="13.4" y="13.4" width="6.6" height="6.6" rx="2"/>',
  /** An open hand: nothing held. */
  hand: '<path d="M8 12.5V6.2a1.5 1.5 0 0 1 3 0v5.3M11 11V4.7a1.5 1.5 0 0 1 3 0V11M14 11.2V6.2a1.5 1.5 0 0 1 3 0v7.3a6.5 6.5 0 0 1-6.5 6.5h-.6a6 6 0 0 1-4.6-2.2l-2.6-3.3a1.5 1.5 0 0 1 2.3-1.9L8 15"/>',
} as const
export type GlyphName = keyof typeof GLYPHS

export function Glyph({ name, size = 24 }: { name: GlyphName; size?: number }) {
  return (
    <svg
      class="cl-glyph"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: GLYPHS[name] }}
    />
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
      onClick={props.onClick}
    >
      {props.children}
    </button>
  )
}

/** A few ways to use one thing, side by side in a glass pill: the one chosen is lit. `hint`: the key that goes round them. */
export function Modes(props: { items: ReadonlyArray<{ id: string; label: string }>; value: string; onPick: (id: string) => void; hint?: string }) {
  const glass = useGlass()
  return (
    <div class="cl-modes cl-lg" ref={glass} role="group">
      {props.items.map((m) => (
        <button key={m.id} type="button" aria-pressed={m.id === props.value} onClick={() => props.onPick(m.id)}>
          {m.label}
        </button>
      ))}
      {props.hint ? <Key>{props.hint}</Key> : null}
    </div>
  )
}

/** Put on an element as its `ref`: liquid glass, drawn by the renderer, under it (see engine/ui/glass). */
export { useGlass }
