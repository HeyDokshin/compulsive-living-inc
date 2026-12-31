/** What the model library hands out besides objects: lamps, drawn faces, the look of round characters. */
import type { BufferGeometry, Mesh, Object3D, Texture } from 'three'
import type { ModelSpec } from '../types'
import type { ModelDef } from './defs'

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

/** A drawn face on a round rig's head. */
export interface FaceSlot {
  /** The head's body mesh (its world matrix places the face). */
  readonly mesh: Mesh
  /** The rig object the head belongs to (an entity's view, or a plugin's rig model). */
  readonly root: Object3D
  readonly face: NonNullable<ModelDef['face']>
  /** Model id of the head. */
  readonly model: string
  /** Show a picture on the face (null: none — the head is bare). */
  picture(texture: Texture | null): void
  /** Fade from another picture: `mix` 0 shows it, 1 only the current one. */
  fadeFrom(texture: Texture | null, mix: number): void
}

export interface CharacterLook {
  round: boolean
  fur: boolean
  faces: boolean
  fabric: boolean
  maxShells: number
  /** Fur starts showing at this many screen pixels per voxel… */
  furFrom: number
  /** …and is full grown at this many. */
  furFull: number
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
  faces: true,
  fabric: true,
  maxShells: 12,
  furFrom: 2.4,
  furFull: 6,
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
