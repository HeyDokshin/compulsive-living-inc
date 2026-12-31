/** The shade a skinned character's feet lay on the ground right under them: dark where a sole presses, gone as it rises. */
import type { FootSpot } from '../models/footPlacement'
import { smooth } from '../models/motion'
import type { SkinnedAnim } from '../models/skinnedTypes'
import type { BlobBatch } from './Batches'

/** A sole this high over the ground (blocks) shades it no more. */
const GONE = 0.25
/** The full sun takes this share of it: there the real shadow lies. */
const SUN_TAKES = 0.3
/** The light of the day cycle (`light.keys`) whose shadows are faint (the moon and the dusk have theirs too), and that of a clear day. */
const DIM = 0.6
const CLEAR = 1.7
/** What is left of the wide round shade under one who stands on both feet: they have their own. */
const WIDE = 0.4
/** Too faint to be drawn. */
const FAINT = 0.004

/** How sunny it is (0…1) under a sun of this intensity. */
export const sunShare = (intensity: number): number => smooth((intensity - DIM) / (CLEAR - DIM))

/** How dark it is under a sole: `press` of the body on it (0…1), so `height` over the ground (blocks), in so much `sun` (0…1). */
export const footShade = (press: number, height: number, sun: number, strength: number): number =>
  strength * press * (1 - smooth(height / GONE)) * (1 - SUN_TAKES * sun)

export class FootShades {
  /** `render.characters.footShade`; 0: the round shade alone, as under everybody else. */
  strength = 0
  /** How sunny it is (0…1; set by the Renderer). */
  sun = 0

  /** Shades the ground under the feet, which they have `sunk` into (snow; blocks); returns the share of the wide round shade that is left: the more, the less they press. */
  draw(blobs: BlobBatch, anim: SkinnedAnim | undefined, sunk: number): number {
    const soles = anim?.soles
    if (!soles || this.strength <= 0) return 1
    this.one(blobs, soles[0], sunk)
    this.one(blobs, soles[1], sunk)
    return 1 - ((1 - WIDE) * (soles[0].press + soles[1].press)) / 2
  }

  private one(blobs: BlobBatch, spot: FootSpot, sunk: number): void {
    const alpha = footShade(spot.press, spot.height, this.sun, this.strength)
    if (alpha > FAINT) blobs.foot(spot, alpha, sunk)
  }
}
