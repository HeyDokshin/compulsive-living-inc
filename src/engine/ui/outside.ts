import { useRef } from 'preact/hooks'

/**
 * A press beside a window, which leaves it. A mouse leaves on the press; a finger when it is lifted: what a browser
 * makes of a touch afterwards (a click where the finger was) would else go to whatever comes out from under the window.
 */
export function useOutside(leave: () => void) {
  /** The finger came down beside the window, not on something that opened it. */
  const down = useRef(false)
  return {
    onPointerDown: (e: PointerEvent) => {
      const beside = e.target === e.currentTarget
      down.current = beside && e.pointerType === 'touch'
      if (beside && !down.current) leave()
    },
    onClick: (e: MouseEvent) => {
      if (e.target !== e.currentTarget || !down.current) return
      down.current = false
      leave()
    },
  }
}
