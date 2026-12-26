/** A window of thick glass: the sheet itself, its heading, and what can be done in it, written under it. */
import type { ComponentChildren } from 'preact'
import { useRef } from 'preact/hooks'
import { registerStrings, t } from '../i18n/i18n'
import { keyName } from '../input/keyNames'
import { PAD_OF, sheetActions, type SheetAction } from './actions'
import { useGlass } from './glass'
import { Icon } from './Icon'

registerStrings('en', { Закрыть: 'Close', Выбрать: 'Choose', Вкладки: 'Tabs' })

/**
 * How much of the screen a sheet takes: 'card' — as much as its content needs, in the middle, under its title;
 * 'narrow' — a column of the screen's height; 'full' — the whole screen. The last two are laid out by their component.
 */
export type SheetSize = 'card' | 'narrow' | 'full'

interface ActionProps {
  of: SheetAction['button']
  label: string
  /** The key of the keyboard. */
  code: string
  /** Shown to a gamepad only. */
  hint?: boolean
  onClick?: () => void
}

/** One of the things to do: its button, as the one playing sees it, and its name. A press does it too. */
function Action({ of, label, code, hint, onClick }: ActionProps) {
  return (
    <button type="button" class="cl-act" data-of={of} data-hint={hint} tabIndex={-1} data-pad-last onPointerDown={(e) => e.preventDefault()} onClick={onClick}>
      <b class="pad" aria-hidden="true">
        {keyName(PAD_OF[of])}
      </b>
      <b class="key" aria-hidden="true">
        {keyName(code)}
      </b>
      {label}
    </button>
  )
}

/** The d-pad's: an arrow on either side of its name, for a mouse and a finger. */
function Turn({ label, turn }: { label: string; turn: NonNullable<SheetAction['turn']> }) {
  const arrow = (dir: 'left' | 'right') => (
    <button type="button" class="cl-act-arrow" tabIndex={-1} data-pad-last aria-label={`${label} ${dir === 'left' ? '−' : '+'}`} onClick={() => turn(dir)}>
      <Icon name={dir} size={18} />
    </button>
  )
  return (
    <span class="cl-act" data-of="pad">
      <b class="pad" aria-hidden="true">
        {PAD_OF.pad}
      </b>
      {arrow('left')}
      {label}
      {arrow('right')}
    </span>
  )
}

interface StandProps {
  size: SheetSize
  title: string
  wide?: boolean
  align?: string
  role?: 'dialog' | 'alertdialog'
  /** It has tabs: a gamepad is told how to go through them. */
  tabs?: boolean
  leaving?: boolean
  /** The way out (none: the sheet can't be left now). */
  onBack?: () => void
  children: ComponentChildren
}

/** The sheet with its actions under it, wherever it stands. */
export function Stand({ size, title, wide, align, role = 'dialog', tabs, leaving, onBack, children }: StandProps) {
  const glass = useGlass(true)
  const stand = useRef<HTMLDivElement>(null)
  const all = leaving ? [] : sheetActions.value
  const back = all.find((a) => a.button === 'back')
  const named = all.filter((a) => a !== back)
  const press = () => stand.current?.querySelector<HTMLElement>('.cl-sheet [aria-current]')?.click()
  return (
    <div class="cl-sheet-stand" ref={stand} data-size={size} data-wide={wide || undefined} data-align={align} role={role} aria-label={title}>
      <div class="cl-sheet" ref={glass}>
        {size === 'card' ? (
          <>
            <Heading>{title}</Heading>
            <div class="cl-sheet-body cl-fades">{children}</div>
          </>
        ) : (
          children
        )}
      </div>
      <div class="cl-acts">
        {onBack && <Action of="back" label={back?.label ?? t('Закрыть')} code="Escape" onClick={onBack} />}
        {!named.length && <Action of="go" label={t('Выбрать')} code="Enter" hint />}
        {named.map((a) =>
          a.turn ? (
            <Turn key={a.button} label={a.label} turn={a.turn} />
          ) : (
            <Action key={a.button} of={a.button} label={a.label} code={a.key ?? 'Enter'} onClick={a.run ?? press} />
          ),
        )}
        {tabs && (
          <span class="cl-act" data-of="tabs" data-hint>
            <b class="pad">LB</b>
            <b class="pad">RB</b>
            {t('Вкладки')}
          </span>
        )}
      </div>
    </div>
  )
}

/** The big words a sheet begins with ('card' has them from its title). `end`: across from them, on their line (tabs, what one has to spend). */
export function Heading({ end, children }: { end?: ComponentChildren; children: ComponentChildren }) {
  const words = <h2 class="cl-heading">{children}</h2>
  if (!end) return words
  return (
    <div class="cl-top">
      {words}
      {end}
    </div>
  )
}

export function Sheet({ onOutside, ...stand }: StandProps & { onOutside: () => void }) {
  return (
    <div
      class={`cl-backdrop sheet${stand.leaving ? ' leaving' : ''}`}
      inert={stand.leaving}
      onPointerDown={(e) => !stand.leaving && e.target === e.currentTarget && onOutside()}
    >
      <Stand {...stand} />
    </div>
  )
}
