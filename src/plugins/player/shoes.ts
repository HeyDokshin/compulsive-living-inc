/** How wet the shoes are (pure, tested in tests/plugins/player/footprints.test.ts). */

/** Standing water deeper than this wets the shoes. */
const SOAKS = 0.4

export class Shoes {
  private left = 0

  /**
   * One step: in a puddle the shoes get wet (and leave no print under the water), on snow they are
   * wiped, elsewhere they leave a print of the returned strength (0…1), weaker step by step.
   */
  step(puddle: number, onSnow: boolean, wetSteps: number): number {
    if (puddle > SOAKS) {
      this.left = wetSteps
      return 0
    }
    if (onSnow) this.left = 0
    if (this.left <= 0) return 0
    const strength = Math.min(1, this.left / wetSteps)
    this.left--
    return strength
  }

  dry(): void {
    this.left = 0
  }
}
