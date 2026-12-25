/**
 * All that is worked out of a tree's shape before it can be drawn: what of it is crown (crown.ts), on it and on its
 * light copy, and the single leaves on it (leafCards.ts). Pure; done in a worker (CrownGrower.ts).
 */
import { crownField } from './crown'
import { growCards, type CardData, type CardRules } from './leafCards'

export interface CrownJob {
  position: Float32Array
  normal: Float32Array
  uv?: Float32Array
  index: Uint16Array | Uint32Array
  /** How green or pink the picture is at each point (0…1). */
  leafy: Float32Array
  lod?: { position: Float32Array; normal: Float32Array }
  /** None: no single leaves grow on it. */
  leaves?: CardRules
}

export interface GrownCrown {
  crown: Uint8Array
  lod?: Uint8Array
  leaves?: CardData
}

export function growCrown(job: CrownJob): GrownCrown {
  const { position, normal, uv, index, leafy, lod, leaves } = job
  const field = crownField({ position, normal, leafy })
  const crown = field(position, normal)
  return {
    crown,
    lod: lod && field(lod.position, lod.normal),
    leaves: leaves && uv && growCards({ position, normal, uv, crown, index }, leaves),
  }
}
