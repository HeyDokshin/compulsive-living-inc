/**
 * Taps (or clicks) on the island: the second of two quick ones in about the same place asks to run
 * there. Pure, times in seconds, places in pixels.
 */
export interface TapSettings {
  /** Presses closer together than this (s)… */
  gap: number
  /** …and than this (pixels) belong together. */
  reach: number
}

export class Taps {
  private last = -Infinity
  private x = 0
  private y = 0

  constructor(private cfg: TapSettings) {}

  /** A press: is it the second (or a further) one of a quick row? */
  press(now: number, x: number, y: number): boolean {
    const again = now - this.last <= this.cfg.gap && Math.hypot(x - this.x, y - this.y) <= this.cfg.reach
    this.last = now
    this.x = x
    this.y = y
    return again
  }

  /** The press turned out to be something else (a second finger came down). */
  forget(): void {
    this.last = -Infinity
  }
}
