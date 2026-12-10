/**
 * The gamepad's one button for how fast one walks: tapped again and again — running, held — walking
 * slowly. Pure, times in seconds.
 */
export interface PaceSettings {
  /** Taps closer together than this keep one running. */
  tapGap: number
  /** Held for longer than this: slowly. */
  hold: number
}

export class Pace {
  private last = -Infinity
  private taps = 0

  constructor(private cfg: PaceSettings) {}

  press(now: number): void {
    this.taps = now - this.last <= this.cfg.tapGap ? this.taps + 1 : 1
    this.last = now
  }

  /** How fast, with the button `down` or not; null: as usual. */
  gait(now: number, down: boolean): 'run' | 'sneak' | null {
    const since = now - this.last
    if (down && since >= this.cfg.hold) {
      this.taps = 0
      return 'sneak'
    }
    return this.taps >= 2 && since <= this.cfg.tapGap ? 'run' : null
  }
}
