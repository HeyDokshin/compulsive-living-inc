/** Windows of thick glass: the sheet, what stands in it (frames, rows, meters) and what can be done, written under it. */
import type { ComponentChildren } from 'preact'
import { useEffect, useRef } from 'preact/hooks'
import { t } from '../i18n/i18n'
import { keyName } from '../input/keyNames'
import { PAD_OF, sheetActions, type SheetAction } from './actions'
import { useGlass } from './glass'

/** One of the things to do: its button, as the one playing sees it, and its name. A press does it too. */
function Action({ of, label, code, onClick }: { of: SheetAction['button'] | 'back'; label: string; code: string; onClick?: () => void }) {
  return (
    <button type="button" class="cl-act" data-of={of} tabIndex={-1} data-pad-last onPointerDown={(e) => e.preventDefault()} onClick={onClick}>
      <b class="pad">{keyName(PAD_OF[of])}</b>
      <b class="key">{keyName(code)}</b>
      {label}
    </button>
  )
}

export function Sheet(props: {
  size: 'full' | 'narrow'
  title: string
  leaving: boolean
  onOutside: () => void
  /** The way out (none: the sheet can't be left now). */
  onBack?: () => void
  children: ComponentChildren
}) {
  const glass = useGlass(true)
  const sheet = useRef<HTMLDivElement>(null)
  return (
    <div
      class={`cl-backdrop sheet${props.leaving ? ' leaving' : ''}`}
      inert={props.leaving}
      onPointerDown={(e) => !props.leaving && e.target === e.currentTarget && props.onOutside()}
    >
      <div class="cl-sheet-stand" data-size={props.size}>
        <div
          class="cl-sheet"
          role="dialog"
          aria-label={props.title}
          ref={(el) => {
            sheet.current = el
            glass(el)
          }}
        >
          {props.children}
        </div>
        <div class="cl-acts">
          {props.onBack && <Action of="back" label={t('Закрыть')} code="Escape" onClick={props.onBack} />}
          {!props.leaving &&
            sheetActions.value.map((a) => (
              <Action
                key={a.button}
                of={a.button}
                label={a.label}
                code={a.key ?? 'Enter'}
                onClick={a.run ?? (() => sheet.current?.querySelector<HTMLElement>('.cl-cells[aria-current]')?.click())}
              />
            ))}
        </div>
      </div>
    </div>
  )
}

/** A part of a sheet with a thin line round it. `sunk`: a shade darker than the sheet; `flush`: what is in it fills it to the edge. */
export function Frame({ sunk, flush, grow, children }: { sunk?: boolean; flush?: boolean; grow?: number; children: ComponentChildren }) {
  return (
    <div class="cl-frame" data-sunk={sunk || undefined} data-flush={flush || undefined} style={grow ? { flexGrow: grow } : undefined}>
      <div class="cl-frame-in">{children}</div>
    </div>
  )
}

/** Rows one under another, scrolled; the chosen one has the focus from the start and stays in sight. */
export function List({ label, children }: { label: string; children: ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const chosen = ref.current?.querySelector<HTMLElement>('.cl-cells[aria-current]')
    chosen?.focus({ preventScroll: true })
    chosen?.scrollIntoView({ block: 'nearest' })
  }, [])
  return (
    <div class="cl-list" ref={ref} role="list" aria-label={label}>
      {children}
    </div>
  )
}

/**
 * A row of a list in cells of its own: a picture, a name, and at the end whatever is counted. The chosen one is
 * filled with light and rounder than the rest: a pointer over a row or the focus on it chooses it, a press uses it
 * (a finger's first press only chooses).
 */
export function Row(props: {
  icon: ComponentChildren
  name: string
  /** A quieter line under the name. */
  note?: ComponentChildren
  /** At the end of the name's cell (a heart, a tick). */
  mark?: ComponentChildren
  /** Cells of their own at the end (a price and its coin). */
  end?: ComponentChildren
  chosen: boolean
  dim?: boolean
  onChoose: () => void
  onUse?: () => void
}) {
  const was = useRef(true)
  return (
    <button
      type="button"
      class="cl-cells"
      aria-current={props.chosen || undefined}
      data-dim={props.dim || undefined}
      onFocus={() => !props.chosen && props.onChoose()}
      onPointerEnter={(e) => e.pointerType === 'mouse' && e.currentTarget.focus({ preventScroll: true })}
      onPointerDown={() => (was.current = props.chosen)}
      onClick={() => {
        if (was.current) props.onUse?.()
        was.current = true
      }}
    >
      <span class="cl-cells-icon">{props.icon}</span>
      <span class="cl-cells-name">
        <span>
          {props.name}
          {props.note && <small>{props.note}</small>}
        </span>
        {props.mark}
      </span>
      {props.end && <span class="cl-cells-end">{props.end}</span>}
    </button>
  )
}

/** How far along (0…1). */
export function Meter({ value, label }: { value: number; label?: string }) {
  const share = Math.max(0, Math.min(1, value))
  return (
    <div class="cl-meter" role="progressbar" aria-label={label} aria-valuenow={Math.round(share * 100)}>
      <i style={{ width: `${share * 100}%` }} />
    </div>
  )
}
