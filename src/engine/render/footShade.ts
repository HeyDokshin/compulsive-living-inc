/** The shade a skinned character's feet lay on the ground right under them: dark where a sole presses, gone as it rises. */
import type { FootSpot } from '../models/footPlacement'
import { smooth } from '../models/motion'
import type { SkinnedAnim } from '../models/skinnedTypes'
import type { BlobBatch } from './Batches'

/** A sole this high over the ground (blocks) shades it no more. */
const GONE = 0.25
/** The light of the day cycle (`light.keys`) whose shadows are faint (the moon and the dusk have theirs too), and that of a clear day. */
const DIM = 0.6
const CLEAR = 1.7
/** Too faint to be drawn. */
const FAINT = 0.004

/** How sunny it is (0…1) under a sun of this intensity. */
export const sunShare = (intensity: number): number => smooth((intensity - DIM) / (CLEAR - DIM))

/** How dark it is under a sole: `press` of the body on it (0…1), so `height` over the ground (blocks), in so much `sun` (0…1), whose full light takes `sunTakes` of it. */
export const footShade = (press: number, height: number, sun: number, strength: number, sunTakes: number): number =>
  strength * press * (1 - smooth(height / GONE)) * (1 - sunTakes * sun)

export class FootShades {
  /** `render.characters.footShade`; 0: the round shade alone, as under everybody else. */
  strength = 0
  /** `render.characters.footShadeSun` and `footShadeRound`. */
  sunTakes = 0
  round = 1
  /** How sunny it is (0…1; set by the Renderer). */
  sun = 0

  /** Shades the ground under the feet, which they have `sunk` into (snow; blocks); returns the share of the wide round shade that is left: the more, the less they press. */
  draw(blobs: BlobBatch, anim: SkinnedAnim | undefined, sunk: number): number {
    const soles = anim?.soles
    if (!soles || this.strength <= 0) return 1
    this.one(blobs, soles[0], sunk)
    this.one(blobs, soles[1], sunk)
    return 1 - ((1 - this.round) * (soles[0].press + soles[1].press)) / 2
  }

  private one(blobs: BlobBatch, spot: FootSpot, sunk: number): void {
    const alpha = footShade(spot.press, spot.height, this.sun, this.strength, this.sunTakes)
    if (alpha > FAINT) blobs.foot(spot, alpha, sunk)
  }
}
