/** The windows on screen: the open one, and the one that closed a moment ago, fading out. */
import type { ComponentChildren, ComponentType } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import type { ReadonlySignal } from '@preact/signals'
import { Sheet, type SheetSize } from './Sheet'

/** Milliseconds things take to leave the screen (windows, toasts): nothing just vanishes. */
export const LEAVE_MS = 220

export interface WindowDef {
  id: string
  /** A text of the game or its key, translated when shown; or a getter, asked each time. */
  title: string
  component: ComponentType
  /** Pauses player control while open (default true). */
  modal?: boolean
  /**
   * The sheet of glass it stands in: 'card' (default) — its title and as much room as the content needs, in the
   * middle; 'narrow' — a column of the screen's height; 'full' — the whole screen (the last two are laid out by the
   * component, `ui.Heading` and all). The island round it stays as it is, the HUD steps aside; what can be done is
   * written under it (`ui.useActions`), the way out among it.
   */
  sheet?: SheetSize
  /** A card with room for several columns. */
  wide?: boolean
  /** Where it stands (default in the middle): beside the island, or at its foot, like a talk. */
  align?: 'left' | 'right' | 'bottom'
  /** No sheet: the component draws all of itself (a phone, a card), over the HUD. */
  bare?: boolean
  /** Clicking outside the window closes it (default true). Set false for previews where clicking/dragging interacts with the 3D scene. */
  closeOnBackdrop?: boolean
  /** The action that opens it (its id): its gamepad button closes the window again. */
  key?: string
  /** May it be left (Esc, A, a press outside; default true; a function for one that changes)? If not, no way out is shown. */
  closable?: boolean | (() => boolean)
  /** A or Esc, asked first: true = went a step back inside the window, which stays open. */
  onBack?: () => boolean
  /** What the way out is called when it leads a step back, not out (a getter, asked each time; default «Закрыть»). */
  back?: string
}

/** What the layer needs of the UI host. */
interface Windows {
  readonly openWindow: WindowDef | undefined
  /** It has tabs. */
  readonly padTabs: ReadonlySignal<boolean>
  /** A window's title in the player's language. */
  titleOf(win: WindowDef): string
  close(): void
  /** Out of the window, or a step back in it. */
  back(): void
}

/** A window on screen: open, or on its way out (`leaving`, not interactive). */
function WindowView({ host, win, leaving }: { host: Windows; win: WindowDef; leaving: boolean }) {
  const canClose = win.closable === undefined ? true : typeof win.closable === 'function' ? win.closable() : win.closable
  const leave = () => !leaving && canClose && win.closeOnBackdrop !== false && host.close()
  if (win.bare)
    return (
      <div
        class={`cl-backdrop${win.align ? ' ' + win.align : ''}${leaving ? ' leaving' : ''}`}
        inert={leaving}
        onPointerDown={(e) => e.target === e.currentTarget && leave()}
      >
        <div class="cl-bare" role="dialog" aria-label={host.titleOf(win)}>
          <win.component />
        </div>
      </div>
    )
  return (
    <Sheet
      size={win.sheet ?? 'card'}
      title={host.titleOf(win)}
      wide={win.wide}
      align={win.align}
      tabs={host.padTabs.value}
      leaving={leaving}
      onOutside={leave}
      back={win.back}
      onBack={canClose ? () => host.back() : undefined}
    >
      <win.component />
    </Sheet>
  )
}

/** One time a window was opened: its component lives from then until it has faded out. */
interface Opening {
  key: number
  def: WindowDef
}

/** `children`: shown with an open window (the gamepad's hints). */
export function WindowLayer({ host, children }: { host: Windows; children?: ComponentChildren }) {
  const win = host.openWindow
  const openings = useRef(0)
  const open = useRef<Opening | null>(null)
  /** Closed, on its way out. Worked out while rendering, so its component stays mounted instead of coming back anew. */
  const gone = useRef<Opening | null>(null)
  const [, redraw] = useState(0)
  if (open.current?.def !== win) {
    if (open.current) gone.current = open.current
    open.current = win ? { key: ++openings.current, def: win } : null
    if (gone.current?.def.id === win?.id) gone.current = null // the same one again: only the new one shows
  }
  const leaving = gone.current
  useEffect(() => {
    if (!leaving) return
    const timer = window.setTimeout(() => {
      gone.current = null
      redraw((n) => n + 1)
    }, LEAVE_MS)
    return () => window.clearTimeout(timer)
  }, [leaving])
  return (
    <>
      {leaving && <WindowView key={leaving.key} host={host} win={leaving.def} leaving />}
      {open.current && <WindowView key={open.current.key} host={host} win={open.current.def} leaving={false} />}
      {win && children}
    </>
  )
}
