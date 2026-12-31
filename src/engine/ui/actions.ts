/** What can be done in the open sheet: written under it, each by its button (`Sheet.tsx`). */
import { signal } from '@preact/signals'
import { useEffect, useRef } from 'preact/hooks'
import type { Dir, Yes } from './focus'
import type { IconName } from './iconSet'

/** The gamepad's four, everywhere the same: B does it, A goes back; Y and X are the sheet's own, and RT ('rt') a third; the d-pad ('pad'); + ('start') says that all is done. */
export type ActionButton = 'go' | 'y' | 'x' | 'rt' | 'pad' | 'start' | 'back'

export interface SheetAction {
  /** 'go' does what a press on the chosen thing does (no `run` needed); 'back' says where the way back leads now: a step back in the window (`run`, or the window's `onBack` goes there). */
  button: ActionButton
  label: string
  /** A picture that says it without words, for a phone held upright. */
  icon?: IconName
  /** The key of the keyboard ('go' is Enter, 'pad' the PageUp and PageDown keys). */
  key?: string
  run?: () => void
  /** With 'go': its name is true of any thing on the sheet that can be pressed, not of a chosen one alone. */
  any?: boolean
  /**
   * With 'pad': the d-pad turns this (a month left and right, a year up and down) and the stick alone moves the choice.
   * `false`: not that way — it moves the choice after all.
   */
  turn?: (dir: Dir) => void | false
  /** With `turn`: there is nothing to choose between on the sheet, so the arrows and the stick turn it too. */
  arrows?: boolean
  /** With 'pad': the right stick, as far as it is pushed (-1…1, every frame, `dt` seconds of it). */
  look?: (x: number, y: number, dt: number) => void
}

export const PAD_OF: Record<ActionButton, string> = { go: 'Pad1', back: 'Pad0', y: 'Pad3', x: 'Pad2', rt: 'Pad7', pad: '✚', start: 'Pad9' }

/** What turns a 'pad' action. */
const TURNS: Record<string, Dir> = { Pad12: 'up', Pad13: 'down', Pad14: 'left', Pad15: 'right', PageUp: 'left', PageDown: 'right' }
/** What else does on a sheet with nothing to choose between. */
const ARROWS: Record<string, Dir> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  StickUp: 'up',
  StickDown: 'down',
  StickLeft: 'left',
  StickRight: 'right',
}

export const sheetActions = signal<readonly SheetAction[]>([])
/** What the gamepad's B does where the focus is now ('use' with anything else in the hands: a mouse uses the chosen thing). */
export const yes = signal<Yes>('use')

/** Names what the sheet can do now; gone with the component. Anything falsy is left out. */
export function useActions(list: ReadonlyArray<SheetAction | false | null | undefined>): void {
  const now = list.filter(Boolean) as SheetAction[]
  // (their functions are new on every render: the bar is drawn again only for other words)
  const live = useRef(now)
  live.current = now
  const said = now.map((a) => `${a.button}:${a.key ?? ''}:${a.label}`).join('|')
  useEffect(() => {
    const mine = now.map((a, i) => ({
      ...a,
      run: a.run && (() => live.current[i]?.run?.()),
      turn: a.turn && ((dir: Dir) => live.current[i]?.turn?.(dir)),
      look: a.look && ((x: number, y: number, dt: number) => live.current[i]?.look?.(x, y, dt)),
    }))
    sheetActions.value = mine
    return () => {
      if (sheetActions.value === mine) sheetActions.value = []
    }
  }, [said])
}

/** Does the sheet say that Enter uses the chosen thing? */
export const goes = (): boolean => sheetActions.value.some((a) => a.button === 'go' && !a.run)

/** A step back inside the window, if its page has one: true — it was made. */
export function stepBack(): boolean {
  const back = sheetActions.value.find((a) => a.button === 'back')?.run
  back?.()
  return !!back
}

/** A key or a button pressed in the sheet: true if it was for one of its actions. */
export function runAction(code: string): boolean {
  for (const a of sheetActions.value) {
    const dir = a.turn && (TURNS[code] ?? (a.arrows ? ARROWS[code] : undefined))
    if (dir) {
      if (a.turn!(dir) === false) continue
    } else if (a.run && a.button !== 'back' && (code === PAD_OF[a.button] || code === a.key)) a.run()
    else continue
    return true
  }
  return false
}

/** The right stick pushed in the sheet: true if one of its actions takes it (else it scrolls). */
export function lookAction(x: number, y: number, dt: number): boolean {
  const look = sheetActions.value.find((a) => a.look)?.look
  if (look && (x || y)) look(x, y, dt)
  return !!look
}
