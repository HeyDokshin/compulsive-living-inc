/** What a piece of a thing can be made of, by the number its corners carry (0: a plain colour); drawn by hardSurfaceGlsl.ts. */
export const HARD_SURFACES = {
  plain: 0,
  /** Wood by the way its grain runs in the model. */
  'wood-x': 1,
  'wood-y': 2,
  'wood-z': 3,
  stone: 4,
  paint: 5,
  plaster: 6,
  brick: 7,
  /** Roof tiles in rows along x or z. */
  'tiles-x': 8,
  cloth: 9,
  metal: 10,
  'tiles-z': 11,
} as const
export type HardSurface = keyof typeof HARD_SURFACES
