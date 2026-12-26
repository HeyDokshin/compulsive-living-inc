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
  /** Boards under a coat of paint: the grain shows through, the wood where it is worn. */
  painted: 12,
  bark: 13,
  leather: 14,
  /** Woven of twigs. */
  wicker: 15,
  paper: 16,
  /** Fired and unglazed, with the rings of the wheel round it. */
  clay: 17,
  wax: 18,
  /** Black and hammered. */
  iron: 19,
  /** A thick glossy coat on tin. */
  enamel: 20,
  /** The skin of a fruit: fine pores, paler specks, a soft shine. */
  peel: 21,
  /** Cloth of fine thread: ribbon, muslin, tape. */
  linen: 22,
  /** Fire: it shines by itself, by day as well. */
  flame: 23,
} as const
export type HardSurface = keyof typeof HARD_SURFACES
