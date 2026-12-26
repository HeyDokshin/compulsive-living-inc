/** The windows on screen: the open one, and the one that closed a moment ago, fading out. */
import type { ComponentChildren, ComponentType } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { registerStrings, t } from '../i18n/i18n'
import { Sheet } from './Sheet'
import { waveEdge } from './waveEdge'
import { windowPatternFor, type WindowPattern } from './windowPatterns'

registerStrings('en', { Закрыть: 'Close' })

/** Milliseconds things take to leave the screen (windows, toasts): nothing just vanishes. */
export const LEAVE_MS = 220

export interface WindowDef {
  id: string
  /** A text of the game or its key, translated when shown; or a getter, asked each time. */
  title: string
  component: ComponentType
  /** Pauses player control while open (default true). */
  modal?: boolean
  /** 'dim' (default) blurs the game behind; 'clear' keeps it visible (e.g. a character preview). */
  backdrop?: 'dim' | 'clear'
  /** Where the window sits (default center). */
  align?: 'center' | 'left' | 'right' | 'bottom'
  /** Room for a tool with several columns. */
  wide?: boolean
  /** The quiet motif drifting behind the window's text (default: one chosen from the id). */
  pattern?: WindowPattern
  /**
   * A sheet of thick glass instead of paper: 'full' takes the screen, 'narrow' a column in its middle. The HUD
   * steps aside; what can be done is written under the sheet (`ui.useActions`), the way out among it.
   */
  sheet?: 'full' | 'narrow'
  /** No frame or title: the component draws all of itself (a phone, a card). */
  bare?: boolean
  /** Clicking outside the window closes it (default true). Set false for previews where clicking/dragging interacts with the 3D scene. */
  closeOnBackdrop?: boolean
  /** The action that opens it (its id): its gamepad button closes the window again. */
  key?: string
  /** Show the × close button and allow Esc/A to close (default true; can be a function for dynamic flows). */
  closable?: boolean | (() => boolean)
  /** A or Esc, asked first: true = went a step back inside the window, which stays open. */
  onBack?: () => boolean
}

/** What the layer needs of the UI host. */
interface Windows {
  readonly openWindow: WindowDef | undefined
  /** A window's title in the player's language. */
  titleOf(win: WindowDef): string
  close(): void
  /** Out of the window, or a step back in it. */
  back(): void
}

/** A window on screen: open, or on its way out (`leaving`, not interactive). */
function WindowView({ host, win, leaving }: { host: Windows; win: WindowDef; leaving: boolean }) {
  const canClose = win.closable === undefined ? true : typeof win.closable === 'function' ? win.closable() : win.closable
  if (win.sheet)
    return (
      <Sheet
        size={win.sheet}
        title={host.titleOf(win)}
        leaving={leaving}
        onOutside={() => canClose && win.closeOnBackdrop !== false && host.close()}
        onBack={canClose ? () => host.back() : undefined}
      >
        <win.component />
      </Sheet>
    )
  return (
    <div
      class={`cl-backdrop${win.backdrop === 'clear' ? ' clear' : ''}${win.align && win.align !== 'center' ? ' ' + win.align : ''}${leaving ? ' leaving' : ''}`}
      inert={leaving}
      onPointerDown={(e) => !leaving && canClose && win.closeOnBackdrop !== false && e.target === e.currentTarget && host.close()}
    >
      {win.bare ? (
        <div class="cl-bare" role="dialog" aria-label={host.titleOf(win)}>
          <win.component />
        </div>
      ) : (
        <div
          class={`cl-window${win.wide ? ' wide' : ''}`}
          ref={waveEdge}
          data-pattern={win.pattern ?? windowPatternFor(win.id)}
          role="dialog"
          aria-label={host.titleOf(win)}
        >
          <div class="cl-window-inner">
            <div class="cl-window-title">
              <span>{host.titleOf(win)}</span>
              {canClose && (
                <button class="cl-close" aria-label={t('Закрыть')} onClick={() => host.close()}>
                  ×
                </button>
              )}
            </div>
            <div class="cl-window-body">
              <win.component />
            </div>
          </div>
        </div>
      )}
    </div>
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
