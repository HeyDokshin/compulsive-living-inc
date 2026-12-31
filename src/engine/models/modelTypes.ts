/** What the model library hands out besides objects: lamps, the look of characters. */
import type { BufferGeometry } from 'three'
import type { ModelSpec } from '../types'

/** Another geometry of the same thing. */
export interface Copy {
  geo: BufferGeometry
  key: string
}

/** A rare pattern over a model (see ModelSpec.pattern). */
export type Pattern = NonNullable<ModelSpec['pattern']>

/** A lamp on a model: where it is from the model's foot (blocks), its colour (linear). */
export interface ModelLamp {
  x: number
  y: number
  z: number
  r: number
  g: number
  b: number
  intensity: number
  reach: number
}

/** A spot on a model (a chimney's top): where it is from the model's foot (blocks), before the model is turned. */
export interface ModelSpot {
  x: number
  y: number
  z: number
}

/** How characters and soft things are drawn (`render.characters`). */
export interface CharacterLook {
  /** Soft shapes as they are meant, not as plain voxels. */
  round: boolean
  fur: boolean
  fabric: boolean
  maxShells: number
  /** The weave of cloth starts showing at this many screen pixels per voxel… */
  weaveFrom: number
  /** …and is all there at this many. */
  weaveFull: number
  /** Soft rim light; extra rim with the sun behind; highlight along strands; relief of the weave. */
  rim: number
  rimBack: number
  sheen: number
  bump: number
  /** How deep the shade is on the far side and under a figure's own shadow. */
  shade: number
  /** How much more of the light around skinned characters take than a wall would. */
  fill: number
  /** Skinned characters: the share of that light at the feet, and how much more of it nearly black things take; their edge on the side of the sun, and of a lamp. */
  fillFeet: number
  fillDark: number
  rimSun: number
  rimLamp: number
  /** …and how much of the sun shines through their ears. */
  earGlow: number
  /** Fur of skinned characters: its share of `maxShells`, and the screen pixels per voxel it starts and is full grown at. */
  skinShells: number
  skinFurFrom: number
  skinFurFull: number
  /** How far the wind combs that fur, and leans their ears and tails. */
  furWind: number
  softWind: number
}

/** The look before the engine config is applied. */
export const PLUSH_LOOK: Readonly<CharacterLook> = {
  round: true,
  fur: true,
  fabric: true,
  maxShells: 12,
  weaveFrom: 2.4,
  weaveFull: 6,
  rim: 0.28,
  rimBack: 0.35,
  sheen: 0.35,
  bump: 0.6,
  shade: 0.45,
  fill: 0.6,
  fillFeet: 0.45,
  fillDark: 3,
  rimSun: 0.5,
  rimLamp: 0.5,
  earGlow: 0.6,
  skinShells: 0.36,
  skinFurFrom: 12.5,
  skinFurFull: 15.5,
  furWind: 1,
  softWind: 1,
}
