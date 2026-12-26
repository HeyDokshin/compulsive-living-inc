/** A window of thick glass: the sheet itself, its heading, and what can be done in it, written under it. */
import type { ComponentChildren } from 'preact'
import { useRef } from 'preact/hooks'
import { registerStrings, t } from '../i18n/i18n'
import { keyName } from '../input/keyNames'
import { PAD_OF, sheetActions, yes, type SheetAction } from './actions'
import { useGlass } from './glass'
import { Icon, withIcons } from './Icon'
import { useOutside } from './outside'

registerStrings('en', { Закрыть: 'Close', Выбрать: 'Choose', Ввести: 'Type', Вкладки: 'Tabs' })

/**
 * How much of the screen a sheet takes: 'card' — as much as its content needs, in the middle, under its title;
 * 'narrow' — a column of the screen's height; 'full' — the whole screen. The last two are laid out by their component.
 */
export type SheetSize = 'card' | 'narrow' | 'full'

interface ActionProps {
  of: SheetAction['button']
  label: string
  icon?: SheetAction['icon']
  /** The key of the keyboard. */
  code: string
  /** Shown to a gamepad only. */
  hint?: boolean
  onClick?: () => void
}

/** One of the things to do: its button, as the one playing sees it, and its name. A press does it too. */
function Action({ of, label, icon, code, hint, onClick }: ActionProps) {
  return (
    <button type="button" class="cl-act" data-of={of} data-hint={hint} tabIndex={-1} data-pad-last onPointerDown={(e) => e.preventDefault()} onClick={onClick}>
      <b class="pad" aria-hidden="true">
        {keyName(PAD_OF[of])}
      </b>
      <b class="key" aria-hidden="true">
        {keyName(code)}
      </b>
      {icon && <Icon name={icon} size={24} />}
      {withIcons(label)}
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

/**
 * What can be done, each by its button: under a sheet, or on its own at the foot of the screen (the photo mode). `onGo`:
 * what 'go' does when it has no `run`; `tabs`: what LB and RB go through; `quiet`: only what is in the list, wherever the focus is.
 */
export function Acts(props: { list: readonly SheetAction[]; onBack?: () => void; onGo?: () => void; tabs?: boolean | string; quiet?: boolean }) {
  const back = props.list.find((a) => a.button === 'back')
  // (on a button, a tab, a field B presses that very thing, whatever the sheet names for what is chosen in it)
  const at = props.quiet || (yes.value === 'press' && props.list.some((a) => a.any)) ? 'use' : yes.value
  const named = props.list.filter((a) => a !== back && (a.button !== 'go' || at === 'use'))
  return (
    <div class="cl-acts">
      {props.onBack && <Action of="back" label={back?.label ?? t('Закрыть')} code="Escape" onClick={props.onBack} />}
      {(at === 'press' || at === 'type') && <Action of="go" label={t(at === 'type' ? 'Ввести' : 'Выбрать')} code="Enter" hint />}
      {named.map((a) =>
        a.turn ? (
          <Turn key={a.button} label={a.label} turn={a.turn} />
        ) : (
          <Action key={a.button} of={a.button} label={a.label} icon={a.icon} code={a.key ?? 'Enter'} onClick={a.run ?? props.onGo} />
        ),
      )}
      {props.tabs && (
        <span class="cl-act" data-of="tabs" data-hint>
          <b class="pad">LB</b>
          <b class="pad">RB</b>
          {typeof props.tabs === 'string' ? props.tabs : t('Вкладки')}
        </span>
      )}
    </div>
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
  // (on its way out it says what it said: another window's actions, or none, would flash there)
  const said = useRef<readonly SheetAction[]>([])
  if (!leaving) said.current = sheetActions.value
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
      <Acts list={said.current} onBack={onBack} onGo={press} tabs={tabs} />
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
  const outside = useOutside(() => !stand.leaving && onOutside())
  return (
    <div class={`cl-backdrop sheet${stand.leaving ? ' leaving' : ''}`} inert={stand.leaving} {...outside}>
      <Stand {...stand} />
    </div>
  )
}
