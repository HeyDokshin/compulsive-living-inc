/** What can be done in the open sheet: written under it, each by its button (`Sheet.tsx`). */
import { signal } from '@preact/signals'
import { useEffect, useRef } from 'preact/hooks'

/** The gamepad's four, everywhere the same: B does it, A goes back; Y and X are the sheet's own. */
export type ActionButton = 'go' | 'y' | 'x'

export interface SheetAction {
  /** 'go' does what a press on the chosen thing does (no `run` needed). */
  button: ActionButton
  label: string
  /** The key of the keyboard ('go' is Enter). */
  key?: string
  run?: () => void
}

export const PAD_OF: Record<ActionButton | 'back', string> = { go: 'Pad1', back: 'Pad0', y: 'Pad3', x: 'Pad2' }

export const sheetActions = signal<readonly SheetAction[]>([])

/** Names what the sheet can do now; gone with the component. Anything falsy is left out. */
export function useActions(list: ReadonlyArray<SheetAction | false | null | undefined>): void {
  const now = list.filter(Boolean) as SheetAction[]
  // (their functions are new on every render: the bar is drawn again only for other words)
  const live = useRef(now)
  live.current = now
  const said = now.map((a) => `${a.button}:${a.key ?? ''}:${a.label}`).join('|')
  useEffect(() => {
    const mine = now.map((a, i) => ({ ...a, run: a.run && (() => live.current[i]?.run?.()) }))
    sheetActions.value = mine
    return () => {
      if (sheetActions.value === mine) sheetActions.value = []
    }
  }, [said])
}

/** A key or a button pressed in the sheet: true if it was for one of its actions. */
export function runAction(code: string): boolean {
  const it = sheetActions.value.find((a) => a.run && (code === PAD_OF[a.button] || code === a.key))
  it?.run!()
  return !!it
}
