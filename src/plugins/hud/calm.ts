/**
 * When the minimal HUD steps aside: after walking a little while it hushes; standing still a moment
 * brings it back (a few steps to the next flower don't make it flicker). Pure, tested in Vitest.
 */
export class Calm {
  hushed = false
  private moving = 0
  private still = 0

  constructor(
    /** Seconds of walking before the HUD goes. */
    public hushAfter: number,
    /** Seconds of standing still before it comes back. */
    public wakeAfter: number,
  ) {}

  /** One tick: is the player moving, how long the tick was. Returns whether the HUD is hushed. */
  step(moving: boolean, dt: number): boolean {
    if (moving) {
      this.moving += dt
      this.still = 0
      if (this.moving >= this.hushAfter) this.hushed = true
    } else {
      this.still += dt
      this.moving = 0
      if (this.still >= this.wakeAfter) this.hushed = false
    }
    return this.hushed
  }

  /** Something else is going on (a window, a scene, a tool at work): the wait for stillness begins again. */
  stir(): void {
    this.still = 0
  }

  /** Back to shown at once (the layout changed). */
  wake(): void {
    this.hushed = false
    this.moving = 0
    this.still = 0
  }
}
