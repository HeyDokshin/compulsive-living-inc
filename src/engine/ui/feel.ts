/**
 * What the interface sounds like under one's fingers: a tick as the choice moves, a press, a use, another page. The
 * sounds themselves are content (`content/core/sounds.json5`, `ui:*`).
 */

/** The choice racing through a list (a held stick, a wheel) ticks no faster than this, ms. */
const TICK_GAP = 65
/** A window that has just opened puts the focus where it belongs without a sound, ms. */
const SETTLES = 260

const CHOICES = '.cl-cells, .cl-tile, .cl-slotbox, .cl-cell, .cl-btn, .cl-row'

export class Feel {
  private quiet = 0

  constructor(private play: (id: string) => void) {}

  /** Another window, another page: what takes the focus in it now was not chosen by hand. */
  settle(): void {
    this.quiet = performance.now() + SETTLES
  }

  /** The choice moved to `el`. */
  chose(el: Element | null): void {
    const now = performance.now()
    if (now < this.quiet || !el?.closest?.(CHOICES)) return
    this.quiet = now + TICK_GAP
    this.play('ui:tick')
  }

  /** `el` is pressed: a finger, a mouse, Enter or a gamepad's B. */
  pressed(el: Element | null): void {
    const what = el?.closest?.('button:not(.cl-cell:empty, :disabled), .cl-slotbox')
    if (!what) return
    if (what.getAttribute('role') === 'tab') {
      this.settle()
      this.play('ui:tab')
    } else if (what.matches('.cl-cells, .cl-tile') && !what.matches('.cl-press')) {
      // (a finger's first press only chooses)
      if (what.getAttribute('aria-current') === 'true') this.play('ui:use')
    } else this.play('ui:click')
  }
}
