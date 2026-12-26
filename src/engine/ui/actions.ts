/** What can be done in the open sheet: written under it, each by its button (`Sheet.tsx`). */
import { signal } from '@preact/signals'
import { useEffect, useRef } from 'preact/hooks'
import type { Dir } from './focus'
import type { IconName } from './iconSet'

/** The gamepad's four, everywhere the same: B does it, A goes back; Y and X are the sheet's own; the d-pad ('pad'); + ('start') says that all is done. */
export type ActionButton = 'go' | 'y' | 'x' | 'pad' | 'start' | 'back'

export interface SheetAction {
  /** 'go' does what a press on the chosen thing does (no `run` needed); 'back' only says where the way back leads now (the window's `onBack` goes there). */
  button: ActionButton
  label: string
  /** A picture that says it without words, for a phone held upright. */
  icon?: IconName
  /** The key of the keyboard ('go' is Enter, 'pad' the PageUp and PageDown keys). */
  key?: string
  run?: () => void
  /** With 'pad': the d-pad turns this (a month left and right, a year up and down) and the stick alone moves the choice. */
  turn?: (dir: Dir) => void
}

export const PAD_OF: Record<ActionButton, string> = { go: 'Pad1', back: 'Pad0', y: 'Pad3', x: 'Pad2', pad: '✚', start: 'Pad9' }

/** What turns a 'pad' action. */
const TURNS: Record<string, Dir> = { Pad12: 'up', Pad13: 'down', Pad14: 'left', Pad15: 'right', PageUp: 'left', PageDown: 'right' }

export const sheetActions = signal<readonly SheetAction[]>([])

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
    }))
    sheetActions.value = mine
    return () => {
      if (sheetActions.value === mine) sheetActions.value = []
    }
  }, [said])
}

/** A key or a button pressed in the sheet: true if it was for one of its actions. */
export function runAction(code: string): boolean {
  const dir = TURNS[code]
  for (const a of sheetActions.value) {
    if (dir && a.turn) a.turn(dir)
    else if (a.run && (code === PAD_OF[a.button] || code === a.key)) a.run()
    else continue
    return true
  }
  return false
}
